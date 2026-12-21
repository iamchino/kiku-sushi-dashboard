-- Datos para las pruebas de «Asignar al turno» (se carga sobre seed-ui.sql).
-- Arma lo que le pasó a Noe el 19/12: cobros hechos con la caja cerrada (quedan
-- "sin turno") y, al abrir la caja, una persona que edita la Caja pero no es
-- admin los quiere llevar al turno para hacer el arqueo.
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000e2','encargada@kiku.test','{"role":"encargada"}'),
 ('00000000-0000-0000-0000-0000000000e3','veedora@kiku.test','{"role":"veedora"}')
on conflict do nothing;
insert into public.roles (id, nombre, descripcion, sistema, orden) values
 ('encargada','Encargada','Edita la Caja. No es admin.', false, 60),
 ('veedora','Veedora','Mira la Caja, no la edita.', false, 70)
on conflict do nothing;
insert into public.rol_permisos (rol_id, recurso_id, ver, editar) values
 ('encargada','caja', true, true), ('veedora','caja', true, false)
on conflict do nothing;
insert into public.pedidos (id, numero, canal, mesa, estado, total, personas, origen) values
 ('1a000000-0000-0000-0000-000000000001', 8001, 'salon',    '4',  'entregado', 21000, 2, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000002', 8002, 'delivery', null, 'entregado', 32000, 1, 'dashboard'),
 ('1a000000-0000-0000-0000-000000000003', 8003, 'takeaway', null, 'entregado', 43000, 1, 'dashboard');
insert into public.pagos (id, pedido_id, medio_pago, monto, created_at) values
 ('fa000000-0000-0000-0000-000000000001','1a000000-0000-0000-0000-000000000001','efectivo',       21000, now() - interval '3 hours 15 minutes'),
 ('fa000000-0000-0000-0000-000000000002','1a000000-0000-0000-0000-000000000002','transferencia',  32000, now() - interval '3 hours 10 minutes'),
 ('fa000000-0000-0000-0000-000000000003','1a000000-0000-0000-0000-000000000003','efectivo',       43000, now() - interval '3 hours 5 minutes');
-- Al insertarlos el trigger los engancha al turno abierto del seed; en la
-- realidad no había ninguno abierto, así que quedaron sin turno.
update public.pagos set caja_turno_id = null where id::text like 'fa000000-%';
