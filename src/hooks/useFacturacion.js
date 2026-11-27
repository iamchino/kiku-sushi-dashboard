import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { endOfDay, startOfDay } from 'date-fns'
import { supabase } from '../lib/supabase'
import {
  RECEPTOR_CONSUMIDOR_FINAL,
  TIPO_CBTE,
  buildArcaQrUrl,
  buildFiscalRequest,
  esNotaCredito,
  getAuthorizedComprobante,
  getFacturasAutorizadas,
  getNotasCredito,
  letraFromTipo,
  mensajeRechazoArca,
  normalizeComprobanteResponse,
} from '../lib/fiscal'
import { printComanda, printCustomerTicket, printFiscalTicket } from '../lib/printing'
import { calculateOrderTotal, clampDiscount, parseCurrencyValue } from '../lib/orders'
import { mismosRenglones } from '../lib/controlDescuento'
import { MEDIO_CUENTA_CORRIENTE } from '../lib/cuentasCorrientes'
import { validarCobroCuentaCorriente } from '../lib/cuentasCorrientesApi'

const ARCA_API_BASE = (import.meta.env.VITE_ARCA_API_URL || '').replace(/\/$/, '')
const ARCA_COMPROBANTES_URL = import.meta.env.VITE_ARCA_COMPROBANTES_URL
  || (ARCA_API_BASE ? `${ARCA_API_BASE}/arca-comprobantes` : '')

function sortPedidos(a, b) {
  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
}

function normalizePedidoItems(items) {
  return items
    .filter(item => String(item.nombre || '').trim())
    .map(item => ({
      nombre: String(item.nombre || '').trim(),
      cantidad: Math.max(1, Number(item.cantidad || 1)),
      precio_unitario: parseCurrencyValue(item.precio_unitario),
      notas: item.notas || null,
      menu_item_id: item.menu_item_id || null,
      variante_id: item.variante_id || null,
    }))
}

function withoutVariantId(items) {
  return items.map(item => {
    const copy = { ...item }
    delete copy.variante_id
    return copy
  })
}

