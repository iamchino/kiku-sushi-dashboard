-- Datos para las pruebas del horario del Kiku Libre (se carga sobre seed-ui.sql).
-- El calendario del local como en la captura del 30/11: lunes y sábado de
-- noche; martes a viernes, mediodía y noche; domingo cerrado.
insert into public.reservas_config (id, mediodia_slots, noche_slots, orden_llegada_slots, anticipacion_min_minutos, anticipacion_max_dias)
values (1, '{12:00,12:30,13:00,13:30,14:00,14:30,15:00,15:30}', '{20:00,20:30,21:00,21:30}', '{22:30}', 0, 30)
on conflict (id) do update set mediodia_slots = excluded.mediodia_slots, noche_slots = excluded.noche_slots,
  orden_llegada_slots = excluded.orden_llegada_slots, anticipacion_min_minutos = 0, anticipacion_max_dias = 30;
insert into public.reservas_dias (dow, mediodia, noche, pedidos) values
 (0, false, false, false), (1, false, true, true), (2, true, true, true), (3, true, true, true),
 (4, true, true, true), (5, true, true, true), (6, false, true, true)
on conflict (dow) do update set mediodia = excluded.mediodia, noche = excluded.noche, pedidos = excluded.pedidos;
-- La pantalla guarda también los menús del mediodía (migración del 17/08, que
-- la base de pruebas no trae).
alter table public.reservas_config add column if not exists menus_mediodia jsonb not null default '[]'::jsonb;
