// El dashboard nuevo contra una base SIN el SQL 63: la ficha del empleado se
// edita como siempre, sin los campos nuevos ni avisos.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkprele'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const xp = (label) => `xpath=.//label[starts-with(normalize-space(.), "${label}")]/following-sibling::*[1]/descendant-or-self::*[self::input or self::select or self::textarea][1] | .//label[starts-with(normalize-space(.), "${label}")]/following-sibling::select[1]`
check('la base no tiene el SQL 63', sql("select count(*) from information_schema.columns where table_name = 'empleados' and column_name = 'carnet_manipulacion_vence'") === '0')
const { browser, page, errores } = await abrir('finanzas', { viewport: { width: 1360, height: 1200 } })
await page.goto(BASE + '/personal?seccion=empleados', { waitUntil: 'networkidle' })
const fila = page.locator('div.rounded-xl', { hasText: 'Yamile Prueba' }).filter({ has: page.locator('button') }).last()
await fila.waitFor({ timeout: 15000 })
await page.waitForTimeout(800)
check('sin aviso de carnets', await page.locator('[data-avisos-carnet]').count() === 0 && await page.locator('[data-sin-carnet]').count() === 0)
await fila.locator('button').first().click()
const modal = page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: /Editar empleado/ }) })
await modal.waitFor()
check('el formulario no muestra los campos nuevos', await modal.locator('[data-carnet]').count() === 0 && await modal.locator(xp('Fecha de nacimiento')).count() === 0)
await modal.locator(xp('Puesto')).first().fill('Administración')
await modal.getByRole('button', { name: 'Guardar cambios' }).click()
await modal.waitFor({ state: 'hidden' })
check('y guarda como siempre', await hasta(async () => sql("select puesto from empleados where id = 'e0000000-0000-0000-0000-0000000000f1'") === 'Administración'))
await page.goto(BASE + '/', { waitUntil: 'networkidle' })
await page.waitForTimeout(1200)
check('Inicio sin el recuadro', await page.locator('[data-inicio-carnets]').count() === 0)
check('sin errores de consola', errores.length === 0, errores.join(' || '))
await browser.close()
process.exit(resumen() ? 1 : 0)
