// Pagos parciales (SQL 68), de punta a punta como lo pidió administración el
// 21/12: una factura de $674.480,27 pendiente; hoy se le transfieren $150.000,
// después efectivo, y cuando se salda sale de los pendientes. Se prueba desde
// la lista de Pagos y desde Finanzas → Proyección, contra Postgres real.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkpp'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const F = 'fe000000-0000-0000-0000-000000000001'
const fac = () => sql(`select estado || '|' || monto || '|' || pagado_parcial || '|' || (select count(*) from egresos h where h.pago_parcial_de = e.id) from egresos e where id = '${F}'`)
// Dónde está Pagos lo decide la base: con el SQL 69, pantalla propia; sin él, pestaña de Caja.
async function irAPagos(page) {
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  const tab = page.getByRole('button', { name: /^Pagos$/ })
  if (await tab.count()) await tab.click()
  else await page.goto(BASE + '/pagos', { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Pagos' }).first().waitFor()
}

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1300 } })
await irAPagos(page)
const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Pagos', exact: true }) }).first()
const fila = (texto) => panel.locator('div.rounded-xl', { hasText: texto })
const modal = page.locator('[data-pago-parcial]')
const xp = (label) => `xpath=.//label[starts-with(normalize-space(.), "${label}")]/following-sibling::*[1]/descendant-or-self::*[self::input or self::select or self::textarea][1]`
const campo = (label) => modal.locator(xp(label)).first()
const botonGuardar = modal.getByRole('button', { name: /Registrar pago parcial|Registrar el último pago/ })

console.log('— la factura pendiente de la captura')
// La factura es «FC783636 · Pesce»; sus pagos, «FC783636 · pago parcial · Pesce».
const filaFac = fila(/FC783636 · Pesce/).first()
await filaFac.waitFor()
check('figura pendiente por $674.480', /pendiente · vence/.test(await txt(filaFac)) && /\$674\.480/.test(await txt(filaFac)), await txt(filaFac))
check('tiene el botón «Pago parcial»', await filaFac.locator('[data-accion-parcial]').count() === 1)
check('y todavía no lleva ninguna marca', await filaFac.locator('[data-parcial-chip]').count() === 0)

console.log('— hoy le transfiere $150.000')
await filaFac.locator('[data-accion-parcial]').click()
await modal.waitFor()
const cab = modal.locator('[data-parcial-factura]')
check('el recuadro: Factura $674.480,27 · Ya pagado $0 · Resta $674.480,27', /FC783636 · Pesce/.test(await txt(cab)) && /FACTURA \$674\.480,27 YA PAGADO \$0 RESTA \$674\.480,27/i.test(await txt(cab)), await txt(cab))
check('arranca en el medio previsto de la factura (transferencia) y ofrece las cuentas', await campo('Medio de pago').inputValue() === 'transferencia' && await hasta(async () => /Banco Galicia/.test(await txt(modal))), await txt(modal))
check('sin monto no deja guardar', await botonGuardar.isDisabled())
await campo('Cuánto se paga ahora').fill('150.000')
check('un punto solo se lee como decimal, y lo avisa', /Se registra por \$150 · Ojo: un punto solo se lee como decimal\. Si son \$150\.000, escribilo sin puntos \(150000\)/.test(await txt(modal.locator('[data-eco-monto]'))), await txt(modal.locator('[data-eco-monto]')))
await campo('Cuánto se paga ahora').fill('700000')
check('más de lo que resta: lo dice y no deja guardar', /Es más de lo que resta pagar \(\$674\.480,27\)/.test(await txt(modal.locator('[data-eco-monto]'))) && await botonGuardar.isDisabled())
await campo('Cuánto se paga ahora').fill('150000')
check('repite el monto y dice cuánto queda', /Se registra por \$150\.000/.test(await txt(modal.locator('[data-eco-monto]'))) && /Después de este pago quedan por pagar \$524\.480,27\./.test(await txt(modal.locator('[data-parcial-efecto]'))), await txt(modal.locator('[data-parcial-efecto]')))
check('y de dónde sale la plata', /Sale de Banco Galicia\. No afecta el arqueo de la caja\./.test(await txt(modal.locator('[data-parcial-efecto]'))))
await campo('Notas').fill('Transferencia 4471')
await page.screenshot({ path: 'shots/parcial-1-modal.png' })
await botonGuardar.click()
await modal.waitFor({ state: 'hidden' })
check('avisa: pago parcial registrado y cuánto queda', await hasta(async () => /Pago parcial registrado por \$150\.000\. Quedan por pagar \$524\.480,27 de \$674\.480,27\./.test(await txt(panel))), (await txt(panel)).slice(0, 300))
check('la base: la factura sigue pendiente por lo que resta', fac() === 'pendiente|524480.27|150000.00|1', fac())
check('y el pago es un pago común: pagado, por transferencia, de Banco Galicia',
  sql(`select e.estado || '|' || e.monto || '|' || e.medio_pago || '|' || e.pagado_desde || '|' || c.nombre || '|' || e.descripcion || '|' || e.notas from egresos e join cuentas_negocio c on c.id = e.cuenta_id where e.pago_parcial_de = '${F}'`)
    === 'pagado|150000.00|transferencia|banco|Banco Galicia|FC783636 · pago parcial|Transferencia 4471')
