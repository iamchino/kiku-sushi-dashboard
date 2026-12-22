# Pruebas de punta a punta (para el sandbox de Claude)

Sirven para probar el dashboard **de verdad** sin tocar producción: un Postgres
local con el esquema de Kiku, un mini PostgREST que habla con ese Postgres y un
navegador (Playwright) usando el dashboard compilado. El RLS, los triggers y los
checks que se ejercitan son los reales; lo único de juguete es ARCA (autoriza
todo) y la impresora (`window.print` anulado).

No corren en la máquina de Manu ni en Vercel: dependen de Postgres 16, `psql` y
Playwright, que están en el sandbox.

## Correr todo

```bash
scripts/e2e/correr-cuentas-corrientes.sh   # cobro con cuenta corriente, caja, arqueo (SQL 54)
scripts/e2e/correr-cashflow.sh             # Finanzas → Cash flow (SQL 55)
scripts/e2e/correr-stock-compras.sh        # boleta con productos, quién movió el stock, faltantes (SQL 56)
scripts/e2e/correr-iva.sh                  # IVA de las ventas en Caja, Excel y Finanzas (SQL 57)
scripts/e2e/correr-administracion.sh       # "no se factura", comprobante en Pagos, facturas por proveedor, cierre de caja (SQL 58)
scripts/e2e/correr-finanzas.sh             # pagar con canje, "Disponible hoy" con el saldo de los bancos, margen sin IVA (SQL 59)
scripts/e2e/correr-gastos-fijos.sh         # gastos fijos: se cargan una vez y el pendiente de cada mes se crea solo (SQL 60)
scripts/e2e/correr-tarjeta.sh              # gastos con tarjeta de crédito: aparte en Proyección y "Pagar el resumen" (sin SQL)
scripts/e2e/correr-iva-compras.sh          # IVA de las compras (crédito fiscal): Registrar pago, Finanzas y Excel (SQL 61)
scripts/e2e/correr-fichaje.sh              # fichar sin el QR, con la ubicación (SQL 62)
scripts/e2e/correr-legajo.sh               # ficha del empleado: nacimiento, domicilio y carnet de manipulación con aviso (SQL 63)
scripts/e2e/correr-descuento-stock.sh      # descuento de stock con las ventas, control en Inventario y guardas (SQL 64)
scripts/e2e/correr-kiku-libre.sh           # Kiku Libre y Omakase: días, turnos y horario de la web desde Configuración → Reservas (SQL 65 y 66)
scripts/e2e/correr-asignar-pagos.sh        # Caja: «Asignar al turno» para quien edita la Caja sin ser admin (SQL 67)
scripts/e2e/correr-pagos-parciales.sh      # Pagos parciales de una factura (SQL 68) y el área «Cuentas a pagar» del menú (SQL 69)
```

Cada una arma la base plantilla si no existe, compila el dashboard apuntando al
backend local, corre la batería de SQL y las de navegador, y deja capturas en
`scripts/e2e/shots/`. Terminan con `✓ batería … OK` o listan lo que falló.

## Piezas

