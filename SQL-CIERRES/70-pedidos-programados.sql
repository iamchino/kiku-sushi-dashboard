-- ══════════════════════════════════════════════════════════════════════════
-- 70 — Pedidos programados para otro día y pagos adelantados. Idempotente.
--      = migración 20261222000000.
--
-- Pedido de Noe (22/12, por audio): "los pedidos que están reservando los fui
-- agregando al sistema y quedan ahí como sin asignar. ¿Podemos tener una
-- sección que diga «pedidos programados»? Me dicen «quiero este pedido de acá
-- a dos semanas» y ya me lo pagan. Quiero tener una agenda, y que eso no
-- modifique la caja hasta que yo cierre el pedido".
--
-- Qué pasaba: un pedido para otro día se cargaba como uno de hoy. Iba a la
-- cocina hoy, el día del pedido ya no estaba en ninguna lista, y si se cobraba
-- para dejar asentado que estaba pago, el cobro entraba a la caja de hoy (o
-- quedaba en "Pedidos cobrados sin turno" esperando que alguien lo asigne).
--
-- Cómo queda:
--   A) Un pedido para llevar o delivery con «Horario de salida» de MAÑANA EN
--      ADELANTE es un pedido programado: su fecha (created_at) pasa a ser el
--      día y la hora para los que se pidió. Con eso solo, todo lo que el
--      sistema ordena por fecha lo pone en su día: Órdenes, Cocina, Caja,
--      Analíticas. Hasta ese día vive en Órdenes → Programados. Cuándo se
--      cargó queda en pedidos.cargado_at.
--      Si se cierra o se cancela antes de su día, o se le saca el horario,
--      pasa a hoy.
--      Los pedidos que entran por la web no cambian (ya tienen su tope de 3
--      días); si después se reprograman desde el dashboard, sí.
--   B) pedido_adelantos: la plata que el cliente pagó por adelantado. NO es un
--      cobro: no entra a la caja, ni al arqueo, ni a Finanzas.
--   C) Al cerrar el pedido (pasa a «entregado»), cada adelanto entra como un
--      cobro común, en el turno de caja abierto en ese momento. Lo hace la
--      base, así que no depende de por dónde se cierre el pedido.
--   D) pedido_programar(): pasa a programado un pedido que ya estaba cargado,
--      aunque esté cobrado o cerrado: el cobro se convierte en pago adelantado
--      (sale de la caja de hoy o de "sin turno") y el pedido vuelve a quedar
--      abierto para su día. No toca un cobro que ya entró en un turno cerrado.
--
-- No modifica ningún pedido ni ningún cobro existente. Sin este SQL el
-- dashboard nuevo funciona igual que antes (la pestaña Programados avisa que
-- falta). Conviene correrlo de día, antes del servicio: agrega una regla a la
-- tabla de pedidos y una columna a la de cobros.
-- ══════════════════════════════════════════════════════════════════════════

do $$
begin
  if to_regprocedure('public.puede_tabla(text, text)') is null then
    raise exception 'Falta la matriz de permisos (puede_tabla). Avisale a Manu antes de seguir.';
  end if;
  if to_regclass('public.caja_turnos') is null or to_regclass('public.pagos') is null then
    raise exception 'Faltan las tablas de caja y de cobros. Avisale a Manu antes de seguir.';
  end if;
end
$$;

-- ══ A) EL DÍA DEL PEDIDO ══════════════════════════════════════════════════
alter table public.pedidos add column if not exists cargado_at timestamptz;

comment on column public.pedidos.cargado_at is
  'Solo en pedidos programados para otro día: cuándo se cargó. En esos pedidos created_at es el día y la hora para los que se pidió. Null = pedido común (created_at es cuándo se cargó).';