const filaPago = fila(/FC783636 · pago parcial/).filter({ hasText: 'Transferencia' }).first()
check('la factura muestra «resta $524.480» y «pagado $150.000 de $674.480,27»',
  await hasta(async () => /RESTA\s*\$524\.480/i.test(await txt(filaFac.locator('[data-monto-fila]'))) && (await txt(filaFac.locator('[data-parcial-chip="resta"]'))) === 'pagado $150.000 de $674.480,27'),
  await txt(filaFac))
check('y abajo quedó el pago, con la marca «pago parcial»', await filaPago.locator('[data-parcial-chip="parcial"]').count() === 1 && /Transferencia/.test(await txt(filaPago)) && /\$150\.000/.test(await txt(filaPago)), await txt(filaPago))
check('el pago parcial no ofrece otro pago parcial adentro', await filaPago.locator('[data-accion-parcial]').count() === 0)
check('«Total pagado» ya cuenta los $150.000', /Total pagado: \$150\.000/.test(await txt(panel)))
await page.screenshot({ path: 'shots/parcial-2-lista.png' })

console.log('— la semana que viene, $15.000 en efectivo de la caja del día')
await filaFac.locator('[data-accion-parcial]').click()
await modal.waitFor()
check('el recuadro ya muestra lo pagado y el pago anterior', /YA PAGADO \$150\.000 RESTA \$524\.480,27/i.test(await txt(cab)) && await hasta(async () => /Transferencia \$150\.000/.test(await txt(modal.locator('[data-parcial-previos]')).catch(() => ''))), await txt(cab))
await campo('Medio de pago').selectOption('efectivo')
check('en efectivo propone la caja del día (hay turno abierto)', await campo('¿De dónde sale el efectivo?').inputValue() === 'caja' && /Sale de la CAJA DEL DÍA \(turno abierto\)/.test(await txt(modal.locator('[data-parcial-efecto]'))))
await campo('Cuánto se paga ahora').fill('15000')
await botonGuardar.click()
await modal.waitFor({ state: 'hidden' })
check('avisa que salió de la caja del día', await hasta(async () => /Pago parcial registrado por \$15\.000\. Quedan por pagar \$509\.480,27 de \$674\.480,27\. Salió de la caja del día/.test(await txt(panel))), (await txt(panel)).slice(0, 300))
check('la base: resta $509.480,27 y el turno tiene el egreso', fac() === 'pendiente|509480.27|165000.00|2'
  && sql(`select m.tipo || '|' || m.medio_pago || '|' || m.monto from caja_movimientos m join egresos e on e.id = m.egreso_id where e.pago_parcial_de = '${F}' and e.medio_pago = 'efectivo'`) === 'egreso|efectivo|15000.00', fac())

