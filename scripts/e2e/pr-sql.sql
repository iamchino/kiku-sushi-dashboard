-- Batería SQL de pedidos programados y pagos adelantados (SQL 70).
-- Correr sobre una base de prep-db.sh … si sin-datos.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
\set T0 '''2b000000-0000-0000-0000-000000000000'''
\set T1 '''2b000000-0000-0000-0000-000000000001'''
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t','{"role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000c1','cocina@t','{"role":"cocina"}'),
 ('00000000-0000-0000-0000-0000000000e1','emple@t','{"role":"empleado"}')
on conflict do nothing;
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;
-- Un día a las HH:MM de Argentina, dentro de N días.
create or replace function pg_temp.dia(p_dias int, p_hora text default '20:30') returns timestamptz language sql as $$
  select (((now() at time zone 'America/Argentina/Buenos_Aires')::date + p_dias)::text || ' ' || p_hora)::timestamp
         at time zone 'America/Argentina/Buenos_Aires'
$$;
-- Cómo quedó un pedido: estado | ¿la fecha es su horario? | ¿la fecha es de ahora? | ¿tiene cargado_at?
create or replace function pg_temp.ped(p_id text) returns text language sql as $$
  select estado || '|' || coalesce((created_at = programado_para)::text, '-') || '|'
         || (abs(extract(epoch from (created_at - now()))) < 60)::text || '|' || (cargado_at is not null)::text
    from public.pedidos where id = p_id::uuid
$$;
-- Cobros de un pedido: "medio:monto:T1|-:A|-" (A = viene de un adelanto).
create or replace function pg_temp.cobros(p_id text) returns text language sql as $$
  select coalesce(string_agg(medio_pago || ':' || monto::int || ':' || case caja_turno_id
           when '2b000000-0000-0000-0000-000000000000' then 'T0'
           when '2b000000-0000-0000-0000-000000000001' then 'T1' else '-' end
           || ':' || case when adelanto_id is null then '-' else 'A' end, ' ' order by monto, medio_pago), 'nada')
    from public.pagos where pedido_id = p_id::uuid
$$;
create or replace function pg_temp.adel(p_id text) returns text language sql as $$
  select coalesce(string_agg(medio_pago || ':' || monto::int || ':'
           || case when anulado_at is not null then 'anulado' when aplicado_at is not null then 'en caja' else 'guardado' end,
           ' ' order by created_at, monto), 'nada')
    from public.pedido_adelantos where pedido_id = p_id::uuid
$$;

-- El total de un pedido lo calcula la base con sus productos: cada pedido de
-- la batería lleva un renglón por su importe.
create temp table pr_tot (numero int primary key, total numeric);
insert into pr_tot values (9100,10000),(9101,80000),(9102,30000),(9103,20000),(9104,20000),(9105,40000),
 (9106,80000),(9107,50000),(9108,30000),(9109,25000),(9202,45000),(9203,33000),(9204,15000),
 (9205,15000),(9206,70000),(9207,90000),(9208,60000);
create or replace function pg_temp.con_items() returns void language sql as $$
  insert into public.pedido_items (pedido_id, nombre, cantidad, precio_unitario)
  select p.id, 'Combo', 1, m.total
    from public.pedidos p join pr_tot m on m.numero = p.numero
   where not exists (select 1 from public.pedido_items i where i.pedido_id = p.id);
$$;

\echo '== R: la fecha del pedido pasa a ser su día'
insert into public.pedidos (id, numero, canal, estado, total, origen) values
 ('1b000000-0000-0000-0000-000000000000', 9100, 'takeaway', 'pendiente', 10000, 'dashboard');
select pg_temp.con_items();
select 'r0|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000001', 9101, 'takeaway', 'pendiente', 80000, 'dashboard', pg_temp.dia(1));
select pg_temp.con_items();
select 'r1|' || pg_temp.ped('1b000000-0000-0000-0000-000000000001')
       || '|' || (select (abs(extract(epoch from (cargado_at - now()))) < 60)::text from public.pedidos where numero = 9101);
