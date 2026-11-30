// Horario del Omakase (30/11, SQL 66). Configuración → Reservas → recuadro
// «Omakase», debajo del del Kiku Libre: días, turnos y un renglón opcional de
// horario para la web. Cada recuadro guarda lo suyo, con el mismo botón.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
import { execFileSync } from 'node:child_process'
const DB = process.env.DB || 'kkkl'
const sql = (q) => sqlBase(q, DB)
const SHOTS = process.env.SHOTS || ''
const omakase = () => sql("select omakase_dias::text || '|' || omakase_slots::text || '|[' || omakase_horario_texto || ']' from reservas_config where id = 1")
const libre = () => sql("select libre_dias::text || '|' || libre_slots::text || '|' || libre_horario_texto from reservas_config where id = 1")
// Una reserva como la hace la web (anónima), el próximo día de la semana `dow`.
const reservaWeb = (dow, hora, exp = 'omakase') => {
  const q = `set role anon; select public.crear_reserva((select d::date from generate_series(current_date + 1, current_date + 7, interval '1 day') d where extract(dow from d)::int = ${dow} limit 1), '${hora}'::time, 1, 'Cliente Web', '3415550000', null, null, 'web', 90, true, null, null, '${exp}') is not null`
  try {
    return execFileSync('psql', ['-h', '/var/tmp/pgtest', '-p', '5499', '-U', 'postgres', '-d', DB, '-At', '-v', 'ON_ERROR_STOP=1', '-c', q],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').pop()
  } catch (e) { return (String(e.stderr || e.message).match(/ERROR:\s+(.*)/) || [])[1] || 'error' }
}

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1900 } })
const entrar = async () => {
  await page.goto(BASE + '/configuracion', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Reservas', exact: true }).click()
  await page.locator('[data-exp-horario="omakase"]').waitFor({ timeout: 15000 })
}
await entrar()
const card = page.locator('[data-exp-horario="omakase"]')
const cardLibre = page.locator('[data-exp-horario="libre"]')
const dia = (d, c = card) => c.locator(`[data-exp-dia="${d}"]`)
const turno = (t) => card.locator(`[data-exp-turno="${t}"]`)
const apretados = async (sel, c = card) => (await c.locator(`${sel}[aria-pressed="true"]`).allInnerTexts()).map(t => t.trim()).join(' ')
const vista = async () => (await card.locator('[data-exp-vista]').innerText()).replace(/\s+/g, ' ').trim()
const guardar = async () => {
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByText('Guardado', { exact: true }).waitFor({ timeout: 15000 })
}

console.log('— como arranca: lo de siempre')
check('los dos recuadros, primero el Kiku Libre y después el Omakase', (await page.locator('[data-exp-horario]').evaluateAll(els => els.map(e => e.getAttribute('data-exp-horario')))).join(' ') === 'libre omakase'
  && await page.locator('[data-exp-falta-sql]').count() === 0)
check('viernes y sábado marcados', (await apretados('[data-exp-dia]')) === 'Vie Sáb', await apretados('[data-exp-dia]'))
check('en todos los turnos de noche y sin renglón de horario', await card.locator('[data-exp-modo="todos"]').isChecked()
  && await card.locator('[data-exp-texto]').inputValue() === '')
check('la vista previa', (await vista()) === 'En la página del Omakase: Viernes y sábado · Hasta 6 personas por reserva Al reservar se puede elegir: 20:00 · 20:30 · 21:00 · 21:30 · 22:30', await vista())
check('la base acepta viernes y no jueves', reservaWeb(5, '21:00') === 't' && reservaWeb(4, '21:00') === 'Esa experiencia no está disponible ese día.')
check('y ya no al mediodía', reservaWeb(5, '12:30') === 'El omakase se reserva en estos horarios: 20:00, 20:30, 21:00, 21:30, 22:30.', reservaWeb(5, '12:30'))

console.log('— sumar el jueves, un solo turno y el renglón de horario')
await dia(4).click()
await card.locator('[data-exp-modo="algunos"]').check()
for (const t of ['20:00', '20:30', '21:30', '22:30']) await turno(t).click()
await card.locator('[data-exp-texto]').fill('Único turno: 21:00 hs')
check('la vista previa', (await vista()) === 'En la página del Omakase: Jueves a sábado · Hasta 6 personas por reserva · Único turno: 21:00 hs Al reservar se puede elegir: 21:00', await vista())
if (SHOTS) await card.screenshot({ path: `${SHOTS}/omakase-1-recuadro.png` })
await guardar()
check('guardado en la base', omakase() === '{4,5,6}|{21:00}|[Único turno: 21:00 hs]', omakase())
check('el Kiku Libre no se tocó', libre() === '{3,4}|{}|De 20:00 a 23:40 hs (cierra la barra de sushi)', libre())
check('la base ya responde: jueves 21:00 sí, viernes 20:00 no', reservaWeb(4, '21:00') === 't'
  && reservaWeb(5, '20:00') === 'El omakase se reserva en estos horarios: 21:00.', reservaWeb(5, '20:00'))
check('el Kiku Libre sigue miércoles, en cualquier turno de noche', reservaWeb(3, '20:30', 'kiku_libre') === 't')

console.log('— al volver a entrar está como quedó, cada recuadro con lo suyo')
await entrar()
check('Omakase', (await apretados('[data-exp-dia]')) === 'Jue Vie Sáb' && await card.locator('[data-exp-modo="algunos"]').isChecked()
  && (await apretados('[data-exp-turno]')) === '21:00' && await card.locator('[data-exp-texto]').inputValue() === 'Único turno: 21:00 hs',
  `${await apretados('[data-exp-dia]')} | ${await apretados('[data-exp-turno]')}`)
check('Kiku Libre', (await apretados('[data-exp-dia]', cardLibre)) === 'Mié Jue' && await cardLibre.locator('[data-exp-modo="todos"]').isChecked())

console.log('— validación propia')
for (const d of [4, 5, 6]) await dia(d).click()
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.getByText('Omakase: elegí al menos un día.').waitFor({ timeout: 15000 })
check('sin días no guarda nada', omakase() === '{4,5,6}|{21:00}|[Único turno: 21:00 hs]', omakase())
for (const d of [5, 6]) await dia(d).click()

console.log('— los dos recuadros se guardan juntos')
await dia(2, cardLibre).click()
await card.locator('[data-exp-modo="todos"]').check()
await card.locator('[data-exp-texto]').fill('')
await guardar()
check('Omakase: viernes y sábado, todos los turnos, sin renglón', omakase() === '{5,6}|{}|[]', omakase())
check('Kiku Libre: se sumó el martes', libre() === '{2,3,4}|{}|De 20:00 a 23:40 hs (cierra la barra de sushi)', libre())

check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
