-- Batería SQL del descuento de stock con las ventas (SQL 64 + lo de siempre).
-- Correr sobre una base de prep-db.sh … si sin-datos.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t','{"role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000b1','mozo@t','{"role":"mozo"}'),
 ('00000000-0000-0000-0000-0000000000e1','emple@t','{"role":"empleado"}')
on conflict do nothing;
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;
-- Stock de un ítem, sin ceros de más.
create or replace function pg_temp.st(p_nombre text) returns text language sql as $$
  select trim(trailing '.' from trim(trailing '0' from stock_actual::text)) from public.stock where nombre = p_nombre
$$;
insert into public.salones (id, nombre) values ('5a000000-0000-0000-0000-000000000001','Salón') on conflict do nothing;
insert into public.mesas (id, salon_id, numero, nombre, capacidad) values
 ('3e000000-0000-0000-0000-000000000001','5a000000-0000-0000-0000-000000000001', 1, 'Mesa 1', 4),
 ('3e000000-0000-0000-0000-000000000002','5a000000-0000-0000-0000-000000000001', 2, 'Mesa 2', 4);
insert into public.stock (id, nombre, unidad, stock_actual, stock_minimo, precio_unitario, tipo_stock, categoria) values
 ('c1000000-0000-0000-0000-000000000001','Coca lata','u', 24, 6, 800, 'materia_prima', 'Bebidas'),
 ('c1000000-0000-0000-0000-000000000002','Salmón','kg', 10, 2, 20000, 'materia_prima', 'Pescaderia'),
 ('c1000000-0000-0000-0000-000000000003','Vino Riesling x750','u', 8, 2, 10000, 'materia_prima', 'Bebidas'),
 ('c1000000-0000-0000-0000-000000000004','Servilletas','u', 100, 0, 10, 'materia_prima', 'Varios'),
 ('c1000000-0000-0000-0000-000000000005','Arroz crudo','kg', 20, 0, 1500, 'materia_prima', 'Almacen');
insert into public.menu_items (id, tipo, categoria, nombre, precio, precio_num) values
 ('a1000000-0000-0000-0000-000000000001','carta','Bebidas','Coca Cola','$2.000', 2000),
 ('a1000000-0000-0000-0000-000000000002','carta','Rolls','Roll salmón','$9.000', 9000),
 ('a1000000-0000-0000-0000-000000000003','carta','Entradas','Langostinos furai', null, null),
 ('a1000000-0000-0000-0000-000000000004','carta','Vinos','Riesling','$25.000', 25000),
 ('a1000000-0000-0000-0000-000000000005','carta','Combinados','Combinado 2 rolls','$16.000', 16000),
 ('a1000000-0000-0000-0000-000000000006','delivery','Bebidas','Coca Cola','$2.200', 2200),
 ('a1000000-0000-0000-0000-000000000007','carta','Postres','Postre que se va a borrar','$5.000', 5000);
insert into public.menu_item_variantes (id, menu_item_id, nombre, piezas, precio, orden) values
 ('b1000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000003','x2', 2, 6000, 0),
 ('b1000000-0000-0000-0000-000000000004','a1000000-0000-0000-0000-000000000003','x4', 4, 11000, 1);
-- Arroz cocido: producción intermedia con stock propio (el descuento se corta ahí).
insert into public.recetas (id, nombre, porciones, tipo, lleva_stock) values
 ('d1000000-0000-0000-0000-000000000009','Arroz cocido', 10, 'intermedia', true);
insert into public.receta_ingredientes (receta_id, stock_id, cantidad) values ('d1000000-0000-0000-0000-000000000009','c1000000-0000-0000-0000-000000000005', 1);
-- Roll salmón: 0,1 kg de salmón + 0,2 porciones de arroz cocido. El vínculo lo crea el trigger de Recetas.
insert into public.recetas (id, nombre, menu_item_id, porciones, tipo) values
 ('d1000000-0000-0000-0000-000000000001','Roll salmón','a1000000-0000-0000-0000-000000000002', 1, 'final'),
 ('d1000000-0000-0000-0000-000000000003','Langostino (1 pieza)', null, 1, 'final'),
 ('d1000000-0000-0000-0000-000000000007','Postre', 'a1000000-0000-0000-0000-000000000007', 1, 'final');
insert into public.receta_ingredientes (receta_id, stock_id, subreceta_id, cantidad) values
 ('d1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000002', null, 0.1),
 ('d1000000-0000-0000-0000-000000000001', null, 'd1000000-0000-0000-0000-000000000009', 0.2),
 ('d1000000-0000-0000-0000-000000000003','c1000000-0000-0000-0000-000000000002', null, 0.05),
 ('d1000000-0000-0000-0000-000000000007','c1000000-0000-0000-0000-000000000004', null, 1);
insert into public.menu_item_stock_vinculos (menu_item_id, stock_id, receta_id, cantidad) values
 ('a1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000001', null, 1),
 ('a1000000-0000-0000-0000-000000000003', null, 'd1000000-0000-0000-0000-000000000003', 1);   -- × piezas de la variante
insert into public.combos (id, nombre, menu_item_id, activo) values ('cb000000-0000-0000-0000-000000000001','Combinado 2 rolls','a1000000-0000-0000-0000-000000000005', true);
insert into public.combo_items (combo_id, receta_id, cantidad, piezas_por_unidad) values ('cb000000-0000-0000-0000-000000000001','d1000000-0000-0000-0000-000000000001', 16, 8);
select 'setup|' || (select count(*) from public.menu_item_stock_vinculos) || ' vínculos|arroz cocido tiene ítem: ' || (public.stock_de_receta('d1000000-0000-0000-0000-000000000009') is not null);

\echo '== D1 mesa: 3 cocas + 2 rolls → al cerrar baja la lata, el salmón y el arroz cocido (no el crudo)'
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
select public.abrir_mesa('3e000000-0000-0000-0000-000000000001', 2) as p1 \gset
select public.agregar_items_pedido(:'p1', '[{"menu_item_id":"a1000000-0000-0000-0000-000000000001","nombre":"Coca Cola","precio_unitario":2000,"cantidad":3},{"menu_item_id":"a1000000-0000-0000-0000-000000000002","nombre":"Roll salmón","precio_unitario":9000,"cantidad":2}]'::jsonb);
reset role;
select 'd1 abierto|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón');
set role authenticated;
select public.cerrar_mesa(:'p1');
reset role;
select 'd1|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón') || '|' || pg_temp.st('Arroz cocido') || '|' || pg_temp.st('Arroz crudo')
       || '|' || (select stock_descontado::text || '|' || jsonb_array_length(descuento_detalle) from public.pedidos where id = :'p1');