-- De la web: no cambia (el control de horario de la web se prueba en su batería).
alter table public.pedidos disable trigger trg_pedido_web_horario;
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000002', 9102, 'delivery', 'pendiente', 30000, 'web', pg_temp.dia(2));
select pg_temp.con_items();
alter table public.pedidos enable trigger trg_pedido_web_horario;
select 'r2 web|' || pg_temp.ped('1b000000-0000-0000-0000-000000000002');
-- Horario de salida para dentro de un rato: es de hoy, no cambia.
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000003', 9103, 'takeaway', 'pendiente', 20000, 'dashboard', now() + interval '5 minutes');
select pg_temp.con_items();
select 'r3 hoy|' || pg_temp.ped('1b000000-0000-0000-0000-000000000003');
-- Una mesa no se programa.
insert into public.pedidos (id, numero, canal, mesa, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000004', 9104, 'salon', '4', 'pendiente', 20000, 'dashboard', pg_temp.dia(3));
select pg_temp.con_items();
select 'r4 salon|' || pg_temp.ped('1b000000-0000-0000-0000-000000000004');
-- A uno común se le pone horario de acá a dos semanas.
update public.pedidos set programado_para = pg_temp.dia(14, '21:00') where numero = 9100;
select 'r5|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000')
       || '|' || (select (abs(extract(epoch from (cargado_at - now()))) < 60)::text from public.pedidos where numero = 9100);
update public.pedidos set programado_para = pg_temp.dia(7, '13:00') where numero = 9100;
select 'r6 otra fecha|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000')
       || '|' || (select to_char(created_at at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') from public.pedidos where numero = 9100);
update public.pedidos set notas = 'sin wasabi' where numero = 9100;
select 'r7 otro cambio|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
update public.pedidos set created_at = now() where numero = 9100;
select 'r8 fecha a mano|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
update public.pedidos set programado_para = null where numero = 9100;
select 'r9 sin horario|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
-- Cancelar uno programado lo trae a hoy (se ve en la papelera); restaurarlo lo devuelve a su día.
update public.pedidos set programado_para = pg_temp.dia(5) where numero = 9100;
update public.pedidos set estado = 'cancelado' where numero = 9100;
select 'r10 cancelado|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
update public.pedidos set estado = 'pendiente' where numero = 9100;
select 'r11 restaurado|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
-- Cerrarlo antes de su día: la venta es de hoy.
update public.pedidos set estado = 'entregado' where numero = 9100;
select 'r12 cerrado antes|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');
-- Reabrirlo no lo manda de vuelta a la agenda.
update public.pedidos set estado = 'preparando' where numero = 9100;
select 'r13 reabierto|' || pg_temp.ped('1b000000-0000-0000-0000-000000000000');

\echo '-- R14 la web (anon, por crear_pedido_web) sigue cargando pedidos, con horario y sin horario'
alter table public.pedidos disable trigger trg_pedido_web_horario;
set role anon;
select 'r14 web|' || ((public.crear_pedido_web('delivery', '[{"nombre":"Rolls","cantidad":1,"precio_unitario":30000}]'::jsonb,
         'Web con horario', '3415550001', 'Salta 2100', null, 0, null, now() + interval '2 days')) ? 'id')::text
       || '|' || ((public.crear_pedido_web('takeaway', '[{"nombre":"Rolls","cantidad":2,"precio_unitario":15000}]'::jsonb,
         'Web ya', '3415550002')) ? 'id')::text;
reset role;
alter table public.pedidos enable trigger trg_pedido_web_horario;
select 'r14 web|' || string_agg(estado || ':' || total::int || ':' || (abs(extract(epoch from (created_at - now()))) < 60) || ':' || (cargado_at is null), ' ' order by cliente_nombre)
  from public.pedidos where cliente_nombre in ('Web con horario', 'Web ya');

\echo '== D: pagos adelantados'
\echo '-- D1 quién puede (2 errores: cocina no cobra; anon no entra)'
select pg_temp.como('00000000-0000-0000-0000-0000000000c1', 'cocina');
set role authenticated;
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 30000, 'transferencia');
reset role;
set role anon;
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 30000, 'transferencia');
reset role;
\echo '-- D2 el admin anota $30.000 de un pedido de $80.000'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'd2|' || (r->>'adelantado') || '|' || (r->>'resta') || '|' || (r->>'total')
  from public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 30000, 'transferencia', null, 'Transf. Galicia') r;
