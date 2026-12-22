-- Datos para las pruebas de los pagos parciales y del menú «Cuentas a pagar»
-- (se carga sobre seed-ui.sql). Arma la consulta de administración del 21/12:
-- una factura de Pesce por $674.480,27, pendiente, a la que se le va pagando
-- de a partes. Y un rol «administracion» como el que pidieron: ve Pagos,
-- Proveedores, Cuentas corrientes y Finanzas, pero no la Caja.
insert into auth.users (id, email, raw_app_meta_data) values
 ('00000000-0000-0000-0000-0000000000d1','administracion@kiku.test','{"role":"administracion"}')
on conflict do nothing;
insert into public.roles (id, nombre, descripcion, sistema, orden) values
 ('administracion','Administración','Pagos, proveedores, cuentas corrientes y finanzas. No ve la Caja.', false, 60)
on conflict do nothing;
insert into public.rol_permisos (rol_id, recurso_id, ver, editar)
select 'administracion', r.id, true, r.id <> 'finanzas'
  from public.recursos r where r.id in ('pagos', 'proveedores', 'cuentas_corrientes', 'finanzas')
on conflict (rol_id, recurso_id) do update set ver = excluded.ver, editar = excluded.editar;

insert into public.proveedores (id, razon_social) values
 ('9e000000-0000-0000-0000-000000000001', 'Pesce'),
 ('9e000000-0000-0000-0000-000000000002', 'Verdulería Don Tito')
on conflict do nothing;
insert into public.cuentas_negocio (id, nombre, tipo, activa, orden) values
 ('cb000000-0000-0000-0000-000000000001', 'Banco Galicia', 'banco', true, 0)
on conflict do nothing;
insert into public.caja_fuerte_movimientos (tipo, monto, descripcion) values ('deposito', 1000000, 'Saldo de prueba');
-- La factura de la captura: cargada hace 8 días, vence hoy, sin N° de comprobante.
insert into public.egresos (id, fecha, categoria, descripcion, monto, medio_pago, estado, vencimiento, proveedor_id, notas) values
 ('fe000000-0000-0000-0000-000000000001', (now() at time zone 'America/Argentina/Buenos_Aires')::date - 8, 'proveedores', 'FC783636',
  674480.27, 'transferencia', 'pendiente', (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  '9e000000-0000-0000-0000-000000000001', 'Gastos 24860.70$ + impuestos $130544.57'),
 ('fe000000-0000-0000-0000-000000000002', (now() at time zone 'America/Argentina/Buenos_Aires')::date - 2, 'servicios', 'Luz diciembre',
  80000, 'transferencia', 'pendiente', (now() at time zone 'America/Argentina/Buenos_Aires')::date + 10, null, null);
