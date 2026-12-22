import { useState, useMemo, useEffect } from 'react'
import {
  Plus, RefreshCw, Package, AlertTriangle, CheckCircle2, Edit2, Trash2,
  Search, Clock, ChevronDown, ChevronUp, ChefHat, Layers, ClipboardCheck, PackageSearch, FileSpreadsheet, Unplug
} from 'lucide-react'
import { useStock, ESTADO_STOCK, ESTADO_CONFIG, costoReal, CATEGORIAS_STOCK, getTipoStock } from '../hooks/useStock'
import { normalizeSearch } from '../utils/normalize'
import MovimientoModal from '../components/stock/MovimientoModal'
import ConteoModal from '../components/stock/ConteoModal'
import FaltantesModal from '../components/stock/FaltantesModal'
import ControlDescuentoModal from '../components/stock/ControlDescuentoModal'
import { usosDeStock } from '../lib/controlDescuentoApi'
import { etiquetaTipo } from '../lib/controlDescuento'
import { TIPOS_STOCK } from '../lib/stockNiveles'
import { exportarInventarioExcel } from '../lib/inventarioExcel'
import { localDateISO } from '../lib/finanzas'
import { useDonde } from '../context/useDonde'

function PrecioCell({ item, onSave }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')

  const start = () => {
    setValue(item.precio_unitario ?? '')
    setEditing(true)
  }

  const save = async () => {
    setEditing(false)
    const v = parseFloat(value)
    if (!isNaN(v) && v !== parseFloat(item.precio_unitario)) await onSave(item.id, v)
  }

  if (editing) {
    return (
      <input
        type="number"
        step="0.01"
        min="0"
        value={value}
        onChange={e => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={e => e.key === 'Enter' && save()}
        autoFocus
        className="w-20 px-2 py-1 rounded text-sm text-right outline-none"
        style={{ background: 'var(--bg-input)', border: '1px solid var(--accent)', color: 'var(--text-primary)' }}
      />
    )
  }

  const precio = parseFloat(item.precio_unitario) || 0
  return (
    <button
      onClick={start}
      title="Click para editar"
      className="px-2 py-1 rounded text-sm text-right transition-colors w-20"
      style={{ color: precio > 0 ? 'var(--text-primary)' : 'var(--text-xmuted)', background: 'transparent' }}
      onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
    >
      {precio > 0 ? `$${precio.toLocaleString('es-AR', { maximumFractionDigits: 2 })}` : '-'}
    </button>
  )
}

function EstadoBadge({ item }) {
  const estado = ESTADO_STOCK(item)
  const cfg = ESTADO_CONFIG[estado]
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full"
      style={{ background: cfg.bg, color: cfg.color, border: `1px solid ${cfg.border}` }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.color }} />
      {cfg.label}
    </span>
  )
}

const TIPO_MOV = {
  entrada: { label: 'Entrada', color: '#3FBF8A', icon: '+' },
  merma: { label: 'Merma', color: '#E34D6B', icon: '-' },
  salida: { label: 'Salida', color: '#f97316', icon: '-' },
  ajuste: { label: 'Ajuste', color: '#6B93E6', icon: '=' },
}

const COLOR_TIPO = {
  materia_prima: '34,197,94',
  produccion:    '249,115,22',
  servicio:      '168,85,247',
}

function TipoBadge({ item }) {
  const tipo = getTipoStock(item)
  const rgb = COLOR_TIPO[tipo]
  return (
    <span
      className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded"
      style={{ background: `rgba(${rgb},0.1)`, color: `rgb(${rgb})`, border: `1px solid rgba(${rgb},0.2)` }}
    >
      {TIPOS_STOCK.find(t => t.id === tipo)?.corto}
    </span>
  )
}

