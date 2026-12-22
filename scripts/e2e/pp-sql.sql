-- Batería SQL de los pagos parciales (SQL 68). Correr sobre una base de
-- prep-db.sh … si sin-datos. Todo es relativo al día de hoy.
\set ON_ERROR_STOP 0
\pset format unaligned
\pset tuples_only on
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000a1','admin@t','{"role":"admin"}'),
 ('00000000-0000-0000-0000-0000000000b1','mozo@t','{"role":"mozo"}')
on conflict do nothing;
create or replace function pg_temp.como(p_id text, p_rol text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claims', json_build_object('sub',p_id,'role','authenticated','app_metadata',json_build_object('role',p_rol))::text, false);
end $$;
-- Una factura: "estado|resta|pagado en partes|pagos parciales vivos".
create or replace function pg_temp.fac(p_id uuid) returns text language sql as $$
  select e.estado || '|' || e.monto || '|' || e.pagado_parcial || '|' || (select count(*) from public.egresos h where h.pago_parcial_de = e.id)
    from public.egresos e where e.id = p_id
$$;
select (now() at time zone 'America/Argentina/Buenos_Aires')::date as hoy \gset
insert into public.proveedores (id, razon_social) values ('9e000000-0000-0000-0000-000000000001', 'Pesce');
insert into public.cuentas_negocio (id, nombre, tipo, activa, orden) values ('cb000000-0000-0000-0000-000000000001', 'Banco Galicia', 'banco', true, 0);
insert into public.caja_turnos (id, estado, apertura_monto, business_date, apertura_at)
 values ('2b000000-0000-0000-0000-000000000001', 'abierto', 500000, :'hoy', now() - interval '2 hours');
insert into public.caja_fuerte_movimientos (tipo, monto, descripcion) values ('deposito', 1000000, 'Saldo de prueba');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');

\echo '== P1 la factura de la consulta: $674.480,27 pendiente; hoy le transfiere $150.000'
set role authenticated;
select (public.registrar_pago(p_categoria => 'proveedores', p_descripcion => 'FC783636', p_monto => 674480.27,
  p_medio_pago => 'transferencia', p_estado => 'pendiente', p_fecha => (:'hoy'::date - 8), p_vencimiento => :'hoy',
  p_proveedor_id => '9e000000-0000-0000-0000-000000000001', p_comprobante => '0003-00783636',
  p_notas => 'Gastos 24860.70$ + impuestos $130544.57')) ->> 'egreso_id' as f1 \gset
select public.pagar_parcial(:'f1', 150000, 'transferencia', :'hoy', 'banco', 'cb000000-0000-0000-0000-000000000001', 'Primera parte') as r1 \gset
reset role;
select 'p1 respuesta|' || (:'r1'::jsonb ->> 'saldada') || '|' || (:'r1'::jsonb ->> 'resta') || '|' || (:'r1'::jsonb ->> 'pagado') || '|' || (:'r1'::jsonb ->> 'total') || '|' || (:'r1'::jsonb ->> 'origen');
select (:'r1'::jsonb ->> 'pago_id') as h1 \gset
select 'p1 factura|' || pg_temp.fac(:'f1') || '|vence:' || (vencimiento = :'hoy'::date) from public.egresos where id = :'f1';
select 'p1 pago|' || estado || '|' || monto || '|' || medio_pago || '|' || pagado_desde || '|' || (cuenta_id is not null) || '|' || descripcion || '|' || comprobante_nro || '|' || notas
       || '|' || (proveedor_id = '9e000000-0000-0000-0000-000000000001') || '|' || (fecha = :'hoy'::date) || '|' || (pago_parcial_de = :'f1') || '|venc:' || coalesce(vencimiento::text, '-')
  from public.egresos where id = :'h1';
select 'p1 turno|' || count(*) || '|' || coalesce(max(medio_pago), '-') || '|' || coalesce(sum(monto), 0) from public.caja_movimientos where egreso_id = :'h1';
select 'p1 historial|' || evento || '|' || motivo || '|' || (detalle -> 'cambios' -> 'monto' ->> 'antes') || '>' || (detalle -> 'cambios' -> 'monto' ->> 'despues')
       || '|' || (detalle -> 'cambios' -> 'pagado_parcial' ->> 'despues')
  from public.egresos_auditoria where egreso_id = :'f1' order by created_at desc limit 1;

select 'p1 historial del pago|' || evento || '|' || motivo from public.egresos_auditoria where egreso_id = :'h1' and evento = 'editado' order by created_at desc limit 1;

\echo '== P2 la semana que viene, efectivo de la caja del dia; y otro de la caja fuerte'
set role authenticated;
select (public.pagar_parcial(:'f1', 200000, 'efectivo', :'hoy', 'caja') ->> 'pago_id') as h2 \gset
select (public.pagar_parcial(:'f1', 24480.27, 'efectivo', :'hoy', 'caja_fuerte') ->> 'pago_id') as h3 \gset
reset role;
select 'p2 factura|' || pg_temp.fac(:'f1');
select 'p2 caja|' || (select tipo || '|' || medio_pago || '|' || monto from public.caja_movimientos where egreso_id = :'h2')
       || '|fuerte:' || (select tipo || '|' || monto from public.caja_fuerte_movimientos where egreso_id = :'h3');
select 'p2 origenes|' || string_agg(coalesce(pagado_desde, '-'), ',' order by created_at) from public.egresos where pago_parcial_de = :'f1';

\echo '== P3 lo que no se puede (8 errores): mas de lo que resta, cero, negativo, fecha futura, sobre un pago parcial, sin permiso, anon, factura que no existe'
set role authenticated;
select public.pagar_parcial(:'f1', 300000.01, 'efectivo', :'hoy', 'ninguno');
select public.pagar_parcial(:'f1', 0, 'efectivo', :'hoy', 'ninguno');
select public.pagar_parcial(:'f1', -5, 'efectivo', :'hoy', 'ninguno');
select public.pagar_parcial(:'f1', 1000, 'efectivo', (:'hoy'::date + 1), 'ninguno');
select public.pagar_parcial(:'h1', 1000, 'efectivo', :'hoy', 'ninguno');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1','mozo');
set role authenticated;
select public.pagar_parcial(:'f1', 1000, 'efectivo', :'hoy', 'ninguno');
reset role;
set role anon;
select public.pagar_parcial(:'f1', 1000, 'efectivo', :'hoy', 'ninguno');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select public.pagar_parcial('f0000000-0000-0000-0000-00000000dead', 1000, 'efectivo', :'hoy', 'ninguno');
reset role;
select 'p3 factura|' || pg_temp.fac(:'f1');

\echo '== P4 corregir el monto de un pago parcial ajusta lo que resta (y su movimiento de caja)'
set role authenticated;
select public.editar_pago(:'h2', 'proveedores', 'FC783636 · pago parcial', 250000, 'efectivo', 'pagado', :'hoy',
  '9e000000-0000-0000-0000-000000000001', null, null, null, null, '0003-00783636', null, 'auto', 'Eran 250 mil') ->> 'origen';
reset role;
select 'p4 factura|' || pg_temp.fac(:'f1') || '|caja:' || (select monto from public.caja_movimientos where egreso_id = :'h2');
select 'p4 historial|' || motivo from public.egresos_auditoria where egreso_id = :'f1' order by created_at desc limit 1;
select 'p4 historial del pago|' || motivo from public.egresos_auditoria where egreso_id = :'h2' and evento = 'editado' order by created_at desc limit 1;

\echo '== P5 lo que un pago parcial no puede (6 errores): cubrir todo lo que resta, quedar pendiente, llevar IVA, cambiar de factura, soltarse; y la factura no se anula con pagos adentro'
set role authenticated;
select public.editar_pago(:'h2', 'proveedores', 'FC783636 · pago parcial', 500000, 'efectivo', 'pagado', :'hoy',
  '9e000000-0000-0000-0000-000000000001', null, null, null, null, '0003-00783636', null, 'auto', null);
select public.editar_pago(:'h2', 'proveedores', 'FC783636 · pago parcial', 250000, 'efectivo', 'pendiente', :'hoy',
  '9e000000-0000-0000-0000-000000000001', null, null, null, :'hoy', '0003-00783636', null, 'auto', null);
select public.egreso_guardar_iva(:'h2', 1000, '21');
update public.egresos set pago_parcial_de = :'h1' where id = :'h2';
update public.egresos set pago_parcial_de = null where id = :'h2';
select public.anular_pago(:'f1', 'no va');
-- Escribir a mano lo pagado en partes no hace nada (lo lleva la base).
update public.egresos set pagado_parcial = 1 where id = :'f1';
reset role;
select 'p5 factura|' || pg_temp.fac(:'f1') || '|caja:' || (select monto from public.caja_movimientos where egreso_id = :'h2');

\echo '== P6 anular un pago parcial: la plata vuelve a su caja y el importe, a la factura'
set role authenticated;
select public.anular_pago(:'h3', 'Lo cargué dos veces') ->> 'movimientos_revertidos';
reset role;
select 'p6 factura|' || pg_temp.fac(:'f1') || '|fuerte:' || (select count(*) from public.caja_fuerte_movimientos where egreso_id = :'h3');
select 'p6 historial|' || motivo from public.egresos_auditoria where egreso_id = :'f1' order by created_at desc limit 1;

\echo '== P7 el IVA es de la factura entera: entra aunque sea mas que lo que resta (1 error: mas que el total)'
set role authenticated;
select public.egreso_guardar_iva(:'f1', 300000, 'mixto', :'hoy') ->> 'iva_credito';
select public.egreso_guardar_iva(:'f1', 674480.28, 'mixto', :'hoy');
select 'p7 resumen|' || (r ->> 'facturas') || '|' || (r ->> 'total') || '|' || (r ->> 'iva') || '|' || (r ->> 'sin_iva') || '|' || (r -> 'por_alicuota' -> 'mixto' ->> 'total')
  from (select public.iva_compras_resumen(:'hoy', :'hoy') as r) x;
select (public.pagar_parcial(:'f1', 100000, 'transferencia', :'hoy', 'ninguno') ->> 'resta');
reset role;
select 'p7 factura|' || pg_temp.fac(:'f1') || '|iva:' || iva_credito from public.egresos where id = :'f1';

\echo '== P8 el ultimo pago: la factura queda pagada (1 error: ya no admite mas)'
set role authenticated;
select public.pagar_parcial(:'f1', 174480.27, 'efectivo', :'hoy', 'caja', null, 'Saldo') as r8 \gset
select public.pagar_parcial(:'f1', 10, 'efectivo', :'hoy', 'ninguno');
reset role;
select 'p8 respuesta|' || (:'r8'::jsonb ->> 'saldada') || '|' || (:'r8'::jsonb ->> 'resta') || '|' || (:'r8'::jsonb ->> 'pagado') || '|' || (:'r8'::jsonb ->> 'total') || '|' || ((:'r8'::jsonb ->> 'pago_id') = :'f1');
select 'p8 factura|' || pg_temp.fac(:'f1') || '|' || medio_pago || '|' || pagado_desde || '|venc:' || coalesce(vencimiento::text, '-') || '|' || (fecha = :'hoy'::date) || '|' || notas
  from public.egresos where id = :'f1';
select 'p8 caja|' || monto from public.caja_movimientos where egreso_id = :'f1';
select 'p8 todo lo pagado|' || sum(monto) from public.egresos where estado = 'pagado' and (id = :'f1' or pago_parcial_de = :'f1');
select 'p8 historial|' || motivo from public.egresos_auditoria where egreso_id = :'f1' and evento = 'editado' and detalle -> 'cambios' ? 'estado' order by created_at desc limit 1;
select 'p8 iva|' || (public.iva_compras_resumen(:'hoy', :'hoy') ->> 'total');

\echo '== P9 con la factura ya saldada, corregir o anular un pago parcial solo cambia la cuenta de lo pagado'
select pg_temp.como('00000000-0000-0000-0000-0000000000a1','admin');
set role authenticated;
select public.editar_pago(:'h1', 'proveedores', 'FC783636 · pago parcial', 140000, 'transferencia', 'pagado', :'hoy',
  '9e000000-0000-0000-0000-000000000001', null, null, null, null, '0003-00783636', 'Primera parte', 'auto', null) ->> 'origen';
reset role;
select 'p9 factura|' || pg_temp.fac(:'f1');

\echo '== P10 un gasto fijo pagado en partes: los meses que vienen toman el total, no el ultimo pago'
set role authenticated;
select (public.gasto_fijo_guardar(null, 'Alquiler', 'alquiler', 500000, 28, 'transferencia')).id as alq \gset
select public.generar_gastos_fijos() ->> 'creados';
reset role;
select egreso_id as f2 from public.gastos_fijos_meses where gasto_fijo_id = :'alq' order by periodo desc limit 1 \gset
set role authenticated;
select public.pagar_parcial(:'f2', 300000, 'transferencia', :'hoy', 'ninguno') ->> 'resta';
select public.pagar_parcial(:'f2', 200000, 'transferencia', :'hoy', 'ninguno') ->> 'saldada';
reset role;
select 'p10|' || pg_temp.fac(:'f2') || '|gasto fijo:' || (select monto from public.gastos_fijos where id = :'alq');

\echo '== P11 una parte con canje, un sueldo en dos partes, y pagar todo de una'
insert into public.empleados (id, nombre) values ('c9000000-0000-0000-0000-000000000001', 'Juan') on conflict do nothing;
set role authenticated;
select (public.registrar_pago(p_categoria => 'mercaderia', p_descripcion => 'Vinos', p_monto => 100000, p_medio_pago => 'transferencia',
  p_estado => 'pendiente', p_fecha => :'hoy')) ->> 'egreso_id' as f3 \gset
select (public.pagar_parcial(:'f3', 40000, 'canje', :'hoy') ->> 'pago_id') as h4 \gset
select (public.registrar_pago(p_categoria => 'sueldos', p_descripcion => 'Sueldo Juan', p_monto => 90000, p_medio_pago => 'efectivo',
  p_estado => 'pendiente', p_fecha => :'hoy', p_empleado_id => 'c9000000-0000-0000-0000-000000000001')) ->> 'egreso_id' as f4 \gset
select (public.pagar_parcial(:'f4', 30000, 'efectivo', :'hoy', 'ninguno') ->> 'pago_id') as h5 \gset
select (public.registrar_pago(p_categoria => 'servicios', p_descripcion => 'Luz', p_monto => 50000, p_medio_pago => 'transferencia',
  p_estado => 'pendiente', p_fecha => :'hoy')) ->> 'egreso_id' as f5 \gset
select public.pagar_parcial(:'f5', 50000, 'transferencia', :'hoy', 'ninguno') ->> 'saldada';
reset role;
select 'p11 canje|' || pg_temp.fac(:'f3') || '|' || (select medio_pago || '|' || coalesce(pagado_desde, '-') from public.egresos where id = :'h4');
select 'p11 sueldo|' || pg_temp.fac(:'f4') || '|' || (select (empleado_id = 'c9000000-0000-0000-0000-000000000001') || '|' || descripcion from public.egresos where id = :'h5');
select 'p11 de una|' || pg_temp.fac(:'f5') || '|' || (select motivo from public.egresos_auditoria where egreso_id = :'f5' and evento = 'editado' order by created_at desc limit 1);

\echo '== P12 lo que suma plata no cambia de forma: pagado y pendiente siguen siendo renglones comunes'
select 'p12|pagado:' || (select sum(monto) from public.egresos where estado = 'pagado' and medio_pago <> 'canje')
       || '|pendiente:' || (select sum(monto) from public.egresos where estado = 'pendiente');

\echo '== P12b una boleta con productos pagada en partes: el stock entra una vez, con la boleta; corregirla despues no lo toca'
insert into public.stock (id, nombre, unidad, stock_actual, stock_minimo, precio_unitario, tipo_stock, categoria) values
 ('c7000000-0000-0000-0000-000000000001', 'Salmón', 'kg', 0, 0, 9000, 'materia_prima', 'Pescaderia');
set role authenticated;
-- Productos por $100.000 y factura de $121.000: la diferencia es el IVA.
select (public.registrar_compra(
  jsonb_build_object('categoria','mercaderia','descripcion','Boleta salmón','monto',121000,'medio_pago','transferencia',
    'estado','pendiente','fecha', :'hoy','vencimiento', :'hoy','proveedor_id','9e000000-0000-0000-0000-000000000001','origen','ninguno'),
  jsonb_build_array(jsonb_build_object('stock_id','c7000000-0000-0000-0000-000000000001','cantidad',10,'precio_unitario',10000)),
  true) ->> 'egreso_id') as f6 \gset
select (public.pagar_parcial(:'f6', 50000, 'transferencia', :'hoy', 'ninguno') ->> 'pago_id') as h6 \gset
reset role;
select 'p12b|' || pg_temp.fac(:'f6') || '|stock:' || (select stock_actual from public.stock where id = 'c7000000-0000-0000-0000-000000000001')
       || '|productos en la factura:' || (select count(*) from public.compra_items where egreso_id = :'f6')
       || '|en el pago parcial:' || (select count(*) from public.compra_items where egreso_id = :'h6');
set role authenticated;
-- El lápiz de la factura: mismos productos, otra nota. El dashboard compara los
-- productos con el total y manda la diferencia como aceptada.
select public.editar_compra(:'f6',
  jsonb_build_object('categoria','mercaderia','descripcion','Boleta salmón','monto',71000,'medio_pago','transferencia',
    'estado','pendiente','fecha', :'hoy','vencimiento', :'hoy','proveedor_id','9e000000-0000-0000-0000-000000000001','notas','Entregó Juan','origen','auto'),
  jsonb_build_array(jsonb_build_object('stock_id','c7000000-0000-0000-0000-000000000001','cantidad',10,'precio_unitario',10000)),
  'Faltaba la nota', true) ->> 'egreso_id' is not null;
reset role;
select 'p12b corregida|' || pg_temp.fac(:'f6') || '|stock:' || (select stock_actual from public.stock where id = 'c7000000-0000-0000-0000-000000000001')
       || '|' || (select notas from public.egresos where id = :'f6');

\echo '== P13 el SQL 68 se puede correr dos veces'
\i ../../SQL-CIERRES/68-pagos-parciales.sql
