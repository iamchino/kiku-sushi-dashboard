import { useEffect, useMemo, useState } from 'react'
import { Wallet, Plus, AlertTriangle, Link2, Clock, CheckCircle2, Pencil, Trash2, History, Search, X, Package, FileText, Repeat, Receipt, HandCoins } from 'lucide-react'
import { usePagos } from '../../hooks/usePagos'
import RegistrarPagoModal from '../pagos/RegistrarPagoModal'
import HistorialPago from '../pagos/HistorialPago'
import ConfirmDelete from '../finanzas/ConfirmDelete'
import { CATEGORIAS, fmtMoney, fmtPlata, fmtFecha, catLabel, catColor, medioLabel, localDateISO, esCanje, totalCanjes } from '../../lib/finanzas'
import { normalizeSearch } from '../../utils/normalize'
import { contarItemsDePagos } from '../../lib/comprasApi'
import { gastosFijosDisponibles } from '../../lib/gastosFijosApi'
import GastosFijosModal from '../pagos/GastosFijosModal'
import { etiquetaAlicuota } from '../../lib/ivaCompras'
import PagoParcialModal from '../pagos/PagoParcialModal'
import { admiteParcial, esPagoParcial, marcaParcial, tieneParciales } from '../../lib/pagoParcial'

// Pagos centralizados: TODOS los egresos del negocio se registran acá, con la
// caja abierta o cerrada. Un pago es un egreso — Finanzas lo ve al instante.
// El formulario vive en RegistrarPagoModal, compartido con el arqueo y Finanzas.

const RANGOS = [
  { id: 'hoy',    label: 'Hoy' },
  { id: 'semana', label: 'Últ. 7 días' },
  { id: 'mes',    label: 'Últ. 30 días' },
  { id: 'todo',   label: 'Todo' },
  { id: 'custom', label: 'Custom' },
]

function diasAtras(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return localDateISO(d)
}

function calcularRango(rango, desdeCustom, hastaCustom) {
  if (rango === 'hoy')    return { desde: localDateISO(), hasta: localDateISO() }
  if (rango === 'semana') return { desde: diasAtras(6), hasta: localDateISO() }
  if (rango === 'mes')    return { desde: diasAtras(29), hasta: localDateISO() }
  if (rango === 'custom') return { desde: desdeCustom || null, hasta: hastaCustom || null }
  return { desde: null, hasta: null }
}

