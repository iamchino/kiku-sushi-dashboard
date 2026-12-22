import { supabase } from './supabase'

// Pagos parciales contra la base (SQL 68).

function faltaLaFuncion(err) {
  const code = err?.code || ''
  const msg = String(err?.message || '').toLowerCase()
  return code === 'PGRST202' || code === '42883' ||
    msg.includes('could not find the function') || msg.includes('does not exist')
}

/**
 * Registra un pago a cuenta de una factura pendiente. La base crea el pago
 * (con su reflejo en la caja, igual que Registrar pago) y baja lo que resta.
 * Si el importe es todo lo que resta, la factura queda pagada.
 * Devuelve { factura_id, pago_id, saldada, monto, resta, pagado, total, origen, … }.
 */
export async function pagarParcial(facturaId, { monto, medio_pago, fecha, origen, cuenta_id, notas }) {
  const { data, error } = await supabase.rpc('pagar_parcial', {
    p_egreso_id:  facturaId,
    p_monto:      Number(monto),
    p_medio_pago: medio_pago,
    p_fecha:      fecha || null,
    p_origen:     origen || 'auto',
    p_notas:      String(notas || '').trim() || null,
    ...(cuenta_id ? { p_cuenta_id: cuenta_id } : {}),
  })
  if (!error) return data
  if (faltaLaFuncion(error)) {
    throw new Error('Para los pagos parciales falta correr el SQL 68 en Supabase.')
  }
  throw new Error(error.message)
}

/** Los pagos parciales que ya tiene una factura, del más viejo al más nuevo. */
export async function pagosDeFactura(facturaId) {
  if (!facturaId) return []
  const { data, error } = await supabase
    .from('egresos')
    .select('id, fecha, monto, medio_pago, pagado_desde, notas, created_at')
    .eq('pago_parcial_de', facturaId)
    .order('fecha', { ascending: true })
    .order('created_at', { ascending: true })
  // Sin el SQL 68 la columna no existe: no hay pagos parciales que mostrar.
  if (error) return []
  return data || []
}