select 'd1 movs|' || count(*) || '|' || bool_and(notas like 'Venta pedido #%' and tipo = 'salida') from public.stock_movimientos where pedido_id = :'p1';

\echo '== D2 delivery con variante x4 (1 pieza × 4) y una coca de delivery sin vincular: baja solo el salmón'
set role authenticated;
select public.crear_pedido_con_items('delivery', null, null, '[{"menu_item_id":"a1000000-0000-0000-0000-000000000003","variante_id":"b1000000-0000-0000-0000-000000000004","nombre":"Langostinos x4","precio_unitario":11000,"cantidad":1},{"menu_item_id":"a1000000-0000-0000-0000-000000000006","nombre":"Coca Cola","precio_unitario":2200,"cantidad":2}]'::jsonb) as p2 \gset
select public.avanzar_estado_pedido(:'p2', 'pendiente');
select public.avanzar_estado_pedido(:'p2', 'preparando');
reset role;
select 'd2 listo|' || pg_temp.st('Salmón');
set role authenticated;
select public.avanzar_estado_pedido(:'p2', 'listo');
reset role;
select 'd2|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón') || '|' || (select jsonb_array_length(descuento_detalle) from public.pedidos where id = :'p2');

\echo '== D3 pedido de la web (anónimo), con la coca de delivery ya vinculada: baja al entregarlo'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select 'd3 guardar|' || public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000006', '[{"stock_id":"c1000000-0000-0000-0000-000000000001","cantidad":1}]'::jsonb);
reset role;
alter table public.pedidos disable trigger trg_pedido_web_horario;   -- el horario de la web no es lo que se prueba acá
set role anon;
select (public.crear_pedido_web('takeaway', '[{"menu_item_id":"a1000000-0000-0000-0000-000000000006","nombre":"Coca Cola","precio_unitario":1,"cantidad":2}]'::jsonb, 'Cliente Web', '3415550000')) ->> 'id' as p3 \gset
reset role;
alter table public.pedidos enable trigger trg_pedido_web_horario;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
update public.pedidos set estado = 'entregado', cerrada_at = now() where id = :'p3';
reset role;
select 'd3|' || pg_temp.st('Coca lata') || '|' || (select stock_descontado from public.pedidos where id = :'p3');

