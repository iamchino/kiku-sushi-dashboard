# CONTEXTO DEL PROYECTO — leer esto al arrancar cada chat

> **Para Manu:** arrancá cada chat nuevo con "Leé el CONTEXTO.md del repo kiku-sushi-dashboard y hacé X".
> **Para Claude:** leé todo este archivo antes de tocar nada. Al cerrar un bloque de trabajo, actualizá "Pendientes" y "Últimos cambios" **y mandá ese cambio dentro del parche del dashboard** (este archivo vive en el repo desde el 21/10/2026).

> **Dos máquinas (PC Windows + Mac) desde el 21/10/2026.** GitHub es la única fuente de verdad: este archivo, `SQL-CIERRES/` y los scripts de sync están en el repo `kiku-sushi-dashboard`. Rutina: `scripts/kiku-sync.sh pull` (Mac) / `scripts\kiku-sync.ps1 pull` (Windows) al empezar, `… push "mensaje"` al terminar, `… am archivo.patch` para aplicar un parche (hace pull + git am + push + borra el .patch). Guía completa: `docs/DOS-MAQUINAS.md`. Carpetas: `C:\Users\Juan Manuel\Desktop\kiku\` en la PC, `~/kiku/` en la Mac, con los dos repos adentro.

## Qué es esto

Sistema de gestión gastronómica de Kiku Sushi (Rosario, Argentina). Dos partes:

- **kiku-sushi-dashboard**: panel interno (React + Vite + Supabase). Roles: admin, finanzas, cocina, mozo, empleado.
- **kiku-sushi-web**: web pública (React + Vite + TS): pedidos delivery/takeaway y reservas.

Se está preparando para venderse white-label a otros locales como **Comandera**. Kiku es el cliente 0.

Manu no programa: Claude hace los cambios y los verifica. Hablar en español argentino (voseo), respuestas concisas.

---

## Cómo se trabaja (CAMBIÓ — leer sí o sí)

Claude corre en un sandbox en la nube cuyo proxy **bloquea el push** a GitHub
("access denied by the git proxy: … is not in this session's authorized
repository set"). No se resuelve con un token: el proxy corta antes de llegar a
GitHub. **No pierdas tiempo intentándolo.**

El circuito real:

1. Claude clona el repo (el clone SÍ funciona), trabaja y commitea local.
2. Claude genera un `.patch` con `git format-patch origin/master --stdout`.
3. Claude lo escribe **directo en la carpeta del repo** en la máquina conectada
   (PC: `C:\Users\Juan Manuel\Desktop\kiku\<repo>`; Mac: `~/kiku/<repo>`) **y
   además lo adjunta en el chat** (SendUserFile), por si Manu está en la otra
   máquina. La copia de `Documents\Proyectos WEB\KikuSUSHI` es VIEJA, no usarla.
   `device_bash` monta la carpeta (sirve para leer/editar); para escribir
   archivos nuevos lo más confiable es device_commit_files.
4. Manu: `scripts/kiku-sync.sh am archivo.patch` (Mac) o
   `scripts\kiku-sync.ps1 am archivo.patch` (Windows) = pull + `git am` +
   push + borrar el .patch. Vercel deploya solo.
5. **CONTEXTO.md y SQL-CIERRES/ viven en el repo del dashboard**: Claude los
   actualiza en su clon y los manda en el mismo parche. No editarlos a mano en
   la carpeta sin commitear después (`kiku-sync push`).

**Desde el 21/12 la sesión puede arrancar sin computadora vinculada** (no hay
herramientas `device_*`): en ese caso el parche y el SQL van solo por el chat
(SendUserFile desde `/mnt/user-data/outputs/`) y Manu los baja de ahí. El
entorno también puede venir vacío: volver a clonar los dos repos, `npm ci`,
`scripts/e2e/crear-base.sh` (Postgres 16 está en `/usr/lib/postgresql/16/bin`)
y `pip install pglast --break-system-packages`. Para transcribir los audios de
WhatsApp: huggingface.co está bloqueado; sirve `sherpa-onnx` (pip) con el
modelo Whisper small de sus releases de GitHub, partiendo el audio en ventanas
de menos de 30 s.

Reglas que evitan los problemas que ya pasaron:

- **Antes de generar un parche, `git fetch origin` y rebasar sobre `origin/master`.**
  Manu pushea entre medio y los parches dejan de aplicar. Pasó tres veces.
- **Verificar el parche clonando el repo de cero y corriendo `git am` ahí.**
  Es la única prueba de que va a aplicar en su máquina.
- Si `git am` le falla, casi siempre es que **falta aplicar un parche anterior**,
  no que el parche esté mal.
- En la PC de Manu los archivos están con CRLF y el repo con LF. Con
  `core.autocrlf=false` git ve TODO modificado y `git am` choca. Se fijó
  `git config core.autocrlf true` en su repo (29/09).
- **Nunca correr `git status` / `git diff` sin `--no-optional-locks` sobre
  la carpeta de Manu desde device_bash**: deja `.git/index.lock` y la VM no
  puede borrarlo (pasó el 29/09 y le trabó el pull).

**El token de GitHub que estaba acá se filtró y hay que rotarlo**
(GitHub → Settings → Developer settings → PAT). No hace falta ninguno para este
circuito: Manu ya está logueado como `iamchino` en su máquina.

- GitHub: `iamchino/kiku-sushi-dashboard` y `iamchino/kiku-sushi-web`, rama `master`.
- SQL: `kiku-sushi-dashboard/SQL-CIERRES/` (en el repo) + migración en `supabase/migrations/`. Parches: en la carpeta del repo que tocan, y `*.patch` está en `.gitignore`.

## Cómo verificar antes de entregar

Todo esto corre en el sandbox, en el repo clonado:

- Dashboard: `npm run build` + `npm run verificar:permisos` (**372 chequeos**:
  115 de paridad + 257 del front) + `npm run verificar:cuentas` (lógica de
  cuentas corrientes) + `npm run verificar:cashflow` (cash flow; reproduce la
  planilla de administración número por número) + `npm run verificar:compras`
  (boleta con productos y reporte de faltantes) + `npm run verificar:iva` (IVA
  de las ventas: tiene que dar lo mismo que la función de la base) + `npm run
  verificar:sinfactura` (marca "no se factura") + `npm run verificar:finanzas`
  (canje, margen sin IVA, aviso de IVA en la boleta y "Disponible hoy") + `npm run
  verificar:gastosfijos` (vencimientos de cada mes, igual que la base) + `npm run
  verificar:tarjeta` (gastos con tarjeta de crédito) + `npm run verificar:ivacompras`
  (IVA de las compras: alícuotas, saldo y hoja del Excel) + `npm run verificar:carnet` (aviso del carnet de manipulación, edad, validaciones) + `npm run verificar:inventario` (Excel de Inventario: columnas, fórmulas, total) + `npm run verificar:descuento` (control de descuento de stock: nombres, sugerencias, vínculos, renglones) + `npm run verificar:kikulibre` (horario del Kiku Libre y del Omakase: turnos vigentes, días en palabras, vista previa, validación) + `npm run verificar:parcial` (pagos parciales: números de la factura, qué lo admite, marcas, IVA sobre el total; y el menú «Cuentas a pagar» con y sin el SQL 69) + `npm run verificar:programados` (pedidos programados: día de servicio, qué es para otro día, números del adelanto, marcas, agenda, campo de fecha). Lint (`npx eslint src`) tiene **baseline de 31 problemas**
  preexistentes — comparar contra 31, no contra 0.
- **Pruebas de punta a punta (desde 12/11): `scripts/e2e/`.** Postgres local +
  `minirest.mjs` (mini PostgREST sobre ese Postgres, con RLS y triggers reales)
  + Playwright sobre el dashboard compilado. `scripts/e2e/correr-cuentas-corrientes.sh`,
  `scripts/e2e/correr-cashflow.sh`, `scripts/e2e/correr-stock-compras.sh`, `scripts/e2e/correr-iva.sh`, `scripts/e2e/correr-administracion.sh`, `scripts/e2e/correr-finanzas.sh`, `scripts/e2e/correr-gastos-fijos.sh`, `scripts/e2e/correr-tarjeta.sh`, `scripts/e2e/correr-iva-compras.sh`, `scripts/e2e/correr-fichaje.sh` y `scripts/e2e/correr-legajo.sh`, `scripts/e2e/correr-descuento-stock.sh`, `scripts/e2e/correr-kiku-libre.sh`, `scripts/e2e/correr-asignar-pagos.sh`, `scripts/e2e/correr-pagos-parciales.sh`, `scripts/e2e/correr-programados.sh` corren cada batería (son 16) (**de a una y en primer plano**: comparten puertos y los `stop-*.sh` de una matan a la otra); `scripts/e2e/README.md`
  explica cómo reusarlo para otra pantalla.
  Usarlo para cualquier cambio que toque cobro, caja, pagos, stock o permisos.
- Web: `npm ci` (el clon viene sin `node_modules`) + `npm run build` + `npx vitest run` (83 tests) + `npx tsc --noEmit -p tsconfig.app.json`. Para verla andar de punta a punta contra la base de pruebas: compilarla con `VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x`, servir ese `dist` con `scripts/e2e/serve.mjs <dist> 4181` y levantar `minirest.mjs 54321 <db>`: sin token, minirest corre como `anon`, igual que la web (así se probaron el Kiku Libre y el Omakase el 30/11, reservando desde el formulario).
- **SQL: `pglast` para sintaxis y `pgserver` (pip) para correrlo contra un
  Postgres real.** Esto último no es opcional: en esta sesión encontró dos bugs
  que la sintaxis no ve (ver "Trampas").

## Reglas de trabajo acordadas con Manu

1. **Todo SQL se pasa por el chat** en bloques pegables, además de dejarlo como
   migración en `supabase/migrations/`. Manu lo corre a mano en Supabase → SQL Editor.
2. **Antes de un SQL que modifica datos, mandar SIEMPRE una consulta de
   diagnóstico que solo lea.** Se hizo así con el ×100 y destapó que había dos
   problemas distintos donde parecía uno.
3. Los cambios de permisos requieren que los usuarios recarguen el dashboard.
4. Commits directos a master, mensajes en español, sin acentos en el título.
   Después de `git am`, borrar el .patch (`del x.patch`) para no commitearlo.
5. Manu manda capturas para iterar; responder a lo que se ve.
6. **El manual se mantiene siempre al día** (pedido de Manu, 16/11): todo cambio
   del dashboard que modifique lo que la gente ve o hace se refleja en el manual
   en el mismo bloque de trabajo, sin esperar a que lo pida. El manual vive en
   el Google Doc (https://docs.google.com/document/d/1G9MZaK7mSneHUV4cqbtZH78NkTGi20Yy4yViDgS8LUE,
   pestaña del manual; las consultas de administración y sus respuestas van en
   la pestaña "Pedidos por sector"). Cómo editarlo y con qué formato: nota
   `kiku/MANUAL_GOOGLE_DOC.md` del Project.

---

## Arquitectura clave (trampas incluidas)

- **Supabase** (Postgres + RLS + Edge Functions). La matriz de permisos vive en la base:
  `roles`, `recursos`, `rol_permisos` — las columnas son **`rol_id` y `recurso_id`**.
- **`tiene_permiso()`** en las policies. **`is_finanzas_user()` ya NO mira emails**:
  desde 20260906030000 mira solo `app_metadata.role in ('finanzas','admin')`.
- **`es_admin_permisos_de_emergencia()`** sigue con `finanzas@kikusushi.com.ar`
  hardcodeado **a propósito**: es la llave debajo del felpudo para destrabar la
  matriz de permisos si se rompe. NO sacarla.
- **Envíos**: `envio_config` (fila única id=1, `base`=3500) + `envio_zonas`
  (la web no usa zonas: "Zona base" vs "Fuera de zona" con `ENVIO_FUERA_DESDE=6000`).
- **Pedidos web** (`kiku-sushi-web/src/pages/Pedidos.tsx`): mar–sáb 19:30–00:00
  (vie/sáb hasta 01:00), programar = calendario + turnos, hora AR `-03:00`.
- **Reservas**: `reservas_config` + `reservas_dias`. Mediodía mar–vie 11–15.
- **Empleados**: `tipo_sueldo` fijo|hora, `frecuencia_pago` mensual|quincenal|semanal|**diario**.
- **Caja / caja fuerte**: RPCs transaccionales, arrastre entre días, pagos centralizados.
- **Comandera Print** (`comandera-print/`, Go, v1.0.10): puente wss :8443, auto-update
  desde `public/descargas/`. HTTP :8442 reparte certificado y ticket de prueba.
- **Workflows**: `comandera-print.yml`, `dump-esquema.yml`, `backup-diario.yml` (cron 06:00 UTC).
- **provision/**: instalador de instancia nueva. Probado end-to-end contra PG virgen.
- **Meta Pixel** en la web: ID 202717241811091, evento `Schedule` al confirmar reserva.

### Modelo de permisos de Caja (nuevo)

| recurso | qué gobierna |
|---|---|
| `caja` | la pantalla entera y las policies de `caja_turnos` |
| `caja_historico` | el selector de rango + la banda de totales de facturación. Sin esto, la pantalla queda **fija en HOY** |
| `caja_fuerte` | la sección Caja fuerte: saldo, historial, corrección |
| `caja_fuerte_agregar` | **"Caja fuerte +"**: solo el botón de guardar plata, desde Arqueo. No muestra saldo |
| `pagos` | la sección Pagos. Desde el SQL 69 (21/12) tiene **pantalla propia** (`/pagos`, área «Cuentas a pagar») y ya no hace falta tener `caja` para entrar |

El **historial de cierres NO depende de ningún permiso extra**: es trazabilidad
del arqueo y se ve siempre.

**Qué sigue pidiendo el rol `admin` a secas** (no la matriz): `reabrir_turno()`.
`asignar_pagos_a_turno()` también lo pedía hasta el SQL 67 (21/12) y por eso
Noe, que edita la Caja sin ser admin, no podía llevar al turno los cobros "sin
turno". Al sumar una función de Caja: validar con
`tiene_permiso('caja','editar') or is_finanzas_user()`, no con `is_admin()`.

Config recomendada para el rol admin (el encargado):
`permisos ✗ · finanzas ✗ · personal ✗ · caja_historico ✗ · caja_fuerte ✗ · caja_fuerte_agregar ✓`

**Admin NO debe tener `permisos`**: quien edita la matriz se devuelve solo todo
lo que le sacaste.

### Trampas que ya mordieron
- **`pedidos.created_at` es "la fecha del pedido", no "cuándo se cargó".** Todo se ordena por ahí (Órdenes, Cocina, Caja → Facturación, el arqueo, Analíticas, el control de descuento). Por eso un pedido programado para otro día (SQL 70) guarda en `created_at` **el día y la hora para los que se pidió** (lo hace el trigger `trg_pedidos_05_programado`) y cuándo se cargó va en `cargado_at`. No hay que tocar ningún listado para que el pedido "aparezca solo" en su día. Si alguna pantalla nueva necesita "cuándo lo cargaron": `coalesce(cargado_at, created_at)`.
- **El "día" de un pedido es el día de servicio: de 6 a 6** (`kiku_dia_servicio()` en la base, `diaServicio()` en `src/lib/programados.js`). Un pedido para las 0:30 es de esta noche, no de mañana. Cocina (`usePedidos` en modo `today`) usa esa ventana (`ventanaDeHoy()`): antes cortaba a las 0:00 y a medianoche se le iban los pedidos abiertos de la noche.
- **Un pago adelantado NO es un cobro** (SQL 70): vive en `pedido_adelantos` y no existe para la caja, el arqueo ni Finanzas. Entra como fila de `pagos` (con `pagos.adelanto_id`) cuando el pedido pasa a `entregado`, y lo hace **la base** (`trg_pedidos_adelantos_a_caja`), no la pantalla: así no depende de por dónde se cierre el pedido (Órdenes, Cocina «ENTREGADO», el menú de estado). Por eso `CerrarPedidoModal` cobra solo lo que resta y **no** manda el adelanto en `pagos`. Si lo que se cobró al cerrar ya cubre el total (un dispositivo con la versión vieja), la base no lo suma otra vez.
- **Las acciones de Órdenes buscaban el pedido en la lista por fecha** (`pedidos.find(...)` en `usePedidos`: cerrar, reabrir, descuento, envío, total). Un pedido programado para otro día no está en esa lista (está en la agenda) y «Cerrar» contestaba "Pedido no encontrado". Ahora buscan con `buscarPedido()`, que también mira `extrasRef` (los pedidos que la pantalla lee aparte). Si se suma otra lista aparte en Órdenes, pasarla por ahí.
- **El total de un pedido lo calcula la base con sus renglones** (`trg_pedidos_set_total` + `trg_items_recompute_total`): un `insert into pedidos (…, total)` de una batería queda en 0 si no se insertan `pedido_items`. Las baterías viejas no lo notaban porque no miraban el total.
- **La web crea pedidos con `crear_pedido_web()` (SECURITY DEFINER), no con un insert de anon** (desde el 07/10). Un trigger nuevo en `pedidos` que llame a otra función tiene que ser SECURITY DEFINER o esa función tiene que poder ejecutarla quien inserta; `pr-sql` (R14) prueba el alta por la web.
- **El menú de la izquierda sale de la base** (`public.recursos`: `grupo`, `orden`, `ruta`), no del código. Mover una pantalla de área es un `update` (SQL 69), pero el front tiene que andar **en los dos estados** mientras el SQL no se corre: `dominios.js` trae `dondeEsta(recursos, id, respaldo)` y el hook `useDonde()` para que los textos del tipo "Cuentas a pagar → Pagos" digan dónde está la pantalla *en esa base*, y `pagosTienePantalla(recursos)` decide si Caja muestra o no su pestaña Pagos. No escribir un área a mano en un mensaje: usar `donde('pagos', 'Caja y facturación → Pagos')`.
- **`egresos.monto` de una factura pendiente con pagos parciales es LO QUE RESTA, no el total** (SQL 68). El total es `monto + pagado_parcial`. Todo lo que compara contra "el importe de la factura" (IVA ≤ monto, boleta con productos, gasto fijo, libro de IVA compras) tiene que usar el total: en el front, `resumenFactura()` / `totalFactura()`; en la base ya lo hacen `egresos_iva_validar`, `iva_compras_resumen` y `egresos_gasto_fijo_monto`. **Si se vuelve a correr el SQL 60 o el 61, hay que volver a correr el 68** (redefinen esas funciones).
- **`pagado_parcial` y `pago_parcial_de` los maneja la base** (triggers `trg_egresos_00_parcial_guardas` y `trg_egresos_parcial_sync`): no escribirlos desde el front ni con un `update` a mano. Un pago parcial es un egreso común (`estado = 'pagado'`) con `pago_parcial_de` apuntando a la factura; corregirlo o anularlo ajusta la factura solo.
- **Playwright: `hasNotText` no distingue mayúsculas.** `filter({ hasNotText: 'pago parcial' })` descarta también la fila que tiene el botón «Pago parcial». Filtrar con una expresión regular sobre algo que solo tenga la fila buscada (`/FC783636 · Pesce/`).
- **Las siembras que dicen "hace 3 horas" fallan después de medianoche** (el pago cae en el día anterior y la caja de hoy no lo cuenta). `seed-asignar.sql` ahora abre el turno "hace 20 segundos" y pone los pagos minutos antes, sin cruzar el día.
- **`minirest` no resuelve el embed `cuenta:cuentas_negocio(nombre)`** (la fila muestra "cuenta del negocio") **y no puede abrir Personal → Permisos** ("column u.deleted_at does not exist"): no afirmar el nombre de la cuenta en una fila ni probar esa pantalla en el arnés.
- **El stock baja SOLO por lo que el producto vendido tiene en «Stock que descuenta»** (`menu_item_stock_vinculos`), al pasar el pedido a `entregado`. Un producto sin vínculos se vende y no baja nada, **sin error**: `stock_descontado` queda en false y `descuento_detalle` en null. El diagnóstico del 27/11 (SQL 64a) mostró que el mecanismo andaba perfecto y que el problema era ese: 59 de 274 productos conectados, 1 de cada 10 unidades. Antes de buscar un bug en el descuento, mirar Inventario → «Descuento» (o correr el 64a). Cosas que NO descuentan y sorprenden: (1) **carta y delivery son productos distintos** (`menu_items.tipo`), cada uno con sus vínculos; (2) **los combos** (`combos` + `combo_items`) son solo costeo: el producto del combo necesita vínculos a sus recetas (el control los arma con un clic); (3) **Recetas conecta sola** una receta con SU producto (`recetas.menu_item_id`, trigger `recetas_sincronizar_vinculo_menu`), pero solo si ese producto no tenía ningún vínculo, y una receta tiene un solo producto: el gemelo de la otra carta queda sin nada; (4) **Kiku Libre** va por rondas (contadores en `pedidos`), no por platos; (5) un renglón sin `menu_item_id` (ítem a mano, o producto borrado).
- **Los cambios que hace una FK (ON DELETE SET NULL / CASCADE) disparan los AFTER triggers al final de la sentencia de afuera, con `pg_trigger_depth() = 1`.** No sirve para distinguir "lo cambió el usuario" de "lo cambió la base al borrar el producto". En `pedido_items_stock_upd` (SQL 64) se reconoce de otra forma: el producto (o la presentación) que tenía el renglón ya no existe.
- **Corregir los renglones de un pedido entregado = reabrirlo y cerrarlo** (SQL 64, triggers en `pedido_items`): devuelve lo que el pedido había descontado y descuenta de nuevo con los renglones como quedaron y **con los vínculos de hoy**. Si un producto no estaba conectado cuando se cerró y hoy sí, al corregir ese pedido se descuenta (queda en los movimientos como «Devuelto» + «Venta»). Y si el pedido tenía un renglón de un producto que después se borró, lo de ese renglón se devuelve. Por eso Caja ya no reescribe los renglones si no cambiaron (`mismosRenglones` en `controlDescuento.js`): antes los borraba y recreaba siempre, y además perdía lo que cocina había marcado (`enviado_cocina`, `listo_at`…).
- **Nunca mandar a guardar una lista que todavía no se leyó.** `useVinculosDeProducto` devuelve `[]` mientras carga y cuando la lectura falla; ProductModal mandaba eso a guardar y le borraba al producto lo que descontaba. Ahora el hook dice `cargado` y el modal solo manda `vinculos` si se leyeron bien. El guardado es una RPC (`menu_item_guardar_vinculos`, todo o nada); sin el SQL 64 cae al borrar + insertar de antes (`guardarVinculosDeProducto` en `controlDescuentoApi.js`, que también usa `useMenu`).
- **`updateReceta` todavía borra todos los ingredientes y los vuelve a insertar en dos pasos** (`useRecetas.js`): si el insert falla, la receta queda vacía y el producto conectado a ella deja de descontar. El control lo muestra («conectado a la receta X, que no tiene ingredientes»; en producción había 5 el 27/11). Pendiente: pasarlo a una RPC como la de los vínculos.
- **En la base de pruebas hay un trigger viejo `trigger_descontar_stock` en `pedido_items`** (función `descontar_stock()`, tablas `ingredientes`/`escandallo` del esquema anterior). No hace nada si `escandallo` está vacío; no es el descuento actual (ese es `trg_pedidos_stock_por_estado` en `pedidos`). No confundirlos.
- **`minirest`: qué hace y qué no.** Desde el 30/11 hace `upsert()` (`Prefer: resolution=merge-duplicates` → `on conflict (…) do update`, sobre `?on_conflict=` o la clave primaria) y manda los arreglos de JSON a columnas de tipo arreglo (`text[]`, `smallint[]`) como literal de Postgres; a una columna `jsonb` sigue yendo JSON. Sigue SIN respetar las columnas del `select` (devuelve `t.*`: una columna que no existe no da error, hay que filtrar por ella para detectarla) y sin embebidos que no estén en `EMBEBIDOS` (para traer nombres de otra tabla: dos consultas con `.in()`). Un `<Buscador>` adentro de un modal se busca en las pruebas por `[role="listbox"]` y el placeholder «Escribí para buscar…» (no por `/Buscar/`, que agarra el buscador de la pantalla).
- **La regla de los turnos del Kiku Libre y del Omakase está escrita en TRES lugares y tienen que decir lo mismo**: `kiku_libre_turnos()` y `kiku_omakase_turnos()` en la base (SQL 65 y 66), `turnosVigentes` en `src/lib/experienciasHorario.js` (dashboard) y `turnosDeExperiencia` en `src/lib/experienciasHorario.ts` (web). La regla: los turnos elegidos que siguen existiendo entre los de noche (de mesa + orden de llegada); si no queda ninguno, todos los de noche; nunca los de mediodía. Los días salen de `reservas_config.libre_dias` y `omakase_dias`, y los valida `kiku_experiencia_en_dia` (que `crear_reserva` llama desde julio). El control del turno son dos triggers en `reservas` (`trg_reservas_turno_kiku_libre` y `trg_reservas_turno_omakase`), solo para origen web / whatsapp. **Para sumar otra experiencia con horario propio**: una entrada en `EXPERIENCIAS_HORARIO` (el recuadro de Configuración → Reservas sale solo), sus tres columnas `<exp>_dias / _slots / _horario_texto`, su rama en `kiku_experiencia_en_dia`, su función de turnos + trigger, y en la web un `parse…Horario` + hook (consulta aparte, para que una base sin el SQL no rompa a las demás). El cupo de la barra del omakase (6 por día, `kiku_capacidad_barra`) no tiene que ver con esto.
- **Cambiar los días del Kiku Libre o del Omakase con la web vieja publicada rompe reservas**: la web vieja ofrece los días fijos (miércoles y jueves / viernes y sábado) y la base ya los rechaza. Orden: SQL 65 → SQL 66 (el 66 no corre sin el 65: avisa y no hace nada) → parche del dashboard → parche de la web publicado → recién ahí tocar los días.
- **Las baterías dependen de la fecha en que se corren.** El 30/11 falló `fz-sql` (z8) porque un pendiente que vence "hoy + unos días" cayó en diciembre: se arregló sumando el mes que viene. Si una batería que no se tocó falla el último día del mes (o de noche, cerca de las 21 h de Argentina = medianoche UTC), mirar primero las fechas.
- **Los pendientes de los gastos fijos los crea el FRONT al abrir Pagos o Finanzas** (`generarGastosFijosHoy()` en `usePagos` y `useEgresos`, una vez por día y por pestaña), llamando a `generar_gastos_fijos()`. No hay cron: si nadie abre esas pantallas, no se crean (opcional: `cron.schedule` en el encabezado del SQL 60; la función acepta correr sin JWT). Cada mes se crea UNA vez porque queda anotado en `gastos_fijos_meses`, no porque exista el pago: si alguien anula el pendiente, no vuelve. `egresos.gasto_fijo_id` no tiene FK a propósito (borrar un gasto fijo no toca sus pagos ni ensucia el historial). Las categorías y medios permitidos están repetidos en el check de `gastos_fijos` y en `gasto_fijo_validar()`: una categoría nueva de egresos hay que sumarla ahí también (el front las toma de `CATEGORIAS`).
- **Fichar sin QR = `fichar()` con `p_token` null** (SQL 62): misma función, mismas reglas; la única prueba de presencia es el GPS (punto activo con geocerca más cercano, dentro de su radio). Sin ningún punto con geocerca, el botón no aparece (`fichar_sin_qr_disponible()`, porque los empleados no pueden leer `puntos_fichaje`: tiene los tokens). Para sin QR la ubicación se pide fresca (`maximumAge: 0`): con la de 30 s, el reintento después de "estás lejos" usaba la posición vieja.
- **El aviso del carnet de manipulación lo arma el FRONT** (`src/lib/carnet.js`, 30 días): no hay cron ni notificación en la base. Sale en Inicio y arriba de Personal (`AvisoCarnets`, solo con `puede('personal')`) y en Personal → Empleados. Ojo: en las pruebas el rol finanzas no ve Inicio (lo redirige a Caja); por eso el aviso también va arriba de Personal. No va a la campanita: la ven todos los roles con usuario.
- **Las constantes puras de Inventario viven en `src/lib/stockEstado.js`** (`CATEGORIAS_STOCK`, `ESTADO_STOCK`, `ESTADO_CONFIG`, `costoReal`, `getTipoStock`); `useStock` las re-exporta. Lo que se prueba en Node no puede importar un hook (arrastra `supabase.js` y `import.meta.env`). En el Excel de Inventario las fórmulas llevan valor cacheado ("" o 0): SheetJS, al leer, descarta las celdas con fórmula sin valor.
- **El cash flow suma los gastos fijos de los meses que vienen sin crearlos** (`fijosPorMes()` en `cashflow.js`): para cada mes ≥ el actual, los gastos fijos activos cuyo primer mes ya llegó y que NO tienen fila en `gastos_fijos_meses` para ese mes. Por eso no se cuentan dos veces: el del mes actual ya está creado como pendiente (el cash flow llama antes a `generarGastosFijosHoy()`) y cuenta como "a pagar". Si algún día se generan meses por adelantado, siguen sin duplicarse por ese mismo registro.
- **El IVA de las compras va por una RPC aparte** (`egreso_guardar_iva`, SQL 61), después de `registrar_pago`/`registrar_compra` o `editar_pago`/`editar_compra` (no es atómico: si falla el IVA, el pago queda y el mensaje lo dice). La regla "IVA ≤ monto" es un trigger: al corregir, si el IVA nuevo entra en el monto viejo (o se saca) se guarda PRIMERO el IVA y después el pago; si no, al revés. El IVA cuenta en el mes de `factura_fecha` (no en el del pago) y se suma con pagados, pendientes y canje. La detección del SQL 61 filtra por la columna (`.is('iva_credito', null)`), no solo la pide: minirest ignora las columnas del select.
- **Una compra con tarjeta de crédito es un PENDIENTE con medio `tarjeta_credito`** hasta que se paga el resumen (decisión de Manu, 18/11). Proyección la separa por el medio (`separarPendientes` en `src/lib/tarjeta.js`), no por fecha: fuera de Deuda y Proyección, en su sección con su total. "Pagar el resumen" no tiene SQL propio: llama a `editar_pago()` uno por uno (motivo "Pago del resumen de la tarjeta"); si alguno falla, los demás quedan pagados y lo dice. El total del resumen NO se carga como pago aparte (se contaría dos veces); los intereses van como un pendiente más con tarjeta.
- **Marcar pagado un pendiente cambia la fecha a hoy** (RegistrarPagoModal y EgresoModal, si nadie tocó la fecha): "Salió" y el cash flow cuentan por `fecha`, y la de carga del pendiente no es el día del pago. Si se vuelve a pendiente, se restaura.
- **Hay DOS maneras de leer un monto tipeado y no son intercambiables.** El campo Monto de Registrar pago y los precios de la boleta usan `numero()` (`src/lib/compras.js`): un punto solo es el decimal ("16.644" = $16,644). Los saldos de banco, el monto de un gasto fijo y la caja usan `leerSaldo()` (`src/lib/disponible.js`) / `parseAmount`: los puntos de a tres cifras son miles ("500.000" = quinientos mil). Reusar la equivocada guarda el número ÷1000 o ×1000 sin error (pasó el 17/11 armando "Disponible hoy": un saldo de $500.000 quedaba en $500; lo agarró la prueba). Por eso los dos formularios muestran el eco "Se registra por $…" / "Vas a guardar $…": no sacarlo.
- **`canje` es un medio de pago de EGRESOS que no es plata** (no confundir con `cuenta_corriente`, que es un medio de COBRO). Un egreso con canje está pagado pero no cuenta en nada que sume dinero, y hay que excluirlo a mano en cada suma nueva: en la base, `cashflow_mensual` (`medio_pago <> 'canje'`); en el front, `sinCanjes()` / `esCanje()` de `src/lib/finanzas.js` (`useFinanzas`, `reporteContable.resumenEgresos`, `PagosPanel`, `resumenPagosProveedor`, el detalle de celda del cash flow). No toca caja ni cuenta: el trigger `egresos_canje_validar` exige `estado = 'pagado'` y `pagado_desde` null.
- **El margen de Recetas es contra el precio de carta SIN IVA** (`src/lib/margen.js`, alícuota fija 21 %). El costo sale de `stock.precio_unitario`, que se carga sin IVA desde la boleta. Si algún día hay productos de carta con otra alícuota (10,5 %), la alícuota tiene que salir del producto, no de la constante.
- **"Disponible hoy" no es un saldo calculado**: la caja y la caja fuerte salen del sistema, pero el saldo de cada cuenta (banco, Mercado Pago) es el último que cargó administración a mano (`cuentas_negocio_saldos`, historial de solo-agregar). No se le resta ni suma nada; solo avisa si después salieron transferencias de esa cuenta o si tiene más de una semana. No "arreglarlo" restando pagos: el sistema no ve lo que entra al banco.
- **Las listas de Caja → Pagos y los Totales son dos cargas distintas**: `PagosPanel` avisa con `onCambio` y `Caja.jsx` vuelve a pedir los egresos (`versionPagos`). Un panel nuevo que cambie egresos tiene que avisar igual, o Totales y el Excel quedan viejos hasta recargar.
- **Guardar en la caja fuerte son DOS anotaciones sueltas**: `retirar_a_caja_fuerte()` inserta un `caja_movimientos` (retiro del turno) y un `caja_fuerte_movimientos` (depósito), sin vínculo entre sí. Corregir el movimiento de un turno reabierto NO corrige el depósito: el saldo de la caja fuerte se arregla aparte con Caja fuerte → Corrección (faltante / sobrante). Pasó el 18/10: un retiro de $11.600.000 con un cero de más.
- **Un casillero de "contado" vacío al cerrar se guarda como $0**, y el cierre queda con un faltante que no existe (Finanzas → Cierres de caja lo muestra como "Falta $X"). El cierre ahora lo avisa y ofrece "Usar lo esperado" para transferencia y tarjetas, pero no lo impide. El arreglo de fondo sería guardar `null` = "no verificado" y sacar esos medios de la diferencia; toca el historial, Finanzas y el Excel de cierres.
- **"Pendiente de facturación" ya no es "sin factura vigente"**: es sin factura vigente Y sin la marca de `pedidos_sin_factura`. La cuenta está en `src/lib/sinFactura.js` (`estadoFacturacion`); `stats.pendientes` de `useFacturacion` sigue siendo el número viejo, no usarlo en pantalla. La marca no cambia ningún total: "No facturado" incluye a los marcados.
- **"Neto" quiere decir dos cosas distintas.** En Caja, "Neto facturado" = facturado − notas de crédito (sigue con IVA adentro). "Neto gravado" / "Sin IVA" = sin el IVA. No mezclarlos ni renombrar uno por el otro. La cuenta del IVA está en un solo lugar: `src/lib/ivaVentas.js` (y su gemela en la base, `iva_ventas_resumen()`); si cambia una regla, cambiarla en las dos y correr `npm run verificar:iva`.
- **Caja suma por fecha del PEDIDO; el IVA del Excel y de Finanzas, por fecha de EMISIÓN de la factura** (la misma que viaja a ARCA). Un pedido de anoche facturado pasada la medianoche cae en días distintos según dónde se mire. Es a propósito; el Excel lo aclara cuando los totales no coinciden.
- **Caja abre en "Últ. 7 días" y trae los pedidos sin paginar**: si el período tiene más de 1000 pedidos, los Totales quedan cortos (ahora lo avisa en la misma tarjeta). Lo que no se corta: Finanzas → Resumen (suma la base) y la hoja "IVA ventas" del Excel (pagina). El arreglo de fondo es sumar los Totales de Caja en la base, no paginar: cada pedido viene con sus comprobantes completos (JSON de ARCA y QR incluidos) y un mes pesaría decenas de MB.
- **`pedidos.total` lo recalcula un trigger (`trg_pedidos_set_total`) desde `pedido_items`.** Un insert a mano con `total` y sin ítems queda en 0: en los datos de prueba el importe va en los ítems.
- **`RegistrarPagoModal` es el único formulario de pagos y lo usan tres pantallas** (Caja → Pagos, el arqueo y Finanzas → Proyección). Con productos guarda por `registrar_compra` / `editar_compra`; sin productos, por el camino de siempre. En modo proyección no se tocan los productos. Si se cambia la firma de `registrar_pago` o `editar_pago`, actualizar los `EXECUTE` de `registrar_compra` / `editar_compra` (SQL 56): los llaman por posición.
- **Un movimiento de stock nuevo no necesita cargar quién**: lo completa el trigger `stock_movimientos_completar`. Lo que SÍ hay que poner a mano es `origen` y `egreso_id` si viene de una compra. El reporte de faltantes clasifica por `origen = 'compra'`, `pedido_id` (ventas), `tipo = 'ajuste'` (conteos) y `tipo = 'merma'`: un tipo o un origen nuevo hay que sumarlo en `stock_faltantes()`.
- **En un borrado en cascada el padre ya no existe cuando corre el trigger del hijo**: `compra_items_sync_stock` no puede leer el egreso al anular un pago (por eso la nota dice solo "Compra anulada" y `egreso_id` queda en null).
- **`create or replace view` resetea `security_invoker`** si no se vuelve a escribir el `with (security_invoker = on)`: al tocar `pagos_arqueo` o cualquier vista de la capa 1 hay que repetirlo, o la vista vuelve a saltearse el RLS.
- **El `orden` de un recurso con pantalla decide la pantalla por defecto del rol** (la primera visible). Un recurso nuevo de Dinero con orden < 220 le cambia el inicio a finanzas.
- **Sumar plata de muchos días en el navegador se corta en 1000 filas** (tope por defecto de la API de Supabase) y no da error: da un número más chico. Para totales de un mes o más, agregar en la base (RPC) como hace `cashflow_mensual`.
- **Un medio de pago nuevo no es solo el check de `pagos`**: hay listas en `pagosPedido.js`, `useCajaArqueo.js` (MEDIOS_ARQUEO = solo plata), `SplitPagoLines`, los dos modales de cobro, `escposFormatter`, `reporteContable` y `useFinanzas`. `cuenta_corriente` está a propósito FUERA de MEDIOS_ARQUEO y de MEDIOS_PAGO_ORDEN.

- **`parseAmount` y los números.** Estaba escrita para texto es-AR y hacía
  `String(v).replace(/\./g,'')` sobre TODO. Un número con centavos perdía el
  punto decimal y se guardaba **×100**. Rompió cierres reales. Ya está
  arreglada (devuelve los números tal cual), pero **cuidado al pasar números a
  funciones que esperan texto**.
- **RLS que no da error.** Un `UPDATE` bloqueado por RLS **no falla**: actualiza
  cero filas y devuelve éxito. Un `SELECT` bloqueado devuelve cero filas, no un
  error. Siempre verificar filas afectadas (`.select('id')` + chequear largo) y
  desconfiar de un cero que llega de una tabla con RLS. Ya causó dos bugs.
- **`security definer` y los permisos del que llama.** Una RPC que arma su
  respuesta llamando a otra función con guarda propia (`saldo_caja_fuerte()`)
  explota al final y **se lleva puesta la transacción**: el trabajo real se
  pierde en el paso decorativo.
- **`greatest(0, null)` da 0 en Postgres**, no null. "Sin dato" y "cero real" se
  confunden si no se distinguen a mano.
- **No usar `throw` para saltear un bloque cuyo `catch` tiene efectos.** El
  catch no distingue "falló" de "no hacía falta". Rompió el arrastre de la
  apertura el mismo día que se escribió.
- **El SQL Editor de Supabase corre como `postgres`, sin JWT.** Cualquier
  función con guarda de `tiene_permiso()` se niega ahí. Los diagnósticos tienen
  que replicar el cálculo inline, no llamar a la RPC.
- **Las migraciones se escriben pero no siempre se corren.** Varias funciones
  (`editar_pago`, la acción `rol` de la Edge Function) estaban commiteadas hace
  semanas y nunca deployadas. **Ante un error raro, primero chequear si el SQL o
  la Edge Function están realmente aplicados en Supabase.**

---

## Últimos cambios (2026-10-06 noche, 2) — Facturas emitidas en ARCA sin guardar (BUG GRAVE, mío)

Causa: el 06/10 habilité "volver a facturar tras anular con NC" en el front sin tocar el índice único `comprobantes_fiscales_pedido_factura_uid` (una factura `autorizado` por pedido). La B anulada seguía `autorizado` → ARCA daba CAE a la A y el insert fallaba → cada reintento emitía una factura real.
Huérfanas detectadas (SQL 32): pedido 904 A 00002-00000003 ($82.900, Brochar SRL); pedido 891 A 00002-00000001 y 00000002 ($147.000, INDIGO IA SAS — la 2 es duplicada, necesita NC); pedido 616 B 00002-00000325 ($58.000, 25/08). Las de mayo son homologación.
Arreglo: parche `factura-anulada-y-sin-duplicados.patch` + SQL 34 (migración 20261006020000: trigger → factura pasa a `anulado` cuando las NC cubren el total, con backfill) + Edge `arca-comprobantes` responde 409 si el pedido ya tiene factura vigente (no llama a ARCA) + SQL 33 recupera las huérfanas desde `arca_request_log` (la primera por pedido queda vigente, los reintentos `anulado` con nota DUPLICADA).
Orden: 34 → parche + push → deploy arca-comprobantes → 33 (después de confirmar razón social de 891) → NC en ARCA para la A 00002-00000002 (Comprobantes en línea, o botón futuro).
`fiscal.js`: `getFacturasAutorizadas` incluye `anulado`; `facturaAnulada` lo detecta por estado.

## Últimos cambios (2026-10-06 noche) — Urgente: "Facturar no hace nada"

Parche `facturar-error-visible.patch` (+ redeploy de `arca-comprobantes`).
- Causa de que "no pase nada": el error de ARCA/Edge se mostraba en la página, DETRÁS del modal "Facturar pedido". Ahora FacturarModal recibe `errorExterno` (Caja.jsx y PedidoDetalleModal.jsx).
- arca-comprobantes: el chequeo de `puede_cobrar()` (capa 1) usa el JWT del usuario con la service key como apikey (antes dependía de SUPABASE_ANON_KEY) y devuelve el motivo si la RPC falla.
- Si después del parche sigue fallando, el cartel rojo dentro del modal dice la causa real.

## Últimos cambios (2026-12-22) — Pedidos programados para otro día + pagos adelantados
Pedido de Noe por audio (22/12): "los pedidos que están reservando los fui agregando al sistema y quedan ahí como sin asignar. ¿Podemos tener una sección de «pedidos programados»? Me dicen «quiero este pedido de acá a dos semanas» y ya me lo pagan. Quiero una agenda, y que no modifique la caja hasta que yo cierre el pedido". **SQL-CIERRES 70** (= migración 20261222000000) + **70a** (diagnóstico, solo lee) + parche `pedidos-programados.patch`. Sin cambios en la web.
- **Qué pasaba**: un pedido para otro día se cargaba como uno de hoy. Iba a la cocina hoy; el día del pedido ya no estaba en ninguna lista (Órdenes y Cocina buscan por fecha de carga); y si se cobraba para dejar asentado el pago, el cobro entraba a la caja de hoy o, con la caja cerrada, quedaba en "Pedidos cobrados sin turno → Asignar" (el "sin asignar" del audio).
- **Diseño (decisiones tomadas sin preguntar)**: (1) un pedido para llevar o delivery con «Horario de salida» de **mañana en adelante** (día de servicio, corte a las 6) es un pedido programado: `created_at` pasa a ser su día y su hora, `cargado_at` guarda cuándo se cargó. (2) Lo que pagó por adelantado se anota aparte (`pedido_adelantos`) y **entra a la caja el día que se cierra el pedido**, en el turno abierto en ese momento, como pidió Noe. (3) Los pedidos **de la web** no cambian de fecha al entrar (tope de 3 días, su circuito de avisos); sí aparecen en la agenda y **ya no aparecen en Cocina antes de su día**.
- **Órdenes → pestaña «Programados»** (`AgendaProgramados` + `useAgenda`): todos los pedidos abiertos con horario, buscados por horario y no por el rango de fechas, agrupados por día ("Hoy", "Mañana", "Jueves 24/12") y arriba los que quedaron abiertos de días anteriores. Cada uno: hora, cliente, teléfono, dirección, productos, notas, total y la marca de pago («Pagado por adelantado», «Seña $X · resta $Y», «Sin pagar»); botones «Pagó» y «Cerrar». El número de la pestaña cuenta todos.
- **Cargar uno nuevo**: «Nuevo pedido» → «Horario de salida» con una fecha de mañana en adelante → aviso "Pedido programado para el …" + «¿Ya lo pagó?» (Todavía no / Sí, todo / Dejó una seña, con medio y n° de operación si es tarjeta). No ofrece «Ya cobrada — no afecta caja» y no imprime la comanda (queda destildado; se puede tildar).
- **«Programar» un pedido que ya estaba cargado** (detalle del pedido → `ProgramarModal` → RPC `pedido_programar`): sirve aunque esté **cobrado o cerrado** (el caso de Noe). El cobro pasa a ser pago adelantado (sale de la caja de hoy o de "sin turno"), el pedido vuelve a quedar abierto para su día (el stock se devuelve y vuelve a bajar al cerrar, igual que «Reabrir») y la cocina lo ve de cero. No toca un cobro que ya entró en un **turno cerrado**, ni un pedido **facturado**, ni uno cobrado a cuenta corriente. Una orden cargada como «ya cobrada, no afecta caja» pasa a adelanto por el total.
- **«Pago adelantado»** (`AdelantoModal`, RPC `pedido_adelanto_registrar` / `pedido_adelanto_anular`): desde la agenda («Pagó») o desde el detalle. Varias señas, cada una con su medio y el día en que pagó; no deja pasarse del total; anular deja el renglón guardado como anulado. Lo puede hacer quien puede cobrar (`pagos` editar: Mesas o Caja).
- **Cerrar** (`CerrarPedidoModal`): con adelanto dice qué va a pasar ("Dejó $30.000 de seña (transferencia). Ahora se cobra lo que resta: $50.000. Al cerrarlo, ese pago entra a la caja de hoy.") y pide medio de pago solo por lo que resta; si estaba todo pago, no pide medio. Si el adelanto supera el total (se achicó el pedido), no deja cerrar hasta corregirlo. Cerrado antes de su día, la venta es de hoy (`created_at` vuelve a ahora).
- **Cancelar** uno con plata adelantada: avisa que hay que devolverla y queda marcado en la Papelera ("Adelantó $X: hay que devolverlo"). El sistema no registra la devolución.
- **Cocina**: muestra «Sale HH:MM» en los pedidos con horario; el cronómetro dice "en 40 min" hasta esa hora; trae también los pedidos cargados otro día con horario para hoy y saca los que son para otro día. La ventana de "hoy" pasó a ser el día de servicio (6 a 6).
- **Sin el SQL 70**: la pestaña avisa que falta y lista igual los pedidos con horario; no aparecen «Programar» ni «Pago adelantado»; cargar, cerrar y Cocina andan como antes.
- **Lo que NO se hizo**: imprimir sola la comanda el día del pedido (no hay tarea programada; se imprime desde el pedido); registrar la devolución de un adelanto; adelantos en mesas; pasar los pedidos programados de la web a este circuito; un tope de pedidos por día.
- **Para avisar**: (a) la plata adelantada figura en la caja el día del cierre, no el día que entró: una transferencia de hace dos semanas va a aparecer en el esperado de transferencias del día del pedido, y el efectivo de una seña está físicamente en el local desde antes (conviene guardarlo aparte); (b) `actualizar_datos_pedido` («Editar datos») sigue autorizando solo a los roles admin, cocina y mozo: un rol armado desde Permisos no puede editar la cabecera de un pedido (es de antes; «Programar» sí le anda).
- Probado con `scripts/e2e/correr-programados.sh`: `verificar:programados`, `pr-sql.sql` (23 rechazos esperados; la fecha del pedido en 15 casos incluida la web por `crear_pedido_web`; adelantos; cierre con caja cerrada y abierta; reabrir sin duplicar; dispositivo viejo; «Programar» en 9 casos; el 70a; el SQL 70 dos veces), `pr-t1-programados` (65 chequeos: agenda, cocina, el caso de Noe, pedido nuevo con seña, anotar y anular, cierre pagado, cierre con seña, cancelar, celular) y `pr-t2-pre` (13, sin el SQL 70). Las otras 15 baterías siguen pasando.

## Últimos cambios (2026-12-21, 2) — Pagos parciales + área «Cuentas a pagar» en el menú
Dos consultas de administración en el Doc ("CONSULTA 21-12" y "CONSULTA 2", contestadas ahí). **SQL-CIERRES 68** (= migración 20261221010000, **va después del 60 y del 61**) + **SQL-CIERRES 69** (= migración 20261221020000) + parche `pagos-parciales-y-cuentas-a-pagar.patch` (trae también el commit del SQL 67: reemplaza a `asignar-pagos-por-permiso.patch`).
- **Pedido 1**: una factura de $674.480,27 (Pesce) cargada como pendiente; le transfirieron $150.000 y la semana siguiente le dan efectivo. Querían que descuente y que al saldarla desaparezca de los pendientes.
- **Diseño (decisión, sin preguntar)**: cada pago parcial es **un egreso pagado común** (entra a caja / caja fuerte / banco / canje, al cash flow y a Finanzas el día en que se pagó) con `pago_parcial_de` = la factura. La factura **sigue pendiente por lo que resta** (`monto` baja; `pagado_parcial` acumula). El último pago no crea otra fila: marca la factura como pagada por lo que restaba. Así ningún reporte suma dos veces y no hubo que tocar el cash flow, el arqueo ni Finanzas.
- **Base (SQL 68)**: columnas `egresos.pago_parcial_de` y `egresos.pagado_parcial`; `kiku_pesos()`; triggers `trg_egresos_00_parcial_guardas` (no se borra una factura con parciales; un parcial es siempre `pagado`, no lleva IVA, no se muda de factura; `pagado_parcial` no se escribe a mano) y `trg_egresos_parcial_sync` (alta / corrección / anulación de un parcial ajusta la factura y deja el motivo en la auditoría); RPC **`pagar_parcial(egreso, monto, medio, fecha, origen, cuenta, notas)`** (usa `registrar_pago` para la parte y `editar_pago` para el último pago: mismos permisos y mismas validaciones que un pago común); redefine `egresos_iva_validar`, `iva_compras_resumen` y `egresos_gasto_fijo_monto` para que miren el total. Arranca con un control: sin el 60 o el 61 avisa y no cambia nada. Verificación: `2 | 2 | t | t | t | 0`.
- **Pantalla**: botón **«Pago parcial»** en cada pendiente de la lista de Pagos y de Finanzas → Proyección de pagos (`PagoParcialModal`: de cuánto era, cuánto se lleva pagado, cuánto resta, los pagos anteriores, «Pagar todo lo que resta»); la factura muestra "resta $X" y "pagado $A de $B"; cada parte lleva la marca «pago parcial» y la última «último pago · factura de $B». El IVA y los productos se cargan una sola vez, en la factura (en un parcial esos campos no aparecen). **Las compras con tarjeta de crédito no ofrecen pago parcial** (se pagan con el resumen). Sin el SQL 68 el botón no aparece y todo sigue como antes. Lógica pura en `src/lib/pagoParcial.js`, llamadas en `src/lib/pagoParcialApi.js`.
- **Pedido 2**: una solapa «Ctas a Pagar» a la izquierda que junte Cuentas corrientes (estaba en Dinero) y Proveedores (estaba en Producto), y sacar Pagos de Dinero para que lo vean solo gerencia y administración.
- **SQL 69**: crea el recurso de menú `pagos` con ruta `/pagos` y lo pone, con `proveedores` y `cuentas_corrientes`, en el grupo **«Cuentas a pagar»** (orden 230 / 235 / 240: entre Dinero y Análisis). **No toca `rol_permisos`**: quién ve cada pantalla sigue saliendo de Personal → Permisos; para que Pagos lo vean solo gerencia y administración hay que destildarlo ahí a los demás roles (la verificación del SQL lista qué roles ven y editan cada una). Trae comentadas las líneas para volver atrás.
- **Pantalla**: `src/pages/Pagos.jsx` (ruta `/pagos`, se cuida sola con `puede('pagos')`) muestra el mismo `PagosPanel` de siempre; el área nueva está en `dominios.js` (ícono HandCoins). **Caja deja de mostrar la pestaña Pagos solo cuando la base tiene el SQL 69** (`pagosTienePantalla`): desplegar el dashboard antes del SQL no cambia nada a la vista, y correr el SQL antes del dashboard deja un ítem de menú que lleva a una ruta que todavía no existe → **correr el 69 después de que Vercel publique**.
- **Consecuencia a avisar**: un rol sin Pagos ya no puede cargar un egreso que sale de la caja del día desde la lista de Pagos. Lo anota en Arqueo → «Registrar movimiento» y administración carga después la factura con origen «Otro efectivo / sin registrar origen» (para no descontarla dos veces).
- **Arnés**: `prep-db.sh` tiene una lista `A_PEDIDO` (hoy, `menu_cuentas_a_pagar`): migraciones que solo se aplican si se las nombra (`prep-db.sh <db> "si,menu_cuentas_a_pagar"`), para que las baterías viejas sigan entrando a Pagos por la pestaña de Caja. `crear-base.sh` saltea las tres migraciones del 21/12 (las aplica `prep-db.sh`).
- Probado con `scripts/e2e/correr-pagos-parciales.sh`: `verificar:parcial`, `pp-sql.sql` (16 rechazos esperados; el SQL 68 corre dos veces; sin el 60 o sin el 61 avisa y no cambia nada), el SQL 69 dos veces + que no toque permisos + que las líneas de vuelta atrás restauren el menú, `pp-t1-pagos-parciales` (55 chequeos, contra una base sin el 69 y otra con el 69: la factura de la consulta, $150.000 por transferencia, después efectivo, corregir, anular, último pago, Proyección, ficha del proveedor, celular), `pp-t2-pre` (10, sin el 68), `mn-t1-menu` (29) y `mn-t2-pre` (9). Las otras 14 baterías siguen pasando.

## Últimos cambios (2026-12-21) — Caja: «Asignar al turno» para quien edita la Caja + Especial Fiestas en la web
Dos pedidos de Noe por audio. **SQL-CIERRES 67** (= migración 20261221000000) + parche `asignar-pagos-por-permiso.patch` (dashboard) + parche `web-especial-fiestas.patch` (web, sin SQL).
- **El reclamo (19/12)**: la caja quedó cerrada toda la noche, los cobros quedaron "sin turno" y al apretar «Asignar todos al turno» el sistema contestaba "Solo un administrador puede asignar pagos a un turno de caja". No podía hacer el arqueo.
- **Causa**: `asignar_pagos_a_turno()` es de junio, de antes de la matriz de permisos, y seguía preguntando `is_admin()` (rol exactamente `admin`). El resto de la Caja ya se rige por «Caja → editar»; la propia tabla `pagos` deja escribir con ese permiso. Quedaba esta función sola pidiendo otra cosa.
- **SQL 67**: puede asignar quien tenga «Caja → editar» (o sea Finanzas), además del admin. Quien no es admin solo hace lo que hace la pantalla: pagos **sin turno** a un turno **abierto o reabierto** (no mueve un pago que ya tiene turno, no toca un turno cerrado; a un reabierto queda en la auditoría como siempre). El admin, igual que antes. Mensajes nuevos: "Tu usuario no puede editar la Caja… Personal → Permisos (Caja → editar)", "Ese turno ya está cerrado…". Revoca `anon`/`public`. **No modifica datos, solo reemplaza la función: se puede correr a cualquier hora.** Verificación: `t | f | <cobros sin turno de los últimos 7 días>`.
- **Con el SQL alcanza**: Noe puede asignar apenas se corre, sin esperar al parche. El parche solo guarda el SQL en el repo, las pruebas y un detalle del dashboard: contra una base sin el 67, a quien edita la Caja le dice "Falta correr el SQL 67 en Supabase; hasta entonces lo puede hacer un usuario admin" en vez del cartel viejo.
- **`minirest.mjs` aprendió a pasar arreglos a una función** (`uuid[]`, `text[]`): los convertía a JSON y Postgres contestaba "malformed array literal". Ninguna batería llamaba todavía a una función con un parámetro de arreglo; ahora mira los tipos de los parámetros y hace lo que hace PostgREST (los `jsonb` siguen yendo como JSON).
- `crear-base.sh` ahora también levanta las migraciones de diciembre (`20261[012]*`).
- Probado con `scripts/e2e/correr-asignar-pagos.sh`: `ap-sql.sql` (6 rechazos esperados: sin permiso ×2, anon, turno cerrado / inexistente / nulo; el SQL corre dos veces), `ap-t1-asignar` (16 chequeos: la encargada ve "3 pagos por $96.000 sin turno", asigna uno, asigna todos, el efectivo esperado pasa de $20.000 a $84.000; quien solo mira la Caja recibe la explicación; el admin como siempre) y `ap-t2-pre` (7 chequeos, base sin el 67). Las 14 baterías, lint 31 y build OK.
- **Especial Fiestas en la web (audio del 21/12)**: Noe no podía subir dos placas ("Fiestas en casa": omakase de 60 y de 100 piezas, 30% OFF en preventa hasta el 23/12, retiro el 24 o el 31) y pidió que se vea "ni bien entra a la web" con un cartel de "Especial"; mandó además el video y el copy del 31 en el salón (sushi y vino libre, $70.000 por persona hasta el 28/12, después $80.000). Va **en el código de la web, no en el dashboard**, porque había que publicarlo en el día: `src/data/fiestas.ts` (textos, precios y fechas), `src/lib/fiestas.ts` (lógica, con tests), `src/components/kiku-v2/FiestasSection.tsx`, `src/pages/Fiestas.tsx`, `src/assets/fiestas/` (dos placas `.webp` y el video recomprimido a 3 MB). Qué se ve: barra fina «Especial Fiestas · … · Ver promos» debajo del header en toda la web, la sección «Fiestas con Kiku» justo después de la portada, la página `/fiestas` y «Fiestas» primero en el menú; cada tarjeta con su botón de WhatsApp y el mensaje ya escrito. **Se apaga solo**: los omakase el 24/12, el precio del 31 cambia el 29/12 y todo desaparece el 1/1 (hora de Argentina). No hay que acordarse de sacarlo; el código queda y se reusa cambiando el archivo de datos.
- **De paso, en la web**: las barras de aviso (la de Fiestas y la del dashboard, `web_config.anuncio_*`) cuelgan del header fijo y tapaban el comienzo de las páginas internas. `NavbarV2` ahora mide cuánto ocupan, lo publica en `--kiku-barras` y agrega ese espacio en las páginas internas (en el home no: la portada va a pantalla completa).
- **Pendiente de confirmar con Noe**: (1) el copy de las 100 piezas dice "retiro el 24" y la placa "el 24 o el 31": se puso lo de la placa; (2) el formulario de reservas de la web sigue tomando reservas comunes para el jueves 24 y el jueves 31 (carta, Kiku Libre): no hay forma de bloquear una fecha desde el dashboard; (3) si quieren que estas promos se carguen desde el dashboard («Promos»), es un trabajo aparte.
- Web probada con 13 tests nuevos (83 en total), `tsc`, build y un recorrido en navegador sobre la web compilada: escritorio y celular, la barra en cada página, ampliar la placa, el video, los tres botones de WhatsApp y las fechas (21/12, 26/12, 29/12 y 1/1).

## Últimos cambios (2026-11-30) — Omakase: días, turnos y horario de la web desde el dashboard
**SQL-CIERRES 66** (= migración 20261130010000, **va después del 65**) + parche `omakase-horario.patch` (dashboard) + parche `web-omakase-horario.patch` (web). Pedido de Manu, el mismo día que lo del Kiku Libre: "ya que está, hacé lo mismo con omakase". Estaba fijo igual: la página `/omakase` ("Viernes y sábado · Hasta 6 personas por reserva"), `FIJAS` del formulario de la web (días [5,6]) y `kiku_experiencia_en_dia` en la base.
- **Configuración → Reservas → recuadro «Omakase»**, debajo del del Kiku Libre y con los mismos controles: días, turnos («En todos los turnos de noche» / «Solo en estos») y un **horario para la web que acá es opcional** (vacío = la página no muestra horario, como hasta ahora). Vista previa: "Viernes y sábado · Hasta 6 personas por reserva · <horario>". Se guardan los dos recuadros con el mismo «Guardar cambios»; cada uno valida lo suyo ("Omakase: elegí al menos un día.").
- **El recuadro pasó a ser genérico**: `src/lib/kikuLibreHorario.js` → `src/lib/experienciasHorario.js` (`EXPERIENCIAS_HORARIO` con una entrada por experiencia: columnas, días de respaldo, número de SQL, si el texto es opcional) y `KikuLibreHorario.jsx` → `ExperienciaHorario.jsx` (atributos `data-exp-*`; el recuadro es `[data-exp-horario="libre|omakase"]`). `ReservasConfig.jsx` dibuja uno por entrada y manda solo las columnas que la base tiene (una base con el 65 y sin el 66 guarda el Kiku Libre sin error).
- **Base (SQL 66)**: `reservas_config.omakase_dias` (arranca {5,6}), `omakase_slots` (vacío = todos los de noche) y `omakase_horario_texto` (arranca vacío); `kiku_experiencia_en_dia` lee los días de las dos experiencias; `kiku_omakase_turnos()` + trigger `trg_reservas_turno_omakase` (reservas de la web / WhatsApp). Empieza con un control: sin el SQL 65 tira "Primero hay que correr el SQL 65" y no cambia nada. **Cambio de comportamiento**: el formulario ofrecía también los turnos de mediodía para el Omakase (viernes 12:30); ya no, ni en la web ni en la base. El cupo de la barra (6 por día) no se toca.
- **Web**: `src/lib/kikuLibreHorario.ts` → `src/lib/experienciasHorario.ts` (`parseOmakaseHorario`, `turnosDeExperiencia`, `diasDeExperiencia`, `renglonOmakase`), hook `useOmakaseHorario()` (consulta aparte, respaldo viernes y sábado), la tarjeta «Omakase» del formulario con los días y turnos del dashboard, y `/omakase` arma el renglón de abajo del precio con lo cargado.
- Probado con `scripts/e2e/correr-kiku-libre.sh` (ahora cubre los dos: `kl-sql.sql` con los casos `o…`, 7 rechazos esperados; `kl-t3-omakase` con 18 chequeos; `kl-t2-pre` sin ningún SQL; `kl-t4-pre66` con el 65 y sin el 66; y que el 66 sin el 65 avise), 7 tests nuevos en la web (70 en total) y la web compilada contra tres bases (con los dos SQL, con el 65 solo y sin ninguno): la página, la tarjeta, las fechas y los turnos coinciden con lo cargado, y una reserva de Omakase hecha desde el formulario entra. Las 13 baterías, lint 31 y build OK.

## Últimos cambios (2026-11-30) — Kiku Libre: días, turnos y horario de la web desde el dashboard
**SQL-CIERRES 65** (= migración 20261130000000) + parche `kiku-libre-horario.patch` (dashboard) + parche `web-kiku-libre-horario.patch` (web). Pedido de Manu (con la captura de Configuración → Reservas): poder cambiar desde el dashboard cuándo se ofrece el Kiku Libre, "en la parte de reservas, separado". Hasta ahora estaba fijo en tres lugares: la página `/sushi-libre` ("Miércoles y Jueves · De 20:00 a 23:40 hs"), el formulario de reservas de la web (`FIJAS`, días [3,4]) y la base (`kiku_experiencia_en_dia`, miércoles y jueves).
- **Configuración → Reservas → recuadro «Kiku Libre»** (`KikuLibreHorario.jsx`, entre los turnos y la anticipación; se guarda con el «Guardar cambios» de la pestaña): **días** en que se ofrece (chips Lun…Dom, al menos uno), **turnos** en los que se puede reservar («En todos los turnos de noche» o «Solo en estos», eligiendo entre los turnos de noche y de orden de llegada de arriba) y el **horario que muestra la web** (texto libre: no se arma solo). Vista previa de lo que va a decir la página y de los turnos que se van a poder elegir. Avisa si un día elegido no tiene la franja Noche prendida. Si se saca un turno de noche, sale también del Kiku Libre.
- **Base (SQL 65)**: `reservas_config.libre_dias` (smallint[], arranca {3,4}), `libre_slots` (text[], vacío = todos los de noche) y `libre_horario_texto`; `kiku_experiencia_en_dia` lee los días de ahí; trigger `trg_reservas_turno_kiku_libre` (solo reservas de la web / WhatsApp): el Kiku Libre tiene que caer en un turno de noche vigente. **Cambio de comportamiento**: antes el formulario ofrecía los turnos de mediodía también para el Kiku Libre (miércoles y jueves a las 12:30); ya no, ni en la web ni en la base. Lo que el local carga a mano desde Reservas no se controla, como siempre.
- **Web**: `useLibreHorario()` (consulta aparte, con respaldo: si la base no tiene las columnas queda miércoles y jueves), la tarjeta «Kiku Libre» del formulario muestra los días del dashboard y solo deja elegir esas fechas y esos turnos, y `/sushi-libre` arma "Disponibilidad" con los días y el texto cargados. De paso, la fecha del formulario se corrige también cuando los días permitidos llegan después de abrirlo (`/reservar?experiencia=…`).
- Sin el SQL: el dashboard muestra el recuadro con el aviso de que falta el SQL 65 y la web sigue como siempre.
- Probado con `scripts/e2e/correr-kiku-libre.sh` (`verificar:kikulibre`, `kl-sql.sql`, `kl-t1-config` con 24 chequeos y `kl-t2-pre`), 12 tests nuevos en la web (63 en total) y la web compilada contra la base de pruebas: cambiando los días en la base, la página y el formulario lo muestran y una reserva hecha desde el formulario entra. De paso: `minirest` hace upsert y arreglos (ver Trampas) y `fz-sql` ya no falla a fin de mes.

## Últimos cambios (2026-11-27) — "No está descontando stock": control de descuento y tres pérdidas silenciosas
**SQL-CIERRES 64** (= migración 20261127000000) + **64a** (diagnóstico, solo lee) + parche `control-descuento-stock.patch`. Aviso del local: "no está descontando stock de bebidas, y de todo en general". Manu corrió el 64a: trigger activo, SQL 48 aplicado, **0 errores en 30 días**; de 196 pedidos entregados 54 bajaron algo; de 968 unidades vendidas, 96 eran de productos conectados; carta 43/126 y delivery 16/148 con vínculo; los 104 vínculos eran todos a recetas (ninguno directo a un ítem de Inventario: «Stock que descuenta» nunca se había usado para las bebidas); 16 bebidas del inventario que ningún producto baja; 5 vínculos a recetas vacías. Lo más vendido sin conectar: Cubierto, Sushi Vino Libre, Agua c/gas, Kiku/Fusión/Exotic 15 pzas, Agua s/gas, Copa Vino Blanco, las Cocas. **No era un bug del descuento: faltaba cargar qué descuenta cada producto, y ninguna pantalla lo mostraba.**
- **Inventario → «Descuento»** (`ControlDescuentoModal`, RPC `stock_control_descuento(desde, hasta)`): ventas de los últimos 7/30/90 días; unidades vendidas, cuántas son de productos conectados y cuántas no, pedidos con error, y cuántos pedidos bajaron algo de verdad (por día). Pestañas: **Sin conectar** (del más vendido al menos, carta y delivery por separado), **Descuentan** (qué baja cada uno, con «Cambiar»), **No llevan stock**, **Inventario sin conectar** (ítems comprados que ninguna venta ni producción baja, por categoría, Bebidas primero) y **Errores**.
- **Conectar sin pasar por Menú**: cada producto sin conectar propone (`sugerenciasDeProducto` en `src/lib/controlDescuento.js`) las recetas de su combo (en porciones: piezas ÷ piezas por unidad), lo que ya tiene el mismo producto en la otra carta («Igual que en Carta»), el combo del gemelo, o lo que se llama igual en Recetas/Inventario («Agua c/gas» ↔ «AGUA CON GAS»; ignora la medida del envase, no confunde con/sin gas ni 12/15 piezas). Un clic lo guarda. «Elegir…» abre el mismo editor de Menú (`VinculosStockSection`, con vista previa: la copa baja 0,2 de la botella). **«No lleva stock»** (cubierto, promos) lo saca de pendientes (tabla `menu_item_sin_stock`, solo etiqueta). Desde Inventario sin conectar: «Lo baja «Sprite lata» · Carta» o elegir el producto. Conectar necesita editar Menú o Recetas; ver, alcanza con Inventario. Lo conectado vale de acá en adelante: lo ya vendido no se descuenta.
- **Tres formas de dejar de descontar sin aviso, arregladas**: (A) borrar un ítem de Inventario borraba en cascada los vínculos de la carta, los renglones de las recetas y su historial: ahora la base no deja borrar uno en uso (trigger `trg_stock_no_borrar_en_uso`) y la pantalla dice quién lo usa (`stock_usos`); además `handleDelete` se tragaba el error. (B) Guardar un producto en Menú podía pisar «Stock que descuenta» con una lista vacía (lectura fallida o todavía cargando) y lo reemplazaba en dos pasos: ver Trampas. (C) Corregir los renglones de un pedido entregado en Caja no tocaba el stock: ver Trampas. De paso, Recetas avisa qué productos dejan de descontar si se borra una receta.
- Lo que NO se hizo (decisión): descontar para atrás lo ya vendido (el stock se cuenta a mano una vez por mes; duplicaría), conectar productos de forma automática por nombre sin que alguien lo confirme, y una herramienta para unificar ítems duplicados de Inventario.
- Probado con `scripts/e2e/correr-descuento-stock.sh`: `verificar:descuento`, `ds-sql.sql` (15 escenarios: mesa, delivery con presentación, web, reabrir, cancelar, corregir renglones, borrar producto/presentación sin devolver stock, borrar ítem en uso, guardar vínculos todo o nada, error anotado, control, combo, gemelo, «no lleva stock», permisos; el SQL corre dos veces) y 78 chequeos de navegador (`ds-t1-control`, `ds-t2-guardas`, `ds-t3-roles`, `ds-t4-pre` sin el SQL 64). Las otras 11 baterías, OK.

## Últimos cambios (2026-11-26) — Inventario: «Exportar Excel» con columnas para el control del mes
**Sin SQL** — parche `inventario-excel.patch`. Pedido de administración (con la captura de Inventario → Bebidas, revisando los vinos): poder bajar el inventario a Excel para controlarlo una vez por mes. Manu eligió que baje lo que está en pantalla y con columnas para anotar lo contado.
- **Botón «Exportar Excel»** en Inventario (al lado de Faltantes): baja la pestaña activa (Materia prima / Intermedia / Servicio) con la categoría, el filtro de estado (las tarjetas de arriba), el buscador y el orden de pantalla. Arriba dice qué es ("Materia prima · Bebidas · búsqueda «perdices»"), cuándo se exportó, cuántos productos y el valor del stock.
- **Columnas**: Producto, Tipo, Categoría, Proveedor / receta, Unidad, Stock (sistema), Mínimo, Estado, Precio/u, Valor del stock (stock × precio), Último movimiento, **Contado** (vacía), **Diferencia** (`=SI(Contado="";"";Contado−Stock)`), **Diferencia en $** y Notas; fila TOTAL con fórmulas y filtro en los títulos. Archivo `kiku-sushi_inventario_materia-prima_bebidas_AAAA-MM-DD.xlsx`.
- De paso: las constantes del inventario pasaron a `src/lib/stockEstado.js` (ver Trampas).
- Probado con `verificar:inventario` y `st-t5-excel.mjs` (14 chequeos, dentro de `correr-stock-compras.sh`); LibreOffice recalcula bien las diferencias.

## Últimos cambios (2026-11-25) — Ficha del empleado: nacimiento, domicilio y carnet de manipulación con aviso
**SQL-CIERRES 63** (= migración 20261125000000) + parche `ficha-empleado-carnet.patch`. Pedido de administración (captura de "Editar empleado"): agregar fecha de nacimiento, domicilio actual y el carnet de manipulación de alimentos, que vence: avisar un mes antes para renovarlo. Manu eligió el aviso en Inicio y Personal (no en la campanita) y, del carnet, número y vencimiento (sin foto).
- **Editar empleado**: "Fecha de nacimiento" (muestra la edad; no futura ni de menos de 14 años) y "Domicilio actual"; recuadro "Carnet de manipulación de alimentos" con Número (opcional) y Vence, y debajo el estado ("Vigente hasta…", "Vence el … (faltan N días). Hay que renovarlo…", "Venció el …").
- **Aviso**: desde 30 días antes y una vez vencido, solo empleados activos. En Personal → Empleados, recuadro "Carnet de manipulación de alimentos · N para renovar" (el vencido primero) con «Cargar la fecha nueva», etiqueta en cada fila y una nota con cuántos activos no tienen el vencimiento cargado. En Inicio (para quien ve Personal) y arriba de las otras pestañas de Personal, el mismo aviso con «Ver en Personal / Ver en Empleados». `?seccion=empleados` abre esa pestaña.
- **SQL 63**: columnas `fecha_nacimiento`, `domicilio`, `carnet_manipulacion_numero`, `carnet_manipulacion_vence` en `empleados`, con reglas de largo y fecha; índice para el aviso. Mismo RLS que la ficha: quien ve Personal, y cada empleado la suya (solo lectura). Verificación: `4 | 3`.
- Los datos que hoy están en Notas (nacimiento, domicilio) no se pasan solos: se cargan a mano en los campos nuevos y se borran de Notas.
- Probado con `scripts/e2e/correr-legajo.sh` (lógica + batería SQL con 4 rechazos + 21 y 7 chequeos en navegador, con y sin el SQL 63); `correr-fichaje.sh` y `correr-cuentas-corrientes.sh` siguen pasando.

## Últimos cambios (2026-11-23) — Fichar sin el QR (cámara rota): con la ubicación
**SQL-CIERRES 62** (= migración 20261123000000) + parche `fichar-sin-qr.patch`. Pedido de Manu: un empleado con la cámara rota no pudo fichar; pidió "algún link". Eligió el botón con GPS (no un link fijo que se pueda reenviar) y que las marcas queden etiquetadas «sin QR» (cuentan normal, sin aprobación).
- **Pantalla Fichar**: «No puedo escanear el QR» (debajo de "Escaneá el QR del local") arma la misma confirmación ENTRADA/SALIDA con un aviso "Sin QR: tu ubicación tiene que dar que estás en el local". La base busca el punto activo con geocerca más cercano y exige estar dentro de su radio (+ hasta 60 m de precisión, como con el QR). Lejos: "Estás a ~X m del local… Para fichar sin el QR tenés que estar en el local" y botón «Volver a intentar sin QR». Las marcas dicen «sin QR» en la lista de la jornada y el mensaje "Entrada registrada (sin QR)". Una salida sin QR se puede corregir igual que una por QR. Sin geocerca configurada (o sin el SQL 62) no hay botón: dice "Avisale al encargado para que cargue tu marca".
- **Personal → Fichajes**: «sin QR» en la fila del turno (Turnos) y en cada marca (Marcas sueltas), con la distancia. **QR del local**: el texto explica el fichaje sin QR y que sin geocerca no se puede.
- **SQL 62**: `fichajes.origen` admite `sin_qr`; `fichar()` con token null = sin QR (con token, igual que antes); `fichar_sin_qr_disponible()`. No toca datos; la verificación da `t | t | t` (la tercera es "hay un punto con geocerca": si da `f`, configurar la ubicación en QR del local).
- Probado con `scripts/e2e/correr-fichaje.sh`: batería SQL (8 rechazos esperados) + 24 + 6 chequeos en navegador con celular (con y sin el SQL 62).

## Últimos cambios (2026-11-18, 3) — IVA de las compras (crédito fiscal) y gastos fijos en los meses que vienen del Cash flow
**SQL-CIERRES 61** (= migración 20261118010000) + parche `iva-compras-y-cashflow.patch` (va DESPUÉS de `tarjeta-credito.patch`). Dos pedidos de administración en el Google Doc (CONSULTA 18-11, pestaña "Pedidos por sector"): "no veo en los meses siguientes los gastos fijos que ya fui cargando (alquiler, impuestos)" y "agregar IVA CRÉDITO FISCAL: una línea de IVA 21 % o 10,5 % al cargar la factura de los proveedores". Manu pidió las dos.
- **Cash flow (sin SQL)**: los meses que vienen suman los gastos fijos activos aunque su pendiente todavía no exista (se crean el día 1), en la fila de su grupo (Alquiler → Local y servicios, Autónomos → Impuestos y tasas…). Fila nueva "Gastos fijos de los meses que vienen" (cuánto de cada mes es de gastos fijos), "fijos $X" en el detalle de la celda y en el modal de la celda una lista "Gastos fijos (se crean el día 1)" con su vencimiento. Respeta el primer mes de cada uno y los pausados no cuentan. El Excel del cash flow trae la fila también.
- **IVA de la factura (SQL 61)**: en Registrar pago (y al corregir con el lápiz) aparece «Cargar el IVA de la factura»: alícuota 21 % / 10,5 % / 27 % / Varias, el IVA se calcula del monto (total − total/1,21) o se escribe a mano (con Varias, la suma de los renglones de IVA), y la fecha de la factura (por defecto la del pago; el IVA cuenta en ese mes). Muestra "Sin IVA (neto y otros) · IVA". No aparece con Sueldos. Se puede sacar ("Sacar el IVA"). En Pagos la fila lleva "IVA $X". El historial del pago registra los cambios.
- **Finanzas → Resumen**: recuadro "IVA de las compras" debajo del de las ventas: facturas de proveedores del período (por fecha de la factura), IVA a favor (por alícuota) y **saldo estimado** = IVA ventas − IVA compras (a pagar o a favor), aclarando que no incluye percepciones, retenciones ni saldos anteriores.
- **Excel del contador** (Caja → Exportar Excel): hoja nueva "IVA compras" (fecha de la factura, proveedor, CUIT, comprobante, alícuota, sin IVA, IVA, total, estado + TOTAL) y bloque "IVA DE LAS COMPRAS" en el Resumen con el saldo estimado.
- **Sin el SQL 61** el dashboard nuevo anda igual: no aparecen la sección, el recuadro ni la hoja. Los pagos viejos quedan sin IVA (se puede cargar con el lápiz). El SQL agrega columnas a `egresos`: correrlo **de día, antes del servicio**.
- **De paso, un arreglo en Caja**: al cambiar las fechas rápido, una lectura vieja de pedidos (más lenta) podía pisar a la nueva y dejar los Totales de otro rango. `useFacturacion` ahora guarda solo la última lectura. Lo destapó `iva-t1-caja` (fallaba a veces).
- Probado con `scripts/e2e/correr-iva-compras.sh` (batería SQL con 12 rechazos esperados, 40 + 10 chequeos en navegador con y sin el SQL) y `gf-t3-cashflow.mjs` dentro de `correr-gastos-fijos.sh` (14 chequeos); las otras ocho baterías siguen pasando (en `iva-t2-finanzas.mjs` el chequeo del orden de los recuadros acepta el de compras en el medio).

## Últimos cambios (2026-11-18, 2) — Gastos con tarjeta de crédito: aparte en Proyección y "Pagar el resumen"
**Sin SQL** — parche `tarjeta-credito.patch`. Consulta de administración (CONSULTA 18-11, con captura de Proyección): lo que se paga con la tarjeta (Meta, la póliza del local) se debita de la tarjeta y la plata sale recién al pagar el resumen; ¿se carga pagado o pendiente? Y pidió ver aparte lo de la tarjeta en Proyección, porque la póliza (ya debitada) le figuraba como deuda vencida. Manu eligió "pendiente hasta pagar el resumen".
- **Cómo se carga**: cada compra con la tarjeta, en su categoría real, medio **Tarjeta crédito** y estado **Pendiente** (vencimiento: el del resumen si se sabe, o el día del cargo). Registrar pago lo explica al elegir "Tarjeta crédito" (con Pagado sugiere dejarlo pendiente; con Pendiente dice dónde queda). En Pagos la fila dice "pendiente · en la tarjeta, se paga con el resumen". Un gasto fijo con medio previsto "Tarjeta crédito" genera sus pendientes igual.
- **Proyección de pagos**: los pendientes con tarjeta salen de Deuda y Proyección y van a la sección **Tarjeta de crédito · se pagan con el resumen** ("en la tarjeta desde el dd/mm", sin "venció"), con un tercer recuadro de total.
- **Pagar el resumen** (quien edita Finanzas o Pagos): se tilda lo que vino en el resumen (arranca todo tildado), fecha del pago (no futura) y, opcional, el total del resumen para comparar ("coincide" / "faltan $X: intereses o algo sin cargar" / "sobra: destildá"). Cada uno queda pagado con esa fecha, sin caja ni banco, y desde ahí cuenta en "Salió" y en el cash flow.
- Probado con `scripts/e2e/correr-tarjeta.sh` (23 chequeos en navegador) + `verificar:tarjeta`; las otras siete baterías siguen pasando (en `st-capturas.mjs` se ajustó un selector que chocaba con el aviso).

## Últimos cambios (2026-11-18) — Gastos fijos: se cargan una vez y el pendiente de cada mes se crea solo
**SQL-CIERRES 60** (= migración 20261118000000) + parche `gastos-fijos.patch`. Pedido de administración (por Manu, con la captura del F931): "es un gasto recurrente y tengo varios más; ¿hay que cargarlos uno por uno o se puede cargar una vez con el día en que vence?" (autónomos el 5, alquiler el 10). Manu eligió que se creen solos.
- **Gastos fijos**: botón nuevo en Caja → Pagos y en Finanzas → Proyección de pagos. Cada uno tiene descripción, categoría (todas menos Sueldos), monto, día del mes en que vence, medio previsto (sin canje), proveedor, notas y primer mes (este o el que viene; se propone el que viene si el día ya pasó). Se puede corregir (vale para los meses que vienen), pausar/reanudar (al reanudar no crea los meses pausados) y borrar (los pagos que ya creó quedan). Lista con "próximo: dd/mm" y el total por mes.
- **El pendiente de cada mes se crea solo**: `generar_gastos_fijos()` crea, para cada gasto fijo activo, el pendiente de cada mes que falte desde su primer mes hasta el actual (tope 12 para atrás): "Alquiler · noviembre 2026", vence el día pedido o el último del mes (31 → 30 en noviembre), con el proveedor y las notas, `recurrente = true`, `gasto_fijo_id`. Lo llama el dashboard antes de leer Pagos o Finanzas (ver Trampas). En Pagos y en Proyección esos pagos llevan la marca "fijo".
- **"Se repite todos los meses" en Registrar pago** (y en Nueva proyección): al tildarla pide el día (sale del vencimiento o de la fecha) y el nombre para los próximos meses (la descripción sin el mes: "F931 NV NOVIEMBRE26" → "F931 NV"). Ese pago queda como el de su mes (el del vencimiento si es pendiente) y el sistema arranca desde el siguiente. No aparece con Sueldos, canje ni con productos de la boleta. Si el pago se guarda pero el gasto fijo falla, lo dice y no pierde el pago.
- **El monto se actualiza solo**: cuando se paga el mes más nuevo de un gasto fijo, su monto pasa a ser el de los meses que vienen (trigger `trg_egresos_gasto_fijo_monto`). Un mes viejo pagado tarde no pisa a uno más nuevo ya pagado; el canje no cuenta.
- **De paso**: al marcar pagado un pendiente (lápiz en Pagos o en Proyección), la fecha pasa a hoy si nadie la tocó; el historial de un pago muestra "gasto fijo: no → sí" con el motivo "Se guardó como gasto fijo".
- **Sin el SQL 60** el dashboard nuevo anda igual: no aparecen ni el botón ni la casilla. El SQL agrega una columna a `egresos`: correrlo **de día, antes del servicio**.
- Probado con `scripts/e2e/correr-gastos-fijos.sh`: batería SQL (18 rechazos esperados) + 50 chequeos en navegador (F931 de la captura, alta/pausa/corrección/borrado, generación al abrir Pagos sin duplicar, pago con otro monto, Proyección, solo lectura, celular, base sin el SQL 60). Las otras seis baterías siguen pasando.

## Últimos cambios (2026-11-17) — Consultas de administración (Yamile): pagar con canje, "Disponible hoy" con los bancos y margen sin IVA
**SQL-CIERRES 59** (= migración 20261117000000) + parche `canje-disponible-margen.patch`. Yamile mandó tres consultas por Manu (quedaron con su respuesta al final de la pestaña "Pedidos por sector" del Google Doc). Manu pidió armar las tres mejoras:
- **Consulta 1 — ¿el precio unitario de la boleta va con IVA?** No: va **sin IVA**, como figura en cada renglón de una Factura A, y en la unidad de Inventario; el IVA queda en la diferencia con el monto del pago (casilla "La diferencia son impuestos, envío o descuentos"). Ese precio pasa a ser el costo del producto (`stock.precio_unitario`). Ahora la sección "Productos de la boleta" lo dice arriba y, cuando la diferencia es justo el 21 % de los productos, lo reconoce ("es el IVA de la factura"). Excepción: una factura que no discrimina IVA (B o C) se carga con el precio final. El campo **Monto** de Registrar pago acepta "16.644,03" además de "16644.03" y muestra el eco "Se registra por $16.644,03"; si se tipea "16.644" avisa que un punto solo es decimal.
- **Margen sin IVA** (hallazgo al revisar la consulta 1): Recetas comparaba el costo (sin IVA) contra el precio de carta (con IVA), así que todos los márgenes se veían mejor de lo que son: un plato con 30 % de costo mostraba 70 % y es 63,7 %. Ahora `margenSinIva()` (`src/lib/margen.js`) compara contra el precio de carta ÷ 1,21 en Recetas, Bebidas y reventa, Combos y las dos fichas, que muestran además "sin IVA $X" al lado del precio. La columna pasó a llamarse "Margen sin IVA" y el aviso de margen bajo (< 30 %) usa ese número: **al aplicar el parche los márgenes bajan varios puntos y algunos platos pasan a rojo**; no es un error.
- **Consulta 2 — pagar una factura con canje** (dos facturas de vinos pendientes que Noe canjeó por una cata). Medio de pago nuevo **Canje (no sale plata)** en Registrar pago y en el editor de Finanzas: la factura queda **pagada**, sin caja ni cuenta de origen, y **no cuenta como plata que salió**: fuera de "Salió" y del resultado en Finanzas → Resumen (lo muestra aparte: "aparte, $X con canje"), del cash flow, del arqueo y de los totales del Excel (que lo lista en una fila propia "Pagado con canje… no suma al total"). En Caja → Pagos lleva la etiqueta "sin plata" y el total dice "· con canje: $X"; Totales suma el renglón "↳ Pagado con canje"; la ficha del proveedor muestra "Canje $X". Un canje no puede quedar pendiente. Si la factura tenía productos, el stock y el costo siguen igual (la mercadería entró). El otro lado del canje (lo que consume la bodega en el local) se sigue llevando en Dinero → Cuentas corrientes; no se vinculan solos.
- **Consulta 3 — "tengo $500.000 en el Galicia y no lo veo en el sistema"**. El sistema no llevaba saldo de bancos, y "Cobrado − pagado" de Caja → Totales no es un saldo (es lo cobrado menos lo pagado del período elegido). Nuevo recuadro **Disponible hoy** en Finanzas → Resumen: Caja del día (efectivo esperado del turno abierto, o lo que quedó en el cajón del último cierre) + Caja fuerte + cada cuenta del negocio (Configuración → Negocio) con el **saldo que carga administración a mano** mirando el home banking (botón Cargar saldo / Actualizar: saldo, fecha y nota; acepta "500.000" y negativos). Guarda historial (quién y cuándo), marca el saldo de más de una semana y avisa si después de ese saldo salieron transferencias de esa cuenta. El total dice "Total cargado · Sin contar X" si a alguna cuenta le falta saldo o el rol no ve Caja o Caja fuerte. Lo carga quien tiene Finanzas con edición. Base: tabla `cuentas_negocio_saldos` (solo lectura por la API) + `cuenta_negocio_informar_saldo()` + `cuentas_negocio_saldos_vigentes()`.
- **Sin el SQL 59** el dashboard nuevo anda igual: elegir "Canje" avisa "falta correr el SQL 59" y no guarda nada, y "Disponible hoy" muestra solo la caja y la caja fuerte. El SQL cambia un check de `egresos` y reemplaza `cashflow_mensual`: correrlo **de día, antes del servicio**.
- De paso: Caja → Totales y el Excel no se actualizaban al registrar, corregir o anular un pago desde la pestaña Pagos (había que recargar); ahora sí.
- Probado con `scripts/e2e/correr-finanzas.sh`: batería SQL (19 rechazos esperados) + 116 chequeos en navegador (canje desde Caja y desde Finanzas, corrección de un pago en efectivo a canje, cash flow, Excel, proveedor, Disponible con y sin permisos, celular, saldo viejo, márgenes, boleta, base sin el SQL 59). Las otras cinco baterías siguen pasando (en `iva-t2` se actualizó el chequeo del orden de los recuadros).

## Últimos cambios (2026-11-16) — Pedidos de administración (Yamile): "no se factura", N° de comprobante, facturas por proveedor, cierre de caja
**SQL-CIERRES 58** (= migración 20261116000000) + parche `administracion-pedidos.patch`. Yamile (administración, desde el 13/11) dejó preguntas y pedidos en la pestaña "Pedidos por sector" del manual, que ahora vive en Google Docs (https://docs.google.com/document/d/1G9MZaK7mSneHUV4cqbtZH78NkTGi20Yy4yViDgS8LUE). Lo que era de código:
- **Marca "No se factura"** (decisión de Manu: hacerla). Tenían 16 pedidos en Pendientes de facturación que no van a facturar y la lista mezclaba eso con lo que falta de verdad. En Caja → cada orden sin factura: botón **No se factura** → pide motivo (chips: Canje / cuenta corriente, Invitación de la casa, Consumo interno, Pedido de prueba, o texto libre; recuerda el último). El pedido pasa a la lista nueva **No se facturan**; desde ahí "Volver a pendientes" o facturar igual. **No cambia ningún total**: sigue contando en Vendido y en No facturado (pantalla y Excel); Totales suma una fila "Marcado «no se factura»". Si después se factura, la factura manda y la marca se ignora. Base: tabla `pedidos_sin_factura` (una fila por pedido: motivo, quién, cuándo; FK a `pedidos` con cascade; solo lectura por la API) + `pedido_marcar_sin_factura(pedido, motivo)` / `pedido_desmarcar_sin_factura(pedido)`. A propósito NO se agregó una columna a `pedidos` (tiene una docena de triggers) ni un marcado masivo. Permiso: Caja con edición o Finanzas. Sin el SQL 58 el botón y la lista no aparecen.
- **Pagos: N° de comprobante a la vista** en cada línea ("Comp. A 0003-00012345") y en el buscador (antes había que abrir el lápiz). También en Finanzas → Resumen → Historial de pagos.
- **Proveedores → ficha → "Facturas y pagos"**: todo lo cargado a ese proveedor (fecha, N° de comprobante, descripción, medio o "pendiente · vence", monto) con el total pagado, pendiente y vencido. Solo lectura; lo ve quien tiene Pagos o Finanzas (`egresos` no es legible para otros roles).
- **Cierre de caja**: al confirmar, si hay medios con plata esperada y el "contado" vacío, lo avisa con el faltante falso que va a quedar; botón **Usar lo esperado** para transferencia y tarjetas (el efectivo se cuenta siempre a mano). **Guardar en caja fuerte**: muestra el monto con separador de miles y, si supera el efectivo que hay en la caja, frena y pide "Guardar igual". También el eco del monto en Caja fuerte → Agregar dinero.
- **Nuevo usuario**: el campo propone `nombreapellido@kikusushi.com.ar` y explica la regla (nombre y apellido, sin apodos; la casilla no hace falta que exista). No hay acción para cambiarle el mail a un usuario existente: se crea uno nuevo y se borra el viejo. Si lo piden, es sumar `action: "email"` en `admin-usuarios` (`auth.admin.updateUserById`) y un botón en Usuarios.
- **Lo que fue respuesta, sin código**: facturar es una decisión de quien cobra (Facturar + ticket / Ticket no fiscal / No imprimir) y al tocar Facturar el sistema la emite en ARCA en el momento; los canjes bajan el stock igual que cualquier venta (el stock baja cuando el pedido pasa a entregado, no mira el medio de pago); "fondo" = el efectivo que se deja en el cajón para dar cambio, el resto va a la caja fuerte, y la caja no distingue plata facturada de no facturada; "Tarjeta de crédito" ya existe como medio de pago y **no** se agregó como categoría (decisión de Manu: que elija Yamile) porque cargar el pago del resumen además de cada compra cuenta el gasto dos veces.
- **Cierres mal cerrados que mandó Yamile** (16/10 y 09/11): contado en $0 en todos los medios y, en el del 16/10, un retiro a caja fuerte de $11.600.000 (casi seguro $1.160.000). Camino para corregir, probado de punta a punta en `adm-t3-cierre.mjs`: Historial de cierres → Reabrir turno → editar el movimiento → volver a cerrar con lo contado → Caja fuerte → Corrección (faltante) por la diferencia.
- Probado con `scripts/e2e/correr-administracion.sh`: batería SQL (16 resultados, 14 rechazos esperados: validaciones, factura vigente, escritura directa, roles, anon) + 78 chequeos en navegador (marcar / desmarcar / facturar después, celular, comprobante y buscador, facturas por proveedor, rol sin Pagos, freno de caja fuerte, cierre sin cargar, reabrir y corregir, base sin el SQL 58). Las otras cuatro baterías siguen pasando.

## Últimos cambios (2026-11-13, 2) — IVA de las ventas: cuánto va a ARCA y cuánto es del negocio
**SQL-CIERRES 57** (= migración 20261115000000; `57a` es un diagnóstico opcional de solo lectura) + parche `iva-ventas.patch`. Pedido de Manu: "no está discriminado el IVA 21% en las facturas, no pueden tener control de lo que va para ARCA y lo que es de Kiku". Aclaró que hablaba de **las facturas que emite Kiku** (ventas); el IVA de las compras a proveedores quedó afuera (ver PRÓXIMA SESIÓN).
- **Lo que se encontró**: el dato ya estaba. Cada factura y nota de crédito guarda `importe_neto`, `importe_iva` e `importe_total` (los mismos que van a ARCA, `splitTax` en `fiscal.js`), y el ticket y el PDF ya lo imprimen (A: neto gravado + IVA; B: "IVA contenido", Ley 27.743). Lo que faltaba era verlo **sumado** en los controles: Caja, el Excel de los contadores y Finanzas solo mostraban totales con IVA adentro.
- **Caja → Totales**: debajo de "Neto facturado" dos filas, **IVA 21% (va a ARCA)** y **Sin IVA (queda en el negocio)**. Salen de las mismas facturas y notas de crédito que "Neto facturado", así que las dos suman ese número. Además, **cada orden facturada** muestra su IVA y su parte sin IVA debajo del total (ya restadas sus notas de crédito; no aparece si la factura quedó anulada o es C).
- **Excel de los contadores**: hoja nueva **"IVA ventas"** (después de Cobros), una fila por factura y por nota de crédito **emitida** en el período: fecha de emisión, comprobante, número, cliente, documento, condición IVA, neto gravado, IVA, total, CAE, pedido y observación. Las notas de crédito van en negativo y la última fila es el TOTAL. En la hoja Resumen, bloque **"IVA DE LAS VENTAS"** con facturas, notas de crédito, total, neto gravado e IVA. Los comprobantes se piden de a páginas (no los corta el tope de 1000 filas).
- **Finanzas → Resumen**: recuadro **"IVA de las ventas"** debajo de los cuatro números: Facturado · IVA (va a ARCA) · Sin IVA (queda en el negocio), con una barra de proporción. Lo suma la base con `iva_ventas_resumen(desde, hasta)`: el rol finanzas no lee `comprobantes_fiscales`, y un mes de facturas pasa las 1000 filas de la API. **Sin el SQL 57 el recuadro no aparece** (Caja y el Excel no dependen de él).
- **A propósito NO se muestra un "quedó sin IVA" de todo el negocio** ni se resta el IVA de "Entró": lo que se paga a ARCA es este IVA menos el IVA de las compras, que el sistema hoy no guarda. Las tres pantallas lo dicen ("lo calcula el contador").
- **Reglas** (iguales en `ivaVentas.js` y en la función): facturas y notas de débito cuentan en estado `autorizado` y `anulado` (la anulada lo está por una nota de crédito, que es la que resta); notas de crédito solo `autorizado`; rechazadas, con error y pendientes no cuentan. Un comprobante A o B sin desglose guardado (neto e IVA en cero) se calcula con `facturacion_config.alicuota_iva` y se avisa; uno C va todo a neto. La alícuota no está escrita a mano en ningún lado: si cambia la ley, cambia la configuración.
- **Caja**: aviso nuevo en Totales cuando la cantidad de pedidos cargados es múltiplo exacto de 1000 (tope de la API): los totales pueden quedar cortos, y manda a Finanzas o al Excel para el IVA completo. Ver "Trampas".
- Base: `iva_ventas_resumen(p_desde date, p_hasta date)` → una fila por letra y clase (`factura` / `nota_credito` / `nota_debito`) con cantidad, neto, IVA, total (en positivo) y `estimados`. `security definer`, solo lectura; permiso: Finanzas ver, o quien ya lee los comprobantes (Caja). No agrega tablas, columnas ni índices.
- Front: `src/lib/ivaVentas.js` (lógica pura, `npm run verificar:iva`), `src/lib/ivaVentasApi.js` (RPC + lectura paginada), `components/finanzas/IvaVentasResumen.jsx`; cambios en `Caja.jsx`, `reporteContable.js` y `ResumenFinanzas.jsx`.
- Probado con `scripts/e2e/correr-iva.sh`: batería SQL (por fecha de emisión, notas de crédito, sin desglose, Factura C, permisos, anon) + 73 chequeos en navegador contra Postgres real con el tope de 1000 filas activado (`MAX_ROWS=1000` en `minirest.mjs`) y un día de 1200 facturas: Caja, cada orden, Excel completo, Finanzas como rol finanzas, celular, tema claro y base sin el SQL 57. Las baterías de cuentas corrientes, cash flow y stock siguen pasando.
- **Para comparar con ARCA**: el `57a` da neto, IVA y total del mes en curso y del anterior por fecha de emisión (lo mismo que muestra el dashboard) para cotejar con "Mis Comprobantes"; también cuenta comprobantes sin desglose y facturas emitidas otro día que el pedido.

## Últimos cambios (2026-11-13) — Stock etapa 1: la boleta con sus productos, quién movió el stock y faltantes
**SQL-CIERRES 56** (= migración 20261114000000; `56a` es un diagnóstico opcional de solo lectura) + parche `stock-compras.patch`. Es la **etapa 1 (sin IA)** de lo que pidió el dueño por audio sobre stock y proveedores; la etapa 2 (foto de la boleta leída con IA) quedó para después.
- **Problema**: pagar a un proveedor (Caja → Pagos) y meter la mercadería (Inventario → Entrada) eran dos cargas sueltas, sin nada que las uniera; los precios de costo quedaban viejos; no se sabía quién había hecho cada movimiento manual; no había forma de ver cuánto faltó.
- **Registrar pago → "Cargar los productos de la boleta"** (categorías Mercadería y Proveedores; no en Sueldos ni en modo proyección): al elegir el proveedor aparecen sus productos habituales con el último precio; se completa la cantidad de lo que vino y se corrige el precio si cambió; "Agregar otro producto" busca en toda la materia prima. El total de productos tiene que coincidir con el monto del pago (tolerancia $1): hay un botón "Usar $X como monto" y un tilde "La diferencia son impuestos, envío o descuentos". Al guardar, **todo o nada**: el pago, su reflejo en la caja y las entradas de stock.
- **Qué hace la base al guardar**: cada renglón entra al stock (`stock_movimientos` tipo `entrada`, `origen = 'compra'`, `egreso_id`), y el precio de costo del producto pasa a ser el de la compra **más nueva por fecha de boleta** (cargar hoy una boleta vieja no pisa un precio más reciente). **Corregir** el pago ajusta solo la diferencia ("Corrección de compra"); **sacar** un producto o **anular** el pago devuelve el stock ("Compra anulada") y el precio vuelve al de la compra anterior (o al que tenía antes: `compra_items.precio_anterior`). Un pago **pendiente** con productos mete la mercadería igual (llegó, se paga después).
- **No hay carga inicial**: los "habituales" de un proveedor son lo que ya se le compró (`compra_items` ⨝ `egresos.proveedor_id`) más los productos que en Inventario lo tienen escrito en el campo Proveedor (texto, comparado sin mayúsculas). No hay tabla de catálogo por proveedor a mantener.
- **Quién**: `stock_movimientos` suma `usuario_id`, `usuario_nombre`, `egreso_id`, `origen`, `costo_unitario`. Un **trigger BEFORE INSERT** (`stock_movimientos_completar`) los completa en cualquier alta — venta, producción, conteo, movimiento manual — **sin tocar ninguna de las funciones que ya existían**. El nombre es el del empleado vinculado al usuario o, si no tiene, la parte del mail antes de la arroba (`nombre_usuario_actual()`). Se ve en Inventario → historial del producto y en el detalle del reporte. Los movimientos anteriores quedan sin nombre.
- **Inventario → botón "Faltantes"**: por producto y período (últimos 7 días / este mes / mes pasado / fechas a elección), había · entró · salió · merma · faltó o sobró en los conteos · en pesos · quedó; cuatro tarjetas con los totales; detalle por producto con cada conteo (debía haber X, se contó Y, quién); Excel. Lo calcula `stock_faltantes(desde, hasta)` **en la base** (delta = `stock_despues − stock_antes` de cada movimiento, valuado a `costo_unitario` del momento o al precio de hoy si el movimiento es viejo). "Quedó" = stock de hoy menos lo que se movió después del período, y "había" = quedó menos la variación del período: no se leen del primer y último movimiento porque varios movimientos de una misma transacción comparten `created_at` y el orden entre ellos no está definido. Elaborados sin precio figuran en unidades y no suman pesos.
- **Otros**: Pagos marca "N productos al stock" en cada pago y avisa al anular; Proveedores (ficha desplegada) muestra "Qué se le compra" con última cantidad, precio y fecha; la "Entrada" a mano de Inventario sigue existiendo y aclara que las boletas van por Pagos.
- Base: tabla `compra_items` (FK a `egresos` on delete cascade; `stock_id` on delete set null + `nombre` guardado; **solo lectura por la API**, se escribe por las funciones), triggers `compra_items_antes` / `compra_items_sync_stock`, RPCs `compra_guardar_items(egreso, items, permitir_diferencia)`, `registrar_compra(pago jsonb, items, …)`, `editar_compra(egreso, pago jsonb, items, motivo, …)`, `compra_productos(proveedor)`, `stock_faltantes(desde, hasta)`. `registrar_compra` / `editar_compra` **envuelven** a `registrar_pago` / `editar_pago` sin modificarlos (los llaman con EXECUTE y eligen la firma con o sin `p_cuenta_id` según lo que tenga la base).
- Permisos: cargar productos = `pagos` editar (o finanzas). El reporte = quien ve Inventario o Finanzas. `compra_productos` = pagos, stock, proveedores o finanzas. **Ojo con la matriz**: Pagos vive dentro de Caja, así que un rol con `pagos` pero sin `caja` no llega a la pantalla (pasa con el rol finanzas de fábrica). Para la persona de administración conviene un rol con Caja, Pagos, Finanzas, Inventario, Proveedores y Personal.
- El front tolera que el SQL no esté corrido (no ofrece cargar productos, Inventario reintenta sin las columnas nuevas, el reporte avisa) y el SQL tolera el front viejo.
- Lógica pura en `src/lib/compras.js` (`npm run verificar:compras`), lecturas y escrituras en `comprasApi.js`, UI en `components/pagos/ProductosBoleta.jsx`, `components/stock/FaltantesModal.jsx`, `components/pagos/ComprasDelProveedor.jsx`.
- Probado con `scripts/e2e/correr-stock-compras.sh`: batería SQL (19 escenarios: todo o nada con la caja, precios, anulación en cascada, RLS, zona horaria, base sin el parámetro de cuenta) + 91 chequeos en navegador contra Postgres real (alta, corrección, anulación, habituales, roles, modo proyección, Excel, celular, base sin el SQL 56).
- **Manual para administración**: doc vivo "Manual del dashboard de Kiku Sushi" (Claude Docs, https://claude.ai/artifact/JKBhbmPBobWS87H9evSabi). Describe el flujo con este parche aplicado: si algo de stock/pagos/proveedores cambia, actualizarlo.
- **Limitaciones conocidas**: (1) el reporte parte de lo que el sistema cree que hay; si un producto nunca se contó o tiene stock negativo, el primer conteo va a mostrar una diferencia grande que es arrastre, no robo — conviene un conteo general el día que se empieza a usar. (2) Los elaborados (intermedia / servicio) no tienen precio de costo en `stock`, así que sus faltantes no suman pesos. (3) El precio de la boleta se carga por la unidad del producto en Inventario (kg, u): si el proveedor factura por caja o bolsa hay que convertir a mano. (4) `provision/esquema_base.sql` no trae `registrar_movimiento_stock` (está en producción por el SQL 24): volver a correr el workflow `dump-esquema` para que una instancia nueva lo tenga.

## Últimos cambios (2026-11-12, 2) — Cash flow mensual con estimados (Finanzas → Cash flow)
**SQL-CIERRES 55** (= migración 20261113000000; `55a` es un diagnóstico opcional de solo lectura) + parche `cashflow-mensual.patch`. Es una **primera versión para mostrarle a administración**: Manu la presenta y después se ajusta.
- Pedido (audio de la dueña + captura del Excel de la chica nueva de administración): un cash flow por mes "como un Excel", para ver qué hay que pagar cada mes y proyectar los siguientes. Se eligió la opción 2 de tres: tabla mensual + estimados editables (sin proyección automática).
- **Pestaña nueva en Finanzas** (entre Resumen y Proyección de pagos): conceptos en filas, meses en columnas, Total al final. Vista de 6 o 12 meses, flechas para moverse. Arriba: tres tarjetas (flujo neto del mes, saldo a fin del período, meses en alerta) y un gráfico de flujo neto por mes.
- **De dónde sale cada número**: mes pasado = real (cobros de `pagos` sin canjes + `egresos` pagados). Mes en curso y futuros = el **mayor** entre lo estimado y lo ya cargado (pagado + pendientes con vencimiento en ese mes; lo vencido impago cae en el mes en curso). Estimado va en cursiva. Los pendientes sin fecha no entran en ningún mes y se avisan abajo.
- **Categorías agrupadas como la planilla** (`GRUPOS` en `src/lib/cashflow.js`, se cambia ahí sin tocar la base): Mercadería = mercadería + proveedores · Personal = sueldos · Local y servicios = alquiler + servicios · Impuestos y tasas · Comisiones y financieros · Operativos = mantenimiento + marketing · Inversiones y otros = otros. **Categoría de egreso nueva `comisiones`** ("Comisiones y financieros") para que esa fila tenga de dónde salir: aparece en Registrar pago.
- **Estimar**: tocar una celda del mes en curso o futuro (Enter guarda, Esc cancela, vacío borra), o el botón del calendario de cada fila para completar varios meses con % de aumento mensual (ofrece el promedio real de los últimos 3 meses como punto de partida). "Saldo y alertas": saldo inicial + desde qué mes + saldo mínimo de seguridad → filas Saldo final y Estado (OK / BAJO MÍNIMO / NEGATIVO). Indicadores: mercadería, personal y flujo neto como % de ingresos. Tocar una celda de egresos de un mes pasado (o el ícono en las demás) lista los pagos que la componen. Exportar Excel con el mismo orden.
- Base: `cashflow_estimados` (mes, concepto, monto), `cashflow_config` (una fila), `cashflow_mensual(desde, hasta)` (suma por mes **en la base**, por mes de Argentina), `cashflow_guardar_estimados(jsonb)`, `cashflow_guardar_config(...)`. Permiso: el de Finanzas (`puede_tabla`); con Finanzas en solo ver, la tabla se ve y exporta pero no se edita.
- **Hallazgo**: `useFinanzas` (el Resumen) trae los cobros fila por fila sin paginar; si un mes tiene más de 1000 cobros y el proyecto tiene el tope por defecto de la API, "Entró" suma de menos. El cash flow no tiene ese problema (suma en la base). El `55a` lo deja ver; si se confirma, pasar el Resumen a un agregado en la base.
- Probado con `scripts/e2e/correr-cashflow.sh`: SQL (zona horaria en el borde del mes, canjes afuera, RLS), 53 chequeos en navegador contra Postgres real con más de 1000 cobros por mes, rol de solo lectura, celular y base sin el SQL 55.

## Últimos cambios (2026-11-12) — Cuentas corrientes (canjes): sección nueva + medio de pago
**SQL-CIERRES 54** (= migración 20261112000000; `54a` es un diagnóstico opcional de solo lectura) + parche `cuentas-corrientes.patch`.
- Pedido de la dueña (dos audios): los canjes (una revista, etc.) se llevaban en un cuaderno y la mesa se cerraba con 100 % de descuento → venta en $0 y nadie sabía el saldo. Manu pidió además que se pueda hacer **Factura A** a la empresa del canje.
- **Dinero → Cuentas corrientes** (`/cuentas-corrientes`, recurso `cuentas_corrientes`, admin + finanzas, orden 225 para no cambiar la pantalla por defecto de finanzas): cuenta con nombre, monto acordado, vigencia opcional, notas del acuerdo y datos fiscales; tarjetas con acordado / consumido / saldo y barra; consumos con fecha, detalle, nro. de operación, monto y saldo corrido; "Agregar consumo" a mano (lo del cuaderno) y devoluciones. Borrar solo sin consumos; si no, desactivar.
- **"Cuenta corriente" como medio de pago** en Cobrar mesa y Cerrar pedido (un medio o dentro de Dividir; no en "Por consumo"). Solo aparece si hay cuentas activas. El pago va a `pagos` con `medio_pago = 'cuenta_corriente'` + `cuenta_corriente_id`; **un trigger crea el movimiento** de la cuenta y, si el pago se borra (re-cobro), el movimiento se va con él. El pedido conserva su valor real. Si el saldo no alcanza: avisa y un botón arma el pago dividido (saldo a la cuenta + resto con otro medio). Con CUIT + razón social + condición IVA en la cuenta, **la Factura A se precarga**.
- **No es plata**: no entra al arqueo (esperado / contado / cierre), ni a "Total cobrado" de Caja, ni a los ingresos de Finanzas. Se muestra aparte: fila "Cuenta corriente (canjes)" en Formas de pago, recuadro punteado en Conciliación y en el detalle de cierres. "Vendido" sí lo incluye (es una venta a valor real).
- **Excel de contadores**: columna "Cuenta corriente" en Cobros, fila aparte en Resumen (no suma al TOTAL) y dos hojas nuevas: "Cuentas corrientes" (estado de cada cuenta + consumido en el período) y "Cuentas corr. movimientos".
- Base: `cuentas_corrientes`, `cuenta_corriente_movimientos`, vista `cuentas_corrientes_saldos` (security_invoker), triggers `pagos_cuenta_corriente_validar` (cuenta activa + saldo, con lock de la fila para que dos cajas no se pisen) y `pagos_cuenta_corriente_sync`, RPC `cuentas_corrientes_para_cobro()` (lo único que ve la caja / el mozo: nombre, saldo y datos fiscales de las activas), `pagos_arqueo` con dos columnas nuevas al final. Los movimientos que vienen de un cobro no se editan a mano (RLS): se corrigen re-cobrando desde Caja.
- El front tolera que el SQL no esté corrido (no ofrece el medio, la sección redirige) y el SQL tolera el front viejo: el orden de despliegue no rompe nada.
- Lógica pura en `src/lib/cuentasCorrientes.js` (testeable con node), lecturas en `cuentasCorrientesApi.js`. `registrarPago` valida saldo ANTES de borrar los pagos previos; los modales lo validan antes de facturar.
- Probado con `scripts/e2e/` (128 chequeos en navegador contra Postgres real + batería SQL + concurrencia). `verificar-permisos-front.mjs` ahora acepta rutas cuyo recurso se declara en una migración posterior al seed.
- **Decisiones que quedaron**: cómo se factura un canje lo definen los contadores (el sistema deja Factura A, B o sin factura). Con pago mitad canje / mitad plata la factura sale por el total a nombre de quien se elija. No se registra el canje como gasto de marketing en Finanzas (no se pidió). El saldo corrido usa el monto acordado de hoy: si se amplía el acuerdo, los saldos históricos de la tabla se recalculan.

## Últimos cambios (2026-11-02) — Pedidos online: los días del dashboard no se respetaban al confirmar
**SQL-CIERRES 53** (= migración 20261102000000) + parche `kiku-sushi-dashboard\pedidos-horario-dashboard.patch` (agrega la migración, saca `supabase/.temp` del repo y lo ignora) + `kiku-sushi-web\web-horario-atencion.patch`.
- Síntoma: Configuración → Reservas con Pedidos prendido de lunes a sábado; la web deja armar el pedido el lunes, pero al confirmar sale "Estamos cerrados ahora. Programá tu pedido (Mar–Jue 19:30–00:00, Vie–Sáb 19:30–01:00)". Ese texto NO está en la web: lo lanza el trigger `pedido_web_horario_check()` de la base (31/05), que tenía martes a sábado desde 19:30 escrito a mano y nunca se actualizó cuando apareció `reservas_dias.pedidos` (12/10) ni `aperturas_especiales`.
- SQL 53: `dias_pedidos_web()` (lee `reservas_dias.pedidos`; sin columna → noche; sin filas → mar–sáb), `texto_dias_pedidos()` ("lunes a sábado" / "lunes, martes y jueves a sábado") y el trigger nuevo: días del dashboard + apertura especial por fecha y canal (takeaway/delivery/ambos) + madrugada hasta 01:00 solo tras viernes y sábado (igual que la web) + mensaje con los días reales. Probado en PG local: lunes prendido → acepta; apagado → rechaza con el texto correcto; 18:00 rechaza; especial takeaway 13:00 acepta takeaway y rechaza delivery.
- Web: el texto fijo "Atención: Mar–Jue…" del checkout ahora se arma con los días del dashboard (`textoAtencion`).
- Reservas no tenían este problema: `crear_reserva` ya lee `reservas_dias` y los turnos de `reservas_config`.

## Últimos cambios (2026-11-01, 2) — Hardening (SOC 2 / ISO 27001 / ISO 27701 / CIS v8)
Parches `kiku-sushi-dashboard\hardening-dashboard.patch` (base 5b19457) y `kiku-sushi-web\hardening-web.patch` (base 85a143c) + **SQL-CIERRES 49 (diagnóstico), 50, 51, 52**. Documento: **`docs/SEGURIDAD_HARDENING.md`** (matriz de controles, registro de riesgos, plan por fases, políticas base, registro de tratamientos, checklist de aplicación §8). Objetivo de Manu: preparar Comandera para venderla con evidencia de seguridad. "SISP" = CIS Benchmarks/Controls.
- **Auditoría (dos subagentes, solo lectura)**: RLS en 100% de las tablas ✅; 13 policies `auth.role()='authenticated'` FOR ALL que esquivan la matriz (clientes, stock, recetas, legacy); default privileges daban EXECUTE a anon a toda función nueva (registrar_pago/editar_pago quedaron abiertas, con guarda); `crear_reserva` aceptaba `p_origen='dashboard'` desde la web (salteaba validaciones); `crear_lista_espera` sin límites; `kiku_upsert_cliente_marketing` ejecutable por cualquier logueado; `push-pedidos` sin auth y `push-web` fail-open; CORS `*`; sin CSP/HSTS; Comandera Print escuchando en toda la LAN sin auth, SSRF, update sin firma, XSS reflejado; backup sin cifrar y solo `public`; sin política de privacidad en la web; sin retención; `console.log` con datos de clientes; npm audit: 25 (dash) / 29 (web), críticas en producción: `@capacitor/android`, `xlsx` sin fix.
- **Dashboard (parche)**: `vercel.json` con CSP estricta + HSTS + COOP/CORP; `vite.config` elimina `console.log/debug` del build; popup del QR de fichaje sin HTML interpolado ni `onload=`; logs sin PII; `_shared/cors.ts` con `ALLOWED_ORIGINS` (fallback `*` con aviso); `push-web` y `push-pedidos` exigen `x-push-secret` (fail-closed); `backup-diario.yml` cifra con GPG (`BACKUP_PASSPHRASE`, falla si no está), incluye `private` y datos de `auth`, `permissions: contents: read`; `comandera-print.yml` publica `sha256`; **Comandera Print 1.0.13**: solo 127.0.0.1 (config `escuchar_en_red`), `CheckOrigin` por lista (`origenes_permitidos`, default *.vercel.app/localhost/IP propia), impresoras de red solo IP privada:9100 (`permitir_red_externa`), HTML escapado, updater exige https + mismo host + sha256 + sin downgrade, log rotado a 5 MB; tests en `hardening_test.go` (go vet/test/build Windows OK con los mirrors de GitHub para golang.org/x).
- **SQL**: 49 diagnóstico (push secret, anon, policies amplias con qué roles quedan por matriz, legacy, usuarios sin rol, volumen de PII). 50 = migración 20261101000000: default privileges sin anon/public, revoca anon en lo que quedó abierto, cierra `kiku_upsert_cliente_marketing`, `crear_reserva` fuerza origen web/autoconfirmar para anon, `crear_lista_espera` con largos/fecha/5 por 10 min, `web_config.banco_cuenta` → null, `notificaciones` solo con rol. 51 = policies amplias → matriz (con respaldo en `private.policies_respaldo` y rollback); legacy (comprobantes_afip, escandallo, ingredientes, mermas, productos, turnos_caja) solo admin/finanzas. 52 = migración 20261101010000: `aplicar_retencion()` (lista_espera 90 d, notificaciones 180 d, GPS fichajes 90 d, tokens 180 d, arca_request_log 2 a, reservas anonimizadas 2 a) + `borrar_datos_persona(tel, email)` (ARCO) + job mensual si hay pg_cron. Todo probado en PG 16 local (esquema_base + migraciones; anon no puede saltear validaciones, 6° intento de lista de espera rechazado, registrar_pago vedado a anon).
- **Web (parche)**: `vercel.json` con CSP (`script-src 'self' connect.facebook.net`) + HSTS; píxel de Meta movido de inline a `/pixel.js`; página **`/privacidad`** (Ley 25.326, retención, derechos, AAIP, Meta Pixel) + link en el footer + aviso bajo "Confirmar reserva" y "Enviar pedido"; `console.log` fuera del build. Build OK, 51 tests, 0 violaciones CSP en 7 páginas (Playwright sirviendo `dist` con los headers de `vercel.json`); dashboard 0 violaciones en 7 pantallas.
- **Queda para Manu (fase 1, §5 y §8 del doc)**: aplicar parches; correr SQL 49→50→52 (+51 si 49-D está verde); secretos `PUSH_WEB_SECRET` real y `ALLOWED_ORIGINS`; redeploy de las 4 Edge Functions; `BACKUP_PASSPHRASE` en GitHub; habilitar pg_cron; Auth: signups OFF, contraseña mínima 10; decidir 2FA admin/finanzas; PC del local (Anexo A.8); `npm audit fix`; backup externo cifrado para la dueña; rotar claves filtradas en octubre si no se hizo.
- Decisión documentada como riesgo aceptado: `finanzas` puede administrar logins como admin (es la cuenta de Manu).

## Últimos cambios (2026-11-01) — Roles creados en Permisos no se podían asignar a un login
Parche `kiku-sushi-dashboard\roles-de-la-tabla.patch` (base f219b1c). Sin SQL. **Requiere `supabase functions deploy admin-usuarios`** (sin eso el desplegable muestra el rol nuevo pero la Edge responde "Rol inválido").
- Reporte de Noe (01/11): crearon el rol "produccion" en Permisos → Roles y no aparecía para vincular un usuario. Causa: dos listas fijas con los 5 roles originales: `ROLES` en `components/personal/UsuariosSection.jsx` (desplegables de la fila y del alta) y `VALID_ROLES` en la Edge `admin-usuarios` (acciones `crear` y `rol`).
- Front: `useRolesAsignables()` lee `public.roles` (lectura autenticada desde la fase 1) y arma los desplegables con nombre + descripción; los 5 base quedan de plan B si la tabla no responde. Chip neutro (naranja) para roles nuevos.
- Edge: `rolValido()` consulta `public.roles` con la service key; si la tabla no está, cae a `VALID_ROLES`. Mensaje claro: "Rol inválido: X. Crealo primero en Permisos → Roles."
- Lo que ve un rol nuevo lo decide la matriz de Permisos (ya era así); `is_operational_user()` deja entrar a quien tenga edición sobre pedidos o stock (20260906100000).
- **Wi-Fi del local (mismo reporte)**: en el Wi-Fi de Kiku el dashboard da "no se puede conectar a esta página web" y en el del vecino anda. No es código: es DNS/bloqueo del router del local. Diagnóstico pedido a Noe: con el celu en el Wi-Fi de Kiku, probar google.com; poner DNS privado `dns.google` (Android) / DNS manual 8.8.8.8 (iPhone) y reintentar; si así anda, cambiar el DNS del router a 8.8.8.8 / 1.1.1.1 y revisar control parental / sitios bloqueados. Ojo con la IP fija que se puso en la PC "noeli" para la impresora: si en el router se tocó el DNS en ese momento, puede ser la causa.

## Últimos cambios (2026-10-29, 2) — Corregir el nombre del cliente antes de descargar / imprimir
Parche `kiku-sushi-dashboard\facturas-editar-cliente.patch` (base 0bcb9c8). Sin SQL.
- Pedido de Manu: poder editar la razón social antes de descargar o imprimir. El botón **PDF** de Caja ahora abre `components/caja/ComprobanteDatosModal.jsx`: razón social / nombre y domicilio del cliente, prellenados con lo que tiene el comprobante; botones Guardar, Imprimir ticket y Descargar PDF (los tres guardan primero si hubo cambios). Guarda en `comprobantes_fiscales.receptor_nombre` / `receptor_domicilio` con update directo (policy "permisos escritura" = `puede_tabla('comprobantes_fiscales','editar')`; si RLS bloquea, avisa). El CUIT/DNI y la condición IVA no se editan: viajaron a ARCA. El CAE no cambia (ARCA autoriza por documento, no por nombre).
- Los chips (factura, NC, anuladas) siguen descargando directo, sin modal. `useFacturacion` ya exportaba `imprimirTicket`; Caja lo usa para imprimir con el comprobante actualizado.
- Probado con Playwright y Supabase mockeado: modal, cambio de nombre, descarga y el PDF sale con el nombre nuevo. Build OK, lint 31.

## Últimos cambios (2026-10-29) — Facturas y notas de crédito en PDF (A4)
Parche `kiku-sushi-dashboard\facturas-pdf.patch` (base 5782797). Sin SQL. Dependencia nueva: `jspdf` 4.2.1 (se carga con import dinámico: ~130 KB gz solo cuando alguien descarga un PDF).
- Pedido de Manu: poder descargar las facturas A y B en PDF. `src/lib/facturaPdf.js`: `armarFacturaPdf(pedido, comprobante, config, { medioPago })` arma la hoja A4 con el formato clásico de ARCA (letra + COD. en el recuadro, emisor / comprobante, condición de venta, receptor, detalle, totales, QR, CAE y vto). Factura A: precios netos, columna IVA, "Importe Neto Gravado" + "IVA 21%". Factura B/C: precios con IVA y bloque Ley 27.743 (IVA contenido). NC/ND: una línea que referencia la factura original (por `cbte_asociado_id` o `arca_request.cbtes_asociados`) + motivo si está en `arca_request.motivo`. Salto de página automático con cabecera repetida y "Pág. n/N". Archivo: `Factura-B-00002-00000325.pdf`. Los datos salen de los mismos campos que el ticket térmico (`buildFiscalTicketText`): si cambia uno, cambiar el otro.
- Caja → tarjeta del pedido: botón **PDF** al lado de "Reimprimir ticket" y, además, los chips de la factura vigente, de las NC y de las facturas anuladas son clickeables y descargan su PDF. Forma de pago: la del pedido; con varios medios se listan ("Efectivo + Transferencia").
- Verificado: PDFs generados en Node (A, B, NC y una factura de 60 ítems en 3 páginas) y revisados como imagen; build OK, lint 31, verificar:permisos OK.
- Pendiente opcional: el mismo botón en el modal de detalle del pedido (mesas) y mandar el PDF por WhatsApp/mail al cliente.

## Últimos cambios (2026-10-24) — Stock vinculado desde la carta (latas, intermedias, variantes)
Parche `vinculos-stock-menu.patch` (dashboard, base 06a1506) + **SQL 48** (= migración 20261024000000). Sin cambios en la web.
- **Problema**: el vínculo stock ↔ carta era `recetas.menu_item_id` (la receta apunta al producto, solo tipo final, una receta = un producto). Por eso no se podía descontar una lata de Coca ni una producción intermedia, y "Langostino furai x2/x4/x6" (un producto, tres variantes) obligaba a tres recetas iguales (seis con carta + delivery).
- **Tabla nueva `menu_item_stock_vinculos`**: `menu_item_id`, `variante_id` (null = todas), `receta_id` **o** `stock_id` (exactamente uno), `cantidad`. Un producto puede tener varios vínculos. Regla: los vínculos del producto valen para todas las variantes y se multiplican por las **piezas** de la variante (igual que antes); los de una variante puntual se **suman** al vender esa variante y su cantidad es por unidad (x2 → 2, x4 → 4, x6 → 6 de la misma receta). `receta_id` puede ser final o intermedia: se explota con `explotar_receta(…, true)` (LA REGLA, se corta en el primer nivel con stock). `stock_id` baja directo.
- **`descontar_stock_pedido()`** ahora lee la tabla (vía `consumos_stock_pedido(pedido_id)`, que también sirve de diagnóstico). `revertir_stock_pedido()` sin cambios. Backfill: la receta más vieja por producto (la que usaba el trigger) pasa a la tabla → mismo comportamiento el día que se corre.
- **Recetas sigue funcionando**: `recetas.menu_item_id` queda (precio de venta y margen). Trigger `trg_recetas_sincronizar_vinculo_menu`: elegir "Producto del menú" crea el vínculo (cantidad 1, todas las variantes) solo si el producto no tiene ninguno; sacarlo lo borra.
- **UI**: Menú → editar producto → sección **"Stock que descuenta"** (`components/menu/VinculosStockSection.jsx`, hooks en `useVinculosStock.js`): buscador con tres grupos (Productos finales / Producción intermedia / Inventario = ítems de stock sin receta), cantidad ("Baja"), y en productos con variantes el selector "Todas las variantes (× piezas)" o una variante. Vista previa "Al vender 1 baja" por variante (`stockNiveles.consumosDeVinculos`, espejo de la función SQL — mantener en paridad). El guardado reemplaza todos los vínculos del producto (`useMenu.guardarVinculos`); las variantes nuevas se resuelven por `orden` después de insertarlas.
- **Permisos**: `recurso_tablas` suma `menu_item_stock_vinculos` (menu y recetas escriben; stock lee) y **menu pasa a LEER `recetas` y `stock`** (para el buscador). Policies "permisos lectura/escritura" como el resto.
- Probado en Postgres 16 real (esquema_base + seed de permisos + migraciones desde 0817 + SQL 48): escenario con lata directa, intermedia directa, variantes x4/x6, combo (receta ×2 + lata), legacy vía trigger de Recetas × piezas, variante que suma una lata; cobrar, reabrir (devuelve todo), cascade al borrar variante, variante ajena rechazada, RLS admin/cocina escriben y mozo solo lee. `npm run build` ✓, `verificar:permisos` 372 ✓, lint baseline 32.
- **Después del parche**: correr SQL 48 y revisar en Menú los productos que descuentan mal hoy (los 289 sin receta siguen sin descontar hasta que se les cargue algo). Para carta + delivery del mismo producto hay que cargar el vínculo en los dos ítems (son filas distintas de `menu_items`).

## Últimos cambios (2026-10-21, 2) — El repo pasa a ser la fuente de verdad (PC + Mac)
Parches `kiku-sushi-dashboard\repo-fuente-de-verdad.patch` (base e22c09a) y `kiku-sushi-web\web-limpieza-y-gitattributes.patch` (base 948b7db). Sin SQL.
- Manu va a trabajar también desde una Mac. Para que nada quede desactualizado, todo lo que antes estaba suelto en `Desktop\kiku` entra al repo del dashboard: `CONTEXTO.md` (este archivo), `SQL-CIERRES/` (0–48 + admin-usuarios.ts), `scripts/kiku-sync.sh` + `scripts/kiku-sync.ps1`, `docs/DOS-MAQUINAS.md` (puesta a punto de la Mac y rutina). `.gitattributes` (`* text=auto`) en los dos repos para que CRLF/LF no vuelva a molestar; `*.patch` en `.gitignore`; se borraron del repo los 11 `.patch` viejos de la raíz y, en la web, los 30 `.fuse_hidden*` / `XX7AQEXF` que estaban commiteados.
- `kiku-sync`: `status` (qué hay sin subir / qué hay nuevo en GitHub), `pull`, `push "msg"`, `am archivo.patch [--keep-cr]`. Probado contra un remoto local simulando PC y Mac.
- Después de aplicar en la PC: borrar los duplicados sueltos `Desktop\kiku\CONTEXTO.md` y `Desktop\kiku\SQL-CIERRES\` (ya están en el repo). `GUIA-IP-FIJA-PC-IMPRESORA.md` y `kiku-print\` (versión vieja de comandera-print, agosto) también se pueden borrar.

## Últimos cambios (2026-10-21) — No se podía cerrar la caja: "caja_turnos_cierre_monto_check"
Parche `kiku-sushi-dashboard\cierre-contado-no-negativo.patch` (base 84db77e, sin SQL) + **SQL-CIERRES 47** (diagnóstico, solo lectura).
- Causa: el efectivo esperado del turno del 20/10 dio **−$260.000** (apertura 0 + ventas efectivo 30.000 + ingresos 70.000 − egresos 360.000). El equipo escribió "−260000" en Contado para que la diferencia diera 0, y la base rechaza `cierre_monto < 0` (check de la migración 20260530). No es un bug del cierre: es que se registraron $360.000 de pagos/egresos en efectivo "desde la caja del día" en un turno al que entraron $100.000. Físicamente imposible: o esos pagos salieron de la caja fuerte / otro lado (corregir en Pagos → lápiz → origen), o faltó registrar un Ingreso a la caja (ej. retiro de caja fuerte).
- Fix en el front: Contado no acepta signo menos (plata física), el hook valida antes de mandar y traduce el error de la base; si algún medio tiene esperado negativo, el panel de cierre lo explica y dice cómo corregirlo, y la confirmación avisa que la diferencia queda como sobrante.
- SQL 47 lista los movimientos de efectivo del turno abierto con el pago y el origen declarado, para encontrar los $360.000.

## Últimos cambios (2026-10-20) — Cuentas del negocio para pagos por transferencia (Mercado Pago, etc.)
**SQL-CIERRES 46** (= migración 20261020000000_cuentas_negocio.sql) + parche `kiku-sushi-dashboard\pagos-cuentas-negocio.patch` (base 2296fc9). Orden: SQL 46 → `git am` + push. El dashboard sin el SQL sigue como antes (cuenta única de web_config.banco_cuenta).
- Pedido de Manu: que los admins puedan agregar cuentas (ej. "Mercado Pago KIKU SUSHI") al registrar un pago por transferencia.
- Tabla `cuentas_negocio` (nombre, tipo banco/billetera/otro, activa, orden; RLS: leen todos los logueados, escriben admin y finanzas). Siembra: la cuenta de `web_config.banco_cuenta` ("Kiku SAS — Galicia") + "Mercado Pago KIKU SUSHI". Se administra en **Configuración → Negocio → Cuentas del negocio** (`CuentasNegocioSection.jsx`): agregar, renombrar, reordenar (la primera es la propuesta por defecto), activar/desactivar, borrar solo si ningún pago la usa. El campo viejo "Cuenta bancaria" desapareció de esa pantalla; `web_config.banco_cuenta` queda en la tabla sin uso.
- `egresos.cuenta_id` (FK set null). Backfill: pagos viejos con origen banco → la primera cuenta. `registrar_pago()` y `editar_pago()` se borraron (todas las firmas) y se recrearon con `p_cuenta_id uuid default null` al final: sin él usan la primera activa; con origen ≠ banco siempre null; cuenta inexistente o desactivada → error (salvo que el pago ya la tuviera). **La lógica de caja/arqueo no se tocó**: origen 'banco' sigue siendo 'banco' y el trigger `caja_mov_afecta_arqueo` lo deja fuera del arqueo; el movimiento del turno ahora dice "Pago por transferencia (Mercado Pago KIKU SUSHI): …". Helpers `resolver_cuenta_negocio()` y `nombre_cuenta_negocio()`.
- Front: el select "¿De qué cuenta sale la transferencia?" lista las cuentas activas + "Otra cuenta" (valor `banco:<id>`); `usePagos` expone `cuentas` y embebe `cuenta:cuentas_negocio(nombre)` en la lista (con reintento sin embed si la tabla no existe); `p_cuenta_id` se manda solo si hay cuenta elegida (con la base vieja mandarlo rompería el RPC). Lista de Pagos muestra la cuenta; Excel contadores "Salió de" = nombre de la cuenta; historial muestra "cuenta". `Select` de `finanzas/fields.jsx` acepta `hint`.
- Verificado: migración 2 veces sobre `provision/esquema_base.sql` + todas las migraciones desde el 20/08 en PG 16 local (stubs auth/net), escenario completo (alta sin cuenta, con MP, efectivo ignora cuenta, cuenta inexistente/desactivada, edición con motivo, auto mantiene cuenta, pasar a caja fuerte limpia cuenta y mueve el reflejo, RLS cocina no escribe / admin sí). Build OK, lint 31, verificar:permisos OK, Playwright con mocks (capturas `Claude outputs\pagos-cuentas-*.png`).
- Nota: "Mercado Pago" NO es un medio de pago nuevo: va como Transferencia + cuenta. Si algún día quieren MP como medio aparte (QR), es otro cambio (MEDIOS_PAGO en lib/finanzas.js + checks de egresos.medio_pago).

## Últimos cambios (2026-10-19) — Combos: "Could not find the 'menu_item_id' column of 'combos'"
**SQL-CIERRES 45** (= migración 20261019000000) + parche `kiku-sushi-dashboard\combos-menu-item-id.patch` (base 2dddfd6, solo agrega la migración al repo).
- Causa: `useCombos.js` siempre escribió `combos.menu_item_id` (producto del menú vinculado, de donde sale el precio de venta), pero la tabla `combos` de producción nunca tuvo esa columna (ver `provision/esquema_base.sql`). La migración 20260609 ponía la FK "si la columna existe" y nunca existió. Nadie había guardado un combo hasta ahora.
- SQL 45: columna + FK a menu_items (on delete set null) + índice; repite `combo_items.piezas_por_unidad` (SQL 44) de forma idempotente por si no se corrió; `notify pgrst` para que PostgREST recargue el esquema. Probado 2 veces en PG 16 local sobre la forma real de las tablas + insert como el front.
- Orden: correr SQL 45 → recargar el dashboard → guardar el combo. El parche puede ir cuando sea.

## Últimos cambios (2026-10-18) — Kiku Libre con vino + repaso del doc "dash kiku"
Parche `kiku-sushi-web\web-kiku-libre-vino.patch` (base 06aa158). Sin SQL.
- Pedido de la pestaña "KIKULIBRE WEB" del Google Doc del equipo (`dash kiku`): /sushi-libre dice "Sushi + vino ilimitado…", el precio "incluye vino blanco o tinto", tres pasos (rondas + copa / copa de vino / sin límites), se VOLÓ la sección "Las variedades" y en Información importante se agregó "El precio incluye sushi + vino (jarra perfumada si no se bebe alcohol)". Mismo texto en el bloque del home y en el form de reservas. Default del precio 53.500 → 60.000.
- **El precio real sale de `web_config.libre_precio`: cambiarlo a 60000 en el dashboard, Menú → Kiku Libre** (o `update web_config set libre_precio = 60000 where id = 1;`). Sin eso la web sigue mostrando 53.500.
- Capturas en `Claude outputs\kiku-libre-vino-*.png`. Build OK, 51 tests.
- **Backlog del equipo**: el Google Doc `dash kiku` (Drive, id 1Q5Ec5NeMWEtk2vz92mwwhTmmIniCmAHHS9H8spzG9-U) se lee directo con el conector de Drive (texto y comentarios; las imágenes solo se ven abriéndolo en el navegador). El estado ítem por ítem está en el Project, doc `kiku/PEDIDOS_EQUIPO.md`: actualizarlo cada vez que se cierre algo del doc.

## Últimos cambios (2026-10-15) — Fichas: unidad del rinde, pestaña "Bebidas y reventa" y precio de venta
- Pedido del equipo: elegir si el rinde es en porciones, kilos o litros; y que las bebidas (Amargo Obrero, Aperol…) no aparezcan mezcladas con los rolls en "Productos finales".
- `recetas.unidad_rinde` (porc | u | kg | g | l | ml). En la receta: campo "Rinde" (ahora admite decimales, `porciones` pasó a numeric) + botones "Se cuenta en". El trigger `recetas_sincronizar_stock` copia la unidad al ítem de stock de la receta: Inventario, Producción (Cantidad producida) y Fichas muestran la misma. Rolls de servicio siguen en 'roll'. Backfill: si el ítem ya tenía kg/l puesto a mano, la receta lo adopta.
- `recetas.reventa`: las recetas 1:1 de bebidas (las creó la migración del 02/07 para que la venta descuente stock; NO son un error, son necesarias) ahora van en la pestaña **"Bebidas y reventa"** de Fichas Técnicas. Backfill automático (receta final, 1 ingrediente materia prima, cantidad 1, mismo nombre). Checkbox "Reventa" en la receta para marcar/desmarcar.
- Bug de paso: `menu_items.precio` "$12.500" se parseaba como 12,5 → columnas Venta y Margen mal en Fichas y Combos. Nuevo `src/utils/precio.js` (`parsePrecioAR`, `precioVentaDe`, usa `precio_num` si existe).
- SQL 43 (`43-recetas-unidad-rinde-y-reventa.sql`, probado en pg local, idempotente) + parche `fichas-unidad-rinde-y-reventa.patch` (base 036c0b5). El dashboard guarda sin las columnas nuevas si el SQL no corrió.
- (2) Buscador de ingredientes: en tema oscuro el `<select>` nativo mostraba las opciones claras sobre blanco (ilegible) y con 150 ítems no se podía buscar. Nuevo `src/components/ui/Buscador.jsx` (escribís y filtra, sin acentos, flechas + Enter, grupos, panel `position: fixed`) usado en RecetaModal (ingrediente, producto del menú) y ComboModal. Regla global en `index.css` para los `<select>` nativos que quedan (fondo/texto del tema). Parche `fichas-buscador-ingredientes.patch` (base 7c26509). Para listas largas en otras pantallas, reutilizar `Buscador`.

## Últimos cambios (2026-10-14, 2) — Formularios de reserva y pedidos legibles (web)
- Manu: "está todo muy oscuro e ilegible, letras más grandes, otra letra más normal".
- Nuevo scope `.v2-legible` en `src/index.css`: dentro del formulario de reserva (`ReservationFormV2.tsx`) y de /pedidos (`Pedidos.tsx`) todo va en **Inter 16px** (los títulos siguen en Cormorant), inputs con fondo más claro y texto blanco, textos secundarios más luminosos (`#D6CEE0` / `#B9AFC8`), labels en blanco. El resto de la web no cambia.
- Tamaños de 10–14px pasan a 13–16px y el tracking de 0.2–0.3em baja a 0.08–0.12em. Step dots del wizard no se cortan en celular; chip "por llegada" en una línea.
- Pedidos: fila de producto sin foto apila precio y botón debajo del texto en celular; carrito con nombres/precios grandes y botones +/- de 32px; resumen y checkout a 16px.
- Parche `web-formularios-legibles.patch` (commit sobre `web-reservas-anticipacion.patch`; aplicar DESPUÉS de ese). Verificado sobre 5fcace3: build OK, 51 tests, eslint baseline.

