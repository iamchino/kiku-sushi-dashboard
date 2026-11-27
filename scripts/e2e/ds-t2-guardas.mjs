// Que un producto no deje de descontar sin que nadie se entere (27/11, SQL 64):
//  · Inventario no deja borrar un ítem en uso y dice quién lo usa.
//  · Menú no pisa «Stock que descuenta» si no lo pudo leer (o si todavía no cargó).
//  · Recetas avisa qué productos dejan de descontar si se borra la receta.
//  · Caja: editar un pedido entregado sin tocar los renglones no los recrea;
//    cambiando una cantidad, el stock se ajusta.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkds'
const sql = (q) => sqlBase(q, DB)
const SHOTS = process.env.SHOTS || ''
const stock = (nombre) => sql(`select trim(trailing '.' from trim(trailing '0' from stock_actual::text)) from stock where nombre = '${nombre}'`)
const ROLL = 'a6000000-0000-0000-0000-000000000007'
const vinculosRoll = () => sql(`select count(*) || '|' || coalesce(max(receta_id::text), '') from menu_item_stock_vinculos where menu_item_id = '${ROLL}'`)
// El agua de la carta, conectada a su botella.
sql(`insert into menu_item_stock_vinculos (menu_item_id, stock_id, cantidad) values ('a6000000-0000-0000-0000-000000000001','c6000000-0000-0000-0000-000000000001', 1)`)

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1100 } })

console.log('— Inventario: borrar un ítem')
await page.goto(BASE + '/stock', { waitUntil: 'networkidle' })
const dlg = page.locator('[data-borrar-stock]')
await page.locator('[data-borrar-item="Salmón"]').click()
await dlg.locator('[data-borrar-en-uso]').waitFor({ timeout: 15000 })
let txt = (await dlg.innerText()).replace(/\s+/g, ' ')
check('el salmón está en recetas: no se puede eliminar, y dice en cuáles', txt.includes('No se puede eliminar') && txt.includes('Recetas que lo llevan: Philadelphia Roll, Roll salmón')
  && txt.includes('deja de descontar stock'), txt)
check('no ofrece «Eliminar»', await dlg.locator('[data-borrar-confirmar]').count() === 0)
if (SHOTS) await page.screenshot({ path: `${SHOTS}/descuento-4-no-se-puede-borrar.png` })
await dlg.getByRole('button', { name: 'Entendido' }).click()
await page.locator('[data-borrar-item="AGUA CON GAS"]').click()
await dlg.locator('[data-borrar-en-uso]').waitFor({ timeout: 15000 })
txt = (await dlg.innerText()).replace(/\s+/g, ' ')
check('el agua la descuenta un producto de la carta: lo dice', txt.includes('Productos de la carta que lo descuentan: Agua c/gas (Carta)'), txt)
await dlg.getByRole('button', { name: 'Entendido' }).click()
check('siguen los dos', sql("select count(*) from stock where nombre in ('Salmón','AGUA CON GAS')") === '2')
await page.locator('[data-borrar-item="Servilletas"]').click()
await dlg.locator('[data-borrar-confirmar]:not([disabled])').waitFor({ timeout: 15000 })
txt = (await dlg.innerText()).replace(/\s+/g, ' ')
check('lo que nadie usa se puede eliminar, y lo dice', txt.includes('No lo usa ningún producto de la carta ni ninguna receta.'), txt)
await dlg.locator('[data-borrar-confirmar]:not([disabled])').click()
await dlg.waitFor({ state: 'detached', timeout: 15000 })
check('eliminado', sql("select count(*) from stock where nombre = 'Servilletas'") === '0')
// Si igual llega a la base (otra pestaña, una versión vieja), la base lo frena.
const directo = (() => { try { sql("delete from stock where nombre = 'Salmón'"); return 'se borró' } catch (e) { return String(e.stderr || e.message) } })()
check('y la base tampoco deja borrar uno en uso', /No se puede borrar «Salmón»: está en uso \(recetas: Philadelphia Roll, Roll salmón\)/.test(directo), directo.slice(0, 200))

