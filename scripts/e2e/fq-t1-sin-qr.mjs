// Fichar sin el QR (SQL 62), en el navegador y con celular: el empleado con la
// cámara rota toca «No puedo escanear el QR», confirma y ficha con su
// ubicación. Lejos del local no puede (y puede reintentar). El QR sigue
// andando igual. El encargado ve esas marcas con «sin QR» y la explicación en
// «QR del local». Sin geocerca, el botón no aparece.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkfq'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const EMP = 'e0000000-0000-0000-0000-0000000000f1'   // Yamile Prueba, el usuario finanzas (seed-finanzas.sql)
const marcas = () => sql(`select string_agg(tipo || ':' || origen, ' ' order by ts) from fichajes where empleado_id = '${EMP}'`)
const pasan = (i) => sql(`update fichajes set ts = ts - interval '${i}', created_at = created_at - interval '${i}' where empleado_id = '${EMP}'`)

sql(`insert into puntos_fichaje (id, nombre, token, lat, lng, radio_m, activo) values
  ('f1000000-0000-0000-0000-00000000000a', 'Puerta', 'tok-a', -32.9500, -60.6500, 100, true)`)
const LOCAL = { latitude: -32.94973, longitude: -60.6500, accuracy: 15 }   // ~30 m
const LEJOS = { latitude: -32.9320, longitude: -60.6500, accuracy: 15 }    // ~2 km

const { browser, ctx, page, errores } = await abrir('finanzas', { viewport: { width: 390, height: 844 } })
await ctx.grantPermissions(['geolocation'], { origin: BASE })
await ctx.setGeolocation(LOCAL)
await page.goto(BASE + '/fichar', { waitUntil: 'networkidle' })
const boton = page.locator('[data-boton-sin-qr]')
const conf = page.locator('[data-confirmar]')
const main = page.locator('body')

console.log('— la cámara no anda: «No puedo escanear el QR»')
await boton.waitFor({ timeout: 15000 })
check('la pantalla ofrece «No puedo escanear el QR» y explica para qué', (await txt(boton)).includes('No puedo escanear el QR')
  && (await txt(main)).includes('Si la cámara no anda: fichás con tu ubicación, estando en el local.'))
await page.screenshot({ path: 'shots/fq-1-fichar.png' })
await boton.click()
await conf.waitFor()
check('pide confirmar la ENTRADA, avisando que es sin QR', /VAS A REGISTRAR TU ENTRADA/i.test(await txt(conf))
  && /Sin QR: tu ubicación tiene que dar que estás en el local/.test(await txt(conf.locator('[data-aviso-sin-qr]'))), await txt(conf))
await page.screenshot({ path: 'shots/fq-2-confirmar.png' })
await conf.getByRole('button', { name: /Registrar ENTRADA/ }).click()
check('entrada registrada (sin QR)', await hasta(async () => (await txt(main)).includes('Entrada registrada (sin QR)')), (await txt(main)).slice(0, 300))
check('la base: una entrada «sin_qr» a ~30 m', marcas() === 'entrada:sin_qr'
  && Number(sql(`select distancia_m from fichajes where empleado_id = '${EMP}'`)) <= 35, marcas())
check('figura «Trabajando» y la marca lleva «sin QR»', /Trabajando/.test(await txt(main)) && await page.locator('[data-marca-sin-qr]').count() === 1)
await page.screenshot({ path: 'shots/fq-3-listo.png' })

console.log('— lejos del local no se puede; se reintenta')
pasan('3 hours')
await page.reload({ waitUntil: 'networkidle' })
await ctx.setGeolocation(LEJOS)
await boton.waitFor()
await boton.click()
await conf.waitFor()
check('ahora le toca la SALIDA', /VAS A REGISTRAR TU SALIDA/i.test(await txt(conf)))
await conf.getByRole('button', { name: /Registrar SALIDA/ }).click()
check('a 2 km lo rechaza, con un mensaje claro', await hasta(async () => /Estás a ~\d+ m del local \(máx\. 100 m\)\. Para fichar sin el QR tenés que estar en el local\./.test(await txt(main))), (await txt(main)).slice(0, 300))
check('y ofrece reintentar', (await txt(main)).includes('Acercate al local y volvé a intentar, o escaneá el QR.') && (await txt(boton)).includes('Volver a intentar sin QR'))
await page.screenshot({ path: 'shots/fq-4-lejos.png' })
check('no quedó nada registrado', marcas() === 'entrada:sin_qr')
await ctx.setGeolocation(LOCAL)
await boton.click()
await conf.getByRole('button', { name: /Registrar SALIDA/ }).click()
check('ya en el local: salida registrada (sin QR)', await hasta(async () => (await txt(main)).includes('Salida registrada (sin QR)')))
check('la base: entrada y salida «sin_qr»', marcas() === 'entrada:sin_qr salida:sin_qr', marcas())

