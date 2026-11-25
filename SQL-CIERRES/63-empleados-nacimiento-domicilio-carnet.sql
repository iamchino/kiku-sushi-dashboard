-- ════════════════════════════════════════════════════════════════════════════
-- 63 — Ficha del empleado: fecha de nacimiento, domicilio y carnet de
-- manipulación de alimentos. Idempotente. = migración 20261125000000.
--
-- Pedido de administración (25/11): en la ficha de cada empleado, la fecha de
-- nacimiento, el domicilio actual y el carnet de manipulación de alimentos
-- con su vencimiento, para que el sistema avise un mes antes de que venza.
--
--   empleados.fecha_nacimiento          date
--   empleados.domicilio                 text  (hasta 300 caracteres)
--   empleados.carnet_manipulacion_numero text (opcional, hasta 60)
--   empleados.carnet_manipulacion_vence  date (el aviso sale de acá)
--
-- Quién los ve: los mismos que hoy ven la ficha (Personal) y cada empleado la
-- suya. No hay funciones nuevas: el aviso lo arma el dashboard con la fecha.
-- No modifica datos: los empleados de antes quedan con estos campos vacíos.
-- Sin este SQL el dashboard nuevo anda igual, sin los campos ni el aviso.
-- Agrega columnas a una tabla chica: se puede correr a cualquier hora.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.empleados add column if not exists fecha_nacimiento date;
alter table public.empleados add column if not exists domicilio text;
alter table public.empleados add column if not exists carnet_manipulacion_numero text;
alter table public.empleados add column if not exists carnet_manipulacion_vence date;

comment on column public.empleados.fecha_nacimiento is 'Fecha de nacimiento del empleado.';
comment on column public.empleados.domicilio is 'Domicilio actual del empleado.';
comment on column public.empleados.carnet_manipulacion_numero is 'Número del carnet de manipulación de alimentos (opcional).';
comment on column public.empleados.carnet_manipulacion_vence is
  'Vencimiento del carnet de manipulación de alimentos. El dashboard avisa desde 30 días antes (Inicio y Personal → Empleados).';

alter table public.empleados drop constraint if exists empleados_fecha_nacimiento_check;
alter table public.empleados add constraint empleados_fecha_nacimiento_check
  check (fecha_nacimiento is null or fecha_nacimiento >= date '1900-01-01');
alter table public.empleados drop constraint if exists empleados_domicilio_check;
alter table public.empleados add constraint empleados_domicilio_check
  check (domicilio is null or length(domicilio) <= 300);
alter table public.empleados drop constraint if exists empleados_carnet_numero_check;
alter table public.empleados add constraint empleados_carnet_numero_check
  check (carnet_manipulacion_numero is null or length(carnet_manipulacion_numero) <= 60);

-- Para el aviso de Inicio (empleados activos con carnet por vencer).
create index if not exists empleados_carnet_vence_idx
  on public.empleados (carnet_manipulacion_vence) where activo and carnet_manipulacion_vence is not null;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: 4 | 3
select (select count(*) from information_schema.columns
         where table_schema = 'public' and table_name = 'empleados'
           and column_name in ('fecha_nacimiento', 'domicilio', 'carnet_manipulacion_numero', 'carnet_manipulacion_vence')) as columnas,
       (select count(*) from pg_constraint
         where conrelid = 'public.empleados'::regclass
           and conname in ('empleados_fecha_nacimiento_check', 'empleados_domicilio_check', 'empleados_carnet_numero_check')) as reglas;