console.log('— Menú: guardar un producto no le borra lo que descuenta')
check('el roll descuenta por su receta', vinculosRoll() === '1|d6000000-0000-0000-0000-000000000001', vinculosRoll())
await page.goto(BASE + '/menu', { waitUntil: 'networkidle' })
const editar = page.locator('[data-editar-producto="Roll salmón"]')
const precio = () => sql(`select precio from menu_items where id = '${ROLL}'`)
const guardar = async (valor) => {
  await page.locator('input[name="precio"]').fill(valor)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.locator('input[name="precio"]').waitFor({ state: 'detached', timeout: 15000 })   // el modal se cierra al terminar
}
await editar.click()
await page.getByText('Al vender 1 baja', { exact: false }).waitFor({ timeout: 15000 })
await guardar('9500')
check('cambiar el precio: queda el precio nuevo y el mismo vínculo', precio() === '9500' && vinculosRoll() === '1|d6000000-0000-0000-0000-000000000001', `${precio()} ${vinculosRoll()}`)

// La lectura de los vínculos falla (señal mala): antes se guardaba la lista vacía.
await page.route('**/rest/v1/menu_item_stock_vinculos*', route => route.request().method() === 'GET'
  ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'se cortó' }) }) : route.continue())
await editar.click()
await page.locator('[data-vinculos-sin-cargar]').filter({ hasText: 'No pude leer' }).waitFor({ timeout: 15000 })
check('si no pudo leer lo que descuenta, lo dice', (await page.locator('[data-vinculos-sin-cargar]').innerText()).includes('No pude leer qué descuenta este producto. Podés guardar el resto: lo que descuenta queda como estaba.'))
await guardar('9800')
check('y al guardar no lo toca', precio() === '9800' && vinculosRoll() === '1|d6000000-0000-0000-0000-000000000001', `${precio()} ${vinculosRoll()}`)
await page.unroute('**/rest/v1/menu_item_stock_vinculos*')

// La lectura tarda y se guarda antes de que llegue.
await page.route('**/rest/v1/menu_item_stock_vinculos*', async route => {
  if (route.request().method() === 'GET') await new Promise(r => setTimeout(r, 2500))
  await route.continue().catch(() => {})
})
await editar.click()
await page.locator('[data-vinculos-sin-cargar]').waitFor({ timeout: 15000 })
check('mientras carga, lo dice', (await page.locator('[data-vinculos-sin-cargar]').innerText()).includes('Cargando qué descuenta…'))
await guardar('9900')
check('guardar antes de que cargue tampoco lo borra', precio() === '9900' && vinculosRoll() === '1|d6000000-0000-0000-0000-000000000001', `${precio()} ${vinculosRoll()}`)
await page.waitForTimeout(2600)
await page.unroute('**/rest/v1/menu_item_stock_vinculos*')

// Y cambiarlo desde Menú sigue andando: sacarle la receta y ponerle salmón directo.
await editar.click()
await page.getByText('Al vender 1 baja', { exact: false }).waitFor({ timeout: 15000 })
const seccion = page.locator('form').filter({ hasText: 'Stock que descuenta' })
await seccion.locator('button[aria-haspopup="listbox"]').filter({ hasText: 'Roll salmón' }).click()
await page.getByPlaceholder('Escribí para buscar…').fill('salmon')
await page.locator('[role="listbox"]').getByText('Salmón', { exact: true }).click()
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.locator('input[name="precio"]').waitFor({ state: 'detached', timeout: 15000 })
check('cambiar el vínculo desde Menú', sql(`select count(*) || '|' || max(stock_id::text) from menu_item_stock_vinculos where menu_item_id = '${ROLL}'`) === '1|c6000000-0000-0000-0000-000000000006')
sql(`select menu_item_guardar_vinculos('${ROLL}', '[{"receta_id":"d6000000-0000-0000-0000-000000000001","cantidad":1}]'::jsonb)`)