\echo '== D4 reabrir devuelve; volver a cerrar descuenta otra vez (una sola)'
set role authenticated;
select public.reabrir_pedido(:'p1');
reset role;
select 'd4 reabierto|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón') || '|' || pg_temp.st('Arroz cocido') || '|' || (select stock_descontado::text || '|' || coalesce(descuento_detalle::text, 'null') from public.pedidos where id = :'p1');
set role authenticated;
select public.cerrar_mesa(:'p1');
select public.cerrar_mesa(:'p1');
reset role;
select 'd4|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón') || '|' || pg_temp.st('Arroz cocido');

\echo '== D5 cancelar un pedido entregado devuelve el stock'
set role authenticated;
update public.pedidos set estado = 'cancelado' where id = :'p3';
reset role;
select 'd5|' || pg_temp.st('Coca lata') || '|' || (select stock_descontado from public.pedidos where id = :'p3');

\echo '== D6 corregir los renglones de un pedido entregado ajusta el stock'
\echo '   (a) cambiar la cantidad: 3 cocas → 1'
set role authenticated;
update public.pedido_items set cantidad = 1 where pedido_id = :'p1' and nombre = 'Coca Cola';
reset role;
select 'd6a|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón');
\echo '   (b) como Caja: borrar todos los renglones y cargarlos de nuevo (2 cocas, 1 roll)'
set role authenticated;
delete from public.pedido_items where pedido_id = :'p1';
reset role;
select 'd6b borrado|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón') || '|' || (select stock_descontado from public.pedidos where id = :'p1');
set role authenticated;
insert into public.pedido_items (pedido_id, menu_item_id, nombre, precio_unitario, cantidad) values
 (:'p1', 'a1000000-0000-0000-0000-000000000001', 'Coca Cola', 2000, 2),
 (:'p1', 'a1000000-0000-0000-0000-000000000002', 'Roll salmón', 9000, 1);
reset role;
select 'd6b|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Salmón') || '|' || pg_temp.st('Arroz cocido') || '|' || (select stock_descontado from public.pedidos where id = :'p1');
\echo '   (c) un pedido abierto no descuenta al agregarle renglones'
set role authenticated;
select public.abrir_mesa('3e000000-0000-0000-0000-000000000002', 2) as p4 \gset
select public.agregar_items_pedido(:'p4', '[{"menu_item_id":"a1000000-0000-0000-0000-000000000001","nombre":"Coca Cola","precio_unitario":2000,"cantidad":5}]'::jsonb);
reset role;
select 'd6c|' || pg_temp.st('Coca lata') || '|' || (select coalesce(stock_descontado, false) from public.pedidos where id = :'p4');

\echo '== D7 borrar un producto de la carta con ventas NO devuelve el stock de lo ya vendido'
set role authenticated;
select public.agregar_items_pedido(:'p4', '[{"menu_item_id":"a1000000-0000-0000-0000-000000000007","nombre":"Postre","precio_unitario":5000,"cantidad":4}]'::jsonb);
select public.cerrar_mesa(:'p4');
reset role;
select 'd7 vendido|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Servilletas');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
delete from public.menu_items where id = 'a1000000-0000-0000-0000-000000000007';
reset role;
select 'd7|' || pg_temp.st('Coca lata') || '|' || pg_temp.st('Servilletas') || '|' || (select count(*) from public.pedido_items where pedido_id = :'p4' and menu_item_id is null)
       || '|' || (select stock_descontado::text || '|' || jsonb_array_length(descuento_detalle) from public.pedidos where id = :'p4');
\echo '   (b) borrar una presentación vendida tampoco devuelve nada'
select pg_temp.st('Salmón') as antes \gset
set role authenticated;
delete from public.menu_item_variantes where id = 'b1000000-0000-0000-0000-000000000004';
reset role;
select 'd7b|' || (pg_temp.st('Salmón') = :'antes') || '|' || (select count(*) from public.pedido_items where pedido_id = :'p2' and variante_id is null and menu_item_id is not null);
\echo '   (c) sacarle el producto a un renglón a mano SÍ es una corrección: devuelve lo de ese renglón'
set role authenticated;
update public.pedido_items set menu_item_id = null where pedido_id = :'p4' and nombre = 'Coca Cola';
reset role;
select 'd7c|' || pg_temp.st('Coca lata') || '|' || (select stock_descontado from public.pedidos where id = :'p4');
update public.pedido_items set menu_item_id = 'a1000000-0000-0000-0000-000000000001' where pedido_id = :'p4' and nombre = 'Coca Cola';
select 'd7c vuelve|' || pg_temp.st('Coca lata');

