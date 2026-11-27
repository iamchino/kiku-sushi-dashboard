-- ════════════════════════════════════════════════════════════════════════════
-- 64 — Descuento de stock con las ventas: que no se pierda sin avisar, y un
-- control para ver qué descuenta cada producto. Idempotente.
-- = migración 20261127000000.
--
-- Aviso del local (27/11): "no está descontando stock de bebidas, y de todo en
-- general". El diagnóstico (64a) mostró que el mecanismo anda y no falla: lo
-- que pasa es que de 274 productos activos solo 59 tienen cargado qué
-- descuentan, y de cada 10 unidades vendidas solo 1 baja stock. Faltaba una
-- pantalla que lo mostrara y dejara conectarlos rápido, y además había tres
-- formas de que un producto dejara de descontar SIN que nadie se enterara:
--
--   A) Borrar un ítem de Inventario borraba también, en cascada, los vínculos
--      de la carta y los renglones de las recetas que lo usaban. Ahora la base
--      no deja borrar un ítem que está en uso y dice quién lo usa
--      (stock_usos() se lo cuenta a la pantalla antes).
--   B) Guardar un producto de la carta reemplazaba sus vínculos en dos pasos
--      (borrar, insertar): si el segundo fallaba, quedaba sin nada.
--      menu_item_guardar_vinculos() lo hace en un solo paso: todo o nada.
--   C) Corregir los renglones de un pedido YA entregado (Caja → editar) no
--      tocaba el stock. Ahora se devuelve lo descontado y se descuenta de
--      nuevo con los renglones corregidos (lo mismo que reabrirlo y cerrarlo).
--   D) stock_control_descuento(desde, hasta): para la pantalla nueva
--      «Control de descuento» de Inventario. Qué se vendió y si descontó,
--      producto por producto, con lo que hace falta para conectarlo en un
--      paso (las recetas de su combo, el mismo producto de carta/delivery);
--      pedidos con error; e ítems de Inventario que ninguna venta baja.
--   E) menu_item_sin_stock: productos marcados «no lleva stock» (cubierto,
--      promos), para que no figuren como pendientes.
--
-- No modifica datos: no toca el stock ni los vínculos que ya hay. Sin este SQL
-- el dashboard nuevo funciona igual, sin la pantalla de control. Crea
-- disparadores en pedido_items y stock: correrlo de día, antes del servicio.
-- ════════════════════════════════════════════════════════════════════════════

-- ══ A) UN ÍTEM EN USO NO SE BORRA ═══════════════════════════════════════════
-- Quién usa un ítem de Inventario: productos de la carta que lo descuentan
-- directo y recetas que lo llevan de ingrediente.
create or replace function public.stock_usos(p_stock_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.tiene_permiso('stock', 'ver') or public.tiene_permiso('menu', 'ver')
          or public.tiene_permiso('recetas', 'ver') or public.is_finanzas_user()) then
    raise exception 'No tenés permiso para ver el inventario.';
  end if;
  return jsonb_build_object(
    'productos', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'tipo', x.tipo) order by x.nombre, x.tipo)
        from (select distinct m.id, m.nombre, m.tipo
                from public.menu_item_stock_vinculos k
                join public.menu_items m on m.id = k.menu_item_id
               where k.stock_id = p_stock_id) x), '[]'::jsonb),
    'recetas', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre) order by x.nombre)
        from (select distinct r.id, r.nombre
                from public.receta_ingredientes ri
                join public.recetas r on r.id = ri.receta_id
               where ri.stock_id = p_stock_id) x), '[]'::jsonb),
    'movimientos', (select count(*) from public.stock_movimientos m where m.stock_id = p_stock_id)
  );
end
$$;

create or replace function public.stock_no_borrar_en_uso()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prod  text;
  v_nprod integer;
  v_rec   text;
  v_nrec  integer;