// `onCambio`: avisa a la pantalla que lo contiene cada vez que un pago se
// registra, se corrige o se anula (Caja lo usa para refrescar los Totales).
export default function PagosPanel({ onCambio = null }) {
  const [rango, setRango] = useState('mes')
  const [desdeCustom, setDesdeCustom] = useState('')
  const [hastaCustom, setHastaCustom] = useState('')
  const [categoria, setCategoria] = useState('todas')
  const [estado, setEstado] = useState('todos')
  const [busqueda, setBusqueda] = useState('')

  const { desde, hasta } = useMemo(
    () => calcularRango(rango, desdeCustom, hastaCustom),
    [rango, desdeCustom, hastaCustom],
  )

  const { pagos: pagosDelFiltro, turnoAbierto, loading, error, recargar, anularPago } = usePagos({ desde, hasta, categoria, estado })

  // Lupa: busca por descripción, proveedor, empleado, categoría, medio, número
  // de comprobante, notas o monto. Sin acentos y por palabras ("carn efec" →
  // carnicería en efectivo; "0003-1234" → la factura con ese número).
  const pagos = useMemo(() => {
    const palabras = normalizeSearch(busqueda).split(/\s+/).filter(Boolean)
    if (palabras.length === 0) return pagosDelFiltro
    return pagosDelFiltro.filter(p => {
      const texto = normalizeSearch([
        p.descripcion, p.proveedor?.razon_social, p.empleado?.nombre, p.empleado?.apellido,
        catLabel(p.categoria), medioLabel(p.medio_pago), p.comprobante_nro, p.notas, String(p.monto ?? ''), fmtMoney(p.monto || 0),
      ].filter(Boolean).join(' '))
      return palabras.every(w => texto.includes(w))
    })
  }, [pagosDelFiltro, busqueda])
  const [modal, setModal] = useState(false)      // false | true (alta) | fila (edición)
  const [aviso, setAviso] = useState(null)
  const [anulando, setAnulando] = useState(null)
  const [verHistorial, setVerHistorial] = useState(null)
  // Pago parcial (SQL 68): la factura pendiente a la que se le está pagando una parte.
  const [parcial, setParcial] = useState(null)
  // Gastos fijos (SQL 60): el botón aparece solo si la base los tiene.
  const [fijos, setFijos] = useState(false)
  const [verFijos, setVerFijos] = useState(false)
  useEffect(() => {
    let vivo = true
    gastosFijosDisponibles().then(ok => { if (vivo) setFijos(ok) }).catch(() => {})
    return () => { vivo = false }
  }, [])

  // Qué pagos metieron mercadería al stock (boleta con productos, SQL 56).
  // Es un adorno de la lista: si la base no lo tiene, queda vacío.
  const [itemsPorPago, setItemsPorPago] = useState(() => new Map())
  useEffect(() => {
    let vivo = true
    contarItemsDePagos(pagosDelFiltro.map(p => p.id)).then(m => { if (vivo) setItemsPorPago(m) })
    return () => { vivo = false }
  }, [pagosDelFiltro])

  // "Total pagado" es plata: lo cancelado con canje se informa al lado.
  const total = useMemo(
    () => pagos.filter(p => p.estado === 'pagado' && !esCanje(p)).reduce((acc, p) => acc + Number(p.monto || 0), 0),
    [pagos],
  )
  const canjes = useMemo(() => totalCanjes(pagos), [pagos])

  const chipStyle = (activo) => activo
    ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
    : { background: 'var(--bg-input)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }

  const selectStyle = { background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }

  return (
    <section className="rounded-2xl p-5 space-y-4"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)' }}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2.5">
          <Wallet size={16} style={{ color: 'var(--accent-lift)' }} />
          <div>
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Pagos</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Todos los egresos del negocio se registran acá — sueldos, proveedores, servicios.
              {turnoAbierto
                ? ' Hay turno abierto: los pagos en efectivo pueden salir de la caja del día.'
                : ' La caja está cerrada: los pagos se registran igual, sin turno.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {fijos && (
            <button onClick={() => { setAviso(null); setVerFijos(true) }}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
              <Repeat size={14} /> Gastos fijos
            </button>
          )}
          <button onClick={() => { setAviso(null); setModal(true) }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white"
            style={{ background: 'var(--cta)' }}>
            <Plus size={14} /> Registrar pago
          </button>
        </div>
      </div>

      {/* Filtros: fecha + categoría + estado */}
      <div className="flex flex-wrap items-end gap-2">
        {RANGOS.map(r => (
          <button key={r.id} onClick={() => setRango(r.id)}
            className="rounded-lg px-3 py-2 text-xs font-semibold transition-colors"
            style={chipStyle(rango === r.id)}>
            {r.label}
          </button>
        ))}
        {rango === 'custom' && (
          <>
            <input type="date" value={desdeCustom} onChange={e => setDesdeCustom(e.target.value)}
              className="rounded-lg px-3 py-2 text-xs outline-none" style={selectStyle} />
            <input type="date" value={hastaCustom} onChange={e => setHastaCustom(e.target.value)}
              className="rounded-lg px-3 py-2 text-xs outline-none" style={selectStyle} />
          </>
        )}
        <select value={categoria} onChange={e => setCategoria(e.target.value)}
          className="rounded-lg px-3 py-2 text-xs outline-none" style={selectStyle}>
          <option value="todas">Todas las categorías</option>
          {CATEGORIAS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select value={estado} onChange={e => setEstado(e.target.value)}
          className="rounded-lg px-3 py-2 text-xs outline-none" style={selectStyle}>
          <option value="todos">Pagados y pendientes</option>
          <option value="pagado">Solo pagados</option>
          <option value="pendiente">Solo pendientes</option>
        </select>
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-xmuted)' }} />
          <input
            value={busqueda} onChange={e => setBusqueda(e.target.value)}
            placeholder="Buscar pago (proveedor, N° de factura, monto…)"
            aria-label="Buscar pago"
            className="w-full rounded-lg pl-8 pr-8 py-2 text-xs outline-none"
            style={{ ...selectStyle, color: 'var(--text-primary)' }}
          />
          {busqueda && (
            <button type="button" onClick={() => setBusqueda('')} aria-label="Limpiar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded flex items-center justify-center"
              style={{ color: 'var(--text-xmuted)' }}>
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm"
          style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
          <AlertTriangle size={14} /> {error}
        </div>
      )}
      {aviso && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm"
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent-lift)' }}>
          <CheckCircle2 size={14} /> {aviso}
        </div>
      )}

      {/* Pagos del filtro, con todo el detalle a la vista */}
      {loading ? (
        <div className="space-y-2">{[1, 2, 3].map(i => <div key={i} className="skeleton h-12 rounded-xl" />)}</div>
      ) : pagos.length === 0 ? (
        <p className="text-xs py-2" style={{ color: 'var(--text-xmuted)' }}>
          {busqueda ? `Ningún pago coincide con "${busqueda}" en este período.` : 'No hay pagos con estos filtros.'}
        </p>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {pagos.length} pago{pagos.length !== 1 ? 's' : ''}{busqueda && pagos.length !== pagosDelFiltro.length ? ` de ${pagosDelFiltro.length}` : ''}
            </span>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Total pagado: <strong style={{ color: 'var(--text-primary)' }}>{fmtMoney(total)}</strong>
              {canjes.cantidad > 0 && (
                <span data-total-canje title="Facturas canceladas con canje: quedan pagadas, pero no salió plata">
                  {' '}· con canje: <strong style={{ color: 'var(--text-secondary)' }}>{fmtMoney(canjes.total)}</strong>
                </span>
              )}
            </span>
          </div>
          <div className="space-y-1.5">
            {pagos.map(p => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 flex-wrap"
                style={{ background: 'var(--bg-app)', border: '1px solid var(--border-card)' }}>
                <div className="min-w-0">
                  <p className="text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                    {p.descripcion}
                    {p.proveedor?.razon_social && <span style={{ color: 'var(--text-muted)' }}> · {p.proveedor.razon_social}</span>}
                    {p.empleado && <span style={{ color: 'var(--text-muted)' }}> · {p.empleado.nombre} {p.empleado.apellido || ''}</span>}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap text-[10px]">
                    <span className="font-semibold px-1.5 py-0.5 rounded-full"
                      style={{ background: `${catColor(p.categoria)}22`, color: catColor(p.categoria) }}>
                      {catLabel(p.categoria)}
                    </span>
                    <span style={{ color: 'var(--text-xmuted)' }}>{fmtFecha(p.fecha)} · {medioLabel(p.medio_pago)}</span>
                    {/* El número de la factura o del recibo, a la vista: antes
                        había que abrir el lápiz para saber cuál era. */}
                    {String(p.comprobante_nro || '').trim() && (
                      <span data-comprobante className="flex items-center gap-1 font-semibold" style={{ color: 'var(--text-secondary)' }}
                        title="Número de factura o recibo">
                        <FileText size={10} /> Comp. {String(p.comprobante_nro).trim()}
                      </span>
                    )}
                    {p.estado === 'pendiente' && (
                      <span className="flex items-center gap-1" style={{ color: '#E8A23F' }}>
                        <Clock size={10} /> pendiente{p.medio_pago === 'tarjeta_credito'
                          ? ' · en la tarjeta, se paga con el resumen'
                          : p.vencimiento ? ` · vence ${fmtFecha(p.vencimiento)}` : ''}
                      </span>
                    )}
                    {marcaParcial(p) && (
                      <span data-parcial-chip={marcaParcial(p).tipo} className="flex items-center gap-1 font-semibold"
                        style={{ color: marcaParcial(p).tipo === 'resta' ? '#5FD3A3' : 'var(--text-secondary)' }}
                        title={marcaParcial(p).titulo}>
                        <HandCoins size={10} /> {marcaParcial(p).texto}
                      </span>
                    )}
                    {p.iva_credito !== null && p.iva_credito !== undefined && (
                      <span data-iva-chip className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}
                        title={`${etiquetaAlicuota(p.iva_alicuota)} · crédito fiscal${p.factura_fecha ? ` · factura del ${fmtFecha(p.factura_fecha)}` : ''}`}>
                        <Receipt size={10} /> IVA {fmtPlata(p.iva_credito)}
                      </span>
                    )}
                    {p.gasto_fijo_id && (
                      <span data-gasto-fijo-chip className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}
                        title="Gasto fijo: se carga solo todos los meses">
                        <Repeat size={10} /> fijo
                      </span>
                    )}
                    {esCanje(p) && (
                      <span data-canje className="font-semibold px-1.5 py-0.5 rounded-full"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)' }}
                        title="Se canceló con canje: quedó pagado, pero no salió plata">
                        sin plata
                      </span>
                    )}
                    {p.caja_turno_id && (
                      <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                        <Link2 size={10} /> caja del día
                      </span>
                    )}
                    {p.pagado_desde === 'caja_fuerte' && (
                      <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                        <Link2 size={10} /> caja fuerte
                      </span>
                    )}
                    {p.pagado_desde === 'banco' && (
                      <span className="flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                        <Link2 size={10} /> {p.cuenta?.nombre || 'cuenta del negocio'}
                      </span>
                    )}
                    {itemsPorPago.get(p.id) && (
                      <span className="flex items-center gap-1" style={{ color: 'var(--accent-lift)' }}
                        title="Esta boleta cargó productos al stock. Se ven y se corrigen con el lápiz.">
                        <Package size={10} /> {itemsPorPago.get(p.id).n === 1 ? '1 producto al stock' : `${itemsPorPago.get(p.id).n} productos al stock`}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {/* A una factura pendiente se le puede pagar una parte: el
                      resto sigue pendiente (SQL 68). */}
                  {admiteParcial(p) && (
                    <button type="button" data-accion-parcial onClick={() => { setAviso(null); setParcial(p) }}
                      title="Pagar una parte de esta factura. Lo que resta sigue pendiente."
                      className="mr-1 flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold"
                      style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
                      <HandCoins size={12} /> Pago parcial
                    </button>
                  )}
                  <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }} data-monto-fila>
                    {p.estado === 'pendiente' && tieneParciales(p) && (
                      <span className="mr-1 text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-xmuted)' }}>resta</span>
                    )}
                    {fmtMoney(p.monto)}
                  </span>
                  {/* Se corrige desde la misma pantalla donde se cargó: antes
                      había que ir a Finanzas para arreglar un tipeo. */}
                  <IconoAccion titulo="Ver el historial de este pago" activo={verHistorial === p.id}
                    onClick={() => setVerHistorial(v => v === p.id ? null : p.id)}>
                    <History size={13} />
                  </IconoAccion>
                  <IconoAccion titulo="Corregir este pago"
                    onClick={() => { setAviso(null); setModal(p) }}>
                    <Pencil size={13} />
                  </IconoAccion>
                  <IconoAccion titulo="Anular este pago" peligro
                    onClick={() => { setAviso(null); setAnulando(p) }}>
                    <Trash2 size={13} />
                  </IconoAccion>
                </div>

                {verHistorial === p.id && (
                  <div className="w-full pt-2" style={{ borderTop: '1px solid var(--border)' }}>
                    <HistorialPago pagoId={p.id} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {modal && (
        <RegistrarPagoModal
          initial={modal === true ? null : modal}
          onClose={() => setModal(false)}
          onRegistrado={(mensaje) => { setAviso(mensaje); recargar(); onCambio?.() }}
        />
      )}

      {verFijos && (
        <GastosFijosModal onClose={() => setVerFijos(false)} onCambio={() => { recargar(); onCambio?.() }} />
      )}

      {parcial && (
        <PagoParcialModal factura={parcial} onClose={() => setParcial(null)}
          onPagado={(mensaje) => { setAviso(mensaje); recargar(); onCambio?.() }} />
      )}

      {anulando && (
        <ConfirmDelete
          titulo="Anular pago"
          mensaje={`¿Anulás "${anulando.descripcion}" por ${fmtMoney(anulando.monto)}?${
            esPagoParcial(anulando) ? ' Es un pago parcial: ese importe vuelve a lo que resta de la factura.' : ''
          }${
            tieneParciales(anulando) ? ' Ojo: esta factura tiene pagos parciales. Primero hay que anular esos pagos; si no, la base no la deja anular.' : ''
          }${
            anulando.pagado_desde
              ? ' La plata vuelve a la caja de donde había salido y el arqueo se corrige solo.'
              : ' No había salido de ninguna caja.'
          }${
            itemsPorPago.get(anulando.id)
              ? ` También salen del stock ${itemsPorPago.get(anulando.id).n === 1 ? 'el producto que cargó' : `los ${itemsPorPago.get(anulando.id).n} productos que cargó`} esta boleta.`
              : ''
          } Queda en el historial del pago con la fecha y quién lo hizo.`}
          onClose={() => setAnulando(null)}
          onConfirm={async () => {
            await anularPago(anulando)
            onCambio?.()
            setAviso('Pago anulado. Si salía de una caja, el movimiento se revirtió con él.')
          }}
        />
      )}
    </section>
  )
}

function IconoAccion({ children, onClick, titulo, peligro, activo }) {
  return (
    <button type="button" onClick={onClick} title={titulo}
      className="rounded-lg p-1.5 transition-colors"
      style={{ color: activo ? 'var(--accent-lift)' : 'var(--text-muted)' }}
      onMouseEnter={e => {
        e.currentTarget.style.background = peligro ? 'rgba(242,112,140,0.1)' : 'var(--bg-hover)'
        if (peligro) e.currentTarget.style.color = '#F2708C'
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = 'transparent'
        e.currentTarget.style.color = activo ? 'var(--accent-lift)' : 'var(--text-muted)'
      }}>
      {children}
    </button>
  )
}