## Últimos cambios (2026-10-14) — Reservas sin el mínimo de 2 horas (configurable) + fix de zona horaria

Parches `kiku-sushi-dashboard\dashboard-reservas-anticipacion.patch` (base 59c9a27) y `kiku-sushi-web\web-reservas-anticipacion.patch` (base 5fcace3) + **SQL-CIERRES 42** (migración 20261014000000).
- `reservas_config.anticipacion_min_minutos` (default **0 = sin mínimo**) y `anticipacion_max_dias` (30). Configuración → Reservas: bloque "Con cuánta anticipación se puede reservar por la web" (botones Sin mínimo / 30 min / 1 h / 2 h / 3 h o minutos a mano, y días hacia adelante).
- **Bug encontrado**: `crear_reserva` comparaba `p_fecha + p_hora` (hora AR) contra `now()` como si fuera UTC → las "2 horas" eran en realidad 5 (a las 18:00 no se podía reservar para las 20:00). Ahora usa `at time zone 'America/Argentina/Buenos_Aires'`. Con mínimo 0 solo rechaza horarios ya pasados.
- Web: "hoy" en hora AR (antes UTC: desde las 21:00 no se podía reservar para hoy); oculta turnos pasados o a menos del mínimo (se refresca por minuto); limita fechas al máximo de días; mensaje "los turnos de hoy ya pasaron" en vez de lista de espera. Tests: 51.
- Orden: SQL 42 → parche dashboard + push → parche web + push.

