import { CalendarClock, HandCoins, Lock, Loader2, AlertTriangle, Phone, MapPin, Truck, ShoppingBag } from 'lucide-react'
import { fmtPlata } from '../../lib/finanzas'
import { horaCorta, marcaAdelanto, resumenAdelanto, AVISO_FALTA_SQL } from '../../lib/programados'

const COLOR_MARCA = {
  pago:  { background: 'rgba(95,211,163,0.12)', color: '#5FD3A3' },
  sena:  { background: 'rgba(242,179,92,0.12)', color: '#F2B35C' },
  sobra: { background: 'rgba(227,77,107,0.12)', color: '#F2708C' },
}

function productos(items) {
  const lista = items || []
  const unidades = lista.reduce((s, i) => s + (Number(i.cantidad) || 0), 0)
  return {
    cuenta: `${unidades} ${unidades === 1 ? 'producto' : 'productos'}`,
    detalle: lista.map(i => `${i.cantidad}× ${i.nombre}`).join(' · '),
  }
}

/**
 * Órdenes → Programados: la agenda de los pedidos para llevar y delivery que
 * tienen horario de salida, agrupados por día (SQL 70).
 */
export default function AgendaProgramados({ agenda, onSelect, onCerrar, onAdelanto }) {
  const estado = agenda
  const { grupos, cuantos } = agenda

  const totales = grupos.reduce((s, g) => ({
    total: s.total + g.total, adelantado: s.adelantado + g.adelantado, resta: s.resta + g.resta,
  }), { total: 0, adelantado: 0, resta: 0 })

  if (estado.cargando) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm" style={{ color: 'var(--text-muted)' }}>
        <Loader2 size={16} className="animate-spin" /> Cargando la agenda…
      </div>
    )
  }

  return (
    <div className="p-4 md:p-6 space-y-5" data-agenda>
      {!estado.disponible && (
        <div className="flex items-start gap-2 rounded-xl px-4 py-3 text-xs leading-5" data-agenda-falta-sql
          style={{ background: 'rgba(242,179,92,0.08)', border: '1px solid rgba(242,179,92,0.2)', color: '#F2B35C' }}>
          <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" /> {AVISO_FALTA_SQL}
        </div>
      )}
      {estado.error && (
        <p className="text-xs" style={{ color: '#F2708C' }}>{estado.error}</p>
      )}

      {cuantos === 0 ? (
        <div className="flex flex-col items-center text-center py-14 px-6" data-agenda-vacia>
          <CalendarClock size={30} style={{ color: 'var(--text-xmuted)' }} />
          <p className="mt-3 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>No hay pedidos programados</p>
          <p className="mt-1 text-xs leading-5 max-w-md" style={{ color: 'var(--text-muted)' }}>
            Para cargar uno: «Nuevo pedido» y en «Horario de salida» poné el día y la hora. Si el pedido ya
            está cargado (aunque esté cobrado), abrilo y tocá «Programar».
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs" data-agenda-resumen style={{ color: 'var(--text-muted)' }}>
            <span><strong style={{ color: 'var(--text-primary)' }}>{cuantos}</strong> {cuantos === 1 ? 'pedido con horario' : 'pedidos con horario'}</span>
            <span>Total <strong style={{ color: 'var(--text-primary)' }}>{fmtPlata(totales.total)}</strong></span>
            <span>Ya pagaron <strong style={{ color: '#5FD3A3' }}>{fmtPlata(totales.adelantado)}</strong></span>
            <span>Resta cobrar <strong style={{ color: '#F2B35C' }}>{fmtPlata(totales.resta)}</strong></span>
          </div>

          {grupos.map(g => (
            <section key={g.clave} data-agenda-dia={g.clave}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 mb-2"
                style={{ borderBottom: `1px solid ${g.atrasado ? 'rgba(227,77,107,0.3)' : 'var(--border)'}` }}>
                <h3 className="text-sm font-bold" style={{ color: g.atrasado ? '#F2708C' : g.esHoy ? 'var(--accent-lift)' : 'var(--text-primary)' }}>
                  {g.titulo}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {g.pedidos.length} {g.pedidos.length === 1 ? 'pedido' : 'pedidos'} · {fmtPlata(g.total)}
                  {g.resta > 0 ? ` · resta cobrar ${fmtPlata(g.resta)}` : ' · todo pago'}
                </p>
              </div>

              <div className="space-y-2">
                {g.pedidos.map(p => {
                  const prod = productos(p.pedido_items)
                  const marca = marcaAdelanto(p)
                  const r = resumenAdelanto(p)
                  const delivery = p.canal === 'delivery' && p.cliente_direccion
                  const TipoIcon = p.canal === 'delivery' ? Truck : ShoppingBag
                  return (
                    <div key={p.id} data-agenda-pedido={p.numero ?? p.id}
                      onClick={() => onSelect?.(p)}
                      className="rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center gap-3 cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                      <div className="flex items-center gap-3 md:w-28 flex-shrink-0">
                        <span className="text-lg font-black tabular-nums" style={{ color: 'var(--text-primary)' }}>
                          {horaCorta(p.programado_para)}
                        </span>
                        {g.atrasado && (
                          <span className="text-[10px]" style={{ color: '#F2708C' }}>
                            {new Date(p.programado_para).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {p.cliente_nombre || 'Sin nombre'}
                          <span className="font-mono font-normal text-[11px]" style={{ color: 'var(--text-xmuted)' }}> · #{p.numero ?? String(p.id).slice(-4).toUpperCase()}</span>
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          <span className="inline-flex items-center gap-1"><TipoIcon size={11} /> {p.canal === 'delivery' ? 'Delivery' : 'Para llevar'}{p.origen === 'web' ? ' · web' : ''}</span>
                          {p.cliente_telefono && <span className="inline-flex items-center gap-1"><Phone size={11} /> {p.cliente_telefono}</span>}
                          {delivery && <span className="inline-flex items-center gap-1"><MapPin size={11} /> {p.cliente_direccion}</span>}
                        </p>
                        <p className="mt-1 text-[11px] truncate" style={{ color: 'var(--text-secondary)' }} title={prod.detalle}>
                          {prod.detalle || prod.cuenta}
                        </p>
                        {p.notas && <p className="mt-0.5 text-[11px] italic truncate" style={{ color: '#F2B35C' }}>📝 {p.notas}</p>}
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-3 flex-shrink-0" onClick={e => e.stopPropagation()}>
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{fmtPlata(r.total)}</p>
                          <span data-agenda-marca className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full mt-0.5"
                            style={marca ? COLOR_MARCA[marca.tipo] : { background: 'var(--bg-input)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}
                            title={marca?.detalle || 'Todavía no pagó nada'}>
                            {marca ? marca.texto : 'Sin pagar'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {estado.disponible && r.resta > 0 && (
                            <button type="button" data-agenda-adelanto onClick={() => onAdelanto?.(p)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)', background: 'var(--bg-input)' }}
                              title="Anotar un pago adelantado o una seña">
                              <HandCoins size={12} /> Pagó
                            </button>
                          )}
                          <button type="button" data-agenda-cerrar onClick={() => onCerrar?.(p)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ color: 'var(--accent-lift)', border: '1px solid var(--accent-border)', background: 'var(--accent-soft)' }}
                            title="Cerrar el pedido (recién ahí entra a la caja)">
                            <Lock size={12} /> Cerrar
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}
