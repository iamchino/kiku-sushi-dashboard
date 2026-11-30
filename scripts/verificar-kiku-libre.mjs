// ────────────────────────────────────────────────────────────────────────────
// Verifica la lógica del horario del Kiku Libre (30/11): leer la fila de la
// base (con y sin el SQL 65), los turnos vigentes (la misma regla que la base y
// la web), los días en palabras, avisos, validaciones y lo que se guarda.
//
// Uso:  npm run verificar:kikulibre
// ────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as kl from '../src/lib/kikuLibreHorario.js'

const cfg = { noche_slots: ['20:30', '20:00', '21:00', '21:30'], orden_llegada_slots: ['22:30', '21:30'] }
const noche = kl.turnosDeNoche(cfg)
assert.deepEqual(noche, ['20:00', '20:30', '21:00', '21:30', '22:30'], 'de mesa y de orden de llegada, sin repetir y en orden')
assert.deepEqual(kl.turnosDeNoche(null), [])

// ── Leer la fila ────────────────────────────────────────────────────────────
// Base sin el SQL 65: no hay columnas → no disponible, con lo de siempre.
let e = kl.leerLibreHorario({ id: 1, noche_slots: [] }, noche)
assert.equal(e.disponible, false)
assert.deepEqual(e.dias, [3, 4])
assert.equal(e.soloAlgunos, false)
assert.equal(e.texto, 'De 20:00 a 23:40 hs (cierra la barra de sushi)')
assert.equal(kl.leerLibreHorario(null, noche).disponible, false)

e = kl.leerLibreHorario({ libre_dias: [5, 2, 0], libre_slots: [], libre_horario_texto: 'De 20:30 a 23:00 hs' }, noche)
assert.equal(e.disponible, true)
assert.deepEqual(e.dias, [2, 5, 0], 'en el orden de la semana: lunes primero, domingo último')
assert.equal(e.soloAlgunos, false)
assert.equal(e.texto, 'De 20:30 a 23:00 hs')

e = kl.leerLibreHorario({ libre_dias: [3], libre_slots: ['20:30', '20:00'], libre_horario_texto: '  ' }, noche)
assert.equal(e.soloAlgunos, true)
assert.deepEqual(e.slots, ['20:00', '20:30'])
assert.equal(e.texto, kl.LIBRE_HORARIO_DEFECTO.texto, 'texto vacío → el de siempre')
// Los turnos elegidos ya no existen: no hay restricción vigente.
assert.equal(kl.leerLibreHorario({ libre_dias: [3], libre_slots: ['19:00'] }, noche).soloAlgunos, false)
// Días rotos en la base → miércoles y jueves.
assert.deepEqual(kl.leerLibreHorario({ libre_dias: [], libre_slots: [] }, noche).dias, [3, 4])

// ── Turnos vigentes (igual que kiku_libre_turnos() en la base) ──────────────
assert.deepEqual(kl.turnosLibreVigentes([], noche), noche, 'sin elegir = todos los de noche')
assert.deepEqual(kl.turnosLibreVigentes(['20:30', '20:00'], noche), ['20:00', '20:30'])
assert.deepEqual(kl.turnosLibreVigentes(['19:00'], noche), noche, 'los elegidos ya no existen = todos')
assert.deepEqual(kl.turnosLibreVigentes(['19:00', '21:00'], noche), ['21:00'], 'vale el que sigue existiendo')
assert.deepEqual(kl.turnosLibreVigentes(['20:00'], []), [])

// ── Días en palabras ────────────────────────────────────────────────────────
assert.equal(kl.diasEnPalabras([3, 4], true), 'Miércoles y jueves')
assert.equal(kl.diasEnPalabras([4, 3]), 'miércoles y jueves')
assert.equal(kl.diasEnPalabras([2, 3, 4], true), 'Martes a jueves')
assert.equal(kl.diasEnPalabras([2, 4, 5]), 'martes, jueves y viernes')
assert.equal(kl.diasEnPalabras([6, 0, 5], true), 'Viernes a domingo', 'el domingo va al final de la semana')
assert.equal(kl.diasEnPalabras([1, 2, 3, 6]), 'lunes a miércoles y sábado')
assert.equal(kl.diasEnPalabras([3]), 'miércoles')
assert.equal(kl.diasEnPalabras([]), '')

assert.equal(kl.vistaWebLibre({ dias: [3, 4], texto: 'De 20:00 a 23:40 hs (cierra la barra de sushi)' }),
  'Miércoles y jueves de cada mes · De 20:00 a 23:40 hs (cierra la barra de sushi)')

// ── Avisos ──────────────────────────────────────────────────────────────────
const franjas = [{ dow: 1, noche: true }, { dow: 2, noche: true }, { dow: 3, noche: true }, { dow: 4, noche: true }, { dow: 0, noche: false }]
assert.deepEqual(kl.avisosLibre({ dias: [3, 4] }, franjas, noche), [])
assert.deepEqual(kl.avisosLibre({ dias: [3, 0] }, franjas, noche),
  ['Domingo no tiene la franja Noche prendida en «Franjas por día»: ese día no se va a poder reservar el Kiku Libre.'])
assert.deepEqual(kl.avisosLibre({ dias: [5, 6, 3] }, franjas, noche),
  ['Viernes y sábado no tienen la franja Noche prendida en «Franjas por día»: esos días no se va a poder reservar el Kiku Libre.'])
assert.deepEqual(kl.avisosLibre({ dias: [3] }, franjas, []), ['No hay turnos de noche cargados: el Kiku Libre no va a mostrar horarios.'])

// ── Validar y guardar ───────────────────────────────────────────────────────
assert.equal(kl.validarLibre({ dias: [], slots: [], soloAlgunos: false, texto: 'x' }, noche), 'Kiku Libre: elegí al menos un día.')
assert.equal(kl.validarLibre({ dias: [3], slots: [], soloAlgunos: true, texto: 'x' }, noche),
  'Kiku Libre: marcá al menos un turno, o elegí «En todos los turnos de noche».')
assert.equal(kl.validarLibre({ dias: [3], slots: ['19:00'], soloAlgunos: true, texto: 'x' }, noche),
  'Kiku Libre: marcá al menos un turno, o elegí «En todos los turnos de noche».', 'un turno que ya no existe no cuenta')
assert.match(kl.validarLibre({ dias: [3], slots: [], soloAlgunos: false, texto: 'x'.repeat(121) }, noche), /no puede pasar de 120 letras/)
assert.equal(kl.validarLibre({ dias: [3], slots: ['20:00'], soloAlgunos: true, texto: 'x' }, noche), null)
assert.equal(kl.validarLibre({ dias: [3], slots: [], soloAlgunos: false, texto: '' }, noche), null, 'texto vacío vale: se guarda el de siempre')

assert.deepEqual(kl.libreParaGuardar({ dias: [5, 2, 0], slots: ['21:00', '19:00', '20:00'], soloAlgunos: true, texto: '  De 20 a 23 hs ' }, noche),
  { libre_dias: [0, 2, 5], libre_slots: ['20:00', '21:00'], libre_horario_texto: 'De 20 a 23 hs' },
  'los turnos que ya no existen no se guardan')
assert.deepEqual(kl.libreParaGuardar({ dias: [3, 4], slots: ['20:00'], soloAlgunos: false, texto: '' }, noche),
  { libre_dias: [3, 4], libre_slots: [], libre_horario_texto: 'De 20:00 a 23:40 hs (cierra la barra de sushi)' },
  '«en todos» se guarda vacío')

console.log('✓ Horario del Kiku Libre: lectura, turnos vigentes, días en palabras, avisos, validación y guardado')
