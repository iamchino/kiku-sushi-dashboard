// ────────────────────────────────────────────────────────────────────────────
// Verifica la lógica del horario del Kiku Libre y del Omakase (30/11): leer la
// fila de la base (con y sin los SQL 65 y 66), los turnos vigentes (la misma
// regla que la base y la web), los días en palabras, avisos, validaciones y lo
// que se guarda.
//
// Uso:  npm run verificar:kikulibre
// ────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as eh from '../src/lib/experienciasHorario.js'

const { libre: LIBRE, omakase: OMAKASE } = eh.EXPERIENCIAS_HORARIO
assert.deepEqual(Object.keys(eh.EXPERIENCIAS_HORARIO), ['libre', 'omakase'], 'en este orden van los recuadros')

const cfg = { noche_slots: ['20:30', '20:00', '21:00', '21:30'], orden_llegada_slots: ['22:30', '21:30'] }
const noche = eh.turnosDeNoche(cfg)
assert.deepEqual(noche, ['20:00', '20:30', '21:00', '21:30', '22:30'], 'de mesa y de orden de llegada, sin repetir y en orden')
assert.deepEqual(eh.turnosDeNoche(null), [])

// ── Leer la fila: Kiku Libre ────────────────────────────────────────────────
// Base sin el SQL 65: no hay columnas → no disponible, con lo de siempre.
let e = eh.leerHorario(LIBRE, { id: 1, noche_slots: [] }, noche)
assert.equal(e.disponible, false)
assert.deepEqual(e.dias, [3, 4])
assert.equal(e.soloAlgunos, false)
assert.equal(e.texto, 'De 20:00 a 23:40 hs (cierra la barra de sushi)')
assert.equal(eh.leerHorario(LIBRE, null, noche).disponible, false)

e = eh.leerHorario(LIBRE, { libre_dias: [5, 2, 0], libre_slots: [], libre_horario_texto: 'De 20:30 a 23:00 hs' }, noche)
assert.equal(e.disponible, true)
assert.deepEqual(e.dias, [2, 5, 0], 'en el orden de la semana: lunes primero, domingo último')
assert.equal(e.soloAlgunos, false)
assert.equal(e.texto, 'De 20:30 a 23:00 hs')

e = eh.leerHorario(LIBRE, { libre_dias: [3], libre_slots: ['20:30', '20:00'], libre_horario_texto: '  ' }, noche)
assert.equal(e.soloAlgunos, true)
assert.deepEqual(e.slots, ['20:00', '20:30'])
assert.equal(e.texto, LIBRE.texto, 'texto vacío → el de siempre')
// Los turnos elegidos ya no existen: no hay restricción vigente.
assert.equal(eh.leerHorario(LIBRE, { libre_dias: [3], libre_slots: ['19:00'] }, noche).soloAlgunos, false)
// Días rotos en la base → miércoles y jueves.
assert.deepEqual(eh.leerHorario(LIBRE, { libre_dias: [], libre_slots: [] }, noche).dias, [3, 4])

// ── Leer la fila: Omakase ───────────────────────────────────────────────────
// Base con el 65 pero sin el 66: el Libre está, el Omakase todavía no.
const fila65 = { libre_dias: [3, 4], libre_slots: [], libre_horario_texto: 'x' }
assert.equal(eh.leerHorario(LIBRE, fila65, noche).disponible, true)
e = eh.leerHorario(OMAKASE, fila65, noche)
assert.equal(e.disponible, false)
assert.deepEqual(e.dias, [5, 6], 'viernes y sábado, como siempre')
assert.equal(e.texto, '', 'el Omakase no tiene renglón de horario por defecto')

e = eh.leerHorario(OMAKASE, { omakase_dias: [6, 4, 5], omakase_slots: ['21:00'], omakase_horario_texto: 'Único turno: 21:00 hs' }, noche)
assert.equal(e.disponible, true)
assert.deepEqual(e.dias, [4, 5, 6])
assert.equal(e.soloAlgunos, true)
assert.equal(e.texto, 'Único turno: 21:00 hs')
assert.equal(eh.leerHorario(OMAKASE, { omakase_dias: [5, 6], omakase_slots: [], omakase_horario_texto: '' }, noche).texto, '')

// ── Turnos vigentes (igual que kiku_libre_turnos() / kiku_omakase_turnos()) ─
assert.deepEqual(eh.turnosVigentes([], noche), noche, 'sin elegir = todos los de noche')
assert.deepEqual(eh.turnosVigentes(['20:30', '20:00'], noche), ['20:00', '20:30'])
assert.deepEqual(eh.turnosVigentes(['19:00'], noche), noche, 'los elegidos ya no existen = todos')
assert.deepEqual(eh.turnosVigentes(['19:00', '21:00'], noche), ['21:00'], 'vale el que sigue existiendo')
assert.deepEqual(eh.turnosVigentes(['20:00'], []), [])

// ── Días en palabras ────────────────────────────────────────────────────────
assert.equal(eh.diasEnPalabras([3, 4], true), 'Miércoles y jueves')
assert.equal(eh.diasEnPalabras([4, 3]), 'miércoles y jueves')
assert.equal(eh.diasEnPalabras([2, 3, 4], true), 'Martes a jueves')
assert.equal(eh.diasEnPalabras([2, 4, 5]), 'martes, jueves y viernes')
assert.equal(eh.diasEnPalabras([6, 0, 5], true), 'Viernes a domingo', 'el domingo va al final de la semana')
assert.equal(eh.diasEnPalabras([1, 2, 3, 6]), 'lunes a miércoles y sábado')
assert.equal(eh.diasEnPalabras([3]), 'miércoles')
assert.equal(eh.diasEnPalabras([]), '')
// Lo que dice cada recuadro sin su SQL es lo que la base trae de fábrica.
assert.equal(eh.diasEnPalabras(LIBRE.dias), LIBRE.diasEnPalabras)
assert.equal(eh.diasEnPalabras(OMAKASE.dias), OMAKASE.diasEnPalabras)

