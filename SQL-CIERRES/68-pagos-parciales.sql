-- ════════════════════════════════════════════════════════════════════════════
-- 68 — Pagos parciales de una factura pendiente. Idempotente. = migración 20261221010000.
--
-- CORRER DESPUÉS DEL 60 (gastos fijos) Y DEL 61 (IVA de las compras): usa lo
-- que dejan los dos. Si falta alguno, avisa y no hace nada.
--
-- Pedido de administración (21/12): "cargué esta factura y hoy le transferí
-- $150.000. No la terminé de pagar. Si la semana que viene quiero darle
-- efectivo, quisiera que descuente, y una vez que la saldo, que desaparezca".
-- Hasta hoy un pendiente se pagaba entero o no se pagaba.
--
-- Cómo queda:
--   · Cada pago parcial es UN PAGO MÁS: un renglón pagado, con su fecha, su
--     medio de pago y la caja o la cuenta de donde salió, atado a la factura.
--   · La factura sigue pendiente por LO QUE RESTA. Cuando se paga lo último,
--     queda pagada y sale sola de los pendientes.
--   · Por eso nada de lo que suma plata cambia: Finanzas, el cash flow, el
--     arqueo y el Excel ven pagos comunes, cada uno en su día.
--
--   A) egresos.pago_parcial_de  a qué factura pertenece un pago parcial.
--      egresos.pagado_parcial   cuánto se lleva pagado en partes de una
--                               factura. El total de la factura es
--                               monto + pagado_parcial.
--   B) Reglas: un pago parcial siempre está pagado y no se muda de factura;
--      corregir su monto o anularlo ajusta solo lo que resta de la factura;
--      una factura con pagos parciales no se anula sin anular antes esos pagos.
--   C) pagar_parcial(): registra el pago (con su reflejo en la caja, igual que
--      Registrar pago) y baja lo que resta. Si el pago es por todo lo que
--      resta, la factura queda pagada.
--   D) El IVA de la factura y el monto de los gastos fijos miran el TOTAL de la
--      factura, no lo que resta.
--
-- No modifica ningún pago existente. Sin este SQL el dashboard nuevo funciona
-- igual que antes: el botón «Pago parcial» no aparece. Conviene correrlo de
-- día, antes del servicio: agrega columnas y reglas a la tabla de pagos.
-- Si alguna vez se vuelve a correr el SQL 60 o el 61, después hay que volver a
-- correr este (reponen sus funciones como eran antes de los pagos parciales).
-- ════════════════════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.gastos_fijos') is null then
    raise exception 'Primero hay que correr el SQL 60 (gastos fijos). Después, este.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'egresos'
                    and column_name = 'iva_credito') then
    raise exception 'Primero hay que correr el SQL 61 (IVA de las compras). Después, este.';
  end if;
end
$$;

-- ══ A) LAS COLUMNAS ═════════════════════════════════════════════════════════
alter table public.egresos add column if not exists pago_parcial_de uuid;
alter table public.egresos add column if not exists pagado_parcial numeric(12,2) not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.egresos'::regclass and conname = 'egresos_pago_parcial_de_fkey') then
    alter table public.egresos
      add constraint egresos_pago_parcial_de_fkey
      foreign key (pago_parcial_de) references public.egresos(id);
  end if;
end
$$;

alter table public.egresos drop constraint if exists egresos_pagado_parcial_check;
alter table public.egresos add constraint egresos_pagado_parcial_check check (pagado_parcial >= 0);
alter table public.egresos drop constraint if exists egresos_pago_parcial_no_propio_check;
alter table public.egresos add constraint egresos_pago_parcial_no_propio_check
  check (pago_parcial_de is null or pago_parcial_de <> id);

comment on column public.egresos.pago_parcial_de is
  'Si este pago es un pago parcial, la factura (egreso pendiente) a la que pertenece. Null = pago común.';
comment on column public.egresos.pagado_parcial is
  'Cuánto se lleva pagado en partes de esta factura (suma de sus pagos parciales). Lo mantiene la base. El total de la factura es monto + pagado_parcial: mientras está pendiente, monto es lo que resta.';

