-- Batería SQL de «Asignar al turno» por permiso de Caja (SQL 67).
-- Correr sobre una base de prep-db.sh … si sin-datos.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set T0 '''2a000000-0000-0000-0000-000000000000'''
\set T1 '''2a000000-0000-0000-0000-000000000001'''
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t','{"role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000e2','encargada@t','{"role":"encargada"}'),
 ('00000000-0000-0000-0000-0000000000e3','veedora@t','{"role":"veedora"}'),
 ('00000000-0000-0000-0000-0000000000f1','finanzas@t','{"role":"finanzas"}'),
 ('00000000-0000-0000-0000-0000000000e1','emple@t','{"role":"empleado"}')
on conflict do nothing;
-- Dos roles armados desde Personal → Permisos: una edita la Caja (el caso de
-- Noe), la otra solo la mira. Ninguna es admin.
insert into public.roles (id, nombre, descripcion, sistema, orden) values
 ('encargada','Encargada','Edita la Caja. No es admin.', false, 60),
 ('veedora','Veedora','Mira la Caja, no la edita.', false, 70);
insert into public.rol_permisos (rol_id, recurso_id, ver, editar) values
 ('encargada','caja', true, true), ('veedora','caja', true, false);
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;
-- Dónde quedó cada pago: "p0:T0 p1:- …" (- = sin turno).
create or replace function pg_temp.donde() returns text language sql as $$
  select string_agg('p' || right(id::text, 1) || ':' || case caja_turno_id
           when '2a000000-0000-0000-0000-000000000000' then 'T0'
           when '2a000000-0000-0000-0000-000000000001' then 'T1' else '-' end, ' ' order by id)
    from public.pagos
$$;

-- Anteayer: un turno que se abrió y se cerró, con un cobro adentro (p0).
insert into public.caja_turnos (id, estado, apertura_monto, business_date, apertura_at, cierre_at, cierre_monto)
 values (:T0, 'cerrado', 0, current_date - 2, now() - interval '50 hours', now() - interval '42 hours', 1000);
insert into public.pedidos (id, numero, canal, estado, total, origen) values
 ('1a000000-0000-0000-0000-000000000000', 8000, 'takeaway', 'listo', 1000, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000001', 8001, 'takeaway', 'listo', 21000, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000002', 8002, 'delivery', 'listo', 32000, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000003', 8003, 'takeaway', 'listo', 43000, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000004', 8004, 'delivery', 'listo', 54000, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000005', 8005, 'takeaway', 'listo', 65000, 'dashboard');
insert into public.pagos (id, pedido_id, medio_pago, monto, caja_turno_id, created_at) values
 ('fa000000-0000-0000-0000-000000000000','1a000000-0000-0000-0000-000000000000','efectivo', 1000, :T0, now() - interval '45 hours');
-- Anoche: la caja quedó cerrada toda la noche. Cinco cobros sin ningún turno abierto.
insert into public.pagos (id, pedido_id, medio_pago, monto, created_at) values
 ('fa000000-0000-0000-0000-000000000001','1a000000-0000-0000-0000-000000000001','efectivo',      21000, now() - interval '14 hours'),
 ('fa000000-0000-0000-0000-000000000002','1a000000-0000-0000-0000-000000000002','transferencia', 32000, now() - interval '13 hours'),
 ('fa000000-0000-0000-0000-000000000003','1a000000-0000-0000-0000-000000000003','tarjeta_debito',43000, now() - interval '13 hours'),
 ('fa000000-0000-0000-0000-000000000004','1a000000-0000-0000-0000-000000000004','efectivo',      54000, now() - interval '12 hours'),
 ('fa000000-0000-0000-0000-000000000005','1a000000-0000-0000-0000-000000000005','efectivo',      65000, now() - interval '12 hours');
-- Hoy se abre la caja.
insert into public.caja_turnos (id, estado, apertura_monto, business_date, apertura_at)
 values (:T1, 'abierto', 20000, current_date, now() - interval '1 hour');
select 'a0|' || pg_temp.donde();

\echo '== A1 sin permiso de Caja: empleado, y quien solo la mira (2 errores)'
select pg_temp.como('00000000-0000-0000-0000-0000000000e1','empleado');
set role authenticated;
select public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000001']::uuid[]);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000e3','veedora');
set role authenticated;
select public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000001']::uuid[]);
reset role;
\echo '== A2 anon no puede ni llamarla (1 error)'
set role anon;
select public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000001']::uuid[]);
reset role;
select 'a2|' || pg_temp.donde();

\echo '== A3 quien edita la Caja asigna los cobros sin turno (lo que no podia Noe)'
select pg_temp.como('00000000-0000-0000-0000-0000000000e2','encargada');
set role authenticated;
select 'a3 uno|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000001']::uuid[]);
select 'a3 todos|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000002','fa000000-0000-0000-0000-000000000003']::uuid[]);
reset role;
select 'a3|' || pg_temp.donde();

\echo '== A4 pero no mueve un pago que ya tiene turno, ni repite'
select pg_temp.como('00000000-0000-0000-0000-0000000000e2','encargada');
set role authenticated;
select 'a4 con turno|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000000']::uuid[]);
select 'a4 repetido|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000001']::uuid[]);
select 'a4 mezcla|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000000','fa000000-0000-0000-0000-000000000004']::uuid[]);
select 'a4 vacio|' || public.asignar_pagos_a_turno(:T1, '{}'::uuid[]) || '|' || public.asignar_pagos_a_turno(:T1, null);
reset role;
select 'a4|' || pg_temp.donde();

\echo '== A5 ni a un turno cerrado, ni a uno que no existe, ni sin turno (3 errores)'
select pg_temp.como('00000000-0000-0000-0000-0000000000e2','encargada');
set role authenticated;
select public.asignar_pagos_a_turno(:T0, array['fa000000-0000-0000-0000-000000000005']::uuid[]);
select public.asignar_pagos_a_turno('2a000000-0000-0000-0000-00000000ffff', array['fa000000-0000-0000-0000-000000000005']::uuid[]);
select public.asignar_pagos_a_turno(null, array['fa000000-0000-0000-0000-000000000005']::uuid[]);
reset role;
select 'a5|' || pg_temp.donde();

\echo '== A6 a un turno reabierto si, y queda en la auditoria'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select public.reabrir_turno(:T0, 'prueba: faltó un cobro');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000e2','encargada');
set role authenticated;
select 'a6|' || public.asignar_pagos_a_turno(:T0, array['fa000000-0000-0000-0000-000000000005']::uuid[]);
reset role;
select 'a6|' || pg_temp.donde() || '|auditoria:' || (select count(*) from public.caja_turnos_auditoria where turno_id = :T0 and evento = 'pago_reasignado');

\echo '== A7 Finanzas tambien'
update public.pagos set caja_turno_id = null where id = 'fa000000-0000-0000-0000-000000000004';
select pg_temp.como('00000000-0000-0000-0000-0000000000f1','finanzas');
set role authenticated;
select 'a7|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000004']::uuid[]);
reset role;

\echo '== A8 el admin sigue como antes: mueve un pago aunque ya tenga turno'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select 'a8|' || public.asignar_pagos_a_turno(:T1, array['fa000000-0000-0000-0000-000000000000','fa000000-0000-0000-0000-000000000005']::uuid[]);
reset role;
select 'a8|' || pg_temp.donde();

\echo '== A9 el SQL 67 se puede correr dos veces'
\i ../../SQL-CIERRES/67-asignar-pagos-por-permiso.sql
