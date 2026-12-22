import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Plus, RefreshCw, Search, Utensils, ShoppingBag, Truck, LayoutList,
  ClipboardList, Printer, ChevronRight, ChevronDown, Ban, Loader2,
  Lock, Trash2, Pencil, RotateCcw, CalendarClock, X,
} from 'lucide-react'
import { usePedidos, getTipoPedido, getEstadoSimple, ESTADO_SIGUIENTE } from '../hooks/usePedidos'
import { getAuthorizedComprobante } from '../lib/fiscal'
import { normalizeSearch } from '../utils/normalize'
import NuevoPedidoModal from '../components/pedidos/NuevoPedidoModal'
import CerrarPedidoModal from '../components/pedidos/CerrarPedidoModal'
import ElegirMesaModal from '../components/pedidos/ElegirMesaModal'
import PedidoDetalleModal from '../components/pedidos/PedidoDetalleModal'
import AgendaProgramados from '../components/pedidos/AgendaProgramados'
import { useAgenda } from '../hooks/useAgenda'
import AdelantoModal from '../components/pedidos/AdelantoModal'
import ProgramarModal from '../components/pedidos/ProgramarModal'
import { esProgramado, marcaAdelanto, cuandoCorto } from '../lib/programados'
import { printComanda, formatMoney } from '../lib/printing'

const TABS = [
  { id: 'salon',    label: 'Para Comer Aquí', icon: Utensils    },
  { id: 'llevar',   label: 'Para Llevar',     icon: ShoppingBag },
  { id: 'delivery', label: 'Delivery',        icon: Truck       },
  { id: 'todas',    label: 'Todas',           icon: LayoutList  },
  { id: 'programados', label: 'Programados',  icon: CalendarClock },
  { id: 'papelera', label: 'Papelera',        icon: Trash2      },
]

const ESTADO_BADGE = {
  activa:     { label: 'Activa',     bg: 'rgba(127,166,240,0.10)', color: '#7FA6F0' },
  completada: { label: 'Completada', bg: 'rgba(95,211,163,0.10)', color: '#5FD3A3' },
  cancelada:  { label: 'Cancelada',  bg: 'rgba(227,77,107,0.10)',  color: '#F2708C' },
}

// Etiquetas crudas para el menú de cambio de estado.
const ESTADO_CRUDO_LABEL = {
  pendiente:  'Pendiente',
  preparando: 'En cocina',
  listo:      'Listo',
  entregado:  'Entregado',
  cancelado:  'Cancelado',
}

const BTN_AVANZAR_LABEL = {
  pendiente:  'Marcar en cocina',
  preparando: 'Marcar listo',
  listo:      'Marcar entregado',
}

const TIPO_META = {
  salon:    { label: 'Para Comer Aquí', icon: Utensils,    color: 'var(--accent-lift)' },
  llevar:   { label: 'Para Llevar',     icon: ShoppingBag, color: '#F2B35C'             },
  delivery: { label: 'Web',             icon: Truck,       color: '#7FA6F0'             },
}

const ESTADO_FILTRO_OPCIONES = [
  { id: 'todos',      label: 'Todos los estados'   },
  { id: 'activa',     label: 'Activa'              },
  { id: 'completada', label: 'Completada'          },
  { id: 'cancelada',  label: 'Cancelada'           },
]

const FACTURACION_OPCIONES = [
  { id: 'todas',         label: 'Todos los medios de facturación' },
  { id: 'facturado',     label: 'Facturado'                       },
  { id: 'no_facturado',  label: 'No facturado'                    },
]

const ORDEN_OPCIONES = [
  { id: 'recent',     label: 'Más reciente' },
  { id: 'oldest',     label: 'Más antiguo'  },
  { id: 'total_desc', label: 'Mayor monto'  },
  { id: 'total_asc',  label: 'Menor monto'  },
]

function formatFechaHora(value) {
  if (!value) return { fecha: '', hora: '' }
  const d = new Date(value)
  const fecha = d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const hora  = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
  return { fecha, hora }
}

function productosResumen(items = []) {
  if (!items.length) return { cuenta: '0 productos', detalle: '' }
  const detalle = items.slice(0, 3).map(i => `${i.cantidad}x ${i.nombre}`).join(', ')
  const extra = items.length > 3 ? `, +${items.length - 3} más` : ''
  return {
    cuenta:  `${items.length} producto${items.length === 1 ? '' : 's'}`,
    detalle: detalle + extra,
  }
}

function codigoPedido(p) {
  if (p?.codigo) return p.codigo
  return `KS${String(p.id).slice(-8).toUpperCase()}`
}

