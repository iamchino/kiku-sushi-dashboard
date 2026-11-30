-- ════════════════════════════════════════════════════════════════════════════
-- 65 — Kiku Libre: días, turnos y horario que muestra la web, desde el
-- dashboard. Idempotente. = migración 20261130000000.
--
-- Pedido de Manu (30/11): poder cambiar desde el dashboard cuándo se ofrece el
-- Kiku Libre. Hasta ahora estaba fijo en el código: la web decía "Miércoles y
-- Jueves · De 20:00 a 23:40 hs", el formulario de reservas solo dejaba elegir
-- miércoles y jueves, y la base rechazaba cualquier otro día
-- (kiku_experiencia_en_dia). Ahora se maneja en Configuración → Reservas →
-- «Kiku Libre».
--
--   A) reservas_config suma tres datos:
--        libre_dias           días de la semana en que se ofrece (0 = domingo
--                             … 6 = sábado). Arranca en miércoles y jueves.
--        libre_slots          turnos en los que se puede reservar. Vacío =
--                             todos los turnos de noche.
--        libre_horario_texto  el renglón de horario de la página del Kiku
--                             Libre ("De 20:00 a 23:40 hs (cierra la barra…)").
--   B) kiku_experiencia_en_dia(): el Kiku Libre vale los días de libre_dias
--      (antes, miércoles y jueves fijos). Lo demás, igual.
--   C) Una reserva de Kiku Libre hecha por la web tiene que caer en un turno de
--      noche (y, si se eligieron turnos, en uno de esos). Antes el formulario
--      ofrecía también los turnos del mediodía para el Kiku Libre.
--
-- No cambia ninguna reserva ya tomada ni toca lo que el local carga a mano
-- desde el dashboard. Sin este SQL el dashboard y la web nuevos funcionan igual
-- que antes (miércoles y jueves). Correrlo de día, antes del servicio.
-- ════════════════════════════════════════════════════════════════════════════

-- ══ A) LOS DATOS NUEVOS ═════════════════════════════════════════════════════
alter table public.reservas_config
  add column if not exists libre_dias smallint[] not null default '{3,4}',
  add column if not exists libre_slots text[] not null default '{}',
  add column if not exists libre_horario_texto text not null
    default 'De 20:00 a 23:40 hs (cierra la barra de sushi)';

alter table public.reservas_config drop constraint if exists reservas_config_libre_dias_check;
alter table public.reservas_config add constraint reservas_config_libre_dias_check
  check (cardinality(libre_dias) between 1 and 7
         and libre_dias <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]);

comment on column public.reservas_config.libre_dias is
  'Días de la semana en que se ofrece el Kiku Libre (0 = domingo … 6 = sábado). Al menos uno.';
comment on column public.reservas_config.libre_slots is
  'Turnos (HH:MM) en los que se puede reservar el Kiku Libre por la web. Vacío = todos los turnos de noche.';
comment on column public.reservas_config.libre_horario_texto is
  'Renglón de horario que muestra la página del Kiku Libre, debajo de los días.';

-- ══ B) QUÉ EXPERIENCIA SE OFRECE CADA DÍA ═══════════════════════════════════
-- Igual que antes, salvo el Kiku Libre: sus días salen de la configuración.
create or replace function public.kiku_experiencia_en_dia(p_experiencia text, p_dow integer)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    -- Fijas (días estables)
    when p_experiencia is null            then true                 -- sin experiencia: cualquier día abierto
    when p_experiencia = 'carta_abierta'  then true
    when p_experiencia = 'omakase'        then p_dow in (5, 6)      -- viernes y sábado
    -- Kiku Libre: los días de Configuración → Reservas (si falta la fila, miércoles y jueves)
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

-- ══ C) EL TURNO DE UNA RESERVA DE KIKU LIBRE ════════════════════════════════
-- Turnos en los que se puede reservar el Kiku Libre: los elegidos que siguen
-- existiendo entre los de noche; si no se eligió ninguno (o los elegidos ya no
-- existen), todos los de noche. Es la misma regla que usan el dashboard y la web.
create or replace function public.kiku_libre_turnos()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with cfg as (
    select coalesce(c.noche_slots, '{}') || coalesce(c.orden_llegada_slots, '{}') as noche,
           coalesce(c.libre_slots, '{}') as elegidos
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
create or replace function public.reservas_turno_kiku_libre()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_turnos text[] := public.kiku_libre_turnos();
begin
  if v_turnos is null or cardinality(v_turnos) = 0 then
    return new;                      -- sin turnos de noche cargados no hay con qué comparar
  end if;
  if not (to_char(new.hora, 'HH24:MI') = any(v_turnos)) then
    raise exception 'El Kiku Libre se reserva en estos horarios: %.', array_to_string(v_turnos, ', ');
  end if;
  return new;
end
$$;

drop trigger if exists trg_reservas_turno_kiku_libre on public.reservas;
create trigger trg_reservas_turno_kiku_libre
  before insert on public.reservas
  for each row
  when (new.tipo_experiencia = 'kiku_libre' and new.origen in ('web', 'whatsapp'))
  execute function public.reservas_turno_kiku_libre();

-- ── Permisos ────────────────────────────────────────────────────────────────
-- kiku_experiencia_en_dia conserva los permisos que ya tenía. Las dos funciones
-- nuevas son internas: las usa la base, no se llaman desde afuera.
revoke all on function public.kiku_libre_turnos() from public, anon, authenticated;
revoke all on function public.reservas_turno_kiku_libre() from public, anon, authenticated;
grant execute on function public.kiku_libre_turnos() to service_role;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: 3 | t | t | y los días y turnos vigentes del Kiku Libre
-- (recién corrido: {3,4} = miércoles y jueves, y todos los turnos de noche).
select (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'reservas_config'
           and column_name in ('libre_dias', 'libre_slots', 'libre_horario_texto')) as columnas,
       (select prosrc like '%libre_dias%' from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'kiku_experiencia_en_dia') as dias_desde_config,
       exists (select 1 from pg_trigger
                where tgrelid = 'public.reservas'::regclass
                  and tgname = 'trg_reservas_turno_kiku_libre' and tgenabled = 'O') as control_del_turno,
       (select libre_dias from public.reservas_config where id = 1) as dias,
       public.kiku_libre_turnos() as turnos;
