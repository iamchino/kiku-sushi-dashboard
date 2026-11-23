// El dashboard nuevo contra una base SIN el SQL 62: Fichar no muestra el
// botón (dice que le avise al encargado) y el QR ficha como siempre.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkprefq'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
check('la base no tiene el SQL 62', sql("select to_regprocedure('public.fichar_sin_qr_disponible()') is null") === 't')
sql(`insert into puntos_fichaje (id, nombre, token, lat, lng, radio_m, activo) values
  ('f1000000-0000-0000-0000-00000000000a', 'Puerta', 'tok-a', -32.9500, -60.6500, 100, true)`)
const { browser, ctx, page, errores } = await abrir('finanzas', { viewport: { width: 390, height: 844 } })
await ctx.grantPermissions(['geolocation'], { origin: BASE })
await ctx.setGeolocation({ latitude: -32.94973, longitude: -60.6500, accuracy: 15 })
await page.goto(BASE + '/fichar', { waitUntil: 'networkidle' })
await page.locator('[data-sin-qr-no]').waitFor({ timeout: 15000 })
check('sin el SQL 62 no hay botón', await page.locator('[data-boton-sin-qr]').count() === 0)
await page.goto(BASE + '/fichar?ficha=tok-a', { waitUntil: 'networkidle' })
const conf = page.locator('[data-confirmar]')
await conf.waitFor()
await conf.getByRole('button', { name: /Registrar ENTRADA/ }).click()
check('el QR ficha como siempre', await hasta(async () => /Entrada registrada/.test(await txt(page.locator('body')))))
check('la base: entrada «qr»', sql("select string_agg(tipo || ':' || origen, ' ') from fichajes where empleado_id = 'e0000000-0000-0000-0000-0000000000f1'") === 'entrada:qr')
check('sin errores de consola', errores.length === 0, errores.join(' || '))
await browser.close()
process.exit(resumen() ? 1 : 0)
