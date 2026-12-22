import { fmtPlata } from './finanzas'
import { numero } from './compras'

// Pedidos programados para otro día y pagos adelantados (SQL 70). Lógica
// pura, sin React ni Supabase: la usan Órdenes, Cocina, los modales y
// `npm run verificar:programados`.
//
// Cómo lo guarda la base:
//   · Un pedido para llevar o delivery con `programado_para` de MAÑANA EN
//     ADELANTE es un pedido programado. Su `created_at` pasa a ser ese día y
//     esa hora (lo hace la base), así que todo lo que se ordena por fecha lo
//     pone en su día. Cuándo se cargó queda en `cargado_at`.
//   · El "día" es el día de servicio: la madrugada cuenta para la noche
//     anterior (corte a las 6), igual que `kiku_dia_servicio()` en la base.
//   · Lo que el cliente pagó por adelantado vive en `pedido_adelantos`. No es
//     un cobro: entra a la caja recién cuando el pedido se cierra (lo hace la
//     base). Por eso al cerrar solo se cobra LO QUE RESTA.

export const CORTE_HORAS = 6
const ESTADOS_ACTIVOS = ['pendiente', 'preparando', 'listo']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const MEDIOS = {
  efectivo: 'efectivo',
  transferencia: 'transferencia',
  tarjeta_debito: 'tarjeta de débito',
  tarjeta_credito: 'tarjeta de crédito',
}
export const MEDIOS_ADELANTO = [
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'tarjeta_debito', label: 'Tarjeta débito' },
  { id: 'tarjeta_credito', label: 'Tarjeta crédito' },
]

