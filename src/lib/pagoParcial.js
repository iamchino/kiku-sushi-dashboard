import { fmtPlata } from './finanzas'
import { numero } from './compras'

// Pagos parciales de una factura pendiente (SQL 68). Lógica pura, sin React
// ni Supabase: la usan el modal, las listas y `npm run verificar:parcial`.
//
// Cómo lo guarda la base:
//   · La FACTURA es el pago pendiente de siempre. Mientras está pendiente, su
//     `monto` es LO QUE RESTA y `pagado_parcial` lo que ya se pagó en partes.
//     El total de la factura es monto + pagado_parcial.
//   · Cada PAGO PARCIAL es un pago común, ya pagado, con `pago_parcial_de` =
//     el id de la factura. Por eso Finanzas, el cash flow, el arqueo y el
//     Excel no tuvieron que cambiar: ven pagos comunes, cada uno en su día.
//   · Cuando se paga lo último, la factura pasa a pagada: su `monto` queda en
//     lo que se pagó ese día y `pagado_parcial` conserva lo anterior.

const r2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100

/** ¿La base tiene los pagos parciales? Se ve en las filas: traen la columna. */
export const parcialesDisponibles = (filas) =>
  (filas || []).some(f => f && Object.prototype.hasOwnProperty.call(f, 'pagado_parcial'))

/** Un pago que es parte de una factura. */
export const esPagoParcial = (e) => Boolean(e?.pago_parcial_de)

/** Una factura a la que ya se le pagó algo en partes. */
export const tieneParciales = (e) => Number(e?.pagado_parcial) > 0

/** A esta fila se le puede cargar un pago parcial: es una factura pendiente. */
export function admiteParcial(e) {
  return Boolean(e)
    && Object.prototype.hasOwnProperty.call(e, 'pagado_parcial')
    && e.estado === 'pendiente'
    && !esPagoParcial(e)
    // Lo de la tarjeta de crédito se paga todo junto, con el resumen.
    && e.medio_pago !== 'tarjeta_credito'
    && Number(e.monto) > 0
}

/**
 * Los tres números de una factura: total, lo ya pagado y lo que resta.
 * Pendiente: resta = monto. Pagada: resta = 0 y todo está pagado.
 */
export function resumenFactura(e) {
  const monto = r2(e?.monto)
  const enPartes = r2(e?.pagado_parcial)
  const total = r2(monto + enPartes)
  const saldada = e?.estado === 'pagado'
  return {
    total,
    pagado: saldada ? total : enPartes,
    resta: saldada ? 0 : monto,
    enPartes,
    saldada,
  }
}

/**
 * Lo que se escribió en el campo Monto del pago parcial, contra lo que resta.
 * `ok` con `esUltimo` = true significa que con ese importe la factura queda
 * saldada (la base la marca pagada).
 */
export function validarParcial({ monto, resta }) {
  const texto = String(monto ?? '').trim()
  if (texto === '') return { ok: false, vacio: true, error: null }
  const v = numero(monto)
  if (v === null) return { ok: false, error: 'Ese monto no es un número. Escribilo como 150000 o 150.000,50.' }
  const m = r2(v)
  const r = r2(resta)
  if (m <= 0) return { ok: false, error: 'El monto tiene que ser mayor a cero.' }
  if (m > r) return { ok: false, error: `Es más de lo que resta pagar (${fmtPlata(r)}).` }
  const esUltimo = m === r
  return { ok: true, monto: m, esUltimo, restaDespues: r2(r - m), error: null }
}

/** La marca que lleva una fila en las listas, o null si no es de un pago en partes. */
export function marcaParcial(e) {
  if (esPagoParcial(e)) {
    return { tipo: 'parcial', texto: 'pago parcial', titulo: 'Es un pago a cuenta de una factura. Si se corrige o se anula, lo que resta de la factura se ajusta solo.' }
  }
  if (!tieneParciales(e)) return null
  const f = resumenFactura(e)
  if (f.saldada) {
    return { tipo: 'saldada', texto: `último pago · factura de ${fmtPlata(f.total)}`, titulo: `La factura era de ${fmtPlata(f.total)} y se pagó en partes: ${fmtPlata(f.enPartes)} antes y ${fmtPlata(r2(e.monto))} con este pago.` }
  }
  return { tipo: 'resta', texto: `pagado ${fmtPlata(f.pagado)} de ${fmtPlata(f.total)}`, titulo: `Factura de ${fmtPlata(f.total)}. Ya se pagaron ${fmtPlata(f.pagado)}; el importe de este renglón es lo que resta.` }
}

/** El cartel de después de guardar. `r` es lo que devuelve pagar_parcial(). */
export function mensajePagoParcial(r) {
  if (!r) return 'Pago registrado.'
  const de = r.origen === 'caja' ? ' Salió de la caja del día: el arqueo ya lo descuenta.'
    : r.origen === 'caja_fuerte' ? ' Salió de la caja fuerte: su saldo ya lo descuenta.'
      : ''
  if (r.saldada) {
    return `Pago registrado por ${fmtPlata(r.monto)}. La factura quedó saldada (${fmtPlata(r.total)} en total) y salió de los pendientes.${de}`
  }
  return `Pago parcial registrado por ${fmtPlata(r.monto)}. Quedan por pagar ${fmtPlata(r.resta)} de ${fmtPlata(r.total)}.${de}`
}

/**
 * El aviso que ve quien abre el lápiz de una factura con pagos parciales o de
 * un pago parcial: qué significa el monto de ese formulario.
 */
export function avisoAlCorregir(e) {
  if (esPagoParcial(e)) {
    return 'Es un pago parcial de una factura. Si cambiás el monto, lo que resta de la factura se ajusta solo. No puede quedar pendiente: si este pago no se hizo, anulalo y el importe vuelve a la factura.'
  }
  if (!tieneParciales(e)) return null
  const f = resumenFactura(e)
  return f.saldada
    ? `Esta factura se pagó en partes: era de ${fmtPlata(f.total)}. El monto de acá es el del último pago; los anteriores (${fmtPlata(f.enPartes)}) están en la lista como «pago parcial».`
    : `Esta factura ya tiene pagos parciales: era de ${fmtPlata(f.total)} y se pagaron ${fmtPlata(f.pagado)}. El monto de acá es lo que resta. Si la marcás pagada, se paga eso.`
}