begin
  select count(*), string_agg(x.nombre, ', ' order by x.nombre)
    into v_nprod, v_prod
    from (select distinct m.id, m.nombre
            from public.menu_item_stock_vinculos k
            join public.menu_items m on m.id = k.menu_item_id
           where k.stock_id = old.id
           limit 6) x;
  select count(*), string_agg(x.nombre, ', ' order by x.nombre)
    into v_nrec, v_rec
    from (select distinct r.id, r.nombre
            from public.receta_ingredientes ri
            join public.recetas r on r.id = ri.receta_id
           where ri.stock_id = old.id
           limit 6) x;
  if v_nprod = 0 and v_nrec = 0 then
    return old;
  end if;
  raise exception 'No se puede borrar «%»: está en uso (%). Si se borra, eso deja de descontar stock. Primero sacalo de ahí o cambialo por otro ítem.',
    old.nombre,
    concat_ws('; ',
      case when v_nprod > 0 then 'productos de la carta: ' || v_prod end,
      case when v_nrec > 0 then 'recetas: ' || v_rec end);
end
$$;

drop trigger if exists trg_stock_no_borrar_en_uso on public.stock;
create trigger trg_stock_no_borrar_en_uso
  before delete on public.stock
  for each row execute function public.stock_no_borrar_en_uso();

-- ══ B) GUARDAR «STOCK QUE DESCUENTA» DE UN PRODUCTO: TODO O NADA ════════════
-- Reemplaza los vínculos del producto por los que llegan. Corre con los
-- permisos de quien llama (los decide la RLS de la tabla): si no puede
-- escribir, falla y no cambia nada. Si una fila viene repetida (mismo destino
-- y variante), se suma en una sola.
create or replace function public.menu_item_guardar_vinculos(p_menu_item_id uuid, p_vinculos jsonb)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_n integer;
begin
  if p_vinculos is null or jsonb_typeof(p_vinculos) <> 'array' then
    raise exception 'Faltan los vínculos de stock.';
  end if;
  -- Sin permiso, el borrado no borraría nada y no daría error: se avisa antes.
  if auth.role() = 'authenticated'
     and not public.puede_tabla('menu_item_stock_vinculos', 'editar') then
    raise exception 'No tenés permiso para cambiar qué descuenta un producto.';
  end if;
  if not exists (select 1 from public.menu_items where id = p_menu_item_id) then
    raise exception 'No se encontró el producto.';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_vinculos) as v(variante_id uuid, receta_id uuid, stock_id uuid, cantidad numeric)
     where (v.receta_id is null) = (v.stock_id is null) or coalesce(v.cantidad, 0) <= 0
  ) then
    raise exception 'En «Stock que descuenta» cada fila necesita qué baja y una cantidad mayor a cero.';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_vinculos) as v(variante_id uuid, receta_id uuid, stock_id uuid, cantidad numeric)
     where (v.stock_id is not null and not exists (select 1 from public.stock s where s.id = v.stock_id))
        or (v.receta_id is not null and not exists (select 1 from public.recetas r where r.id = v.receta_id))
  ) then
    raise exception 'Una de las filas de «Stock que descuenta» apunta a una receta o a un ítem de Inventario que ya no existe. Actualizá la pantalla y volvé a elegirlo.';
  end if;
  if exists (
    select 1
      from jsonb_to_recordset(p_vinculos) as v(variante_id uuid, receta_id uuid, stock_id uuid, cantidad numeric)
     where v.variante_id is not null
       and not exists (select 1 from public.menu_item_variantes mv
                        where mv.id = v.variante_id and mv.menu_item_id = p_menu_item_id)
  ) then
    raise exception 'Una de las filas de «Stock que descuenta» es de una presentación que el producto ya no tiene. Actualizá la pantalla y volvé a cargarla.';
  end if;

  delete from public.menu_item_stock_vinculos where menu_item_id = p_menu_item_id;

  insert into public.menu_item_stock_vinculos (menu_item_id, variante_id, receta_id, stock_id, cantidad, orden)
  select p_menu_item_id, v.variante_id, v.receta_id, v.stock_id, sum(v.cantidad), min(v.ord)::int - 1
    from rows from (jsonb_to_recordset(p_vinculos)
                      as (variante_id uuid, receta_id uuid, stock_id uuid, cantidad numeric))
           with ordinality as v(variante_id, receta_id, stock_id, cantidad, ord)
   group by v.variante_id, v.receta_id, v.stock_id;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- ══ C) CORREGIR LOS RENGLONES DE UN PEDIDO ENTREGADO ACTUALIZA EL STOCK ═════
