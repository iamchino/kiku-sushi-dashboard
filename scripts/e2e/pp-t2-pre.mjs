// El dashboard nuevo contra una base SIN el SQL 68 (pagos parciales): no se
// ofrece «Pago parcial», no aparece ninguna marca y todo lo demás de Pagos y
// de Proyección sigue igual (un pendiente se marca pagado entero con el lápiz).
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkprepp'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
check('la base de esta prueba no tiene el SQL 68', sql("select count(*) from information_schema.columns where table_name = 'egresos' and column_name = 'pagado_parcial'") === '0')
{
  const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1200 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^Pagos$/ }).click()
  const panel = page.locator('section', { has: page.getByRole('heading', { name: 'Pagos', exact: true }) }).first()
  const filaFac = panel.locator('div.rounded-xl', { hasText: /FC783636 · Pesce/ }).first()
  await filaFac.waitFor()
  check('la factura pendiente se ve como siempre', /pendiente · vence/.test(await txt(filaFac)) && /\$674\.480/.test(await txt(filaFac)))
  check('sin «Pago parcial» ni marcas', await panel.locator('[data-accion-parcial]').count() === 0 && await panel.locator('[data-parcial-chip]').count() === 0)
  // El lápiz: sin aviso, y marcar pagado entero funciona como antes.
  await filaFac.getByTitle('Corregir este pago').click()
  const editar = page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: 'Editar pago' }) })
  await editar.waitFor()
  check('el lápiz no muestra ningún aviso de pagos parciales', await editar.locator('[data-aviso-parcial]').count() === 0)
  const xp = (label) => `xpath=.//label[starts-with(normalize-space(.), "${label}")]/following-sibling::*[1]/descendant-or-self::*[self::input or self::select or self::textarea][1]`
  await editar.locator(xp('Estado')).first().selectOption('pagado')
  await editar.locator('button.w-full').last().click()
  await editar.waitFor({ state: 'hidden' })
  check('marcarla pagada entera sigue andando', await hasta(async () => sql("select estado || '|' || monto from egresos where descripcion = 'FC783636'") === 'pagado|674480.27'))
  check('admin: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}
{
  const { browser, page, errores } = await abrir('finanzas', { viewport: { width: 1360, height: 1200 } })
  await page.goto(BASE + '/finanzas', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Proyección de pagos/ }).click()
  const main = page.locator('main')
  await main.locator('div.rounded-lg', { hasText: 'Luz diciembre' }).first().waitFor()
  check('Proyección: el pendiente está, sin «Pago parcial»', await main.locator('[data-accion-parcial]').count() === 0 && await main.locator('[data-parcial-chip]').count() === 0)
  check('y dice dónde se registran los pagos (todavía en Caja)', /registralo en Caja → Pagos o marcalo pagado con el lápiz/.test(await txt(main)))
  check('finanzas: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}
process.exit(resumen() ? 1 : 0)