export function useFacturacion(options = {}) {
  const { dateFrom = null, dateTo = null } = options
  const [pedidos, setPedidos] = useState([])
  const [config, setConfig] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [setupWarning, setSetupWarning] = useState(null)
  const [channelName] = useState(() => (
    `caja-facturacion-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2, 10)}`
  ))

  // Si se cambian las fechas rápido, una lectura vieja (más lenta) no pisa a
  // la nueva: solo guarda su resultado la última que se pidió.
  const ultimaLectura = useRef(0)

  const fetchData = useCallback(async () => {
    const lectura = ++ultimaLectura.current
    setLoading(true)
    setError(null)
    setSetupWarning(null)

    // Rango: si vienen dateFrom/dateTo (YYYY-MM-DD), se usan; si no, hoy.
    const from = dateFrom ? startOfDay(new Date(`${dateFrom}T00:00:00`)) : startOfDay(new Date())
    const to   = dateTo   ? endOfDay(new Date(`${dateTo}T00:00:00`))     : endOfDay(new Date())
    const start = from.toISOString()
    const end   = to.toISOString()

    const ITEMS_SELECT = 'pedido_items(id, nombre, cantidad, precio_unitario, notas, menu_item_id, variante_id)'
    const PAGOS_SELECT = 'pagos(id, medio_pago, monto, numero_operacion, notas, created_at)'

    const pedidosQuery = supabase
      .from('pedidos')
      .select(`*, ${ITEMS_SELECT}, comprobantes_fiscales(*), ${PAGOS_SELECT}`)
      .gte('created_at', start)
      .lte('created_at', end)
      .order('created_at', { ascending: false })

    let { data: pedidosData, error: pedidosError } = await pedidosQuery

    // Si el embed de `pagos` no está disponible (rol sin acceso a la tabla,
    // instancia sin la migración de pagos), se reintenta sin él: la pantalla
    // sigue funcionando, sólo se pierde el detalle de forma de pago.
    if (pedidosError) {
      const sinPagos = await supabase
        .from('pedidos')
        .select(`*, ${ITEMS_SELECT}, comprobantes_fiscales(*)`)
        .gte('created_at', start)
        .lte('created_at', end)
        .order('created_at', { ascending: false })

      if (!sinPagos.error) {
        pedidosData = sinPagos.data
        pedidosError = null
      }
    }

    if (pedidosError) {
      const fallback = await supabase
        .from('pedidos')
        .select('*, pedido_items(id, nombre, cantidad, precio_unitario, notas, menu_item_id, variante_id)')
        .gte('created_at', start)
        .neq('estado', 'cancelado')
        .order('created_at', { ascending: false })

      pedidosData = fallback.data
      pedidosError = fallback.error
      setSetupWarning('Falta ejecutar la migracion de facturacion en Supabase.')
    }

    const { data: configData, error: configError } = await supabase
      .from('facturacion_config')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (lectura !== ultimaLectura.current) return

    if (pedidosError) setError(pedidosError.message)
    if (configError) setSetupWarning('Falta configurar los datos fiscales de Kiku en Supabase.')

    setPedidos((pedidosData || []).sort(sortPedidos))
    setConfig(configData || null)
    setLoading(false)
  }, [dateFrom, dateTo])

  useEffect(() => {
    fetchData()

    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedido_items' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comprobantes_fiscales' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pagos' }, fetchData)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [channelName, fetchData])

  const arcaReady = Boolean(ARCA_COMPROBANTES_URL && config?.cuit && config?.punto_venta)

  const stats = useMemo(() => {
    const total = pedidos.reduce((acc, pedido) => acc + Number(pedido.total || 0), 0)
    // Facturados = con factura vigente. Una factura anulada por NC deja al
    // pedido pendiente otra vez (se puede volver a facturar).
    const facturados = pedidos.filter(getAuthorizedComprobante)
    const pendiente = pedidos.filter(pedido => !getAuthorizedComprobante(pedido))

    // Total facturado: TODAS las facturas autorizadas, anuladas incluidas. Las
    // NC se restan abajo; si acá se dejara afuera la anulada, se restaría dos
    // veces.
    const totalFacturado = pedidos.reduce((acc, p) => {
      return acc + getFacturasAutorizadas(p).reduce((a, c) => a + Number(c.importe_total || 0), 0)
    }, 0)

    // Sumar todas las Notas de Crédito autorizadas
    let totalNotasCredito = 0
    let cantidadNotasCredito = 0
    pedidos.forEach(p => {
      const ncs = getNotasCredito(p)
      cantidadNotasCredito += ncs.length
      totalNotasCredito += ncs.reduce((acc, nc) => acc + Number(nc.importe_total || 0), 0)
    })

    const netoFacturado = Math.max(0, totalFacturado - totalNotasCredito)

    return {
      pedidos: pedidos.length,
      total,
      facturados: facturados.length,
      pendientes: pendiente.length,
      totalFacturado,
      notasCredito: cantidadNotasCredito,
      totalNotasCredito,
      netoFacturado,
    }
  }, [pedidos])

  const registrarImpresion = useCallback(async ({ pedido, comprobante, tipo }) => {
    await supabase
      .from('impresiones_documentos')
      .insert({
        pedido_id: pedido?.id || null,
        comprobante_id: comprobante?.id || null,
        tipo,
        destino: 'comandera_usb',
        metadata: {
          pedido_total: pedido?.total || 0,
          comprobante_numero: comprobante?.numero || null,
        },
      })
  }, [])

  const imprimirComanda = useCallback(async (pedido) => {
    printComanda(pedido)
    await registrarImpresion({ pedido, tipo: 'comanda' }).catch(() => null)
  }, [registrarImpresion])

  const imprimirTicket = useCallback(async (pedido, comprobante, medioPago = null, opts = {}) => {
    printFiscalTicket(pedido, comprobante, config, { medioPago, desglose: opts.desglose })
    await registrarImpresion({ pedido, comprobante, tipo: 'ticket_fiscal' }).catch(() => null)
  }, [config, registrarImpresion])

  const imprimirTicketNoFiscal = useCallback(async (pedido, medioPago = null, opts = {}) => {
    printCustomerTicket(pedido, config, { medioPago, desglose: opts.desglose })
    await registrarImpresion({ pedido, tipo: 'ticket_no_fiscal' }).catch(() => null)
  }, [config, registrarImpresion])

  /**
   * Registra un pago para un pedido (arqueo de caja).
   * Un pago por pedido (constraint de DB). Si ya existe, hace upsert.
   *
   * @param {object} args
   * @param {object} args.pedido
   * @param {object} [args.comprobante] - Si el pago se asocia a una factura emitida.
   * @param {'efectivo'|'transferencia'|'tarjeta_credito'|'tarjeta_debito'|'cuenta_corriente'|'sin_pago'} args.medio_pago
   * @param {string} [args.numero_operacion] - Cupón del posnet (tarjetas) o voucher (cuenta corriente).
   * @param {number} [args.monto] - Default total del pedido.
   * @param {string} [args.notas]
   * @param {string} [args.cuenta_corriente_id] - Obligatorio con medio 'cuenta_corriente'.
   */
  const registrarPago = useCallback(async ({ pedido, comprobante, medio_pago, numero_operacion, monto, notas, pagos, cuenta_corriente_id }) => {
    if (!pedido?.id) throw new Error('Falta pedido_id para registrar el pago.')

    // Normalizamos a una lista de líneas de pago (soporta pago único o dividido).
    const lista = (Array.isArray(pagos) && pagos.length > 0
      ? pagos
      : (medio_pago && medio_pago !== 'sin_pago'
          ? [{ medio_pago, numero_operacion, monto: monto ?? pedido.total, cuenta_corriente_id }]
          : [])
    )
      .map(p => ({
        medio_pago: p.medio_pago,
        numero_operacion: p.numero_operacion,
        monto: Number(p.monto || 0),
        notas: p.notas ?? null,
        cuenta_corriente_id: p.medio_pago === MEDIO_CUENTA_CORRIENTE ? (p.cuenta_corriente_id || null) : null,
      }))
      .filter(p => p.medio_pago && p.medio_pago !== 'sin_pago' && p.monto > 0)

    if (lista.length === 0) return null

    for (const p of lista) {
      const reqOp = p.medio_pago === 'tarjeta_credito' || p.medio_pago === 'tarjeta_debito'
      if (reqOp && !String(p.numero_operacion || '').trim()) {
        throw new Error('Ingresá el número de operación de la tarjeta.')
      }
    }

    // Cuenta corriente: se valida cuenta y saldo ANTES de borrar los pagos
    // previos. La base también lo valida (trigger), pero si rechazara el
    // insert después del delete el pedido quedaría sin ningún cobro.
    const problemaCuenta = await validarCobroCuentaCorriente(pedido.id, lista)
    if (problemaCuenta) throw new Error(problemaCuenta)

    // Buscamos el turno vigente para ligarle el pago. Incluimos 'reabierto'
    // (no solo 'abierto'): si se reabrió el turno para corregir y se sigue
    // cobrando, esos pagos también deben quedar ligados. Ordenado por apertura
    // descendente para tomar el turno más reciente cuando hay más de uno.
    // NOTA: aunque acá llegue null, un trigger BEFORE INSERT en `pagos`
    // (migración 20260627000000_pago_caja_turno_trigger.sql) reintenta la
    // asignación del lado del servidor, evitando que un desfase de timing o de
    // multi-dispositivo deje el pago sin turno.
    let turnoAbierto = null
    const turnoResult = await supabase
      .from('caja_turnos')
      .select('id')
      .in('estado', ['abierto', 'reabierto'])
      .order('apertura_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!turnoResult.error) turnoAbierto = turnoResult.data

    // Borramos los pagos previos del pedido (re-cobro / cambio de medio / split)
    // e insertamos las líneas nuevas.
    await supabase.from('pagos').delete().eq('pedido_id', pedido.id)

    const rows = lista.map(p => ({
      pedido_id: pedido.id,
      comprobante_id: comprobante?.id || null,
      medio_pago: p.medio_pago,
      numero_operacion: p.numero_operacion ? String(p.numero_operacion).trim() : null,
      monto: p.monto,
      notas: (p.notas ?? notas) ? String(p.notas ?? notas).trim() : null,
      ...(turnoAbierto?.id ? { caja_turno_id: turnoAbierto.id } : {}),
      // Solo se manda la columna cuando hace falta: así el cobro normal sigue
      // andando aunque la migración de cuentas corrientes no esté aplicada.
      ...(p.cuenta_corriente_id ? { cuenta_corriente_id: p.cuenta_corriente_id } : {}),
    }))

    let { data, error: insertErr } = await supabase.from('pagos').insert(rows).select()

    // Si todavía existe el índice único (migración de split no aplicada) y se
    // intentó dividir, avisamos con un mensaje claro.
    if (insertErr && insertErr.code === '23505' && rows.length > 1) {
      throw new Error('Para dividir el pago falta aplicar la migración de pago dividido en Supabase.')
    }
    if (insertErr) throw insertErr
    return data
  }, [])

  const actualizarPedido = useCallback(async (pedidoId, values) => {
    const items = normalizePedidoItems(values.items || [])
    if (items.length === 0) throw new Error('El pedido debe tener al menos un item.')

    const descuento = clampDiscount(values.descuento_porcentaje)
    // Preservamos el costo de envío al recalcular el total (no se pierde al editar).
    let envio = Number(values.costo_envio ?? NaN)
    if (!Number.isFinite(envio)) {
      const { data: actual } = await supabase
        .from('pedidos').select('costo_envio').eq('id', pedidoId).maybeSingle()
      envio = Number(actual?.costo_envio || 0)
    }
    envio = Math.max(0, Math.round(envio))
    const total = calculateOrderTotal(items, descuento) + envio

    let { error: pedidoError } = await supabase
      .from('pedidos')
      .update({
        canal: values.canal,
        mesa: values.mesa || null,
        notas: values.notas || null,
        total,
        descuento_porcentaje: descuento,
      })
      .eq('id', pedidoId)

    if (pedidoError && /descuento_porcentaje/i.test(pedidoError.message || '')) {
      const retry = await supabase
        .from('pedidos')
        .update({
          canal: values.canal,
          mesa: values.mesa || null,
          notas: values.notas || null,
          total,
        })
        .eq('id', pedidoId)

      pedidoError = retry.error
    }

    if (pedidoError) throw pedidoError

    // Si los renglones no cambiaron (se editó el canal, la mesa, el descuento o
    // las notas) no se tocan: borrarlos y volver a cargarlos pierde lo que
    // cocina ya marcó y, en un pedido entregado, devuelve y vuelve a descontar
    // el stock sin motivo.
    const { data: actuales, error: leerError } = await supabase
      .from('pedido_items')
      .select('nombre, cantidad, precio_unitario, notas, menu_item_id, variante_id')
      .eq('pedido_id', pedidoId)
    if (!leerError && mismosRenglones(actuales, items)) {
      await fetchData()
      return { ...values, id: pedidoId, pedido_items: items, descuento_porcentaje: descuento, total }
    }

    const { error: deleteError } = await supabase
      .from('pedido_items')
      .delete()
      .eq('pedido_id', pedidoId)

    if (deleteError) throw deleteError

    let { error: insertError } = await supabase
      .from('pedido_items')
      .insert(items.map(item => ({ ...item, pedido_id: pedidoId })))

    if (insertError && /variante_id/i.test(insertError.message || '')) {
      const retry = await supabase
        .from('pedido_items')
        .insert(withoutVariantId(items).map(item => ({ ...item, pedido_id: pedidoId })))

      insertError = retry.error
    }

    if (insertError) throw insertError

    await fetchData()
    return { ...values, id: pedidoId, pedido_items: items, descuento_porcentaje: descuento, total }
  }, [fetchData])

  /**
   * Llama al backend ARCA y devuelve { comprobante, payload, result }.
   * Si el backend ya insertó el comprobante, NO duplicamos. Si no, hacemos el insert legacy.
   */
  const llamarArca = useCallback(async (pedido, payload) => {
    if (!arcaReady) {
      throw new Error('El conector ARCA no esta configurado. Falta backend WSFE, CUIT o punto de venta.')
    }
    const { data: sessionData } = await supabase.auth.getSession()
    const token = sessionData?.session?.access_token

    const response = await fetch(ARCA_COMPROBANTES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    })

    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(mensajeRechazoArca(result))
    }

    // Caso 1: backend nuevo ya insertó el comprobante en Supabase
    if (result?.comprobante?.id) {
      return { comprobante: result.comprobante, result }
    }

    // Caso 2: backend legacy: hay que insertar nosotros
    const comprobante = normalizeComprobanteResponse(result, pedido, config, {
      tipo_cbte: payload.tipo_cbte,
    })
    if (!comprobante.cae || !comprobante.numero) {
      throw new Error('ARCA no devolvió CAE o número de comprobante.')
    }

    const { data, error: insertError } = await supabase
      .from('comprobantes_fiscales')
      .insert(comprobante)
      .select()
      .single()

    if (insertError) throw insertError
    return { comprobante: data, result }
  }, [arcaReady, config])

  /**
   * Facturar un pedido. Si ya tiene factura autorizada, sólo reimprime.
   *
   * @param {object} pedido
   * @param {object} [opts]
   * @param {number} [opts.tipo_cbte]  Default 6 (Factura B)
   * @param {object} [opts.receptor]   Default Consumidor Final
   */
  const facturarEImprimir = useCallback(async (pedido, opts = {}) => {
    const medioPago = opts.medio_pago ?? null
    const desglose = opts.desglose
    const existing = getAuthorizedComprobante(pedido)
    if (existing && !opts.forceNew) {
      await imprimirTicket(pedido, existing, medioPago, { desglose })
      return existing
    }

    const tipoCbte = Number(opts.tipo_cbte || TIPO_CBTE.FACTURA_B)
    const payload = buildFiscalRequest(pedido, config, {
      tipo_cbte: tipoCbte,
      receptor: opts.receptor || RECEPTOR_CONSUMIDOR_FINAL,
    })

    let { comprobante } = await llamarArca(pedido, payload)

    // Aseguramos que el comprobante tenga su qr_url guardada: si el backend no
    // la devolvió, la calculamos y la persistimos (no bloqueante). Así las
    // reimpresiones futuras usan SIEMPRE la URL exacta del QR de ARCA.
    if (comprobante && !comprobante.qr_url) {
      const qr = buildArcaQrUrl(comprobante, config)
      if (qr) {
        comprobante = { ...comprobante, qr_url: qr }
        if (comprobante.id) {
          supabase.from('comprobantes_fiscales')
            .update({ qr_url: qr }).eq('id', comprobante.id)
            .then(() => {}, () => {})
        }
      }
    }

    await imprimirTicket(pedido, comprobante, medioPago, { desglose })
    await fetchData()
    return comprobante
  }, [config, fetchData, imprimirTicket, llamarArca])

  /**
   * Emitir Nota de Crédito sobre un comprobante ya autorizado.
   * Devuelve la NC creada (también la imprime).
   *
   * @param {object} pedido
   * @param {object} comprobanteOriginal  Factura A/B/C que se anula.
   * @param {object} [opts]
   * @param {number} [opts.total]   Total a creditear (default = total del comprobante original).
   */
  const emitirNotaCredito = useCallback(async (pedido, comprobanteOriginal, opts = {}) => {
    if (!comprobanteOriginal?.cae) {
      throw new Error('El comprobante a anular no tiene CAE.')
    }
    if (esNotaCredito(comprobanteOriginal.tipo_cbte)) {
      throw new Error('No se puede emitir Nota de Crédito sobre otra Nota de Crédito.')
    }

    // Mapear factura → NC: A→3, B→8, C→13
    const ncTipo = {
      1: TIPO_CBTE.NOTA_CREDITO_A,
      6: TIPO_CBTE.NOTA_CREDITO_B,
      11: TIPO_CBTE.NOTA_CREDITO_C,
    }[Number(comprobanteOriginal.tipo_cbte)] || TIPO_CBTE.NOTA_CREDITO_B

    const total = opts.total ?? Number(comprobanteOriginal.importe_total || pedido.total || 0)

    // Construimos un "pseudo-pedido" con el total a creditear para que splitTax funcione bien
    const pedidoParaPayload = {
      ...pedido,
      total,
      pedido_items: opts.items || pedido.pedido_items || [],
    }

    const payload = buildFiscalRequest(pedidoParaPayload, config, {
      tipo_cbte: ncTipo,
      receptor: {
        condicion_iva: comprobanteOriginal.receptor_condicion_iva || 'Consumidor Final',
        condicion_iva_id: comprobanteOriginal.receptor_condicion_iva_id,
        doc_tipo: Number(comprobanteOriginal.doc_tipo || 99),
        doc_nro: String(comprobanteOriginal.doc_nro || '0'),
        nombre: comprobanteOriginal.receptor_nombre || 'Consumidor Final',
        domicilio: comprobanteOriginal.receptor_domicilio || '',
      },
      cbtes_asociados: [
        {
          tipo_cbte: Number(comprobanteOriginal.tipo_cbte),
          punto_venta: Number(comprobanteOriginal.punto_venta),
          numero: Number(comprobanteOriginal.numero),
          cuit_emisor: config?.cuit,
          fecha: comprobanteOriginal.fecha_emision,
        },
      ],
    })

    const { comprobante } = await llamarArca(pedidoParaPayload, payload)
    await imprimirTicket(pedido, comprobante)
    await fetchData()
    return comprobante
  }, [config, fetchData, imprimirTicket, llamarArca])

  return {
    pedidos,
    config,
    loading,
    error,
    setupWarning,
    stats,
    arcaReady,
    arcaComprobantesUrl: ARCA_COMPROBANTES_URL,
    refetch: fetchData,
    imprimirComanda,
    imprimirTicketNoFiscal,
    imprimirTicket,
    actualizarPedido,
    facturarEImprimir,
    emitirNotaCredito,
    registrarPago,
  }
}

// Re-exports útiles para los componentes
export { TIPO_CBTE, letraFromTipo }