## Últimos cambios (2026-10-13) — Tres bugs del dashboard (usuarios, stock, fichajes)

Parche `kiku-sushi-dashboard\arreglos-usuarios-stock-fichajes.patch` (base a00bd88) + **SQL-CIERRES 39** (migración 20261013000000) + **40** (diagnóstico, solo lectura) + `supabase functions deploy admin-usuarios`.
- **Eliminar usuario → "Database error deleting user"**: `produccion_listas.creado_por` referenciaba `auth.users` sin ON DELETE; si el usuario creó una lista de producción, Postgres no dejaba borrarlo. SQL 39 recorre todas las FKs de public → auth.users sin regla y las pasa a SET NULL (cubre tablas futuras). La Edge desvincula empleados/mozos/listas antes de borrar y, si vuelve a fallar, dice por qué.
- **Usuario "raro" (virus/sistema)** = `bee@llaoa35chd5l1tmr9vq1ucv2qtwjk8.oastify.com` (dominio de Burp Collaborator: escáner de vulnerabilidades automático que probó el signup público). Creado 10/09, sin rol, sin confirmar, nunca entró. Borrado. Cierre: apagar signups en Supabase + SQL 41 (`current_app_role()`: sin rol → null, ya no 'cocina').  SQL 40 lista todos los logins con rol, quién los creó y última entrada; los sin rol (entrarían como cocina); y qué datos apuntan al raro. Si se registró solo → desactivar "Allow new users to sign up" en Supabase → Authentication → Providers → Email (hoy cualquiera con la anon key podría crearse un login). Borrarlo después del SQL 39.
- **Stock "no me deja ingresar"**: no era un bug de datos, era UX: el campo "Stock actual" aparecía bloqueado y el movimiento estaba en un checkbox al final del modal. Ahora al editar, lo primero es "Stock actual −6 caja" + botones Entrada / Ajuste / Merma + cantidad + vista previa, con aviso cuando quedó negativo; y cada fila tiene un botón "Entrada" directo. La regla sigue igual: el stock solo cambia con movimiento (historial) o conteo.
- **Fichaje viernes 18:00 → sábado 01:00**: el modal armaba la fecha/hora con la zona horaria del celular y la salida que falta arrancaba en "hoy". Ahora todo es hora de Argentina (`arLocalToDate`), la salida arranca en el día de la entrada y, si la hora es de madrugada, la fecha salta sola al día siguiente con aviso; valida salida > entrada y entrada < salida con mensaje claro. Si Facundo tiene dos entradas seguidas (doble escaneo 18:04 y 18:05), borrar una desde el turno y cargar la salida.

