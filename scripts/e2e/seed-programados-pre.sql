-- Datos para probar el dashboard nuevo contra una base SIN el SQL 70 (pedidos
-- programados). Se carga sobre seed-ui.sql. No usa nada del SQL 70.
insert into public.menu_items (id, tipo, categoria, nombre, precio, precio_num, orden) values
 ('a7000000-0000-0000-0000-000000000001','carta','Especial Fiestas','Omakase 60 piezas','$120.000', 120000, 1),
 ('a7000000-0000-0000-0000-000000000003','carta','Combinados','Combinado x15','$28.000', 28000, 3);
-- Uno cargado y cobrado anteayer (cobro sin turno), como los de Noe.
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, created_at, cerrada_at) values
 ('1d000000-0000-0000-0000-000000000001', 9301, 'takeaway', 'entregado', 'dashboard', 'Carla Fiestas', now() - interval '2 days', now() - interval '2 days');
-- Uno abierto con «Horario de salida» para dentro de cuatro días: sin el SQL 70
-- su fecha sigue siendo la de carga.
insert into public.pedidos (id, numero, canal, estado, origen, cliente_nombre, programado_para) values
 ('1d000000-0000-0000-0000-000000000002', 9302, 'takeaway', 'pendiente', 'dashboard', 'Lucas a futuro',
  (((now() at time zone 'America/Argentina/Buenos_Aires')::date + 4)::text || ' 20:30')::timestamp at time zone 'America/Argentina/Buenos_Aires');
insert into public.pedido_items (pedido_id, nombre, cantidad, precio_unitario) values
 ('1d000000-0000-0000-0000-000000000001', 'Omakase 60 piezas', 1, 120000),
 ('1d000000-0000-0000-0000-000000000002', 'Rolls para el futuro', 2, 28000);
insert into public.pagos (id, pedido_id, medio_pago, monto, created_at) values
 ('fd000000-0000-0000-0000-000000000001', '1d000000-0000-0000-0000-000000000001', 'transferencia', 120000, now() - interval '2 days');
update public.pagos set caja_turno_id = null where id = 'fd000000-0000-0000-0000-000000000001';