create index if not exists egresos_pago_parcial_de_idx
  on public.egresos (pago_parcial_de) where pago_parcial_de is not null;

-- Un importe como se escribe acá: 150.000,00 (para los mensajes y el historial).
create or replace function public.kiku_pesos(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(to_char(coalesce(p, 0), 'FM999,999,999,990.00'), ',.', '.,')
$$;

-- ══ B) LAS REGLAS ═══════════════════════════════════════════════════════════
-- Antes de guardar: qué puede ser un pago parcial y qué no.
create or replace function public.egresos_parcial_guardas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_factura public.egresos%rowtype;
  v_sync    boolean := coalesce(current_setting('app.parcial_sync', true), '') = '1';
begin
  if TG_OP = 'DELETE' then
    if exists (select 1 from public.egresos h where h.pago_parcial_de = OLD.id) then
      raise exception 'Esta factura tiene pagos parciales. Para anularla, anulá primero esos pagos (cada uno devuelve su plata a la caja de donde salió). Si solo querés deshacer el último pago, dejala otra vez pendiente con el lápiz.';
    end if;
    return OLD;
  end if;

  -- pagado_parcial lo lleva la base: nadie lo escribe a mano.
  if not v_sync then
    if TG_OP = 'INSERT' then
      NEW.pagado_parcial := 0;
    else
      NEW.pagado_parcial := OLD.pagado_parcial;
    end if;
  end if;

  if TG_OP = 'UPDATE' and OLD.pago_parcial_de is not null
     and NEW.pago_parcial_de is distinct from OLD.pago_parcial_de then
    raise exception 'Un pago parcial no se puede pasar a otra factura ni soltar de la suya. Si está mal, anulalo (el importe vuelve a la factura) y cargalo donde corresponde.';
  end if;

  if NEW.pago_parcial_de is null then
    return NEW;
  end if;

  -- De acá para abajo, NEW es un pago parcial.
  if NEW.estado <> 'pagado' then
    raise exception 'Un pago parcial no puede quedar pendiente: es plata que ya se pagó. Si ese pago no se hizo, anulalo y el importe vuelve a la factura.';
  end if;
  if NEW.iva_credito is not null then
    raise exception 'El IVA se carga en la factura, no en cada pago parcial.';
  end if;
  if TG_OP = 'UPDATE' and OLD.pagado_parcial > 0 then
    raise exception 'Una factura que ya tiene pagos parciales no puede pasar a ser un pago parcial de otra.';
  end if;

  if TG_OP = 'INSERT' or OLD.pago_parcial_de is null then
    select * into v_factura from public.egresos where id = NEW.pago_parcial_de for update;
    if not found then
      raise exception 'No encontré la factura de ese pago parcial.';
    end if;
    if v_factura.pago_parcial_de is not null then
      raise exception 'Un pago parcial no puede colgar de otro pago parcial: va en la factura.';
    end if;
    if v_factura.estado <> 'pendiente' then
      raise exception 'Esa factura ya está pagada: no queda nada pendiente para un pago parcial.';
    end if;
  end if;

  return NEW;
end
$$;

drop trigger if exists trg_egresos_00_parcial_guardas on public.egresos;
create trigger trg_egresos_00_parcial_guardas
  before insert or update or delete on public.egresos
  for each row execute function public.egresos_parcial_guardas();

-- Después de guardar: lo que resta de la factura sigue a sus pagos parciales.
--   · se agrega un pago parcial      → resta baja, pagado_parcial sube
--   · se corrige el monto de uno     → se ajusta por la diferencia
--   · se anula uno                   → el importe vuelve a lo que resta
-- Si la factura ya quedó pagada, lo que resta no se toca (es su último pago):
-- solo se lleva la cuenta de lo pagado en partes.
create or replace function public.egresos_parcial_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_factura uuid;
  v_delta   numeric := 0;
  v_motivo  text;
  v_estado  text;
  v_resta   numeric;
  v_previo  text;
