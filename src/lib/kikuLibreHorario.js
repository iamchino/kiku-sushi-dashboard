// Lógica pura del horario del Kiku Libre (Configuración → Reservas → «Kiku
// Libre», SQL 65). Sin React ni Supabase: la prueba
// scripts/verificar-kiku-libre.mjs la corre con Node.
//
// Tres datos en reservas_config:
//   libre_dias           días de la semana en que se ofrece (0 = domingo … 6 = sábado)
//   libre_slots          turnos en los que se reserva; vacío = todos los de noche
//   libre_horario_texto  el renglón de horario de la página del Kiku Libre
// La web y la base aplican LA MISMA regla para los turnos (turnosLibreVigentes
// acá, kiku_libre_turnos() en la base, turnosDeKikuLibre en la web).

export const LIBRE_HORARIO_DEFECTO = {
  dias: [3, 4],
  slots: [],
  texto: 'De 20:00 a 23:40 hs (cierra la barra de sushi)',
}
export const LIBRE_TEXTO_MAX = 120

const ES_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
// Lunes primero, domingo último: así se lee una semana.
export const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0]
export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const limpiarDias = (dias) => ORDEN_SEMANA.filter(d => (dias || []).map(Number).includes(d))
const limpiarSlots = (slots) => [...new Set((slots || []).map(String))].filter(s => ES_HHMM.test(s)).sort()

/**
 * Fila de reservas_config → estado del recuadro. `disponible` = la base tiene
 * las columnas (SQL 65 corrido).
 */
export function leerLibreHorario(fila, turnosNoche = []) {
  const disponible = !!fila && Object.prototype.hasOwnProperty.call(fila, 'libre_dias')
  const dias = limpiarDias(disponible && Array.isArray(fila.libre_dias) ? fila.libre_dias : LIBRE_HORARIO_DEFECTO.dias)
  const slots = limpiarSlots(disponible ? fila.libre_slots : [])
  const texto = disponible && typeof fila.libre_horario_texto === 'string' && fila.libre_horario_texto.trim()
    ? fila.libre_horario_texto : LIBRE_HORARIO_DEFECTO.texto
  return {
    disponible,
    dias: dias.length ? dias : limpiarDias(LIBRE_HORARIO_DEFECTO.dias),
    slots,
    // «Solo en estos» si hay algún turno elegido que sigue existiendo.
    soloAlgunos: slots.some(s => turnosNoche.includes(s)),
    texto,
  }
}

/** Turnos de noche: los de mesa y los de orden de llegada, ordenados. */
export function turnosDeNoche(cfg) {
  return limpiarSlots([...(cfg?.noche_slots || []), ...(cfg?.orden_llegada_slots || [])])
}

/**
 * Turnos en los que se puede reservar el Kiku Libre: los elegidos que siguen
 * existiendo entre los de noche; si no hay ninguno, todos los de noche.
 */
export function turnosLibreVigentes(slots, turnosNoche) {
  const noche = limpiarSlots(turnosNoche)
  const vigentes = limpiarSlots(slots).filter(s => noche.includes(s))
  return vigentes.length ? vigentes : noche
}

/** [3,4] → "miércoles y jueves" · [2,3,4] → "martes a jueves" · [2,4,5] → "martes, jueves y viernes". */
export function diasEnPalabras(dias, capitalizar = false) {
  const set = new Set(limpiarDias(dias))
  const tramos = []
  let actual = []
  for (const d of ORDEN_SEMANA) {
    if (set.has(d)) actual.push(d)
    else if (actual.length) { tramos.push(actual); actual = [] }
  }
  if (actual.length) tramos.push(actual)
  const partes = tramos.flatMap(t => (t.length >= 3
    ? [`${DIAS_LARGOS[t[0]]} a ${DIAS_LARGOS[t[t.length - 1]]}`]
    : t.map(d => DIAS_LARGOS[d])))
  const s = partes.length <= 1 ? (partes[0] || '') : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`
  return capitalizar && s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

/** Lo que muestra la página del Kiku Libre: los días y el renglón de horario. */
export function vistaWebLibre(estado) {
  const dias = diasEnPalabras(estado.dias, true)
  return `${dias || 'Sin días'} de cada mes · ${String(estado.texto || '').trim() || LIBRE_HORARIO_DEFECTO.texto}`
}

/**
 * Avisos que no impiden guardar. `diasConfig`: [{ dow, noche }] de «Franjas
 * por día».
 */
export function avisosLibre(estado, diasConfig, turnosNoche) {
  const out = []
  const sinNoche = limpiarDias(estado.dias).filter(d => !(diasConfig || []).some(x => x.dow === d && x.noche))
  if (sinNoche.length > 0) {
    out.push(`${diasEnPalabras(sinNoche, true)} no ${sinNoche.length === 1 ? 'tiene' : 'tienen'} la franja Noche prendida en «Franjas por día»: ${sinNoche.length === 1 ? 'ese día' : 'esos días'} no se va a poder reservar el Kiku Libre.`)
  }
  if (turnosDeNocheVacios(turnosNoche)) {
    out.push('No hay turnos de noche cargados: el Kiku Libre no va a mostrar horarios.')
  }
  return out
}
const turnosDeNocheVacios = (turnosNoche) => limpiarSlots(turnosNoche).length === 0

/** Lo que impide guardar (o null). */
export function validarLibre(estado, turnosNoche) {
  if (limpiarDias(estado.dias).length === 0) return 'Kiku Libre: elegí al menos un día.'
  if (estado.soloAlgunos && !limpiarSlots(estado.slots).some(s => limpiarSlots(turnosNoche).includes(s))) {
    return 'Kiku Libre: marcá al menos un turno, o elegí «En todos los turnos de noche».'
  }
  if (String(estado.texto || '').trim().length > LIBRE_TEXTO_MAX) {
    return `Kiku Libre: el horario que muestra la web no puede pasar de ${LIBRE_TEXTO_MAX} letras.`
  }
  return null
}

/** Estado del recuadro → columnas de reservas_config. */
export function libreParaGuardar(estado, turnosNoche) {
  const noche = limpiarSlots(turnosNoche)
  return {
    libre_dias: [...limpiarDias(estado.dias)].sort((a, b) => a - b),
    // «En todos» se guarda vacío: si mañana se agrega un turno de noche, vale también.
    libre_slots: estado.soloAlgunos ? limpiarSlots(estado.slots).filter(s => noche.includes(s)) : [],
    libre_horario_texto: String(estado.texto || '').trim() || LIBRE_HORARIO_DEFECTO.texto,
  }
}