## Últimos cambios (2026-10-12) — Pedidos online con días propios (lunes: salón sí, delivery no)

Parches `kiku-sushi-web\web-pedidos-dias-propios.patch` (base 421467e) y `kiku-sushi-dashboard\dashboard-pedidos-dias-propios.patch` (base 65b7e3e) + **SQL-CIERRES 38** (migración 20261012000000_dias_pedidos_online.sql). Los parches de Mediodías (10/10) ya están en GitHub.
- `reservas_dias.pedidos` (nueva): qué días se toman pedidos online (delivery y take away). Seed = noche salvo el lunes. Configuración → Reservas tiene ahora tres columnas por día: Mediodía, Noche (salón/reservas y horario del footer) y **Pedidos** (camión).
- Web: `/pedidos` (kikuAbierto, horarios programables, mensaje "Hoy (lunes) no tomamos pedidos online.") y `/pedir` leen `pedidos`; reservas y footer siguen con `noche`. Si la base no tiene la columna, pedidos = noche (compatibilidad). Tests: 45.
- Orden: SQL 38 → parche dashboard + push → parche web + push.

## Últimos cambios (2026-10-10) — Sección "Mediodías" en la web + lunes a la noche

Parches: `kiku-sushi-web\web-mediodias-y-lunes.patch` (base 41dc02d) y `kiku-sushi-dashboard\dashboard-mediodias.patch` (base 816e789) + **SQL-CIERRES 37** (migración 20261010000000_mediodia_web_y_lunes_noche.sql).
- **Web — /mediodias** (alias /mediodia), estilo Kiku Libre: hero (días/horario, "desde $" = menú más barato, CTAs reservar `?experiencia=kiku_mediodia` y "ver el menú del mes"), carrusel de placas 4:5 con lightbox (flechas, teclado, contador), "Los menús" (de `reservas_config.menus_mediodia`), salón/pick up (notas editables), CTA final con WhatsApp para pick up. Bloque `MediodiaShowcase` en el home después de Kiku Libre (abanico de 3 placas en desktop). Link "Mediodías" en header (desktop+mobile) y footer, solo si la sección está activa. Hooks `useMediodia` / `useMediodiaActivo`; sin fallback hardcodeado (apagada = no existe).
- **Web — días abiertos desde el dashboard** (`src/lib/diasAbiertos.ts`, lee `reservas_dias`): pedidos online (`kikuAbierto`, slots programados, mensaje "cerrado" armado con los días reales), footer ("Lun–Sáb · 20:00–01:00"), /pedir ("Lun–Sáb · 19:30 – 00:00", antes decía Mar–Dom, inconsistente) y la tarjeta "Carta abierta" del form (días y etiqueta "Lunes a sábado"). Fallback martes–sábado si la base no responde. `diasToLabel` ahora dice "Martes a sábado" para tramos consecutivos. Kiku Libre: sin el escabeche (pendiente del 15/09). Tests vitest: 43.
- **Dashboard — Menú → tab "Mediodías"** (`MediodiaTab.jsx`): prender/apagar, hasta 12 placas (drag o flechas para ordenar, la 1ª es portada, alt editable), días/horario (texto), título/bajada/descripción/notas, vista previa. Las fotos se achican a 1600 px y se convierten a WebP en el navegador antes de subir (`src/lib/imagenesWeb.js`): las placas de 1,2 MB quedan en ~90 KB. Los menús/precios se muestran de solo lectura con link a Configuración → Reservas (única fuente; la web muestra "desde" el más barato). Bucket `menu-images`, prefijo `mediodia/`.
- **Lunes a la noche**: SQL 37 pone `reservas_dias.noche = true` para dow 1. Desde ese momento la web entera lo refleja (reservas, pedidos, footer, pedir). Para cambiarlo después: Configuración → Reservas → Lunes → Noche (hay un aviso nuevo ahí explicando que rige toda la web).
- Las 6 placas de octubre están en `Downloads\medio dias kiku Octubre 2026-…\medio dias kiku Octubre 2026\mediodia-01..06.png`: se suben desde el tab (elegir las 6 juntas), en ese orden.
- Orden de aplicación: SQL 37 → parche dashboard + push → parche web + push (Vercel) → en el dashboard, Menú → Mediodías: subir placas, revisar textos, prender → en Configuración → Reservas revisar que los menús de mediodía tengan los precios de octubre ($32.000 cocina / $40.000 sushi omakase; el seed viejo decía 38.000/30.000).