\echo '== D8 un ítem de Inventario en uso no se borra (2 errores); uno suelto sí'
set role authenticated;
select 'd8 usos|' || (select string_agg((x ->> 'nombre') || ' [' || (x ->> 'tipo') || ']', ', ') from jsonb_array_elements(public.stock_usos('c1000000-0000-0000-0000-000000000001') -> 'productos') x) || '|' || (public.stock_usos('c1000000-0000-0000-0000-000000000002') -> 'recetas' -> 0 ->> 'nombre')
       || '|' || jsonb_array_length(public.stock_usos('c1000000-0000-0000-0000-000000000003') -> 'productos')
       || '|' || (public.stock_usos('c1000000-0000-0000-0000-000000000001') ->> 'movimientos')::int;
delete from public.stock where id = 'c1000000-0000-0000-0000-000000000001';
delete from public.stock where id = 'c1000000-0000-0000-0000-000000000002';
delete from public.stock where id = 'c1000000-0000-0000-0000-000000000003';
reset role;
select 'd8|' || (select count(*) from public.stock where id in ('c1000000-0000-0000-0000-000000000001','c1000000-0000-0000-0000-000000000002','c1000000-0000-0000-0000-000000000003'))
       || '|' || (select count(*) from public.menu_item_stock_vinculos where stock_id = 'c1000000-0000-0000-0000-000000000001');
insert into public.stock (id, nombre, unidad, stock_actual, stock_minimo, precio_unitario, tipo_stock, categoria) values
 ('c1000000-0000-0000-0000-000000000003','Vino Riesling x750','u', 8, 2, 10000, 'materia_prima', 'Bebidas');

\echo '== D9 guardar «Stock que descuenta»: todo o nada'
set role authenticated;
\echo '   (a) fila inválida (cantidad 0): error y queda lo de antes (1 error)'
select public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000001', '[{"stock_id":"c1000000-0000-0000-0000-000000000003","cantidad":1},{"stock_id":"c1000000-0000-0000-0000-000000000001","cantidad":0}]'::jsonb);
select 'd9a|' || count(*) || '|' || min(stock_id::text) from public.menu_item_stock_vinculos where menu_item_id = 'a1000000-0000-0000-0000-000000000001';
\echo '   (b) un ítem que no existe, y una presentación de otro producto: error y queda lo de antes (2 errores)'
select public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000001', '[{"stock_id":"c1000000-0000-0000-0000-0000000000ff","cantidad":1}]'::jsonb);
select public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000001', '[{"variante_id":"b1000000-0000-0000-0000-000000000002","stock_id":"c1000000-0000-0000-0000-000000000001","cantidad":1}]'::jsonb);
select 'd9b|' || count(*) from public.menu_item_stock_vinculos where menu_item_id = 'a1000000-0000-0000-0000-000000000001';
\echo '   (c) la misma fila dos veces se suma; una por variante se guarda con su variante'
select 'd9c|' || public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000003',
  '[{"receta_id":"d1000000-0000-0000-0000-000000000003","cantidad":1},{"receta_id":"d1000000-0000-0000-0000-000000000003","cantidad":0.5},{"variante_id":"b1000000-0000-0000-0000-000000000002","stock_id":"c1000000-0000-0000-0000-000000000004","cantidad":1}]'::jsonb);
select 'd9c queda|' || string_agg(trim(trailing '.' from trim(trailing '0' from cantidad::text)) || coalesce(':x' || right(variante_id::text, 1), ''), ',' order by orden) from public.menu_item_stock_vinculos where menu_item_id = 'a1000000-0000-0000-0000-000000000003';
select public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000003', '[{"receta_id":"d1000000-0000-0000-0000-000000000003","cantidad":1}]'::jsonb);
\echo '   (d) vacío saca todos; (e) quien no edita Menú ni Recetas no puede (1 error) y no cambia nada'
select 'd9d|' || public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000004', '[]'::jsonb);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
select public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000001', '[{"stock_id":"c1000000-0000-0000-0000-000000000003","cantidad":1}]'::jsonb);
reset role;
select 'd9e|' || count(*) || '|' || min(stock_id::text) from public.menu_item_stock_vinculos where menu_item_id = 'a1000000-0000-0000-0000-000000000001';

