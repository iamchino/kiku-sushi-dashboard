import { useCallback, useEffect, useMemo, useState } from 'react'
import { endOfDay, startOfDay } from 'date-fns'
import { supabase } from '../lib/supabase'
import { borrarFila } from '../lib/borrar'

// Medios cobrados (provienen de la tabla pagos). Se usan en la conciliacion
// y en el cierre por medio.
export const MEDIOS_ARQUEO = [
  { id: 'efectivo', label: 'Efectivo', short: 'Efectivo' },
  { id: 'transferencia', label: 'Transferencia', short: 'Transfer.' },
  { id: 'tarjeta_debito', label: 'Tarjeta debito', short: 'Debito' },
  { id: 'tarjeta_credito', label: 'Tarjeta credito', short: 'Credito' },
]

// Cobros a cuenta corriente (canjes): están en `pagos` como cualquier otro
// cobro, pero NO son plata. Se muestran aparte y nunca entran en el esperado,
// en lo contado ni en "ventas cobradas". Por eso no está en MEDIOS_ARQUEO.
export const MEDIO_CUENTA_CORRIENTE_ARQUEO = { id: 'cuenta_corriente', label: 'Cuenta corriente', short: 'Cta. cte.' }

/** True si el pago es un consumo a cuenta corriente (no entra al arqueo). */
export function esPagoCuentaCorriente(pago) {
  return pago?.medio_pago === MEDIO_CUENTA_CORRIENTE_ARQUEO.id
}

// Medios disponibles al registrar un movimiento manual. Incluye nota de credito
// (cuando queda saldo a favor de algun egreso), que no existe como pago.
export const MEDIOS_MOVIMIENTO = [
  { id: 'efectivo', label: 'Efectivo', short: 'Efectivo' },
  { id: 'transferencia', label: 'Transferencia', short: 'Transfer.' },
  { id: 'tarjeta_debito', label: 'Tarjeta debito', short: 'Debito' },
  { id: 'tarjeta_credito', label: 'Tarjeta credito', short: 'Credito' },
  { id: 'nota_credito', label: 'Nota de credito', short: 'NC' },
]

export const TIPOS_MOVIMIENTO_CAJA = [
  { id: 'ingreso', label: 'Ingreso', short: 'Ingreso', sign: 1 },
  { id: 'egreso', label: 'Egreso', short: 'Egreso', sign: -1 },
  { id: 'ajuste', label: 'Ajuste', short: 'Ajuste', sign: 1 },
]

// Para MOSTRAR movimientos también existen tipos que el form manual no ofrece
// (los crean los RPC de pagos y caja fuerte).
export const TIPOS_MOVIMIENTO_DISPLAY = [
  ...TIPOS_MOVIMIENTO_CAJA,
  { id: 'retiro', label: 'Retiro a caja fuerte', short: 'Caja fuerte', sign: -1 },
]

// 'retiro' = efectivo que sale de la caja hacia la caja fuerte: resta igual
// que un egreso. No está en el form manual (se crea solo vía RPC).
const NEGATIVE_TYPES = new Set(['egreso', 'retiro'])

/**
 * Convierte a numero un monto que puede llegar como texto tecleado en formato
 * es-AR ("1.234.567,89") o como numero ya calculado.
 *
 * El `typeof number` de la primera linea NO es una optimizacion: es el arreglo
 * de un bug que rompio cierres reales. La version anterior hacia
 * `String(value).replace(/\./g, '')` sobre TODO, asi que un esperado calculado
 * como 377345.65 perdia el punto decimal y se guardaba como 37.734.565 — cien
 * veces mas. Solo se notaba cuando el esperado tenia centavos: con montos
 * redondos (529800) no hay punto que borrar y el resultado salia bien, por eso
 * el error aparecia salteado y parecia aleatorio.
 */
export function parseAmount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0

  let limpio = String(value ?? '').trim().replace(/[^\d.,-]/g, '')
  if (!limpio) return 0

  const ultimaComa = limpio.lastIndexOf(',')
  const ultimoPunto = limpio.lastIndexOf('.')

  if (ultimaComa > -1 && ultimoPunto > -1) {
    // Conviven los dos separadores: el que esta mas a la derecha es el decimal.
    limpio = ultimaComa > ultimoPunto
      ? limpio.replace(/\./g, '').replace(',', '.')
      : limpio.replace(/,/g, '')
  } else if (ultimaComa > -1) {
    // Solo comas: en es-AR la coma es el decimal. Si hay mas de una, no puede
    // serlo: son separadores de miles.
    limpio = (limpio.match(/,/g) || []).length > 1
      ? limpio.replace(/,/g, '')
      : limpio.replace(',', '.')
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(limpio)) {
    // Solo puntos y con forma de miles ("529.800", "1.234.567"): separadores.
    // Cualquier otro uso del punto ("377345.65") ya es parseable tal cual, y es
    // justamente el caso que antes se rompia.
    limpio = limpio.replace(/\./g, '')
  }

  const numero = Number(limpio)
  return Number.isFinite(numero) ? numero : 0
}

