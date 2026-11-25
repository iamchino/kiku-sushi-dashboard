// Ficha del empleado (SQL 63): fecha de nacimiento, domicilio y carnet de
// manipulación de alimentos con su vencimiento. El aviso sale un mes antes en
// Personal → Empleados y en Inicio, solo para quien ve Personal.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkle'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const xp = (label) => `xpath=.//label[starts-with(normalize-space(.), "${label}")]/following-sibling::*[1]/descendant-or-self::*[self::input or self::select or self::textarea][1] | .//label[starts-with(normalize-space(.), "${label}")]/following-sibling::select[1]`
const HOY = sql("select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD')")
const masDias = (n) => sql(`select to_char('${HOY}'::date + ${n}, 'YYYY-MM-DD')`)
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const EMP = 'e0000000-0000-0000-0000-0000000000f1'   // Yamile Prueba (seed-finanzas.sql)
// Dos más: uno con el carnet vencido hace 3 días y otro al día; una baja vencida no avisa.
sql(`insert into empleados (id, nombre, apellido, activo, carnet_manipulacion_vence) values
  ('e2000000-0000-0000-0000-000000000001', 'Bruno', 'Vencido', true, '${masDias(-3)}'),
  ('e2000000-0000-0000-0000-000000000002', 'Carla', 'AlDia', true, '${masDias(200)}'),
  ('e2000000-0000-0000-0000-000000000003', 'Dario', 'Baja', false, '${masDias(-30)}')`)

const { browser, page, errores } = await abrir('finanzas', { viewport: { width: 1360, height: 1300 } })
await page.goto(BASE + '/personal?seccion=empleados', { waitUntil: 'networkidle' })
const fila = (nombre) => page.locator('div.rounded-xl', { hasText: nombre }).filter({ has: page.locator('button') }).last()
await fila('Yamile Prueba').waitFor({ timeout: 15000 })

console.log('— la ficha: fecha de nacimiento, domicilio y carnet')
await fila('Yamile Prueba').locator('button').first().click()
const modal = page.locator('.fixed.inset-0').filter({ has: page.getByRole('heading', { name: /Editar empleado/ }) })
await modal.waitFor()
const campo = (label) => modal.locator(xp(label)).first()
check('el formulario tiene los campos nuevos', await campo('Fecha de nacimiento').count() === 1 && await campo('Domicilio actual').count() === 1
  && /Carnet de manipulación de alimentos/.test(await txt(modal.locator('[data-carnet]'))))
check('sin vencimiento, explica para qué sirve', /avisa un mes antes en Inicio y en Personal → Empleados/.test(await txt(modal.locator('[data-estado-carnet]'))))
await campo('Fecha de nacimiento').fill('2030-01-01')
await modal.getByRole('button', { name: 'Guardar cambios' }).click()
check('una fecha de nacimiento futura no se guarda', /no puede ser futura/.test(await txt(modal)))
await campo('Fecha de nacimiento').fill('1969-05-08')
check('muestra la edad', /\d+ años/.test(await txt(modal.locator('[data-edad]'))))
await campo('Domicilio actual').fill('Calle de prueba 123, Rosario')
await campo('Número (opcional)').fill('CM-0001')
await campo('Vence').fill(masDias(20))
check('con el vencimiento en 20 días, avisa en el mismo formulario', await modal.locator('[data-estado-carnet="por_vencer"]').count() === 1
  && (await txt(modal.locator('[data-estado-carnet]'))).includes(`Vence el ${ddmm(masDias(20))} (faltan 20 días). Hay que renovarlo y cargar la fecha nueva.`), await txt(modal.locator('[data-estado-carnet]')))
await modal.locator('[data-carnet]').scrollIntoViewIfNeeded()
await page.screenshot({ path: 'shots/le-1-ficha.png' })
await modal.getByRole('button', { name: 'Guardar cambios' }).click()
await modal.waitFor({ state: 'hidden' })
check('la base guardó los cuatro datos', await hasta(async () => sql(`select fecha_nacimiento || '|' || domicilio || '|' || carnet_manipulacion_numero || '|' || carnet_manipulacion_vence from empleados where id = '${EMP}'`)
  === `1969-05-08|Calle de prueba 123, Rosario|CM-0001|${masDias(20)}`))

