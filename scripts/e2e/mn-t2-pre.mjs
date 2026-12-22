// El dashboard nuevo contra una base SIN el SQL 69: el menú queda como estaba.
// Pagos sigue siendo una pestaña de Caja, Proveedores está en Producto y
// Cuentas corrientes en Dinero; los textos siguen diciendo «Caja → Pagos».
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkpp'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const areas = async (page) => (await page.locator('aside nav a, nav.flex-1 a').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').replace(/\s*\d+$/, '').trim()).filter((t, i, a) => a.indexOf(t) === i)
const pestanias = async (page) => (await page.locator('nav[aria-label^="Secciones de"] a').allInnerTexts()).map(t => t.trim())
check('la base de esta prueba no tiene el SQL 69', sql("select coalesce(ruta, '-') || '|' || grupo from recursos where id = 'pagos'") === '-|Dinero')

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1100 } })
await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
await page.getByRole('heading', { name: 'Caja y facturación' }).waitFor()
check('la barra no tiene «Cuentas a pagar»', !(await areas(page)).includes('Cuentas a pagar'), (await areas(page)).join(' | '))
check('Dinero: Caja y facturación y Cuentas corrientes', (await pestanias(page)).join(' | ') === 'Caja y facturación | Cuentas corrientes', (await pestanias(page)).join(' | '))
check('Caja conserva la pestaña «Pagos»', await page.getByRole('button', { name: /^Pagos$/ }).count() === 1)
await page.getByRole('button', { name: /^Pagos$/ }).click()
const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Pagos', exact: true }) }).first()
check('y adentro está la lista', await hasta(async () => /Registrar pago/.test(await txt(panel))))
await page.goto(BASE + '/proveedores', { waitUntil: 'networkidle' })
check('Proveedores sigue en Producto', (await pestanias(page)).includes('Proveedores') && (await pestanias(page)).includes('Inventario'), (await pestanias(page)).join(' | '))
const don = page.locator('div.rounded-xl.overflow-hidden', { hasText: 'Verdulería Don Tito' }).first()
await don.waitFor()
await don.locator('button').first().click()
check('los textos siguen diciendo «Caja y facturación → Pagos»', await hasta(async () => /Se cargan en Caja y facturación → Pagos → Registrar pago/.test(await txt(don))), (await txt(don)).slice(0, 400))
check('sin errores', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
