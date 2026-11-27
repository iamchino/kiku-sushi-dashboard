// Control de descuento de stock (27/11, SQL 64). Inventario → «Descuento»:
// qué se vendió y si bajó el stock, y conectar ahí mismo lo que falta: por
// nombre, con las recetas del combo, igual que el mismo producto de la otra
// carta, eligiendo a mano, o marcando que no lleva stock.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkds'
const sql = (q) => sqlBase(q, DB)
const SHOTS = process.env.SHOTS || ''
const vinculos = (menuItem) => sql(`select coalesce(string_agg(coalesce(r.nombre, s.nombre) || ' x' || trim(trailing '.' from trim(trailing '0' from k.cantidad::text)), ' + ' order by coalesce(r.nombre, s.nombre)), '')
  from menu_item_stock_vinculos k left join recetas r on r.id = k.receta_id left join stock s on s.id = k.stock_id where k.menu_item_id = '${menuItem}'`)
const stock = (nombre) => sql(`select trim(trailing '.' from trim(trailing '0' from stock_actual::text)) from stock where nombre = '${nombre}'`)

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1200 } })
await page.goto(BASE + '/stock', { waitUntil: 'networkidle' })
const abrirControl = page.locator('[data-control-descuento-abrir]')
await abrirControl.waitFor({ timeout: 15000 })
await abrirControl.click()
const modal = page.locator('[data-control-descuento]')
await modal.locator('[data-cd-kpi="unidades"]').waitFor({ timeout: 15000 })
const kpi = async (id) => (await modal.locator(`[data-cd-kpi="${id}"]`).innerText()).replace(/\s+/g, ' ').trim()
const fila = (nombre, tipo) => modal.locator(`[data-cd-fila="${nombre}|${tipo}"]`)
const esperarFuera = async (loc) => loc.waitFor({ state: 'detached', timeout: 15000 })
const tab = (id) => modal.locator(`[data-cd-tab="${id}"]`)

console.log('— el resumen')
check('unidades vendidas en los pedidos entregados', (await kpi('unidades')) === 'Unidades vendidas 22 en 2 pedidos entregados', await kpi('unidades'))
check('cuántas son de productos conectados: 1 de 22', (await kpi('descuentan')) === 'De productos conectados 1 5% de lo vendido que lleva stock', await kpi('descuentan'))
check('cuántas no, y cuántos productos faltan conectar', (await kpi('no')) === 'De productos sin conectar 21 8 productos: se venden y no bajan nada', await kpi('no'))
check('el descuento no falló', (await kpi('errores')) === 'Pedidos con error 0 El descuento no falló en ningún pedido', await kpi('errores'))
check('las pestañas con sus cantidades', (await tab('pendientes').innerText()).replace(/\s+/g, ' ') === 'Sin conectar (8)'
  && (await tab('conectados').innerText()).replace(/\s+/g, ' ') === 'Descuentan (1)'
  && (await tab('sueltos').innerText()).replace(/\s+/g, ' ') === 'Inventario sin conectar (7)'
  && await tab('errores').count() === 0)
await modal.locator('[data-cd-ver-dias]').click()
check('lo que pasó de verdad: 1 de 2 pedidos bajó algo, y por día', (await modal.locator('[data-cd-ver-dias]').innerText()).includes('1 de 2 pedidos del período bajaron algo de stock al cerrarse')
  && /\d\d\/\d\d\/\d{4}: 1 de 2/.test(await modal.locator('[data-cd-dias]').innerText()), await modal.locator('[data-cd-dias]').innerText())

