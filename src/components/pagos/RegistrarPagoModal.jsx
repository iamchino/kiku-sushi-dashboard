import { useEffect, useMemo, useRef, useState } from 'react'
import { Wallet, Pencil, Package, Repeat, Receipt } from 'lucide-react'
import { usePagos } from '../../hooks/usePagos'
import { useProveedores } from '../../hooks/useProveedores'
import { ModalShell, Field, Select, TextArea } from '../finanzas/fields'
import { CATEGORIAS, MEDIOS_PAGO, MEDIO_CANJE, errorDeCanje, fmtPlata, localDateISO, DIAS_ANTES_DE_SER_DEUDA, naturalezaPendiente } from '../../lib/finanzas'
import ProductosBoleta from './ProductosBoleta'
import { TOLERANCIA_BOLETA, armarFilas, cambioLaBoleta, itemsParaGuardar, numero, pareceMiles, problemaBoleta, puedeLlevarProductos } from '../../lib/compras'
import { cargarItemsDePago, cargarProductosCompra } from '../../lib/comprasApi'
import { explicarRepeticion, limpiarMes, mesTexto } from '../../lib/gastosFijos'
import { gastoFijoDesdePago, gastosFijosDisponibles } from '../../lib/gastosFijosApi'
import { ALICUOTAS_COMPRA, alicuotaDe, ivaDesdeTotal, validarIva } from '../../lib/ivaCompras'
import { guardarIvaDePago, ivaComprasDisponible } from '../../lib/ivaComprasApi'
import { avisoAlCorregir, esPagoParcial } from '../../lib/pagoParcial'
import { useDonde } from '../../context/useDonde'