begin
  if TG_OP = 'DELETE' then
    if OLD.pago_parcial_de is null then return null; end if;
    v_factura := OLD.pago_parcial_de;
    v_delta   := -OLD.monto;
    v_motivo  := 'Se anuló un pago parcial de $' || public.kiku_pesos(OLD.monto) || ': el importe vuelve a la factura.';
  elsif TG_OP = 'INSERT' or OLD.pago_parcial_de is null then
    if NEW.pago_parcial_de is null then return null; end if;
    v_factura := NEW.pago_parcial_de;
    v_delta   := NEW.monto;
    v_motivo  := 'Pago parcial de $' || public.kiku_pesos(NEW.monto) || '.';
  else
    if NEW.monto = OLD.monto then return null; end if;
    v_factura := NEW.pago_parcial_de;
    v_delta   := NEW.monto - OLD.monto;
    v_motivo  := 'Se corrigió un pago parcial: de $' || public.kiku_pesos(OLD.monto)
                 || ' a $' || public.kiku_pesos(NEW.monto) || '.';
  end if;

  select estado, monto into v_estado, v_resta from public.egresos where id = v_factura for update;
  if not found then
    return null;
  end if;

  if v_estado = 'pendiente' and v_resta - v_delta <= 0 then
    raise exception 'Con ese importe el pago parcial cubre todo lo que queda por pagar de la factura ($%) o más. Tiene que ser menor; para pagar todo lo que queda, marcá la factura como pagada.',
      public.kiku_pesos(case when TG_OP = 'UPDATE' and OLD.pago_parcial_de is not null then v_resta + OLD.monto else v_resta end);
  end if;

  v_previo := current_setting('app.motivo_edicion', true);
  perform set_config('app.motivo_edicion', v_motivo, true);
  perform set_config('app.parcial_sync', '1', true);
  update public.egresos
     set pagado_parcial = greatest(pagado_parcial + v_delta, 0),
         monto = case when estado = 'pendiente' then monto - v_delta else monto end
   where id = v_factura;
  perform set_config('app.parcial_sync', '', true);
  perform set_config('app.motivo_edicion', coalesce(v_previo, ''), true);
  return null;
end
$$;

drop trigger if exists trg_egresos_parcial_sync on public.egresos;
create trigger trg_egresos_parcial_sync
  after insert or delete or update of monto, pago_parcial_de on public.egresos
  for each row execute function public.egresos_parcial_sync();