console.log('— lo que no descuenta, del más vendido al menos')
const orden = await modal.locator('[data-cd-lista="pendientes"] [data-cd-fila]').evaluateAll(els => els.map(e => e.getAttribute('data-cd-fila')))
check('el orden y carta/delivery por separado', orden.join(' · ') === 'Agua c/gas|carta · Cubierto|carta · Copa Vino Blanco|carta · Agua c/gas|delivery · Coca cola lata|carta · Kiku 15 pzas|carta · Kiku 15 pzas|delivery · Tataki|carta', orden.join(' · '))
const sugerencia = async (nombre, tipo) => (await fila(nombre, tipo).locator('[data-cd-sugerencia]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join(' | ')
check('por nombre: «Agua c/gas» ↔ «AGUA CON GAS»', (await sugerencia('Agua c/gas', 'carta')) === 'Baja 1 de «AGUA CON GAS» se llama igual', await sugerencia('Agua c/gas', 'carta'))
check('por nombre, sin la medida del envase: la Coca', (await sugerencia('Coca cola lata', 'carta')) === 'Baja 1 de «Coca Cola Lata 354cc» se llama igual', await sugerencia('Coca cola lata', 'carta'))
check('el combinado: las recetas de su combo', (await sugerencia('Kiku 15 pzas', 'carta')) === 'Usar las recetas de su combo 0,5 × Philadelphia Roll · 1 × Roll salmón', await sugerencia('Kiku 15 pzas', 'carta'))
check('el combinado de delivery: el combo del de carta', (await sugerencia('Kiku 15 pzas', 'delivery')) === 'Usar las recetas del combo de Carta 0,5 × Philadelphia Roll · 1 × Roll salmón', await sugerencia('Kiku 15 pzas', 'delivery'))
check('sin nada parecido no inventa (Cubierto, la copa)', await fila('Cubierto', 'carta').locator('[data-cd-sugerencia]').count() === 0
  && await fila('Copa Vino Blanco', 'carta').locator('[data-cd-sugerencia]').count() === 0)
check('la receta vacía se explica', (await fila('Tataki', 'carta').innerText()).includes('Está conectado a la receta «Tataki», que no tiene ingredientes cargados: no baja nada.')
  && await fila('Tataki', 'carta').locator('[data-cd-sugerencia]').count() === 0)
check('avisa de los renglones que no son productos', (await modal.locator('[data-cd-libres]').innerText()).includes('Propina × 1'))
if (SHOTS) await page.screenshot({ path: `${SHOTS}/descuento-1-sin-conectar.png` })

console.log('— conectar con un clic')
await fila('Agua c/gas', 'carta').locator('[data-cd-sugerencia]').click()
await esperarFuera(fila('Agua c/gas', 'carta'))
check('el agua de la carta quedó conectada a la botella', vinculos('a6000000-0000-0000-0000-000000000001') === 'AGUA CON GAS x1', vinculos('a6000000-0000-0000-0000-000000000001'))
check('el agua de delivery ahora propone «igual que en Carta»', (await sugerencia('Agua c/gas', 'delivery')) === 'Igual que en Carta 1 × AGUA CON GAS', await sugerencia('Agua c/gas', 'delivery'))
await fila('Agua c/gas', 'delivery').locator('[data-cd-sugerencia]').click()
await esperarFuera(fila('Agua c/gas', 'delivery'))
check('y queda igual', vinculos('a6000000-0000-0000-0000-000000000011') === 'AGUA CON GAS x1')

await fila('Kiku 15 pzas', 'carta').locator('[data-cd-sugerencia]').click()
await esperarFuera(fila('Kiku 15 pzas', 'carta'))
check('el combinado de carta baja las recetas de su combo', vinculos('a6000000-0000-0000-0000-000000000006') === 'Philadelphia Roll x0.5 + Roll salmón x1', vinculos('a6000000-0000-0000-0000-000000000006'))
check('el de delivery ahora propone copiar del de carta', (await sugerencia('Kiku 15 pzas', 'delivery')) === 'Igual que en Carta 0,5 × Philadelphia Roll · 1 × Roll salmón', await sugerencia('Kiku 15 pzas', 'delivery'))
await fila('Kiku 15 pzas', 'delivery').locator('[data-cd-sugerencia]').click()
await esperarFuera(fila('Kiku 15 pzas', 'delivery'))
check('y queda igual', vinculos('a6000000-0000-0000-0000-000000000016') === 'Philadelphia Roll x0.5 + Roll salmón x1')

console.log('— no lleva stock')
await fila('Cubierto', 'carta').locator('[data-cd-no-lleva]').click()
await esperarFuera(fila('Cubierto', 'carta'))
check('el cubierto sale de los pendientes', sql("select count(*) from menu_item_sin_stock where menu_item_id = 'a6000000-0000-0000-0000-000000000005'") === '1'
  && (await tab('no_aplica').innerText()).replace(/\s+/g, ' ') === 'No llevan stock (1)')
check('y no cuenta como algo que debería bajar', (await kpi('no')).startsWith('De productos sin conectar 7 '), await kpi('no'))

console.log('— elegir a mano: la copa baja 0,2 de la botella')
await fila('Copa Vino Blanco', 'carta').locator('[data-cd-elegir]').click()
const editor = fila('Copa Vino Blanco', 'carta').locator('[data-cd-editor]')
await editor.waitFor({ timeout: 15000 })
await editor.getByText('Elegí receta, producción intermedia o ítem de inventario…').click()
await page.getByPlaceholder('Escribí para buscar…').fill('riesling')
await page.locator('[role="listbox"]').getByText('Las Perdices Riesling x 750cc', { exact: true }).click()
await editor.locator('input[type="number"]').fill('0.2')
await page.waitForTimeout(200)
check('muestra lo que va a bajar', /al vender 1 baja 0,2 u Las Perdices Riesling x 750cc/i.test((await editor.innerText()).replace(/\s+/g, ' ')), (await editor.innerText()).replace(/\s+/g, ' ').slice(-120))
if (SHOTS) await page.screenshot({ path: `${SHOTS}/descuento-2-elegir.png` })
await editor.locator('[data-cd-guardar]').click()
await esperarFuera(fila('Copa Vino Blanco', 'carta'))
check('guardado', vinculos('a6000000-0000-0000-0000-000000000009') === 'Las Perdices Riesling x 750cc x0.2', vinculos('a6000000-0000-0000-0000-000000000009'))

console.log('— lo conectado')
await tab('conectados').click()
check('dice qué baja cada uno', (await fila('Agua c/gas', 'carta').innerText()).includes('Baja: AGUA CON GAS')
  && (await fila('Kiku 15 pzas', 'delivery').innerText()).includes('Baja: Salmón')
  && (await fila('Copa Vino Blanco', 'carta').innerText()).includes('Baja: Las Perdices Riesling x 750cc'))
check('el resumen se actualiza: 14 de las 18 que llevan stock ya son de productos conectados', (await kpi('descuentan')) === 'De productos conectados 14 78% de lo vendido que lleva stock', await kpi('descuentan'))
await tab('no_aplica').click()
await fila('Cubierto', 'carta').locator('[data-cd-volver]').click()
await esperarFuera(fila('Cubierto', 'carta'))
check('«sí lleva stock» lo devuelve a pendientes', sql('select count(*) from menu_item_sin_stock') === '0')
await tab('no_aplica').waitFor()

console.log('— inventario que ninguna venta baja')
await tab('sueltos').click()
const suelto = (nombre) => modal.locator(`[data-cd-suelto="${nombre}"]`)
await suelto('Sprite Lata').waitFor({ timeout: 15000 })
const categorias = await modal.locator('[data-cd-categoria]').evaluateAll(els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()))
check('por categoría, con Bebidas primero y abierta («Bebidas» y «bebidas» son una)', categorias.join(' · ') === 'Bebidas (3) · Almacen (1) · Varios (1)'
  && await suelto('Servilletas').count() === 0, categorias.join(' · '))
await suelto('Sprite Lata').locator('[data-cd-conectar]').first().waitFor({ timeout: 15000 })
check('propone el producto que se llama igual', (await suelto('Sprite Lata').locator('[data-cd-conectar]').allInnerTexts()).join('|').replace(/\s+/g, ' ').trim() === 'Lo baja «Sprite lata» · Carta'
  && (await suelto('AGUA SIN GAS').locator('[data-cd-conectar]').allInnerTexts()).join('|').replace(/\s+/g, ' ').trim() === 'Lo baja «Agua s/gas» · Carta')
if (SHOTS) await page.screenshot({ path: `${SHOTS}/descuento-3-inventario.png` })
await suelto('Sprite Lata').locator('[data-cd-conectar]').click()
await esperarFuera(suelto('Sprite Lata'))
check('la Sprite quedó conectada', vinculos('a6000000-0000-0000-0000-000000000004') === 'Sprite Lata x1')
// La Coca, eligiendo el producto a mano.
await suelto('Coca Cola Lata 354cc').locator('[data-cd-elegir-producto]').click()
await suelto('Coca Cola Lata 354cc').getByText('Producto de la carta que lo vende…').click()
await page.getByPlaceholder('Escribí para buscar…').fill('coca')
await page.locator('[role="listbox"]').getByText('Coca cola lata', { exact: true }).click()
await suelto('Coca Cola Lata 354cc').locator('[data-cd-conectar-elegido]').click()
await esperarFuera(suelto('Coca Cola Lata 354cc'))
check('la Coca, eligiendo el producto', vinculos('a6000000-0000-0000-0000-000000000003') === 'Coca Cola Lata 354cc x1')
await modal.locator('[data-cd-categoria="Almacen"]').click()
check('lo que está en una receta que nadie usa, lo dice', (await suelto('Wafles').innerText()).replace(/\s+/g, ' ').includes('Está en la receta «Copa Dulce», que ningún producto de la carta usa.'))

console.log('— y ahora sí: una venta baja el stock')
sql(`insert into pedidos (id, numero, canal, estado, total, personas, origen) values ('16000000-0000-0000-0000-000000000003', 9103, 'takeaway', 'pendiente', 0, 1, 'dashboard');
insert into pedido_items (pedido_id, menu_item_id, nombre, cantidad, precio_unitario) values
 ('16000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000001','Agua c/gas', 2, 3000),
 ('16000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000003','Coca cola lata', 1, 3500),
 ('16000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000006','Kiku 15 pzas', 1, 34600),
 ('16000000-0000-0000-0000-000000000003','a6000000-0000-0000-0000-000000000009','Copa Vino Blanco', 2, 6000);
update pedidos set estado = 'entregado' where id = '16000000-0000-0000-0000-000000000003'`)
check('2 aguas, 1 coca, 1 combinado y 2 copas', stock('AGUA CON GAS') === '42' && stock('Coca Cola Lata 354cc') === '23'
  && stock('Salmón') === '9.76' && stock('Las Perdices Riesling x 750cc') === '7.6',
  `${stock('AGUA CON GAS')} ${stock('Coca Cola Lata 354cc')} ${stock('Salmón')} ${stock('Las Perdices Riesling x 750cc')}`)

check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