-- Devuelve lo que el pedido había descontado y descuenta de nuevo con los
-- renglones como quedaron. Solo actúa si el pedido está entregado.
create or replace function public.pedido_resincronizar_stock(p_pedido_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.pedidos where id = p_pedido_id and estado = 'entregado') then
    return;
  end if;
  begin
    perform public.revertir_stock_pedido(p_pedido_id);
    perform public.descontar_stock_pedido(p_pedido_id);
  exception when others then
    -- La corrección del pedido sigue. Si no había nada descontado, queda el
    -- error anotado para verlo en «Control de descuento».
    update public.pedidos
       set descuento_detalle = jsonb_build_object('error', sqlerrm, 'at', now())
     where id = p_pedido_id
       and not coalesce(stock_descontado, false);
  end;
end
$$;

create or replace function public.pedido_items_stock_ins()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.pedido_resincronizar_stock(x.pedido_id)
     from (select distinct n.pedido_id from nuevos n where n.pedido_id is not null) x;
  return null;
end
$$;

create or replace function public.pedido_items_stock_del()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.pedido_resincronizar_stock(x.pedido_id)
     from (select distinct v.pedido_id from viejos v where v.pedido_id is not null) x;
  return null;
end
$$;

-- Cuando se borra un producto de la carta (o una presentación), la base pone
-- en null el producto de sus renglones viejos (FK ON DELETE SET NULL). Eso NO
-- es una corrección del pedido y no tiene que devolver el stock de lo ya
-- vendido: se reconoce porque el producto que tenía el renglón ya no existe.
-- (pg_trigger_depth() no sirve acá: esos cambios disparan al final de la
-- sentencia de afuera, con profundidad 1.)
create or replace function public.pedido_items_stock_upd()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.cantidad is not distinct from old.cantidad
     and (new.menu_item_id is not distinct from old.menu_item_id
          or (new.menu_item_id is null
              and not exists (select 1 from public.menu_items m where m.id = old.menu_item_id)))
     and (new.variante_id is not distinct from old.variante_id
          or (new.variante_id is null
              and not exists (select 1 from public.menu_item_variantes mv where mv.id = old.variante_id)))
  then
    return null;
  end if;
  perform public.pedido_resincronizar_stock(new.pedido_id);
  return null;
end
$$;

drop trigger if exists trg_pedido_items_stock_ins on public.pedido_items;
create trigger trg_pedido_items_stock_ins
  after insert on public.pedido_items
  referencing new table as nuevos
  for each statement execute function public.pedido_items_stock_ins();

drop trigger if exists trg_pedido_items_stock_del on public.pedido_items;
create trigger trg_pedido_items_stock_del
  after delete on public.pedido_items
  referencing old table as viejos
  for each statement execute function public.pedido_items_stock_del();

drop trigger if exists trg_pedido_items_stock_upd on public.pedido_items;
create trigger trg_pedido_items_stock_upd
  after update of cantidad, menu_item_id, variante_id on public.pedido_items
  for each row
  when (old.cantidad is distinct from new.cantidad
        or old.menu_item_id is distinct from new.menu_item_id
        or old.variante_id is distinct from new.variante_id)
  execute function public.pedido_items_stock_upd();

-- ══ D) PRODUCTOS QUE NO LLEVAN STOCK ════════════════════════════════════════
-- Cubierto, promociones, servicios: se marcan para que el control no los
-- muestre como pendientes. No cambia el descuento: es solo una etiqueta.
create table if not exists public.menu_item_sin_stock (
  menu_item_id uuid primary key references public.menu_items(id) on delete cascade,
  created_at   timestamptz not null default now(),
  creado_por   uuid default auth.uid()
);
alter table public.menu_item_sin_stock enable row level security;

drop policy if exists "permisos lectura" on public.menu_item_sin_stock;
create policy "permisos lectura" on public.menu_item_sin_stock
  for select to authenticated
  using ((select public.puede_tabla('menu_item_stock_vinculos', 'ver')));

drop policy if exists "permisos escritura" on public.menu_item_sin_stock;
create policy "permisos escritura" on public.menu_item_sin_stock
  for all to authenticated
  using ((select public.puede_tabla('menu_item_stock_vinculos', 'editar')))
  with check ((select public.puede_tabla('menu_item_stock_vinculos', 'editar')));

revoke all on public.menu_item_sin_stock from public, anon;
grant select, insert, delete on public.menu_item_sin_stock to authenticated;
grant all on public.menu_item_sin_stock to service_role;