console.log('— el QR anda igual que siempre')
pasan('1 hour')
await page.goto(BASE + '/fichar?ficha=tok-a', { waitUntil: 'networkidle' })
await conf.waitFor()
check('al escanear, sin el aviso de «sin QR»', await conf.locator('[data-aviso-sin-qr]').count() === 0)
// La salida sin QR de hace 1 h se puede corregir igual que una por QR.
check('la salida sin QR de recién se puede corregir («Estoy terminando mi turno»)', await conf.getByRole('button', { name: /Estoy terminando mi turno/ }).count() === 1)
await conf.getByRole('button', { name: /Empiezo un turno nuevo/ }).click()
check('entrada por QR', await hasta(async () => /Entrada registrada/.test(await txt(main)) && !(await txt(main)).includes('Entrada registrada (sin QR)')))
check('la base: la última marca es «qr»', marcas() === 'entrada:sin_qr salida:sin_qr entrada:qr', marcas())
check('sin errores de consola (empleado)', errores.length === 0, errores.join(' || '))
await browser.close()

console.log('— el encargado (en las pruebas, el rol finanzas es el que ve Personal)')
const adm = await abrir('finanzas', { viewport: { width: 1360, height: 1000 } })
await adm.page.goto(BASE + '/personal', { waitUntil: 'networkidle' })
await adm.page.getByRole('button', { name: /^Fichajes/ }).first().click()
const turnoSinQr = adm.page.locator('[data-turno-sin-qr]')
check('en Fichajes → Turnos, el turno hecho sin QR lo dice a simple vista', await hasta(async () => (await turnoSinQr.count()) === 1), String(await turnoSinQr.count()))
await turnoSinQr.first().scrollIntoViewIfNeeded()
await adm.page.screenshot({ path: 'shots/fq-5-fichajes.png' })
await adm.page.getByRole('button', { name: 'Marcas sueltas' }).click()
const chips = adm.page.locator('[data-marca-sin-qr]')
check('en «Marcas sueltas», las dos marcas sin QR llevan la etiqueta', await hasta(async () => (await chips.count()) === 2), String(await chips.count()))
check('con la explicación al pasar el mouse', /no escaneó el QR: fichó con su ubicación/.test(await chips.first().getAttribute('title')))
await adm.page.getByRole('button', { name: /QR del local/ }).first().click()
check('«QR del local» explica el fichaje sin QR', await hasta(async () => (await txt(adm.page.locator('main'))).includes('ficha desde «No puedo escanear el QR», solo con su ubicación')))
check('sin errores de consola (encargado)', adm.errores.length === 0, adm.errores.join(' || '))
await adm.browser.close()

console.log('— sin geocerca no hay botón')
sql(`update puntos_fichaje set lat = null, lng = null`)
const sg = await abrir('finanzas', { viewport: { width: 390, height: 844 } })
await sg.page.goto(BASE + '/fichar', { waitUntil: 'networkidle' })
await sg.page.locator('[data-sin-qr-no]').waitFor({ timeout: 15000 })
check('sin geocerca: no aparece el botón y dice que le avise al encargado', await sg.page.locator('[data-boton-sin-qr]').count() === 0
  && (await txt(sg.page.locator('[data-sin-qr-no]'))).includes('Avisale al encargado para que cargue tu marca'))
check('sin errores de consola (sin geocerca)', sg.errores.length === 0, sg.errores.join(' || '))
await sg.browser.close()
process.exit(resumen() ? 1 : 0)