function toRange(dateFrom, dateTo) {
  const from = dateFrom
    ? startOfDay(new Date(`${dateFrom}T00:00:00`))
    : startOfDay(new Date())
  const to = dateTo
    ? endOfDay(new Date(`${dateTo}T00:00:00`))
    : endOfDay(new Date())
  return { start: from.toISOString(), end: to.toISOString() }
}

export function isMissingSchema(error) {
  const msg = `${error?.code || ''} ${error?.message || ''} ${error?.details || ''}`
  return /PGRST202|PGRST205|42P01|42703|schema cache|Could not find|does not exist|column .* not found/i.test(msg)
}

function isInsideTurn(row, turno) {
  if (!turno || !row?.created_at) return false
  const created = new Date(row.created_at).getTime()
  const start = new Date(turno.apertura_at).getTime()
  const end = turno.cierre_at ? new Date(turno.cierre_at).getTime() : Date.now() + 60000
  return created >= start && created <= end
}

function belongsToTurn(row, turno, fieldName) {
  if (!turno || !row) return false
  if (row[fieldName]) return row[fieldName] === turno.id
  return isInsideTurn(row, turno)
}

/**
 * Un movimiento cuenta para el arqueo salvo que este marcado explicitamente
 * como que no. Hoy los unicos que no cuentan son los pagos con origen 'banco':
 * salen de la cuenta bancaria del negocio, que la caja del local no controla,
 * asi que se muestran pero no suman ni restan.
 *
 * El `!== false` no es capricho: si la migracion que agrega la columna todavia
 * no corrio, el campo llega undefined y el movimiento tiene que seguir
 * contando como antes.
 */
export function afectaArqueo(movimiento) {
  return movimiento?.afecta_arqueo !== false
}

function movimientoSign(movimiento) {
  if (!movimiento) return 0
  if (movimiento.tipo === 'ajuste') {
    return movimiento.categoria === 'faltante' ? -1 : 1
  }
  return NEGATIVE_TYPES.has(movimiento.tipo) ? -1 : 1
}

function sum(rows, pick) {
  return rows.reduce((acc, row) => acc + Number(pick(row) || 0), 0)
}

/**
 * Calcula el desglose por medio (ventas, movimientos, apertura, esperado) de UN
 * turno cualquiera a partir de los pagos y movimientos cargados. Reutilizable
 * tanto para el turno activo como para un turno reabierto que se está editando.
 * También lo usa el recuadro "Disponible hoy" de Finanzas (lib/disponibleApi):
 * así el efectivo esperado que muestra es exactamente el del arqueo.
 */