// Alta centralizada de pagos: ESTE es el único formulario para registrar un
// egreso del negocio. Lo usan Caja → Pagos, el arqueo del turno abierto
// (botón "Egreso") y Finanzas → Egresos. Cualquier cambio de reglas se hace
// una sola vez, acá.
//
// Reglas de dónde sale la plata, visibles para quien paga:
//   · efectivo + "caja del día"    → descuenta del arqueo del turno abierto
//   · efectivo + "caja fuerte"     → descuenta del saldo de la caja fuerte
//   · efectivo sin origen          → no toca ninguna caja
//   · transferencia + cuenta banco → queda registrado y se lista en el turno,
//                                    pero NO afecta el arqueo: esa cuenta no la
//                                    controla la caja del local
//   · tarjetas / cheque            → se registran sin mover caja ni banco
//   · canje                        → la factura se canceló SIN plata: queda
//                                    pagada, no mueve nada y no cuenta como
//                                    plata que salió (SQL 59)
//
// El trabajo transaccional lo hace el RPC registrar_pago().
//
// Productos de la boleta (SQL 56): en un pago de mercadería o proveedores se
// pueden cargar los productos que vinieron. Al guardar, la base los mete al
// stock, actualiza el precio de costo y deja todo atado a este pago; corregir
// o anular el pago corrige o devuelve el stock. Va en una sola transacción
// (registrar_compra / editar_compra). Sin el SQL 56 la sección no aparece.
//
// Gastos fijos (SQL 60): al cargar un pago nuevo se puede tildar "Se repite
// todos los meses". Después del alta, gasto_fijo_desde_pago() arma el gasto
// fijo con este pago como el de su mes, y desde el mes siguiente el sistema
// crea solo el pendiente. Sin el SQL 60 la casilla no aparece.
//
// IVA de la factura (SQL 61): crédito fiscal. Se elige la alícuota (el IVA se
// calcula del monto) o se escribe a mano si la factura tiene varias. Va por
// egreso_guardar_iva() después del alta o la corrección; si el IVA anterior
// queda más grande que el monto nuevo, el IVA se guarda primero. Sin el SQL 61
// la sección no aparece.
export default function RegistrarPagoModal({
  onClose,
  onRegistrado,
  // Fila de un pago ya registrado: el formulario pasa a modo EDICIÓN y el
  // guardado va por editar_pago(), que además mueve el reflejo del pago en la
  // caja del día o en la caja fuerte.
  initial = null,
  origenInicial = null,
  // 'pendiente' arranca el formulario como cuenta por pagar (una proyección):
  // no mueve plata todavía y pide fecha de vencimiento.
  estadoInicial = 'pagado',
  titulo = 'Registrar pago',
  // Modo proyección: el pago SIEMPRE queda pendiente y no se ofrece marcarlo
  // pagado desde acá. Una proyección no es una deuda: se convierte sola en
  // deuda cuando faltan DIAS_ANTES_DE_SER_DEUDA días para el vencimiento.
  modoProyeccion = false,
}) {
  const {
    empleados, turnoAbierto, bancoCuenta, cuentas, registrarPago, editarPago, registrarCompra, editarCompra,
  } = usePagos({ lista: false })
  const { proveedores } = useProveedores()
  const donde = useDonde()
  const dondeCuentas = donde('cuentas_corrientes', 'Dinero → Cuentas corrientes')

  const edicion = Boolean(initial)

  const [form, setForm] = useState(() => edicion
    ? {
        categoria: initial.categoria || 'proveedores',
        descripcion: initial.descripcion || '',
        monto: String(initial.monto ?? ''),
        medio_pago: initial.medio_pago || 'efectivo',
        estado: initial.estado || 'pagado',
        fecha: initial.fecha?.slice(0, 10) || localDateISO(),
        proveedor_id: initial.proveedor_id || '',
        empleado_id: initial.empleado_id || '',
        subtipo: initial.subtipo || '',
        periodo: initial.periodo || '',
        vencimiento: initial.vencimiento?.slice(0, 10) || '',
        comprobante_nro: initial.comprobante_nro || '',
        notas: initial.notas || '',
        // 'auto' mantiene el origen que ya tenía el pago.
        origen: initial.pagado_desde || 'auto',
        cuenta_id: initial.cuenta_id || '',
      }
    : {
        categoria: 'proveedores', descripcion: '', monto: '', medio_pago: 'efectivo',
        estado: estadoInicial, fecha: localDateISO(), proveedor_id: '', empleado_id: '',
        subtipo: '', periodo: '', vencimiento: '', comprobante_nro: '', notas: '',
        origen: origenInicial || 'auto',
        cuenta_id: '',
      })
  const [motivo, setMotivo] = useState('')
  // IVA de la factura (SQL 61).
  const ivaInicial = initial?.iva_credito ?? null
  const [ivaOk, setIvaOk] = useState(null)
  const [conIva, setConIva] = useState(ivaInicial !== null)
  const [alicuota, setAlicuota] = useState(initial?.iva_alicuota || '21')
  const [ivaTexto, setIvaTexto] = useState(ivaInicial !== null ? String(ivaInicial) : '')
  const [ivaTocado, setIvaTocado] = useState(ivaInicial !== null)
  const [fechaFactura, setFechaFactura] = useState(initial?.factura_fecha?.slice(0, 10) || '')
  useEffect(() => {
    let vivo = true
    ivaComprasDisponible().then(ok => { if (vivo) setIvaOk(ok) }).catch(() => { if (vivo) setIvaOk(false) })
    return () => { vivo = false }
  }, [])
  // "Se repite todos los meses" (solo en un alta, con el SQL 60).
  const [fijos, setFijos] = useState(null)          // null = no se sabe · true/false
  const [repetir, setRepetir] = useState(false)
  const [diaRep, setDiaRep] = useState('')
  const [nombreRep, setNombreRep] = useState('')
  const [nombreTocado, setNombreTocado] = useState(false)
  const [diaTocado, setDiaTocado] = useState(false)
  useEffect(() => {
    if (edicion) return undefined
    let vivo = true
    gastosFijosDisponibles().then(ok => { if (vivo) setFijos(ok) }).catch(() => { if (vivo) setFijos(false) })
    return () => { vivo = false }
  }, [edicion])
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState(null)

  // ── Productos de la boleta ────────────────────────────────────────────────
  // compras.disponible: null = todavía no se sabe · false = falta el SQL 56.
  const [compras, setCompras] = useState({ disponible: null, productos: [], cargando: false })
  const [conProductos, setConProductos] = useState(false)
  const [filas, setFilas] = useState([])
  const [itemsOriginales, setItemsOriginales] = useState([])
  const [permitirDiferencia, setPermitirDiferencia] = useState(false)
  // Los productos que el pago ya tenía se vuelcan a las filas UNA sola vez: si
  // el usuario quita uno, no tiene que volver al cambiar de proveedor.
  const originalesVolcados = useRef(false)

  const set = (k) => (v) => setForm(f => ({ ...f, [k]: v }))
  // Al marcar pagado un pendiente (corrección), la fecha del pago pasa a ser
  // hoy, si nadie la tocó: la fecha de carga del pendiente no es el día en que
  // salió la plata. Si se vuelve a pendiente, se restaura.
  const fechaOriginal = initial?.fecha?.slice(0, 10) || null
  const conEstado = (f, estado) => {
    const n = { ...f, estado }
    if (edicion && initial?.estado === 'pendiente') {
      if (estado === 'pagado' && f.fecha === fechaOriginal) n.fecha = localDateISO()
      if (estado === 'pendiente' && f.fecha === localDateISO() && fechaOriginal) n.fecha = fechaOriginal
    }
    return n
  }
  const elegirEstado = (v) => setForm(f => conEstado(f, v))
  const esSueldo        = form.categoria === 'sueldos'
  const pendiente       = form.estado === 'pendiente'
  const esEfectivo      = form.medio_pago === 'efectivo'
  const esTransferencia = form.medio_pago === 'transferencia'
  const esCanje         = form.medio_pago === MEDIO_CANJE
  const esTarjetaCredito = form.medio_pago === 'tarjeta_credito'

  // Un canje ya es la forma en que se canceló la factura: no puede quedar
  // pendiente. Al elegirlo el estado pasa a Pagado (y la base lo exige igual).
  const elegirMedio = (v) => setForm(f => (v === MEDIO_CANJE ? conEstado({ ...f, medio_pago: v }, 'pagado') : { ...f, medio_pago: v }))
  // En una proyección el pago siempre queda pendiente: ahí el canje no va.
  const mediosOfrecidos = MEDIOS_PAGO
    .filter(m => !modoProyeccion || m.id !== MEDIO_CANJE)
    .map(m => ({ value: m.id, label: m.id === MEDIO_CANJE ? 'Canje (no sale plata)' : m.label }))

  // De dónde sale la plata, ya resuelto para que el select nunca mienta:
  //   · efectivo      → caja del día | caja fuerte | ninguno
  //   · transferencia → cuenta del negocio (banco) | ninguno
  //   · resto         → no mueve nada
  // 'auto' es el default de la base. Las opciones elegidas por el usuario no
  // se pisan ni se bloquean: si algo no cierra, lo valida el RPC.
  const origenResuelto = useMemo(() => {
    if (pendiente) return 'ninguno'
    if (esEfectivo) {
      return ['caja', 'caja_fuerte', 'ninguno'].includes(form.origen)
        ? form.origen
        : (turnoAbierto ? 'caja' : 'caja_fuerte')
    }
    if (esTransferencia) {
      return ['banco', 'ninguno'].includes(form.origen) ? form.origen : 'banco'
    }
    return 'ninguno'
  }, [pendiente, esEfectivo, esTransferencia, form.origen, turnoAbierto])

  // Cuentas del negocio (Configuración → Negocio). Para elegir se ofrecen las
  // activas; una cuenta desactivada que el pago YA tenía se sigue mostrando
  // para no perderla al editar.
  const cuentasOfrecidas = useMemo(() => {
    const activas = (cuentas || []).filter(c => c.activa)
    if (form.cuenta_id && !activas.some(c => c.id === form.cuenta_id)) {
      const vieja = (cuentas || []).find(c => c.id === form.cuenta_id)
      if (vieja) return [...activas, { ...vieja, nombre: `${vieja.nombre} (desactivada)` }]
    }
    return activas
  }, [cuentas, form.cuenta_id])
  const hayCuentas = cuentasOfrecidas.length > 0

  // La cuenta efectiva: la elegida si sigue disponible; si no, la primera
  // activa (que es también la que usa la base cuando no se manda ninguna).
  const cuentaResuelta = useMemo(() => {
    if (origenResuelto !== 'banco' || !hayCuentas) return ''
    if (cuentasOfrecidas.some(c => c.id === form.cuenta_id)) return form.cuenta_id
    return cuentasOfrecidas[0].id
  }, [origenResuelto, hayCuentas, cuentasOfrecidas, form.cuenta_id])
  const nombreCuenta = hayCuentas
    ? (cuentasOfrecidas.find(c => c.id === cuentaResuelta)?.nombre || bancoCuenta)
    : bancoCuenta

  // El select de transferencia junta origen + cuenta en un solo valor:
  //   'banco:<id>' → esa cuenta · 'ninguno' → otra cuenta / sin origen.
  const valorCuenta = origenResuelto === 'banco' ? `banco:${cuentaResuelta}` : 'ninguno'
  const elegirCuenta = (v) => {
    if (v === 'ninguno') { set('origen')('ninguno'); return }
    const id = v.startsWith('banco:') ? v.slice(6) : ''
    setForm(f => ({ ...f, origen: 'banco', cuenta_id: id }))
  }

  const efectoCaja = useMemo(() => {
    if ((pendiente || modoProyeccion) && esTarjetaCredito) return 'Tarjeta de crédito sin pagar: queda en Finanzas → Proyección de pagos → «Tarjeta de crédito» y se marca pagado junto con el resumen («Pagar el resumen»). No toca ninguna caja.'
    if (modoProyeccion) {
      const natural = naturalezaPendiente(form.vencimiento || null)
      if (!form.vencimiento) {
        return 'Sin fecha de vencimiento entra como PROYECCIÓN. Todavía no es deuda y no toca ninguna caja.'
      }
      return natural === 'deuda'
        ? `Ojo: con ese vencimiento entra directo como DEUDA (falta${DIAS_ANTES_DE_SER_DEUDA === 1 ? '' : 'n'} menos de ${DIAS_ANTES_DE_SER_DEUDA} días). Poné una fecha más lejana si querés que quede como proyección.`
        : `Entra como PROYECCIÓN. Va a pasar a DEUDA solo, ${DIAS_ANTES_DE_SER_DEUDA} días antes del vencimiento. No toca ninguna caja.`
    }
    if (pendiente) return edicion
      ? 'Vuelve a quedar como cuenta por pagar: si ya había salido de una caja, la plata se le devuelve a esa caja.'
      : 'Queda como cuenta por pagar: no toca la caja hasta que lo marques pagado.'
    if (esEfectivo) {
      if (origenResuelto === 'caja_fuerte') return 'Sale de la CAJA FUERTE: descuenta de su saldo, no toca el arqueo del turno.'
      if (origenResuelto === 'caja') return turnoAbierto
        ? 'Sale de la CAJA DEL DÍA (turno abierto): el arqueo lo descuenta automáticamente.'
        : 'No veo ningún turno de caja abierto. Si guardás así, la base va a rechazar el pago: abrí el turno en Arqueo o elegí otro origen.'
      return 'Efectivo sin origen registrado: no descuenta de la caja ni de la caja fuerte.'
    }
    if (esTransferencia) {
      if (origenResuelto === 'banco') return turnoAbierto
        ? `Sale de ${nombreCuenta}: se lista en el turno abierto pero NO afecta el arqueo ni la diferencia del cierre. Esa cuenta no pasa por la caja del local.`
        : `Sale de ${nombreCuenta}. Queda registrado como egreso; no afecta ningún arqueo.`
      return 'Transferencia sin origen registrado: queda anotada, sin descontar de ninguna cuenta.'
    }
    if (esTarjetaCredito && !edicion) return 'Tarjeta de crédito: la plata sale cuando se paga el resumen. Si todavía no lo pagaste, guardalo como Pendiente: queda en Proyección → «Tarjeta de crédito» y se marca pagado junto con el resumen.'
    if (esCanje) return 'Canje: la factura se cancela sin plata. Queda como pagada y no toca ninguna caja ni cuenta; tampoco cuenta como plata que salió en Finanzas ni en el cash flow. Si a cambio la otra parte va a consumir en el local, creá o ampliá su cuenta en ' + dondeCuentas + '.'
    return 'No es efectivo ni transferencia: se registra sin tocar la caja ni la cuenta del banco.'
  }, [modoProyeccion, form.vencimiento, pendiente, turnoAbierto, esEfectivo, esTransferencia, esCanje, esTarjetaCredito, origenResuelto, nombreCuenta, edicion, dondeCuentas])

  // Lo que ya tenía cargado el pago (solo al editar). Si tenía productos, la
  // sección arranca abierta con ellos.
  const pagoId = initial?.id || null
  // El IVA y los productos son de la factura entera. En una factura con pagos
  // parciales (SQL 68) el monto de este formulario es lo que resta: el total
  // suma lo ya pagado en partes.
  const enPartes = Number(initial?.pagado_parcial) || 0
  const montoBoleta = enPartes > 0 && numero(form.monto) !== null ? String(numero(form.monto) + enPartes) : form.monto
  // En una factura con pagos parciales (SQL 68) el monto es lo que resta: la
  // boleta se compara con el total (lo que resta + lo ya pagado en partes).
  const montoInicial = (Number(initial?.monto) || 0) + (Number(initial?.pagado_parcial) || 0)
  useEffect(() => {
    if (!pagoId) return undefined
    let vivo = true
    cargarItemsDePago(pagoId).then(items => {
      if (!vivo || items.length === 0) return
      setItemsOriginales(items)
      setConProductos(true)
      // Si la boleta ya se había guardado con una diferencia aceptada
      // (impuestos, envío), se respeta: no hay que volver a tildarla para
      // corregir otra cosa.
      const total = items.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)
      if (Math.abs(total - montoInicial) > TOLERANCIA_BOLETA) setPermitirDiferencia(true)
    })
    return () => { vivo = false }
  }, [pagoId, montoInicial])

  // La lista de productos depende del proveedor elegido: marca lo que se le
  // compra habitualmente y trae su último precio. Se pide una vez al abrir
  // (para saber si el SQL 56 está) y cada vez que cambia el proveedor.
  const pideProductos = !modoProyeccion && (conProductos || puedeLlevarProductos(form.categoria))
  useEffect(() => {
    if (!pideProductos) return undefined
    let vivo = true
    setCompras(c => ({ ...c, cargando: true }))
    cargarProductosCompra(form.proveedor_id || null)
      .then(res => { if (vivo) setCompras({ ...res, cargando: false }) })
      .catch(() => { if (vivo) setCompras({ disponible: false, productos: [], cargando: false }) })
    return () => { vivo = false }
  }, [pideProductos, form.proveedor_id])

  // Con la lista en mano se arman las filas: lo que el pago ya tenía, lo que
  // el usuario ya cargó y los habituales del proveedor que falten.
  useEffect(() => {
    if (!conProductos || compras.disponible !== true || compras.cargando) return
    const existentes = originalesVolcados.current ? [] : itemsOriginales
    if (itemsOriginales.length > 0) originalesVolcados.current = true
    setFilas(actuales => armarFilas({ productos: compras.productos, existentes, actuales }))
  }, [conProductos, compras, itemsOriginales])

  const ofreceProductos = compras.disponible === true && !modoProyeccion && !esSueldo && !esPagoParcial(initial)
    && (puedeLlevarProductos(form.categoria) || itemsOriginales.length > 0)
  const filasAEnviar = ofreceProductos && conProductos ? filas : []
  const hayItems = itemsParaGuardar(filasAEnviar).length > 0
  // El pago va por registrar_compra / editar_compra si lleva productos o si
  // los tenía (para que sacarlos también devuelva el stock).
  const vaComoCompra = compras.disponible === true && (hayItems || itemsOriginales.length > 0)
  const saleDelStock = vaComoCompra && itemsOriginales.length > 0 && !hayItems
  const problemaProductos = hayItems
    ? problemaBoleta({ filas: filasAEnviar, monto: montoBoleta, permitirDiferencia })
    : null
  const proveedorNombre = (proveedores || []).find(p => p.id === form.proveedor_id)?.razon_social || ''

  // El monto, leído igual que lo lee la boleta: punto o coma decimal
  // ("16644.03", "16644,03") y el formato argentino completo ("16.644,03").
  // Un punto solo es DECIMAL: "16.644" son dieciséis pesos. Por eso debajo del
  // campo se repite lo que se entendió, y se avisa si tiene pinta de miles.
  const montoNum = numero(form.monto)
  const montoFactura = montoNum === null ? null : montoNum + enPartes
  const montoEnMiles = pareceMiles(form.monto)

  // El gasto fijo: el día sale del vencimiento (o de la fecha) y el nombre de
  // la descripción sin el mes, hasta que alguien los cambie a mano.
  const ofreceRepetir = fijos === true && !edicion && !esSueldo && !esCanje && !(ofreceProductos && conProductos)
  const diaSugerido = String(Number(String((pendiente && form.vencimiento) || form.fecha || '').slice(8, 10)) || '')
  const diaRepetir = diaTocado ? diaRep : diaSugerido
  const nombreRepetir = nombreTocado ? nombreRep : limpiarMes(form.descripcion)
  const diaRepNum = Number(diaRepetir)
  const repeticionValida = Number.isInteger(diaRepNum) && diaRepNum >= 1 && diaRepNum <= 31 && nombreRepetir.trim().length > 0
  const vaARepetir = ofreceRepetir && repetir
  const repeticion = vaARepetir
    ? explicarRepeticion({ estado: modoProyeccion ? 'pendiente' : form.estado, fecha: form.fecha, vencimiento: form.vencimiento, dia: diaRepNum, nombre: nombreRepetir })
    : null

  // IVA: con una alícuota se calcula del monto, hasta que alguien lo escriba.
  const ofreceIva = ivaOk === true && !esSueldo && !esPagoParcial(initial)
  const tasaIva = ALICUOTAS_COMPRA.find(a => a.id === alicuota)?.tasa || null
  const ivaEscrito = ivaTocado || !tasaIva ? ivaTexto : (montoNum > 0 ? String(ivaDesdeTotal(montoFactura, tasaIva)) : '')
  const fechaFacturaEf = fechaFactura || form.fecha
  const ivaCheck = ofreceIva && conIva
    ? validarIva({ monto: montoFactura, iva: ivaEscrito, fechaFactura: fechaFacturaEf })
    : null
  const elegirAlicuota = (id) => {
    setAlicuota(id)
    // Al elegir una alícuota, el IVA se vuelve a calcular; con "Varias" queda
    // lo que estaba para corregirlo a mano.
    if (id !== 'mixto') setIvaTocado(false)
    else { setIvaTexto(ivaEscrito); setIvaTocado(true) }
  }

  const valido = form.descripcion.trim() && montoNum > 0 && (!esSueldo || form.empleado_id) && !problemaProductos
    && (!vaARepetir || repeticionValida) && (!ivaCheck || ivaCheck.ok)

  // ¿Hay que tocar el IVA? (alta con IVA, o corrección que lo pone, cambia o saca)
  const ivaNuevo = ofreceIva && conIva && ivaCheck?.ok ? ivaCheck.iva : null
  const ivaCambia = ofreceIva && (edicion
    ? (ivaNuevo !== (ivaInicial === null ? null : Number(ivaInicial))
        || (ivaNuevo !== null && (alicuotaParaGuardar() !== (initial?.iva_alicuota || null) || fechaFacturaEf !== (initial?.factura_fecha?.slice(0, 10) || null))))
    : ivaNuevo !== null)
  function alicuotaParaGuardar() {
    if (alicuota !== 'mixto') return ivaTocado && tasaIva && Math.abs(ivaDesdeTotal(montoFactura, tasaIva) - (ivaCheck?.iva || 0)) > 1
      ? alicuotaDe(montoFactura, ivaCheck?.iva)
      : alicuota
    return 'mixto'
  }
  const guardarIva = (egresoId) => guardarIvaDePago(egresoId, {
    iva: ivaNuevo, alicuota: ivaNuevo === null ? null : alicuotaParaGuardar(), facturaFecha: ivaNuevo === null ? null : fechaFacturaEf,
  })
  const textoIva = () => (ivaNuevo === null
    ? ' Se sacó el IVA de la factura.'
    : ` IVA de la factura: ${fmtPlata(ivaNuevo)} (crédito fiscal).`)

  const guardar = async () => {
    setBusy(true); setError(null)
    try {
      const nItems = itemsParaGuardar(filasAEnviar).length
      const colaStock = !vaComoCompra ? ''
        : nItems > 0
          ? (edicion
              ? (cambioLaBoleta(itemsOriginales, filasAEnviar) ? ' El stock se actualizó con los cambios de la boleta.' : '')
              : ` ${nItems === 1 ? 'Entró 1 producto' : `Entraron ${nItems} productos`} al stock con el precio de la boleta.`)
          : ' Los productos que tenía la boleta salieron del stock.'
      if (edicion) {
        const datos = { ...form, monto: montoNum, origen: origenResuelto, cuenta_id: cuentaResuelta }
        // Si el IVA nuevo entra en el monto viejo (o se saca), va primero: así
        // bajar el monto y el IVA a la vez no choca con la regla de la base.
        let colaIva = ''
        const ivaPrimero = ivaCambia && (ivaNuevo === null || ivaNuevo <= Number(initial.monto) + enPartes)
        if (ivaPrimero) { await guardarIva(initial.id); colaIva = textoIva() }
        const resultado = vaComoCompra
          // Con pagos parciales la base compara los productos con lo que resta:
          // la cuenta contra el total ya se hizo acá.
          ? await editarCompra(initial, datos, filasAEnviar, motivo, permitirDiferencia || enPartes > 0)
          : await editarPago(initial, datos, motivo)
        if (ivaCambia && !ivaPrimero) {
          try { await guardarIva(initial.id); colaIva = textoIva() } catch (err) { colaIva = ` El pago se corrigió, pero no el IVA (${err.message}).` }
        }
        onRegistrado?.(
          (resultado?.descuenta_arqueo
            ? 'Pago corregido. El movimiento de la caja del día se actualizó con él.'
            : resultado?.origen === 'caja_fuerte'
              ? 'Pago corregido. El movimiento de la caja fuerte se actualizó con él.'
              : esCanje && initial.medio_pago !== MEDIO_CANJE
                ? 'Pago corregido: quedó cancelado con canje. No cuenta como plata que salió.'
                : 'Pago corregido.') + colaStock + colaIva,
          resultado,
        )
        onClose()
        return
      }
      const datosAlta = {
        ...form,
        monto: montoNum,
        estado: modoProyeccion ? 'pendiente' : form.estado,
        origen: origenResuelto,
        cuenta_id: cuentaResuelta,
      }
      const resultado = vaComoCompra
        ? await registrarCompra(datosAlta, filasAEnviar, permitirDiferencia)
        : await registrarPago(datosAlta)
      // El pago ya está guardado: si el IVA o el gasto fijo fallan, se avisa sin perderlo.
      let colaIva = ''
      if (ivaCambia && resultado?.egreso_id) {
        try { await guardarIva(resultado.egreso_id); colaIva = textoIva() } catch (err) { colaIva = ` El pago se guardó, pero no el IVA (${err.message}). Cargalo con el lápiz.` }
      }
      let colaFijo = ''
      if (vaARepetir && resultado?.egreso_id) {
        try {
          await gastoFijoDesdePago(resultado.egreso_id, diaRepNum, nombreRepetir.trim())
          colaFijo = ` Quedó como gasto fijo: desde ${repeticion.siguiente ? mesTexto(repeticion.siguiente) : 'el mes que viene'} se carga solo como pendiente.`
        } catch (err) {
          colaFijo = ` El pago se guardó, pero no se pudo armar el gasto fijo (${err.message}). Cargalo desde «Gastos fijos».`
        }
      }
      onRegistrado?.(
        (form.estado === 'pendiente'
          ? (naturalezaPendiente(form.vencimiento || null) === 'deuda'
              ? 'Guardado. Como vence enseguida, entró directo como DEUDA.'
              : 'Guardado como PROYECCIÓN. Va a pasar a deuda solo, cerca del vencimiento.')
          : esCanje
          ? 'Pago registrado como canje: quedó cancelado sin plata y no cuenta en lo que salió.'
          : resultado?.origen === 'banco'
          ? `Pago registrado. Salió de ${resultado?.cuenta_nombre || nombreCuenta}: queda a la vista en el turno, sin afectar el arqueo.`
          : resultado?.descuenta_arqueo
          ? 'Pago registrado. Salió de la caja del día: el arqueo ya lo descuenta.'
          : resultado?.origen === 'caja_fuerte'
            ? 'Pago registrado. Salió de la caja fuerte: su saldo ya lo descuenta.'
            : turnoAbierto
              ? 'Pago registrado y vinculado al turno abierto (no toca el efectivo de la caja).'
              : 'Pago registrado. No había turno de caja abierto, quedó sin vincular.') + colaStock + colaIva + colaFijo,
        resultado,
      )
      onClose()
    } catch (err) {
      setError(errorDeCanje(err.message))
      setBusy(false)
    }
  }

  return (
    <ModalShell title={edicion ? 'Editar pago' : titulo} icon={edicion ? Pencil : Wallet} onClose={onClose}
      maxW={ofreceProductos && conProductos ? 'max-w-2xl' : 'max-w-md'}>
      <div className="p-5 space-y-4">
        {/* Factura con pagos parciales, o un pago parcial (SQL 68): qué es el
            monto de este formulario. */}
        {edicion && avisoAlCorregir(initial) && (
          <p className="rounded-lg px-3 py-2.5 text-[11px] leading-5" data-aviso-parcial
            style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--text-secondary)' }}>
            {avisoAlCorregir(initial)}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Select label="Categoría" value={form.categoria} onChange={set('categoria')} required
            options={CATEGORIAS.map(c => ({ value: c.id, label: c.label }))} />
          <Select label={modoProyeccion ? 'Medio de pago previsto' : 'Medio de pago'}
            value={form.medio_pago} onChange={elegirMedio} required
            options={mediosOfrecidos} />
        </div>

        {esEfectivo && !pendiente && (
          <Select label="¿De dónde sale el efectivo?" value={origenResuelto} onChange={set('origen')}
            options={[
              // Siempre seleccionable: si no hay turno abierto se avisa en el
              // texto de abajo y, en última instancia, lo valida la base.
              {
                value: 'caja',
                label: turnoAbierto
                  ? 'Caja del día / turno abierto (descuenta del arqueo)'
                  : 'Caja del día / turno abierto (no veo un turno abierto)',
              },
              { value: 'caja_fuerte', label: 'Caja fuerte (descuenta de su saldo)' },
              { value: 'ninguno', label: 'Otro efectivo / sin registrar origen' },
            ]} />
        )}

        {esTransferencia && !pendiente && (hayCuentas
          ? (
            <Select label="¿De qué cuenta sale la transferencia?" value={valorCuenta} onChange={elegirCuenta}
              hint="Las cuentas se cargan en Configuración → Negocio."
              options={[
                ...cuentasOfrecidas.map(c => ({ value: `banco:${c.id}`, label: c.nombre })),
                { value: 'ninguno', label: 'Otra cuenta / sin registrar origen' },
              ]} />
          ) : (
            <Select label="¿De qué cuenta sale la transferencia?" value={origenResuelto} onChange={set('origen')}
              options={[
                { value: 'banco', label: `${bancoCuenta} (no afecta el arqueo del turno)` },
                { value: 'ninguno', label: 'Otra cuenta / sin registrar origen' },
              ]} />
          )
        )}

        <Field label="Descripción" value={form.descripcion} onChange={set('descripcion')}
          placeholder={esSueldo ? 'Adelanto / sueldo semana…' : 'Factura pescadería, hielo…'} required />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Monto" value={form.monto} onChange={set('monto')} inputMode="decimal" placeholder="0" required />
          <Field label="Fecha" type="date" value={form.fecha} onChange={set('fecha')} />
        </div>
        {/* Lo que se entendió del monto, antes de guardar. */}
        {String(form.monto).trim() !== '' && (montoNum === null ? (
          <p className="-mt-2 text-[11px]" style={{ color: 'var(--warn, #E8A23F)' }} data-eco-monto>
            Ese monto no es un número. Escribilo como 16644.03 o 16.644,03.
          </p>
        ) : montoNum > 0 && (
          <p className="-mt-2 text-[11px]" style={{ color: 'var(--text-muted)' }} data-eco-monto>
            Se registra por <strong style={{ color: 'var(--text-primary)' }}>{fmtPlata(montoNum)}</strong>
            {montoEnMiles !== null && (
              <span style={{ color: 'var(--warn, #E8A23F)' }}>
                {' '}· Ojo: un punto solo se lee como decimal. Si son {fmtPlata(montoEnMiles)}, escribilo sin puntos ({montoEnMiles}).
              </span>
            )}
          </p>
        ))}

        {esSueldo ? (
          <Select label="Empleado" value={form.empleado_id} onChange={set('empleado_id')} required
            options={[{ value: '', label: '— Elegí al empleado —' },
              ...empleados.map(e => ({ value: e.id, label: `${e.nombre} ${e.apellido || ''}`.trim() }))]} />
        ) : (
          <Select label="Proveedor (opcional)" value={form.proveedor_id} onChange={set('proveedor_id')}
            options={[{ value: '', label: '— Sin proveedor —' },
              ...(proveedores || []).map(p => ({ value: p.id, label: p.razon_social }))]} />
        )}

        {/* Productos de la boleta: entran al stock con este mismo pago. */}
        {ofreceProductos && !conProductos && (
          <button type="button" onClick={() => setConProductos(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left"
            style={{ border: '1px dashed var(--accent-border)', background: 'var(--accent-soft)' }}>
            <Package size={16} className="flex-shrink-0" style={{ color: 'var(--accent-lift)' }} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold" style={{ color: 'var(--accent-lift)' }}>
                Cargar los productos de la boleta
              </span>
              <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Entran al stock y actualizan el precio de costo, atados a este pago.
              </span>
            </span>
          </button>
        )}
        {ofreceProductos && conProductos && (
          <ProductosBoleta
            productos={compras.productos}
            filas={filas}
            setFilas={setFilas}
            monto={montoBoleta}
            onUsarTotal={(total) => { set('monto')(String(enPartes > 0 ? Math.max(Math.round((total - enPartes) * 100) / 100, 0) : total)); setPermitirDiferencia(false) }}
            permitirDiferencia={permitirDiferencia}
            setPermitirDiferencia={setPermitirDiferencia}
            proveedorNombre={proveedorNombre}
            cargando={compras.cargando && filas.length === 0}
            onCerrar={() => { setConProductos(false); setPermitirDiferencia(false) }}
          />
        )}
        {saleDelStock && (
          <p className="text-[11px] px-3 py-2 rounded-lg"
            style={{ background: 'rgba(232,162,63,0.10)', border: '1px solid rgba(232,162,63,0.30)', color: 'var(--warn, #E8A23F)' }}>
            Este pago tenía {itemsOriginales.length === 1 ? '1 producto cargado' : `${itemsOriginales.length} productos cargados`}: si
            guardás sin productos, esas cantidades salen del stock.
          </p>
        )}

        {modoProyeccion ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vence el" type="date" value={form.vencimiento} onChange={set('vencimiento')} />
            <Field label="Comprobante (opcional)" value={form.comprobante_nro} onChange={set('comprobante_nro')} placeholder="Nº factura / recibo" />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Select label="Estado" value={form.estado} onChange={elegirEstado}
              hint={esCanje ? 'Con canje siempre queda pagado.' : undefined}
              options={esCanje
                ? [{ value: 'pagado', label: 'Pagado (con canje)' }]
                : [{ value: 'pagado', label: 'Pagado' }, { value: 'pendiente', label: 'Pendiente (cta. por pagar)' }]} />
            {pendiente
              ? <Field label="Vencimiento" type="date" value={form.vencimiento} onChange={set('vencimiento')} />
              : <Field label="Comprobante (opcional)" value={form.comprobante_nro} onChange={set('comprobante_nro')} placeholder="Nº factura / recibo" />}
          </div>
        )}

        {/* IVA de la factura: el crédito fiscal (SQL 61). */}
        {ofreceIva && !conIva && (
          <button type="button" onClick={() => setConIva(true)} data-abrir-iva
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left"
            style={{ border: '1px dashed var(--border)' }}>
            <Receipt size={15} className="flex-shrink-0" style={{ color: 'var(--text-muted)' }} />
            <span className="min-w-0">
              <span className="block text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Cargar el IVA de la factura</span>
              <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Factura A de un proveedor: su IVA es crédito fiscal y se suma en Finanzas y en el Excel del contador.
              </span>
            </span>
          </button>
        )}
        {ofreceIva && conIva && (
          <div className="rounded-lg px-3 py-2.5 space-y-2.5" data-iva-factura
            style={{ border: '1px solid var(--border)', background: 'var(--bg-input)' }}>
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                <Receipt size={14} /> IVA de la factura
              </p>
              <button type="button" onClick={() => setConIva(false)} className="text-[11px] underline" style={{ color: 'var(--text-muted)' }}>
                {ivaInicial !== null ? 'Sacar el IVA' : 'No cargar IVA'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Alícuota del IVA">
              {ALICUOTAS_COMPRA.map(a => (
                <button key={a.id} type="button" onClick={() => elegirAlicuota(a.id)} aria-pressed={alicuota === a.id}
                  className="rounded-lg px-2.5 py-1 text-xs font-semibold"
                  style={alicuota === a.id
                    ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                    : { background: 'var(--bg-card)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
                  {a.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="IVA ($)" value={ivaEscrito} inputMode="decimal"
                onChange={(x) => { setIvaTexto(x); setIvaTocado(true) }} />
              <Field label="Fecha de la factura" type="date" value={fechaFacturaEf} onChange={setFechaFactura} />
            </div>
            <p className="text-[11px]" data-eco-iva style={{ color: ivaCheck && !ivaCheck.ok ? '#F2708C' : 'var(--text-muted)' }}>
              {ivaCheck && ivaCheck.ok
                ? <>Sin IVA (neto y otros): <strong style={{ color: 'var(--text-primary)' }}>{fmtPlata(ivaCheck.sinIva)}</strong> · IVA: <strong style={{ color: 'var(--text-primary)' }}>{fmtPlata(ivaCheck.iva)}</strong>
                    {alicuota === 'mixto' ? ' · con varias alícuotas, escribí la suma de los renglones de IVA' : ''}</>
                : ivaCheck?.error}
            </p>
          </div>
        )}

        {/* Gasto fijo: se carga una vez y el sistema crea el de cada mes. */}
        {ofreceRepetir && (
          <div className="rounded-lg px-3 py-2.5 space-y-2.5" data-repetir
            style={{ border: `1px ${repetir ? 'solid' : 'dashed'} var(--accent-border)`, background: repetir ? 'var(--accent-soft)' : 'transparent' }}>
            <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer" style={{ color: 'var(--accent-lift)' }}>
              <input type="checkbox" checked={repetir} onChange={e => setRepetir(e.target.checked)} />
              <Repeat size={14} /> Se repite todos los meses
            </label>
            {!repetir ? (
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Alquiler, autónomos, F931…: se carga una vez y el sistema crea el pendiente de cada mes.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-[110px_1fr] gap-3">
                  <Field label="Vence el día" value={diaRepetir} inputMode="numeric" placeholder="10"
                    onChange={(x) => { setDiaTocado(true); setDiaRep(x) }} />
                  <Field label="Nombre para los próximos meses" value={nombreRepetir} maxLength={120}
                    onChange={(x) => { setNombreTocado(true); setNombreRep(x) }} />
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }} data-explica-repeticion>
                  {repeticionValida
                    ? repeticion.texto
                    : 'Completá el día (de 1 a 31) y el nombre.'}
                  {' '}Se cambia o se pausa en «Gastos fijos».
                </p>
              </>
            )}
          </div>
        )}
        {edicion && initial?.gasto_fijo_id && (
          <p className="text-[11px] flex items-start gap-1.5" style={{ color: 'var(--text-muted)' }} data-es-gasto-fijo>
            <Repeat size={12} className="mt-0.5 flex-shrink-0" />
            Es de un gasto fijo. Lo que corrijas acá vale para este mes; si lo marcás pagado con otro monto, los meses que vienen toman ese monto.
            El día y el nombre se cambian en «Gastos fijos».
          </p>
        )}

        <TextArea label="Notas (opcional)" value={form.notas} onChange={set('notas')} rows={2}
          placeholder="Lo que haga falta para que Finanzas entienda el pago sin preguntar" />

        {/* Qué va a pasar con la caja, dicho ANTES de guardar */}
        <p className="text-[11px] px-3 py-2 rounded-lg"
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent-lift)' }}>
          {efectoCaja}
        </p>

        {/* En una corrección conviene dejar dicho por qué: queda en el
            historial del pago, junto al antes y el después de cada campo. */}
        {edicion && (
          <Field label="Motivo del cambio (opcional)" value={motivo} onChange={setMotivo}
            placeholder="Ej: el monto de la factura era otro" />
        )}

        {problemaProductos && (
          <p className="text-xs" style={{ color: 'var(--warn, #E8A23F)' }} data-problema-productos>{problemaProductos}</p>
        )}
        {error && <p className="text-xs" style={{ color: '#F2708C' }}>{error}</p>}
        <button onClick={guardar} disabled={busy || !valido}
          className="w-full px-4 py-2.5 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
          style={{ background: 'var(--cta)' }}>
          {busy
            ? (edicion ? 'Guardando…' : 'Registrando…')
            : edicion
              ? 'Guardar cambios'
              : (modoProyeccion ? 'Agregar a la proyección'
                  : hayItems ? (pendiente ? 'Agregar a pendientes y cargar al stock' : 'Registrar pago y cargar al stock')
                  : (pendiente ? 'Agregar a pendientes' : 'Registrar pago'))}
        </button>
      </div>
    </ModalShell>
  )
}