-- ══ E) EL CONTROL: QUÉ SE VENDIÓ Y SI DESCONTÓ ══════════════════════════════
-- Pedidos entregados del período (por fecha del pedido, hora de Argentina).
-- "Hoy descuenta" = con lo que el producto tiene cargado ahora; no dice qué
-- pasó con cada pedido viejo (eso está en pedidos.con_descuento).
create or replace function public.stock_control_descuento(p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_tz constant text := 'America/Argentina/Buenos_Aires';
  v    jsonb;
begin
  if not (public.tiene_permiso('stock', 'ver') or public.tiene_permiso('menu', 'ver')
          or public.tiene_permiso('recetas', 'ver') or public.is_finanzas_user()) then
    raise exception 'No tenés permiso para ver el control de descuento de stock.';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'Elegí un período de hasta tres meses.';
  end if;

  with ped as materialized (
    select p.id, p.numero, p.created_at, p.stock_descontado, p.descuento_detalle,
           (p.created_at at time zone c_tz)::date as dia
      from public.pedidos p
     where p.estado = 'entregado'
       and (p.created_at at time zone c_tz)::date between p_desde and p_hasta
  ),
  it as materialized (
    select pi.pedido_id, pi.menu_item_id, pi.nombre, pi.cantidad
      from public.pedido_items pi
      join ped on ped.id = pi.pedido_id
     where coalesce(pi.cantidad, 0) > 0
  ),
  vend as materialized (
    select i.menu_item_id, sum(i.cantidad) as unidades, count(distinct i.pedido_id) as pedidos
      from it i
     where i.menu_item_id is not null
     group by i.menu_item_id
  ),
  -- Qué baja cada receta que algún producto tiene vinculada, con LA REGLA.
  rec as materialized (
    select r.receta_id, e.stock_id
      from (select distinct k.receta_id from public.menu_item_stock_vinculos k where k.receta_id is not null) r
      left join lateral public.explotar_receta(r.receta_id, 1, true) e on true
  ),
  -- Los vínculos de cada producto, con nombre. vacia = receta que no baja nada.
  vin as materialized (
    select k.menu_item_id, k.variante_id, k.receta_id, k.stock_id, k.cantidad, k.orden,
           coalesce(r.nombre, s.nombre) as nombre,
           (k.receta_id is not null
            and not exists (select 1 from rec x where x.receta_id = k.receta_id and x.stock_id is not null)) as vacia
      from public.menu_item_stock_vinculos k
      left join public.recetas r on r.id = k.receta_id
      left join public.stock s on s.id = k.stock_id
  ),
  -- Qué ítems de Inventario alcanza cada producto.
  baja as materialized (
    select v.menu_item_id, s.id as stock_id, s.nombre, s.unidad
      from (select distinct menu_item_id, receta_id, stock_id from vin) v
      left join rec x on x.receta_id = v.receta_id
      join public.stock s on s.id = coalesce(v.stock_id, x.stock_id)
     group by v.menu_item_id, s.id, s.nombre, s.unidad
  ),
  -- Las recetas del combo de cada producto, en porciones por unidad vendida.
  cmb as materialized (
    select c.menu_item_id, ci.receta_id, r.nombre,
           sum(case when coalesce(ci.piezas_por_unidad, 0) > 0
                    then round(ci.cantidad / ci.piezas_por_unidad, 3) else ci.cantidad end) as porciones
      from public.combos c
      join public.combo_items ci on ci.combo_id = c.id
      join public.recetas r on r.id = ci.receta_id
     where c.menu_item_id is not null and ci.cantidad > 0
     group by c.menu_item_id, ci.receta_id, r.nombre
  ),
  prod as materialized (
    select v.menu_item_id, m.nombre, m.tipo, m.categoria, m.activo, v.unidades, v.pedidos,
           lower(regexp_replace(btrim(m.nombre), '\s+', ' ', 'g')) as clave,
           exists (select 1 from public.menu_item_sin_stock ns where ns.menu_item_id = v.menu_item_id) as no_aplica,
           (select count(*) from vin k where k.menu_item_id = v.menu_item_id) as vinculos,
           (select jsonb_agg(jsonb_build_object('stock_id', b.stock_id, 'nombre', b.nombre, 'unidad', b.unidad) order by b.nombre)
              from baja b where b.menu_item_id = v.menu_item_id) as baja
      from vend v
      join public.menu_items m on m.id = v.menu_item_id
  ),
  -- Lo que baja alguna venta, y lo que baja al producir (recetas con stock propio).
  alcanza as materialized (
    select k.stock_id from public.menu_item_stock_vinculos k where k.stock_id is not null
    union
    select x.stock_id from rec x where x.stock_id is not null
    union
    select e.stock_id
      from public.recetas r
      cross join lateral public.explotar_receta(r.id, 1, false) e
     where r.lleva_stock
  ),
  -- Ítems que se compran y que hoy ninguna venta ni producción baja.
  suelto as (
    select s.id, s.nombre, s.categoria, s.unidad, s.stock_actual,
           (select jsonb_agg(x.nombre order by x.nombre)
              from (select distinct r.nombre
                      from public.receta_ingredientes ri
                      join public.recetas r on r.id = ri.receta_id
                     where ri.stock_id = s.id) x) as en_recetas
      from public.stock s
     where s.tipo_stock = 'materia_prima'
       and s.receta_id is null
       and not exists (select 1 from alcanza a where a.stock_id = s.id)
  )
  select jsonb_build_object(
    'desde', p_desde, 'hasta', p_hasta,
    'pedidos', jsonb_build_object(
      'entregados', (select count(*) from ped),
      'con_descuento', (select count(*) from ped where stock_descontado),
      'sin_descuento', (select count(*) from ped where not coalesce(stock_descontado, false)),
      'con_error', (select count(*) from ped where jsonb_typeof(descuento_detalle) = 'object' and descuento_detalle ? 'error'),
      'cobrados_sin_cerrar', (
        select count(distinct p.id)
          from public.pedidos p
          join public.pagos g on g.pedido_id = p.id
         where p.estado not in ('entregado', 'cancelado')
           and (p.created_at at time zone c_tz)::date between p_desde and p_hasta),
      'ultimo_descuento', (select max(p.created_at) from public.pedidos p where p.stock_descontado)
    ),
    'dias', coalesce((
      select jsonb_agg(jsonb_build_object('fecha', x.dia, 'entregados', x.n, 'con_descuento', x.c) order by x.dia desc)
        from (select dia, count(*) as n, count(*) filter (where stock_descontado) as c from ped group by dia) x), '[]'::jsonb),
    'errores', coalesce((
      select jsonb_agg(jsonb_build_object('pedido_id', x.id, 'numero', x.numero, 'fecha', x.created_at,
                                          'error', left(x.descuento_detalle ->> 'error', 300)) order by x.created_at desc)
        from (select * from ped
               where jsonb_typeof(descuento_detalle) = 'object' and descuento_detalle ? 'error'
               order by created_at desc limit 20) x), '[]'::jsonb),
    'renglones', jsonb_build_object(
      'total', (select count(*) from it),
      'sin_producto', (select count(*) from it where menu_item_id is null),
      'unidades', (select coalesce(sum(cantidad), 0) from it),
      'unidades_que_descuentan', (select coalesce(sum(unidades), 0) from prod where baja is not null),
      'unidades_no_aplica', (select coalesce(sum(unidades), 0) from prod where baja is null and no_aplica),
      'unidades_que_no', (select coalesce(sum(unidades), 0) from prod where baja is null and not no_aplica)
                         + (select coalesce(sum(cantidad), 0) from it where menu_item_id is null)
    ),
    'libres', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', x.nombre, 'unidades', x.unidades) order by x.unidades desc, x.nombre)
        from (select coalesce(nullif(btrim(i.nombre), ''), '(sin nombre)') as nombre, sum(i.cantidad) as unidades
                from it i where i.menu_item_id is null
               group by 1 order by 2 desc limit 30) x), '[]'::jsonb),
    'productos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'menu_item_id', p.menu_item_id, 'nombre', p.nombre, 'tipo', p.tipo, 'categoria', p.categoria,
               'activo', p.activo, 'unidades', p.unidades, 'pedidos', p.pedidos,
               'estado', case when p.baja is not null then 'descuenta'
                              when p.no_aplica then 'no_aplica'
                              when p.vinculos > 0 then 'receta_vacia'
                              else 'sin_vinculo' end,
               'baja', coalesce(p.baja, '[]'::jsonb),
               'vinculos', coalesce((
                 select jsonb_agg(jsonb_build_object('receta_id', k.receta_id, 'stock_id', k.stock_id,
                                                     'variante_id', k.variante_id, 'cantidad', k.cantidad,
                                                     'nombre', k.nombre, 'vacia', k.vacia) order by k.orden, k.nombre)
                   from vin k where k.menu_item_id = p.menu_item_id), '[]'::jsonb),
               'combo', coalesce((
                 select jsonb_agg(jsonb_build_object('receta_id', c.receta_id, 'nombre', c.nombre, 'porciones', c.porciones) order by c.nombre)
                   from cmb c where c.menu_item_id = p.menu_item_id), '[]'::jsonb),
               -- El mismo producto en la otra carta (mismo nombre), si tiene de dónde copiar.
               'gemelos', case when p.baja is not null then '[]'::jsonb else coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'menu_item_id', g.id, 'nombre', g.nombre, 'tipo', g.tipo,
                          'con_variantes', exists (select 1 from vin k where k.menu_item_id = g.id and k.variante_id is not null),
                          'vinculos', coalesce((
                            select jsonb_agg(jsonb_build_object('receta_id', k.receta_id, 'stock_id', k.stock_id,
                                                                'cantidad', k.cantidad, 'nombre', k.nombre) order by k.orden, k.nombre)
                              from vin k where k.menu_item_id = g.id and k.variante_id is null), '[]'::jsonb),
                          'combo', coalesce((
                            select jsonb_agg(jsonb_build_object('receta_id', c.receta_id, 'nombre', c.nombre, 'porciones', c.porciones) order by c.nombre)
                              from cmb c where c.menu_item_id = g.id), '[]'::jsonb))
                        order by g.tipo, g.nombre)
                   from public.menu_items g
                  where g.id <> p.menu_item_id
                    and lower(regexp_replace(btrim(g.nombre), '\s+', ' ', 'g')) = p.clave
                    and (exists (select 1 from vin k where k.menu_item_id = g.id)
                         or exists (select 1 from cmb c where c.menu_item_id = g.id))), '[]'::jsonb) end)
             order by p.unidades desc, p.nombre, p.tipo)
        from prod p), '[]'::jsonb),
    'sueltos', coalesce((
      select jsonb_agg(jsonb_build_object('stock_id', s.id, 'nombre', s.nombre, 'categoria', s.categoria,
                                          'unidad', s.unidad, 'stock_actual', s.stock_actual,
                                          'en_recetas', coalesce(s.en_recetas, '[]'::jsonb))
             order by s.categoria nulls last, s.nombre)
        from suelto s), '[]'::jsonb)
  ) into v;
  return v;