console.log('— el historial de la factura cuenta cada pago')
await filaFac.getByTitle('Ver el historial de este pago').click()
const hist = await hasta(async () => { const t = await txt(filaFac); return /Pago parcial de \$15\.000,00\./.test(t) ? t : null })
check('«Pago parcial de $150.000,00.» y «…$15.000,00.», con el monto de antes y el de después', /Pago parcial de \$150\.000,00\./.test(hist || '') && /monto: \$674\.480,27 \$524\.480,27/.test(hist || '') && /pagado en partes: \$0,00 \$150\.000,00/.test(hist || ''), (hist || '').slice(0, 500))
await filaFac.getByTitle('Ver el historial de este pago').click()

console.log('— corregir un pago parcial ajusta lo que resta')
const editar = page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: 'Editar pago' }) })
const campoE = (label) => editar.locator(xp(label)).first()
await filaPago.getByTitle('Corregir este pago').click()
await editar.waitFor()
check('el lápiz explica qué es', /Es un pago parcial de una factura\. Si cambiás el monto, lo que resta de la factura se ajusta solo/.test(await txt(editar.locator('[data-aviso-parcial]'))))
check('no ofrece el IVA ni los productos: son de la factura', await editar.getByText(/Cargar el IVA de la factura/).count() === 0 && await editar.getByText(/Cargar los productos de la boleta/).count() === 0)
await campoE('Monto').fill('160000')
await editar.locator('button.w-full').last().click()
await editar.waitFor({ state: 'hidden' })
check('la base: el pago quedó en $160.000 y la factura resta $499.480,27', await hasta(async () => fac() === 'pendiente|499480.27|175000.00|2'), fac())
// Dejarlo pendiente no se puede: es plata que ya se pagó.
await filaPago.getByTitle('Corregir este pago').click()
await editar.waitFor()
await campoE('Estado').selectOption('pendiente')
await editar.locator('button.w-full').last().click()
check('un pago parcial no puede quedar pendiente (lo frena la base y lo explica)', await hasta(async () => /Un pago parcial no puede quedar pendiente: es plata que ya se pagó/.test(await txt(editar))), (await txt(editar)).slice(-300))
await editar.getByRole('button', { name: '×' }).click()
await editar.waitFor({ state: 'hidden' })

console.log('— el IVA de la factura se calcula sobre el total, no sobre lo que resta')
await filaFac.getByTitle('Corregir este pago').click()
await editar.waitFor()
check('el lápiz de la factura explica el monto', /Esta factura ya tiene pagos parciales: era de \$674\.480,27 y se pagaron \$175\.000\. El monto de acá es lo que resta/.test(await txt(editar.locator('[data-aviso-parcial]'))), await txt(editar.locator('[data-aviso-parcial]')))
check('el monto del formulario es lo que resta', await campoE('Monto').inputValue() === '499480.27', await campoE('Monto').inputValue())
await editar.getByText(/Cargar el IVA de la factura/).click()
await editar.locator('button.w-full').last().click()
await editar.waitFor({ state: 'hidden' })
// 674.480,27 × 21 / 121 = 117.058,56 (de lo que resta serían 86.686,66)
check('IVA 21 % de $674.480,27 = $117.058,56', await hasta(async () => sql(`select iva_credito || '|' || iva_alicuota from egresos where id = '${F}'`) === '117058.56|21'), sql(`select iva_credito from egresos where id = '${F}'`))
check('y la factura sigue igual', fac() === 'pendiente|499480.27|175000.00|2', fac())

