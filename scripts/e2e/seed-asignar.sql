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
-- Los cobros tienen que ser de HOY (la Caja abre mostrando hoy) y de ANTES de
-- que se abriera la caja (si no, el arqueo los cuenta igual, por la hora). El
-- turno de seed-ui abre "hace 3 horas", y con eso la batería fallaba si se
-- corría de madrugada: los cobros quedaban en el día anterior. Acá el turno se
-- trae a hace 20 segundos y los cobros van unos minutos antes, sin pasarse
-- para atrás de la medianoche.
update public.caja_turnos set apertura_at = now() - interval '20 seconds' where estado = 'abierto';
insert into public.pagos (id, pedido_id, medio_pago, monto, created_at)
select v.id::uuid, v.pedido::uuid, v.medio, v.monto,
       greatest(now() - make_interval(mins => v.minutos),
                (date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires') + make_interval(secs => 10 - v.minutos))
  from (values
    ('fa000000-0000-0000-0000-000000000001', '1a000000-0000-0000-0000-000000000001', 'efectivo',      21000, 9),
    ('fa000000-0000-0000-0000-000000000002', '1a000000-0000-0000-0000-000000000002', 'transferencia', 32000, 8),
    ('fa000000-0000-0000-0000-000000000003', '1a000000-0000-0000-0000-000000000003', 'efectivo',      43000, 7)
  ) as v(id, pedido, medio, monto, minutos);
-- Al insertarlos el trigger los engancha al turno abierto del seed; en la
-- realidad no había ninguno abierto, así que quedaron sin turno.
update public.pagos set caja_turno_id = null where id::text like 'fa000000-%';
