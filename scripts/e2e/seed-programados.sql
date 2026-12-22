-- Datos para las pruebas de pedidos programados y pagos adelantados (SQL 70).
-- Se carga sobre seed-ui.sql, con el SQL 70 aplicado. Arma lo que le pasó a
-- Noe el 22/12 (un pedido de Fiestas que cargó y cobró para dejar asentado el
-- pago: quedó cerrado y con el cobro "sin turno") y una agenda con un poco de
-- todo: uno de hoy ya pago, uno con seña, uno de la web y uno que quedó abierto.
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000c1','cocina@kiku.test','{"role":"cocina"}')
on conflict do nothing;
insert into public.menu_items (id, tipo, categoria, nombre, precio, precio_num, orden) values
 ('a7000000-0000-0000-0000-000000000001','carta','Especial Fiestas','Omakase 60 piezas','$120.000', 120000, 1),
 ('a7000000-0000-0000-0000-000000000002','carta','Especial Fiestas','Omakase 100 piezas','$190.000', 190000, 2),
 ('a7000000-0000-0000-0000-000000000003','carta','Combinados','Combinado x15','$28.000', 28000, 3);

-- Día de servicio (la madrugada es de la noche anterior) a una hora.
create or replace function pg_temp.dia(p_dias int, p_hora text) returns timestamptz language sql as $$
  select ((public.kiku_dia_servicio(now()) + p_dias)::text || ' ' || p_hora)::timestamp at time zone 'America/Argentina/Buenos_Aires'
$$;

-- 9301 · El de Noe: cargado y cobrado anteayer con la caja cerrada.
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, cliente_telefono, created_at, cerrada_at) values
 ('1d000000-0000-0000-0000-000000000001', 9301, 'takeaway', 'entregado', 'dashboard', 'Carla Fiestas', '341 555-0101', now() - interval '2 days', now() - interval '2 days');
-- 9302 · Programado para pasado mañana, con seña.
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, cliente_telefono, programado_para, notas) values
 ('1d000000-0000-0000-0000-000000000002', 9302, 'takeaway', 'pendiente', 'dashboard', 'Lucas Seña', '341 555-0202', pg_temp.dia(2, '20:30'), 'Sin wasabi');
-- 9303 · Se cargó hace tres días para HOY a las 21: llegó su día. Pago entero por adelantado.
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, cliente_direccion, programado_para, created_at, cargado_at) values
 ('1d000000-0000-0000-0000-000000000003', 9303, 'delivery', 'pendiente', 'dashboard', 'Marta de hoy', 'Córdoba 1500', pg_temp.dia(0, '21:00'), pg_temp.dia(0, '21:00'), now() - interval '3 days');
-- 9305 · Era para anteayer y quedó abierto.
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, programado_para, created_at, cargado_at) values
 ('1d000000-0000-0000-0000-000000000005', 9305, 'takeaway', 'pendiente', 'dashboard', 'Quedó abierto', pg_temp.dia(-2, '20:00'), pg_temp.dia(-2, '20:00'), now() - interval '5 days');
-- 9304 · De la web, para mañana (los de la web no cambian de fecha).
alter table public.pedidos disable trigger trg_pedido_web_horario;
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, cliente_direccion, programado_para) values
 ('1d000000-0000-0000-0000-000000000004', 9304, 'delivery', 'pendiente', 'web', 'Web de mañana', 'Salta 2100', pg_temp.dia(1, '20:00'));
alter table public.pedidos enable trigger trg_pedido_web_horario;

insert into public.pedido_items (pedido_id, nombre, cantidad, precio_unitario, menu_item_id) values
 ('1d000000-0000-0000-0000-000000000001', 'Omakase 60 piezas', 1, 120000, 'a7000000-0000-0000-0000-000000000001'),
 ('1d000000-0000-0000-0000-000000000002', 'Combinado x15', 2, 28000, 'a7000000-0000-0000-0000-000000000003'),
 ('1d000000-0000-0000-0000-000000000002', 'Gyozas', 3, 8000, null),
 ('1d000000-0000-0000-0000-000000000003', 'Combinado de hoy x20', 1, 50000, null),
 ('1d000000-0000-0000-0000-000000000004', 'Rolls de la web', 1, 30000, null),
 ('1d000000-0000-0000-0000-000000000005', 'Pedido viejo', 1, 9000, null);

-- El cobro de Noe: transferencia, sin turno (la caja estaba cerrada).
insert into public.pagos (id, pedido_id, medio_pago, monto, created_at) values
 ('fd000000-0000-0000-0000-000000000001', '1d000000-0000-0000-0000-000000000001', 'transferencia', 120000, now() - interval '2 days');
update public.pagos set caja_turno_id = null where id = 'fd000000-0000-0000-0000-000000000001';

-- Lo adelantado: la seña de Lucas y el pago entero de Marta.
insert into public.pedido_adelantos (pedido_id, medio_pago, monto, recibido_el, notas) values
 ('1d000000-0000-0000-0000-000000000002', 'transferencia', 30000, (now() at time zone 'America/Argentina/Buenos_Aires')::date - 1, null),
 ('1d000000-0000-0000-0000-000000000003', 'transferencia', 50000, (now() at time zone 'America/Argentina/Buenos_Aires')::date - 3, 'Transf. Galicia');
