import { supabase } from './supabase'
import { faltaElSql } from './programados'

// Llamadas a la base de los pedidos programados y los pagos adelantados
// (SQL 70). La lógica está en `programados.js`.

const ACTIVOS = ['pendiente', 'preparando', 'listo']
const ITEMS = 'id, nombre, cantidad, precio_unitario, notas, menu_item_id, variante_id'

/**
 * Los pagos adelantados que hacen falta para una lista de pedidos, en dos
 * lecturas chicas (no depende de cuántos pedidos haya en pantalla):
 *   · los que todavía no entraron a la caja (pedidos abiertos), y
 *   · los que entraron desde `desde` (pedidos ya cerrados de ese rango).
 * `disponible: false` = la base todavía no tiene el SQL 70. No es un error:
 * el resto de la pantalla sigue andando.
 */
export async function adelantosParaLista(desde = null) {
  const lecturas = [
    supabase.from('pedido_adelantos').select('*').is('aplicado_at', null).order('created_at', { ascending: true }),
  ]
  if (desde) {
    lecturas.push(
      supabase.from('pedido_adelantos').select('*').gte('aplicado_at', desde).order('created_at', { ascending: true }),
    )
  }
  const res = await Promise.all(lecturas)
  const fallo = res.find(r => r.error)
  if (fallo) return { disponible: false, porPedido: {}, error: fallo.error }
  const porPedido = {}
  for (const r of res) {
    for (const a of r.data || []) {
      if (!porPedido[a.pedido_id]) porPedido[a.pedido_id] = []
      porPedido[a.pedido_id].push(a)
    }
  }
  return { disponible: true, porPedido }
}

/** Le pega a cada pedido sus adelantos (`pedido.adelantos`). */
export async function conAdelantos(pedidos, desde = null) {
  const { disponible, porPedido } = await adelantosParaLista(desde)
  return {
    disponible,
    pedidos: (pedidos || []).map(p => ({ ...p, adelantos: porPedido[p.id] || [] })),
  }
}

/**
 * La agenda: los pedidos abiertos que tienen horario de salida, desde hace un
 * mes (para ver los que quedaron abiertos) en adelante. Se busca por el
 * horario, no por la fecha de carga.
 */
export async function cargarProgramados() {
  const desde = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  const { data, error } = await supabase
    .from('pedidos')
    .select(`*, pedido_items(${ITEMS}), comprobantes_fiscales(*), pagos(id, medio_pago, monto, numero_operacion, notas, created_at)`)
    .gte('programado_para', desde)
    .in('estado', ACTIVOS)
    .order('programado_para', { ascending: true })
  if (error) return { pedidos: [], disponible: false, error }
  const r = await conAdelantos(data || [])
  return { pedidos: r.pedidos, disponible: r.disponible, error: null }
}

export async function registrarAdelanto({ pedidoId, monto, medio, nroOp = null, notas = null, recibidoEl = null }) {
  const { data, error } = await supabase.rpc('pedido_adelanto_registrar', {
    p_pedido_id: pedidoId,
    p_monto: monto,
    p_medio_pago: medio,
    p_numero_operacion: nroOp ? String(nroOp).trim() : null,
    p_notas: notas ? String(notas).trim() : null,
    p_recibido_el: recibidoEl || null,
  })
  if (error) throw new Error(faltaElSql(error) ? 'Falta correr el SQL 70 en Supabase para anotar pagos adelantados.' : error.message)
  return data
}

export async function anularAdelanto(adelantoId) {
  const { data, error } = await supabase.rpc('pedido_adelanto_anular', { p_adelanto_id: adelantoId })
  if (error) throw new Error(error.message)
  return data
}

/** Pasa a programado un pedido que ya estaba cargado (aunque esté cobrado o cerrado). */
export async function programarPedido(pedidoId, iso) {
  const { data, error } = await supabase.rpc('pedido_programar', { p_pedido_id: pedidoId, p_para: iso })
  if (error) throw new Error(faltaElSql(error) ? 'Falta correr el SQL 70 en Supabase para programar un pedido ya cargado.' : error.message)
  return data
}