\echo '-- D3 lo que no se puede (6 errores)'
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 60000, 'efectivo');
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 1000, 'tarjeta_debito');
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 0, 'efectivo');
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 1000, 'cheque');
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 1000, 'efectivo', null, null, current_date + 3);
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000004', 1000, 'efectivo');
\echo '-- D4 el resto en efectivo: queda pago; uno más ya no entra (1 error)'
select 'd4|' || (r->>'adelantado') || '|' || (r->>'resta')
  from public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 50000, 'efectivo') r;
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 100, 'efectivo');
reset role;
select 'd5 caja intacta|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000001') || '|' || pg_temp.adel('1b000000-0000-0000-0000-000000000001');
\echo '-- D6 anular el de efectivo (y anularlo dos veces: 1 error)'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'd6|' || (r->>'adelantado') || '|' || (r->>'resta')
  from public.pedido_adelanto_anular((select id from public.pedido_adelantos where pedido_id = '1b000000-0000-0000-0000-000000000001' and medio_pago = 'efectivo')) r;
select public.pedido_adelanto_anular((select id from public.pedido_adelantos where pedido_id = '1b000000-0000-0000-0000-000000000001' and medio_pago = 'efectivo'));
\echo '-- D7 no se escribe la tabla a mano (1 error) y la lee quien ve pedidos'
insert into public.pedido_adelantos (pedido_id, medio_pago, monto) values ('1b000000-0000-0000-0000-000000000001', 'efectivo', 5);
select 'd7 admin ve|' || count(*) from public.pedido_adelantos;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1', 'cocina');
set role authenticated;
select 'd7 cocina ve|' || count(*) from public.pedido_adelantos;
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000e1', 'empleado');
set role authenticated;
select 'd7 empleado ve|' || count(*) from public.pedido_adelantos;
reset role;

\echo '-- D8 se cierra con la caja CERRADA: el adelanto entra como cobro sin turno'
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000005', 9105, 'takeaway', 'pendiente', 40000, 'dashboard', pg_temp.dia(1));
select pg_temp.con_items();
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'd8|' || (r->>'resta') from public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000005', 40000, 'transferencia') r;
reset role;
update public.pedidos set estado = 'entregado' where numero = 9105;
select 'd8|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000005') || '|' || pg_temp.adel('1b000000-0000-0000-0000-000000000005');

-- Se abre la caja.
insert into public.caja_turnos (id, estado, apertura_monto, business_date, apertura_at, cierre_at, cierre_monto)
 values (:T0, 'cerrado', 0, current_date - 2, now() - interval '50 hours', now() - interval '42 hours', 1000);
insert into public.caja_turnos (id, estado, apertura_monto, business_date, apertura_at)
 values (:T1, 'abierto', 20000, current_date, now() - interval '1 hour');