## Últimos cambios (2026-10-09) — Impresión: conexión mantenida, letra nunca chica y cola por la PC

**TODO APLICADO Y FUNCIONANDO el 09/10** (Manu confirmó): 4 parches pusheados (GitHub master `816e789`; en el medio Actions commiteó `comandera-print: build v1.0.12`), SQL 36 corrido, Vercel deployado. La impresión desde celulares sale por la PC del local automáticamente.
- **Conexión mantenida** (`printerClient.js`): el dashboard conecta al cargar, reconecta sola si se corta, sondea cada minuto (socket "abierto pero muerto" tras dormir la PC), reintenta una vez si se corta al mandar; timeout de impresión 8 s → 20 s (con 8 s se daba por fallado un ticket que salía igual → doble, uno por el diálogo de Windows con letra chica).
- **Letra chica**: dos causas posibles. (1) plan B = diálogo de Windows, que escala el ticket (síntoma: aparece la ventanita de imprimir). (2) Comandera Print con más columnas de las que entran: reparte el ancho del rollo entre las columnas (`chars_per_line` 48 en 58 mm → letra diminuta). Comandera Print **1.0.12** pone piso de 11 puntos por carácter y envuelve las líneas largas en vez de achicar; Ajustes avisa si las columnas superan 32 (58 mm) / 48 (80 mm). La ventana negra loguea `papel=58mm · N columnas` por ticket.
- **Cola de impresión** (`docs/COLA_IMPRESION.md`): un celular que no llega a Comandera Print deja el ticket en `cola_impresion`; la PC conectada a la impresora (dashboard abierto) **lo imprime sola** y muestra un cartelito "Impreso desde un celular"; el pop-up grande con sonido aparece solo si un ticket falló (Reintentar / Descartar). Destildando "Imprimir automáticamente en esta PC" en ese pop-up, pide confirmar cada ticket (se guarda en esa PC). El celular ve "Enviado a la PC… → Impreso". Reserva atómica entre dos PCs; colgados >60 s se re-ofrecen; >15 min vencen; limpieza a los 7 días. Si la PC respondió pero la impresora dio error, NO se encola (diálogo del navegador como antes).
- Diagnóstico del 09/10: la PC "noeli" imprime bien (log "✔ impreso"); el celu de la captura estaba en **4G** (sin Wi-Fi) → no llega a 192.168.100.200. Manu dice que sí está en Wi-Fi: entonces probar `http://192.168.100.200:8442` desde el celu; si no carga, firewall de Windows en la PC (`netsh advfirewall firewall add rule name="Comandera Print" dir=in action=allow protocol=TCP localport=8442,8443`) o wifi de invitados con aislamiento. Con la cola, igual imprime por la PC.
- **4º parche `impresion-solo-por-la-pc.patch` (09/10, decisión de Manu)**: nadie usa la IP de red. Cada dispositivo prueba Comandera Print en su propia máquina (`127.0.0.1:8443`, `HOST_PC`); la PC del local conecta, los celulares fallan en silencio y mandan todo directo a la cola. Se borró `PrinterStatusBanner.jsx` (banner rojo + "Cambiar dirección") y el campo "Servidor de impresión" de Ajustes (ahora "Buscar impresoras en esta PC"). `server_host` queda en la tabla sin uso. Requisito único: en la PC del local, dashboard abierto + Comandera Print abierto + certificado instalado en esa PC (ya está).
- Pendiente Comandera Print (lado Go, después de un servicio): ping/pong, correrlo como tarea programada que se relanza sola, desactivar suspensión de la PC.

