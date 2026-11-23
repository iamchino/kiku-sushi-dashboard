-- Batería SQL de fichar sin QR (SQL 62). Correr sobre una base de
-- prep-db.sh … si sin-datos.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1','emple@t','{"role":"mozo"}'),
 ('00000000-0000-0000-0000-0000000000e2','sinficha@t','{"role":"mozo"}')
on conflict do nothing;
insert into public.empleados (id, nombre, apellido, user_id, activo) values
 ('e1000000-0000-0000-0000-000000000001', 'Facundo', 'Prueba', '00000000-0000-0000-0000-0000000000e1', true)
on conflict do nothing;
-- A: el local (Rosario), con geocerca de 100 m. B: otro, lejos. C: sin geocerca.
insert into public.puntos_fichaje (id, nombre, token, lat, lng, radio_m, activo) values
 ('f1000000-0000-0000-0000-00000000000a', 'Puerta', 'tok-a', -32.9500, -60.6500, 100, true),
 ('f1000000-0000-0000-0000-00000000000b', 'Otro local', 'tok-b', -34.6000, -58.3800, 100, true),
 ('f1000000-0000-0000-0000-00000000000c', 'Cocina', 'tok-c', null, null, 100, true);
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;
-- Para simular que pasó el tiempo: corre para atrás todas las marcas de Facundo.
create or replace function pg_temp.pasan(p interval) returns void language sql as $$
  update public.fichajes set ts = ts - p, created_at = created_at - p where empleado_id = 'e1000000-0000-0000-0000-000000000001'
$$;

\echo '== F1 sin QR, a ~30 m del local: entrada, origen sin_qr, en el punto más cercano'
select pg_temp.como('00000000-0000-0000-0000-0000000000e1','mozo');
set role authenticated;
select 'f1|' || public.fichar_sin_qr_disponible();
select 'f1|' || tipo || '|' || mensaje from public.fichar(null, -32.94973, -60.6500, 15, 'entrada');
reset role;
select 'f1 base|' || origen || '|' || punto_id || '|' || (distancia_m between 25 and 35) from public.fichajes where empleado_id = 'e1000000-0000-0000-0000-000000000001';

\echo '== F2 otra vez enseguida: "Ya fichaste hace instantes" (1 error)'
set role authenticated;
select * from public.fichar(null, -32.94973, -60.6500, 15);
reset role;

\echo '== F3 lejos (2 km) y F4 sin ubicación: no (2 errores)'
select pg_temp.pasan('3 hours');
set role authenticated;
select * from public.fichar(null, -32.9320, -60.6500, 15);
select * from public.fichar(null, null, null, null);
reset role;

\echo '== F5 confirmó ENTRADA pero le toca SALIDA (1 error); F6 salida sin QR'
set role authenticated;
select * from public.fichar(null, -32.9500, -60.6500, 10, 'entrada');
select 'f6|' || tipo || '|' || mensaje from public.fichar(null, -32.9500, -60.6500, 10, 'salida');
reset role;

\echo '== F7 esa salida fue un error: se corre a ahora (sin crear otra marca)'
select pg_temp.pasan('2 hours');
set role authenticated;
select 'f7|' || tipo || '|' || (mensaje like 'Salida corregida%') from public.fichar(null, -32.9500, -60.6500, 10, null, true);
reset role;
select 'f7 base|' || count(*) || '|' || bool_and(origen = 'sin_qr') || '|' || (max(nota) like '%Salida corrida por el empleado%') from public.fichajes where empleado_id = 'e1000000-0000-0000-0000-000000000001';

\echo '== F8 con el QR, igual que siempre (origen qr)'
select pg_temp.pasan('1 hour');
set role authenticated;
select 'f8|' || tipo || '|' || mensaje from public.fichar('tok-a', -32.9500, -60.6500, 10, 'entrada');
reset role;
select 'f8 base|' || origen from public.fichajes where empleado_id = 'e1000000-0000-0000-0000-000000000001' order by ts desc limit 1;

\echo '== F9 sin ningún punto con geocerca activo: el botón no aparece y no se puede (1 error)'
update public.puntos_fichaje set activo = false where lat is not null;
select pg_temp.pasan('1 hour');
set role authenticated;
select 'f9|' || public.fichar_sin_qr_disponible();
select * from public.fichar(null, -32.9500, -60.6500, 10);
reset role;
update public.puntos_fichaje set activo = true;

\echo '== F10 un usuario sin empleado no ficha (1 error); anon no pregunta (1 error)'
select pg_temp.como('00000000-0000-0000-0000-0000000000e2','mozo');
set role authenticated;
select * from public.fichar(null, -32.9500, -60.6500, 10);
reset role;
set role anon;
select public.fichar_sin_qr_disponible();
reset role;

\echo '== F11 el origen solo admite qr, manual y sin_qr (1 error)'
insert into public.fichajes (empleado_id, tipo, origen) values ('e1000000-0000-0000-0000-000000000001', 'entrada', 'otro');
select 'f11|' || count(*) from public.fichajes where empleado_id = 'e1000000-0000-0000-0000-000000000001';