\echo '-- D9 se cierra con la caja abierta: entra al turno, con su nota'
update public.pedidos set estado = 'entregado' where numero = 9101;
select 'd9|' || pg_temp.ped('1b000000-0000-0000-0000-000000000001') || '|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000001') || '|' || pg_temp.adel('1b000000-0000-0000-0000-000000000001');
select 'd9 nota|' || (notas like 'Pago adelantado del __/__ · Transf. Galicia')::text from public.pagos where pedido_id = '1b000000-0000-0000-0000-000000000001';
\echo '-- D10 reabrir y volver a cerrar no lo duplica'
update public.pedidos set estado = 'preparando' where numero = 9101;
select 'd10 reabierto|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000001') || '|' || pg_temp.adel('1b000000-0000-0000-0000-000000000001');
update public.pedidos set estado = 'entregado' where numero = 9101;
select 'd10 recerrado|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000001') || '|' || pg_temp.adel('1b000000-0000-0000-0000-000000000001');
\echo '-- D11 con el pedido cerrado no se anota ni se anula (2 errores)'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000001', 100, 'efectivo');
select public.pedido_adelanto_anular((select id from public.pedido_adelantos where pedido_id = '1b000000-0000-0000-0000-000000000001' and anulado_at is null));
reset role;
\echo '-- D12 seña + resto cobrado al cerrar (lo que hace la pantalla)'
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000006', 9106, 'delivery', 'pendiente', 80000, 'dashboard', pg_temp.dia(1));
select pg_temp.con_items();
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'd12|' || (r->>'resta') from public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000006', 30000, 'transferencia') r;
insert into public.pagos (pedido_id, medio_pago, monto) values ('1b000000-0000-0000-0000-000000000006', 'efectivo', 50000);
update public.pedidos set estado = 'entregado' where numero = 9106;
reset role;
select 'd12|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000006');
\echo '-- D13 un dispositivo sin actualizar cobra todo junto: el adelanto no se suma otra vez'
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000007', 9107, 'takeaway', 'pendiente', 50000, 'dashboard', pg_temp.dia(1));
select pg_temp.con_items();
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'd13|' || (r->>'resta') from public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000007', 50000, 'transferencia') r;
reset role;
insert into public.pagos (pedido_id, medio_pago, monto) values ('1b000000-0000-0000-0000-000000000007', 'efectivo', 50000);
update public.pedidos set estado = 'entregado' where numero = 9107;
select 'd13|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000007') || '|' || pg_temp.adel('1b000000-0000-0000-0000-000000000007');
\echo '-- D14 el pedido se achicó después del adelanto: el adelanto entra igual (se ve que sobra)'
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1b000000-0000-0000-0000-000000000008', 9108, 'takeaway', 'pendiente', 30000, 'dashboard', pg_temp.dia(1));
select pg_temp.con_items();
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'd14|' || (r->>'resta') from public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000008', 30000, 'efectivo') r;
reset role;
update public.pedido_items set precio_unitario = 20000 where pedido_id = '1b000000-0000-0000-0000-000000000008';
update public.pedidos set estado = 'entregado' where numero = 9108;
select 'd14|' || pg_temp.cobros('1b000000-0000-0000-0000-000000000008');
\echo '-- D15 uno con un cobro común ya cargado no admite adelanto (1 error)'
insert into public.pedidos (id, numero, canal, estado, total, origen) values
 ('1b000000-0000-0000-0000-000000000009', 9109, 'takeaway', 'listo', 25000, 'dashboard');
select pg_temp.con_items();
insert into public.pagos (pedido_id, medio_pago, monto) values ('1b000000-0000-0000-0000-000000000009', 'efectivo', 25000);
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select public.pedido_adelanto_registrar('1b000000-0000-0000-0000-000000000009', 1000, 'efectivo');
reset role;

\echo '== P: «Programar» un pedido que ya estaba cargado'
-- El caso de Noe: lo cargó, lo cobró para dejar asentado el pago (caja cerrada: quedó sin turno).
insert into public.pedidos (id, numero, canal, estado, total, origen, cliente_nombre, cerrada_at) values
 ('1c000000-0000-0000-0000-000000000001', 9201, 'takeaway', 'entregado', 120000, 'dashboard', 'Fiestas 60 piezas', now() - interval '2 days'),
 ('1c000000-0000-0000-0000-000000000002', 9202, 'takeaway', 'entregado', 45000, 'dashboard', 'Cobrado hoy en la caja', now()),
 ('1c000000-0000-0000-0000-000000000003', 9203, 'takeaway', 'entregado', 33000, 'dashboard', 'Cobrado en un turno cerrado', now() - interval '45 hours'),
 ('1c000000-0000-0000-0000-000000000004', 9204, 'takeaway', 'pendiente', 15000, 'dashboard', 'Sin cobrar', null),
 ('1c000000-0000-0000-0000-000000000005', 9205, 'takeaway', 'cancelado', 15000, 'dashboard', 'Cancelado', null),
 ('1c000000-0000-0000-0000-000000000006', 9206, 'takeaway', 'entregado', 70000, 'dashboard', 'Facturado', now());
