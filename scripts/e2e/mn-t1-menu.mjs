// El menú con el SQL 69: el área «Cuentas a pagar» junta Pagos (con pantalla
// propia), Proveedores y Cuentas corrientes; Pagos deja de ser una pestaña de
// Caja. Lo pidió administración el 21/12, "para que lo vea solo gerencia y
// administración": quién lo ve lo siguen decidiendo los permisos de cada rol.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkmn'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const areas = async (page) => (await page.locator('aside nav a, nav.flex-1 a').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').replace(/\s*\d+$/, '').trim()).filter((t, i, a) => a.indexOf(t) === i)
const pestanias = async (page) => (await page.locator('nav[aria-label^="Secciones de"] a').allInnerTexts()).map(t => t.trim())

check('la base: Pagos, Proveedores y Cuentas corrientes están en «Cuentas a pagar»',
  sql("select string_agg(id || ':' || coalesce(ruta, '-'), ' ' order by orden) from recursos where grupo = 'Cuentas a pagar'") === 'pagos:/pagos proveedores:/proveedores cuentas_corrientes:/cuentas-corrientes')

console.log('— admin (el encargado): ve todo, en su lugar nuevo')
{
  const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1100 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Caja y facturación' }).waitFor()
  const a = await areas(page)
  check('la barra tiene «Cuentas a pagar», justo después de Dinero', a.includes('Cuentas a pagar') && a.indexOf('Cuentas a pagar') === a.indexOf('Dinero') + 1, a.join(' | '))
  check('Dinero ya no tiene Cuentas corrientes (queda solo la Caja: admin no ve Finanzas)', (await pestanias(page)).length === 0, (await pestanias(page)).join(' | '))
  const tabs = (await page.locator('main section button, main button').allInnerTexts()).map(t => t.trim())
  check('Caja ya no tiene la pestaña «Pagos»; siguen Facturación, Arqueo y Caja fuerte', !tabs.includes('Pagos') && tabs.includes('Facturacion') && tabs.includes('Arqueo y movimientos') && tabs.includes('Caja fuerte'), tabs.slice(0, 20).join(' | '))
  await page.screenshot({ path: 'shots/menu-1-caja-sin-pagos.png' })

  await page.getByRole('link', { name: /Cuentas a pagar/ }).first().click()
  await page.waitForURL('**/pagos')
  check('el área abre en Pagos', new URL(page.url()).pathname === '/pagos')
  check('con sus tres pantallas como pestañas', (await pestanias(page)).join(' | ') === 'Pagos | Proveedores | Cuentas corrientes', (await pestanias(page)).join(' | '))
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Pagos', exact: true }) }).first()
  await panel.locator('div.rounded-xl', { hasText: /FC783636 · Pesce/ }).first().waitFor()
  check('la pantalla Pagos trae la lista de siempre', /Registrar pago/.test(await txt(panel)) && /Gastos fijos/.test(await txt(panel)) && /FC783636 · Pesce/.test(await txt(panel)))
  await page.screenshot({ path: 'shots/menu-2-pagos.png' })

  // Registrar un pago desde la pantalla nueva
  await page.getByRole('button', { name: /Registrar pago/ }).first().click()
  const modal = page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: 'Registrar pago' }) })
  await modal.waitFor()
  const xp = (label) => `xpath=.//label[starts-with(normalize-space(.), "${label}")]/following-sibling::*[1]/descendant-or-self::*[self::input or self::select or self::textarea][1]`
  await modal.locator(xp('Categoría')).first().selectOption('otros')
  await modal.locator(xp('¿De dónde sale el efectivo?')).first().selectOption('ninguno')
  await modal.locator(xp('Descripción')).first().fill('Hielo')
  await modal.locator(xp('Monto')).first().fill('4500')
  await modal.locator('button.w-full').last().click()
  await modal.waitFor({ state: 'hidden' })
  check('registrar un pago desde ahí funciona', await hasta(async () => sql("select estado || '|' || monto from egresos where descripcion = 'Hielo'") === 'pagado|4500.00') && await hasta(async () => /Hielo/.test(await txt(panel))))
  // …y un pago parcial
  await panel.locator('div.rounded-xl', { hasText: 'Luz diciembre' }).first().locator('[data-accion-parcial]').click()
  const mp = page.locator('[data-pago-parcial]')
  await mp.waitFor()
  await mp.locator('input').first().fill('30000')
  await mp.getByRole('button', { name: 'Registrar pago parcial' }).click()
  await mp.waitFor({ state: 'hidden' })
  check('y un pago parcial también', await hasta(async () => sql("select monto || '|' || pagado_parcial from egresos where descripcion = 'Luz diciembre'") === '50000.00|30000.00'))

  // Proveedores y Cuentas corrientes, desde las pestañas del área
  await page.locator('nav[aria-label^="Secciones de"]').getByRole('link', { name: 'Proveedores' }).click()
  await page.waitForURL('**/proveedores')
  const don = page.locator('div.rounded-xl.overflow-hidden', { hasText: 'Verdulería Don Tito' }).first()
  await don.waitFor()
  await don.locator('button').first().click()
  check('Proveedores: los textos ya dicen «Cuentas a pagar → Pagos»', await hasta(async () => /Se cargan en Cuentas a pagar → Pagos → Registrar pago/.test(await txt(don))), (await txt(don)).slice(0, 400))
  await page.locator('nav[aria-label^="Secciones de"]').getByRole('link', { name: 'Cuentas corrientes' }).click()
  await page.waitForURL('**/cuentas-corrientes')
  check('Cuentas corrientes abre desde el área nueva', await hasta(async () => /Cuentas corrientes/.test(await txt(page.locator('main')))))
  check('la barra marca «Cuentas a pagar» como el área en la que estoy', /font-semibold/.test(await page.getByRole('link', { name: /Cuentas a pagar/ }).first().getAttribute('class')))
  // Inventario: el texto de la entrada a mano
  await page.goto(BASE + '/stock', { waitUntil: 'networkidle' })
  check('Producto ya no tiene Proveedores', !(await pestanias(page)).includes('Proveedores') && (await pestanias(page)).includes('Inventario'), (await pestanias(page)).join(' | '))
  check('admin: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}

console.log('— administración (Pagos, Proveedores, Cuentas corrientes y Finanzas; sin Caja)')
{
  const { browser, page, errores } = await abrir('administracion', { viewport: { width: 1360, height: 1100 } })
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  check('entra en Finanzas, como siempre (el área nueva va después)', new URL(page.url()).pathname === '/finanzas', page.url())
  const a = await areas(page)
  check('su barra: Dinero y Cuentas a pagar', a.join(' | ') === 'Dinero | Cuentas a pagar', a.join(' | '))
  await page.getByRole('link', { name: /Cuentas a pagar/ }).first().click()
  await page.waitForURL('**/pagos')
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Pagos', exact: true }) }).first()
  await panel.locator('div.rounded-xl', { hasText: /FC783636 · Pesce/ }).first().waitFor()
  check('llega a Pagos sin tener la Caja (antes no podía: era una pestaña de Caja)', await panel.locator('[data-accion-parcial]').count() >= 1)
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  check('y la Caja sigue sin ser suya', new URL(page.url()).pathname !== '/caja', page.url())
  await page.screenshot({ path: 'shots/menu-3-administracion.png' })
  check('administración: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}

console.log('— finanzas (rol de fábrica) y mozo')
{
  const f = await abrir('finanzas', { viewport: { width: 1360, height: 1000 } })
  await f.page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await f.page.waitForTimeout(600)
  check('finanzas sigue entrando en Finanzas', new URL(f.page.url()).pathname === '/finanzas', f.page.url())
  await f.page.getByRole('link', { name: /Cuentas a pagar/ }).first().click()
  await f.page.waitForURL('**/pagos')
  check('finanzas: Cuentas a pagar con lo que su rol ve (Pagos y Cuentas corrientes)', (await pestanias(f.page)).join(' | ') === 'Pagos | Cuentas corrientes', (await pestanias(f.page)).join(' | '))
  // (Personal → Permisos agrupa por la misma columna `grupo`; esa pantalla no
  // se puede abrir acá porque lee auth.users, que en la base de pruebas es un stub.)
  check('finanzas: sin errores', f.errores.length === 0, f.errores.join(' | '))
  await f.browser.close()

  const m = await abrir('mozo', { viewport: { width: 1360, height: 1000 } })
  await m.page.goto(BASE + '/pagos', { waitUntil: 'networkidle' })
  await m.page.waitForTimeout(600)
  check('mozo: no tiene el área ni entra a /pagos por la dirección', !(await areas(m.page)).includes('Cuentas a pagar') && new URL(m.page.url()).pathname !== '/pagos', m.page.url())
  check('mozo: sin errores', m.errores.length === 0, m.errores.join(' | '))
  await m.browser.close()
}

console.log('— si al encargado le sacan Pagos y Cuentas corrientes (lo que pidió administración)')
{
  sql("update rol_permisos set ver = false, editar = false where rol_id = 'admin' and recurso_id in ('pagos', 'cuentas_corrientes')")
  const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1000 } })
  await page.goto(BASE + '/pagos', { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  check('no entra a Pagos', new URL(page.url()).pathname !== '/pagos', page.url())
  await page.getByRole('link', { name: /Cuentas a pagar/ }).first().click()
  await page.waitForURL('**/proveedores')
  check('el área le queda solo con Proveedores', new URL(page.url()).pathname === '/proveedores' && (await pestanias(page)).length === 0)
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Arqueo/ }).first().click()
  check('y la Caja sigue andando, sin Pagos', await hasta(async () => /Turno abierto/i.test(await txt(page.locator('main')))) && await page.getByRole('button', { name: /^Pagos$/ }).count() === 0, (await txt(page.locator('main'))).slice(0, 300))
  check('sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}
process.exit(resumen() ? 1 : 0)
