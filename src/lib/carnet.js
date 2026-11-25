// Carnet de manipulación de alimentos (SQL 63, pedido de administración del
// 25/11): cada empleado tiene su vencimiento y el dashboard avisa desde un mes
// antes, en Inicio y en Personal → Empleados (solo para quien ve Personal).
// Lógica pura: se prueba con `npm run verificar:carnet`.

import { localDateISO } from './finanzas'

export const DIAS_AVISO_CARNET = 30

const MS_DIA = 86400000
const aFecha = (iso) => {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
/** Días de `desde` a `hasta` (fechas YYYY-MM-DD), sin horas ni zona horaria. */
export const diasEntre = (desde, hasta) => Math.round((aFecha(hasta) - aFecha(desde)) / MS_DIA)

export const fechaCorta = (iso) => {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-')
  return y && m && d ? `${d}/${m}/${y}` : ''
}

/**
 * Estado del carnet a una fecha.
 * @returns {{ estado: 'sin_dato'|'vencido'|'por_vencer'|'vigente', dias: number|null, texto: string, corto: string }}
 *   dias = cuántos faltan (negativo si ya venció).
 */
export function estadoCarnet(vence, hoyISO = localDateISO()) {
  if (!vence) return { estado: 'sin_dato', dias: null, texto: 'Sin carnet cargado', corto: 'sin carnet' }
  const dias = diasEntre(hoyISO, vence)
  const f = fechaCorta(vence)
  if (dias < 0) {
    const hace = -dias
    return { estado: 'vencido', dias, texto: `Venció el ${f} (hace ${hace} ${hace === 1 ? 'día' : 'días'})`, corto: 'carnet vencido' }
  }
  if (dias === 0) return { estado: 'por_vencer', dias, texto: `Vence hoy (${f})`, corto: 'carnet vence hoy' }
  if (dias <= DIAS_AVISO_CARNET) {
    return { estado: 'por_vencer', dias, texto: `Vence el ${f} (${dias === 1 ? 'falta 1 día' : `faltan ${dias} días`})`, corto: `carnet vence en ${dias} ${dias === 1 ? 'día' : 'días'}` }
  }
  return { estado: 'vigente', dias, texto: `Vigente hasta el ${f}`, corto: 'carnet al día' }
}

/** Empleados activos con el carnet vencido o por vencer, el más urgente primero. */
export function avisosCarnet(empleados = [], hoyISO = localDateISO()) {
  return empleados
    .filter(e => e && e.activo !== false && e.carnet_manipulacion_vence)
    .map(e => ({ empleado: e, ...estadoCarnet(e.carnet_manipulacion_vence, hoyISO) }))
    .filter(a => a.estado === 'vencido' || a.estado === 'por_vencer')
    .sort((a, b) => a.dias - b.dias || String(a.empleado.nombre || '').localeCompare(String(b.empleado.nombre || '')))
}

/** Cuántos empleados activos no tienen el vencimiento del carnet cargado. */
export const sinCarnet = (empleados = []) => empleados.filter(e => e && e.activo !== false && !e.carnet_manipulacion_vence).length

/** Edad cumplida a una fecha (null si no hay fecha de nacimiento). */
export function edad(nacimiento, hoyISO = localDateISO()) {
  if (!nacimiento) return null
  const [y, m, d] = String(nacimiento).slice(0, 10).split('-').map(Number)
  const [hy, hm, hd] = String(hoyISO).slice(0, 10).split('-').map(Number)
  let años = hy - y
  if (hm < m || (hm === m && hd < d)) años -= 1
  return años
}

/** Valida los datos nuevos de la ficha. Devuelve el mensaje de error o null. */
export function validarDatosLegajo({ fecha_nacimiento, domicilio, carnet_manipulacion_numero }, hoyISO = localDateISO()) {
  if (fecha_nacimiento) {
    if (fecha_nacimiento > hoyISO) return 'La fecha de nacimiento no puede ser futura.'
    if (fecha_nacimiento < '1900-01-01') return 'Revisá la fecha de nacimiento.'
    if (edad(fecha_nacimiento, hoyISO) < 14) return 'Revisá la fecha de nacimiento: da menos de 14 años.'
  }
  if (domicilio && domicilio.length > 300) return 'El domicilio es demasiado largo (hasta 300 caracteres).'
  if (carnet_manipulacion_numero && carnet_manipulacion_numero.length > 60) return 'El número del carnet es demasiado largo.'
  return null
}