## Últimos cambios (2026-10-08) — 2FA obligatorio DESACTIVADO (decisión de los directivos)

La capa 2 se aplicó el 07/10 (parche 1036cd9 + SQL 31) y el 08/10 los directivos pidieron sacar el QR. SQL-CIERRES 35: `mfa_roles = ''`, `current_app_role()` vuelve a la versión de la capa 1 (sin exigir aal2) y `mfa_roles()` devuelve `{}`, con lo que `MfaGate` deja pasar a todos sin QR ni código. No se tocó el código del front: el panel "Últimos accesos", el chip 2FA y el reset siguen. Para reactivar algún día: `update private.config set valor = 'admin,finanzas' where clave = 'mfa_roles'` y volver a definir `current_app_role()` como en 20261008000000.
Queda activo de la capa 2: cierre por inactividad (12 h roles de `mfa_roles`… ahora vacío → todos 7 días) y el registro de accesos.

## Últimos cambios (2026-10-08) — Seguridad capa 2 (2FA, inactividad, accesos)

**⚠ PENDIENTE DE APLICAR (stand by, decidido el 06/10 a la noche con gente trabajando).** Hacerlo de día, antes del servicio, en el orden de abajo. Mientras tanto NO correr el SQL 31: deja sin datos a admin/finanzas hasta que configuren el código.

