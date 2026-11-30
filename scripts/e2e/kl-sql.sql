-- Batería SQL del horario del Kiku Libre (SQL 65).
-- Correr sobre una base de prep-db.sh … si sin-datos.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t','{"role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000b1','mozo@t','{"role":"mozo"}')
on conflict do nothing;
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;
create or replace function pg_temp.anonimo() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claim.role', 'anon', false);
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
end $$;
-- La próxima fecha (desde mañana) que cae en ese día de la semana.
create or replace function pg_temp.prox(p_dow int) returns date language sql as $$
  select d::date from generate_series(current_date + 1, current_date + 7, interval '1 day') d
   where extract(dow from d)::int = p_dow limit 1
$$;
-- Como la web: reserva anónima. Devuelve 'ok' o el motivo del rechazo.
create or replace function pg_temp.web(p_exp text, p_dow int, p_hora text) returns text language plpgsql as $$
declare v_id uuid;
begin
  v_id := public.crear_reserva(pg_temp.prox(p_dow), p_hora::time, 2, 'Cliente Web', '3415550000', null, null, 'web', 90, true, null, null, p_exp);
  return 'ok';
exception when others then
  return sqlerrm;
end $$;

-- El local como en producción: lunes y sábado de noche; martes a viernes, mediodía y noche.
insert into public.reservas_config (id, mediodia_slots, noche_slots, orden_llegada_slots, anticipacion_min_minutos, anticipacion_max_dias)
values (1, '{12:30,13:00}', '{20:00,20:30,21:00,21:30}', '{22:30}', 0, 30)
on conflict (id) do update set mediodia_slots = excluded.mediodia_slots, noche_slots = excluded.noche_slots,
  orden_llegada_slots = excluded.orden_llegada_slots, anticipacion_min_minutos = 0, anticipacion_max_dias = 30;
insert into public.reservas_dias (dow, mediodia, noche) values
 (0, false, false), (1, false, true), (2, true, true), (3, true, true), (4, true, true), (5, true, true), (6, false, true)
on conflict (dow) do update set mediodia = excluded.mediodia, noche = excluded.noche;
select 'setup|' || libre_dias::text || '|' || libre_slots::text || '|' || libre_horario_texto || '|' || public.kiku_libre_turnos()::text from public.reservas_config;

\echo '== L1 recién corrido: igual que antes (miércoles y jueves), en cualquier turno de noche'
select pg_temp.anonimo();
set role anon;
select 'l1 mié 20:30|' || pg_temp.web('kiku_libre', 3, '20:30');
select 'l1 jue 22:30|' || pg_temp.web('kiku_libre', 4, '22:30');
select 'l1 vie 20:30|' || pg_temp.web('kiku_libre', 5, '20:30');
select 'l1 mar 20:30|' || pg_temp.web('kiku_libre', 2, '20:30');
\echo '   el Kiku Libre ya no se puede reservar al mediodía'
select 'l1 mié 12:30|' || pg_temp.web('kiku_libre', 3, '12:30');
\echo '   lo demás no cambia: carta al mediodía, omakase viernes, sin experiencia'
select 'l1 carta mié 12:30|' || pg_temp.web('carta_abierta', 3, '12:30');
select 'l1 omakase vie 21:00|' || pg_temp.web('omakase', 5, '21:00');
select 'l1 omakase mié 21:00|' || pg_temp.web('omakase', 3, '21:00');
select 'l1 sin experiencia lun 20:00|' || pg_temp.web(null, 1, '20:00');
select 'l1 domingo|' || pg_temp.web('kiku_libre', 0, '20:30');
reset role;

\echo '== L2 se pasa a martes y viernes'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
update public.reservas_config set libre_dias = '{2,5}' where id = 1;
reset role;
select pg_temp.anonimo();
set role anon;
select 'l2 mar 20:30|' || pg_temp.web('kiku_libre', 2, '20:30');
select 'l2 vie 21:00|' || pg_temp.web('kiku_libre', 5, '21:00');
select 'l2 mié 20:30|' || pg_temp.web('kiku_libre', 3, '20:30');
select 'l2 lee la web|' || libre_dias::text || '|' || libre_horario_texto from public.reservas_config where id = 1;
reset role;

\echo '== L3 solo en dos turnos'
update public.reservas_config set libre_slots = '{20:30,20:00}' where id = 1;
select 'l3 turnos|' || public.kiku_libre_turnos()::text;
select pg_temp.anonimo();
set role anon;
select 'l3 mar 20:00|' || pg_temp.web('kiku_libre', 2, '20:00');
select 'l3 mar 21:00|' || pg_temp.web('kiku_libre', 2, '21:00');
select 'l3 carta mar 21:00|' || pg_temp.web('carta_abierta', 2, '21:00');
reset role;

\echo '== L4 si los turnos elegidos ya no existen entre los de noche, vale cualquiera de noche'
update public.reservas_config set libre_slots = '{19:00}' where id = 1;
select 'l4 turnos|' || public.kiku_libre_turnos()::text;
select pg_temp.anonimo();
set role anon;
select 'l4 mar 21:30|' || pg_temp.web('kiku_libre', 2, '21:30');
reset role;
\echo '   uno existe y otro no: vale el que existe'
update public.reservas_config set libre_slots = '{19:00,21:00}' where id = 1;
select 'l4b turnos|' || public.kiku_libre_turnos()::text;

\echo '== L5 un día del Kiku Libre sin la franja Noche no toma reservas de Kiku Libre'
update public.reservas_config set libre_dias = '{2,5,0}', libre_slots = '{}' where id = 1;
select pg_temp.anonimo();
set role anon;
select 'l5 dom 20:30|' || pg_temp.web('kiku_libre', 0, '20:30');
reset role;

\echo '== L6 el local carga a mano lo que quiera (dashboard): no se controla día ni turno'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select 'l6|' || (public.crear_reserva(pg_temp.prox(3), '19:15'::time, 2, 'Mesa amiga', null, null, null, 'dashboard', 90, true, null, null, 'kiku_libre') is not null);
reset role;

\echo '== L7 al menos un día, y días válidos (2 errores)'
update public.reservas_config set libre_dias = '{}' where id = 1;
update public.reservas_config set libre_dias = '{3,7}' where id = 1;
select 'l7|' || libre_dias::text from public.reservas_config where id = 1;

\echo '== L8 permisos: la web lee y no escribe; el mozo no escribe; admin sí'
select pg_temp.anonimo();
set role anon;
update public.reservas_config set libre_dias = '{1}' where id = 1;
select 'l8 anon|' || libre_dias::text from public.reservas_config where id = 1;
select public.kiku_libre_turnos();
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
update public.reservas_config set libre_dias = '{1}' where id = 1;
reset role;
select 'l8 mozo|' || libre_dias::text from public.reservas_config where id = 1;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
update public.reservas_config set libre_dias = '{4}', libre_horario_texto = 'De 20:30 a 23:00 hs' where id = 1;
reset role;
select 'l8 admin|' || libre_dias::text || '|' || libre_horario_texto from public.reservas_config where id = 1;

\echo '== O1 Omakase recién corrido: igual que antes (viernes y sábado), en cualquier turno de noche'
select 'o setup|' || omakase_dias::text || '|' || omakase_slots::text || '|[' || omakase_horario_texto || ']|' || public.kiku_omakase_turnos()::text from public.reservas_config;
select pg_temp.anonimo();
set role anon;
select 'o1 sáb 20:00|' || pg_temp.web('omakase', 6, '20:00');
select 'o1 mié 21:00|' || pg_temp.web('omakase', 3, '21:00');
\echo '   el Omakase ya no se puede reservar al mediodía (el viernes abre al mediodía)'
select 'o1 vie 12:30|' || pg_temp.web('omakase', 5, '12:30');
select 'o1 carta vie 12:30|' || pg_temp.web('carta_abierta', 5, '12:30');
reset role;

\echo '== O2 se suma el jueves'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
update public.reservas_config set omakase_dias = '{4,5,6}' where id = 1;
reset role;
select pg_temp.anonimo();
set role anon;
select 'o2 jue 21:00|' || pg_temp.web('omakase', 4, '21:00');
select 'o2 mié 21:00|' || pg_temp.web('omakase', 3, '21:00');
\echo '   el Kiku Libre sigue con lo suyo (quedó en jueves)'
select 'o2 libre jue 20:30|' || pg_temp.web('kiku_libre', 4, '20:30');
select 'o2 libre vie 20:30|' || pg_temp.web('kiku_libre', 5, '20:30');
reset role;

\echo '== O3 solo en un turno'
update public.reservas_config set omakase_slots = '{21:00}', omakase_horario_texto = 'Único turno: 21:00 hs' where id = 1;
select 'o3 turnos|' || public.kiku_omakase_turnos()::text;
select pg_temp.anonimo();
set role anon;
select 'o3 vie 21:00|' || pg_temp.web('omakase', 5, '21:00');
select 'o3 vie 20:00|' || pg_temp.web('omakase', 5, '20:00');
select 'o3 libre jue 20:00|' || pg_temp.web('kiku_libre', 4, '20:00');
select 'o3 lee la web|' || omakase_dias::text || '|' || omakase_horario_texto from public.reservas_config where id = 1;
\echo '   el cupo de la barra no cambió (6 por día; el viernes ya tiene 4)'
reset role;
select 'o3 ocupados vie|' || coalesce(sum(personas), 0) from public.reservas where tipo_experiencia = 'omakase' and fecha = pg_temp.prox(5) and estado not in ('cancelada', 'no_show');

\echo '== O4 al menos un día, y días válidos (2 errores); la web no llama la función interna (1 error)'
update public.reservas_config set omakase_dias = '{}' where id = 1;
update public.reservas_config set omakase_dias = '{5,8}' where id = 1;
select 'o4|' || omakase_dias::text from public.reservas_config where id = 1;
select pg_temp.anonimo();
set role anon;
select public.kiku_omakase_turnos();
reset role;

\echo '== L9 los dos SQL se pueden correr dos veces y no pisan lo cargado'
\i ../../supabase/migrations/20261130000000_kiku_libre_horario.sql
\i ../../supabase/migrations/20261130010000_omakase_horario.sql