select pg_temp.con_items();
insert into public.pedido_items (pedido_id, nombre, cantidad, precio_unitario, tomado_at, listo_at) values
 ('1c000000-0000-0000-0000-000000000001', 'Omakase 60 piezas', 1, 120000, now() - interval '2 days', now() - interval '2 days');
insert into public.pagos (pedido_id, medio_pago, monto, numero_operacion, created_at) values
 ('1c000000-0000-0000-0000-000000000001', 'transferencia', 120000, null, now() - interval '2 days'),
 ('1c000000-0000-0000-0000-000000000002', 'efectivo', 45000, null, now() - interval '10 minutes'),
 ('1c000000-0000-0000-0000-000000000003', 'efectivo', 33000, null, now() - interval '45 hours'),
 ('1c000000-0000-0000-0000-000000000006', 'tarjeta_debito', 70000, '4471', now() - interval '10 minutes');
update public.pagos set caja_turno_id = null where pedido_id = '1c000000-0000-0000-0000-000000000001';
update public.pagos set caja_turno_id = :T0 where pedido_id = '1c000000-0000-0000-0000-000000000003';
insert into public.comprobantes_fiscales (pedido_id, estado, tipo_cbte, punto_venta, numero, cae, importe_total)
 values ('1c000000-0000-0000-0000-000000000006', 'autorizado', 6, 2, 900, '70000000000000', 70000);
select 'p0|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000001') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000002') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000003');

\echo '-- P1 quién puede (2 errores: empleado no; cocina no toca uno cobrado)'
select pg_temp.como('00000000-0000-0000-0000-0000000000e1', 'empleado');
set role authenticated;
select public.pedido_programar('1c000000-0000-0000-0000-000000000004', pg_temp.dia(9));
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1', 'cocina');
set role authenticated;
select public.pedido_programar('1c000000-0000-0000-0000-000000000001', pg_temp.dia(9));
\echo '-- P2 cocina sí programa uno sin cobrar'
select 'p2|' || (r->>'reabierto') || '|' || (r->>'cobros_convertidos') || '|' || (r->>'adelantado')
  from public.pedido_programar('1c000000-0000-0000-0000-000000000004', pg_temp.dia(9)) r;
reset role;
select 'p2|' || pg_temp.ped('1c000000-0000-0000-0000-000000000004');
\echo '-- P3 fechas que no van (3 errores: hoy, vacía, a más de un año)'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select public.pedido_programar('1c000000-0000-0000-0000-000000000001', now() + interval '5 minutes');
select public.pedido_programar('1c000000-0000-0000-0000-000000000001', null);
select public.pedido_programar('1c000000-0000-0000-0000-000000000001', now() + interval '400 days');
\echo '-- P4 el de Noe: cobrado sin turno → programado, con el cobro como pago adelantado'
select 'p4|' || (r->>'reabierto') || '|' || (r->>'cobros_convertidos') || '|' || (r->>'adelantado') || '|' || (r->>'total')
  from public.pedido_programar('1c000000-0000-0000-0000-000000000001', pg_temp.dia(9, '21:00')) r;
reset role;
select 'p4|' || pg_temp.ped('1c000000-0000-0000-0000-000000000001') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000001') || '|' || pg_temp.adel('1c000000-0000-0000-0000-000000000001');
select 'p4 recibido|' || (recibido_el = ((now() - interval '2 days') at time zone 'America/Argentina/Buenos_Aires')::date)::text from public.pedido_adelantos where pedido_id = '1c000000-0000-0000-0000-000000000001';
select 'p4 cocina de cero|' || (tomado_at is null and listo_at is null)::text from public.pedido_items where pedido_id = '1c000000-0000-0000-0000-000000000001';
select 'p4 sin turno quedan|' || count(*) from public.pagos where caja_turno_id is null and pedido_id::text like '1c000000-%';
\echo '-- P5 cobrado hoy con la caja abierta: sale de la caja de hoy'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'p5|' || (r->>'reabierto') || '|' || (r->>'cobros_convertidos') || '|' || (r->>'adelantado')
  from public.pedido_programar('1c000000-0000-0000-0000-000000000002', pg_temp.dia(2)) r;
