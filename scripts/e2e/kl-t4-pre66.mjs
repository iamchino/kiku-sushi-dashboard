// Una base con el SQL 65 pero SIN el 66: el recuadro del Kiku Libre funciona y
// el del Omakase avisa que falta su SQL. Guardar no manda las columnas del
// Omakase, que la base todavía no tiene.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkpre66'
const sql = (q) => sqlBase(q, DB)
check('la base tiene el SQL 65 y no el 66', sql("select (select count(*) from information_schema.columns where table_name = 'reservas_config' and column_name like 'libre_%') || '|' || (select count(*) from information_schema.columns where table_name = 'reservas_config' and column_name like 'omakase_%')") === '3|0')

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1700 } })
await page.goto(BASE + '/configuracion', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Reservas', exact: true }).click()
const libre = page.locator('[data-exp-horario="libre"]')
const oma = page.locator('[data-exp-horario="omakase"]')
await oma.waitFor({ timeout: 15000 })
check('el Kiku Libre se puede tocar', await libre.locator('[data-exp-dia]').count() === 7)
check('el Omakase avisa que falta el SQL 66 y sigue viernes y sábado', (await oma.innerText()).includes('falta correr el SQL 66')
  && (await oma.innerText()).includes('viernes y sábado') && await oma.locator('[data-exp-dia]').count() === 0)
await libre.locator('[data-exp-dia="2"]').click()
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.getByText('Guardado', { exact: true }).waitFor({ timeout: 15000 })
check('guarda el Kiku Libre sin error', sql('select libre_dias::text from reservas_config') === '{2,3,4}')
check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