// ── Lo que va a decir la web ────────────────────────────────────────────────
assert.equal(eh.vistaWeb(LIBRE, { dias: [3, 4], texto: 'De 20:00 a 23:40 hs (cierra la barra de sushi)' }),
  'Miércoles y jueves de cada mes · De 20:00 a 23:40 hs (cierra la barra de sushi)')
assert.equal(eh.vistaWeb(LIBRE, { dias: [3, 4], texto: ' ' }),
  'Miércoles y jueves de cada mes · De 20:00 a 23:40 hs (cierra la barra de sushi)', 'el Libre nunca queda sin horario')
assert.equal(eh.vistaWeb(OMAKASE, { dias: [5, 6], texto: '' }), 'Viernes y sábado · Hasta 6 personas por reserva')
assert.equal(eh.vistaWeb(OMAKASE, { dias: [4, 5, 6], texto: 'Único turno: 21:00 hs' }),
  'Jueves a sábado · Hasta 6 personas por reserva · Único turno: 21:00 hs')

// ── Avisos ──────────────────────────────────────────────────────────────────
const franjas = [{ dow: 1, noche: true }, { dow: 2, noche: true }, { dow: 3, noche: true }, { dow: 4, noche: true }, { dow: 0, noche: false }]
assert.deepEqual(eh.avisosHorario(LIBRE, { dias: [3, 4] }, franjas, noche), [])
assert.deepEqual(eh.avisosHorario(LIBRE, { dias: [3, 0] }, franjas, noche),
  ['Domingo no tiene la franja Noche prendida en «Franjas por día»: ese día no se va a poder reservar el Kiku Libre.'])
assert.deepEqual(eh.avisosHorario(OMAKASE, { dias: [5, 6, 3] }, franjas, noche),
  ['Viernes y sábado no tienen la franja Noche prendida en «Franjas por día»: esos días no se va a poder reservar el Omakase.'])
assert.deepEqual(eh.avisosHorario(LIBRE, { dias: [3] }, franjas, []), ['No hay turnos de noche cargados: el Kiku Libre no va a mostrar horarios.'])

// ── Validar y guardar ───────────────────────────────────────────────────────
assert.equal(eh.validarHorario(LIBRE, { dias: [], slots: [], soloAlgunos: false, texto: 'x' }, noche), 'Kiku Libre: elegí al menos un día.')
assert.equal(eh.validarHorario(OMAKASE, { dias: [], slots: [], soloAlgunos: false, texto: '' }, noche), 'Omakase: elegí al menos un día.')
assert.equal(eh.validarHorario(LIBRE, { dias: [3], slots: [], soloAlgunos: true, texto: 'x' }, noche),
  'Kiku Libre: marcá al menos un turno, o elegí «En todos los turnos de noche».')
assert.equal(eh.validarHorario(OMAKASE, { dias: [5], slots: ['19:00'], soloAlgunos: true, texto: '' }, noche),
  'Omakase: marcá al menos un turno, o elegí «En todos los turnos de noche».', 'un turno que ya no existe no cuenta')
assert.match(eh.validarHorario(LIBRE, { dias: [3], slots: [], soloAlgunos: false, texto: 'x'.repeat(121) }, noche), /no puede pasar de 120 letras/)
assert.equal(eh.validarHorario(LIBRE, { dias: [3], slots: ['20:00'], soloAlgunos: true, texto: 'x' }, noche), null)
assert.equal(eh.validarHorario(LIBRE, { dias: [3], slots: [], soloAlgunos: false, texto: '' }, noche), null, 'texto vacío vale: se guarda el de siempre')
assert.equal(eh.validarHorario(OMAKASE, { dias: [5, 6], slots: [], soloAlgunos: false, texto: '' }, noche), null)

assert.deepEqual(eh.horarioParaGuardar(LIBRE, { dias: [5, 2, 0], slots: ['21:00', '19:00', '20:00'], soloAlgunos: true, texto: '  De 20 a 23 hs ' }, noche),
  { libre_dias: [0, 2, 5], libre_slots: ['20:00', '21:00'], libre_horario_texto: 'De 20 a 23 hs' },
  'los turnos que ya no existen no se guardan')
assert.deepEqual(eh.horarioParaGuardar(LIBRE, { dias: [3, 4], slots: ['20:00'], soloAlgunos: false, texto: '' }, noche),
  { libre_dias: [3, 4], libre_slots: [], libre_horario_texto: 'De 20:00 a 23:40 hs (cierra la barra de sushi)' },
  '«en todos» se guarda vacío')
assert.deepEqual(eh.horarioParaGuardar(OMAKASE, { dias: [6, 5, 4], slots: ['21:00'], soloAlgunos: true, texto: ' ' }, noche),
  { omakase_dias: [4, 5, 6], omakase_slots: ['21:00'], omakase_horario_texto: '' },
  'el renglón del Omakase puede quedar vacío')

console.log('✓ Horario del Kiku Libre y del Omakase: lectura, turnos vigentes, días en palabras, vista de la web, avisos, validación y guardado')
