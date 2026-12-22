import { useEffect, useState } from 'react'
import { X, Loader2, HandCoins, Trash2 } from 'lucide-react'
import { fmtPlata } from '../../lib/finanzas'
import {
  MEDIOS_ADELANTO, resumenAdelanto, validarAdelanto, medioEnPalabras, cuandoCorto,
} from '../../lib/programados'
import { registrarAdelanto, anularAdelanto } from '../../lib/programadosApi'

const hoyISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const diaMes = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')

/**
 * Pago adelantado de un pedido que todavía no se cerró (SQL 70). No es un
 * cobro: no entra a la caja hasta que el pedido se cierre. Muestra lo que ya
 * adelantó (se puede anular) y deja anotar otro pago.
 */
export default function AdelantoModal({ open, pedido, onClose }) {
  const [monto, setMonto] = useState('')
  const [medio, setMedio] = useState('transferencia')
  const [nroOp, setNroOp] = useState('')
  const [fecha, setFecha] = useState(hoyISO())
  const [notas, setNotas] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  // Lo que se va anotando o anulando sin cerrar el modal.
  const [lineas, setLineas] = useState([])
  const [cambio, setCambio] = useState(false)

  useEffect(() => {
    if (!open) return
    setLineas((pedido?.adelantos || []).filter(a => !a.anulado_at))
    setMonto(''); setMedio('transferencia'); setNroOp(''); setFecha(hoyISO()); setNotas('')
    setBusy(null); setError(null); setCambio(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pedido?.id])

  if (!open || !pedido) return null

  const r = resumenAdelanto({ total: pedido.total, adelantos: lineas })
  const cerrar = () => onClose?.({ changed: cambio })

  const anotar = async () => {
    const v = validarAdelanto({ monto: monto === '' ? r.resta : monto, medio, nroOp, resta: r.resta })
    if (!v.ok) { setError(v.error); return }
    setBusy('anotar'); setError(null)
    try {
      const res = await registrarAdelanto({ pedidoId: pedido.id, monto: v.monto, medio, nroOp, notas, recibidoEl: fecha })
      onClose?.({
        changed: true,
        mensaje: Number(res?.resta) > 0
          ? `Seña anotada: ${fmtPlata(v.monto)}. Resta cobrar ${fmtPlata(res.resta)}. No entra a la caja hasta que se cierre el pedido.`
          : `Pago adelantado anotado: ${fmtPlata(v.monto)}. El pedido quedó pago; entra a la caja el día que se cierre.`,
      })
    } catch (e) {
      setError(e.message || 'No se pudo anotar el pago.')
    } finally {
      setBusy(null)
    }
  }

  const anular = async (a) => {
    setBusy(a.id); setError(null)
    try {
      await anularAdelanto(a.id)
      setLineas(prev => prev.filter(x => x.id !== a.id))
      setCambio(true)
    } catch (e) {
      setError(e.message || 'No se pudo anular.')
    } finally {
      setBusy(null)
    }
  }

  const campo = { background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" data-adelanto-modal>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={busy ? undefined : cerrar} />
      <div className="relative w-full max-w-md rounded-2xl flex flex-col max-h-[92vh]"
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', boxShadow: '0 32px 64px rgba(0,0,0,0.4)' }}>
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
          <p className="flex items-center gap-2 font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
            <HandCoins size={16} style={{ color: 'var(--accent-lift)' }} /> Pago adelantado
          </p>
          <button type="button" onClick={cerrar} disabled={Boolean(busy)} aria-label="Cerrar"
            className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ color: 'var(--text-muted)' }}>
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="rounded-xl p-3" style={{ background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
            <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {pedido.cliente_nombre || `Pedido #${pedido.numero ?? ''}`}
              {pedido.programado_para && (
                <span className="font-normal" style={{ color: 'var(--text-muted)' }}> · {cuandoCorto(pedido.programado_para)}</span>
              )}
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center" data-adelanto-numeros>
              {[['Pedido', r.total, 'var(--text-primary)'], ['Ya adelantó', r.adelantado, '#5FD3A3'], ['Resta', r.resta, '#F2B35C']].map(([t, v, c]) => (
                <div key={t}>
                  <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>{t}</p>
                  <p className="text-sm font-bold tabular-nums" style={{ color: c }}>{fmtPlata(v)}</p>
                </div>
              ))}
            </div>
          </div>

          {lineas.length > 0 && (
            <div className="space-y-1.5" data-adelanto-lista>
              {lineas.map(a => (
                <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs"
                  style={{ background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{fmtPlata(a.monto)}</strong>
                    {' · '}{medioEnPalabras(a.medio_pago)}{' · pagó el '}{diaMes(a.recibido_el)}
                    {a.notas ? ` · ${a.notas}` : ''}
                  </span>
                  <button type="button" onClick={() => anular(a)} disabled={Boolean(busy)} title="Anular este pago adelantado"
                    className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 hover:bg-[var(--bg-hover)]"
                    style={{ color: '#F2708C' }}>
                    {busy === a.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                  </button>
                </div>
              ))}
            </div>
          )}

          {r.resta > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }} htmlFor="adelanto-monto">Cuánto pagó</label>
                  <input id="adelanto-monto" type="text" inputMode="decimal" autoFocus
                    value={monto} onChange={e => setMonto(e.target.value)}
                    placeholder={String(Math.round(r.resta))}
                    className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={campo} />
                  <p className="mt-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>Vacío = todo lo que resta ({fmtPlata(r.resta)}).</p>
                </div>
                <div>
                  <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }} htmlFor="adelanto-fecha">Qué día pagó</label>
                  <input id="adelanto-fecha" type="date" value={fecha} max={hoyISO()} onChange={e => setFecha(e.target.value)}
                    className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={campo} />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }} htmlFor="adelanto-medio">Con qué pagó</label>
                <select id="adelanto-medio" value={medio} onChange={e => setMedio(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={campo}>
                  {MEDIOS_ADELANTO.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>
              {medio.startsWith('tarjeta') && (
                <div>
                  <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }} htmlFor="adelanto-nro">N° de operación del posnet</label>
                  <input id="adelanto-nro" type="text" value={nroOp} onChange={e => setNroOp(e.target.value)}
                    className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={campo} />
                </div>
              )}
              <div>
                <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }} htmlFor="adelanto-notas">Notas (opcional)</label>
                <input id="adelanto-notas" type="text" value={notas} onChange={e => setNotas(e.target.value)}
                  placeholder="Ej: transferencia a Galicia, comprobante por WhatsApp"
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm outline-none" style={campo} />
              </div>
            </div>
          ) : (
            <p className="text-xs leading-5 rounded-lg px-3 py-2.5" data-adelanto-pago
              style={{ background: 'rgba(95,211,163,0.08)', border: '1px solid rgba(95,211,163,0.18)', color: '#5FD3A3' }}>
              El pedido ya está pago por adelantado.
            </p>
          )}

          <p className="text-[11px] leading-4" style={{ color: 'var(--text-muted)' }}>
            Un pago adelantado no entra a la caja ni al arqueo de hoy. Entra solo, como un cobro más, el día que se cierre el pedido.
          </p>
          {error && <p className="text-xs" style={{ color: '#F2708C' }} role="alert">{error}</p>}
        </div>

        <div className="flex justify-end gap-3 px-5 py-4" style={{ borderTop: '1px solid var(--border)' }}>
          <button type="button" onClick={cerrar} disabled={Boolean(busy)}
            className="px-4 py-2 rounded-lg text-sm font-medium" style={{ color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
            {r.resta > 0 ? 'Cancelar' : 'Listo'}
          </button>
          {r.resta > 0 && (
            <button type="button" onClick={anotar} disabled={Boolean(busy)}
              className="flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
              style={{ background: 'var(--cta)', boxShadow: 'var(--cta-shadow)' }}>
              {busy === 'anotar' ? <Loader2 size={14} className="animate-spin" /> : <HandCoins size={14} />}
              Anotar pago adelantado
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