export function resumenDeTurno(turno, pagos, movimientos) {
  const pagosTurno = turno
    ? pagos.filter(pago => belongsToTurn(pago, turno, 'caja_turno_id'))
    : []
  const movimientosDelTurno = turno
    ? movimientos.filter(mov => belongsToTurn(mov, turno, 'turno_id'))
    : []
  // Los del banco quedan afuera de TODAS las cuentas del arqueo, pero se
  // devuelven aparte para poder listarlos en pantalla.
  const movimientosTurno = movimientosDelTurno.filter(afectaArqueo)
  const movimientosBanco = movimientosDelTurno.filter(mov => !afectaArqueo(mov))

  const apertura = Number(turno?.apertura_monto || 0)

  const esperadoPorMedio = MEDIOS_ARQUEO.map(medio => {
    const ventasRows = pagosTurno.filter(pago => pago.medio_pago === medio.id)
    const movsRows = movimientosTurno.filter(mov => (mov.medio_pago || 'efectivo') === medio.id)
    const ventas = sum(ventasRows, row => row.monto)
    const movs = movsRows.reduce((acc, mov) => (
      acc + movimientoSign(mov) * Number(mov.monto || 0)
    ), 0)
    const aperturaMedio = medio.id === 'efectivo' ? apertura : 0
    return {
      ...medio,
      ventas,
      movimientos: movs,
      apertura: aperturaMedio,
      cantidad: ventasRows.length,
      esperado: aperturaMedio + ventas + movs,
    }
  })

  const ventasPorMedio = esperadoPorMedio.map(medio => ({
    id: medio.id,
    label: medio.label,
    short: medio.short,
    total: medio.ventas,
    cantidad: medio.cantidad,
  }))

  // Canjes del turno: aparte de todo lo anterior (esperadoPorMedio solo
  // recorre MEDIOS_ARQUEO, así que estos pagos nunca entraron en ninguna suma).
  const pagosCuentaCorriente = pagosTurno.filter(esPagoCuentaCorriente)
  const cuentaCorriente = {
    ...MEDIO_CUENTA_CORRIENTE_ARQUEO,
    total: sum(pagosCuentaCorriente, row => row.monto),
    cantidad: pagosCuentaCorriente.length,
  }

  return {
    pagosTurno,
    movimientosTurno,
    movimientosBanco,
    apertura,
    esperadoPorMedio,
    ventasPorMedio,
    cuentaCorriente,
    efectivoEsperado: esperadoPorMedio.find(medio => medio.id === 'efectivo')?.esperado || apertura,
    totalEsperado: sum(esperadoPorMedio, medio => medio.esperado),
  }
}

