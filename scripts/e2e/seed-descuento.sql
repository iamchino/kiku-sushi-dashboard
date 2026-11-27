-- Datos para las pruebas del «Control de descuento» (se carga sobre seed-ui.sql).
-- Arma, en chico, lo que mostró el diagnóstico del local: bebidas del
-- inventario que ningún producto baja, combinados con el combo armado pero sin
-- conectar, el mismo producto en carta y en delivery, y un solo producto que
-- descuenta (por su receta).
insert into public.stock (id, nombre, unidad, stock_actual, stock_minimo, precio_unitario, tipo_stock, categoria) values
 ('c6000000-0000-0000-0000-000000000001','AGUA CON GAS','u', 44, 12, 600, 'materia_prima', 'Bebidas'),
 ('c6000000-0000-0000-0000-000000000002','AGUA SIN GAS','u', 32, 12, 600, 'materia_prima', 'Bebidas'),
 ('c6000000-0000-0000-0000-000000000003','Sprite Lata','u', 11, 6, 900, 'materia_prima', 'bebidas'),
 ('c6000000-0000-0000-0000-000000000004','Coca Cola Lata 354cc','u', 24, 6, 900, 'materia_prima', 'Bebidas'),
 ('c6000000-0000-0000-0000-000000000005','Las Perdices Riesling x 750cc','u', 8, 2, 10000, 'materia_prima', 'Bebidas'),
 ('c6000000-0000-0000-0000-000000000006','Salmón','kg', 10, 2, 20000, 'materia_prima', 'Pescaderia'),
 ('c6000000-0000-0000-0000-000000000007','Servilletas','u', 100, 0, 10, 'materia_prima', 'Varios'),
 ('c6000000-0000-0000-0000-000000000008','Wafles','u', 30, 5, 400, 'materia_prima', 'Almacen');
insert into public.menu_items (id, tipo, categoria, nombre, precio, precio_num, orden) values
 ('a6000000-0000-0000-0000-000000000001','carta','Bebidas sin alcohol','Agua c/gas','$3.000', 3000, 1),
 ('a6000000-0000-0000-0000-000000000002','carta','Bebidas sin alcohol','Agua s/gas','$3.000', 3000, 2),
 ('a6000000-0000-0000-0000-000000000003','carta','Bebidas sin alcohol','Coca cola lata','$3.500', 3500, 3),
 ('a6000000-0000-0000-0000-000000000004','carta','Bebidas sin alcohol','Sprite lata','$3.500', 3500, 4),
 ('a6000000-0000-0000-0000-000000000005','carta','Salon','Cubierto','$1.500', 1500, 5),
 ('a6000000-0000-0000-0000-000000000006','carta','Combinados','Kiku 15 pzas','$34.600', 34600, 6),
 ('a6000000-0000-0000-0000-000000000007','carta','Rolls','Roll salmón','$9.000', 9000, 7),
 ('a6000000-0000-0000-0000-000000000008','carta','Entradas','Tataki','$12.000', 12000, 8),
 ('a6000000-0000-0000-0000-000000000009','carta','Vinos por Copa','Copa Vino Blanco','$6.000', 6000, 9),
 ('a6000000-0000-0000-0000-000000000011','delivery','Bebidas','Agua c/gas','$3.200', 3200, 1),
 ('a6000000-0000-0000-0000-000000000016','delivery','Combinados Kiku','Kiku 15 pzas','$36.000', 36000, 2);
-- Recetas: Roll salmón y Tataki tienen producto (Recetas las conecta sola);
-- la de Tataki está vacía. Philadelphia y Copa Dulce no están en ningún producto.
insert into public.recetas (id, nombre, menu_item_id, porciones, tipo) values
 ('d6000000-0000-0000-0000-000000000001','Roll salmón','a6000000-0000-0000-0000-000000000007', 1, 'final'),
 ('d6000000-0000-0000-0000-000000000002','Philadelphia Roll', null, 1, 'final'),
 ('d6000000-0000-0000-0000-000000000003','Tataki','a6000000-0000-0000-0000-000000000008', 1, 'final'),
 ('d6000000-0000-0000-0000-000000000004','Copa Dulce', null, 1, 'final');
insert into public.receta_ingredientes (receta_id, stock_id, cantidad) values
 ('d6000000-0000-0000-0000-000000000001','c6000000-0000-0000-0000-000000000006', 0.1),
 ('d6000000-0000-0000-0000-000000000002','c6000000-0000-0000-0000-000000000006', 0.08),
 ('d6000000-0000-0000-0000-000000000004','c6000000-0000-0000-0000-000000000008', 1);
-- El combo del Kiku 15 (solo el de carta): 8 piezas de Roll salmón (1 roll) y 4 de Philadelphia (medio).
insert into public.combos (id, nombre, menu_item_id, activo) values
 ('cb600000-0000-0000-0000-000000000001','Kiku 15 pzas','a6000000-0000-0000-0000-000000000006', true);
insert into public.combo_items (combo_id, receta_id, cantidad, piezas_por_unidad) values
 ('cb600000-0000-0000-0000-000000000001','d6000000-0000-0000-0000-000000000001', 8, 8),
 ('cb600000-0000-0000-0000-000000000001','d6000000-0000-0000-0000-000000000002', 4, 8);
-- Dos pedidos entregados hoy: una mesa y un delivery.
insert into public.pedidos (id, numero, canal, mesa, mesa_id, estado, total, personas, origen) values
 ('16000000-0000-0000-0000-000000000001', 9101, 'salon', '5', '60000000-0000-0000-0000-000000000005', 'pendiente', 0, 4, 'dashboard'),
 ('16000000-0000-0000-0000-000000000002', 9102, 'delivery', null, null, 'pendiente', 0, 1, 'dashboard');
insert into public.pedido_items (id, pedido_id, menu_item_id, nombre, cantidad, precio_unitario) values
 ('17000000-0000-0000-0000-000000000001','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000001','Agua c/gas', 5, 3000),
 ('17000000-0000-0000-0000-000000000002','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000003','Coca cola lata', 2, 3500),
 ('17000000-0000-0000-0000-000000000003','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000005','Cubierto', 4, 1500),
 ('17000000-0000-0000-0000-000000000004','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000006','Kiku 15 pzas', 2, 34600),
 ('17000000-0000-0000-0000-000000000005','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000007','Roll salmón', 1, 9000),
 ('17000000-0000-0000-0000-000000000006','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000008','Tataki', 1, 12000),
 ('17000000-0000-0000-0000-000000000007','16000000-0000-0000-0000-000000000001','a6000000-0000-0000-0000-000000000009','Copa Vino Blanco', 3, 6000),
 ('17000000-0000-0000-0000-000000000008','16000000-0000-0000-0000-000000000001', null,'Propina', 1, 2000),
 ('17000000-0000-0000-0000-000000000011','16000000-0000-0000-0000-000000000002','a6000000-0000-0000-0000-000000000011','Agua c/gas', 2, 3200),
 ('17000000-0000-0000-0000-000000000012','16000000-0000-0000-0000-000000000002','a6000000-0000-0000-0000-000000000016','Kiku 15 pzas', 1, 36000);
update public.pedidos set estado = 'entregado', cerrada_at = now() where id in ('16000000-0000-0000-0000-000000000001','16000000-0000-0000-0000-000000000002');
