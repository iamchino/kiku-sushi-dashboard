// Lógica pura del horario del Kiku Libre y del Omakase (Configuración →
// Reservas, SQL 65 y 66). Sin React ni Supabase: la prueba
// scripts/verificar-kiku-libre.mjs la corre con Node.
//
// Cada experiencia tiene tres datos en reservas_config:
//   <exp>_dias           días de la semana en que se ofrece (0 = domingo … 6 = sábado)
//   <exp>_slots          turnos en los que se reserva; vacío = todos los de noche
//   <exp>_horario_texto  el renglón de horario de su página en la web
// La web y la base aplican LA MISMA regla para los turnos (turnosVigentes acá,
// kiku_libre_turnos() / kiku_omakase_turnos() en la base, turnosDeNocheDe en la web).

export const EXPERIENCIAS_HORARIO = {
  libre: {
    id: 'libre',
    nombre: 'Kiku Libre',
    elNombre: 'el Kiku Libre',
    delNombre: 'del Kiku Libre',
    sql: 65,
    col: { dias: 'libre_dias', slots: 'libre_slots', texto: 'libre_horario_texto' },
    dias: [3, 4],
    diasEnPalabras: 'miércoles y jueves',
    // En la página del Kiku Libre el horario va siempre: vacío, se usa este.
    texto: 'De 20:00 a 23:40 hs (cierra la barra de sushi)',
    textoOpcional: false,
  },
  omakase: {
    id: 'omakase',
    nombre: 'Omakase',
    elNombre: 'el Omakase',
    delNombre: 'del Omakase',
    sql: 66,
    col: { dias: 'omakase_dias', slots: 'omakase_slots', texto: 'omakase_horario_texto' },
    dias: [5, 6],
    diasEnPalabras: 'viernes y sábado',
    // La página del Omakase no tenía renglón de horario: vacío, no muestra nada.
    texto: '',
    textoOpcional: true,
  },
}
export const HORARIO_TEXTO_MAX = 120

const ES_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
// Lunes primero, domingo último: así se lee una semana.
export const ORDEN_SEMANA = [1, 2, 3, 4, 5, 6, 0]
export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const limpiarDias = (dias) => ORDEN_SEMANA.filter(d => (dias || []).map(Number).includes(d))
const limpiarSlots = (slots) => [...new Set((slots || []).map(String))].filter(s => ES_HHMM.test(s)).sort()

/**
 * Fila de reservas_config → estado del recuadro de una experiencia.
 * `disponible` = la base tiene sus columnas (su SQL está corrido).
 */
export function leerHorario(exp, fila, turnosNoche = []) {
  const disponible = !!fila && Object.prototype.hasOwnProperty.call(fila, exp.col.dias)
  const dias = limpiarDias(disponible && Array.isArray(fila[exp.col.dias]) ? fila[exp.col.dias] : exp.dias)
  const slots = limpiarSlots(disponible ? fila[exp.col.slots] : [])
  const crudo = disponible && typeof fila[exp.col.texto] === 'string' ? fila[exp.col.texto] : ''
  return {
    disponible,
    dias: dias.length ? dias : limpiarDias(exp.dias),
    slots,
    // «Solo en estos» si hay algún turno elegido que sigue existiendo.
    soloAlgunos: slots.some(s => turnosNoche.includes(s)),
    texto: crudo.trim() ? crudo : exp.texto,
  }
}

/** Turnos de noche: los de mesa y los de orden de llegada, ordenados. */
export function turnosDeNoche(cfg) {
  return limpiarSlots([...(cfg?.noche_slots || []), ...(cfg?.orden_llegada_slots || [])])
}

/**
 * Turnos en los que se puede reservar la experiencia: los elegidos que siguen
 * existiendo entre los de noche; si no hay ninguno, todos los de noche.
 */
export function turnosVigentes(slots, turnosNoche) {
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

/** Lo que muestra la página de la experiencia en la web. */
export function vistaWeb(exp, estado) {
  const dias = diasEnPalabras(estado.dias, true) || 'Sin días'
  const texto = String(estado.texto || '').trim()
  if (exp.id === 'omakase') {
    // "Viernes y sábado · Hasta 6 personas por reserva", y el renglón si lo hay.
    return `${dias} · Hasta 6 personas por reserva${texto ? ` · ${texto}` : ''}`
  }
  return `${dias} de cada mes · ${texto || exp.texto}`
}

/**
 * Avisos que no impiden guardar. `diasConfig`: [{ dow, noche }] de «Franjas
 * por día».
 */
export function avisosHorario(exp, estado, diasConfig, turnosNoche) {
  const out = []
  const sinNoche = limpiarDias(estado.dias).filter(d => !(diasConfig || []).some(x => x.dow === d && x.noche))
  if (sinNoche.length > 0) {
    out.push(`${diasEnPalabras(sinNoche, true)} no ${sinNoche.length === 1 ? 'tiene' : 'tienen'} la franja Noche prendida en «Franjas por día»: ${sinNoche.length === 1 ? 'ese día' : 'esos días'} no se va a poder reservar ${exp.elNombre}.`)
  }
  if (limpiarSlots(turnosNoche).length === 0) {
    out.push(`No hay turnos de noche cargados: ${exp.elNombre} no va a mostrar horarios.`)
  }
  return out
}

/** Lo que impide guardar (o null). */
export function validarHorario(exp, estado, turnosNoche) {
  if (limpiarDias(estado.dias).length === 0) return `${exp.nombre}: elegí al menos un día.`
  if (estado.soloAlgunos && !limpiarSlots(estado.slots).some(s => limpiarSlots(turnosNoche).includes(s))) {
    return `${exp.nombre}: marcá al menos un turno, o elegí «En todos los turnos de noche».`
  }
  if (String(estado.texto || '').trim().length > HORARIO_TEXTO_MAX) {
    return `${exp.nombre}: el horario que muestra la web no puede pasar de ${HORARIO_TEXTO_MAX} letras.`
  }
  return null
}

/** Estado del recuadro → columnas de reservas_config. */
export function horarioParaGuardar(exp, estado, turnosNoche) {
  const noche = limpiarSlots(turnosNoche)
  return {
    [exp.col.dias]: [...limpiarDias(estado.dias)].sort((a, b) => a - b),
    // «En todos» se guarda vacío: si mañana se agrega un turno de noche, vale también.
    [exp.col.slots]: estado.soloAlgunos ? limpiarSlots(estado.slots).filter(s => noche.includes(s)) : [],
    [exp.col.texto]: String(estado.texto || '').trim() || exp.texto,
  }
}