-- Día de servicio: la madrugada cuenta para la noche anterior (hasta las 6).
create or replace function public.kiku_dia_servicio(p timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select ((p at time zone 'America/Argentina/Buenos_Aires') - interval '6 hours')::date
$$;

-- Plata en palabras: 150000 → 150.000,00 (la misma del SQL 68).
create or replace function public.kiku_pesos(p numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(to_char(coalesce(p, 0), 'FM999,999,999,990.00'), ',.', '.,')
$$;

-- SECURITY DEFINER: corre también cuando el pedido lo inserta la web (anon),
-- que no tiene permiso sobre las funciones de adentro. Solo toca la fila nueva.
create or replace function public.pedidos_programado_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activo boolean := NEW.estado in ('pendiente', 'preparando', 'listo');
  v_futuro boolean := NEW.programado_para is not null
    and public.kiku_dia_servicio(NEW.programado_para) > public.kiku_dia_servicio(now());
begin
  -- Una mesa no se programa.
  if NEW.mesa_id is not null or coalesce(NEW.canal, '') = 'salon' then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    -- Lo que entra por la web sigue como hasta hoy.
    if coalesce(NEW.origen, 'dashboard') = 'web' then
      return NEW;
    end if;
    if v_activo and v_futuro then
      NEW.cargado_at := coalesce(NEW.cargado_at, NEW.created_at, now());
      NEW.created_at := NEW.programado_para;
    end if;
    return NEW;
  end if;

  if v_activo and v_futuro then
    -- Se programó, se le cambió la fecha o volvió de la papelera.
    if (NEW.programado_para is distinct from OLD.programado_para
        or NEW.created_at is distinct from OLD.created_at
        or OLD.estado = 'cancelado')
       and NEW.created_at is distinct from NEW.programado_para then
      NEW.cargado_at := coalesce(OLD.cargado_at, OLD.created_at);
      NEW.created_at := NEW.programado_para;
    end if;
  elsif OLD.created_at > now() and NEW.created_at is not distinct from OLD.created_at then
    -- Estaba guardado para más adelante y dejó de estarlo: se cerró o se
    -- canceló antes de su hora, o le sacaron el horario. Pasa a hoy.
    if (NEW.estado in ('entregado', 'cancelado') and NEW.estado is distinct from OLD.estado)
       or NEW.programado_para is distinct from OLD.programado_para then
      NEW.cargado_at := coalesce(OLD.cargado_at, now());
      NEW.created_at := now();
    end if;
  end if;
  return NEW;
end
$$;

drop trigger if exists trg_pedidos_05_programado on public.pedidos;
create trigger trg_pedidos_05_programado
  before insert or update on public.pedidos
  for each row execute function public.pedidos_programado_sync();

create index if not exists pedidos_programado_para_idx
  on public.pedidos (programado_para) where programado_para is not null;

-- ══ B) LOS PAGOS ADELANTADOS ══════════════════════════════════════════════
create table if not exists public.pedido_adelantos (
  id               uuid primary key default gen_random_uuid(),
  pedido_id        uuid not null references public.pedidos(id) on delete cascade,
  medio_pago       text not null,
  monto            numeric(12,2) not null,
  numero_operacion text,
  notas            text,
  recibido_el      date not null default ((now() at time zone 'America/Argentina/Buenos_Aires')::date),
  aplicado_at      timestamptz,
  anulado_at       timestamptz,
  anulado_por      uuid,
  usuario_id       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  constraint pedido_adelantos_medio_check
    check (medio_pago in ('efectivo', 'transferencia', 'tarjeta_debito', 'tarjeta_credito')),
  constraint pedido_adelantos_monto_check check (monto > 0)
);

comment on table public.pedido_adelantos is
  'Plata que el cliente pagó por adelantado por un pedido que todavía no se cerró. No es un cobro: entra a la caja (como fila de pagos) recién cuando el pedido pasa a entregado.';
comment on column public.pedido_adelantos.aplicado_at is
  'Cuándo entró a la caja (al cerrar el pedido). Null = todavía no.';

create index if not exists pedido_adelantos_pedido_idx on public.pedido_adelantos (pedido_id);

alter table public.pedido_adelantos enable row level security;

drop policy if exists "adelantos lectura" on public.pedido_adelantos;
create policy "adelantos lectura" on public.pedido_adelantos
  for select to authenticated
  using ((select public.puede_tabla('pedidos', 'ver')) or (select public.puede_tabla('pagos', 'ver')));

-- Se escribe solo por las funciones de abajo.
revoke all on public.pedido_adelantos from public, anon, authenticated;
grant select on public.pedido_adelantos to authenticated;
grant all on public.pedido_adelantos to service_role;

-- De qué adelanto viene un cobro (para no duplicarlo al cerrar dos veces).
alter table public.pagos add column if not exists adelanto_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.pagos'::regclass and conname = 'pagos_adelanto_id_fkey') then
    alter table public.pagos
      add constraint pagos_adelanto_id_fkey
      foreign key (adelanto_id) references public.pedido_adelantos(id) on delete set null;
  end if;
end
$$;

create index if not exists pagos_adelanto_idx on public.pagos (adelanto_id) where adelanto_id is not null;

comment on column public.pagos.adelanto_id is
  'Si este cobro viene de un pago adelantado (pedido_adelantos), cuál. Null = cobro común.';

-- Anotar un pago adelantado.
create or replace function public.pedido_adelanto_registrar(
  p_pedido_id        uuid,
  p_monto            numeric,
  p_medio_pago       text default 'transferencia',
  p_numero_operacion text default null,
  p_notas            text default null,
  p_recibido_el      date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ped    public.pedidos%rowtype;
  v_hoy    date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_fecha  date := coalesce(p_recibido_el, (now() at time zone 'America/Argentina/Buenos_Aires')::date);
  v_medio  text := lower(trim(coalesce(p_medio_pago, '')));
  v_nro    text := nullif(trim(coalesce(p_numero_operacion, '')), '');
  v_monto  numeric := round(coalesce(p_monto, 0), 2);
  v_total  numeric;
  v_ya     numeric;
  v_cobro  numeric;
  v_id     uuid;
begin
  if not (public.puede_tabla('pagos', 'editar') or public.is_finanzas_user()) then
    raise exception 'Tu usuario no puede registrar cobros.';
  end if;
  select * into v_ped from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'No se encontró el pedido.';
  end if;
  if v_ped.estado = 'cancelado' then
    raise exception 'Este pedido está cancelado.';
  end if;
  if v_ped.estado = 'entregado' then
    raise exception 'Este pedido ya está cerrado. Para pasarlo a programado con su cobro como pago adelantado, usá «Programar».';
  end if;
  if v_ped.mesa_id is not null or coalesce(v_ped.canal, '') = 'salon' then
    raise exception 'Los pagos adelantados son para pedidos para llevar o delivery, no para una mesa.';
  end if;
  if v_medio not in ('efectivo', 'transferencia', 'tarjeta_debito', 'tarjeta_credito') then
    raise exception 'Medio de pago inválido: %.', coalesce(p_medio_pago, '(vacío)');
  end if;
  if v_medio in ('tarjeta_debito', 'tarjeta_credito') and v_nro is null then
    raise exception 'Falta el número de operación del posnet.';
  end if;
  if v_monto <= 0 then
    raise exception 'El monto tiene que ser mayor a cero.';
  end if;
  if v_fecha > v_hoy then
    raise exception 'La fecha en que pagó no puede ser futura.';
  end if;

  select coalesce(sum(p.monto), 0) into v_cobro
    from public.pagos p where p.pedido_id = p_pedido_id and p.adelanto_id is null;
  if v_cobro > 0 then
    raise exception 'Este pedido ya tiene un cobro cargado ($%). Para dejarlo como pago adelantado, usá «Programar».',
      public.kiku_pesos(v_cobro);
  end if;

  v_total := coalesce(v_ped.total, 0);
  select coalesce(sum(a.monto), 0) into v_ya
    from public.pedido_adelantos a where a.pedido_id = p_pedido_id and a.anulado_at is null;
  if v_total <= 0 then
    raise exception 'El pedido todavía no tiene importe: cargale los productos primero.';
  end if;
  if v_ya + v_monto > v_total + 0.5 then
    if v_ya >= v_total - 0.5 then
      raise exception 'Este pedido ya está pago por adelantado ($%).', public.kiku_pesos(v_ya);
    end if;
    raise exception 'El pedido es de $% y ya tiene $% adelantados: como mucho se pueden anotar $%.',
      public.kiku_pesos(v_total), public.kiku_pesos(v_ya), public.kiku_pesos(v_total - v_ya);
  end if;

  insert into public.pedido_adelantos (pedido_id, medio_pago, monto, numero_operacion, notas, recibido_el, usuario_id)
  values (p_pedido_id, v_medio, v_monto, v_nro, nullif(trim(coalesce(p_notas, '')), ''), v_fecha, auth.uid())
  returning id into v_id;

  return jsonb_build_object(
    'adelanto_id', v_id, 'pedido_id', p_pedido_id, 'total', v_total,
    'adelantado', v_ya + v_monto, 'resta', greatest(v_total - v_ya - v_monto, 0));
end
$$;

-- Anular un pago adelantado (queda guardado como anulado).
create or replace function public.pedido_adelanto_anular(p_adelanto_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a      public.pedido_adelantos%rowtype;
  v_estado text;
  v_total  numeric;
  v_ya     numeric;
begin
  if not (public.puede_tabla('pagos', 'editar') or public.is_finanzas_user()) then
    raise exception 'Tu usuario no puede registrar cobros.';
  end if;
  select * into v_a from public.pedido_adelantos where id = p_adelanto_id for update;
  if not found then
    raise exception 'No se encontró ese pago adelantado.';
  end if;
  if v_a.anulado_at is not null then
    raise exception 'Ese pago adelantado ya estaba anulado.';
  end if;
  select estado, coalesce(total, 0) into v_estado, v_total from public.pedidos where id = v_a.pedido_id for update;
  if v_estado = 'entregado' then
    raise exception 'El pedido ya está cerrado y este adelanto ya entró a la caja. Para corregirlo, reabrí el pedido.';
  end if;

  update public.pedido_adelantos
     set anulado_at = now(), anulado_por = auth.uid()
   where id = p_adelanto_id;
  -- Si el pedido se había cerrado y se reabrió, el cobro que salió de este
  -- adelanto se va con él.
  delete from public.pagos where adelanto_id = p_adelanto_id;

  select coalesce(sum(a.monto), 0) into v_ya
    from public.pedido_adelantos a where a.pedido_id = v_a.pedido_id and a.anulado_at is null;
  return jsonb_build_object('pedido_id', v_a.pedido_id, 'total', v_total,
    'adelantado', v_ya, 'resta', greatest(v_total - v_ya, 0));
end
$$;

-- ══ C) AL CERRAR EL PEDIDO, EL ADELANTO ENTRA A LA CAJA ═══════════════════
create or replace function public.pedidos_adelantos_a_caja()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adel  numeric;
  v_cobro numeric;
begin
  if NEW.estado = 'entregado' and OLD.estado is distinct from 'entregado' then
    select coalesce(sum(a.monto), 0) into v_adel
      from public.pedido_adelantos a
     where a.pedido_id = NEW.id and a.anulado_at is null
       and not exists (select 1 from public.pagos p where p.adelanto_id = a.id);
    if v_adel > 0 then
      select coalesce(sum(p.monto), 0) into v_cobro
        from public.pagos p where p.pedido_id = NEW.id and p.adelanto_id is null;
      -- Si lo que se cobró al cerrar ya cubre el total por sí solo (un
      -- dispositivo con la versión vieja cobra todo junto), el adelanto no se
      -- suma otra vez.
      if v_cobro < coalesce(NEW.total, 0) - 0.5 then
        insert into public.pagos (pedido_id, medio_pago, numero_operacion, monto, notas, adelanto_id, usuario_id)
        select a.pedido_id, a.medio_pago, a.numero_operacion, a.monto,
               'Pago adelantado del ' || to_char(a.recibido_el, 'DD/MM')
                 || coalesce(' · ' || nullif(trim(a.notas), ''), ''),
               a.id, a.usuario_id
          from public.pedido_adelantos a
         where a.pedido_id = NEW.id and a.anulado_at is null
           and not exists (select 1 from public.pagos p where p.adelanto_id = a.id)
         order by a.created_at;
      end if;
    end if;
    update public.pedido_adelantos
       set aplicado_at = now()
     where pedido_id = NEW.id and anulado_at is null and aplicado_at is null;
  elsif OLD.estado = 'entregado' and NEW.estado is distinct from 'entregado' then
    -- Se reabrió: los adelantos vuelven a estar "por entrar" (el cobro que
    -- dejaron sigue hasta que se vuelva a cobrar o a cerrar).
    update public.pedido_adelantos
       set aplicado_at = null
     where pedido_id = NEW.id and anulado_at is null and aplicado_at is not null;
  end if;
  return NEW;
end
$$;

drop trigger if exists trg_pedidos_adelantos_a_caja on public.pedidos;
create trigger trg_pedidos_adelantos_a_caja
  after update of estado on public.pedidos
  for each row execute function public.pedidos_adelantos_a_caja();

-- ══ D) PROGRAMAR UN PEDIDO QUE YA ESTABA CARGADO ══════════════════════════
create or replace function public.pedido_programar(p_pedido_id uuid, p_para timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ped        public.pedidos%rowtype;
  v_pago       record;
  v_turno_est  text;
  v_turno_dia  date;
  v_creados    int := 0;
  v_reabierto  boolean := false;
  v_adelantado numeric;
begin
  if not (public.puede_tabla('pedidos', 'editar') or public.is_finanzas_user()) then
    raise exception 'Tu usuario no puede modificar pedidos.';
  end if;
  if p_para is null then
    raise exception 'Falta el día y la hora del pedido.';
  end if;
  if public.kiku_dia_servicio(p_para) <= public.kiku_dia_servicio(now()) then
    raise exception 'Elegí una fecha de mañana en adelante. Si es para hoy, alcanza con el «Horario de salida» del pedido.';
  end if;
  if p_para > now() + interval '366 days' then
    raise exception 'Esa fecha queda a más de un año. Revisala.';
  end if;

  select * into v_ped from public.pedidos where id = p_pedido_id for update;
  if not found then
    raise exception 'No se encontró el pedido.';
  end if;
  if v_ped.estado = 'cancelado' then
    raise exception 'Este pedido está cancelado. Restauralo de la papelera primero.';
  end if;
  if v_ped.mesa_id is not null or coalesce(v_ped.canal, '') = 'salon' then
    raise exception 'Una mesa no se programa: es para pedidos para llevar o delivery.';
  end if;
  if exists (select 1 from public.comprobantes_fiscales cf
              where cf.pedido_id = p_pedido_id and cf.estado = 'autorizado'
                and cf.tipo_cbte in (1, 6, 11))
     and (v_ped.estado = 'entregado' or exists (select 1 from public.pagos p where p.pedido_id = p_pedido_id)) then
    raise exception 'Este pedido ya está facturado: no se puede pasar a programado.';
  end if;

  -- El cobro que tenga pasa a ser pago adelantado.
  if exists (select 1 from public.pagos p where p.pedido_id = p_pedido_id)
     and not (public.puede_tabla('pagos', 'editar') or public.is_finanzas_user()) then
    raise exception 'Este pedido ya está cobrado y tu usuario no puede modificar cobros.';
  end if;
  for v_pago in
    select p.* from public.pagos p where p.pedido_id = p_pedido_id order by p.created_at
  loop
    if v_pago.medio_pago not in ('efectivo', 'transferencia', 'tarjeta_debito', 'tarjeta_credito') then
      raise exception 'Este pedido se cobró con «%»: ese cobro no se puede pasar a pago adelantado.', v_pago.medio_pago;
    end if;
    if v_pago.caja_turno_id is not null then
      select t.estado, t.business_date into v_turno_est, v_turno_dia
        from public.caja_turnos t where t.id = v_pago.caja_turno_id;
      if v_turno_est = 'cerrado' then
        raise exception 'El cobro de este pedido ya entró en un turno de caja cerrado (el del %). Para programarlo, primero hay que reabrir ese turno.',
          to_char(v_turno_dia, 'DD/MM');
      end if;
    end if;
    if v_pago.adelanto_id is null and v_pago.monto > 0 then
      insert into public.pedido_adelantos (pedido_id, medio_pago, monto, numero_operacion, notas, recibido_el, usuario_id)
      values (p_pedido_id, v_pago.medio_pago, v_pago.monto, v_pago.numero_operacion, v_pago.notas,
              (v_pago.created_at at time zone 'America/Argentina/Buenos_Aires')::date, v_pago.usuario_id);
      v_creados := v_creados + 1;
    end if;
    delete from public.pagos where id = v_pago.id;
  end loop;

  -- "Ya cobrada, no afecta la caja": el medio que tenía anotado pasa a ser el adelanto.
  if v_ped.afecta_caja is false then
    if v_ped.medio_pago in ('efectivo', 'transferencia', 'tarjeta_debito', 'tarjeta_credito')
       and coalesce(v_ped.total, 0) > 0
       and not exists (select 1 from public.pedido_adelantos a
                        where a.pedido_id = p_pedido_id and a.anulado_at is null) then
      insert into public.pedido_adelantos (pedido_id, medio_pago, monto, numero_operacion, notas, recibido_el, usuario_id)
      values (p_pedido_id, v_ped.medio_pago, v_ped.total,
              case when v_ped.medio_pago like 'tarjeta%' then 's/n' end,
              'Estaba cargada como ya cobrada',
              least((coalesce(v_ped.cargado_at, v_ped.created_at) at time zone 'America/Argentina/Buenos_Aires')::date,
                    (now() at time zone 'America/Argentina/Buenos_Aires')::date),
              auth.uid());
      v_creados := v_creados + 1;
    end if;
    update public.pedidos set afecta_caja = true where id = p_pedido_id;
  end if;

  -- Si estaba cerrado, vuelve a quedar abierto para su día (el stock que
  -- había bajado se devuelve solo y vuelve a bajar cuando se cierre).
  if v_ped.estado = 'entregado' then
    v_reabierto := true;
    update public.pedidos set estado = 'pendiente', cerrada_at = null where id = p_pedido_id;
    update public.pedido_items set tomado_at = null, listo_at = null where pedido_id = p_pedido_id;
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'pedido_items' and column_name = 'servido_at') then
      execute 'update public.pedido_items set servido_at = null where pedido_id = $1' using p_pedido_id;
    end if;
  end if;

  -- La fecha del pedido pasa a ser su día (se fija acá aunque el horario ya
  -- estuviera puesto de antes).
  update public.pedidos
     set cargado_at = coalesce(cargado_at, created_at),
         programado_para = p_para,
         created_at = p_para
   where id = p_pedido_id;

  select coalesce(sum(a.monto), 0) into v_adelantado
    from public.pedido_adelantos a where a.pedido_id = p_pedido_id and a.anulado_at is null;
  return jsonb_build_object(
    'pedido_id', p_pedido_id, 'programado_para', p_para, 'reabierto', v_reabierto,
    'cobros_convertidos', v_creados, 'adelantado', v_adelantado, 'total', coalesce(v_ped.total, 0));
end
$$;

-- ══ Permisos ══════════════════════════════════════════════════════════════
revoke all on function public.kiku_dia_servicio(timestamptz) from public, anon;
grant execute on function public.kiku_dia_servicio(timestamptz) to authenticated, service_role;
revoke all on function public.kiku_pesos(numeric) from public, anon;
grant execute on function public.kiku_pesos(numeric) to authenticated, service_role;
revoke all on function public.pedidos_programado_sync() from public, anon, authenticated;
revoke all on function public.pedidos_adelantos_a_caja() from public, anon, authenticated;
revoke all on function public.pedido_adelanto_registrar(uuid, numeric, text, text, text, date) from public, anon;
grant execute on function public.pedido_adelanto_registrar(uuid, numeric, text, text, text, date) to authenticated, service_role;
revoke all on function public.pedido_adelanto_anular(uuid) from public, anon;
grant execute on function public.pedido_adelanto_anular(uuid) to authenticated, service_role;
revoke all on function public.pedido_programar(uuid, timestamptz) from public, anon;
grant execute on function public.pedido_programar(uuid, timestamptz) to authenticated, service_role;

notify pgrst, 'reload schema';

-- ── Verificación ──────────────────────────────────────────────────────────
-- Tiene que devolver: 2 | t | 2 | 3 | y dos números que son solo para mirar:
-- cuántos pedidos hay ya programados para más adelante y cuántos cobros de los
-- últimos 30 días están "sin turno" (los que Noe cargó para dejar asentado el
-- pago: esos pedidos son los que hay que pasar con «Programar»).
select (select count(*) from information_schema.columns
         where table_schema = 'public'
           and ((table_name = 'pedidos' and column_name = 'cargado_at')
             or (table_name = 'pagos' and column_name = 'adelanto_id'))) as columnas,
       to_regclass('public.pedido_adelantos') is not null as tabla_adelantos,
       (select count(*) from pg_trigger
         where tgrelid = 'public.pedidos'::regclass and not tgisinternal
           and tgname in ('trg_pedidos_05_programado', 'trg_pedidos_adelantos_a_caja')) as reglas,
       (select count(*) from pg_proc
         where pronamespace = 'public'::regnamespace
           and proname in ('pedido_programar', 'pedido_adelanto_registrar', 'pedido_adelanto_anular')) as funciones,
       (select count(*) from public.pedidos
         where estado in ('pendiente', 'preparando', 'listo')
           and programado_para is not null
           and public.kiku_dia_servicio(programado_para) > public.kiku_dia_servicio(now())) as programados_a_futuro,
       (select count(*) from public.pagos
         where caja_turno_id is null and created_at > now() - interval '30 days') as cobros_sin_turno_30_dias;