export function useCajaArqueo({ dateFrom = null, dateTo = null } = {}) {
  const [turnoActual, setTurnoActual] = useState(null)
  const [turnos, setTurnos] = useState([])
  const [movimientos, setMovimientos] = useState([])
  const [pagos, setPagos] = useState([])
  const [pedidos, setPedidos] = useState([])
  const [auditoria, setAuditoria] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [setupWarning, setSetupWarning] = useState(null)
  const [aperturaSugerida, setAperturaSugerida] = useState(null)

  const range = useMemo(() => toRange(dateFrom, dateTo), [dateFrom, dateTo])

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    setSetupWarning(null)

    // ── Arrastre para la apertura ─────────────────────────────────────────
    // Si al cerrar el turno anterior NO se retiró el efectivo a la caja
    // fuerte, ese efectivo sigue en el cajón: el próximo turno abre con él.
    // Sugerencia = efectivo CONTADO en el último cierre − depósitos a caja
    // fuerte hechos después de ese cierre. Best-effort: si algo falla (sin
    // permiso de caja fuerte, migración sin aplicar), no bloquea la carga.
    // Vía preferida: RPC security definer. El cálculo NO puede depender de que
    // quien abre el turno tenga permiso de ver la caja fuerte: sin ese permiso
    // la RLS devuelve cero depósitos —sin error— y el arrastre sugiere de más.
    let arrastreResuelto = false
    try {
      const { data: sug, error: sugErr } = await supabase.rpc('apertura_sugerida')
      if (!sugErr) {
        setAperturaSugerida(sug ? { monto: Number(sug.monto || 0), fecha: sug.fecha } : null)
        arrastreResuelto = true
      }
    } catch { /* cae al cálculo de abajo */ }

    // Plan B mientras la migración no esté aplicada: mismo cálculo en el
    // cliente. Solo es exacto si el usuario ve la caja fuerte.
    //
    // El `if` envuelve el bloque en vez de saltarlo con un throw: la versión
    // anterior hacía `if (arrastreResuelto) throw` y ese throw caía en el
    // `catch { setAperturaSugerida(null) }` del final, borrando el valor que la
    // RPC acababa de dejar. Resultado: el arrastre se calculaba bien y se
    // perdía en el camino, y el turno abría en cero.
    if (!arrastreResuelto) {
    try {
      const { data: ult } = await supabase
        .from('caja_turnos')
        .select('id, business_date, cierre_at, denominaciones_cierre')
        .eq('estado', 'cerrado')
        // Desempate por created_at: dos cierres con el mismo timestamp (p. ej.
        // corregidos en la misma operación) no deben devolver el turno viejo.
        .order('cierre_at', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (ult) {
        const efectivoCierre = Number(ult.denominaciones_cierre?.medios?.efectivo?.contado
          ?? ult.denominaciones_cierre?.medios?.efectivo?.esperado ?? NaN)
        if (Number.isFinite(efectivoCierre)) {
          let depositosPost = 0
          try {
            const { data: deps } = await supabase
              .from('caja_fuerte_movimientos')
              .select('monto')
              .eq('turno_id', ult.id)
              .eq('tipo', 'deposito')
              .gt('created_at', ult.cierre_at)
            depositosPost = (deps || []).reduce((a, d) => a + Number(d.monto || 0), 0)
          } catch { /* sin caja fuerte: arrastre completo */ }
          setAperturaSugerida({
            monto: Math.max(0, efectivoCierre - depositosPost),
            fecha: ult.business_date,
          })
        } else {
          setAperturaSugerida(null)
        }
      } else {
        setAperturaSugerida(null)
      }
    } catch { setAperturaSugerida(null) }
    }

    try {
      const openTurnoRes = await supabase
        .from('caja_turnos')
        .select('*')
        .eq('estado', 'abierto')
        .order('apertura_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      let openTurno = openTurnoRes.data || null
      if (openTurnoRes.error) {
        openTurno = null
        if (isMissingSchema(openTurnoRes.error)) {
          setSetupWarning('Falta ejecutar la migracion de arqueo de caja en Supabase.')
        } else {
          setError(openTurnoRes.error.message)
        }
      }

      const effectiveStart = openTurno?.apertura_at && new Date(openTurno.apertura_at) < new Date(range.start)
        ? openTurno.apertura_at
        : range.start

      const [turnosRes, movimientosRes, pagosRes, pedidosRes] = await Promise.all([
        supabase
          .from('caja_turnos')
          .select('*')
          .gte('apertura_at', effectiveStart)
          .lte('apertura_at', range.end)
          .order('apertura_at', { ascending: false }),
        supabase
          .from('caja_movimientos')
          .select('*')
          .gte('created_at', effectiveStart)
          .lte('created_at', range.end)
          .order('created_at', { ascending: false }),
        supabase
          .from('pagos_arqueo')
          .select('*')
          .gte('created_at', effectiveStart)
          .lte('created_at', range.end)
          .order('created_at', { ascending: false }),
        supabase
          .from('pedidos')
          .select('id, mesa, canal, estado, total, created_at, afecta_caja')
          .gte('created_at', range.start)
          .lte('created_at', range.end)
          .order('created_at', { ascending: false }),
      ])

      // Si falta la columna afecta_caja (migración no aplicada), reintentamos
      // el query de pedidos sin esa columna para no romper el arqueo.
      if (pedidosRes.error && /afecta_caja/i.test(pedidosRes.error.message || '')) {
        const retryPedidos = await supabase
          .from('pedidos')
          .select('id, mesa, canal, estado, total, created_at')
          .gte('created_at', range.start)
          .lte('created_at', range.end)
          .order('created_at', { ascending: false })
        pedidosRes.data = retryPedidos.data
        pedidosRes.error = retryPedidos.error
      }

      if (turnosRes.error && !isMissingSchema(turnosRes.error)) setError(turnosRes.error.message)
      if (movimientosRes.error && !isMissingSchema(movimientosRes.error)) setError(movimientosRes.error.message)
      if (pagosRes.error && !isMissingSchema(pagosRes.error)) setError(pagosRes.error.message)
      if (pedidosRes.error) setError(pedidosRes.error.message)

      if ((turnosRes.error && isMissingSchema(turnosRes.error))
        || (movimientosRes.error && isMissingSchema(movimientosRes.error))) {
        setSetupWarning('Falta ejecutar la migracion de arqueo de caja en Supabase.')
      }

      // Turnos REABIERTOS: pueden ser de una fecha fuera del rango actual.
      // Los traemos siempre (junto con sus movimientos y pagos) para poder
      // editarlos aunque el usuario esté viendo otro rango de fechas.
      let turnosList = turnosRes.data || []
      let movimientosList = movimientosRes.data || []
      let pagosList = pagosRes.data || []

      const reabiertosRes = await supabase
        .from('caja_turnos')
        .select('*')
        .eq('estado', 'reabierto')
        .order('apertura_at', { ascending: false })

      if (reabiertosRes.error && !isMissingSchema(reabiertosRes.error)) {
        setError(reabiertosRes.error.message)
      }

      const reabiertos = reabiertosRes.data || []
      const reabiertosFueraDeRango = reabiertos.filter(
        t => !turnosList.some(x => x.id === t.id),
      )

      if (reabiertosFueraDeRango.length > 0) {
        turnosList = [...reabiertosFueraDeRango, ...turnosList]
      }

      // Además del filtro por fecha, traemos TODO lo vinculado por turno_id a
      // los turnos visibles. Sin esto, un movimiento hecho pasada la medianoche
      // (p. ej. el retiro a caja fuerte de un cierre a las 00:30) tiene
      // created_at del día siguiente, queda fuera del rango del día del turno
      // y el arqueo no lo descontaba. El vínculo por turno no depende del reloj.
      const idsTurnosVisibles = [...new Set([
        ...turnosList.map(t => t.id),
        ...(openTurno ? [openTurno.id] : []),
      ])]
      if (idsTurnosVisibles.length > 0) {
        const [movPorTurno, pagPorTurno] = await Promise.all([
          supabase.from('caja_movimientos').select('*').in('turno_id', idsTurnosVisibles),
          supabase.from('pagos_arqueo').select('*').in('caja_turno_id', idsTurnosVisibles),
        ])

        if (!movPorTurno.error) {
          const movById = new Map(movimientosList.map(m => [m.id, m]))
          ;(movPorTurno.data || []).forEach(m => movById.set(m.id, m))
          movimientosList = [...movById.values()]
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        }
        if (!pagPorTurno.error) {
          const pagById = new Map(pagosList.map(p => [p.id, p]))
          ;(pagPorTurno.data || []).forEach(p => pagById.set(p.id, p))
          pagosList = [...pagById.values()]
            .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        }
      }

      setTurnoActual(openTurno)
      setTurnos(turnosList)
      setMovimientos(movimientosList)
      setPagos(pagosList)
      setPedidos(pedidosRes.data || [])

      // Auditoría de los turnos visibles (puede no existir si falta la migración).
      const turnoIds = turnosList.map(t => t.id)
      if (turnoIds.length > 0) {
        const auditoriaRes = await supabase
          .from('caja_turnos_auditoria')
          .select('*')
          .in('turno_id', turnoIds)
          .order('created_at', { ascending: false })
        if (auditoriaRes.error) {
          if (!isMissingSchema(auditoriaRes.error)) setError(auditoriaRes.error.message)
          setAuditoria([])
        } else {
          setAuditoria(auditoriaRes.data || [])
        }
      } else {
        setAuditoria([])
      }
    } catch (err) {
      setError(err.message || 'No se pudo cargar arqueo de caja.')
    } finally {
      setLoading(false)
    }
  }, [range.end, range.start])

  useEffect(() => {
    fetchData()

    const channel = supabase
      .channel(`caja-arqueo-${dateFrom || 'hoy'}-${dateTo || 'hoy'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pagos' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'caja_turnos' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'caja_movimientos' }, fetchData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'caja_turnos_auditoria' }, fetchData)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [dateFrom, dateTo, fetchData])

  const resumen = useMemo(() => {
    const base = resumenDeTurno(turnoActual, pagos, movimientos)
    const { pagosTurno, movimientosTurno, movimientosBanco, apertura, esperadoPorMedio, ventasPorMedio, cuentaCorriente } = base

    const pagosEfectivo = ventasPorMedio.find(medio => medio.id === 'efectivo')?.total || 0
    const movimientosFirmados = movimientosTurno.reduce((acc, mov) => (
      acc + movimientoSign(mov) * Number(mov.monto || 0)
    ), 0)
    const movimientosIngresos = sum(
      movimientosTurno.filter(mov => movimientoSign(mov) > 0),
      mov => mov.monto,
    )
    const movimientosEgresos = sum(
      movimientosTurno.filter(mov => movimientoSign(mov) < 0),
      mov => mov.monto,
    )
    const efectivoEsperado = esperadoPorMedio.find(medio => medio.id === 'efectivo')?.esperado || apertura
    const totalEsperado = sum(esperadoPorMedio, medio => medio.esperado)
    const pagosByPedido = new Set(pagos.map(pago => pago.pedido_id).filter(Boolean))
    // Excluimos cancelados y las órdenes marcadas como "no afecta caja"
    // (cobradas fuera del turno): no deben figurar como pedidos sin pago.
    const pedidosValidos = pedidos.filter(
      pedido => pedido.estado !== 'cancelado' && pedido.afecta_caja !== false,
    )
    const pedidosSinPago = pedidosValidos.filter(pedido => !pagosByPedido.has(pedido.id))
    const pagosSinTurno = pagos.filter(pago => !pago.caja_turno_id)

    return {
      pagosTurno,
      movimientosTurno,
      movimientosBanco,
      ventasPorMedio,
      cuentaCorriente,
      esperadoPorMedio,
      apertura,
      pagosEfectivo,
      // Solo plata: lo cargado a cuenta corriente no es una venta cobrada.
      ventasTotal: sum(pagosTurno.filter(pago => !esPagoCuentaCorriente(pago)), row => row.monto),
      pagosCobrados: pagosTurno.filter(pago => !esPagoCuentaCorriente(pago)).length,
      movimientosIngresos,
      movimientosEgresos,
      movimientosNeto: movimientosFirmados,
      efectivoEsperado,
      totalEsperado,
      pedidosSinPago,
      pedidosSinPagoTotal: sum(pedidosSinPago, pedido => pedido.total),
      pagosSinTurno,
    }
  }, [movimientos, pagos, pedidos, turnoActual])

  const abrirTurno = useCallback(async ({
    caja_nombre = 'Caja principal',
    business_date,
    apertura_monto,
    notas_apertura,
    denominaciones_apertura = {},
  }) => {
    const { error: insertError } = await supabase
      .from('caja_turnos')
      .insert({
        caja_nombre: caja_nombre || 'Caja principal',
        business_date,
        apertura_monto: parseAmount(apertura_monto),
        notas_apertura: notas_apertura || null,
        denominaciones_apertura,
      })

    if (insertError) throw insertError
    await fetchData()
  }, [fetchData])

  const registrarMovimiento = useCallback(async ({
    turno_id,
    tipo,
    medio_pago = 'efectivo',
    monto,
    categoria,
    descripcion,
  }) => {
    if (!turno_id) throw new Error('Primero hay que abrir un turno de caja.')
    const amount = parseAmount(monto)

    const { error: insertError } = await supabase
      .from('caja_movimientos')
      .insert({
        turno_id,
        tipo,
        medio_pago,
        monto: amount,
        categoria: categoria || null,
        descripcion: descripcion || TIPOS_MOVIMIENTO_CAJA.find(item => item.id === tipo)?.label || 'Movimiento de caja',
      })

    if (insertError) throw insertError
    await fetchData()
  }, [fetchData])

  /**
   * Corrige los datos de un turno SIN importar si está abierto, reabierto o
   * cerrado. Antes la apertura (caja, fecha operativa, fondo inicial, hora y
   * notas) solo se podía cargar al abrir el turno y después quedaba congelada:
   * si el encargado se equivocaba en el fondo inicial, había que cerrar el
   * turno y reabrirlo para tocarlo. Ahora se edita en el momento.
   *
   * No toca el estado ni los datos del cierre: para eso están cerrarTurno y
   * reabrirTurno.
   */
  const editarTurno = useCallback(async ({
    turno_id,
    caja_nombre,
    business_date,
    apertura_monto,
    apertura_at,
    notas_apertura,
  }) => {
    if (!turno_id) throw new Error('Falta el turno a editar.')

    const patch = { updated_at: new Date().toISOString() }
    if (caja_nombre !== undefined) {
      const nombre = String(caja_nombre).trim()
      if (!nombre) throw new Error('La caja necesita un nombre.')
      patch.caja_nombre = nombre
    }
    if (business_date !== undefined) {
      if (!business_date) throw new Error('La fecha operativa es obligatoria.')
      patch.business_date = business_date
    }
    if (apertura_monto !== undefined) {
      const monto = parseAmount(apertura_monto)
      if (monto < 0) throw new Error('El fondo inicial no puede ser negativo.')
      patch.apertura_monto = monto
    }
    if (apertura_at !== undefined && apertura_at) patch.apertura_at = apertura_at
    if (notas_apertura !== undefined) patch.notas_apertura = notas_apertura?.trim() || null

    const { data, error: updateError } = await supabase
      .from('caja_turnos')
      .update(patch)
      .eq('id', turno_id)
      .select('id')

    if (updateError) {
      // La base solo admite un turno abierto por nombre de caja.
      if (updateError.code === '23505') {
        throw new Error('Ya hay otro turno abierto con ese nombre de caja. Elegí otro nombre.')
      }
      throw updateError
    }
    // RLS no da error cuando bloquea un UPDATE: no toca ninguna fila y listo.
    if (!data || data.length === 0) {
      throw new Error('No se pudo guardar: tu usuario no tiene permiso para editar la caja.')
    }
    await fetchData()
  }, [fetchData])

  const cerrarTurno = useCallback(async ({
    turno_id,
    contado_por_medio = {},
    esperado_por_medio = {},
    notas_cierre,
  }) => {
    if (!turno_id) throw new Error('No hay turno abierto para cerrar.')

    // Lo contado es plata física: ningún medio puede ser negativo. La base
    // tiene el check cierre_monto >= 0 y lo rechaza con un mensaje críptico
    // ("violates check constraint caja_turnos_cierre_monto_check").
    const negativo = MEDIOS_ARQUEO.find(medio => parseAmount(contado_por_medio[medio.id]) < 0)
    if (negativo) {
      throw new Error(`Lo contado en ${negativo.label.toLowerCase()} no puede ser negativo. Anotá lo que hay físicamente (0 si no hay nada); si el esperado es negativo, el problema está en los pagos registrados desde la caja del día, no en el conteo.`)
    }

    // Total contado y esperado sumando TODOS los medios (no solo efectivo).
    const counted = MEDIOS_ARQUEO.reduce(
      (acc, medio) => acc + parseAmount(contado_por_medio[medio.id]), 0,
    )
    const expected = MEDIOS_ARQUEO.reduce(
      (acc, medio) => acc + parseAmount(esperado_por_medio[medio.id]), 0,
    )

    // Detalle por medio guardado en el jsonb de cierre.
    const detalleMedios = {}
    MEDIOS_ARQUEO.forEach(medio => {
      detalleMedios[medio.id] = {
        esperado: parseAmount(esperado_por_medio[medio.id]),
        contado: parseAmount(contado_por_medio[medio.id]),
      }
    })

    const { error: updateError } = await supabase
      .from('caja_turnos')
      .update({
        estado: 'cerrado',
        cierre_monto: counted,
        efectivo_esperado: expected,
        diferencia: counted - expected,
        notas_cierre: notas_cierre || null,
        denominaciones_cierre: { medios: detalleMedios },
        cierre_at: new Date().toISOString(),
        cierre_usuario_id: (await supabase.auth.getUser()).data?.user?.id || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', turno_id)

    if (updateError) {
      if (/cierre_monto_check/.test(updateError.message || '')) {
        throw new Error('La base no acepta un total contado negativo. Anotá lo que hay físicamente en cada medio (0 si no hay nada).')
      }
      throw updateError
    }
    await fetchData()
  }, [fetchData])

  const vincularPagosAlTurno = useCallback(async () => {
    if (!turnoActual?.id) throw new Error('No hay turno abierto.')
    const { error: updateError } = await supabase
      .from('pagos')
      .update({ caja_turno_id: turnoActual.id })
      .is('caja_turno_id', null)
      .gte('created_at', turnoActual.apertura_at)
      .lte('created_at', new Date().toISOString())

    if (updateError) throw updateError
    await fetchData()
  }, [fetchData, turnoActual])

  /**
   * Adjudica pagos puntuales (por id) al turno abierto. A diferencia de
   * vincularPagosAlTurno, NO filtra por fecha: sirve para enganchar pedidos
   * que se cobraron ANTES de abrir el turno (cuando no había ninguno abierto).
   * Recibe un id o un array de ids.
   */
  const asignarPagosAlTurno = useCallback(async (pagoIds) => {
    if (!turnoActual?.id) throw new Error('No hay turno abierto.')
    const ids = (Array.isArray(pagoIds) ? pagoIds : [pagoIds]).filter(Boolean)
    if (ids.length === 0) throw new Error('No hay pagos para asignar.')

    // 1) Vía preferida: RPC security definer. Valida el permiso (admin, o
    //    «Caja → editar» desde el SQL 67) y hace el update server-side, evitando
    //    el desfase vista(sin RLS)/tabla(con RLS) que hacía que alguien sin
    //    permiso "asignara" sin que cambiara nada.
    const rpc = await supabase.rpc('asignar_pagos_a_turno', {
      p_turno_id: turnoActual.id,
      p_pago_ids: ids,
    })

    if (!rpc.error) {
      if (Number(rpc.data) === 0) {
        throw new Error('No se asignó ningún pago. Es posible que ya estén asignados o que no se encuentren.')
      }
      await fetchData()
      return
    }

    // 2) Si la RPC no está deployada todavía, caemos al update directo y
    //    verificamos cuántas filas cambiaron para no fallar en silencio.
    if (isMissingSchema(rpc.error)) {
      const { data, error: updateError } = await supabase
        .from('pagos')
        .update({ caja_turno_id: turnoActual.id })
        .in('id', ids)
        .select('id')
      if (updateError) throw updateError
      if (!data || data.length === 0) {
        throw new Error('No se pudo asignar ningún pago. Verificá que tu usuario pueda editar la Caja (Personal → Permisos).')
      }
      await fetchData()
      return
    }

    // Base con la regla de antes del SQL 67: solo dejaba al rol admin, aunque
    // el usuario tuviera «Caja → editar» (le pasó a Noe el 19/12).
    if (/Solo un administrador puede asignar pagos/i.test(rpc.error.message || '')) {
      throw new Error('La base todavía exige ser administrador para asignar pagos a un turno. Falta correr el SQL 67 en Supabase; hasta entonces lo puede hacer un usuario admin.')
    }

    throw rpc.error
  }, [fetchData, turnoActual])

  // ── Reapertura de turnos cerrados ──────────────────────────────────────────

  /** Reabre un turno cerrado (RPC: valida admin + motivo, deja auditoría). */
  const reabrirTurno = useCallback(async ({ turno_id, motivo }) => {
    if (!turno_id) throw new Error('Falta el turno a reabrir.')
    if (!String(motivo || '').trim()) throw new Error('El motivo de reapertura es obligatorio.')

    const { error: rpcErr } = await supabase.rpc('reabrir_turno', {
      p_turno_id: turno_id,
      p_motivo: String(motivo).trim(),
    })
    if (rpcErr) {
      if (isMissingSchema(rpcErr)) {
        throw new Error('Falta aplicar la migración de reapertura de turnos en Supabase.')
      }
      throw rpcErr
    }
    await fetchData()
  }, [fetchData])

  /** Edita un movimiento manual existente (queda auditado si el turno está reabierto). */
  const editarMovimiento = useCallback(async ({ id, tipo, medio_pago, monto, categoria, descripcion }) => {
    if (!id) throw new Error('Falta el movimiento a editar.')
    const patch = {}
    if (tipo !== undefined) patch.tipo = tipo
    if (medio_pago !== undefined) patch.medio_pago = medio_pago
    if (monto !== undefined) patch.monto = parseAmount(monto)
    if (categoria !== undefined) patch.categoria = categoria || null
    if (descripcion !== undefined) patch.descripcion = descripcion

    const { error: updateError } = await supabase
      .from('caja_movimientos')
      .update(patch)
      .eq('id', id)

    if (updateError) throw updateError
    await fetchData()
  }, [fetchData])

  /** Elimina un movimiento manual (queda auditado si el turno está reabierto). */
  const eliminarMovimiento = useCallback(async (id) => {
    if (!id) throw new Error('Falta el movimiento a eliminar.')
    // borrarFila avisa si RLS bloqueó el borrado (Postgres no da error: borra
    // cero filas y devuelve éxito).
    await borrarFila('caja_movimientos', id, 'el movimiento')
    await fetchData()
  }, [fetchData])

  /** Reasigna un pago a un turno (típicamente uno reabierto que se está corrigiendo). */
  const reasignarPago = useCallback(async ({ pago_id, turno_id }) => {
    if (!pago_id) throw new Error('Falta el pago a reasignar.')
    const { error: updateError } = await supabase
      .from('pagos')
      .update({ caja_turno_id: turno_id || null })
      .eq('id', pago_id)

    if (updateError) throw updateError
    await fetchData()
  }, [fetchData])

  /** Calcula el desglose por medio de un turno cualquiera (p.ej. uno reabierto). */
  const calcularResumenTurno = useCallback(
    (turno) => resumenDeTurno(turno, pagos, movimientos),
    [pagos, movimientos],
  )

  /** Devuelve la auditoría (eventos) de un turno, más reciente primero. */
  const auditoriaDeTurno = useCallback(
    (turnoId) => auditoria.filter(a => a.turno_id === turnoId),
    [auditoria],
  )

  return {
    turnoActual,
    turnos,
    movimientos,
    pagos,
    pedidos,
    auditoria,
    resumen,
    loading,
    error,
    setupWarning,
    aperturaSugerida,
    refetch: fetchData,
    abrirTurno,
    registrarMovimiento,
    cerrarTurno,
    editarTurno,
    vincularPagosAlTurno,
    asignarPagosAlTurno,
    reabrirTurno,
    editarMovimiento,
    eliminarMovimiento,
    reasignarPago,
    calcularResumenTurno,
    auditoriaDeTurno,
  }
}