Parche `seguridad-capa2.patch` + SQL-CIERRES 31 (= migración 20261008000000). Doc: `docs/SEGURIDAD_CAPA2.md`.
**Orden**: (1) Supabase → Authentication → Multi-Factor Auth → habilitar TOTP (si no, el QR falla), (2) correr 31, (3) `git am` + push, (4) `supabase functions deploy admin-usuarios`.
- `private.config.mfa_roles` = `admin,finanzas`. `current_app_role()` → null para esos roles si el JWT no tiene `aal = 'aal2'`. `rol_declarado()` y `mfa_roles()` para el front. `log_accesos(p_limit)` lee `auth.audit_log_entries`.
- Front: `components/auth/MfaGate.jsx` (alta con QR / desafío) envuelve a PermisosProvider en App.jsx; `hooks/useCierrePorInactividad.js` (12 h / 7 d); `components/personal/AccesosPanel.jsx`; chip 2FA y botón "resetear 2FA" en UsuariosSection; `lib/mfa.js`.
- Edge admin-usuarios: acción `mfa_reset` (auth.admin.mfa.listFactors/deleteFactor + cerrar_sesiones_de_usuario) y campo `mfa` en listar.
- Llave de emergencia `es_admin_permisos_de_emergencia()` NO exige 2FA (a propósito).
- Captcha (Turnstile) quedó fuera por decisión de Manu; rate limits se bajan a mano en Supabase.
- Pendiente capa 3: auditoría de cambios sensibles (menú, permisos, usuarios, facturas), backup restaurable fuera de Supabase, alertas.

## Últimos cambios (2026-10-07) — Seguridad capa 1 (cerrar la base a anon)

Parches `seguridad-capa1-dashboard.patch` y `seguridad-capa1-web.patch` + SQL-CIERRES 29 (diagnóstico) y 30 (= migración 20261007000000).
**Orden**: (1) correr 29, (2) correr 30, (3) `git am` + push de la WEB (si no, la web no puede crear pedidos), (4) dashboard, (5) `supabase functions deploy push-web` y `arca-comprobantes`, (6) secreto push: `PUSH_WEB_SECRET` en Edge Functions → Secrets y el mismo valor en `update private.config set valor = '...' where clave = 'push_web_secret'`.
- `current_app_role()` → null sin sesión. anon: EXECUTE solo en crear_pedido_web, crear_reserva, crear_lista_espera, slots_disponibles; SELECT solo en menu_items, menu_item_variantes, especiales, especial_pasos, aperturas_especiales, envio_config, envio_zonas, reservas_config, reservas_dias, web_config. Policies anon de pedidos/pedido_items borradas. Default privileges: funciones nuevas → authenticated + service_role, nunca public/anon.
- **Si se agrega una tabla/función que la web deba usar, hay que dar el GRANT a anon a mano.**
- `crear_pedido_web()` reemplaza el insert de `Pedidos.tsx`; precio del menú manda; 5 pedidos/10 min por teléfono.
- Vistas con security_invoker (menos vista_jornadas*, que ya lo tenían).
- `private.config` (push_web_url, push_web_secret) + `push_web_post()`; redefinidas notificar_push_pedido, enviar_a_cocina, marcar_item_listo, marcar_tanda_lista.
- Edge: push-web exige `x-push-secret`; arca-comprobantes exige `puede_cobrar()`.
- Pendiente capa 2: 2FA admin/finanzas, captcha+rate limit login, expiración de sesión, rotar token GitHub/service key/VAPID, log de accesos.
- Nota: `web_config` entero es legible por anon (incluye `banco_cuenta`). Mover a una vista pública si molesta.

## Últimos cambios (2026-10-06, 4º parche) — Rediseño "Kiku Noche"

Parche `redisenio-kiku-noche.patch` (94 archivos, solo visual). Sin SQL.
**Aplicar con `git am --keep-cr`**: `src/pages/Login.jsx` tiene CRLF y sin
`--keep-cr` el parche no aplica. (Regla general de ahora en más: si un parche
toca un archivo CRLF, decirle a Manu `--keep-cr`.)
- `index.css`: tokens nuevos. Oscuro: fondo #0B0712, tarjeta #160F24,
  `--accent` violeta #3D2A5C (fondos sólidos con texto blanco),
  `--accent-lift` champagne #E8D4A2 (texto activo/links), `--cta` degradé
  champagne con `--cta-text` oscuro. Claro: papel #F7F3EE, violeta como
  acción. Tokens de estado `--ok/--warn/--bad/--info` (+ `-soft`).
- Regla `[style*="var(--cta)"] { color: var(--cta-text) !important }`: los
  botones principales (antes `linear-gradient(135deg, var(--accent),
  var(--accent-deep))`, ahora `var(--cta)`) toman el texto correcto aunque
  tengan `text-white`. Para botones nuevos usar `background: 'var(--cta)'`
  o la clase `.btn-cta`.
- Fuentes: Cormorant Garamond (h1, marca, clase `font-display`) + Manrope
  (`--font-ui`). Google Fonts en index.html.
