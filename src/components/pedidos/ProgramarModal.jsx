import { useEffect, useState } from 'react'
import { X, Loader2, CalendarClock } from 'lucide-react'
import { fmtPlata } from '../../lib/finanzas'
import {
  aCampoFecha, minimoParaProgramar, propuestaParaProgramar, validarProgramacion,
  esParaOtroDia, mensajeProgramado, medioEnPalabras, cuandoCorto,
} from '../../lib/programados'
import { programarPedido } from '../../lib/programadosApi'

/**
 * «Programar»: pasa un pedido para llevar o delivery a otro día (SQL 70).
 * Sirve también para uno que ya está cobrado o cerrado: el cobro pasa a ser
 * pago adelantado y el pedido vuelve a quedar abierto para su día.
 */
export default function ProgramarModal({ open, pedido, onClose }) {
  const [campo, setCampo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return
    setCampo(pedido?.programado_para && esParaOtroDia(pedido)
      ? aCampoFecha(pedido.programado_para)
      : propuestaParaProgramar())
    setBusy(false); setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pedido?.id])

  if (!open || !pedido) return null

  const pagos = pedido.pagos || []
  const cobrado = pagos.reduce((s, p) => s + (Number(p.monto) || 0), 0)
  const medios = [...new Set(pagos.map(p => medioEnPalabras(p.medio_pago)))].join(' + ')
  const cerrado = pedido.estado === 'entregado'
  const yaCobradaSinCaja = pedido.afecta_caja === false
  const v = validarProgramacion(campo)

  const programar = async () => {
    if (!v.ok) { setError(v.error); return }
    setBusy(true); setError(null)
    try {
      const r = await programarPedido(pedido.id, v.iso)
      onClose?.({ changed: true, mensaje: mensajeProgramado(r, v.iso) })
    } catch (e) {
      setError(e.message || 'No se pudo programar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" data-programar-modal>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={busy ? undefined : () => onClose?.()} />
      <div className="relative w-full max-w-md rounded-2xl"
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', boxShadow: '0 32px 64px rgba(0,0,0,0.4)' }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
          <p className="flex items-center gap-2 font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
            <CalendarClock size={16} style={{ color: 'var(--accent-lift)' }} /> Programar para otro día
          </p>
          <button type="button" onClick={() => onClose?.()} disabled={busy} aria-label="Cerrar"
            className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ color: 'var(--text-muted)' }}>
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm" style={{ color: 'var(--text-primary)' }}>
            <strong>{pedido.cliente_nombre || `Pedido #${pedido.numero ?? ''}`}</strong>
            <span style={{ color: 'var(--text-muted)' }}> · {fmtPlata(pedido.total)}</span>
          </p>

          <div>
            <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }} htmlFor="programar-cuando">
              ¿Para qué día y a qué hora?
            </label>
            <input id="programar-cuando" type="datetime-local" value={campo} min={minimoParaProgramar()}
              onChange={e => setCampo(e.target.value)}
              className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm outline-none"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
            {v.ok && (
              <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }} data-programar-eco>
                Queda para el {cuandoCorto(v.iso)}.
              </p>
            )}
          </div>

          <div className="rounded-lg px-3 py-2.5 text-xs leading-5 space-y-1.5" data-programar-efecto
            style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent-lift)' }}>
            <p>Sale de las listas de hoy y queda en Órdenes → Programados. Ese día aparece solo en Órdenes y en Cocina.</p>
            {cobrado > 0 && (
              <p>
                <strong>Ya está cobrado ({fmtPlata(cobrado)} · {medios}).</strong> Ese cobro pasa a ser pago adelantado:
                sale de la caja (o de los cobros sin turno) y vuelve a entrar el día que se cierre el pedido.
              </p>
            )}
            {cobrado === 0 && yaCobradaSinCaja && (
              <p>
                <strong>Estaba cargado como «ya cobrada».</strong> Pasa a pago adelantado por {fmtPlata(pedido.total)}
                {pedido.medio_pago ? ` (${medioEnPalabras(pedido.medio_pago)})` : ''} y entra a la caja el día que se cierre.
              </p>
            )}
            {cerrado && <p>El pedido vuelve a quedar abierto hasta ese día.</p>}
          </div>

          {error && <p className="text-xs" style={{ color: '#F2708C' }} role="alert">{error}</p>}
        </div>

        <div className="flex justify-end gap-3 px-5 py-4" style={{ borderTop: '1px solid var(--border)' }}>
          <button type="button" onClick={() => onClose?.()} disabled={busy}
            className="px-4 py-2 rounded-lg text-sm font-medium" style={{ color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
            Cancelar
          </button>
          <button type="button" onClick={programar} disabled={busy || !v.ok}
            className="flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
            style={{ background: 'var(--cta)', boxShadow: 'var(--cta-shadow)' }}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <CalendarClock size={14} />}
            Programar
          </button>
        </div>
      </div>
    </div>
  )
}
