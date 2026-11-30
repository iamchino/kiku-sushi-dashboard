-- ════════════════════════════════════════════════════════════════════════════
-- 66 — Omakase: días, turnos y renglón de horario de la web, desde el
-- dashboard. Idempotente. = migración 20261130010000.
--
-- CORRER DESPUÉS DEL 65 (usa lo que deja el 65; si no está, avisa y no hace
-- nada).
--
-- Pedido de Manu (30/11): lo mismo que el Kiku Libre, para el Omakase. Estaba
-- fijo en el código: la web decía "Viernes y sábado", el formulario de
-- reservas solo dejaba elegir viernes y sábado, y la base rechazaba cualquier
-- otro día (kiku_experiencia_en_dia). Ahora se maneja en Configuración →
-- Reservas → «Omakase».
--
--   A) reservas_config suma tres datos:
--        omakase_dias           días de la semana en que se ofrece (0 = domingo
--                               … 6 = sábado). Arranca en viernes y sábado.
--        omakase_slots          turnos en los que se puede reservar. Vacío =
--                               todos los turnos de noche.
--        omakase_horario_texto  renglón opcional de horario para la página del
--                               Omakase. Vacío = no se muestra (como hoy).
--   B) kiku_experiencia_en_dia(): el Omakase vale los días de omakase_dias
--      (antes, viernes y sábado fijos). El Kiku Libre, como lo dejó el 65.
--   C) Una reserva de Omakase hecha por la web tiene que caer en un turno de
--      noche (y, si se eligieron turnos, en uno de esos). Antes el formulario
--      ofrecía también los turnos del mediodía para el Omakase.
--
-- No cambia el cupo de la barra (6 por día), ni las reservas ya tomadas, ni lo
-- que el local carga a mano desde el dashboard. Sin este SQL el dashboard y la
-- web nuevos funcionan igual que antes (viernes y sábado). Correrlo de día,
-- antes del servicio.
-- ════════════════════════════════════════════════════════════════════════════

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'reservas_config'
                    and column_name = 'libre_dias') then
    raise exception 'Primero hay que correr el SQL 65 (horario del Kiku Libre). Después, este.';
  end if;
end
$$;

-- ══ A) LOS DATOS NUEVOS ═════════════════════════════════════════════════════
alter table public.reservas_config
  add column if not exists omakase_dias smallint[] not null default '{5,6}',
  add column if not exists omakase_slots text[] not null default '{}',
  add column if not exists omakase_horario_texto text not null default '';

alter table public.reservas_config drop constraint if exists reservas_config_omakase_dias_check;
alter table public.reservas_config add constraint reservas_config_omakase_dias_check
  check (cardinality(omakase_dias) between 1 and 7
         and omakase_dias <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]);

comment on column public.reservas_config.omakase_dias is
  'Días de la semana en que se ofrece el Omakase (0 = domingo … 6 = sábado). Al menos uno.';
comment on column public.reservas_config.omakase_slots is
  'Turnos (HH:MM) en los que se puede reservar el Omakase por la web. Vacío = todos los turnos de noche.';
comment on column public.reservas_config.omakase_horario_texto is
  'Renglón opcional de horario que muestra la página del Omakase, debajo de los días. Vacío = no se muestra.';

-- ══ B) QUÉ EXPERIENCIA SE OFRECE CADA DÍA ═══════════════════════════════════
-- Igual que la dejó el SQL 65, salvo el Omakase: sus días salen de la configuración.
create or replace function public.kiku_experiencia_en_dia(p_experiencia text, p_dow integer)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_experiencia is null            then true                 -- sin experiencia: cualquier día abierto
    when p_experiencia = 'carta_abierta'  then true
    -- Omakase y Kiku Libre: los días de Configuración → Reservas (si falta la
    -- fila, los de siempre: viernes y sábado, miércoles y jueves)
    when p_experiencia = 'omakase'        then p_dow = any(coalesce(
           (select c.omakase_dias::int[] from public.reservas_config c where c.id = 1),
           array[5, 6]))
    when p_experiencia = 'kiku_libre'     then p_dow = any(coalesce(
           (select c.libre_dias::int[] from public.reservas_config c where c.id = 1),
           array[3, 4]))
    -- Rotativas: según especiales.dias (vacío = cualquier día abierto)
    else exists (
      select 1 from public.especiales e
      where e.experiencia = p_experiencia
        and e.activo
        and (e.dias = '{}' or p_dow = any(e.dias))
    )
  end;
$$;

-- ══ C) EL TURNO DE UNA RESERVA DE OMAKASE ═══════════════════════════════════
-- La misma regla que el Kiku Libre (kiku_libre_turnos, SQL 65): los turnos
-- elegidos que siguen existiendo entre los de noche; si no se eligió ninguno (o
-- los elegidos ya no existen), todos los de noche. Nunca los de mediodía.
create or replace function public.kiku_omakase_turnos()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with cfg as (
    select coalesce(c.noche_slots, '{}') || coalesce(c.orden_llegada_slots, '{}') as noche,
           coalesce(c.omakase_slots, '{}') as elegidos
      from public.reservas_config c
     where c.id = 1
  ),
  vigentes as (
    select coalesce(array_agg(distinct s order by s), '{}') as v
      from cfg, unnest(cfg.elegidos) s
     where s = any(cfg.noche)
  )
  select case when cardinality(vigentes.v) > 0 then vigentes.v
              else coalesce((select array_agg(distinct s order by s) from unnest(cfg.noche) s), '{}') end
    from cfg, vigentes
$$;

-- Solo las reservas que entran por la web: lo que el local carga a mano desde
-- el dashboard no se controla (igual que el día y el cupo).
create or replace function public.reservas_turno_omakase()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_turnos text[] := public.kiku_omakase_turnos();
begin
  if v_turnos is null or cardinality(v_turnos) = 0 then
    return new;                      -- sin turnos de noche cargados no hay con qué comparar
  end if;
  if not (to_char(new.hora, 'HH24:MI') = any(v_turnos)) then
    raise exception 'El omakase se reserva en estos horarios: %.', array_to_string(v_turnos, ', ');
  end if;
  return new;
end
$$;

drop trigger if exists trg_reservas_turno_omakase on public.reservas;
create trigger trg_reservas_turno_omakase
  before insert on public.reservas
  for each row
  when (new.tipo_experiencia = 'omakase' and new.origen in ('web', 'whatsapp'))
  execute function public.reservas_turno_omakase();

-- ── Permisos ────────────────────────────────────────────────────────────────
-- kiku_experiencia_en_dia conserva los permisos que ya tenía. Las dos funciones
-- nuevas son internas: las usa la base, no se llaman desde afuera.
revoke all on function public.kiku_omakase_turnos() from public, anon, authenticated;
revoke all on function public.reservas_turno_omakase() from public, anon, authenticated;
grant execute on function public.kiku_omakase_turnos() to service_role;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: 3 | t | t | y los días y turnos vigentes del Omakase
-- (recién corrido: {5,6} = viernes y sábado, y todos los turnos de noche).
select (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'reservas_config'
           and column_name in ('omakase_dias', 'omakase_slots', 'omakase_horario_texto')) as columnas,
       (select prosrc like '%omakase_dias%' and prosrc like '%libre_dias%' from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'kiku_experiencia_en_dia') as dias_desde_config,
       exists (select 1 from pg_trigger
                where tgrelid = 'public.reservas'::regclass
                  and tgname = 'trg_reservas_turno_omakase' and tgenabled = 'O') as control_del_turno,
       (select omakase_dias from public.reservas_config where id = 1) as dias,
       public.kiku_omakase_turnos() as turnos;