\echo '== D10 ítem libre, producto sin vincular y combo sin vincular: el pedido se cierra y no descuenta'
set role authenticated;
select public.crear_pedido_con_items('takeaway', null, null, '[{"nombre":"Propina","precio_unitario":500,"cantidad":1},{"menu_item_id":"a1000000-0000-0000-0000-000000000004","nombre":"Riesling","precio_unitario":25000,"cantidad":2},{"menu_item_id":"a1000000-0000-0000-0000-000000000005","nombre":"Combinado 2 rolls","precio_unitario":16000,"cantidad":1}]'::jsonb) as p5 \gset
update public.pedidos set estado = 'entregado' where id = :'p5';
reset role;
select 'd10|' || (select estado || '|' || coalesce(stock_descontado, false) || '|' || coalesce(descuento_detalle::text, 'null') from public.pedidos where id = :'p5') || '|' || pg_temp.st('Vino Riesling x750');

\echo '== D11 si el descuento falla, el pedido se cierra igual y el error queda anotado'
create or replace function pg_temp.romper() returns trigger language plpgsql as $$ begin raise exception 'falla de prueba'; end $$;
create trigger trg_romper before insert on public.stock_movimientos for each row execute function pg_temp.romper();
set role authenticated;
select public.crear_pedido_con_items('takeaway', null, null, '[{"menu_item_id":"a1000000-0000-0000-0000-000000000001","nombre":"Coca Cola","precio_unitario":2000,"cantidad":1}]'::jsonb) as p6 \gset
update public.pedidos set estado = 'entregado' where id = :'p6';
reset role;
drop trigger trg_romper on public.stock_movimientos;
select 'd11|' || (select estado || '|' || coalesce(stock_descontado, false) || '|' || (descuento_detalle ->> 'error') from public.pedidos where id = :'p6') || '|' || pg_temp.st('Coca lata');

\echo '== D12 el control: qué se vendió y si descontó'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select public.stock_control_descuento(current_date - 1, current_date + 1) as c \gset
reset role;
select 'd12 pedidos|' || (:'c'::jsonb -> 'pedidos')::text;
select 'd12 renglones|' || (:'c'::jsonb -> 'renglones')::text;
select 'd12 ' || (p ->> 'nombre') || ' [' || (p ->> 'tipo') || ']|' || (p ->> 'unidades') || '|' || (p ->> 'estado') || '|'
       || coalesce((select string_agg(b ->> 'nombre', '+' order by b ->> 'nombre') from jsonb_array_elements(p -> 'baja') b), '-')
       || '|vínculos:' || coalesce((select string_agg((x ->> 'nombre') || ' x' || (x ->> 'cantidad')::numeric::float || case when (x ->> 'vacia')::boolean then ' (vacía)' else '' end, '+') from jsonb_array_elements(p -> 'vinculos') x), '-')
       || '|combo:' || coalesce((select string_agg((x ->> 'nombre') || ' x' || (x ->> 'porciones')::numeric::float, '+') from jsonb_array_elements(p -> 'combo') x), '-')
       || '|gemelos:' || coalesce((select string_agg((g ->> 'tipo') || ' v' || jsonb_array_length(g -> 'vinculos') || ' c' || jsonb_array_length(g -> 'combo'), '+') from jsonb_array_elements(p -> 'gemelos') g), '-')
  from jsonb_array_elements(:'c'::jsonb -> 'productos') p order by p ->> 'nombre', p ->> 'tipo';
select 'd12 días|' || (:'c'::jsonb -> 'dias')::text || '|' || ((:'c'::jsonb -> 'pedidos' ->> 'ultimo_descuento') is not null);
select 'd12 libres|' || (:'c'::jsonb -> 'libres')::text;
select 'd12 sueltos|' || (select string_agg((s ->> 'nombre') || case when jsonb_array_length(s -> 'en_recetas') > 0 then ' (en ' || (s -> 'en_recetas' ->> 0) || ')' else '' end, ', ' order by s ->> 'nombre') from jsonb_array_elements(:'c'::jsonb -> 'sueltos') s);
select 'd12 errores|' || jsonb_array_length(:'c'::jsonb -> 'errores') || '|' || (:'c'::jsonb -> 'errores' -> 0 ->> 'error');

