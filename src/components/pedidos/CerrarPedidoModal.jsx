import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Banknote,
  Ban,
  CheckCircle2,
  CreditCard,
  FileText,
  Handshake,
  Loader2,
  Lock,
  Printer,
  Receipt,
  Send,
  X,
} from 'lucide-react'
import { useFacturacion } from '../../hooks/useFacturacion'
import { getAuthorizedComprobante } from '../../lib/fiscal'
import { formatMoney } from '../../lib/printing'
import SplitPagoLines, { nuevaLinea, lineasValidas, lineasAPagos, resumenMedios } from './SplitPagoLines'
import ElegirComprobante from '../caja/ElegirComprobante'
import { comprobanteInicial, opcionesFactura, validarComprobante } from '../../lib/comprobante'
import CuentaCorrienteCobro from './CuentaCorrienteCobro'
import { useCuentasCobro } from '../../hooks/useCuentasCobro'
import {
  COLOR_CUENTA_CORRIENTE, LABEL_CUENTA_CORRIENTE, MEDIO_CUENTA_CORRIENTE,
  cuentaTieneDatosFiscales, cuentaUsable, facturaDesdeCuenta,
} from '../../lib/cuentasCorrientes'
import { validarCobroCuentaCorriente } from '../../lib/cuentasCorrientesApi'
import { resumenAdelanto, avisoAlCerrar } from '../../lib/programados'

const MEDIOS_PAGO = [
  { id: 'efectivo',         label: 'Efectivo',          icon: Banknote,   color: '#5FD3A3' },
  { id: 'tarjeta_credito',  label: 'Tarjeta credito',   icon: CreditCard, color: '#E8A23F' },
  { id: 'tarjeta_debito',   label: 'Tarjeta debito',    icon: CreditCard, color: '#a78bfa' },
  { id: 'transferencia',    label: 'Transferencia',     icon: Send,       color: '#8FB2F2' },
  { id: 'sin_pago',         label: 'Sin pago',          icon: Ban,        color: '#94a3b8' },
]
// Canjes: solo se ofrece si hay cuentas corrientes activas. No entra al arqueo.
const MEDIO_CC = { id: MEDIO_CUENTA_CORRIENTE, label: LABEL_CUENTA_CORRIENTE, icon: Handshake, color: COLOR_CUENTA_CORRIENTE }

const TICKET_OPTIONS = [
  { id: 'fiscal', label: 'Ticket fiscal', icon: Receipt },
  { id: 'no_fiscal', label: 'Ticket no fiscal', icon: FileText },
  { id: 'no_imprimir', label: 'No imprimir', icon: Printer },
]

const TARJETAS = new Set(['tarjeta_credito', 'tarjeta_debito'])

