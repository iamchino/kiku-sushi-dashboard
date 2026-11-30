// Horario del Kiku Libre (30/11, SQL 65). Configuración → Reservas → recuadro
// «Kiku Libre»: los días en que se ofrece, los turnos en los que se reserva y
// el renglón de horario que muestra la web. Lo que se guarda es lo que después
// acepta (o rechaza) la base cuando alguien reserva por la web.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
import { execFileSync } from 'node:child_process'
const DB = process.env.DB || 'kkkl'
const sql = (q) => sqlBase(q, DB)
const SHOTS = process.env.SHOTS || ''
const fila = () => sql("select libre_dias::text || '|' || libre_slots::text || '|' || libre_horario_texto from reservas_config where id = 1")
// Una reserva como la hace la web (anónima), el próximo día de la semana `dow`.
// Devuelve 't' si entró, o el motivo del rechazo.
const reservaWeb = (dow, hora, exp = 'kiku_libre') => {
  const q = `set role anon; select public.crear_reserva((select d::date from generate_series(current_date + 1, current_date + 7, interval '1 day') d where extract(dow from d)::int = ${dow} limit 1), '${hora}'::time, 2, 'Cliente Web', '3415550000', null, null, 'web', 90, true, null, null, '${exp}') is not null`
  try {
    return execFileSync('psql', ['-h', '/var/tmp/pgtest', '-p', '5499', '-U', 'postgres', '-d', DB, '-At', '-v', 'ON_ERROR_STOP=1', '-c', q],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim().split('\n').pop()
  } catch (e) { return (String(e.stderr || e.message).match(/ERROR:\s+(.*)/) || [])[1] || 'error' }
}

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1500 } })
const entrar = async () => {
  await page.goto(BASE + '/configuracion', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Reservas', exact: true }).click()
  await page.locator('[data-kiku-libre]').waitFor({ timeout: 15000 })
}
await entrar()
const card = page.locator('[data-kiku-libre]')
const dia = (d) => card.locator(`[data-libre-dia="${d}"]`)
const turno = (t) => card.locator(`[data-libre-turno="${t}"]`)
const apretados = async (sel) => (await card.locator(`${sel}[aria-pressed="true"]`).allInnerTexts()).map(t => t.trim()).join(' ')
const vista = async () => (await card.locator('[data-libre-vista]').innerText()).replace(/\s+/g, ' ').trim()
const guardar = async () => {
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByText('Guardado', { exact: true }).waitFor({ timeout: 15000 })
}

console.log('— como arranca: lo de siempre')
check('el recuadro está en Reservas, sin aviso de SQL', await card.locator('[data-libre-falta-sql]').count() === 0 && await page.locator('[data-kiku-libre]').count() === 1)
check('miércoles y jueves marcados', (await apretados('[data-libre-dia]')) === 'Mié Jue', await apretados('[data-libre-dia]'))
check('en todos los turnos de noche (también el de orden de llegada)', await card.locator('[data-libre-modo="todos"]').isChecked()
  && (await card.locator('[data-libre-turno]').allInnerTexts()).join(' ') === '20:00 20:30 21:00 21:30 22:30')
check('el horario que muestra la web', await card.locator('[data-libre-texto]').inputValue() === 'De 20:00 a 23:40 hs (cierra la barra de sushi)')
check('la vista previa', (await vista()) === 'En la página del Kiku Libre: Miércoles y jueves de cada mes · De 20:00 a 23:40 hs (cierra la barra de sushi) Al reservar se puede elegir: 20:00 · 20:30 · 21:00 · 21:30 · 22:30', await vista())
check('la base acepta miércoles y no martes', reservaWeb(3, '20:30') === 't' && reservaWeb(2, '20:30') === 'Esa experiencia no está disponible ese día.')
if (SHOTS) await card.screenshot({ path: `${SHOTS}/kiku-libre-1-recuadro.png` })

console.log('— cambiar días, turnos y texto')
await dia(3).click(); await dia(2).click(); await dia(5).click()
check('la vista previa sigue los días', (await vista()).startsWith('En la página del Kiku Libre: Martes, jueves y viernes de cada mes'), await vista())
await card.locator('[data-libre-modo="algunos"]').check()
check('«Solo en estos» arranca con todos marcados', (await apretados('[data-libre-turno]')) === '20:00 20:30 21:00 21:30 22:30', await apretados('[data-libre-turno]'))
await turno('21:30').click(); await turno('22:30').click()
await card.locator('[data-libre-texto]').fill('De 20:00 a 23:00 hs')
check('la vista previa sigue los turnos y el texto', (await vista()) === 'En la página del Kiku Libre: Martes, jueves y viernes de cada mes · De 20:00 a 23:00 hs Al reservar se puede elegir: 20:00 · 20:30 · 21:00', await vista())
if (SHOTS) await card.screenshot({ path: `${SHOTS}/kiku-libre-2-cambiado.png` })
await guardar()
check('guardado en la base', fila() === '{2,4,5}|{20:00,20:30,21:00}|De 20:00 a 23:00 hs', fila())
check('lo demás de la pestaña quedó igual', sql("select noche_slots::text || '|' || orden_llegada_slots::text || '|' || (select count(*) from reservas_dias where noche) from reservas_config") === '{20:00,20:30,21:00,21:30}|{22:30}|6')

console.log('— y la base ya responde con lo nuevo')
check('martes y viernes sí; miércoles ya no', reservaWeb(2, '20:00') === 't' && reservaWeb(5, '21:00') === 't'
  && reservaWeb(3, '20:30') === 'Esa experiencia no está disponible ese día.', `${reservaWeb(3, '20:30')}`)
check('un turno que no se eligió, no', reservaWeb(2, '21:30') === 'El Kiku Libre se reserva en estos horarios: 20:00, 20:30, 21:00.', reservaWeb(2, '21:30'))
check('la carta sigue en cualquier turno', reservaWeb(2, '21:30', 'carta_abierta') === 't' && reservaWeb(3, '12:30', 'carta_abierta') === 't')

console.log('— al volver a entrar está como quedó')
await entrar()
check('días, modo, turnos y texto', (await apretados('[data-libre-dia]')) === 'Mar Jue Vie' && await card.locator('[data-libre-modo="algunos"]').isChecked()
  && (await apretados('[data-libre-turno]')) === '20:00 20:30 21:00' && await card.locator('[data-libre-texto]').inputValue() === 'De 20:00 a 23:00 hs',
  `${await apretados('[data-libre-dia]')} | ${await apretados('[data-libre-turno]')}`)

console.log('— avisos y validaciones')
await dia(0).click()
check('un día sin la franja Noche avisa', (await card.locator('[data-libre-aviso]').innerText()).includes('Domingo no tiene la franja Noche prendida en «Franjas por día»: ese día no se va a poder reservar el Kiku Libre.'))
await dia(0).click()
check('y el aviso se va al sacarlo', await card.locator('[data-libre-aviso]').count() === 0)
for (const d of [2, 4, 5]) await dia(d).click()
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.getByText('Kiku Libre: elegí al menos un día.').waitFor({ timeout: 15000 })
check('sin días no guarda', fila() === '{2,4,5}|{20:00,20:30,21:00}|De 20:00 a 23:00 hs', fila())
for (const d of [2, 4, 5]) await dia(d).click()
for (const t of ['20:00', '20:30', '21:00']) await turno(t).click()
await page.getByRole('button', { name: 'Guardar cambios' }).click()
await page.getByText('Kiku Libre: marcá al menos un turno, o elegí «En todos los turnos de noche».').waitFor({ timeout: 15000 })
check('«Solo en estos» sin turnos no guarda', fila() === '{2,4,5}|{20:00,20:30,21:00}|De 20:00 a 23:00 hs', fila())
for (const t of ['20:00', '20:30', '21:00']) await turno(t).click()

console.log('— sacar un turno de noche lo saca también del Kiku Libre')
await page.getByRole('button', { name: 'Quitar 21:00' }).click()
check('ya no figura entre los turnos del Kiku Libre', await turno('21:00').count() === 0 && (await vista()).endsWith('Al reservar se puede elegir: 20:00 · 20:30'), await vista())
await guardar()
check('guardado: ni en la noche ni en el Kiku Libre', sql("select noche_slots::text || '|' || libre_slots::text from reservas_config") === '{20:00,20:30,21:30}|{20:00,20:30}')

console.log('— volver a «todos los turnos»')
await card.locator('[data-libre-modo="todos"]').check()
await guardar()
check('se guarda vacío: vale cualquier turno de noche', sql('select libre_slots::text from reservas_config') === '{}' && reservaWeb(4, '22:30') === 't', reservaWeb(4, '22:30'))

check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