const r2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100
const dos = (n) => String(n).padStart(2, '0')
const aFecha = (v) => (v instanceof Date ? v : new Date(v))
const isoLocal = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`

/** Día de servicio (AAAA-MM-DD, hora local): antes de las 6 es la noche anterior. */
export function diaServicio(v) {
  const d = aFecha(v)
  if (Number.isNaN(d.getTime())) return null
  return isoLocal(new Date(d.getTime() - CORTE_HORAS * 3600 * 1000))
}

export const esActivo = (p) => ESTADOS_ACTIVOS.includes(p?.estado)
const esDeSalon = (p) => Boolean(p?.mesa_id) || p?.canal === 'salon'

/** El horario de salida cae en un día de servicio posterior al de hoy. */
export function esParaOtroDia(p, ahora = new Date()) {
  if (!p?.programado_para) return false
  const dia = diaServicio(p.programado_para)
  return Boolean(dia) && dia > diaServicio(ahora)
}

/** Pedido programado: abierto, para llevar o delivery, y para otro día. */
export const esProgramado = (p, ahora = new Date()) =>
  esActivo(p) && !esDeSalon(p) && esParaOtroDia(p, ahora)

/** Tenía horario para un día que ya pasó y sigue abierto. */
export function estaAtrasado(p, ahora = new Date()) {
  if (!p?.programado_para || !esActivo(p)) return false
  return diaServicio(p.programado_para) < diaServicio(ahora)
}

/** Se le puede poner fecha para otro día (o anotar un adelanto): no es una mesa. */
export const sePuedeProgramar = (p) => Boolean(p) && !esDeSalon(p) && p.estado !== 'cancelado'

/**
 * Lo que "es de hoy" para Cocina: el día de servicio entero, de las 6 a las 6.
 * Un pedido para las 0:30 es de esta noche, y pasada la medianoche los
 * pedidos de la noche siguen a la vista (antes se iban a las 0:00).
 */
export function ventanaDeHoy(ahora = new Date()) {
  const [a, m, d] = diaServicio(ahora).split('-').map(Number)
  const desde = new Date(a, m - 1, d, CORTE_HORAS, 0)
  const hasta = new Date(a, m - 1, d + 1, CORTE_HORAS, 0)
  return { desde: desde.toISOString(), hasta: hasta.toISOString() }
}

// ── Pagos adelantados ───────────────────────────────────────────────────────

/** Los adelantos que valen (los anulados quedan guardados, pero no cuentan). */
export const adelantosVigentes = (p) => (p?.adelantos || []).filter(a => a && !a.anulado_at)

/**
 * Los números del pedido: total, lo adelantado y lo que resta cobrar.
 * estado: 'sin_pago' | 'sena' | 'pago' | 'sobra' (el adelanto supera el total).
 */
export function resumenAdelanto(p) {
  const total = r2(p?.total)
  const lineas = adelantosVigentes(p)
  const adelantado = r2(lineas.reduce((s, a) => s + (Number(a.monto) || 0), 0))
  const resta = r2(Math.max(total - adelantado, 0))
  const sobra = r2(Math.max(adelantado - total, 0))
  let estado = 'sin_pago'
  if (adelantado > 0) estado = sobra > 0.5 ? 'sobra' : resta <= 0.5 ? 'pago' : 'sena'
  return { total, adelantado, resta: resta <= 0.5 ? 0 : resta, sobra: sobra > 0.5 ? sobra : 0, estado, lineas }
}

export const medioEnPalabras = (m) => MEDIOS[m] || String(m || '').replace(/_/g, ' ')

/** "transferencia" · "transferencia + efectivo" */
export function mediosDeAdelanto(p) {
  const vistos = []
  for (const a of adelantosVigentes(p)) {
    const m = medioEnPalabras(a.medio_pago)
    if (!vistos.includes(m)) vistos.push(m)
  }
  return vistos.join(' + ')
}

/**
 * La marca que se muestra en las listas. null = no hay nada adelantado.
 * Cerrado: ya entró a la caja ("con pago adelantado"). Cancelado: esa plata
 * hay que devolverla.
 */
export function marcaAdelanto(p) {
  const r = resumenAdelanto(p)
  if (r.estado === 'sin_pago') return null
  const medios = mediosDeAdelanto(p)
  if (p?.estado === 'entregado') return { tipo: 'cerrado', texto: 'Con pago adelantado', detalle: `${fmtPlata(r.adelantado)} · ${medios}` }
  if (p?.estado === 'cancelado') return { tipo: 'sobra', texto: `Adelantó ${fmtPlata(r.adelantado)}: hay que devolverlo`, detalle: medios }
  if (r.estado === 'pago') return { tipo: 'pago', texto: 'Pagado por adelantado', detalle: `${fmtPlata(r.adelantado)} · ${medios}` }
  if (r.estado === 'sobra') return { tipo: 'sobra', texto: `Adelantó ${fmtPlata(r.adelantado)}: sobran ${fmtPlata(r.sobra)}`, detalle: medios }
  return { tipo: 'sena', texto: `Seña ${fmtPlata(r.adelantado)} · resta ${fmtPlata(r.resta)}`, detalle: medios }
}

/**
 * Lo escrito en el formulario de pago adelantado, contra lo que resta.
 * Devuelve { ok, monto, error }.
 */
export function validarAdelanto({ monto, medio, nroOp, resta }) {
  const n = numero(monto)
  if (n === null || n <= 0) return { ok: false, monto: 0, error: 'Escribí cuánto pagó.' }
  const v = r2(n)
  if (resta != null && v > r2(resta) + 0.5) {
    return { ok: false, monto: v, error: `Es más de lo que resta (${fmtPlata(resta)}).` }
  }
  if (!MEDIOS[medio]) return { ok: false, monto: v, error: 'Elegí con qué pagó.' }
  if (String(medio).startsWith('tarjeta') && !String(nroOp || '').trim()) {
    return { ok: false, monto: v, error: 'Falta el número de operación del posnet.' }
  }
  return { ok: true, monto: v, error: null }
}

/** Lo que va a pasar con la caja al cerrar un pedido que tiene adelantos. */
export function avisoAlCerrar(p) {
  const r = resumenAdelanto(p)
  if (r.estado === 'sin_pago') return null
  const entra = `Al cerrarlo, ${r.lineas.length === 1 ? 'ese pago entra' : 'esos pagos entran'} a la caja de hoy.`
  if (r.estado === 'pago') return `Ya está pagado por adelantado (${fmtPlata(r.adelantado)} · ${mediosDeAdelanto(p)}). ${entra}`
  if (r.estado === 'sobra') return `Adelantó ${fmtPlata(r.adelantado)} y el pedido es de ${fmtPlata(r.total)}: sobran ${fmtPlata(r.sobra)}. Corregí el adelanto o devolvé la diferencia antes de cerrar.`
  return `Dejó ${fmtPlata(r.adelantado)} de seña (${mediosDeAdelanto(p)}). Ahora se cobra lo que resta: ${fmtPlata(r.resta)}. ${entra}`
}

// ── Fechas en palabras ──────────────────────────────────────────────────────

export function horaCorta(v) {
  const d = aFecha(v)
  return Number.isNaN(d.getTime()) ? '' : `${dos(d.getHours())}:${dos(d.getMinutes())}`
}

/** "mié 24/12" */
export function fechaCorta(v) {
  const d = aFecha(v)
  if (Number.isNaN(d.getTime())) return ''
  return `${DIAS[d.getDay()].slice(0, 3)} ${dos(d.getDate())}/${dos(d.getMonth() + 1)}`
}

/** "mié 24/12 · 20:30" */
export const cuandoCorto = (v) => (v ? `${fechaCorta(v)} · ${horaCorta(v)}` : '')

const sumarDias = (iso, n) => {
  const [a, m, d] = iso.split('-').map(Number)
  return isoLocal(new Date(a, m - 1, d + n))
}

/** Título de un día de la agenda: "Hoy · martes 22/12", "Mañana · …", "Miércoles 24/12". */
export function tituloDia(iso, ahora = new Date()) {
  const [a, m, d] = iso.split('-').map(Number)
  const f = new Date(a, m - 1, d)
  const nombre = `${DIAS[f.getDay()]} ${dos(d)}/${dos(m)}`
  const hoy = diaServicio(ahora)
  if (iso === hoy) return `Hoy · ${nombre}`
  if (iso === sumarDias(hoy, 1)) return `Mañana · ${nombre}`
  return nombre.charAt(0).toUpperCase() + nombre.slice(1)
}

/**
 * La agenda: los pedidos con horario, agrupados por día de servicio.
 * Primero los atrasados (días que ya pasaron y siguen abiertos), después hoy
 * y los que vienen. Cada grupo trae sus totales.
 */
export function agruparAgenda(pedidos, ahora = new Date()) {
  const hoy = diaServicio(ahora)
  const grupos = new Map()
  for (const p of pedidos || []) {
    if (!p?.programado_para || !esActivo(p) || esDeSalon(p)) continue
    const dia = diaServicio(p.programado_para)
    const clave = dia < hoy ? 'atrasados' : dia
    if (!grupos.has(clave)) grupos.set(clave, [])
    grupos.get(clave).push(p)
  }
  const claves = [...grupos.keys()].sort((x, y) => (x === 'atrasados' ? -1 : y === 'atrasados' ? 1 : x < y ? -1 : 1))
  return claves.map(clave => {
    const lista = grupos.get(clave).slice().sort((x, y) => new Date(x.programado_para) - new Date(y.programado_para))
    const sumas = lista.reduce((s, p) => {
      const r = resumenAdelanto(p)
      return { total: s.total + r.total, adelantado: s.adelantado + Math.min(r.adelantado, r.total), resta: s.resta + r.resta }
    }, { total: 0, adelantado: 0, resta: 0 })
    return {
      clave,
      atrasado: clave === 'atrasados',
      esHoy: clave === hoy,
      titulo: clave === 'atrasados' ? 'Quedaron abiertos de días anteriores' : tituloDia(clave, ahora),
      pedidos: lista,
      total: r2(sumas.total),
      adelantado: r2(sumas.adelantado),
      resta: r2(sumas.resta),
    }
  })
}

/** Cuántos hay para otro día (el número de la pestaña). */
export const contarProgramados = (pedidos, ahora = new Date()) =>
  (pedidos || []).filter(p => esProgramado(p, ahora)).length

// ── El campo de fecha y hora ────────────────────────────────────────────────

/** Date → valor de un <input type="datetime-local"> en hora local. */
export function aCampoFecha(v) {
  const d = aFecha(v)
  if (Number.isNaN(d.getTime())) return ''
  return `${isoLocal(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}`
}

/** Lo más temprano que se puede programar: mañana a las 6 (el corte). */
export function minimoParaProgramar(ahora = new Date()) {
  const [a, m, d] = sumarDias(diaServicio(ahora), 1).split('-').map(Number)
  return aCampoFecha(new Date(a, m - 1, d, CORTE_HORAS, 0))
}

/** Una propuesta razonable al abrir «Programar»: mañana a las 20:30. */
export function propuestaParaProgramar(ahora = new Date()) {
  const [a, m, d] = sumarDias(diaServicio(ahora), 1).split('-').map(Number)
  return aCampoFecha(new Date(a, m - 1, d, 20, 30))
}

/** Lo elegido en el campo, listo para mandar. { ok, iso, error } */
export function validarProgramacion(campo, ahora = new Date()) {
  if (!campo) return { ok: false, iso: null, error: 'Elegí el día y la hora.' }
  const d = new Date(campo)
  if (Number.isNaN(d.getTime())) return { ok: false, iso: null, error: 'Esa fecha no se entiende.' }
  if (diaServicio(d) <= diaServicio(ahora)) {
    return { ok: false, iso: null, error: 'Tiene que ser de mañana en adelante. Si es para hoy, alcanza con el horario de salida.' }
  }
  if (d.getTime() > ahora.getTime() + 366 * 24 * 3600 * 1000) {
    return { ok: false, iso: null, error: 'Esa fecha queda a más de un año. Revisala.' }
  }
  return { ok: true, iso: d.toISOString(), error: null }
}

/** Lo que se le dice a quien programó un pedido que ya estaba cargado. */
export function mensajeProgramado(r, cuando) {
  const partes = [`Quedó programado para el ${cuandoCorto(cuando || r?.programado_para)}.`]
  if (r?.reabierto) partes.push('Volvió a quedar abierto.')
  if (Number(r?.cobros_convertidos) > 0) {
    partes.push(`El cobro pasó a ser pago adelantado (${fmtPlata(r.adelantado)}): no entra a la caja hasta que se cierre el pedido.`)
  }
  return partes.join(' ')
}

/** La base todavía no tiene el SQL 70 (falta la tabla o la función). */
export function faltaElSql(error) {
  if (!error) return false
  const txt = `${error.code || ''} ${error.message || ''}`
  return /42P01|PGRST205|PGRST202|42883/.test(txt)
    || /pedido_adelantos|pedido_programar|pedido_adelanto_/.test(error.message || '') && /does not exist|schema cache|Could not find/i.test(error.message || '')
}

export const AVISO_FALTA_SQL = 'Falta correr el SQL 70 en Supabase. Hasta entonces los pedidos para otro día se cargan como siempre, con el «Horario de salida».'