function ItemRow({ item, showCostColumns = true, updatePrecio, openEdit, setDeleteTarget }) {
  const donde = useDonde()
  const [showHistory, setShowHistory] = useState(false)
  const costo = costoReal(item)
  const rend = parseFloat(item.rendimiento) || 1
  const movs = item.stock_movimientos || []
  // Elaborado = producción intermedia o servicio: viene de una receta.
  const isProduccion = getTipoStock(item) !== 'materia_prima'
  const esServicio = getTipoStock(item) === 'servicio'
  const actualNum = parseFloat(item.stock_actual) || 0
  const faltaArmar = esServicio ? Math.max(0, (parseFloat(item.stock_minimo) || 0) - actualNum) : 0

  return (
    <>
      <tr
        className="transition-colors group"
        style={{ borderBottom: '1px solid var(--border)' }}
        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-card-hover)'}
        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
      >
        <td className="pl-3 pr-1 py-3">
          <button
            onClick={() => setShowHistory(h => !h)}
            disabled={movs.length === 0 && !item.notas}
            className="w-6 h-6 rounded flex items-center justify-center transition-colors disabled:opacity-20"
            style={{ color: 'var(--text-xmuted)' }}
            title={movs.length > 0 || item.notas ? 'Ver detalles' : 'Sin detalles'}
          >
            {showHistory ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </td>
        <td className="px-3 py-3">
          <div className="flex flex-col gap-1">
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{item.nombre}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <TipoBadge item={item} />
              {isProduccion && item._receta && (
                <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'var(--bg-hover)', color: 'var(--text-muted)' }}>
                  Receta: {item._receta.nombre}
                </span>
              )}
            </div>
          </div>
          <span className="md:hidden block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {parseFloat(item.stock_actual).toFixed(1)} {item.unidad}
          </span>
        </td>
        <td className="px-3 py-3 hidden md:table-cell">
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isProduccion ? (item._receta?.nombre || '-') : (item.proveedor || '-')}
          </span>
        </td>
        <td className="px-3 py-3 hidden md:table-cell">
          <span className="font-semibold tabular-nums" style={{ color: actualNum < 0 ? '#E34D6B' : 'var(--text-primary)' }}>
            {actualNum.toFixed(1)}
          </span>
          <span className="text-xs ml-1" style={{ color: 'var(--text-xmuted)' }}>{item.unidad}</span>
          {faltaArmar > 0 && (
            <span className="block text-[10px] font-semibold" style={{ color: '#a855f7' }}>
              armar {faltaArmar.toLocaleString('es-AR', { maximumFractionDigits: 1 })}
            </span>
          )}
        </td>
        <td className="px-3 py-3 hidden md:table-cell">
          <span className="tabular-nums text-sm" style={{ color: 'var(--text-xmuted)' }}>
            {parseFloat(item.stock_minimo).toFixed(1)}
          </span>
        </td>
        <td className="px-3 py-3"><EstadoBadge item={item} /></td>
        {showCostColumns && (
          <>
            <td className="px-3 py-3 hidden md:table-cell"><PrecioCell item={item} onSave={updatePrecio} /></td>
            <td className="px-3 py-3 hidden lg:table-cell">
              {costo > 0 ? (
                <span className="text-xs font-semibold tabular-nums" style={{ color: 'var(--accent-lift)' }}>
                  ${costo.toFixed(2)}/{item.unidad}
                </span>
              ) : <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>-</span>}
              {rend < 1 && costo > 0 && (
                <span className="block text-[10px]" style={{ color: 'var(--text-xmuted)' }}>Rend. {Math.round(rend * 100)}%</span>
              )}
            </td>
          </>
        )}
        <td className="px-2 py-3">
          <div className="flex items-center gap-0.5 justify-end opacity-100 lg:opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => openEdit(item, 'entrada')}
              className="h-7 px-2 rounded-lg flex items-center gap-1 text-[11px] font-semibold"
              style={{ color: '#3FBF8A', border: '1px solid rgba(63,191,138,0.35)' }}
              title={`Entrada a mano, sin boleta. Las compras con boleta se cargan en ${donde('pagos', 'Caja → Pagos')} con sus productos.`}
            >
              <Plus size={12} /> Entrada
            </button>
            <button
              onClick={() => openEdit(item)}
              className="w-7 h-7 rounded-lg flex items-center justify-center"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}
            >
              <Edit2 size={12} />
            </button>
            <button
              onClick={() => setDeleteTarget(item)}
              data-borrar-item={item.nombre}
              aria-label={`Eliminar ${item.nombre}`}
              className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-red-500/10"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = '#E34D6B'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </td>
      </tr>

      {showHistory && (movs.length > 0 || item.notas) && (
        <tr>
          <td colSpan={showCostColumns ? 9 : 7} style={{ padding: 0, background: 'var(--bg-input)' }}>
            <div className="px-5 py-3 mx-3 my-1 rounded-lg space-y-4" style={{ border: '1px solid var(--border)' }}>
              {item.notas && (
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--accent-lift)' }}>
                    Notas
                  </span>
                  <p className="text-xs whitespace-pre-wrap mt-1" style={{ color: 'var(--text-primary)' }}>{item.notas}</p>
                </div>
              )}

              {movs.length > 0 && (
                <div>
                  <div className="flex items-center gap-1.5 mb-2">
                    <Clock size={11} style={{ color: 'var(--text-xmuted)' }} />
                    <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-xmuted)' }}>
                      Historial de movimientos
                    </span>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-0">
                    {movs.slice(0, 20).map(m => {
                      const cfg = TIPO_MOV[m.tipo] || { label: m.tipo, color: '#a1a1aa', icon: 'i' }
                      const fecha = new Date(m.created_at)
                      return (
                        <div key={m.id} className="flex items-center gap-3 py-1.5 text-xs" style={{ borderBottom: '1px solid var(--border)' }}>
                          <span style={{ color: cfg.color }}>{cfg.icon}</span>
                          <span className="font-medium w-12 flex-shrink-0" style={{ color: cfg.color }}>{cfg.label}</span>
                          <span className="tabular-nums w-16 flex-shrink-0" style={{ color: 'var(--text-primary)' }}>
                            {cfg.icon === '=' ? '' : cfg.icon}{parseFloat(m.cantidad).toFixed(1)} {item.unidad}
                          </span>
                          <span className="text-[10px] tabular-nums flex-shrink-0" style={{ color: 'var(--text-xmuted)' }}>
                            {parseFloat(m.stock_antes ?? 0).toFixed(1)} - {parseFloat(m.stock_despues ?? 0).toFixed(1)}
                          </span>
                          {m.notas && <span className="flex-1 truncate text-[10px]" style={{ color: 'var(--text-xmuted)' }} title={m.notas}>{m.notas}</span>}
                          {/* Quién lo hizo (desde el SQL 56). Los movimientos viejos no lo tienen. */}
                          {m.usuario_nombre && (
                            <span className="text-[10px] flex-shrink-0 font-medium" style={{ color: 'var(--text-muted)' }} title="Quién hizo este movimiento">
                              {m.usuario_nombre}
                            </span>
                          )}
                          <span className="text-[10px] tabular-nums flex-shrink-0 ml-auto" style={{ color: 'var(--text-xmuted)' }}>
                            {fecha.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })} {fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

function StockTable({ title, icon: Icon, items, emptyText, showCostColumns = true, minLabel = 'Min', updatePrecio, openEdit, setDeleteTarget }) {
  const alertas = items.filter(i => ['critico', 'bajo'].includes(ESTADO_STOCK(i))).length

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', boxShadow: 'var(--shadow-card)' }}
    >
      <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
        <div className="flex items-center gap-2">
          <Icon size={16} style={{ color: 'var(--accent-lift)' }} />
          <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</span>
          <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: 'var(--bg-hover)', color: 'var(--text-muted)' }}>
            {items.length}
          </span>
        </div>
        {alertas > 0 && <span className="text-[11px] font-semibold" style={{ color: '#E8A23F' }}>{alertas} con alerta</span>}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <Package size={30} style={{ color: 'var(--text-xmuted)' }} />
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>{emptyText}</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {(showCostColumns
                  ? ['', 'Item', 'Proveedor', 'Stock', minLabel, 'Estado', 'Precio/U', 'Costo real', '']
                  : ['', 'Item', 'Receta', 'Stock', minLabel, 'Estado', '']
                ).map((h, i) => (
                  <th
                    key={i}
                    className={`px-3 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-left whitespace-nowrap
                      ${i === 0 ? 'w-8' : ''}
                      ${i >= 2 && i <= 4 ? 'hidden md:table-cell' : ''}
                      ${showCostColumns && i === 6 ? 'hidden md:table-cell' : ''}
                      ${showCostColumns && i === 7 ? 'hidden lg:table-cell' : ''}
                    `}
                    style={{ color: 'var(--text-xmuted)' }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <ItemRow
                  key={item.id}
                  item={item}
                  showCostColumns={showCostColumns}
                  updatePrecio={updatePrecio}
                  openEdit={openEdit}
                  setDeleteTarget={setDeleteTarget}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function StockPage() {
  const [categoria, setCategoria] = useState('todos')
  const [estadoFiltro, setEstadoFiltro] = useState('todos')
  const [search, setSearch] = useState('')
  const [modalEdit, setModalEdit] = useState(null)
  const [modoEdicion, setModoEdicion] = useState(false)
  const [movimientoInicial, setMovimientoInicial] = useState(null) // 'entrada' | 'ajuste' | 'merma' | null
  const [defaultTipoStock, setDefaultTipoStock] = useState('materia_prima')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [ordenFilas, setOrdenFilas] = useState('estado')
  // Tab activa: 'materia_prima' (default), 'produccion' (intermedia) o 'servicio'
  const [conteoOpen, setConteoOpen] = useState(false)
  const [faltantesOpen, setFaltantesOpen] = useState(false)
  const [controlOpen, setControlOpen] = useState(false)
  // Dónde se usa el ítem que se quiere borrar: null = revisando.
  const [usosBorrar, setUsosBorrar] = useState(null)
  const [errorBorrar, setErrorBorrar] = useState(null)
  const [tipoActivo, setTipoActivo] = useState('materia_prima')

  const {
    items, recetas, stats, loading, error, fetchStock,
    registrarMovimiento, registrarConteo, updatePrecio, createItem, updateItem, deleteItem,
  } = useStock()

  const normalizeCat = (cat) => {
    if (!cat) return 'almacen'
    return cat.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  }

  const filtered = useMemo(() => {
    let list = items

    if (categoria !== 'todos') {
      list = list.filter(i =>
        getTipoStock(i) !== 'materia_prima' ||
        normalizeCat(i.categoria || 'Almacen') === categoria
      )
    }
    if (estadoFiltro === 'criticos') list = list.filter(i => ESTADO_STOCK(i) === 'critico')
    if (estadoFiltro === 'bajos') list = list.filter(i => ESTADO_STOCK(i) === 'bajo')
    if (estadoFiltro === 'ok') list = list.filter(i => ['ok', 'medio'].includes(ESTADO_STOCK(i)))
    if (search.trim()) {
      const q = normalizeSearch(search)
      list = list.filter(i =>
        normalizeSearch(i.nombre).includes(q) ||
        normalizeSearch(i.proveedor).includes(q) ||
        normalizeSearch(i._receta?.nombre).includes(q)
      )
    }

    return [...list].sort((a, b) => {
      if (ordenFilas === 'az') return a.nombre.localeCompare(b.nombre)
      if (ordenFilas === 'reciente') {
        const dateA = new Date(a.stock_movimientos?.[0]?.created_at || a.created_at || 0).getTime()
        const dateB = new Date(b.stock_movimientos?.[0]?.created_at || b.created_at || 0).getTime()
        return dateB - dateA
      }
      const ordenEst = { critico: 0, bajo: 1, medio: 2, ok: 3 }
      return ordenEst[ESTADO_STOCK(a)] - ordenEst[ESTADO_STOCK(b)]
    })
  }, [items, categoria, estadoFiltro, search, ordenFilas])

  const stockProduccion = useMemo(() =>
    filtered.filter(i => getTipoStock(i) === 'produccion'),
  [filtered])

  const stockServicio = useMemo(() =>
    filtered.filter(i => getTipoStock(i) === 'servicio'),
  [filtered])

  const stockMateriaPrima = useMemo(() =>
    filtered.filter(i => getTipoStock(i) === 'materia_prima'),
  [filtered])

  // Excel de lo que está en pantalla: la pestaña, la categoría, el filtro de
  // estado, el buscador y el orden (pedido de administración del 26/11).
  const [exportando, setExportando] = useState(false)
  const [errorExcel, setErrorExcel] = useState(null)
  const listaVisible = tipoActivo === 'materia_prima' ? stockMateriaPrima
    : tipoActivo === 'servicio' ? stockServicio : stockProduccion
  const exportarExcel = async () => {
    if (exportando || listaVisible.length === 0) return
    setExportando(true); setErrorExcel(null)
    try {
      const estados = { criticos: 'solo críticos', bajos: 'solo stock bajo', ok: 'solo OK' }
      await exportarInventarioExcel(listaVisible, {
        vista: TIPOS_STOCK.find(t => t.id === tipoActivo)?.label || 'Inventario',
        categoria: tipoActivo === 'materia_prima' && categoria !== 'todos'
          ? CATEGORIAS_STOCK.find(c => c.id === categoria)?.label || categoria
          : null,
        filtros: [
          estados[estadoFiltro] || null,
          search.trim() ? `búsqueda «${search.trim()}»` : null,
        ],
        hoyISO: localDateISO(),
      })
    } catch (err) {
      setErrorExcel(`No se pudo armar el Excel: ${err.message || err}`)
    } finally {
      setExportando(false)
    }
  }

  const openEdit = (item, movimiento = null) => {
    setModalEdit(item)
    setMovimientoInicial(movimiento)
    setDefaultTipoStock(getTipoStock(item))
    setModoEdicion(true)
  }

  const openNew = (tipoStock = 'materia_prima') => {
    setModalEdit(null)
    setDefaultTipoStock(tipoStock)
    setModoEdicion(true)
  }

  const handleSaveItem = async (form) => {
    const tipo = getTipoStock(form)
    const elaborado = tipo !== 'materia_prima'
    const payload = {
      nombre: form.nombre,
      stock_minimo: parseFloat(form.stock_minimo) || 0,
      unidad: form.unidad || 'kg',
      proveedor: elaborado ? null : (form.proveedor || null),
      categoria: elaborado ? null : (form.categoria || 'Almacen'),
      tipo_stock: tipo,
      receta_id: elaborado ? (form.receta_id || null) : null,
      precio_unitario: elaborado ? 0 : (parseFloat(form.precio_unitario) || 0),
      rendimiento: elaborado ? 1 : (parseFloat(form.rendimiento) || 1),
      notas: form.notas || null,
    }
    // Al editar NO se manda stock_actual: el formulario puede tener un número
    // viejo y pisaría las ventas y producciones que entraron mientras estaba
    // abierto. La cantidad se cambia solo con un movimiento (entrada / merma /
    // ajuste) o con un conteo.
    return modalEdit
      ? updateItem(modalEdit.id, payload)
      : createItem({ ...payload, stock_actual: parseFloat(form.stock_actual) || 0 })
  }

  // Antes de confirmar el borrado se revisa quién usa el ítem: borrar uno que
  // está en un producto de la carta o en una receta los deja sin descontar.
  useEffect(() => {
    if (!deleteTarget) return undefined
    let vivo = true
    setUsosBorrar(null); setErrorBorrar(null)
    usosDeStock(deleteTarget.id)
      .then(u => { if (vivo) setUsosBorrar(u) })
      .catch(() => { if (vivo) setUsosBorrar({ disponible: false, productos: [], recetas: [], movimientos: 0 }) })
    return () => { vivo = false }
  }, [deleteTarget])

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    const err = await deleteItem(deleteTarget.id)
    setDeleting(false)
    if (err) {
      setErrorBorrar(err.message || 'No se pudo eliminar.')
      return
    }
    setDeleteTarget(null)
  }
  const enUso = !!usosBorrar && (usosBorrar.productos.length > 0 || usosBorrar.recetas.length > 0)

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>Inventario</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>Materia prima, producción intermedia y servicio, en tiempo real</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFaltantesOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold"
            style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            title="Qué faltó y qué sobró en los conteos, en pesos"
          >
            <PackageSearch size={15} />
            <span className="hidden sm:inline">Faltantes</span>
          </button>
          <button
            onClick={() => setControlOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold"
            style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            title="Qué se vendió y si bajó el stock; conectar lo que falta"
            data-control-descuento-abrir
          >
            <Unplug size={15} />
            <span className="hidden sm:inline">Descuento</span>
          </button>
          <button
            onClick={exportarExcel}
            disabled={exportando || listaVisible.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold disabled:opacity-40"
            style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            title="Baja a Excel lo que está en pantalla, con columnas para anotar lo contado"
            data-exportar-inventario
          >
            <FileSpreadsheet size={15} />
            <span className="hidden sm:inline">{exportando ? 'Armando…' : 'Exportar Excel'}</span>
          </button>
          <button
            onClick={() => setConteoOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold"
            style={{ border: '1px solid var(--accent-border)', color: 'var(--accent-lift)', background: 'var(--accent-soft)' }}
          >
            <ClipboardCheck size={15} />
            <span className="hidden sm:inline">{tipoActivo === 'servicio' ? 'Conteo de cierre' : 'Contar'}</span>
          </button>
          <button
            onClick={fetchStock}
            disabled={loading}
            className="p-2 rounded-lg disabled:opacity-50"
            style={{ border: '1px solid var(--border)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} style={{ color: 'var(--text-muted)' }} />
          </button>
          <button
            onClick={() => openNew(tipoActivo)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-white hover:scale-105 transition-all"
            style={{ background: 'var(--cta)', boxShadow: 'var(--cta-shadow)' }}
          >
            <Plus size={15} />
            <span className="hidden sm:inline">
              {tipoActivo === 'materia_prima' ? 'Nueva materia prima' : 'Nuevo elaborado'}
            </span>
            <span className="sm:hidden">Nuevo</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { id: 'criticos', label: 'Criticos', value: stats.criticos, icon: AlertTriangle, color: '#E34D6B' },
          { id: 'bajos', label: 'Stock bajo', value: stats.bajos, icon: AlertTriangle, color: '#E8A23F' },
          { id: 'ok', label: 'OK', value: stats.ok, icon: CheckCircle2, color: '#3FBF8A' },
        ].map(s => (
          <button
            key={s.id}
            onClick={() => setEstadoFiltro(estadoFiltro === s.id ? 'todos' : s.id)}
            className="flex items-center gap-3 px-4 py-3 rounded-xl text-left transition-all"
            style={{
              background: estadoFiltro === s.id ? `${s.color}12` : 'var(--bg-card)',
              border: `1px solid ${estadoFiltro === s.id ? s.color + '55' : 'var(--border-card)'}`,
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <s.icon size={16} style={{ color: s.color }} />
            <div>
              <p className="text-xl font-bold leading-none" style={{ color: 'var(--text-primary)' }}>{s.value}</p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{s.label}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 items-center">
        {tipoActivo === 'materia_prima' && (
          <div className="relative">
            <select
              value={categoria}
              onChange={e => setCategoria(e.target.value)}
              className="pl-3 pr-8 py-2 rounded-lg text-sm font-medium outline-none appearance-none cursor-pointer transition-all"
              style={{
                background: categoria !== 'todos' ? 'var(--accent-soft)' : 'var(--bg-input)',
                border: `1px solid ${categoria !== 'todos' ? 'var(--accent-border)' : 'var(--border)'}`,
                color: categoria !== 'todos' ? 'var(--accent-lift)' : 'var(--text-primary)',
              }}
            >
              <option value="todos">Categorias materia prima</option>
              {CATEGORIAS_STOCK.map(c => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-xmuted)' }} />
          </div>
        )}

        <div className="relative">
          <select
            value={ordenFilas}
            onChange={e => setOrdenFilas(e.target.value)}
            className="pl-3 pr-8 py-2 rounded-lg text-sm font-medium outline-none appearance-none cursor-pointer transition-all"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
          >
            <option value="estado">Orden: Por alertas</option>
            <option value="az">Orden: Alfabetico</option>
            <option value="reciente">Orden: Mas recientes</option>
          </select>
          <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-xmuted)' }} />
        </div>

        <div className="relative ml-auto">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-xmuted)' }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar stock..."
            className="pl-9 pr-4 py-2 rounded-lg text-sm outline-none w-48"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#E34D6B' }}>
          {error}
        </div>
      )}
      {errorExcel && (
        <div className="px-4 py-3 rounded-xl text-sm" style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#E34D6B' }}>
          {errorExcel}
        </div>
      )}

      {/* Tabs: Materia prima (default) / Produccion */}
      <div
        className="flex items-center gap-1 p-1 rounded-xl"
        style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', boxShadow: 'var(--shadow-card)' }}
      >
        {[
          { id: 'materia_prima', label: 'Materia prima', icon: Package, count: stockMateriaPrima.length },
          { id: 'produccion',    label: 'Intermedia',    icon: ChefHat, count: stockProduccion.length },
          { id: 'servicio',      label: 'Servicio',      icon: Layers,  count: stockServicio.length },
        ].map(t => {
          const active = tipoActivo === t.id
          const TabIcon = t.icon
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTipoActivo(t.id)}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all"
              style={
                active
                  ? { background: 'var(--bg-active)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                  : { background: 'transparent', color: 'var(--text-muted)', border: '1px solid transparent' }
              }
            >
              <TabIcon size={14} />
              <span>{t.label}</span>
              <span
                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={
                  active
                    ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)' }
                    : { background: 'var(--bg-input)', color: 'var(--text-muted)' }
                }
              >
                {t.count}
              </span>
            </button>
          )
        })}
      </div>

      {loading ? (
        <div className="space-y-2">{[1, 2, 3, 4, 5].map(i => <div key={i} className="skeleton h-12 rounded-lg" />)}</div>
      ) : tipoActivo === 'materia_prima' ? (
        <StockTable
          title="Stock de materia prima"
          icon={Package}
          items={stockMateriaPrima}
          emptyText={search ? `Sin resultados para "${search}"` : 'No hay materia prima cargada'}
          updatePrecio={updatePrecio}
          openEdit={openEdit}
          setDeleteTarget={setDeleteTarget}
        />
      ) : tipoActivo === 'servicio' ? (
        <>
          <p className="text-[11px] -mt-2" style={{ color: 'var(--text-muted)' }}>
            Rolls armados para el servicio, en rolls. Se suman al completar una tarea de armado en Producción,
            bajan con cada venta (5 piezas de un roll de 10 = 0,5) y al cierre se cuentan con "Conteo de cierre".
            "Objetivo" es con cuántos abrir: si hay menos, avisa cuántos armar.
          </p>
          <StockTable
            title="Stock de servicio"
            icon={Layers}
            items={stockServicio}
            emptyText={search ? `Sin resultados para "${search}"` : 'No hay rolls de servicio. Se crean solos al cargar una receta de tipo "Roll de servicio".'}
            showCostColumns={false}
            minLabel="Objetivo"
            updatePrecio={updatePrecio}
            openEdit={openEdit}
            setDeleteTarget={setDeleteTarget}
          />
        </>
      ) : (
        <StockTable
          title="Producción intermedia"
          icon={ChefHat}
          items={stockProduccion}
          emptyText={search ? `Sin resultados para "${search}"` : 'No hay producción intermedia. Se crea sola al cargar una receta de tipo "Producción intermedia".'}
          showCostColumns={false}
          updatePrecio={updatePrecio}
          openEdit={openEdit}
          setDeleteTarget={setDeleteTarget}
        />
      )}

      <MovimientoModal
        open={modoEdicion}
        onClose={() => { setModoEdicion(false); setModalEdit(null); setMovimientoInicial(null) }}
        item={modalEdit}
        movimientoInicial={movimientoInicial}
        recetas={recetas}
        defaultTipoStock={defaultTipoStock}
        onSaveItem={handleSaveItem}
        onSaveMovimiento={async p => registrarMovimiento(p)}
      />

      <ConteoModal
        open={conteoOpen}
        onClose={() => setConteoOpen(false)}
        items={tipoActivo === 'servicio' ? stockServicio : tipoActivo === 'produccion' ? stockProduccion : stockMateriaPrima}
        titulo={tipoActivo === 'servicio' ? 'Conteo de cierre de servicio' : `Conteo · ${TIPOS_STOCK.find(t => t.id === tipoActivo)?.label}`}
        notaDefault={tipoActivo === 'servicio' ? 'Conteo cierre de servicio' : 'Conteo de inventario'}
        onConfirm={registrarConteo}
      />

      <FaltantesModal open={faltantesOpen} onClose={() => setFaltantesOpen(false)} />
      <ControlDescuentoModal open={controlOpen} onClose={() => setControlOpen(false)} />

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" data-borrar-stock>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-sm rounded-2xl p-6 space-y-4" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', boxShadow: '0 32px 64px rgba(0,0,0,0.3)' }}>
            <div className="text-center space-y-2">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mx-auto" style={{ background: 'rgba(227,77,107,0.1)' }}>
                <Trash2 size={18} style={{ color: '#E34D6B' }} />
              </div>
              {usosBorrar === null ? (
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Revisando dónde se usa…</p>
              ) : enUso ? (
                <div className="space-y-2 text-left" data-borrar-en-uso>
                  <p className="font-semibold text-center" style={{ color: 'var(--text-primary)' }}>No se puede eliminar</p>
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    "<span style={{ color: 'var(--text-primary)' }}>{deleteTarget.nombre}</span>" está en uso. Si se elimina, lo que lo usa deja de descontar stock.
                  </p>
                  {usosBorrar.productos.length > 0 && (
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <b>Productos de la carta que lo descuentan:</b>{' '}
                      {usosBorrar.productos.map(x => `${x.nombre} (${etiquetaTipo(x.tipo)})`).join(', ')}
                    </p>
                  )}
                  {usosBorrar.recetas.length > 0 && (
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      <b>Recetas que lo llevan:</b> {usosBorrar.recetas.map(x => x.nombre).join(', ')}
                    </p>
                  )}
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Primero sacalo de ahí o cambialo por otro ítem. Si ya no se compra, se puede dejar en cero.
                  </p>
                </div>
              ) : (
                <>
                  <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>Eliminar item de stock?</p>
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    "<span style={{ color: 'var(--text-primary)' }}>{deleteTarget.nombre}</span>" y su historial
                    {usosBorrar.movimientos > 0 ? ` (${usosBorrar.movimientos} movimiento${usosBorrar.movimientos === 1 ? '' : 's'})` : ''} se eliminarán.
                    {usosBorrar.disponible && ' No lo usa ningún producto de la carta ni ninguna receta.'}
                  </p>
                </>
              )}
              {errorBorrar && <p className="text-xs" style={{ color: 'var(--bad)' }} data-borrar-error>{errorBorrar}</p>}
            </div>
            {enUso ? (
              <button onClick={() => setDeleteTarget(null)} className="w-full py-2.5 rounded-xl text-sm font-medium" style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>Entendido</button>
            ) : (
              <div className="flex gap-3">
                <button onClick={() => setDeleteTarget(null)} className="flex-1 py-2.5 rounded-xl text-sm font-medium" style={{ color: 'var(--text-muted)', border: '1px solid var(--border)' }}>Cancelar</button>
                <button onClick={handleDelete} disabled={deleting || usosBorrar === null} data-borrar-confirmar className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ background: 'linear-gradient(135deg, #E34D6B, #A82C42)' }}>
                  {deleting ? 'Eliminando...' : 'Eliminar'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