// Devuelve YYYY-MM-DD en hora LOCAL (no UTC).
function localDateISO(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export default function PedidosPage() {
  const [defaultDates] = useState(() => {
    const todayDate = new Date()
    const fromDate = new Date(todayDate)
    fromDate.setDate(todayDate.getDate() - 6)
    return {
      today: localDateISO(todayDate),
      last7: localDateISO(fromDate),
    }
  })
  const { today, last7 } = defaultDates

  const [tab, setTab]               = useState('todas')
  const [search, setSearch]         = useState('')
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')
  const [estadoFiltro, setEstadoFiltro] = useState('todos')
  const [facturacion, setFacturacion]   = useState('todas')
  const [orden, setOrden]               = useState('recent')

  const [nuevoOpen, setNuevoOpen] = useState(false)
  const [nuevoCanal, setNuevoCanal] = useState('delivery')
  const [elegirMesaOpen, setElegirMesaOpen] = useState(false)
  const [tipoMenuOpen, setTipoMenuOpen] = useState(false)
  const tipoMenuRef = useRef(null)
  const [pedidoSel, setPedidoSel] = useState(null)
  const [cerrarTarget, setCerrarTarget] = useState(null)
  // Pedidos programados (SQL 70): pago adelantado, «Programar» y el aviso de
  // lo que se acaba de hacer.
  const [adelantoTarget, setAdelantoTarget] = useState(null)
  const [programarTarget, setProgramarTarget] = useState(null)
  const [aviso, setAviso] = useState(null)
  const agendaRef = useRef([])
  const [searchParams, setSearchParams] = useSearchParams()
  const focusId = searchParams.get('focus')

  // Cerrar el dropdown al click fuera
  useEffect(() => {
    if (!tipoMenuOpen) return
    const handler = (e) => {
      if (tipoMenuRef.current?.contains(e.target)) return
      setTipoMenuOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [tipoMenuOpen])

  const handleTipoClick = (tipoId) => {
    setTipoMenuOpen(false)
    if (tipoId === 'salon') {
      setElegirMesaOpen(true)
    } else {
      setNuevoCanal(tipoId)
      setNuevoOpen(true)
    }
  }

  // Editar una orden cerrada (entregada) en 1 clic: la reabre y abre el detalle
  // ya editable. Para órdenes facturadas pide confirmación (aviso fiscal).
  const handleEditarCerrada = async (p) => {
    const facturada = Boolean(getAuthorizedComprobante(p))
    if (facturada && !confirm(
      'Esta orden ya tiene factura emitida (CAE). Reabrirla para editarla puede ' +
      'generar inconsistencias fiscales. ¿Continuar de todas formas?'
    )) return
    setPedidoSel(p)
    const err = await reabrirPedido(p.id, { force: facturada })
    if (err) alert(err.message || 'No se pudo abrir la orden para editar')
  }

  // Restaurar una orden cancelada desde la Papelera: vuelve a 'pendiente'.
  const handleRestaurar = async (p) => {
    const facturada = Boolean(getAuthorizedComprobante(p))
    const msg = facturada
      ? 'Esta orden cancelada tiene factura emitida (CAE). Restaurarla puede generar ' +
        'inconsistencias fiscales. ¿Restaurar de todas formas? Volverá a estar pendiente.'
      : '¿Restaurar esta orden cancelada? Volverá a estar pendiente.'
    if (!confirm(msg)) return
    const err = await reactivarPedido(p.id, { force: facturada })
    if (err) alert(err.message || 'No se pudo restaurar la orden')
  }

  const {
    pedidos, loading, error, adelantosDisponibles,
    createPedido, avanzarEstado, cerrarPedido, cancelarPedido, refetch,
    reabrirPedido, reactivarPedido, agregarItemsPedido, updateItemCantidadPedido, removeItemPedido,
    aplicarDescuentoOrden, quitarDescuentoOrden, actualizarEnvioPedido, actualizarDatosPedido,
  } = usePedidos({
    mode: 'range',
    dateFrom: fechaDesde || last7,
    dateTo:   fechaHasta || today,
    extrasRef: agendaRef,
  })

  // La agenda de programados: se busca aparte, por horario de salida. Las
  // acciones de Órdenes (cerrar, descuento, envío…) también tienen que
  // encontrar esos pedidos, que no están en la lista por fecha.
  const agenda = useAgenda({ activa: tab === 'programados', senal: pedidos })
  useEffect(() => { agendaRef.current = agenda.pedidos }, [agenda.pedidos])
  const hayAdelantos = adelantosDisponibles === true || agenda.disponible === true

  // Mantener el pedido abierto en el modal sincronizado con la lista en vivo
  // (realtime): al agregar/quitar items o reabrir, el modal refleja los cambios.
  // Un pedido programado para otro día no está en la lista: está en la agenda.
  useEffect(() => {
    if (!pedidoSel) return
    const fresh = pedidos.find(p => p.id === pedidoSel.id) || agenda.pedidos.find(p => p.id === pedidoSel.id)
    if (fresh && fresh !== pedidoSel) setPedidoSel(fresh)
  }, [pedidos, agenda.pedidos, pedidoSel])

  // Crear un pedido: si quedó programado para otro día, la agenda se entera.
  const crearPedido = async (payload) => {
    const r = await createPedido(payload)
    if (payload?.programado_para) agenda.recargar()
    return r
  }

  // Cancelar: si el pedido tenía plata adelantada, hay que devolverla. Se avisa
  // y queda anotado en la papelera.
  const cancelar = async (id) => {
    const p = pedidos.find(x => x.id === id) || agenda.pedidos.find(x => x.id === id)
    const marca = p ? marcaAdelanto({ ...p, estado: 'cancelado' }) : null
    const err = await cancelarPedido(id)
    if (!err) {
      if (marca) setAviso(`El pedido se canceló. ${marca.texto} (${marca.detalle}). Queda anotado en la papelera.`)
      agenda.recargar()
    }
    return err
  }

  // Lo que devuelven «Programar» y «Pago adelantado» al cerrarse.
  const trasCambio = (result, { cerrarDetalle = false } = {}) => {
    if (!result?.changed) return
    if (result.mensaje) setAviso(result.mensaje)
    if (cerrarDetalle) setPedidoSel(null)
    refetch()
    agenda.recargar()
  }

  // Si venimos de una notificación con ?focus=<id>, abrimos automáticamente
  // el detalle de ese pedido cuando termina de cargar.
  useEffect(() => {
    if (!focusId || loading) return
    const target = pedidos.find(p => p.id === focusId)
    if (target) {
      setPedidoSel(target)
      // Limpiamos el query param para que F5 no reabra el modal
      searchParams.delete('focus')
      setSearchParams(searchParams, { replace: true })
    }
  }, [focusId, loading, pedidos, searchParams, setSearchParams])

  const filtered = useMemo(() => {
    const q = normalizeSearch(search.trim())
    let list = pedidos.slice()

    if (tab === 'papelera') {
      // La Papelera muestra SOLO órdenes canceladas (ignora los filtros de
      // tipo / estado / facturación; sí respeta la búsqueda y el rango de fechas).
      list = list.filter(p => getEstadoSimple(p) === 'cancelada')
    } else {
      if (tab !== 'todas')          list = list.filter(p => getTipoPedido(p) === tab)
      if (estadoFiltro !== 'todos') list = list.filter(p => getEstadoSimple(p) === estadoFiltro)
      if (facturacion !== 'todas') {
        const wantFact = facturacion === 'facturado'
        list = list.filter(p => Boolean(getAuthorizedComprobante(p)) === wantFact)
      }
    }
    if (q) {
      list = list.filter(p => {
        const code    = normalizeSearch(codigoPedido(p))
        const mesa    = p.mesa ? normalizeSearch(`mesa ${p.mesa}`) : ''
        const cliente = normalizeSearch(p.cliente_nombre || '')
        const tel     = normalizeSearch(p.cliente_telefono || '')
        return code.includes(q) || mesa.includes(q) || cliente.includes(q) || tel.includes(q)
      })
    }

    list.sort((a, b) => {
      switch (orden) {
        case 'oldest':     return new Date(a.created_at) - new Date(b.created_at)
        case 'total_desc': return Number(b.total) - Number(a.total)
        case 'total_asc':  return Number(a.total) - Number(b.total)
        default:           return new Date(b.created_at) - new Date(a.created_at)
      }
    })

    return list
  }, [pedidos, tab, search, estadoFiltro, facturacion, orden])

  const tabCounts = useMemo(() => {
    const base = pedidos.filter(p => {
      if (estadoFiltro !== 'todos' && getEstadoSimple(p) !== estadoFiltro) return false
      if (facturacion !== 'todas') {
        const wantFact = facturacion === 'facturado'
        if (Boolean(getAuthorizedComprobante(p)) !== wantFact) return false
      }
      const q = normalizeSearch(search.trim())
      if (q) {
        const code    = normalizeSearch(codigoPedido(p))
        const mesa    = p.mesa ? normalizeSearch(`mesa ${p.mesa}`) : ''
        const cliente = normalizeSearch(p.cliente_nombre || '')
        const tel     = normalizeSearch(p.cliente_telefono || '')
        if (!(code.includes(q) || mesa.includes(q) || cliente.includes(q) || tel.includes(q))) return false
      }
      return true
    })
    const counts = { todas: base.length, salon: 0, llevar: 0, delivery: 0, papelera: 0, programados: agenda.cuantos }
    base.forEach(p => { counts[getTipoPedido(p)]++ })
    // Papelera: total de canceladas (independiente de los filtros de estado /
    // facturación), respetando solo la búsqueda.
    const q = normalizeSearch(search.trim())
    counts.papelera = pedidos.filter(p => {
      if (getEstadoSimple(p) !== 'cancelada') return false
      if (!q) return true
      const code    = normalizeSearch(codigoPedido(p))
      const mesa    = p.mesa ? normalizeSearch(`mesa ${p.mesa}`) : ''
      const cliente = normalizeSearch(p.cliente_nombre || '')
      const tel     = normalizeSearch(p.cliente_telefono || '')
      return code.includes(q) || mesa.includes(q) || cliente.includes(q) || tel.includes(q)
    }).length
    return counts
  }, [pedidos, estadoFiltro, facturacion, search, agenda.cuantos])

  return (
    <div className="flex flex-col h-full">
      <div
        className="flex items-center justify-between px-4 md:px-6 py-4 flex-shrink-0 gap-3 flex-wrap"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div>
          <h1 className="text-lg md:text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Ordenes
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Historial de pedidos · filtrá por fechas, canal o estado
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={refetch}
            disabled={loading}
            className="p-2 rounded-lg transition-all disabled:opacity-50"
            style={{ border: '1px solid var(--border)' }}
            title="Actualizar"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} style={{ color: 'var(--text-muted)' }} />
          </button>

          <div ref={tipoMenuRef} className="relative">
            <button
              onClick={() => setTipoMenuOpen(o => !o)}
              className="flex items-center gap-1.5 px-3 md:px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:scale-105"
              style={{
                background: 'var(--cta)',
                boxShadow: 'var(--cta-shadow)',
              }}
            >
              <Plus size={15} />
              <span className="hidden sm:inline">Nueva Orden</span>
              <span className="sm:hidden">Nueva</span>
              <ChevronDown size={13} className={tipoMenuOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
            </button>
            {tipoMenuOpen && (
              <div
                className="absolute right-0 top-full mt-2 w-56 rounded-xl overflow-hidden z-30"
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  boxShadow: '0 16px 40px rgba(0,0,0,0.2)',
                }}
              >
                <button
                  onClick={() => handleTipoClick('llevar')}
                  className="w-full flex items-center gap-2.5 px-4 py-3 text-sm transition-colors"
                  style={{ color: 'var(--text-primary)', background: 'transparent' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <ShoppingBag size={15} style={{ color: '#F2B35C' }} />
                  Para Llevar
                </button>
                <button
                  onClick={() => handleTipoClick('salon')}
                  className="w-full flex items-center gap-2.5 px-4 py-3 text-sm transition-colors"
                  style={{ color: 'var(--text-primary)', background: 'transparent', borderTop: '1px solid var(--border)' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <Utensils size={15} style={{ color: 'var(--accent-lift)' }} />
                  Para Comer Aquí
                </button>
                <button
                  onClick={() => handleTipoClick('delivery')}
                  className="w-full flex items-center gap-2.5 px-4 py-3 text-sm transition-colors"
                  style={{ color: 'var(--text-primary)', background: 'transparent', borderTop: '1px solid var(--border)' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                >
                  <Truck size={15} style={{ color: '#7FA6F0' }} />
                  Delivery
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        className="px-4 md:px-6 py-3 flex-shrink-0 flex flex-wrap items-end gap-3"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por código, mesa o cliente…"
            className="w-full pl-9 pr-3 py-2 rounded-lg text-sm outline-none transition-colors"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
          />
        </div>

        <div className="flex items-end gap-2 flex-wrap">
          <FechaField label="Desde" value={fechaDesde} onChange={setFechaDesde} />
          <FechaField label="Hasta" value={fechaHasta} onChange={setFechaHasta} />
          <SelectField value={estadoFiltro} onChange={setEstadoFiltro} options={ESTADO_FILTRO_OPCIONES} />
          <SelectField value={facturacion}  onChange={setFacturacion}  options={FACTURACION_OPCIONES} />
          <SelectField value={orden}        onChange={setOrden}        options={ORDEN_OPCIONES} />
        </div>
      </div>

      <div
        className="flex-shrink-0 px-2 md:px-4 py-2 flex items-center gap-1 overflow-x-auto"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        {TABS.map(t => {
          const Icon = t.icon
          const active = tab === t.id
          const count = tabCounts[t.id] ?? 0
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className="flex-1 min-w-[140px] flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap"
              style={
                active
                  ? { background: 'var(--bg-active)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                  : { background: 'transparent', color: 'var(--text-muted)', border: '1px solid transparent' }
              }
            >
              <Icon size={14} />
              <span>{t.label}</span>
              {count > 0 && (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                  style={
                    active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)' }
                      : { background: 'var(--bg-input)', color: 'var(--text-muted)' }
                  }
                >
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {error && (
        <div className="mx-4 md:mx-6 mt-3 px-4 py-3 rounded-xl text-sm flex-shrink-0"
          style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
          {error}
        </div>
      )}

      {aviso && (
        <div className="mx-4 md:mx-6 mt-3 px-4 py-3 rounded-xl text-sm flex-shrink-0 flex items-start justify-between gap-3" data-aviso-pedidos
          style={{ background: 'rgba(95,211,163,0.08)', border: '1px solid rgba(95,211,163,0.18)', color: '#5FD3A3' }}>
          <span>{aviso}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso" className="flex-shrink-0 opacity-70 hover:opacity-100">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-auto">
        {tab === 'programados' ? (
          <AgendaProgramados
            agenda={agenda}
            onSelect={setPedidoSel}
            onCerrar={setCerrarTarget}
            onAdelanto={setAdelantoTarget}
          />
        ) : loading ? (
          <SkeletonTable />
        ) : tab === 'papelera' ? (
          <PapeleraView
            pedidos={filtered}
            onSelect={setPedidoSel}
            onRestaurar={handleRestaurar}
          />
        ) : filtered.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <table className="hidden md:table w-full text-sm">
              <thead className="sticky top-0 z-10" style={{ background: 'var(--bg-app)' }}>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  <Th>Código</Th>
                  <Th>Tipo</Th>
                  <Th>Mesa</Th>
                  <Th>Productos</Th>
                  <Th>Fecha/Hora</Th>
                  <Th>Estado</Th>
                  <Th>Facturación</Th>
                  <Th right>Total</Th>
                  <th className="px-2 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(p => (
                  <PedidoRow
                    key={p.id}
                    pedido={p}
                    onSelect={() => setPedidoSel(p)}
                    onCerrarClick={() => setCerrarTarget(p)}
                    onEditarClick={() => handleEditarCerrada(p)}
                    onAvanzar={avanzarEstado}
                    onCancelar={cancelar}
                  />
                ))}
              </tbody>
            </table>

            <div className="md:hidden divide-y" style={{ borderColor: 'var(--border)' }}>
              {filtered.map(p => (
                <PedidoMobileRow
                  key={p.id}
                  pedido={p}
                  onSelect={() => setPedidoSel(p)}
                  onCerrarClick={() => setCerrarTarget(p)}
                  onEditarClick={() => handleEditarCerrada(p)}
                  onAvanzar={avanzarEstado}
                  onCancelar={cancelar}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <NuevoPedidoModal
        open={nuevoOpen}
        onClose={() => setNuevoOpen(false)}
        onSave={crearPedido}
        canalInicial={nuevoCanal}
        adelantosDisponibles={hayAdelantos}
        onAviso={setAviso}
      />

      <ElegirMesaModal
        open={elegirMesaOpen}
        onClose={() => setElegirMesaOpen(false)}
        onPedidoCreado={refetch}
      />

      <PedidoDetalleModal
        pedido={pedidoSel}
        onClose={() => setPedidoSel(null)}
        onCerrarClick={() => setCerrarTarget(pedidoSel)}
        onAvanzar={avanzarEstado}
        onCancelar={cancelar}
        onReabrir={reabrirPedido}
        onReactivar={reactivarPedido}
        onAgregarItems={agregarItemsPedido}
        onUpdateItemCantidad={updateItemCantidadPedido}
        onRemoveItem={removeItemPedido}
        onAplicarDescuento={aplicarDescuentoOrden}
        onQuitarDescuento={quitarDescuentoOrden}
        onSetEnvio={actualizarEnvioPedido}
        onActualizarDatos={actualizarDatosPedido}
        onProgramar={hayAdelantos ? setProgramarTarget : null}
        onAdelanto={hayAdelantos ? setAdelantoTarget : null}
      />

      <AdelantoModal
        open={Boolean(adelantoTarget)}
        pedido={adelantoTarget}
        onClose={(result) => { setAdelantoTarget(null); trasCambio(result) }}
      />

      <ProgramarModal
        open={Boolean(programarTarget)}
        pedido={programarTarget}
        onClose={(result) => { setProgramarTarget(null); trasCambio(result, { cerrarDetalle: true }) }}
      />

      <CerrarPedidoModal
        open={Boolean(cerrarTarget)}
        pedido={cerrarTarget}
        onCerrarPedido={cerrarPedido}
        onClose={(result) => {
          setCerrarTarget(null)
          if (result?.closed) {
            setPedidoSel(null)
            refetch()
            agenda.recargar()
          }
        }}
      />
    </div>
  )
}

/* ────────────────────────── subcomponentes UI ────────────────────────── */

function Th({ children, right = false }) {
  return (
    <th
      className={`font-semibold text-[11px] uppercase tracking-wide px-4 py-3 ${right ? 'text-right' : 'text-left'}`}
      style={{ color: 'var(--text-muted)' }}
    >
      {children}
    </th>
  )
}

function FechaField({ label, value, onChange }) {
  return (
    <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
      <span>{label}</span>
      <input
        type="date"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="px-2 py-1.5 rounded-lg text-xs outline-none"
        style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)', minWidth: 130 }}
      />
    </div>
  )
}

function SelectField({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="px-2 py-1.5 rounded-lg text-xs outline-none cursor-pointer"
      style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
    >
      {options.map(opt => (
        <option key={opt.id} value={opt.id}>{opt.label}</option>
      ))}
    </select>
  )
}

/**
 * Badge de estado clickeable. Si el pedido está activo,
 * abre un mini-menú con las opciones de cambio de estado.
 */
function EstadoBadgeMenu({ pedido, onAvanzar, onCancelar }) {
  const [open, setOpen]   = useState(false)
  const [busy, setBusy]   = useState(false)
  const ref = useRef(null)

  const simple    = getEstadoSimple(pedido)
  const badge     = ESTADO_BADGE[simple]
  const siguiente = ESTADO_SIGUIENTE[pedido.estado]
  const canMutate = simple === 'activa'

  useEffect(() => {
    if (!open) return
    const onDocClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  if (!badge) return null

  const handleAvanzar = async (e) => {
    e.stopPropagation()
    setBusy(true)
    await onAvanzar?.(pedido.id, pedido.estado)
    setBusy(false)
    setOpen(false)
  }

  const handleCancelar = async (e) => {
    e.stopPropagation()
    if (!confirm('¿Cancelar este pedido?')) return
    setBusy(true)
    await onCancelar?.(pedido.id)
    setBusy(false)
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative inline-block" onClick={e => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => canMutate && setOpen(o => !o)}
        disabled={!canMutate || busy}
        className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full transition-colors"
        style={{
          background: badge.bg,
          color: badge.color,
          cursor: canMutate ? 'pointer' : 'default',
          border: canMutate ? '1px solid transparent' : 'none',
        }}
        onMouseEnter={e => { if (canMutate) e.currentTarget.style.borderColor = badge.color + '55' }}
        onMouseLeave={e => { e.currentTarget.style.borderColor = 'transparent' }}
        title={canMutate ? 'Cambiar estado' : null}
      >
        {busy ? <Loader2 size={10} className="animate-spin" /> : badge.label}
        {canMutate && !busy && <ChevronDown size={10} />}
      </button>

      {open && canMutate && (
        <div
          className="absolute z-30 mt-1 left-0 min-w-[170px] rounded-lg shadow-xl overflow-hidden"
          style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}
        >
          <p className="px-3 py-1.5 text-[10px] uppercase tracking-wider"
            style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' }}>
            Estado actual: {ESTADO_CRUDO_LABEL[pedido.estado]}
          </p>
          {siguiente && (
            <button
              type="button"
              onClick={handleAvanzar}
              className="w-full text-left px-3 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-lift)' }}
            >
              → {BTN_AVANZAR_LABEL[pedido.estado] || `Marcar ${ESTADO_CRUDO_LABEL[siguiente]}`}
            </button>
          )}
          <button
            type="button"
            onClick={handleCancelar}
            className="w-full text-left px-3 py-2 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] flex items-center gap-2"
            style={{ color: '#F2708C', borderTop: '1px solid var(--border)' }}
          >
            <Ban size={11} />
            Cancelar pedido
          </button>
        </div>
      )}
    </div>
  )
}

function PedidoRow({ pedido, onSelect, onCerrarClick, onEditarClick, onAvanzar, onCancelar }) {
  const tipo      = getTipoPedido(pedido)
  const tipoMeta  = TIPO_META[tipo]
  const TipoIcon  = tipoMeta?.icon
  const facturado = Boolean(getAuthorizedComprobante(pedido))
  const codigo    = codigoPedido(pedido)
  const { fecha, hora } = formatFechaHora(pedido.created_at)
  const resumen   = productosResumen(pedido.pedido_items)
  const canClose  = getEstadoSimple(pedido) === 'activa'
  const canEdit   = getEstadoSimple(pedido) === 'completada'

  return (
    <tr
      onClick={onSelect}
      className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
      style={{ borderBottom: '1px solid var(--border)' }}
    >
      <td className="px-4 py-3 font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
        {codigo}
      </td>
      <td className="px-4 py-3">
        <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: tipoMeta?.color }}>
          {TipoIcon && <TipoIcon size={12} />}
          {tipoMeta?.label}
        </span>
      </td>
      <td className="px-4 py-3">
        {pedido.mesa ? (
          <div>
            <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>Mesa {pedido.mesa}</p>
            {pedido.personas ? (
              <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{pedido.personas} personas</p>
            ) : null}
          </div>
        ) : (
          <span className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>—</span>
        )}
      </td>
      <td className="px-4 py-3 max-w-[280px]">
        <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>{resumen.cuenta}</p>
        {resumen.detalle && (
          <p className="text-[10px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }} title={resumen.detalle}>
            {resumen.detalle}
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-xs">
        <p style={{ color: 'var(--text-primary)' }}>{fecha}</p>
        <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{hora}</p>
      </td>
      <td className="px-4 py-3">
        <EstadoBadgeMenu pedido={pedido} onAvanzar={onAvanzar} onCancelar={onCancelar} />
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-col items-start gap-1">
          <span
            className="inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full"
            style={facturado
              ? { background: 'rgba(95,211,163,0.10)', color: '#5FD3A3' }
              : { background: 'var(--bg-input)', color: 'var(--text-muted)', border: '1px solid var(--border)' }
            }
          >
            {facturado ? 'Facturado' : 'No facturado'}
          </span>
          {pedido.afecta_caja === false && (
            <span
              className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full"
              style={{ background: 'rgba(242,179,92,0.12)', color: '#F2B35C' }}
              title="Cobrada fuera de caja — no afecta el arqueo"
            >
              Sin caja
            </span>
          )}
          <MarcasProgramado pedido={pedido} />
        </div>
      </td>
      <td className="px-4 py-3 text-right text-sm font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
        ${formatMoney(pedido.total)}
      </td>
      <td className="px-2 py-3">
        <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => printComanda(pedido)}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
            title="Imprimir comanda"
          >
            <Printer size={13} />
          </button>
          {canClose && (
            <button
              type="button"
              onClick={onCerrarClick}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-lift)', border: '1px solid var(--accent-border)', background: 'var(--accent-soft)' }}
              title="Cerrar pedido"
            >
              <Lock size={12} />
              Cerrar
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={onEditarClick}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--accent-lift)', border: '1px solid var(--accent-border)', background: 'var(--accent-soft)' }}
              title="Editar orden (la reabre y la deja editable)"
            >
              <Pencil size={12} />
              Editar
            </button>
          )}
          <button
            type="button"
            onClick={onSelect}
            className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-muted)' }}
            title="Ver detalle"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </td>
    </tr>
  )
}

/** Marcas de un pedido programado: para cuándo es y qué pagó por adelantado. */
function MarcasProgramado({ pedido }) {
  const programado = esProgramado(pedido)
  const marca = marcaAdelanto(pedido)
  if (!programado && !marca) return null
  return (
    <>
      {programado && (
        <span data-marca-programado
          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full"
          style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)' }}
          title="Pedido programado para otro día">
          <CalendarClock size={10} /> {cuandoCorto(pedido.programado_para)}
        </span>
      )}
      {marca && (
        <span data-marca-adelanto
          className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full"
          style={marca.tipo === 'pago' || marca.tipo === 'cerrado'
            ? { background: 'rgba(95,211,163,0.12)', color: '#5FD3A3' }
            : marca.tipo === 'sobra'
              ? { background: 'rgba(227,77,107,0.12)', color: '#F2708C' }
              : { background: 'rgba(242,179,92,0.12)', color: '#F2B35C' }}
          title={marca.detalle}>
          {marca.texto}
        </span>
      )}
    </>
  )
}

function PedidoMobileRow({ pedido, onSelect, onCerrarClick, onEditarClick, onAvanzar, onCancelar }) {
  const tipo      = getTipoPedido(pedido)
  const tipoMeta  = TIPO_META[tipo]
  const TipoIcon  = tipoMeta?.icon
  const facturado = Boolean(getAuthorizedComprobante(pedido))
  const codigo    = codigoPedido(pedido)
  const { fecha, hora } = formatFechaHora(pedido.created_at)
  const resumen   = productosResumen(pedido.pedido_items)
  const canClose  = getEstadoSimple(pedido) === 'activa'
  const canEdit   = getEstadoSimple(pedido) === 'completada'

  return (
    <div
      className="px-4 py-3 transition-colors hover:bg-[var(--bg-hover)]"
    >
      <div className="flex items-start justify-between gap-2 cursor-pointer" onClick={onSelect}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{codigo}</span>
            <EstadoBadgeMenu pedido={pedido} onAvanzar={onAvanzar} onCancelar={onCancelar} />
          </div>
          <p className="text-[11px] mt-1 flex items-center gap-1.5" style={{ color: tipoMeta?.color }}>
            {TipoIcon && <TipoIcon size={11} />}
            {tipoMeta?.label}
            {pedido.mesa ? <span style={{ color: 'var(--text-muted)' }}>· Mesa {pedido.mesa}</span> : null}
          </p>
          <p className="text-[11px] mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
            {resumen.cuenta}{resumen.detalle ? ` · ${resumen.detalle}` : ''}
          </p>
          <p className="text-[10px] mt-1" style={{ color: 'var(--text-xmuted)' }}>
            {fecha} {hora} · {facturado ? 'Facturado' : 'No facturado'}
          </p>
          <div className="mt-1 flex flex-wrap gap-1 empty:hidden"><MarcasProgramado pedido={pedido} /></div>
          {canClose && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onCerrarClick?.() }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
              style={{ color: 'var(--accent-lift)', border: '1px solid var(--accent-border)', background: 'var(--accent-soft)' }}
            >
              <Lock size={11} />
              Cerrar pedido
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onEditarClick?.() }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
              style={{ color: 'var(--accent-lift)', border: '1px solid var(--accent-border)', background: 'var(--accent-soft)' }}
            >
              <Pencil size={11} />
              Editar orden
            </button>
          )}
        </div>
        <div className="text-right">
          <p className="text-sm font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            ${formatMoney(pedido.total)}
          </p>
          <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} className="ml-auto mt-1" />
        </div>
      </div>
    </div>
  )
}

/* ────────────────────────── Papelera (canceladas) ────────────────────────── */

/**
 * Vista de "Papelera": lista las órdenes canceladas del rango con un botón
 * para restaurarlas (vuelven a estado pendiente). Funciona como respaldo /
 * papelera de reciclaje de órdenes canceladas por accidente.
 */
function PapeleraView({ pedidos, onSelect, onRestaurar }) {
  if (!pedidos.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: 'var(--bg-input)' }}>
          <Trash2 size={24} style={{ color: 'var(--text-muted)' }} />
        </div>
        <div>
          <p className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>Papelera vacía</p>
          <p className="text-xs mt-1 max-w-xs" style={{ color: 'var(--text-muted)' }}>
            No hay órdenes canceladas en este rango de fechas. Ampliá el rango “Desde / Hasta” para ver canceladas más antiguas.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div
        className="px-4 md:px-6 py-2.5 flex items-center gap-2 text-xs"
        style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border)', background: 'var(--bg-app)' }}
      >
        <Trash2 size={13} />
        <span>
          {pedidos.length} orden{pedidos.length === 1 ? '' : 'es'} cancelada{pedidos.length === 1 ? '' : 's'} · restaurá una para devolverla a pendiente
        </span>
      </div>
      <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
        {pedidos.map(p => (
          <PapeleraRow
            key={p.id}
            pedido={p}
            onSelect={() => onSelect(p)}
            onRestaurar={() => onRestaurar(p)}
          />
        ))}
      </div>
    </div>
  )
}

function PapeleraRow({ pedido, onSelect, onRestaurar }) {
  const [busy, setBusy] = useState(false)
  const tipo      = getTipoPedido(pedido)
  const tipoMeta  = TIPO_META[tipo]
  const TipoIcon  = tipoMeta?.icon
  const facturado = Boolean(getAuthorizedComprobante(pedido))
  const codigo    = codigoPedido(pedido)
  const { fecha, hora } = formatFechaHora(pedido.created_at)
  const resumen   = productosResumen(pedido.pedido_items)

  const handleRestaurar = async (e) => {
    e.stopPropagation()
    setBusy(true)
    await onRestaurar()
    setBusy(false)
  }

  return (
    <div className="px-4 md:px-6 py-3 flex items-center gap-3 transition-colors hover:bg-[var(--bg-hover)]">
      <button type="button" onClick={onSelect} className="flex-1 min-w-0 text-left flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(227,77,107,0.08)' }}>
          {TipoIcon && <TipoIcon size={15} style={{ color: '#F2708C' }} />}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>{codigo}</span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(227,77,107,0.1)', color: '#F2708C' }}>
              Cancelada
            </span>
            {facturado && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(242,179,92,0.12)', color: '#E8A23F' }}>
                Facturada
              </span>
            )}
            <MarcasProgramado pedido={pedido} />
          </div>
          <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
            {tipoMeta?.label}{pedido.mesa ? ` · Mesa ${pedido.mesa}` : ''} · {resumen.cuenta}
            {resumen.detalle ? ` · ${resumen.detalle}` : ''}
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-xmuted)' }}>{fecha} {hora}</p>
        </div>
      </button>

      <p className="text-sm font-bold tabular-nums line-through flex-shrink-0 opacity-70" style={{ color: 'var(--text-muted)' }}>
        ${formatMoney(pedido.total)}
      </p>

      <button
        type="button"
        onClick={handleRestaurar}
        disabled={busy}
        className="flex-shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50"
        style={{ background: 'rgba(95,211,163,0.1)', color: '#5FD3A3', border: '1px solid rgba(95,211,163,0.25)' }}
        title="Restaurar orden (vuelve a pendiente)"
      >
        {busy ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
        <span className="hidden sm:inline">Restaurar</span>
      </button>
    </div>
  )
}

function SkeletonTable() {
  return (
    <div className="px-4 md:px-6 py-4 space-y-2">
      {[1,2,3,4,5,6].map(i => (
        <div key={i} className="skeleton h-12 rounded-lg" />
      ))}
    </div>
  )
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3 text-center">
      <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: 'var(--bg-input)' }}>
        <ClipboardList size={24} style={{ color: 'var(--text-muted)' }} />
      </div>
      <div>
        <p className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
        </p>
        <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
          Probá cambiar el rango de fechas o el tipo de pedido.
        </p>
      </div>
    </div>
  )
}