- Literales de estado retocados en los .jsx (#f87171→#F2708C, #34d399→#5FD3A3,
  #fbbf24→#F2B35C, #4f8ef7→#7FA6F0, etc.). NO se tocaron: componentes de
  gráficos (recharts usa `fill=` y no acepta var()), `mesaColors.js`,
  `lib/finanzas.js` (colores de categoría), `lib/printing.js`.
- Cómo se verificó: `vite preview` + Playwright con sesión falsa en
  localStorage (`sb-example-auth-token`) y rutas de Supabase mockeadas;
  capturas en /caja /mesas /cocina /menu en ambos temas.

## Últimos cambios (2026-10-06, 3º parche) — Fecha en Caja y refacturar tras NC

Parche `fecha-y-refacturar-tras-nc.patch`. Sin SQL.
- Tarjeta de pedido en Caja: dd/mm hh:mm (antes solo hora).
- `lib/fiscal.js`: `getAuthorizedComprobante()` ahora devuelve solo la factura
  VIGENTE (no anulada por NC por el total). Nuevos `getFacturasAutorizadas`,
  `notasDeFactura` (por `cbte_asociado_id`; NC sin vínculo → única factura),
  `facturaAnulada`, `getComprobantesAnulados`. Con esto un pedido con B
  anulada vuelve a "Facturar + ticket" y se le puede hacer la A.
- OJO al calcular totales: "facturado" debe sumar TODAS las facturas
  (`getFacturasAutorizadas`) y restar las NC aparte; si se usa solo la
  vigente, la NC se resta dos veces. Ya corregido en useFacturacion.stats y
  en reporteContable.

## Últimos cambios (2026-10-06, 2º parche) — Reporte Excel y egresos en Totales

Parche `reporte-excel-contadores.patch`. Sin SQL.
- `src/lib/reporteContable.js`: `armarHojas()` (puro, testeable) +
  `exportarReporteContable()` (import dinámico de `xlsx` 0.18.5 → chunk
  aparte de ~140 KB gz). Hojas: Resumen, Cobros, Pagos, Sueldos por mes,
  Sueldos detalle. Sueldos = egresos categoría `sueldos` agrupados por
  `empleado` (join) y mes de `fecha`.
- `lib/pagos.js`: `cargarEgresosPeriodo(desde, hasta)` — egresos pagados por
  `fecha`; si el embed de empleados falla por RLS, reintenta sin él.
- Caja: botón "Exportar Excel" (solo con `caja_historico`) y la tarjeta
  Totales suma No facturado, Pagado (egresos) y Cobrado − pagado.
- Pendiente: Manu les preguntó a los contadores si necesitan algo más.

## Últimos cambios (2026-10-06) — Bugs de mesas y menú

Parche `bugs-mesas-y-variantes.patch` + SQL-CIERRES 28 (dos migraciones).
- **Aviso a cocina en mesas** (migración 20261006000000): abrir_mesa crea un
  pedido vacío y los triggers de INSERT avisaban ahí. Ahora, si `mesa_id` no
  es null, el INSERT no avisa (ni push `notificar_push_pedido` ni campanita
  `notif_on_pedido_insert`); `enviar_a_cocina` en el PRIMER envío con comida
  manda push type INSERT + fila en `notificaciones` ("🍽️ Nuevo pedido · Mesa
  N", mensaje = detalle). `webNotifs.js` igual (ignora INSERT con mesa_id y
  escucha `notificaciones`). Delivery/take/web sin cambios.
- **Variantes vendidas** (migración 20261006010000): `useMenu.updateItem`
  sincroniza variantes por id (antes borraba y recreaba → FK 23503). FK
  `pedido_items.variante_id` → ON DELETE SET NULL.
- Probado en pgserver (esquema_base + migraciones desde 0817): abrir mesa = 0
  avisos; solo bebida = 0 a cocina; primeros platos = 1 push + 1 campanita;
  agregado = ITEMS_AGREGADOS; delivery igual que antes.
- Nota: mandar SOLO bebidas pone el pedido en 'listo' y al mozo le llega
  "platos listos" (comportamiento previo, no tocado).

## Últimos cambios (2026-10-02) — Facturación ARCA

Parche `factura-a-y-errores-arca.patch` (dashboard). SQL-CIERRES 27 = diagnóstico ARCA.
- **Causa del rechazo "[-1] ARCA no devolvió CAE"** (factura 524, 30/09 21:03):
  `fecha_emision` salía de `toISOString()` (UTC) → después de las 21 h quedaba con
  fecha de mañana. El 30/09 eso dio 01/10 y ARCA rechaza si CbteFch pasa al mes
  siguiente de la fecha de envío. Ahora `fechaHoyAR()` en `lib/fiscal.js`.
- El motivo real de un rechazo viene en las Observaciones (Obs), no en Err: el
  front (`mensajeRechazoArca`) y la Edge Function ahora lo muestran/guardan.
  La Edge Function cambiada requiere `supabase functions deploy arca-comprobantes`.
- Factura A en Cobrar mesa y Cerrar pedido (`components/caja/ElegirComprobante.jsx`,
  helpers en `lib/comprobante.js`). Factura A solo a RI o Monotributo.
- Lint baseline: **31**.

## Últimos cambios (2026-09-29) — Stock en tres niveles

**Estado al cerrar (30/09):** commit `03c3000` pusheado a master (Vercel lo
deployó). Al arrancar la próxima sesión: confirmar con Manu que el SQL 26
está corrido (si no, guardar recetas falla) y revisar un pedido cerrado con
`select stock_descontado, descuento_detalle from pedidos order by created_at
desc limit 5;` para ver que el descuento automático anda.
Doc para el equipo: "Cómo baja el stock en Kiku" (Claude Docs,
https://claude.ai/code/artifact/ab1cd444-5857-45c0-85ae-c6fd70c44f30).

Decisiones de Manu: stock negativo permitido; rolls como stock de servicio
con conteo al cierre; todas las subrecetas pasan a producción intermedia con
stock propio; la venta descuenta al cerrar/cobrar.

- **Niveles**: `stock.tipo_stock` = materia_prima | produccion (intermedia) |
  servicio (rolls armados, unidad "roll"). `recetas.tipo` = final |
  intermedia | servicio, y `recetas.lleva_stock`. Trigger: toda receta que
  lleva stock tiene su ítem (se crea solo, se renombra con la receta).
  `es_subreceta` queda como espejo de `tipo`.
- **LA REGLA** (`explotar_receta()` en SQL y `src/lib/stockNiveles.js` en el
  front, tienen que coincidir): se baja por la receta y se descuenta en el
  primer nivel con stock propio. Roll de 10 piezas: receta final rinde 10 y
  lleva "1" del roll de servicio → vender 5 piezas descuenta 0,5 roll.
- **Venta**: trigger `trg_pedidos_stock_por_estado`. Al pasar a entregado
  descuenta (`descontar_stock_pedido`, movimientos tipo `salida` con
  `pedido_id`); al salir de entregado devuelve. Si falla, el cobro sigue y el
  error queda en `pedidos.descuento_detalle.error`. El descuento desde el
  navegador (flag VITE_ENABLE_ORDER_STOCK_DISCOUNT) se sacó.
- **Producción**: `completar_tarea_produccion` misma firma, pero con receta
  ignora `p_consumos` y calcula con la regla.
- **Conteo**: `registrar_conteo_stock(jsonb, nota)`; botón "Conteo de cierre"
  en Inventario > Servicio. `stock_minimo` en servicio = "Objetivo".
- Editar un ítem de stock ya no manda `stock_actual` (pisaba ventas).
- Arreglado el `.catch()` sobre `supabase.rpc` en `agregarItemsPedido`.
- SQL-CIERRES: 23 (diagnóstico), 24 (crea `registrar_movimiento_stock`, que
  faltaba en la base — CORRIDO), 25 (preview), 26 (migración).
- Probado contra el esquema real de producción (`provision/esquema_base.sql`
  cargado en pgserver con stubs de auth/net) + escenario completo.

## Cambios anteriores (2026-09-16)

Sesión de mantenimiento. Todo pusheado y con SQL corrido. Parches verificados
con `git am` sobre un clon limpio antes de entregar. Lint: la baseline ahora
es **32** (no 31).

**Web** (`kiku-sushi-web`)
1. Header: link "Mediodías" → `/reservar?experiencia=kiku_mediodia`. Se
   ajustó el espaciado entre 1024 y 1400 px para que no se pise con el logo.
2. Kiku Libre (inicio): se sacó la mención al escabeche de entrada.

**Dashboard** (`kiku-sushi-dashboard`)
3. **Menú: ocultar/mostrar un producto ya no borra el precio.** `updateItem`
   escribía `precio: null` en cualquier update parcial. `toggleActive` ahora
   solo toca `activo`. Migración 20260915: trigger que mantiene
   `menu_items.precio_num` como último precio conocido. SQL-CIERRES 14/15/16
   (diagnóstico, recuperación, trigger). Quedaron a mano: HH Aperol, Trucha,
   Tiradito de pejerrey.
4. **Fichaje con confirmación** (migración 20260916000000). Causa real de los
   turnos "cortados": la pantalla fichaba sola al abrirse y Chrome, al
   restaurar la pestaña con `?ficha=TOKEN`, volvía a fichar (salida fantasma
   a mitad de turno; la salida real quedaba como entrada). Ahora el token se
   saca de la URL al instante, vence a los 5 min, y hay botón "Registrar
   ENTRADA/SALIDA". `fichar(p_tipo_esperado, p_corregir_salida)`: valida lo
   confirmado y permite correr una salida por QR de las últimas 10 h
   ("Estoy terminando mi turno"). Aviso de doble escaneo (<30 min).
5. **KDS por plato** (migración 20260916010000): una tarjeta por ítem, tres
   columnas NUEVOS → EN PREPARACIÓN → LISTO PARA SERVIR (botón EN MESA, lo
   marca el mozo; recién ahí desaparece). `menu_items.va_a_cocina` (false en
   bebidas; switch "Pasa por cocina" en Menú). `pedido_items.servido_at`.
   RPCs `tomar_item`, `marcar_item_servido`. El estado del pedido ignora las
   bebidas. Platos (mozo) tiene EN MESA por plato.

## Pendientes

### ▶ MAÑANA (07/10) — hacer de día, antes del servicio, en este orden
1. **Confirmar que anoche se cerró el tema facturas**: SQL 34 corrido, parche
   `factura-anulada-y-sin-duplicados` pusheado (GitHub ya lo tiene: 1c2827c),
   `supabase functions deploy arca-comprobantes` hecho, SQL 33 corrido (antes
   confirmar razón social del pedido 891: "INDIGO IA SAS" / 30719022126).
   Verificar: pedido 904 muestra su Factura A y se reimprime el ticket.
2. **Nota de crédito en ARCA** para la Factura A duplicada 00002-00000002
   (pedido 891, $147.000). Hoy se hace desde Comprobantes en línea; opción:
   agregar al dashboard un botón "NC a factura duplicada" sobre comprobantes
   en estado `anulado` con nota DUPLICADA.
3. ~~Seguridad capa 2~~ APLICADA el 07/10 y el 2FA desactivado el 08/10 (SQL 35). (parche `seguridad-capa2.patch` ya está en la
   carpeta del dashboard + SQL 31): (a) Supabase → Authentication →
   Multi-Factor Auth → habilitar TOTP; (b) `git am` + push del parche y
   esperar Vercel; (c) correr SQL 31; (d) Manu entra y configura su código;
   después el encargado si es admin; (e) `supabase functions deploy
   admin-usuarios`; (f) Rate Limits a 10/5 min y contraseña mínima 10.
   Ver `docs/SEGURIDAD_CAPA2.md`. Revocar el token viejo de GitHub.
4. Probar un pedido real desde kikusushi.ar (capa 1 cambió cómo se crea).
5. ~~Impresión (09/10)~~ HECHO y funcionando. Ver sección 09/10.

### ▶ PRÓXIMA SESIÓN — con qué seguir
- **Pedidos programados (22/12)**: `scripts/kiku-sync.sh am ~/Downloads/pedidos-programados.patch` y esperar a Vercel → **SQL 70** de día, antes del servicio (agrega una regla a `pedidos` y una columna a `pagos`; verificación `2 | t | 2 | 3 | N | M`: N = pedidos ya programados a futuro, M = cobros sin turno de 30 días) → opcional, el **70a** para ver qué pedidos hay que pasar. Después Noe pasa cada pedido que ya cargó: Órdenes → abrir el pedido → «Programar» → día y hora. Preguntar cómo le fue con los de Fiestas (24 y 31). Pendientes que salieron: registrar la devolución de un adelanto, imprimir la comanda el día del pedido, si quieren que los pedidos programados de la web entren al mismo circuito, y abrir `actualizar_datos_pedido` a los roles de la matriz. **La caja chica quedó en espera** (audios de administración del 22/12: fondo fijo de $50.000 para que el encargado no cargue pagos; se le mandó un audio con dos opciones, manual o con «Pasar a caja chica» + origen «Caja chica» en Registrar pago): retomar cuando contesten.
- **Pagos parciales + Cuentas a pagar (21/12, 2)**: ~~parche~~ en GitHub (ea3b135; la web, 9d1ec85). Falta confirmar los SQL 67, 68 y 69. Antes decía: en este orden, **SQL 67** (a cualquier hora) → **SQL 68** de día, antes del servicio (toca `egresos`; necesita el 60 y el 61; verificación `2 | 2 | t | t | t | 0`) → `scripts/kiku-sync.sh am ~/Downloads/pagos-parciales-y-cuentas-a-pagar.patch` (trae los dos commits del dashboard) y esperar a Vercel → **SQL 69** (la verificación lista qué roles ven Pagos, Proveedores y Cuentas corrientes) → en Personal → Permisos, destildar Pagos a los roles que no lo tengan que ver. Confirmar con Manu que los SQL 61–67 están corridos en producción. Si piden más: pago parcial desde la ficha del proveedor, parciales en compras con tarjeta, o un reporte de "cuánto se le debe a cada proveedor" (hoy está en la ficha de cada uno).
- **Especial Fiestas (21/12)**: `scripts/kiku-sync.sh am ~/Downloads/web-especial-fiestas.patch` (va solo a la web) y esperar a Vercel; mirar kikusushi.ar en el celular. La preventa cierra el 23/12. Preguntar por lo pendiente de confirmar con Noe (retiro del 24, reservas del 24 y el 31). Si Noe se topa con "Solo un administrador puede reabrir turnos de caja": `reabrir_turno()` sigue siendo solo admin, a propósito; se cambia igual que esta si lo piden. Después del 1/1 la sección de Fiestas ya no se ve: no hace falta sacarla.
- **Horario del Omakase (30/11)**: en este orden, **SQL 65** (si no se corrió) → **SQL 66**, de día, antes del servicio (verificación `3 | t | t | {5,6} | los turnos de noche`) → `scripts/kiku-sync.sh am ~/Downloads/omakase-horario.patch` (dashboard) → `scripts/kiku-sync.sh am ~/Downloads/web-omakase-horario.patch` (va solo al repo de la web) y esperar a que Vercel publique → recién ahí, Ajustes → Configuración → Reservas → «Omakase». Ojo: con el SQL 66 corrido el Omakase ya no se reserva por la web al mediodía. El mensaje para la dueña (WhatsApp) quedó en el chat del 30/11. La pestaña Reservas la ven solo admin y finanzas: si la dueña entra con otro rol, hay que habilitársela.
- **Horario del Kiku Libre (30/11)**: ~~parches~~ en GitHub (dashboard 45ede98, web 46301a5). Falta confirmar el **SQL 65**. Antes decía: en este orden, **SQL 65** de día, antes del servicio (verificación `3 | t | t | {3,4} | los turnos de noche`) → `scripts/kiku-sync.sh am ~/Downloads/kiku-libre-horario.patch` (dashboard) → `scripts/kiku-sync.sh am ~/Downloads/web-kiku-libre-horario.patch` (el script lo manda solo al repo de la web porque el nombre dice "web") y esperar a que Vercel publique → recién ahí, Ajustes → Configuración → Reservas → «Kiku Libre». Ojo: con el SQL corrido, el Kiku Libre ya no se puede reservar por la web al mediodía (antes el formulario lo dejaba). Si quieren que el horario de la página se arme solo con los turnos, hay que preguntar hasta qué hora (el "23:40, cierra la barra" no sale de ningún turno).
- **Descuento de stock (27/11)**: ~~parche~~ en GitHub (46a7e40). Falta confirmar el **SQL 64**. Antes decía: `scripts/kiku-sync.sh am ~/Downloads/control-descuento-stock.patch` + **SQL 64** de día, antes del servicio (crea disparadores en `pedido_items` y `stock`; verificación `4 | 3 | t | t`). Después, lo que de verdad arregla el reclamo es de carga: Inventario → «Descuento» → pestaña «Sin conectar», de arriba para abajo (las bebidas y los combinados primero), marcar «No lleva stock» en Cubierto y las promos, y después la pestaña «Inventario sin conectar» → Bebidas. Preguntarle a Manu cómo quedó el porcentaje. Pendientes que salieron: (1) **Sushi Vino Libre no descuenta** (va por rondas): se puede conectar el producto a una receta "consumo promedio por persona" que arme cocina, o descontar por plato pedido en las rondas si algún día se cargan; decidir con ellos. (2) Las copas de vino necesitan la fracción de botella (0,2 si salen 5 copas): cargarlo a mano con «Elegir…». (3) `updateReceta` en dos pasos (ver Trampas). (4) Si aparecen ítems de Inventario duplicados (el vino viejo conectado y el nuevo cargado por administración sin conectar), hacer una herramienta para unificarlos. (5) El control compara por el nombre exacto para el gemelo carta/delivery; si los nombres difieren ("Kiku 15" vs "Kiku 15 pzas") no lo propone y hay que elegirlo.
- **Excel de Inventario (26/11, sin SQL)**: ~~parche~~ en GitHub (8e00914). Si piden más: una hoja por categoría con todo el inventario, o cargar el Excel con lo contado de vuelta al sistema (hoy se carga con «Contar»).
- **Ficha del empleado con carnet (25/11)**: ~~parche~~ en GitHub (04a39ff). Falta confirmar el **SQL 63**. Antes decía: `scripts/kiku-sync.sh am ~/Downloads/ficha-empleado-carnet.patch` + **SQL 63** (a cualquier hora; verificación `4 | 3`). Después, administración carga en cada ficha la fecha de nacimiento, el domicilio y el vencimiento del carnet (y borra esos datos de Notas). Si piden más: la foto del carnet, aviso de cumpleaños, o avisarle también al empleado al fichar.
- **Fichar sin QR (23/11)**: ~~parche~~ en GitHub (52abc33). Falta confirmar el **SQL 62**. Antes decía: `scripts/kiku-sync.sh am ~/Downloads/fichar-sin-qr.patch` + **SQL 62** (cualquier hora, mejor fuera del servicio). Si la tercera columna de la verificación da `f`, en Personal → QR del local → «Capturar ubicación» parado en el local. Después, que el empleado de la cámara rota pruebe «No puedo escanear el QR». Si piden más: un link fijo para WhatsApp (ya existe: «Copiar» en QR del local, pero se puede reenviar), o que el encargado apruebe las marcas sin QR.
- **IVA de las compras + gastos fijos en el Cash flow (18/11, 3)**: ~~parches~~ en GitHub (30bfec8 tarjeta, d743642 IVA). Falta confirmar el **SQL 61**. Antes decía: primero `tarjeta-credito.patch` (si no está en GitHub), después `scripts/kiku-sync.sh am ~/Downloads/iva-compras-y-cashflow.patch` y el **SQL 61** de día, antes del servicio (la verificación tiene que dar `3 | t | 2`). Después: que Yamile cargue el IVA de las facturas A de este mes con el lápiz en Caja → Pagos. Preguntarle a Manu si los contadores quieren también percepciones de IVA / IIBB por factura (hoy van dentro de "Sin IVA (neto y otros)") y el tipo de comprobante (A/B/C).
- **Tarjeta de crédito (18/11, sin SQL)**: ~~parche~~ en GitHub (30bfec8). Falta, en el local: la póliza y Meta, en «Gastos fijos» → lápiz → medio previsto «Tarjeta crédito», y con el lápiz el pendiente de noviembre de cada uno (medio «Tarjeta crédito», estado Pendiente); al pagar la tarjeta, «Pagar el resumen». Si cargan intereses del resumen: pendiente, Comisiones y financieros, Tarjeta crédito. Lo que se puede ofrecer después: varias tarjetas (hoy es una sola bolsa), o el día de cierre/vencimiento de la tarjeta para que el vencimiento se ponga solo.
- **Gastos fijos (18/11)**: ~~parche + SQL 60~~ HECHO (34951c9; en la captura del 18/11 ya se ven los «fijo»). Después: que administración cargue sus gastos fijos (alquiler el 10, autónomos el 5, F931, servicios…) desde Caja → Pagos → «Gastos fijos», o tildando «Se repite todos los meses» al registrar el pago de este mes. Ojo con la captura del 18/11: el F931 de noviembre se cargó con vencimiento 09/11 (ya vencido); si vence el 09/12, corregirlo. ~~que el cash flow use los gastos fijos para los meses que vienen~~ HECHO (18/11, 3). Lo que se puede ofrecer después: avisos de vencimiento (campanita o mail).
- **Canje, Disponible hoy y margen sin IVA (17/11)**: ~~parche~~ pusheado (c663a69; en la captura del 18/11 ya se ve el eco del monto). Falta confirmar que corrió el **SQL 59**. Después: (1) en Caja → Pagos, corregir las dos facturas de vinos pendientes (lápiz → Medio de pago "Canje (no sale plata)") y, si la bodega va a consumir la cata en el local, crearle la cuenta en Dinero → Cuentas corrientes; (2) que Yamile cargue el saldo del Galicia y de Mercado Pago en Finanzas → Resumen → Disponible hoy; (3) mirar Producto → Recetas: los márgenes bajan varios puntos y puede haber platos nuevos en rojo, conviene revisarlos con el dueño. Preguntarle a Manu: si los costos de Inventario venían cargándose sin IVA (si alguien cargó precios con IVA, esos costos están 21 % arriba: se corrigen solos con la próxima boleta), y **en qué unidad está "Tapas Empanadas Copetín" en Inventario** (en la captura decía "u" a $1.082: parece el paquete; si las recetas descuentan tapas sueltas, el costo de la receta está mal) — no se pudo verificar desde acá. Lo que quedó afuera y se puede ofrecer: vincular el canje de una factura con la cuenta corriente del proveedor en un solo paso, conciliación (subir el extracto del banco) y el **IVA de las compras** (guardar neto + IVA de cada factura de proveedor; el aviso de la boleta ya detecta el 21 %).
- **Pedidos de administración (16/11)**: ~~parche~~ pusheado (fee8bf6) y SQL 58 corrido (se ve en las capturas del 17/11). Preguntarle a Manu: (1) si Yamile pudo corregir los cierres del 16/10 y del 09/11 y cuánto era en realidad el retiro de $11.600.000; (2) qué decidió sobre "Tarjeta de crédito" (si paga el resumen y quiere la categoría, sumarla: `CATEGORIAS` en `finanzas.js`, `GRUPOS` en `cashflow.js` y el check `egresos_categoria_check`, como se hizo con `comisiones` en el SQL 55); (3) si quieren cambiarle el mail a un usuario sin recrearlo. El manual que usa Yamile es el Google Doc; el de Claude Docs quedó como origen. **IVA de las ventas (13/11)**: ~~parche~~ pusheado (87fecbd); falta confirmar que corrió el SQL 57.
- **IVA de las ventas (13/11)**: `scripts/kiku-sync.sh am ~/Downloads/iva-ventas.patch` y correr **SQL 57** (cualquier orden; el SQL solo crea una función de lectura, se puede correr a cualquier hora). Pedirle a Manu que corra el `57a` y lo coteje con ARCA, y que mire en Caja si aparece el aviso de "puede haber más pedidos" en la vista de 7 días: si aparece, pasar los Totales de Caja a una suma en la base (ver "Trampas"). Lo que quedó afuera y hay que ofrecer: **IVA de las compras** (crédito fiscal). Hoy un pago a proveedor guarda solo el total; para que el sistema muestre "IVA a pagar = ventas − compras" hay que sumar al formulario de Registrar pago el tipo de comprobante (A / B / C / sin factura), el neto y el IVA (y percepciones, si los contadores las quieren), y una hoja "IVA compras" en el Excel. Es más carga para quien registra los pagos: definirlo con los contadores antes de programar.
- **Stock etapa 1 (13/11)**: correr **SQL 56** → `scripts/kiku-sync.sh am ~/Downloads/stock-compras.patch`. Después, en Personal → Permisos, darle al rol de administración Caja, Pagos, Finanzas, Inventario y Proveedores. Recomendado antes de mirar faltantes: correr `56a` (productos sin precio, stock negativo) y hacer un conteo general. Preguntarle a Manu cómo le fue a la persona nueva con el manual y qué pidió el dueño: lo que sigue es la **etapa 2** (foto de la boleta → la IA propone los renglones, con este mismo formulario para revisar y confirmar) y, si lo piden, costo de los elaborados en el reporte y conversión caja/bolsa → unidad por proveedor.
- **Cash flow (12/11)**: correr **SQL 55** → `scripts/kiku-sync.sh am ~/Downloads/cashflow-mensual.patch`. Manu se lo muestra a administración y vuelve con cambios: lo más probable es que pidan otro agrupamiento de categorías (`GRUPOS` en `src/lib/cashflow.js`), ingresos abiertos por canal o medio, o gastos fijos que se repitan solos (hoy se completan con el botón del calendario). Correr el `55a` y, si algún mes pasa de 1000 cobros, arreglar el Resumen (ver hallazgo).
- **Cuentas corrientes (12/11)**: ~~SQL 54 + `cuentas-corrientes.patch`~~ HECHO (3203c4d en GitHub, Manu confirmó). Queda del lado del local: Dinero → Cuentas corrientes → crear la cuenta de la revista con el monto acordado y sus datos fiscales, y cargar con "Agregar consumo" lo ya consumido (el primer canje fue de $117.700; el `54a` lista los pedidos viejos cerrados con 100 % de descuento). Probar con una mesa real: Cobrar → Cuenta corriente. Si a algún rol que cobra (uno creado desde Permisos) no le aparece el medio, revisar que tenga Mesas o Caja con edición. Pendiente de definir con los contadores: cómo facturan el canje. Ideas si lo piden: avisar cuando una cuenta está por vencer o por agotarse; registrar el canje como gasto de marketing.
- **Pedidos lunes (02/11)**: correr SQL 53 (es lo que arregla el rechazo; sin SQL el parche no cambia nada) + aplicar los dos parches.
- **Hardening (01/11)**: `kiku-sync am hardening-dashboard.patch` y `hardening-web.patch`; después el checklist §8 de `docs/SEGURIDAD_HARDENING.md` (SQL 49→50→52→51, secretos, redeploy de Edge, BACKUP_PASSPHRASE, pg_cron, Auth). Fase 1 completa en 30 días; siguiente paso de código: auditoría de cambios sensibles (capa 3) y `npm audit fix`.
- **Roles nuevos (01/11)**: `kiku-sync am roles-de-la-tabla.patch` + `supabase functions deploy admin-usuarios` (desde la Mac/PC con Supabase CLI logueada, o pegando `supabase/functions/admin-usuarios/index.ts` en el editor de Edge Functions del panel de Supabase). Después: Equipo → Usuarios → asignar "produccion" al login nuevo y revisar en Permisos qué ve ese rol. Wi-Fi: esperar el diagnóstico de Noe.
- **Facturas PDF (29/10)**: ~~facturas-pdf.patch~~ pusheado (0bcb9c8). Falta `kiku-sync am facturas-editar-cliente.patch`. Probar en Caja con una factura real: botón PDF → modal → cambiar nombre → PDF y ticket.
- **Stock desde la carta (24/10)**: `scripts/kiku-sync.sh am vinculos-stock-menu.patch` (Mac) + correr **SQL 48** en Supabase. Después, en Menú → editar producto → "Stock que descuenta": cargar las bebidas (lata → ítem de inventario) y los productos con variantes x2/x4/x6 (una receta, cantidad por variante). Verificar con un pedido real: `select stock_descontado, descuento_detalle from pedidos order by created_at desc limit 3;`.
- **Repo como fuente de verdad (21/10)**: aplicar `repo-fuente-de-verdad.patch` (dashboard) y `web-limpieza-y-gitattributes.patch` (web), borrar los sueltos de Desktop\kiku, hacer la puesta a punto de la Mac (`docs/DOS-MAQUINAS.md`). A partir de ahí Claude lee CONTEXTO.md del repo y lo actualiza dentro del parche del dashboard.
- **Cierre de caja (21/10)**: `git am cierre-contado-no-negativo.patch` + push. Correr SQL 47 y corregir el origen de los pagos en efectivo del 20/10 (o cargar el ingreso que faltó) antes de cerrar ese turno; si no, cerrar con contado real (0) y queda sobrante de $260.000.
- **Cuentas del negocio (20/10)**: correr SQL 46 → `git am pagos-cuentas-negocio.patch` + push → en Configuración → Negocio revisar las dos cuentas sembradas (Galicia, Mercado Pago KIKU SUSHI) y cargar las que falten.
- ~~Combos (19/10)~~ HECHO (2296fc9 en GitHub; confirmar SQL 45 corrido).
- **Kiku Libre con vino (18/10)**: aplicar `web-kiku-libre-vino.patch` + push; en el dashboard Menú → Kiku Libre poner precio 60000. Verificar kikusushi.ar/sushi-libre.
- **Del doc "dash kiku", lo que FALTA (repaso 18/10, detalle en Project `kiku/PEDIDOS_EQUIPO.md`)**: (1) Checklist: sección nueva, por perfil (admin/finanzas/cocina/mozos), habilitada en todos los perfiles, con resumen en la página de inicio junto a las tareas de producción — hay que definirla con Sofi/Chino antes de programar. (2) Caja: al clickear una orden mostrar los datos del cliente (hoy solo despliega el cobro); el recuadro de datos fiscales (CUIT/PV/comandera) está como chips grises a la izquierda, pidieron naranja arriba a la derecha. (3) Menú → Ajustar precios: botón "igualar delivery/takeaway al salón" para los productos iguales (no existe; solo hay % y monto). (4) Liquidación: poder editar un turno abierto (hoy solo se puede borrar; el lápiz exige salida). (5) Proyección de pagos: pagos fijos recurrentes / cuotas no existen (solo pagos futuros sueltos). (6) Redondeo a 30 min: se resolvió distinto (minutos exactos desde 22/08) — confirmar con el equipo que les sirve así.
- **Fichas (15/10)**: ~~SQL 43 + parche unidad/reventa~~ HECHO (7c26509). ~~buscador de ingredientes~~ HECHO (0e2e01e).
- **Combos por piezas (15/10)**: SQL 44 (`44-combos-por-piezas.sql`) + parche `combos-por-piezas.patch` (base ff479d9). `combo_items.piezas_por_unidad` (NULL = unidades de receta; valor = cantidad en piezas, una unidad trae N). Botón "unid./piezas" por fila en ComboModal. Combos no descuentan stock, solo costeo.
- **Caja > Pagos (15/10)**: ~~parche `pagos-buscador.patch`~~ HECHO (ff479d9) (lupa para buscar pagos por nombre/proveedor/empleado/medio/monto, filtra sobre el período elegido; `PagosPanel.jsx`). Después mirar Producto → Recetas: pestaña "Bebidas y reventa" tiene que tener las ~40 bebidas; si alguna quedó en Productos finales, editarla y tildar "Reventa".
- **Anticipación + legibilidad (14/10)**: ~~dashboard~~ pusheado (036c0b5); web pusheada (06aa158). Falta solo confirmar que corrió el SQL 42. SQL 42 + `dashboard-reservas-anticipacion.patch` (dashboard, base 59c9a27) y en la web, en este orden, `web-reservas-anticipacion.patch` y `web-formularios-legibles.patch` (base 5fcace3). Después de deployar: ver kikusushi.ar/reservar y /pedidos desde el celular.
- **Bugs 13/10**: parche `arreglos-usuarios-stock-fichajes.patch` pusheado (c283154). Confirmar que SQL 39 se corrió y `supabase functions deploy admin-usuarios` se hizo. Usuario raro = escáner automático (`bee@…oastify.com`, 10/09, sin rol, nunca entró): borrado por Manu el 13/10. Falta: apagar "Allow new users to sign up" en Supabase → Authentication → Providers → Email; ~~correr **SQL 41** + parche `seguridad-sin-rol-sin-acceso.patch`~~ HECHO el 14/10 (SQL corrido, commit 59c9a27 en GitHub).
- **Pedidos lunes (12/10)**: aplicar SQL 38 + los dos parches `*-pedidos-dias-propios.patch`.
- **Mediodías (10/10)**: parches YA en GitHub. Falta confirmar: SQL 37 corrido, subir las 6 placas desde Menú → Mediodías y prender la sección; actualizar precios de los menús de mediodía en Configuración → Reservas. Verificar en kikusushi.ar: header "Mediodías", /mediodias, bloque del home, footer "Lun–Sáb".
- **Verificar en servicio real** la cola: que las comandas desde celulares salgan solas en la PC
  y que el cartelito "Impreso desde un celular" aparezca. Si algo falla, en la PC el pop-up
  muestra el motivo (Reintentar / Descartar); en Supabase, `select * from cola_impresion order by creado_at desc`.
- **Comandera Print lado Go** (un día sin servicio): ping/pong en el websocket, correrlo como
  tarea programada de Windows que se relanza sola, desactivar suspensión de la PC. Y ver si
  conviene que la cola la consuma el .exe directo (sin dashboard abierto) con un token en
  `private.config` + RPC para anon: hoy depende de que el dashboard esté abierto en la PC.
- **Limpieza opcional**: `server_host` en `impresion_config` ya no se usa; `docs/IMPRIMIR_SIN_GGEZPRINT.md`,
  `GUIA-IP-FIJA-PC-IMPRESORA.md` y `comandera-print/INSTRUCCIONES.md` hablan de IP/certificado en
  celulares: actualizar cuando haya tiempo (ya no hace falta nada de eso).
- GitHub: la credencial de Windows quedó logueada con la cuenta que SÍ tiene acceso (se borró
  `manuelcarreras-cloud`). Si vuelve el 403 en push: `cmdkey /delete:"git:https://github.com"` y
  reloguear.

### Después
- Capa 3: auditoría de cambios sensibles (menú, permisos, usuarios,
  facturas), backup restaurable fuera de Supabase, alertas al celular.
- Web: link "Mediodías" y sacar el escabeche nunca llegaron a GitHub (los
  parches del 15/09 se perdieron); rehacer.
- Rediseño: gráficos de Analíticas, colores de mesas y de categorías de
  pagos siguen con la paleta vieja.
- Contadores: preguntar si necesitan algo más en el Excel.
- Stock: recetas de rolls de servicio, 289 productos sin receta, combos.
- `web_config` entero legible por anon (incluye `banco_cuenta`).

### Fichajes: Manu confirmó el 29/09 que quedaron OK (diagnóstico 22 limpio)
### (lo de abajo queda como historial)
- [ ] **Vanina Romero**: marcas invertidas desde el 08/08 (entra ~17:00 como
      salida, sale ~01:15 como entrada). El sistema le cuenta turnos de 15 a
      112 h. Confirmar horario real y armar SQL que invierta las marcas.
      Revisar si esas semanas figuran "pagado" (horas de más).
- [ ] **Facundo Godoy**: 12/08 invertido (00:04→18:04 = 18 h). Salida del
      21/08 y del 15/09 sin fichar → cargar a mano.
- [ ] **Sofía Rodríguez**: doble escaneo al llegar (turnos de 12–22 min) y sin
      salida real. Cargar salidas a mano.
- [ ] **Máximo Sinturión**: cruces del 16/08 y 20/08.
- [ ] Mejora propuesta: que Liquidación muestre a los empleados con jornada
      abierta ("turno abierto, sin sumar") en vez de esconderlos.

### KDS (recién deployado, ver en servicio real)
- [ ] Revisar en la tablet que las 3 columnas entren; ajustar si queda apretado.
- [ ] Revisar la lista de "Sin cocina" en Menú (la regla automática fue por
      categoría: bebidas, vinos, tragos, cafés, infusiones).

### Stock (después del 26)
- [ ] Cargar recetas de "Roll de servicio" y vincular cada producto final
      (rinde = piezas por roll, ingrediente = 1 roll de servicio).
- [ ] Revisar las unidades de los ítems de intermedia creados en "porc".
- [ ] 289 productos activos del menú sin receta: no descuentan nada.
- [ ] Trigger viejo `trigger_descontar_stock` en pedido_items (tablas
      ingredientes/escandallo): evaluar sacarlo.
- [ ] Combos no descuentan stock (no tienen vínculo con el menú).

### Bugs encontrados en la auditoría del 29/09 (sin arreglar)
- [x] Mesas: a cocina le suena al ABRIR la mesa, no al mandar platos. (06/10)
- [x] Menú: editar un producto con variantes vendidas falla (FK). (06/10)
- [ ] Clientes: sin cumpleaños no se puede guardar (`cumpleanos: ''`).
- [ ] Finanzas/Pagos: "150.000" se guarda como $150 (`Number()`).
- [ ] Caja: re-cerrar un turno viejo pisa `cierre_at` y desordena el arrastre.
- [ ] Liquidación: esconde a quien solo tiene un turno abierto.

### De antes, sin tocar
- [ ] `3-revisar-grupo-b.sql`: 6 turnos con esperado distinto sin huella ×100.
- [ ] `caja_historico` es restricción de pantalla, no de datos.
- [ ] Pilotos Comandera (Etapa 1), dominio comandera.com.ar, Instagram, INPI.
- [ ] Zona de envío automática por dirección (geocoding).
- [x] 11 archivos `.patch` viejos commiteados en la raíz del dashboard y 36
      `.fuse_hidden*` en la web: limpiados el 21/10.