end
$$;

-- ── Permisos ────────────────────────────────────────────────────────────────
revoke all on function public.stock_usos(uuid) from public, anon;
revoke all on function public.stock_no_borrar_en_uso() from public, anon, authenticated;
revoke all on function public.menu_item_guardar_vinculos(uuid, jsonb) from public, anon;
revoke all on function public.pedido_resincronizar_stock(uuid) from public, anon, authenticated;
revoke all on function public.pedido_items_stock_ins() from public, anon, authenticated;
revoke all on function public.pedido_items_stock_del() from public, anon, authenticated;
revoke all on function public.pedido_items_stock_upd() from public, anon, authenticated;
revoke all on function public.stock_control_descuento(date, date) from public, anon;
grant execute on function public.stock_usos(uuid) to authenticated, service_role;
grant execute on function public.menu_item_guardar_vinculos(uuid, jsonb) to authenticated, service_role;
grant execute on function public.stock_control_descuento(date, date) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: 4 | 3 | t | t
-- (la cuarta: el descuento al cerrar el pedido sigue instalado y activo)
select (select count(*) from pg_trigger
         where not tgisinternal
           and tgname in ('trg_stock_no_borrar_en_uso', 'trg_pedido_items_stock_ins',
                          'trg_pedido_items_stock_del', 'trg_pedido_items_stock_upd')) as triggers,
       (select count(*) from pg_proc
         where pronamespace = 'public'::regnamespace
           and proname in ('stock_usos', 'menu_item_guardar_vinculos', 'stock_control_descuento')) as funciones,
       to_regclass('public.menu_item_sin_stock') is not null as tabla_sin_stock,
       exists (select 1 from pg_trigger
                where tgrelid = 'public.pedidos'::regclass
                  and tgname = 'trg_pedidos_stock_por_estado' and tgenabled = 'O') as descuento_activo;