console.log('— el aviso en Personal → Empleados')
const avisos = page.locator('[data-avisos-carnet]')
check('recuadro con los 2 para renovar: el vencido primero', await hasta(async () => (await avisos.count()) === 1 && /2 para renovar/.test(await txt(avisos))), await avisos.count() ? await txt(avisos) : 'sin recuadro')
const t = await txt(avisos)
check('Bruno: venció hace 3 días; Yamile: faltan 20 días (y no la baja ni el que está al día)', t.indexOf('Bruno Vencido') < t.indexOf('Yamile Prueba')
  && t.includes(`Venció el ${ddmm(masDias(-3))} (hace 3 días)`) && t.includes(`Vence el ${ddmm(masDias(20))} (faltan 20 días)`)
  && !t.includes('Carla') && !t.includes('Dario'), t)
check('etiquetas en la lista', await fila('Bruno Vencido').locator('[data-chip-carnet="vencido"]').count() === 1
  && (await txt(fila('Yamile Prueba').locator('[data-chip-carnet="por_vencer"]'))) === 'carnet vence en 20 días'
  && await fila('Carla AlDia').locator('[data-chip-carnet]').count() === 0)
check('cuenta los activos sin el carnet cargado', await page.locator('[data-sin-carnet]').count() === 0 || /sin|no tiene|no tienen/.test(await txt(page.locator('[data-sin-carnet]'))))
await page.screenshot({ path: 'shots/le-2-empleados.png' })
await avisos.locator('[data-aviso-carnet]', { hasText: 'Bruno' }).getByRole('button', { name: 'Cargar la fecha nueva' }).click()
await modal.waitFor()
await campo('Vence').fill(masDias(365))
check('al cargar la fecha renovada, dice que está vigente', await modal.locator('[data-estado-carnet="vigente"]').count() === 1)
await modal.getByRole('button', { name: 'Guardar cambios' }).click()
await modal.waitFor({ state: 'hidden' })
check('y sale del aviso', await hasta(async () => /1 para renovar/.test(await txt(avisos)) && !(await txt(avisos)).includes('Bruno')))

console.log('— arriba de Personal, en cualquier pestaña')
await page.goto(BASE + '/personal', { waitUntil: 'networkidle' })
const ini = page.locator('[data-inicio-carnets]')
check('Personal (Liquidación) muestra el carnet por vencer', await hasta(async () => (await ini.count()) === 1) && /1 para renovar/.test(await txt(ini)), await ini.count() ? await txt(ini) : 'sin recuadro')
await ini.getByRole('button', { name: /Ver en Empleados/ }).click()
check('«Ver en Empleados» cambia de pestaña (y ahí está el detalle)', await hasta(async () => (await page.locator('[data-avisos-carnet]').count()) === 1 && (await ini.count()) === 0))
check('sin errores de consola (finanzas)', errores.length === 0, errores.join(' || '))
await browser.close()

console.log('— Inicio (el rol admin ve Inicio; en las pruebas se le da también Personal)')
sql("insert into rol_permisos (rol_id, recurso_id, ver, editar) values ('admin', 'personal', true, true) on conflict (rol_id, recurso_id) do update set ver = true")
const ad = await abrir('admin', { viewport: { width: 1360, height: 1100 } })
await ad.page.goto(BASE + '/', { waitUntil: 'networkidle' })
const iniA = ad.page.locator('[data-inicio-carnets]')
check('Inicio muestra el carnet por vencer', await hasta(async () => (await iniA.count()) === 1) && /1 para renovar/.test(await txt(iniA))
  && (await txt(iniA)).includes(`Yamile Prueba · Vence el ${ddmm(masDias(20))} (faltan 20 días)`), await iniA.count() ? await txt(iniA) : 'sin recuadro')
await ad.page.screenshot({ path: 'shots/le-3-inicio.png' })
await iniA.getByRole('link', { name: /Ver en Personal/ }).click()
check('«Ver en Personal» abre la pestaña Empleados', await hasta(async () => (await ad.page.locator('[data-avisos-carnet]').count()) === 1))
check('sin errores de consola (admin)', ad.errores.length === 0, ad.errores.join(' || '))
await ad.browser.close()

console.log('— quien no ve Personal no ve el aviso')
const mz = await abrir('mozo', { viewport: { width: 1360, height: 900 } })
await mz.page.goto(BASE + '/', { waitUntil: 'networkidle' })
await mz.page.waitForTimeout(1500)
check('mozo: sin el recuadro en Inicio', await mz.page.locator('[data-inicio-carnets]').count() === 0)
check('sin errores de consola (mozo)', mz.errores.length === 0, mz.errores.join(' || '))
await mz.browser.close()
process.exit(resumen() ? 1 : 0)