console.log('— anular un pago parcial: la plata vuelve a la caja y el importe, a la factura')
const filaEfectivo = fila(/FC783636 · pago parcial/).filter({ hasText: 'Efectivo' }).first()
await filaEfectivo.getByTitle('Anular este pago').click()
const conf = page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: 'Anular pago' }) })
check('la confirmación lo explica', /Es un pago parcial: ese importe vuelve a lo que resta de la factura/.test(await txt(conf)) && /La plata vuelve a la caja de donde había salido/.test(await txt(conf)), await txt(conf))
await conf.getByRole('button', { name: /^(Eliminar|Anular|Confirmar)/ }).click()
await conf.waitFor({ state: 'hidden' })
check('la base: vuelven los $15.000 a lo que resta y se va el movimiento del turno', await hasta(async () => fac() === 'pendiente|514480.27|160000.00|1')
  && sql("select count(*) from caja_movimientos where descripcion like 'Pago: FC783636%'") === '0', fac())
await filaFac.getByTitle('Anular este pago').click()
check('anular la factura con pagos adentro: avisa antes', /Ojo: esta factura tiene pagos parciales\. Primero hay que anular esos pagos/.test(await txt(conf)))
await conf.getByRole('button', { name: /^(Eliminar|Anular|Confirmar)/ }).click()
check('y la base no la deja', await hasta(async () => /Esta factura tiene pagos parciales\. Para anularla, anulá primero esos pagos/.test(await txt(conf))) && fac() === 'pendiente|514480.27|160000.00|1', await txt(conf))
await conf.getByRole('button', { name: 'Cancelar' }).click()

check('admin: sin errores', errores.length === 0, errores.join(' | '))
await browser.close()

console.log('— Finanzas → Proyección (rol finanzas): lo mismo, y el último pago')
const fin = await abrir('finanzas', { viewport: { width: 1360, height: 1300 } })
{
const page = fin.page
const modal = page.locator('[data-pago-parcial]')
const campo = (label) => modal.locator(xp(label)).first()
const botonGuardar = modal.getByRole('button', { name: /Registrar pago parcial|Registrar el último pago/ })
await page.goto(BASE + '/finanzas', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: /Proyección de pagos/ }).click()
const main = page.locator('main')
const filaProy = main.locator('div.rounded-lg', { hasText: 'FC783636' }).first()
await filaProy.waitFor()
check('en Proyección la deuda es lo que resta ($514.480), no la factura entera', /DEUDA \$514\.480/i.test(await txt(main)), (await txt(main)).slice(0, 300))
check('la fila dice «resta» y cuánto se pagó', /RESTA\s*\$514\.480/i.test(await txt(filaProy.locator('[data-monto-fila]'))) && /pagado \$160\.000 de \$674\.480,27/.test(await txt(filaProy)), await txt(filaProy))
await page.screenshot({ path: 'shots/parcial-3-proyeccion.png' })
await filaProy.locator('[data-accion-parcial]').click()
await modal.waitFor()
await modal.getByRole('button', { name: 'Pagar todo lo que resta' }).click()
check('«Pagar todo lo que resta» completa el monto', await campo('Cuánto se paga ahora').inputValue() === '514480.27')
check('y avisa que es el último pago', /Con este pago la factura queda saldada y sale de los pendientes/.test(await txt(modal.locator('[data-parcial-efecto]'))) && await modal.getByRole('button', { name: 'Registrar el último pago' }).count() === 1)
await campo('Medio de pago').selectOption('efectivo')
await campo('¿De dónde sale el efectivo?').selectOption('caja_fuerte')
await page.screenshot({ path: 'shots/parcial-4-ultimo-pago.png' })
await botonGuardar.click()
await modal.waitFor({ state: 'hidden' })
check('avisa que quedó saldada', await hasta(async () => /Pago registrado por \$514\.480,27\. La factura quedó saldada \(\$674\.480,27 en total\) y salió de los pendientes\. Salió de la caja fuerte/.test(await txt(main))), (await txt(main)).slice(0, 300))
check('sale de los pendientes', await hasta(async () => (await main.locator('div.rounded-lg', { hasText: 'FC783636' }).count()) === 0))
check('la base: la factura quedó pagada con el último pago, de la caja fuerte', fac() === 'pagado|514480.27|160000.00|1'
  && sql(`select pagado_desde || '|' || medio_pago || '|' || coalesce(vencimiento::text, '-') from egresos where id = '${F}'`) === 'caja_fuerte|efectivo|-'
  && sql(`select monto from caja_fuerte_movimientos where egreso_id = '${F}'`) === '514480.27', fac())