reset role;
select 'p5|' || pg_temp.ped('1c000000-0000-0000-0000-000000000002') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000002') || '|' || pg_temp.adel('1c000000-0000-0000-0000-000000000002');
\echo '-- P6 lo que no se toca (4 errores: turno cerrado, facturado, cancelado, mesa)'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select public.pedido_programar('1c000000-0000-0000-0000-000000000003', pg_temp.dia(2));
select public.pedido_programar('1c000000-0000-0000-0000-000000000006', pg_temp.dia(2));
select public.pedido_programar('1c000000-0000-0000-0000-000000000005', pg_temp.dia(2));
select public.pedido_programar('1b000000-0000-0000-0000-000000000004', pg_temp.dia(2));
reset role;
select 'p6|' || pg_temp.ped('1c000000-0000-0000-0000-000000000003') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000003') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000006');
\echo '-- P7 una cargada como "ya cobrada, no afecta la caja"'
insert into public.pedidos (id, numero, canal, estado, total, origen, afecta_caja, medio_pago, cerrada_at) values
 ('1c000000-0000-0000-0000-000000000007', 9207, 'takeaway', 'entregado', 90000, 'dashboard', false, 'transferencia', now());
select pg_temp.con_items();
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'p7|' || (r->>'reabierto') || '|' || (r->>'cobros_convertidos') || '|' || (r->>'adelantado')
  from public.pedido_programar('1c000000-0000-0000-0000-000000000007', pg_temp.dia(2)) r;
reset role;
select 'p7|' || pg_temp.ped('1c000000-0000-0000-0000-000000000007') || '|' || (select afecta_caja::text from public.pedidos where numero = 9207) || '|' || pg_temp.adel('1c000000-0000-0000-0000-000000000007');
\echo '-- P8 uno que ya tenía el horario puesto desde antes del SQL 70 (la fecha no se había movido)'
alter table public.pedidos disable trigger trg_pedidos_05_programado;
insert into public.pedidos (id, numero, canal, estado, total, origen, programado_para) values
 ('1c000000-0000-0000-0000-000000000008', 9208, 'takeaway', 'pendiente', 60000, 'dashboard', pg_temp.dia(4));
select pg_temp.con_items();
alter table public.pedidos enable trigger trg_pedidos_05_programado;
select 'p8 antes|' || pg_temp.ped('1c000000-0000-0000-0000-000000000008');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1', 'admin');
set role authenticated;
select 'p8|' || (r->>'reabierto') from public.pedido_programar('1c000000-0000-0000-0000-000000000008', pg_temp.dia(4)) r;
reset role;
select 'p8|' || pg_temp.ped('1c000000-0000-0000-0000-000000000008');
\echo '-- P9 el día llega: se cierra el de Noe y recién ahí entra a la caja'
update public.pedidos set estado = 'entregado' where numero = 9201;
select 'p9|' || pg_temp.ped('1c000000-0000-0000-0000-000000000001') || '|' || pg_temp.cobros('1c000000-0000-0000-0000-000000000001') || '|' || pg_temp.adel('1c000000-0000-0000-0000-000000000001');

\echo '== El diagnóstico 70a lee sin romper'
\i ../../SQL-CIERRES/70a-diagnostico-pedidos-programados.sql
\echo '== El SQL 70 corre por segunda vez'
\i ../../SQL-CIERRES/70-pedidos-programados.sql
select 'fin|' || pg_temp.adel('1c000000-0000-0000-0000-000000000001') || '|' || (select count(*) from public.pedido_adelantos);