console.log('— Recetas: borrar una receta que un producto usa')
await page.goto(BASE + '/recetas', { waitUntil: 'networkidle' })
await page.locator('[data-borrar-receta="Roll salmón"]').click()
await page.locator('[data-receta-en-uso]').waitFor({ timeout: 15000 })
txt = (await page.locator('[data-receta-en-uso]').innerText()).replace(/\s+/g, ' ')
check('avisa qué producto deja de descontar', txt === 'Ojo: un producto de la carta descuenta stock por esta receta (Roll salmón · Carta). Si la eliminás, deja de descontar.', txt)
await page.getByRole('button', { name: 'Cancelar' }).click()
await page.locator('[data-borrar-receta="Philadelphia Roll"]').click()
await page.getByText('se eliminará permanentemente').waitFor({ timeout: 15000 })
await page.waitForTimeout(500)
check('una receta que nadie usa no avisa nada', await page.locator('[data-receta-en-uso]').count() === 0)
await page.getByRole('button', { name: 'Cancelar' }).click()

console.log('— Caja: corregir un pedido entregado')
const PED = '16000000-0000-0000-0000-000000000001'
const ids = () => sql(`select string_agg(id::text, ',' order by id) from pedido_items where pedido_id = '${PED}'`)
const movs = () => sql(`select count(*) from stock_movimientos where pedido_id = '${PED}'`)
const idsAntes = ids(), movsAntes = movs()
check('el pedido de la mesa 5 descontó el salmón del roll', stock('Salmón') === '9.9' && movsAntes === '1', `${stock('Salmón')} ${movsAntes}`)
await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
const abrirEdicion = async () => {
  await page.locator('xpath=//span[normalize-space()="Mesa 5"]/ancestor::*[.//button[normalize-space()="Editar"]][1]//button[normalize-space()="Editar"]').click()
  await page.getByText('Editar pedido', { exact: true }).waitFor({ timeout: 15000 })
  await page.waitForTimeout(600)   // carga la carta para los desplegables
}
const form = page.locator('form').filter({ hasText: 'Editar pedido' })
const guardarPedido = async () => {
  await form.getByRole('button', { name: 'Guardar', exact: true }).click()
  await form.waitFor({ state: 'detached', timeout: 15000 })
}
await abrirEdicion()
await form.locator('input[max="100"]').fill('10')
await guardarPedido()
check('cambiar solo el descuento no recrea los renglones ni mueve el stock', ids() === idsAntes && movs() === movsAntes && stock('Salmón') === '9.9'
  && sql(`select descuento_porcentaje::int from pedidos where id = '${PED}'`) === '10', `${ids() === idsAntes} ${movs()} ${stock('Salmón')}`)
await abrirEdicion()
// El renglón del roll: el que tiene elegido «Roll salmón» en el desplegable.
const renglones = form.locator('div.grid').filter({ has: page.locator('select') })
const cual = await renglones.evaluateAll(els => els.findIndex(el => /^Roll salmón/.test(el.querySelector('select').selectedOptions[0]?.textContent || '')))
await renglones.nth(cual).locator('input[type="number"]').first().fill('3')
await guardarPedido()
check('cambiar una cantidad (1 roll → 3) ajusta el stock', stock('Salmón') === '9.7'
  && sql(`select stock_descontado from pedidos where id = '${PED}'`) === 't', stock('Salmón'))
// Es lo mismo que reabrir el pedido y cerrarlo: descuenta con lo que cada
// producto tiene conectado HOY. El agua no estaba conectada cuando se cerró.
check('y descuenta con lo conectado hoy (las 5 aguas, que al cerrarse no bajaban)', stock('AGUA CON GAS') === '39', stock('AGUA CON GAS'))
check('queda anotado en los movimientos: devolución y venta', sql(`select string_agg(tipo || ' ' || trim(trailing '.' from trim(trailing '0' from cantidad::text)), ', ' order by created_at, cantidad) from stock_movimientos where pedido_id = '${PED}'`) === 'salida 0.1, entrada 0.1, salida 0.3, salida 5',
  sql(`select string_agg(tipo || ' ' || trim(trailing '.' from trim(trailing '0' from cantidad::text)), ', ' order by created_at, cantidad) from stock_movimientos where pedido_id = '${PED}'`))

check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
