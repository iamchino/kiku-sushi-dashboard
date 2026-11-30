// El dashboard nuevo sobre una base SIN el SQL 65: el recuadro del Kiku Libre
// avisa que falta el SQL y el resto de Configuración → Reservas se guarda
// como siempre (no manda columnas que la base no tiene).
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkprekl'
const sql = (q) => sqlBase(q, DB)
check('la base no tiene el SQL 65', sql("select count(*) from information_schema.columns where table_name = 'reservas_config' and column_name like 'libre_%'") === '0')

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1500 } })
await page.goto(BASE + '/configuracion', { waitUntil: 'networkidle' })
await page.getByRole('button', { name: 'Reservas', exact: true }).click()
const card = page.locator('[data-kiku-libre]')
await card.waitFor({ timeout: 15000 })
check('el recuadro avisa que falta el SQL 65 y que sigue como siempre', (await card.innerText()).includes('falta correr el SQL 65')
  && (await card.innerText()).includes('miércoles y jueves'))
check('sin controles para tocar', await card.locator('[data-libre-dia], [data-libre-turno], [data-libre-texto]').count() === 0)
// Sacar un turno de noche y guardar: tiene que andar.
await page.getByRole('button', { name: 'Quitar 21:30' }).click()
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.getByText('Guardado', { exact: true }).waitFor({ timeout: 15000 })
check('la pestaña se guarda igual', sql('select noche_slots::text from reservas_config') === '{20:00,20:30,21:00}')
check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