-- ══ C) pagar_parcial() ══════════════════════════════════════════════════════
-- Un pago a cuenta de una factura pendiente. Va por registrar_pago(), así que
-- el reflejo en la caja del día, la caja fuerte o la cuenta del banco es el de
-- cualquier pago. Si el importe es todo lo que resta, es el último pago: la
-- factura queda pagada (por editar_pago()).
create or replace function public.pagar_parcial(
  p_egreso_id  uuid,
  p_monto      numeric,
  p_medio_pago text default 'efectivo',
  p_fecha      date default null,
  p_origen     text default 'auto',
  p_cuenta_id  uuid default null,
  p_notas      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f      public.egresos%rowtype;
  v_res    jsonb;
  v_pago   uuid;
  v_monto  numeric := round(p_monto, 2);
  v_hoy    date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_fecha  date := coalesce(p_fecha, (now() at time zone 'America/Argentina/Buenos_Aires')::date);
  v_notas  text := nullif(btrim(coalesce(p_notas, '')), '');
begin
  if not (public.tiene_permiso('pagos', 'editar') or public.is_finanzas_user()) then
    raise exception 'No tenés permiso para registrar pagos.';
  end if;

  select * into v_f from public.egresos where id = p_egreso_id for update;
  if not found then
    raise exception 'No encontré esa factura.';
  end if;
  if v_f.pago_parcial_de is not null then
    raise exception 'Eso ya es un pago parcial. El pago parcial se carga en la factura pendiente.';
  end if;
  if v_f.estado <> 'pendiente' then
    raise exception 'Esa factura ya está pagada: no queda nada pendiente.';
  end if;
  if v_monto is null or v_monto <= 0 then
    raise exception 'El monto tiene que ser mayor a cero.';
  end if;
  if v_monto > v_f.monto then
    raise exception 'El pago ($%) es más de lo que resta pagar de la factura ($%).',
      public.kiku_pesos(v_monto), public.kiku_pesos(v_f.monto);
  end if;
  if v_fecha > v_hoy then
    raise exception 'La fecha del pago no puede ser futura.';
  end if;

  -- Todo lo que resta: es el último pago y la factura queda saldada.
  if v_monto = v_f.monto then
    v_res := public.editar_pago(
      p_egreso_id, v_f.categoria, v_f.descripcion, v_f.monto, p_medio_pago, 'pagado', v_fecha,
      v_f.proveedor_id, v_f.empleado_id, v_f.subtipo, v_f.periodo, null, v_f.comprobante_nro,
      case when v_notas is null then v_f.notas
           else concat_ws(' · ', nullif(btrim(coalesce(v_f.notas, '')), ''), v_notas) end,
      p_origen,
      case when v_f.pagado_parcial > 0 then 'Último pago de la factura: quedó saldada.'
           else 'Se pagó completa.' end,
      p_cuenta_id);
    return v_res || jsonb_build_object(
      'factura_id', p_egreso_id, 'pago_id', p_egreso_id, 'saldada', true, 'monto', v_monto,
      'resta', 0, 'pagado', v_f.monto + v_f.pagado_parcial, 'total', v_f.monto + v_f.pagado_parcial);
  end if;

  v_res := public.registrar_pago(
    v_f.categoria, v_f.descripcion || ' · pago parcial', v_monto, p_medio_pago, 'pagado', v_fecha,
    v_f.proveedor_id, v_f.empleado_id, v_f.subtipo, v_f.periodo, null, v_f.comprobante_nro,
    v_notas, p_origen, p_cuenta_id);
  v_pago := (v_res ->> 'egreso_id')::uuid;

  -- Al atarlo a la factura, la sincronización baja lo que resta. El motivo
  -- queda en el historial del pago, para que se sepa de qué factura es.
  perform set_config('app.motivo_edicion',
    'Pago parcial de la factura «' || v_f.descripcion || '» ($' || public.kiku_pesos(v_f.monto + v_f.pagado_parcial) || ').', true);
  update public.egresos set pago_parcial_de = p_egreso_id where id = v_pago;
  perform set_config('app.motivo_edicion', '', true);

  select * into v_f from public.egresos where id = p_egreso_id;
  return v_res || jsonb_build_object(
    'factura_id', p_egreso_id, 'pago_id', v_pago, 'saldada', false, 'monto', v_monto,
    'resta', v_f.monto, 'pagado', v_f.pagado_parcial, 'total', v_f.monto + v_f.pagado_parcial);
end
$$;

comment on function public.pagar_parcial(uuid, numeric, text, date, text, uuid, text) is
  'Pago a cuenta de una factura pendiente: crea un pago común atado a la factura y baja lo que resta. Si es por todo lo que resta, la factura queda pagada.';

-- ══ D) EL TOTAL DE LA FACTURA ═══════════════════════════════════════════════
-- El IVA es de la factura entera: se compara con el total, no con lo que resta
-- (si no, al pagar una parte el IVA "no entraba" en el monto).
create or replace function public.egresos_iva_validar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if NEW.iva_credito is not null and NEW.iva_credito > NEW.monto + coalesce(NEW.pagado_parcial, 0) then
    raise exception 'El IVA de la factura ($%) no puede ser mayor que el monto del pago ($%). Corregí el IVA o el monto.',
      NEW.iva_credito, NEW.monto + coalesce(NEW.pagado_parcial, 0);
  end if;
  if NEW.iva_credito is null then
    NEW.iva_alicuota := null;
    NEW.factura_fecha := null;
  end if;
  return NEW;
end
$$;