export default function CerrarPedidoModal({ open, pedido, onClose, onCerrarPedido, title = 'Cerrar pedido' }) {
  const {
    config,
    arcaReady,
    facturarEImprimir,
    imprimirTicket,
    imprimirTicketNoFiscal,
    registrarPago,
  } = useFacturacion()

  const [medio, setMedio] = useState('efectivo')
  const [ticket, setTicket] = useState('no_fiscal')
  const [nroOp, setNroOp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [dividir, setDividir] = useState(false)
  const [lineas, setLineas] = useState([])
  const [factura, setFactura] = useState(comprobanteInicial())
  const cuentasCC = useCuentasCobro(open)
  const [cuentaCcId, setCuentaCcId] = useState(null)
  const [nroOpCc, setNroOpCc] = useState('')

  const comprobanteAutorizado = useMemo(
    () => (pedido ? getAuthorizedComprobante(pedido) : null),
    [pedido],
  )

  useEffect(() => {
    if (!open) return
    setMedio('efectivo')
    setTicket('no_fiscal')
    setNroOp('')
    setCuentaCcId(null)
    setNroOpCc('')
    setLoading(false)
    setError(null)
    setDividir(false)
    // Con pago adelantado se cobra solo lo que resta.
    const previo = resumenAdelanto(pedido)
    setLineas([nuevaLinea('efectivo', Math.round(previo.adelantado > 0 ? previo.resta : Number(pedido?.total || 0)))])
    setFactura(comprobanteInicial(pedido))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pedido?.id, pedido?.total, pedido?.adelantos?.length])

  // Cuenta a la que se le factura: la elegida como único medio o la primera
  // línea a cuenta corriente del pago dividido.
  const cuentaFacturaId = dividir
    ? (lineas.find(l => l.medio === MEDIO_CUENTA_CORRIENTE && l.cuentaId)?.cuentaId || null)
    : (medio === MEDIO_CUENTA_CORRIENTE ? cuentaCcId : null)
  const cuentaFactura = cuentasCC.find(c => c.id === cuentaFacturaId) || null
  const permiteFacturaA = Boolean(config?.permite_factura_a)

  // Con datos fiscales en la cuenta se precarga la Factura A a su nombre (se
  // puede volver a B). Al dejar la cuenta, vuelve el comprobante del pedido.
  useEffect(() => {
    if (!open) return
    if (cuentaFactura && permiteFacturaA && cuentaTieneDatosFiscales(cuentaFactura)) {
      setFactura(facturaDesdeCuenta(cuentaFactura))
    } else if (!cuentaFactura) {
      setFactura(prev => (prev.autoCuenta ? comprobanteInicial(pedido) : prev))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cuentaFactura?.id, permiteFacturaA])

  if (!open || !pedido) return null

  // Pago adelantado (SQL 70): la base lo suma sola a la caja cuando el pedido
  // se cierra. Acá se cobra LO QUE RESTA; si no resta nada, no se cobra nada.
  const adel = resumenAdelanto(pedido)
  const hayAdelanto = adel.adelantado > 0
  const aCobrar = hayAdelanto ? adel.resta : Number(pedido.total || 0)
  const soloAdelanto = hayAdelanto && aCobrar <= 0
  const sobraAdelanto = adel.sobra > 0

  const mediosPago = cuentasCC.length > 0
    ? [...MEDIOS_PAGO.filter(m => m.id !== 'sin_pago'), MEDIO_CC, ...MEDIOS_PAGO.filter(m => m.id === 'sin_pago')]
    : MEDIOS_PAGO
  const esCuentaCorriente = medio === MEDIO_CUENTA_CORRIENTE
  const cuentaCc = cuentasCC.find(c => c.id === cuentaCcId) || null
  const cuentaCcOk = !esCuentaCorriente
    || (cuentaUsable(cuentaCc) && aCobrar <= Number(cuentaCc.saldo || 0) + 1)

  const needsNroOp = TARJETAS.has(medio)
  const nroOpOk = needsNroOp ? String(nroOp).trim().length > 0 : true
  const fiscalDisponible = Boolean(arcaReady || comprobanteAutorizado)
  const pagoOk = soloAdelanto
    ? true
    : dividir ? lineasValidas(lineas, aCobrar, cuentasCC) : (nroOpOk && cuentaCcOk)
  const canSubmit = !loading && pagoOk && !sobraAdelanto && (ticket !== 'fiscal' || fiscalDisponible)
  // Lo que dice el ticket: con adelanto, cada pago con su importe.
  const lineasResto = soloAdelanto
    ? []
    : dividir ? lineas : (medio !== 'sin_pago' ? [{ medio, monto: Math.round(aCobrar) }] : [])
  const medioTicket = hayAdelanto
    ? resumenMedios([...adel.lineas.map(a => ({ medio: a.medio_pago, monto: Math.round(Number(a.monto) || 0) })), ...lineasResto])
    : (dividir ? resumenMedios(lineas) : medio)
  // Lo que se va a registrar en `pagos` (null = "Sin pago": no registra nada).
  // El adelanto no va acá: lo suma la base al cerrar.
  const pagosPlaneados = soloAdelanto
    ? null
    : dividir
    ? lineasAPagos(lineas)
    : (medio !== 'sin_pago'
        ? [{
            medio_pago: medio,
            monto: aCobrar,
            numero_operacion: needsNroOp ? nroOp.trim() : (esCuentaCorriente ? (nroOpCc.trim() || null) : null),
            ...(esCuentaCorriente ? { cuenta_corriente_id: cuentaCcId } : {}),
          }]
        : null)

  const submit = async () => {
    if (sobraAdelanto) { setError(avisoAlCerrar(pedido)); return }
    if (!pagoOk) {
      setError(dividir
        ? 'El total dividido tiene que coincidir con el monto a cobrar (y lo que va a cuenta corriente no puede superar su saldo).'
        : esCuentaCorriente
          ? 'Elegi la cuenta corriente. Si el saldo no alcanza, cobra la diferencia con otro medio.'
          : 'Ingresa el numero de operacion del posnet.')
      return
    }
    if (ticket === 'fiscal' && !fiscalDisponible) {
      setError('ARCA no esta configurado para emitir ticket fiscal.')
      return
    }
    if (ticket === 'fiscal' && !comprobanteAutorizado) {
      const errFactura = validarComprobante(factura)
      if (errFactura) { setError(errFactura); return }
    }

    setLoading(true)
    setError(null)
    try {
      // Cuenta corriente: saldo al momento, ANTES de imprimir o facturar.
      const problemaCuenta = await validarCobroCuentaCorriente(pedido.id, pagosPlaneados || [])
      if (problemaCuenta) { setError(problemaCuenta); return }

      let comprobanteUsado = comprobanteAutorizado

      if (ticket === 'fiscal') {
        if (comprobanteAutorizado) {
          await imprimirTicket(pedido, comprobanteAutorizado, medioTicket)
        } else {
          comprobanteUsado = await facturarEImprimir(pedido, { ...opcionesFactura(factura), medio_pago: medioTicket })
        }
      } else if (ticket === 'no_fiscal') {
        await imprimirTicketNoFiscal(pedido, medioTicket)
      }

      if (pagosPlaneados) {
        await registrarPago({
          pedido,
          comprobante: comprobanteUsado,
          pagos: pagosPlaneados,
        })
      }

      const err = await onCerrarPedido?.(pedido.id)
      if (err) {
        setError(err.message || 'El pago se registro, pero no se pudo cerrar el pedido.')
        return
      }

      onClose?.({ closed: true })
    } catch (e) {
      setError(e.message || 'No se pudo cerrar el pedido.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={loading ? undefined : () => onClose?.()} />

      <div
        className="relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl"
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', boxShadow: '0 32px 64px rgba(0,0,0,0.4)' }}
      >
        <header className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
          <div>
            <p className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</p>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }} data-cerrar-total>
              Total ${formatMoney(pedido.total || 0)}
              {hayAdelanto && !sobraAdelanto && (soloAdelanto ? ' · ya pagado' : ` · resta cobrar $${formatMoney(aCobrar)}`)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose?.()}
            disabled={loading}
            className="flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-50"
            style={{ color: 'var(--text-muted)' }}
          >
            <X size={16} />
          </button>
        </header>

        <div className="space-y-4 overflow-y-auto p-5">
          {comprobanteAutorizado && (
            <div
              className="flex items-start gap-2 rounded-lg p-3 text-xs"
              style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent-lift)' }}
            >
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
              <span>Ya tiene factura autorizada. Si elegis fiscal, se reimprime.</span>
            </div>
          )}

          {hayAdelanto && (
            <div data-cerrar-adelanto
              className="flex items-start gap-2 rounded-lg p-3 text-xs leading-5"
              style={sobraAdelanto
                ? { background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.2)', color: '#F2708C' }
                : { background: 'rgba(95,211,163,0.08)', border: '1px solid rgba(95,211,163,0.18)', color: '#5FD3A3' }}
            >
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
              <span>{avisoAlCerrar(pedido)}</span>
            </div>
          )}

          <section style={soloAdelanto || sobraAdelanto ? { display: 'none' } : undefined}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>
                {hayAdelanto ? `Lo que resta ($${formatMoney(aCobrar)}), ¿con qué lo paga?` : 'Medio de pago'}
              </p>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer" style={{ color: dividir ? 'var(--accent-lift)' : 'var(--text-muted)' }}>
                <input type="checkbox" checked={dividir} onChange={e => { setDividir(e.target.checked); setError(null) }} disabled={loading} className="h-3.5 w-3.5 accent-[var(--accent)]" />
                Dividir pago
              </label>
            </div>

            {dividir ? (
              <SplitPagoLines total={aCobrar} lineas={lineas} setLineas={setLineas} cuentas={cuentasCC} />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {mediosPago.map(opt => {
                    const Icon = opt.icon
                    const active = medio === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => { setMedio(opt.id); setError(null) }}
                        disabled={loading}
                        className="flex items-center gap-2 rounded-lg px-3 py-3 text-left transition-colors disabled:opacity-50"
                        style={active
                          ? { background: 'var(--accent-soft)', border: `1px solid ${opt.color}`, color: opt.color }
                          : { background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
                      >
                        <Icon size={16} style={{ color: opt.color }} />
                        <span className="text-xs font-semibold">{opt.label}</span>
                      </button>
                    )
                  })}
                </div>

                {medio === 'sin_pago' && (
                  <p className="mt-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                    Cierra el pedido sin sumar importes al arqueo.
                  </p>
                )}

                {needsNroOp && (
                  <label className="mt-3 block">
                    <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>
                      Nro. operacion
                    </span>
                    <input
                      inputMode="numeric"
                      autoFocus
                      value={nroOp}
                      onChange={e => setNroOp(e.target.value)}
                      placeholder="Ej: 0123456789"
                      className="mt-1 w-full rounded-lg px-3 py-2 text-sm outline-none"
                      style={{
                        background: 'var(--bg-input)',
                        border: `1px solid ${nroOpOk ? 'var(--border)' : '#F2708C'}`,
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>
                )}

                {esCuentaCorriente && (
                  <CuentaCorrienteCobro
                    cuentas={cuentasCC}
                    cuentaId={cuentaCcId}
                    setCuentaId={id => { setCuentaCcId(id); setError(null) }}
                    nroOp={nroOpCc}
                    setNroOp={setNroOpCc}
                    total={aCobrar}
                    disabled={loading}
                    onDividir={cuenta => {
                      const total = Math.round(aCobrar)
                      const aCuenta = Math.floor(Number(cuenta.saldo || 0))
                      setLineas([
                        nuevaLinea(MEDIO_CUENTA_CORRIENTE, aCuenta, { cuentaId: cuenta.id, nroOp: nroOpCc }),
                        nuevaLinea('efectivo', total - aCuenta),
                      ])
                      setDividir(true)
                      setError(null)
                    }}
                  />
                )}
              </>
            )}
          </section>

          <section>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>
              Ticket
            </p>
            <div className="space-y-2">
              {TICKET_OPTIONS.map(opt => {
                const Icon = opt.icon
                const active = ticket === opt.id
                const disabled = loading || (opt.id === 'fiscal' && !fiscalDisponible)
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setTicket(opt.id); setError(null) }}
                    disabled={disabled}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-colors disabled:opacity-40"
                    style={active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                      : { background: 'var(--bg-input)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
                  >
                    <Icon size={15} />
                    <span className="text-sm font-semibold">{opt.label}</span>
                  </button>
                )
              })}
            </div>
            {ticket === 'fiscal' && !comprobanteAutorizado && fiscalDisponible && (
              <div className="mt-3">
                <ElegirComprobante
                  value={factura}
                  onChange={f => { setFactura(f); setError(null) }}
                  permiteFacturaA={permiteFacturaA}
                  disabled={loading}
                />
              </div>
            )}
          </section>

          {error && (
            <div
              className="flex items-start gap-2 rounded-lg px-3 py-2 text-xs"
              style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}
            >
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              {error}
            </div>
          )}
        </div>

        <footer className="p-5 pt-0">
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-all disabled:opacity-45"
            style={{ background: 'var(--cta)' }}
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
            Cerrar pedido
          </button>
        </footer>
      </div>
    </div>
  )
}