check('entre todos los pagos suman la factura', sql(`select sum(monto) from egresos where estado = 'pagado' and (id = '${F}' or pago_parcial_de = '${F}')`) === '674480.27')
check('el IVA sigue siendo el de la factura entera', sql(`select iva_credito || '|' || (monto + pagado_parcial) from egresos where id = '${F}'`) === '117058.56|674480.27')

check('finanzas: sin errores', fin.errores.length === 0, fin.errores.join(' | '))
}
await fin.browser.close()

console.log('— de vuelta en Pagos y en la ficha del proveedor')
{
const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1300 } })
await irAPagos(page)
const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Pagos', exact: true }) }).first()
const fila = (texto) => panel.locator('div.rounded-xl', { hasText: texto })
const filaFac = fila(/FC783636 · Pesce/).first()
await filaFac.waitFor()
check('la factura figura pagada, con «último pago · factura de $674.480,27» y sin «Pago parcial»',
  (await txt(filaFac.locator('[data-parcial-chip="saldada"]'))) === 'último pago · factura de $674.480,27' && await filaFac.locator('[data-accion-parcial]').count() === 0 && !/pendiente/.test(await txt(filaFac)), await txt(filaFac))
check('«Total pagado» = la factura entera', /Total pagado: \$674\.480/.test(await txt(panel)), (await txt(panel)).match(/Total pagado: \S+/)?.[0])
check('la otra factura pendiente sigue ofreciendo «Pago parcial»', await fila('Luz diciembre').first().locator('[data-accion-parcial]').count() === 1)
await page.goto(BASE + '/proveedores', { waitUntil: 'networkidle' })
const prov = page.locator('div.rounded-xl.overflow-hidden', { hasText: 'Pesce' }).first()
await prov.waitFor()
await prov.locator('button').first().click()
const ficha = prov.locator('[data-pagos-proveedor]')
await ficha.waitFor()
check('ficha de Pesce: pagado $674.480, nada pendiente', /Pagado \$674\.480/.test(await txt(ficha)) && !/Pendiente/.test(await txt(ficha)), await txt(ficha))
check('y la factura lleva la marca de que se pagó en partes', (await txt(ficha.locator('[data-parcial-chip="saldada"]'))) === 'último pago · factura de $674.480,27')
check('sin errores', errores.length === 0, errores.join(' | '))
await browser.close()
}

console.log('— en el celular')
{
  const cel = await abrir('admin', { viewport: { width: 390, height: 844 } })
  await irAPagos(cel.page)
  const f = cel.page.locator('div.rounded-xl', { hasText: 'Luz diciembre' }).first()
  await f.locator('[data-accion-parcial]').click()
  const m = cel.page.locator('[data-pago-parcial]')
  await m.waitFor()
  await m.locator('input').first().fill('30000')
  const desborda = await cel.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
  check('el formulario entra sin scroll de costado', !desborda)
  await cel.page.screenshot({ path: 'shots/parcial-5-celular.png' })
  await m.getByRole('button', { name: 'Registrar pago parcial' }).click()
  await m.waitFor({ state: 'hidden' })
  check('y registra: Luz resta $50.000', await hasta(async () => sql("select monto || '|' || pagado_parcial from egresos where descripcion = 'Luz diciembre'") === '50000.00|30000.00'))
  check('celular: sin errores', cel.errores.length === 0, cel.errores.join(' | '))
  await cel.browser.close()
}
process.exit(resumen() ? 1 : 0)