create or replace function public.iva_compras_resumen(p_desde date, p_hasta date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  if not (public.tiene_permiso('pagos', 'ver') or public.tiene_permiso('finanzas', 'ver') or public.is_finanzas_user()) then
    raise exception 'No tenés permiso para ver el IVA de las compras.';
  end if;
  select jsonb_build_object(
           'facturas', count(*),
           'total', coalesce(sum(e.monto + e.pagado_parcial), 0),
           'iva', coalesce(sum(e.iva_credito), 0),
           'sin_iva', coalesce(sum(e.monto + e.pagado_parcial - e.iva_credito), 0),
           'por_alicuota', coalesce((
             select jsonb_object_agg(a.alicuota, jsonb_build_object('facturas', a.n, 'iva', a.iva, 'total', a.total))
               from (select coalesce(x.iva_alicuota, 'mixto') as alicuota, count(*) as n,
                            sum(x.iva_credito) as iva, sum(x.monto + x.pagado_parcial) as total
                       from public.egresos x
                      where x.iva_credito is not null
                        and x.factura_fecha between p_desde and p_hasta
                      group by 1) a), '{}'::jsonb))
    into v
    from public.egresos e
   where e.iva_credito is not null
     and e.factura_fecha between p_desde and p_hasta;
  return v;
end
$$;

-- El gasto fijo aprende el monto de lo último que se pagó: si el mes se pagó
-- en partes, ese monto es el total, no el último pago.
create or replace function public.egresos_gasto_fijo_monto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_periodo text;
  v_total   numeric := NEW.monto + coalesce(NEW.pagado_parcial, 0);
begin
  if NEW.gasto_fijo_id is null or NEW.estado <> 'pagado' or NEW.medio_pago = 'canje' or NEW.monto <= 0 then
    return NEW;
  end if;
  if TG_OP = 'UPDATE' and OLD.estado = 'pagado' and OLD.monto = NEW.monto then
    return NEW;
  end if;
  select m.periodo into v_periodo from public.gastos_fijos_meses m where m.egreso_id = NEW.id limit 1;
  v_periodo := coalesce(v_periodo, NEW.periodo, to_char(coalesce(NEW.vencimiento, NEW.fecha), 'YYYY-MM'));
  if exists (
    select 1
      from public.gastos_fijos_meses m
      join public.egresos e on e.id = m.egreso_id
     where m.gasto_fijo_id = NEW.gasto_fijo_id
       and m.periodo > v_periodo
       and e.estado = 'pagado'
       and e.medio_pago <> 'canje'
  ) then
    return NEW;
  end if;
  update public.gastos_fijos
     set monto = v_total, updated_at = now()
   where id = NEW.gasto_fijo_id
     and monto is distinct from v_total
     and v_total < 10000000000;
  return NEW;
end
$$;

-- ══ Permisos ════════════════════════════════════════════════════════════════
revoke all on function public.kiku_pesos(numeric) from public, anon;
grant execute on function public.kiku_pesos(numeric) to authenticated, service_role;
revoke all on function public.egresos_parcial_guardas() from public, anon, authenticated;
revoke all on function public.egresos_parcial_sync() from public, anon, authenticated;
revoke all on function public.pagar_parcial(uuid, numeric, text, date, text, uuid, text) from public, anon;
grant execute on function public.pagar_parcial(uuid, numeric, text, date, text, uuid, text) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: 2 | 2 | t | t | t | 0
-- (la última columna: facturas con pagos parciales; recién corrido, ninguna).
select (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'egresos'
           and column_name in ('pago_parcial_de', 'pagado_parcial')) as columnas,
       (select count(*) from pg_trigger
         where tgrelid = 'public.egresos'::regclass and not tgisinternal
           and tgname in ('trg_egresos_00_parcial_guardas', 'trg_egresos_parcial_sync')) as reglas,
       to_regprocedure('public.pagar_parcial(uuid, numeric, text, date, text, uuid, text)') is not null as pagar_parcial,
       (select prosrc like '%pagado_parcial%' from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'egresos_iva_validar') as iva_sobre_el_total,
       (select prosrc like '%pagado_parcial%' from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'egresos_gasto_fijo_monto') as gasto_fijo_sobre_el_total,
       (select count(*) from public.egresos where pagado_parcial > 0) as facturas_con_pagos_parciales;
