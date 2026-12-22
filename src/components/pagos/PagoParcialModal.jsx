import { useEffect, useMemo, useState } from 'react'
import { HandCoins } from 'lucide-react'
import { usePagos } from '../../hooks/usePagos'
import { ModalShell, Field, Select, TextArea } from '../finanzas/fields'
import { MEDIOS_PAGO, MEDIO_CANJE, errorDeCanje, fmtFecha, fmtPlata, localDateISO, medioLabel } from '../../lib/finanzas'
import { pareceMiles } from '../../lib/compras'
import { mensajePagoParcial, resumenFactura, validarParcial } from '../../lib/pagoParcial'
import { pagarParcial, pagosDeFactura } from '../../lib/pagoParcialApi'

// Pago parcial de una factura pendiente (SQL 68).
//
// Pedido de administración (21/12): "cargué esta factura y hoy le transferí
// $150.000. No la terminé de pagar. Si la semana que viene quiero darle
// efectivo, quisiera que descuente, y una vez que la saldo, que desaparezca".
//
// Cada pago parcial queda como un pago común (con su medio, su fecha y la caja
// o la cuenta de donde salió) y la factura sigue pendiente por lo que resta.
// Si el importe es todo lo que resta, es el último pago y la factura queda
// pagada. De dónde sale la plata se elige igual que en Registrar pago
// (RegistrarPagoModal): si cambian esas reglas, cambian en los dos.
export default function PagoParcialModal({ factura, onClose, onPagado }) {
  const { turnoAbierto, bancoCuenta, cuentas } = usePagos({ lista: false })
  const f = useMemo(() => resumenFactura(factura), [factura])

  const [monto, setMonto] = useState('')
  const [fecha, setFecha] = useState(localDateISO())
  // Arranca en el medio previsto de la factura, salvo que sea de los que no
  // tienen sentido para una parte (tarjeta de crédito se paga con el resumen).
  const [medio, setMedio] = useState(() => (['efectivo', 'transferencia'].includes(factura?.medio_pago) ? factura.medio_pago : 'transferencia'))
  const [origen, setOrigen] = useState('auto')
  const [cuentaId, setCuentaId] = useState('')
  const [notas, setNotas] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  // Los pagos parciales que ya tiene la factura.
  const [previos, setPrevios] = useState([])
  useEffect(() => {
    let vivo = true
    pagosDeFactura(factura?.id).then(lista => { if (vivo) setPrevios(lista) })
    return () => { vivo = false }
  }, [factura?.id])

  const esEfectivo = medio === 'efectivo'
  const esTransferencia = medio === 'transferencia'
  const esCanje = medio === MEDIO_CANJE

  const origenResuelto = useMemo(() => {
    if (esEfectivo) {
      return ['caja', 'caja_fuerte', 'ninguno'].includes(origen) ? origen : (turnoAbierto ? 'caja' : 'caja_fuerte')
    }
    if (esTransferencia) return ['banco', 'ninguno'].includes(origen) ? origen : 'banco'
    return 'ninguno'
  }, [esEfectivo, esTransferencia, origen, turnoAbierto])

  const cuentasActivas = useMemo(() => (cuentas || []).filter(c => c.activa), [cuentas])
  const hayCuentas = cuentasActivas.length > 0
  const cuentaResuelta = origenResuelto === 'banco' && hayCuentas
    ? (cuentasActivas.some(c => c.id === cuentaId) ? cuentaId : cuentasActivas[0].id)
    : ''
  const nombreCuenta = hayCuentas
    ? (cuentasActivas.find(c => c.id === cuentaResuelta)?.nombre || bancoCuenta)
    : bancoCuenta
  const valorCuenta = origenResuelto === 'banco' ? `banco:${cuentaResuelta}` : 'ninguno'
  const elegirCuenta = (v) => {
    if (v === 'ninguno') { setOrigen('ninguno'); return }
    setOrigen('banco'); setCuentaId(v.startsWith('banco:') ? v.slice(6) : '')
  }
  const elegirMedio = (v) => { setMedio(v); setOrigen('auto') }

  const chequeo = validarParcial({ monto, resta: f.resta })
  const montoEnMiles = pareceMiles(monto)
  const fechaFutura = fecha > localDateISO()
  const valido = chequeo.ok && !fechaFutura && Boolean(fecha)

  const efecto = useMemo(() => {
    if (esEfectivo) {
      if (origenResuelto === 'caja_fuerte') return 'Sale de la CAJA FUERTE: descuenta de su saldo, no toca el arqueo del turno.'
      if (origenResuelto === 'caja') return turnoAbierto
        ? 'Sale de la CAJA DEL DÍA (turno abierto): el arqueo lo descuenta automáticamente.'
        : 'No veo ningún turno de caja abierto. Si guardás así, la base va a rechazar el pago: abrí el turno en Arqueo o elegí otro origen.'
      return 'Efectivo sin origen registrado: no descuenta de la caja ni de la caja fuerte.'
    }
    if (esTransferencia) {
      return origenResuelto === 'banco'
        ? `Sale de ${nombreCuenta}. No afecta el arqueo de la caja.`
        : 'Transferencia sin origen registrado: queda anotada, sin descontar de ninguna cuenta.'
    }
    if (esCanje) return 'Canje: esa parte de la factura se cancela sin plata. No toca ninguna caja ni cuenta y no cuenta como plata que salió.'
    return 'No es efectivo ni transferencia: se registra sin tocar la caja ni la cuenta del banco.'
  }, [esEfectivo, esTransferencia, esCanje, origenResuelto, turnoAbierto, nombreCuenta])

  const guardar = async () => {
    if (!valido) return
    setBusy(true); setError(null)
    try {
      const r = await pagarParcial(factura.id, {
        monto: chequeo.monto, medio_pago: medio, fecha, origen: origenResuelto, cuenta_id: cuentaResuelta, notas,
      })
      onPagado?.(mensajePagoParcial(r), r)
      onClose()
    } catch (err) {
      setError(errorDeCanje(err.message))
      setBusy(false)
    }
  }

  const quien = factura?.proveedor?.razon_social
    || (factura?.empleado ? `${factura.empleado.nombre} ${factura.empleado.apellido || ''}`.trim() : '')

  return (
    <ModalShell title="Pago parcial" icon={HandCoins} onClose={onClose} maxW="max-w-md">
      <div className="p-5 space-y-4" data-pago-parcial>
        {/* La factura: cuánto era, cuánto se pagó y cuánto resta. */}
        <div className="rounded-xl px-3.5 py-3" data-parcial-factura
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
          <p className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {factura?.descripcion}
            {quien && <span className="font-normal" style={{ color: 'var(--text-muted)' }}> · {quien}</span>}
          </p>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Cifra label="Factura" valor={fmtPlata(f.total)} />
            <Cifra label="Ya pagado" valor={fmtPlata(f.pagado)} color="#5FD3A3" />
            <Cifra label="Resta" valor={fmtPlata(f.resta)} color="#E8A23F" />
          </div>
          {previos.length > 0 && (
            <div className="mt-2.5 space-y-0.5 pt-2" style={{ borderTop: '1px solid var(--border)' }} data-parcial-previos>
              {previos.map(p => (
                <p key={p.id} className="flex items-baseline justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span>{fmtFecha(p.fecha)} · {medioLabel(p.medio_pago)}</span>
                  <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>{fmtPlata(p.monto)}</span>
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Cuánto se paga ahora" value={monto} onChange={setMonto} inputMode="decimal" placeholder="0" required />
          <Field label="Fecha del pago" type="date" value={fecha} onChange={setFecha} />
        </div>
        <div className="-mt-2 flex flex-wrap items-baseline justify-between gap-x-3 text-[11px]">
          {chequeo.error ? (
            <p style={{ color: 'var(--warn, #E8A23F)' }} data-eco-monto>{chequeo.error}</p>
          ) : chequeo.ok ? (
            <p style={{ color: 'var(--text-muted)' }} data-eco-monto>
              Se registra por <strong style={{ color: 'var(--text-primary)' }}>{fmtPlata(chequeo.monto)}</strong>
              {montoEnMiles !== null && (
                <span style={{ color: 'var(--warn, #E8A23F)' }}>
                  {' '}· Ojo: un punto solo se lee como decimal. Si son {fmtPlata(montoEnMiles)}, escribilo sin puntos ({montoEnMiles}).
                </span>
              )}
            </p>
          ) : <span />}
          <button type="button" onClick={() => setMonto(String(f.resta))}
            className="font-semibold underline-offset-2 hover:underline" style={{ color: 'var(--accent-lift)' }}>
            Pagar todo lo que resta
          </button>
        </div>
        {fechaFutura && (
          <p className="-mt-2 text-[11px]" style={{ color: 'var(--warn, #E8A23F)' }}>La fecha del pago no puede ser futura.</p>
        )}

        <Select label="Medio de pago" value={medio} onChange={elegirMedio} required
          options={MEDIOS_PAGO.map(m => ({ value: m.id, label: m.id === MEDIO_CANJE ? 'Canje (no sale plata)' : m.label }))} />

        {esEfectivo && (
          <Select label="¿De dónde sale el efectivo?" value={origenResuelto} onChange={setOrigen}
            options={[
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
        {esTransferencia && (hayCuentas
          ? (
            <Select label="¿De qué cuenta sale la transferencia?" value={valorCuenta} onChange={elegirCuenta}
              options={[
                ...cuentasActivas.map(c => ({ value: `banco:${c.id}`, label: c.nombre })),
                { value: 'ninguno', label: 'Otra cuenta / sin registrar origen' },
              ]} />
          ) : (
            <Select label="¿De qué cuenta sale la transferencia?" value={origenResuelto} onChange={setOrigen}
              options={[
                { value: 'banco', label: `${bancoCuenta} (no afecta el arqueo del turno)` },
                { value: 'ninguno', label: 'Otra cuenta / sin registrar origen' },
              ]} />
          )
        )}

        <TextArea label="Notas (opcional)" value={notas} onChange={setNotas} rows={2}
          placeholder="N° de transferencia, a quién se le entregó…" />

        {/* Qué va a pasar, antes de guardar. */}
        <div className="rounded-lg px-3 py-2.5 text-[11px] leading-5" data-parcial-efecto
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--text-secondary)' }}>
          {chequeo.ok && (
            <p className="font-semibold" style={{ color: 'var(--accent-lift)' }}>
              {chequeo.esUltimo
                ? 'Con este pago la factura queda saldada y sale de los pendientes.'
                : `Después de este pago quedan por pagar ${fmtPlata(chequeo.restaDespues)}.`}
            </p>
          )}
          <p>{efecto}</p>
        </div>

        {error && (
          <p className="rounded-lg px-3 py-2 text-xs" role="alert"
            style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy}
            className="rounded-lg px-4 py-2 text-sm font-medium" style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
            Cancelar
          </button>
          <button type="button" onClick={guardar} disabled={!valido || busy}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            style={{ background: 'var(--cta)' }}>
            {busy ? 'Guardando…' : chequeo.ok && chequeo.esUltimo ? 'Registrar el último pago' : 'Registrar pago parcial'}
          </button>
        </div>
      </div>
    </ModalShell>
  )
}

function Cifra({ label, valor, color = 'var(--text-primary)' }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-xmuted)' }}>{label}</p>
      <p className="truncate text-sm font-bold tabular-nums" style={{ color }}>{valor}</p>
    </div>
  )
}
