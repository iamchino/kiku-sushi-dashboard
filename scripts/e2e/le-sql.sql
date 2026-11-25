-- Batería SQL de la ficha nueva del empleado (SQL 63). Correr sobre una base
-- de prep-db.sh … si sin-datos.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1','fin@t','{"role":"finanzas"}'),
 ('00000000-0000-0000-0000-0000000000e1','emple@t','{"role":"mozo"}')
on conflict do nothing;
insert into public.empleados (id, nombre, apellido, user_id, activo) values
 ('e1000000-0000-0000-0000-000000000001', 'Claudia', 'Prueba', '00000000-0000-0000-0000-0000000000e1', true),
 ('e1000000-0000-0000-0000-000000000002', 'Otro', 'Empleado', null, true)
on conflict do nothing;
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;

\echo '== E1 quien edita Personal carga los cuatro datos'
select pg_temp.como('00000000-0000-0000-0000-0000000000f1','finanzas');
set role authenticated;
update public.empleados set fecha_nacimiento = '1969-05-08', domicilio = 'Calle de prueba 123, Rosario',
  carnet_manipulacion_numero = 'CM-0001', carnet_manipulacion_vence = current_date + 20
 where id = 'e1000000-0000-0000-0000-000000000001';
select 'e1|' || fecha_nacimiento || '|' || domicilio || '|' || carnet_manipulacion_numero || '|' || (carnet_manipulacion_vence - current_date)
  from public.empleados where id = 'e1000000-0000-0000-0000-000000000001';
reset role;

\echo '== E2 reglas: nacimiento antes de 1900, domicilio y número demasiado largos (3 errores)'
set role authenticated;
update public.empleados set fecha_nacimiento = '1850-01-01' where id = 'e1000000-0000-0000-0000-000000000002';
update public.empleados set domicilio = repeat('x', 301) where id = 'e1000000-0000-0000-0000-000000000002';
update public.empleados set carnet_manipulacion_numero = repeat('9', 61) where id = 'e1000000-0000-0000-0000-000000000002';
reset role;

\echo '== E3 el empleado ve SU ficha (con el carnet) y no la de los demás'
select pg_temp.como('00000000-0000-0000-0000-0000000000e1','mozo');
set role authenticated;
select 'e3|' || count(*) || '|' || max(carnet_manipulacion_numero) from public.empleados;
\echo '== E3b y no la puede cambiar (0 filas)'
with u as (update public.empleados set carnet_manipulacion_vence = current_date + 999 where id = 'e1000000-0000-0000-0000-000000000001' returning 1)
select 'e3b|' || count(*) from u;
reset role;

\echo '== E4 anon no ve nada (1 error o 0 filas)'
set role anon;
select 'e4|' || count(*) from public.empleados;
reset role;
