-- ════════════════════════════════════════════════════════════════════════════
-- 64a · DIAGNÓSTICO: ¿se está descontando el stock con las ventas?
-- SOLO LEE: no cambia nada. Se puede correr a cualquier hora.
--
-- Devuelve una sola tabla (sección · dato · valor). Copiarla entera.
--
-- Si en vez de la tabla da el error
--     relation "public.menu_item_stock_vinculos" does not exist
-- ya está la respuesta: falta correr el SQL 48 (vínculos de stock desde la
-- carta) y por eso las bebidas no descuentan.
-- ════════════════════════════════════════════════════════════════════════════
with
p30 as (   -- pedidos entregados de los últimos 30 días
  select p.* from public.pedidos p
   where p.estado = 'entregado' and p.created_at > now() - interval '30 days'
),
p7 as (select * from p30 where created_at > now() - interval '7 days'),
it30 as (  -- renglones de esos pedidos
  select pi.*, p.created_at as pedido_at
    from public.pedido_items pi join p30 p on p.id = pi.pedido_id
   where coalesce(pi.cantidad, 0) > 0
),
-- Qué baja UNA unidad de cada producto vendido (sin variante), con LA REGLA.
vendidos as (
  select i.menu_item_id, sum(i.cantidad) as unidades, count(distinct i.pedido_id) as pedidos
    from it30 i where i.menu_item_id is not null group by 1
),
baja as (
  select v.menu_item_id,
         (select count(*) from public.menu_item_stock_vinculos k where k.menu_item_id = v.menu_item_id) as vinculos,
         (select string_agg(distinct s.nombre, ' + ' order by s.nombre)
            from public.menu_item_stock_vinculos k
            left join lateral public.explotar_receta(k.receta_id, 1, true) e on k.receta_id is not null
            join public.stock s on s.id = coalesce(k.stock_id, e.stock_id)
           where k.menu_item_id = v.menu_item_id) as items_que_baja
    from vendidos v
),
detalle as (
  select v.*, m.nombre, m.tipo, m.categoria, b.vinculos, b.items_que_baja,
         exists (select 1 from public.combos c where c.menu_item_id = v.menu_item_id) as es_combo
    from vendidos v
    join public.menu_items m on m.id = v.menu_item_id
    join baja b on b.menu_item_id = v.menu_item_id
),
filas as (
  -- ── 1. Instalación ────────────────────────────────────────────────────────
  select 100 as ord, '1. Instalación' as seccion, 'Trigger que descuenta al cerrar el pedido' as dato,
         coalesce((select case t.tgenabled when 'O' then 'OK (activo)' when 'D' then 'DESACTIVADO' else 'estado ' || t.tgenabled::text end
                     from pg_trigger t
                    where t.tgrelid = 'public.pedidos'::regclass and t.tgname = 'trg_pedidos_stock_por_estado'),
                  'FALTA') as valor
  union all
  select 101, '1. Instalación', 'descontar_stock_pedido lee los vínculos de la carta (SQL 48)',
         coalesce((select case when p.prosrc like '%consumos_stock_pedido%' then 'OK' else 'NO: es la versión vieja' end
                     from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'descontar_stock_pedido'), 'FALTA la función')
  union all
  select 102, '1. Instalación', 'Funciones (consumos / explotar / revertir)',
         (select count(*)::text || ' de 3' from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('consumos_stock_pedido', 'explotar_receta', 'revertir_stock_pedido'))
  -- ── 2. Pedidos ────────────────────────────────────────────────────────────
  union all select 200, '2. Pedidos entregados', 'Últimos 30 días', (select count(*)::text from p30)
  union all select 201, '2. Pedidos entregados', '· con stock descontado', (select count(*)::text from p30 where stock_descontado)
  union all select 202, '2. Pedidos entregados', '· sin nada descontado', (select count(*)::text from p30 where not coalesce(stock_descontado, false))
  union all select 203, '2. Pedidos entregados', '· con ERROR al descontar',
         (select count(*)::text from p30 where jsonb_typeof(descuento_detalle) = 'object' and descuento_detalle ? 'error')
  union all select 204, '2. Pedidos entregados', 'Último error (si hay)',
         coalesce((select to_char(created_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') || ' · ' || left(descuento_detalle ->> 'error', 200)
                     from public.pedidos where jsonb_typeof(descuento_detalle) = 'object' and descuento_detalle ? 'error'
                    order by created_at desc limit 1), 'ninguno')
  union all select 205, '2. Pedidos entregados', 'Últimos 7 días (con descuento / total)',
         (select count(*) filter (where stock_descontado)::text || ' / ' || count(*)::text from p7)
  union all select 206, '2. Pedidos entregados', 'Último pedido que descontó',
         coalesce((select to_char(max(created_at) at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI') from public.pedidos where stock_descontado), 'nunca')
  union all select 207, '2. Pedidos', 'Cobrados pero sin cerrar (no descuentan hasta cerrarse), 30 días',
         (select count(distinct p.id)::text from public.pedidos p join public.pagos g on g.pedido_id = p.id
           where p.created_at > now() - interval '30 days' and p.estado not in ('entregado', 'cancelado'))
  -- ── 3. Lo vendido ─────────────────────────────────────────────────────────
  union all select 300, '3. Vendido en 30 días', 'Renglones vendidos', (select count(*)::text from it30)
  union all select 301, '3. Vendido en 30 días', '· sin producto de la carta (ítem libre o producto borrado)',
         (select count(*)::text from it30 where menu_item_id is null)
  union all select 302, '3. Vendido en 30 días', 'Productos distintos vendidos', (select count(*)::text from detalle)
  union all select 303, '3. Vendido en 30 días', '· que descuentan algo', (select count(*)::text from detalle where items_que_baja is not null)
  union all select 304, '3. Vendido en 30 días', '· que NO descuentan nada', (select count(*)::text from detalle where items_que_baja is null)
  union all select 305, '3. Vendido en 30 días', 'Unidades vendidas que descuentan / que no',
         (select coalesce(sum(unidades) filter (where items_que_baja is not null), 0)::text || ' / ' ||
                 coalesce(sum(unidades) filter (where items_que_baja is null), 0)::text from detalle)
  -- ── 4. La carta ───────────────────────────────────────────────────────────
  union all
  select 400 + row_number() over (order by m.tipo)::int, '4. Carta (productos activos)', 'Tipo «' || m.tipo || '»: con vínculo / total',
         count(*) filter (where exists (select 1 from public.menu_item_stock_vinculos k where k.menu_item_id = m.id))::text || ' / ' || count(*)::text
    from public.menu_items m where m.activo group by m.tipo
  -- ── 5. Vínculos y bebidas ─────────────────────────────────────────────────
  union all select 500, '5. Vínculos', 'Total (a receta / a ítem de inventario)',
         (select count(*)::text || ' (' || count(receta_id)::text || ' / ' || count(stock_id)::text || ')' from public.menu_item_stock_vinculos)
  union all select 501, '5. Vínculos', 'A recetas que no bajan nada (sin ingredientes ni stock propio)',
         (select count(*)::text from public.menu_item_stock_vinculos k
           where k.receta_id is not null and not exists (select 1 from public.explotar_receta(k.receta_id, 1, true)))
  union all select 510, '5. Inventario · Bebidas', 'Ítems en la categoría Bebidas',
         (select count(*)::text from public.stock s where s.tipo_stock = 'materia_prima' and lower(s.categoria) like 'bebida%')
  union all select 511, '5. Inventario · Bebidas', '· que algún producto de la carta descuenta',
         (select count(*)::text from public.stock s
           where s.tipo_stock = 'materia_prima' and lower(s.categoria) like 'bebida%'
             and (exists (select 1 from public.menu_item_stock_vinculos k where k.stock_id = s.id)
               or exists (select 1 from public.receta_ingredientes ri
                           join public.menu_item_stock_vinculos k on k.receta_id = ri.receta_id where ri.stock_id = s.id)))
  union all select 512, '5. Inventario · Bebidas', '· que NINGÚN producto descuenta (no bajan con las ventas)',
         (select count(*)::text from public.stock s
           where s.tipo_stock = 'materia_prima' and lower(s.categoria) like 'bebida%'
             and not (exists (select 1 from public.menu_item_stock_vinculos k where k.stock_id = s.id)
               or exists (select 1 from public.receta_ingredientes ri
                           join public.menu_item_stock_vinculos k on k.receta_id = ri.receta_id where ri.stock_id = s.id)))
  union all select 520, '5. Movimientos', 'Salidas por venta en 30 días / la última',
         (select count(*)::text || ' / ' || coalesce(to_char(max(created_at) at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI'), 'nunca')
            from public.stock_movimientos where pedido_id is not null and tipo = 'salida' and created_at > now() - interval '30 days')
  -- ── 6. Los 40 productos más vendidos y qué descuenta cada uno ─────────────
  union all
  select 600 + (row_number() over (order by d.unidades desc, d.nombre))::int,
         '6. Más vendidos (30 días)',
         d.nombre || ' [' || d.tipo || coalesce(' · ' || d.categoria, '') || '] × ' || d.unidades::text,
         case when d.items_que_baja is not null then 'descuenta: ' || left(d.items_que_baja, 160)
              when d.vinculos > 0 then 'NO DESCUENTA: vinculado a una receta vacía'
              when d.es_combo then 'NO DESCUENTA: es un combo sin «Stock que descuenta»'
              else 'NO DESCUENTA: sin «Stock que descuenta»' end
    from (select * from detalle order by unidades desc, nombre limit 40) d
  -- ── 7. Bebidas del inventario que ningún producto descuenta (hasta 40) ────
  union all
  select 700 + (row_number() over (order by s.nombre))::int, '7. Bebidas que no bajan con las ventas', s.nombre,
         'stock ' || s.stock_actual::text || ' ' || coalesce(s.unidad, '')
    from (select s.* from public.stock s
           where s.tipo_stock = 'materia_prima' and lower(s.categoria) like 'bebida%'
             and not (exists (select 1 from public.menu_item_stock_vinculos k where k.stock_id = s.id)
               or exists (select 1 from public.receta_ingredientes ri
                           join public.menu_item_stock_vinculos k on k.receta_id = ri.receta_id where ri.stock_id = s.id))
           order by s.nombre limit 40) s
)
select seccion, dato, valor from filas order by ord;