| Archivo | Qué hace |
| --- | --- |
| `crear-base.sh` | Levanta Postgres (`/var/tmp/pgtest`, puerto 5499, usuario `nobody`) y arma la base plantilla `kk`: `stubs-supabase.sql` + `provision/esquema_base.sql` + migraciones posteriores al dump + `SQL-CIERRES/24` (`registrar_movimiento_stock`, que está en producción pero no en el dump). `--forzar` la rearma. |
| `prep-db.sh <db> <si\|no\|lista> [sin-datos]` | Clona `kk`, siembra la matriz de permisos, aplica las migraciones opcionales (`si` = todas, `no` = ninguna, o palabras del nombre separadas por coma: `cuentas_corrientes,cashflow_mensual`) y carga `seed-ui.sql`. Una migración nueva que tenga prueba "sin el SQL" se suma a `OPCIONALES` acá y a la lista de salteadas de `crear-base.sh`. |
| `minirest.mjs <puerto> <db>` | Mini PostgREST + GoTrue + ARCA de juguete. Cada request corre como `authenticated` con los claims del JWT que manda el navegador (sin token, como `anon`: sirve para probar la web pública). Soporta `eq/neq/gte/lte/in/is`, `order`, `limit`, `offset` (el `.range()` de supabase-js), insert/update/delete con `returning`, `upsert()` (sobre `on_conflict` o la clave primaria), arreglos de JSON hacia columnas de tipo arreglo, RPC y los embebidos que usa el front (`pedidos` → items, comprobantes, pagos; `stock` → movimientos, respetando las columnas pedidas; `recetas`, `menu_items` y `combos` → sus ingredientes y componentes). Con `MAX_ROWS=1000` adelante corta cada consulta en 1000 filas, como la API real. Lo que no entiende lo loguea. |
| `lib.mjs` | `abrir(rol)` abre el navegador ya logueado como `admin`, `finanzas`, `mozo` o `administracion` (rol de solo lectura de Finanzas); `sql()` consulta la base; `check()` anota cada chequeo. |
| `cc-sql.sql` | Batería de SQL de cuentas corrientes: RLS por rol, trigger de saldo, re-cobro, cambio de medio, cuenta inactiva, vista del arqueo, grants de anon. |
| `cc-t*.mjs` | Flujos en el navegador (sección, cobrar mesa, cerrar pedido, pago dividido, Caja, Excel, arqueo, cierre de turno, permisos, celular, base sin el SQL 54, tarjeta / sin pago). |
| `st-sql.sql`, `st-t*.mjs` | Stock + compras: boleta con productos (alta, corrección, anulación, todo o nada con la caja), precio de costo, habituales por proveedor, quién hizo cada movimiento, reporte de faltantes y su Excel, permisos y base sin el SQL 56. `seed-stock.sql` carga proveedores y productos; `st-capturas.mjs` saca las capturas para mostrar. |
| `iva-sql.sql`, `iva-t*.mjs` | IVA de las ventas: resumen por fecha de emisión, notas de crédito, comprobantes sin desglose, permisos; Caja (Totales y cada orden), Excel (hoja "IVA ventas" completa aunque pase las 1000 filas), Finanzas como rol finanzas, celular y base sin el SQL 57. `seed-iva.sql` carga los casos de hoy y un día con 1200 facturas (recibe la fecha con `-v hoy=…`). |
| `sf-sql.sql`, `adm-t*.mjs` | Pedidos de administración: marca "no se factura" (SQL, Caja, celular, base sin el SQL 58), N° de comprobante y buscador en Pagos, "Facturas y pagos" del proveedor, aviso al cerrar con medios sin cargar, freno al guardar en la caja fuerte y el recorrido completo para corregir un cierre viejo (reabrir → editar el movimiento → volver a cerrar → corrección de la caja fuerte). `seed-adm.sql` recibe la fecha con `-v hoy=…`. |
| `fz-sql.sql`, `fz-t*.mjs` | Consultas de administración del 17/11: pagar con canje (queda pagado, sin caja ni cuenta, fuera de "Salió", del cash flow y de los totales del Excel; base sin el SQL 59), "Disponible hoy" (caja, caja fuerte y el saldo de cada cuenta cargado a mano, con historial, aviso de saldo viejo, solo lectura y celular), margen de recetas, bebidas y combos contra el precio sin IVA, y la boleta con productos (el precio va sin IVA; reconoce cuando la diferencia es el 21 %). `seed-finanzas.sql` recibe la fecha con `-v hoy=…` y deja recetas con márgenes conocidos. |
| `tc-t1-tarjeta.mjs` | Tarjeta de crédito: los pendientes con "Tarjeta crédito" van aparte en Proyección (no como deuda vencida; un gasto fijo con tarjeta también), total aparte, "Pagar el resumen" (tildar, comparar con el total del resumen, fecha no futura, motivo en el historial), "Salió" los cuenta el día del pago, aviso en Registrar pago, solo lectura y celular. Usa `seed-finanzas.sql`. |
| `gf-sql.sql`, `gf-t*.mjs` | Gastos fijos: vencimiento de cada mes (31 → último día), un pendiente por mes aunque se llame mil veces, catch-up de meses (tope 12), un pendiente borrado no vuelve, "Se repite todos los meses" desde un pago, el monto que se actualiza con lo último pagado (no un mes viejo, no el canje), pausa/reanudación, permisos y llamada sin usuario (pg_cron). En el navegador: el F931 de la captura, alta/pausa/corrección/borrado, generación al abrir Pagos, fecha de pago = hoy al marcar pagado, rol de solo lectura, celular y base sin el SQL 60. `gf-t3-cashflow.mjs`: el Cash flow suma los gastos fijos de los meses que vienen (sin contar dos veces el del mes, respetando el primer mes y los pausados), fila "Gastos fijos de los meses que vienen" y detalle de la celda. Usa `seed-finanzas.sql`. |
| `st-t5-excel.mjs` | Excel de Inventario: baja lo que está en pantalla (Materia prima → Bebidas, con el buscador, Servicio), nombre del archivo, encabezado con valor del stock, columnas, «Contado» vacío y fórmulas de Diferencia y total, formato de pesos, filtro en los títulos. |
| `le-sql.sql`, `le-t*.mjs` | Ficha del empleado (SQL 63): columnas y reglas, el empleado ve solo la suya y no la cambia, anon nada. En el navegador: campos nuevos, fecha futura rechazada, edad, estado del carnet en el formulario, recuadro y etiquetas en Empleados (vencido primero; ni bajas ni vigentes), «Cargar la fecha nueva», aviso arriba de Personal y en Inicio (admin con Personal), mozo sin aviso, base sin el SQL 63. Usa `seed-finanzas.sql`. |
| `ds-sql.sql`, `ds-t*.mjs` | Descuento de stock con las ventas (SQL 64): cada camino de venta (mesa, delivery con presentación, web), reabrir y cancelar, corregir los renglones de un pedido entregado, borrar un producto o una presentación sin devolver lo vendido, ítem de Inventario en uso que no se borra, guardar «Stock que descuenta» todo o nada, error anotado, el control (`stock_control_descuento`), combo, gemelo carta/delivery, «no lleva stock» y permisos. En el navegador: Inventario → «Descuento» (resumen, sugerencias por nombre, combo y gemelo, elegir a mano, inventario sin conectar y una venta que después baja el stock), las guardas de Inventario, Menú (lectura fallida o lenta), Recetas y Caja, roles (mozo solo ve, cocina conecta) y base sin el SQL 64. `seed-descuento.sql` arma en chico lo que mostró el diagnóstico del local (se carga sobre `seed-ui.sql`); el `64a` se corre también, y se comprueba que no modifica nada. |
| `pp-sql.sql`, `pp-t*.mjs`, `mn-t*.mjs` | Pagos parciales (SQL 68): un parcial baja lo que resta de la factura y sale de la caja que corresponde; corregirlo o anularlo la ajusta; el último pago la deja pagada; no se pasa del resto, no lleva IVA, no se muda de factura, la factura con parciales no se borra; el IVA y la boleta con productos miran el total. En el navegador: la factura de la consulta del 21/12 pagada en tres partes (transferencia, efectivo, último pago), Proyección, ficha del proveedor, celular, y la base sin el SQL 68. Menú «Cuentas a pagar» (SQL 69): el área nueva, `/pagos` con pantalla propia, Caja sin la pestaña Pagos, un rol con Pagos y sin Caja, y la base sin el SQL 69. Siembra: `seed-parciales.sql`. Para sumar el SQL 69 a una base: `prep-db.sh <db> "si,menu_cuentas_a_pagar"` (es "a pedido": con `si` solo no se aplica, para que las otras baterías sigan entrando a Pagos por Caja) |
| `ap-sql.sql`, `ap-t*.mjs` | Asignar pagos al turno (SQL 67): quién puede (admin, «Caja → editar», Finanzas; no quien solo mira la Caja, ni un empleado, ni anon), qué pagos (los que no tienen turno; el admin cualquiera) y a qué turno (abierto o reabierto, con auditoría). En el navegador: la encargada asigna uno y todos y el arqueo los cuenta; base sin el SQL 67 (avisa qué falta). `seed-asignar.sql` arma los cobros sin turno y los dos roles. |
| `kl-sql.sql`, `kl-t*.mjs` | Horario del Kiku Libre (SQL 65): reservas hechas como la web (anónimas) el próximo miércoles, martes, viernes…: los días salen de `reservas_config.libre_dias`, el turno tiene que ser de noche y, si se eligieron, uno de esos; turnos elegidos que ya no existen; un día sin franja Noche; carta, omakase y lo cargado desde el dashboard sin cambios; al menos un día; permisos (la web lee y no escribe). En el navegador: el recuadro «Kiku Libre» de Configuración → Reservas (días, «En todos» / «Solo en estos», texto, vista previa, avisos, validaciones, sacar un turno de noche), lo guardado contra lo que después acepta la base, y base sin el SQL 65. **Omakase (SQL 66)**: los casos `o…` de `kl-sql.sql` (días de `omakase_dias`, turnos, que no se cruce con el Kiku Libre, el cupo de la barra sin cambios), `kl-t3-omakase` (el recuadro «Omakase»: arranca viernes y sábado sin renglón de horario, se guarda junto con el del Kiku Libre y cada uno valida lo suyo), `kl-t4-pre66` (base con el 65 y sin el 66) y, en el runner, que el SQL 66 sin el 65 avise y no cambie nada. `seed-kiku-libre.sql` carga el calendario del local. La web se prueba aparte (vitest en su repo y, a mano, compilada contra esta misma base: ver CONTEXTO, «Cómo verificar»). |
| `fq-sql.sql`, `fq-t*.mjs` | Fichar sin QR (SQL 62): sin token ficha con el punto con geocerca más cercano (dentro del radio, origen `sin_qr`), lejos o sin ubicación no, 60 s, tipo confirmado, corregir una salida sin QR, con QR igual que antes, sin geocerca no hay botón, usuario sin empleado, anon. En el navegador (celular, con `ctx.setGeolocation`): botón, confirmación con aviso, rechazo a 2 km y reintento, QR igual, etiqueta «sin QR» en Fichajes (Turnos y Marcas sueltas), texto de QR del local, sin geocerca y base sin el SQL 62. Usa `seed-finanzas.sql` (el usuario finanzas es empleado). |
| `ic-sql.sql`, `ic-t*.mjs` | IVA de las compras (SQL 61): IVA ≤ monto (también al corregir el monto), alícuotas, fecha de la factura (cuenta en ese mes), sueldos sin IVA, sacar el IVA, historial, permisos y anular. En el navegador: la factura de $16.644,03 con IVA 21 %, 10,5 % pendiente, "Varias", corregir monto e IVA juntos para abajo y para arriba, sacar el IVA, recuadro de Finanzas con el saldo estimado, hoja "IVA compras" del Excel, solo lectura y base sin el SQL 61. Usa `seed-finanzas.sql`. |
| `cf-sql.sql`, `cf-t*.mjs` | Cash flow: agregado por mes y zona horaria, RLS, edición de estimados, saldo, Excel, rol de solo lectura, base sin el SQL 55. `seed-cashflow.sql` carga tres meses de cobros y pagos de ejemplo (más de 1000 cobros por mes) y `cf-capturas.mjs` saca las capturas para mostrar. |

## Para probar otra cosa

1. `scripts/e2e/prep-db.sh mibase si` y `node scripts/e2e/minirest.mjs 54321 mibase &`.
2. Compilar con `VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x`
   (y `VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1` si hay que facturar)
   a `scripts/e2e/dist`, y servirlo: `node scripts/e2e/serve.mjs scripts/e2e/dist 4180 &`.
3. Escribir el test copiando uno de los `cc-t*.mjs`.

Trampas: nunca encadenar `pkill` en un comando del sandbox (mata la shell): usar
`stop-rest.sh` / `stop-serve.sh`. La clave de sesión en localStorage es
`sb-127-auth-token` (sale del host `127.0.0.1`). El tema se fuerza con
`kiku-dashboard-theme`. El contenido scrollea adentro de `<main>`, así que
`fullPage` no alcanza: para capturar una pantalla larga, agrandar el viewport.