\echo '== D13 el combo, una vez vinculado a sus recetas, descuenta (16 piezas de a 8 = 2 rolls)'
set role authenticated;
select 'd13 guardar|' || public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000005', '[{"receta_id":"d1000000-0000-0000-0000-000000000001","cantidad":2}]'::jsonb);
reset role;
select pg_temp.st('Salmón') as antes \gset
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
select public.reabrir_pedido(:'p5');
update public.pedidos set estado = 'entregado' where id = :'p5';
reset role;
select 'd13|' || (:'antes'::numeric - pg_temp.st('Salmón')::numeric)::text || '|' || (select stock_descontado from public.pedidos where id = :'p5');

\echo '== D13b el control ofrece copiar del mismo producto de la otra carta; «no lleva stock» saca de pendientes'
insert into public.menu_items (id, tipo, categoria, nombre, precio, precio_num) values
 ('a1000000-0000-0000-0000-000000000008','delivery','Combinados','  combinado 2  ROLLS','$17.000', 17000),
 ('a1000000-0000-0000-0000-000000000009','carta','Salon','Cubierto','$1.500', 1500);
set role authenticated;
select public.crear_pedido_con_items('delivery', null, null, '[{"menu_item_id":"a1000000-0000-0000-0000-000000000008","nombre":"Combinado 2 rolls","precio_unitario":17000,"cantidad":1},{"menu_item_id":"a1000000-0000-0000-0000-000000000009","nombre":"Cubierto","precio_unitario":1500,"cantidad":3}]'::jsonb) as p7 \gset
update public.pedidos set estado = 'entregado' where id = :'p7';
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select 'd13b gemelo|' || (p ->> 'estado') || '|' || (p -> 'gemelos' -> 0 ->> 'tipo') || '|' || (p -> 'gemelos' -> 0 -> 'vinculos' -> 0 ->> 'nombre') || ' x' || (p -> 'gemelos' -> 0 -> 'vinculos' -> 0 ->> 'cantidad')::numeric::float
       || '|combo del gemelo: ' || jsonb_array_length(p -> 'gemelos' -> 0 -> 'combo') || '|con variantes: ' || (p -> 'gemelos' -> 0 ->> 'con_variantes')
  from jsonb_array_elements(public.stock_control_descuento(current_date - 1, current_date + 1) -> 'productos') p where p ->> 'menu_item_id' = 'a1000000-0000-0000-0000-000000000008';
insert into public.menu_item_sin_stock (menu_item_id) values ('a1000000-0000-0000-0000-000000000009');
select 'd13b no aplica|' || (p ->> 'estado') || '|' || (c -> 'renglones' ->> 'unidades_no_aplica') || '|' || (c -> 'renglones' ->> 'unidades_que_no')
  from (select public.stock_control_descuento(current_date - 1, current_date + 1) as c) x, jsonb_array_elements(c -> 'productos') p where p ->> 'nombre' = 'Cubierto';
delete from public.menu_item_sin_stock where menu_item_id = 'a1000000-0000-0000-0000-000000000009';
select 'd13b vuelve|' || (p ->> 'estado') from jsonb_array_elements(public.stock_control_descuento(current_date - 1, current_date + 1) -> 'productos') p where p ->> 'nombre' = 'Cubierto';
reset role;
\echo '   el mozo no puede marcar «no lleva stock» (1 error) ni lo ve'
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
insert into public.menu_item_sin_stock (menu_item_id) values ('a1000000-0000-0000-0000-000000000009');
reset role;
select 'd13b mozo|' || count(*) from public.menu_item_sin_stock;

\echo '== D14 permisos: un empleado y anon no ven el control ni los usos (5 errores)'
select pg_temp.como('00000000-0000-0000-0000-0000000000e1','empleado');
set role authenticated;
select public.stock_control_descuento(current_date - 1, current_date);
select public.stock_usos('c1000000-0000-0000-0000-000000000001');
reset role;
set role anon;
select public.stock_control_descuento(current_date - 1, current_date);
select public.menu_item_guardar_vinculos('a1000000-0000-0000-0000-000000000001', '[]'::jsonb);
select count(*) from public.menu_item_sin_stock;
reset role;
\echo '== D15 período inválido (1 error)'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select public.stock_control_descuento(current_date - 200, current_date);
reset role;

\echo '== D16 el SQL se puede correr dos veces'
\i ../../supabase/migrations/20261127000000_stock_descuento_control.sql
