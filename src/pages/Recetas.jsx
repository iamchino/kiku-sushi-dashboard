import { useState, useMemo, useEffect } from 'react'
import {
  Plus, RefreshCw, BookOpen, Search, Edit2, Trash2, Copy,
  AlertTriangle, ChevronDown, ChevronUp, Package, ChefHat, Wine
} from 'lucide-react'
import { useRecetas } from '../hooks/useRecetas'
import { normalizeSearch } from '../utils/normalize'
import { useCombos } from '../hooks/useCombos'
import RecetaModal from '../components/recetas/RecetaModal'
import ComboModal from '../components/recetas/ComboModal'
import { tipoReceta, stockDeReceta, esReventa, unidadRindeCorta, TIPOS_RECETA } from '../lib/stockNiveles'
import { productosQueUsanReceta } from '../lib/controlDescuentoApi'
import { etiquetaTipo } from '../lib/controlDescuento'

// ── Badge de margen ─────────────────────────────────────────────────────────
function MargenBadge({ margen }) {
  if (margen === null || margen === undefined) {
    return <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>—</span>
  }

  const bajo = margen < 30
  return (
    <span data-margen
      title="Margen sin IVA: el costo contra el precio de carta sin el IVA"
      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${bajo ? 'animate-pulse' : ''}`}
      style={{
        background: bajo ? 'rgba(227,77,107,0.08)' : 'rgba(63,191,138,0.06)',
        color: bajo ? '#E34D6B' : '#3FBF8A',
        border: `1px solid ${bajo ? 'rgba(227,77,107,0.2)' : 'rgba(63,191,138,0.15)'}`,
      }}
    >
      {bajo && <AlertTriangle size={10} />}
      {margen.toFixed(1)}%
    </span>
  )
}

// ── Fila expandible con detalle de ingredientes (Receta) ─────────────────────
function RecetaRow({ receta, recetas, stockItem, esFinal, onEdit, onDuplicate, onDelete }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <>
      <tr
        className="transition-colors group"
        style={{ borderBottom: '1px solid var(--border)' }}
        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-card-hover)'}
        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
      >
        {/* Expand */}
        <td className="px-3 py-3">
          <button onClick={() => setExpanded(e => !e)}
            className="w-6 h-6 rounded flex items-center justify-center transition-colors"
            style={{ color: 'var(--text-xmuted)' }}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </td>

        {/* Nombre */}
        <td className="px-4 py-3">
          <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{receta.nombre}</span>
          {esFinal && receta.lleva_stock && (
            <span className="text-[10px] ml-2 px-1.5 py-0.5 rounded font-medium"
              style={{ background: 'rgba(var(--accent-rgb),0.1)', color: 'var(--accent-lift)', border: '1px solid rgba(var(--accent-rgb),0.2)' }}>
              Lleva stock
            </span>
          )}
          {parseFloat(receta.porciones) !== 1 && !esReventa(receta) && (
            <span className="text-[10px] ml-2 px-1.5 py-0.5 rounded"
              style={{ background: 'var(--bg-hover)', color: 'var(--text-muted)' }}>
              rinde {parseFloat(receta.porciones).toLocaleString('es-AR', { maximumFractionDigits: 3 })} {esFinal ? '' : unidadRindeCorta(receta)}
            </span>
          )}
        </td>

        {/* Producto vinculado (finales) o stock actual (intermedia / servicio) */}
        <td className="px-4 py-3 hidden md:table-cell">
          {!esFinal ? (
            stockItem ? (
              <span className="text-xs font-semibold tabular-nums"
                style={{ color: parseFloat(stockItem.stock_actual) < 0 ? '#E34D6B' : 'var(--text-secondary)' }}>
                {(parseFloat(stockItem.stock_actual) || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 })} {stockItem.unidad}
              </span>
            ) : (
              <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>sin ítem</span>
            )
          ) : receta._menuItem ? (
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {receta._menuItem.nombre}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>—</span>
          )}
        </td>

        {/* # Ingredientes */}
        <td className="px-4 py-3 hidden sm:table-cell text-center">
          <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {receta.receta_ingredientes?.length || 0}
          </span>
        </td>

        {/* Costo */}
        <td className="px-4 py-3">
          <span className="text-sm font-semibold tabular-nums" style={{ color: 'var(--accent-lift)' }}>
            ${receta._costoPorcion.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
          </span>
        </td>

        {/* Precio venta */}
        <td className="px-4 py-3 hidden md:table-cell">
          {receta._precioVenta ? (
            <span className="text-sm tabular-nums" style={{ color: 'var(--text-primary)' }}>
              ${receta._precioVenta.toLocaleString('es-AR')}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>—</span>
          )}
        </td>

        {/* Margen */}
        <td className="px-4 py-3 hidden sm:table-cell">
          <MargenBadge margen={receta._margen} />
        </td>

        {/* Acciones */}
        <td className="px-3 py-3">
          <div className="flex items-center gap-0.5 justify-end opacity-60 group-hover:opacity-100 transition-opacity">
            <button onClick={() => onEdit(receta)}
              title="Editar receta"
              aria-label={`Editar ${receta.nombre}`}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}>
              <Edit2 size={13} />
            </button>
            <button onClick={() => onDuplicate(receta)}
              title="Duplicar receta"
              aria-label={`Duplicar ${receta.nombre}`}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--accent-lift)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}>
              <Copy size={13} />
            </button>
            <button onClick={() => onDelete(receta, 'receta')} data-borrar-receta={receta.nombre} aria-label={`Eliminar ${receta.nombre}`}
              title="Eliminar receta"
              aria-label={`Eliminar ${receta.nombre}`}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-red-500/10"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = '#E34D6B'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}>
              <Trash2 size={13} />
            </button>
          </div>
        </td>
      </tr>

      {/* Detalle expandido */}
      {expanded && receta.receta_ingredientes?.length > 0 && (
        <tr>
          <td colSpan={8} style={{ padding: 0 }}>
            <div className="px-6 py-3 mx-4 mb-2 rounded-lg"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
              <p className="text-[10px] font-semibold uppercase tracking-wider mb-2"
                style={{ color: 'var(--text-xmuted)' }}>
                Ingredientes — desglose de costos
              </p>
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-left py-1 font-medium" style={{ color: 'var(--text-muted)' }}>Ingrediente</th>
                    <th className="text-right py-1 font-medium" style={{ color: 'var(--text-muted)' }}>Cantidad</th>
                    <th className="text-right py-1 font-medium hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>Precio/U</th>
                    <th className="text-right py-1 font-medium" style={{ color: 'var(--text-muted)' }}>Costo</th>
                  </tr>
                </thead>
                <tbody>
                  {receta.receta_ingredientes.map(ri => {
                    let nombre = 'Desconocido'
                    let unidad = ''
                    let infoPrecio = ''
                    let costo = 0
                    const cant = parseFloat(ri.cantidad) || 0

                    if (ri.stock) {
                      const precio = parseFloat(ri.stock.precio_unitario) || 0
                      const rend = parseFloat(ri.stock.rendimiento) || 1
                      nombre = ri.stock.nombre
                      unidad = ri.stock.unidad
                      infoPrecio = ri.stock.tipo_stock && ri.stock.tipo_stock !== 'materia_prima'
                        ? 'Costo por receta'
                        : `$${precio.toLocaleString('es-AR')}/${unidad}`
                      costo = typeof ri._costo === 'number'
                        ? ri._costo
                        : cant * (precio / (rend > 0 ? rend : 1))
                      if (rend < 1) nombre += ` (rend. ${Math.round(rend * 100)}%)`
                    } else if (ri.subreceta_id) {
                      const sub = recetas.find(r => r.id === ri.subreceta_id)
                      if (sub) {
                        nombre = `[Sub-receta] ${sub.nombre}`
                        unidad = unidadRindeCorta(sub)
                        infoPrecio = `$${sub._costoPorcion.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}/${unidad}`
                        costo = cant * sub._costoPorcion
                      }
                    }

                    return (
                      <tr key={ri.id || (ri.stock_id || ri.subreceta_id)} style={{ borderTop: '1px solid var(--border)' }}>
                        <td className="py-1.5" style={{ color: ri.subreceta_id ? 'var(--accent-lift)' : 'var(--text-primary)' }}>
                          {nombre}
                        </td>
                        <td className="py-1.5 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {cant} {unidad}
                        </td>
                        <td className="py-1.5 text-right tabular-nums hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>
                          {infoPrecio}
                        </td>
                        <td className="py-1.5 text-right tabular-nums font-semibold" style={{ color: 'var(--accent-lift)' }}>
                          ${costo.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: '2px solid var(--border)' }}>
                    <td colSpan={3} className="py-2 text-right font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Total:
                    </td>
                    <td className="py-2 text-right font-bold tabular-nums" style={{ color: 'var(--accent-lift)' }}>
                      ${receta._costo.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// ── Fila expandible con detalle de recetas (Combo) ─────────────────────────
function ComboRow({ combo, onEdit, onDelete }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <>
      <tr
        className="transition-colors group"
        style={{ borderBottom: '1px solid var(--border)' }}
        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-card-hover)'}
        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
      >
        {/* Expand */}
        <td className="px-3 py-3">
          <button onClick={() => setExpanded(e => !e)}
            className="w-6 h-6 rounded flex items-center justify-center transition-colors"
            style={{ color: 'var(--text-xmuted)' }}
          >
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </td>

        {/* Nombre */}
        <td className="px-4 py-3">
          <div className="flex flex-col">
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>{combo.nombre}</span>
            <span className="text-[10px] line-clamp-1 mt-0.5" style={{ color: 'var(--text-xmuted)' }}>
              {combo._resumen || 'Sin items'}
            </span>
          </div>
        </td>

        {/* Producto vinculado */}
        <td className="px-4 py-3 hidden md:table-cell">
          {combo._menuItem ? (
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {combo._menuItem.nombre}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>—</span>
          )}
        </td>

        {/* Piezas Totales */}
        <td className="px-4 py-3 hidden sm:table-cell text-center">
          <span className="text-xs font-medium tabular-nums px-2 py-0.5 rounded-full"
            style={{ background: 'rgba(249,115,22,0.1)', color: '#f97316', border: '1px solid rgba(249,115,22,0.2)' }}>
            {combo._totalItems || 0} pzas
          </span>
        </td>

        {/* Costo */}
        <td className="px-4 py-3">
          <span className="text-sm font-semibold tabular-nums" style={{ color: '#f97316' }}>
            ${combo._costoTotal?.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) || 0}
          </span>
        </td>

        {/* Precio venta */}
        <td className="px-4 py-3 hidden md:table-cell">
          {combo._precioVenta ? (
            <span className="text-sm tabular-nums" style={{ color: 'var(--text-primary)' }}>
              ${combo._precioVenta.toLocaleString('es-AR')}
            </span>
          ) : (
            <span className="text-xs" style={{ color: 'var(--text-xmuted)' }}>—</span>
          )}
        </td>

        {/* Margen */}
        <td className="px-4 py-3 hidden sm:table-cell">
          <MargenBadge margen={combo._margen} />
        </td>

        {/* Acciones */}
        <td className="px-3 py-3">
          <div className="flex items-center gap-0.5 justify-end opacity-60 group-hover:opacity-100 transition-opacity">
            <button onClick={() => onEdit(combo)}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = 'var(--text-secondary)'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}>
              <Edit2 size={13} />
            </button>
            <button onClick={() => onDelete(combo, 'combo')}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-red-500/10"
              style={{ color: 'var(--text-xmuted)' }}
              onMouseEnter={e => e.currentTarget.style.color = '#E34D6B'}
              onMouseLeave={e => e.currentTarget.style.color = 'var(--text-xmuted)'}>
              <Trash2 size={13} />
            </button>
          </div>
        </td>
      </tr>

      {/* Detalle expandido */}
      {expanded && combo.combo_items?.length > 0 && (
        <tr>
          <td colSpan={8} style={{ padding: 0 }}>
            <div className="px-6 py-3 mx-4 mb-2 rounded-lg"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
              <p className="text-[10px] font-semibold uppercase tracking-wider mb-2"
                style={{ color: 'var(--text-xmuted)' }}>
                Recetas del combo — desglose de costos
              </p>
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-left py-1 font-medium" style={{ color: 'var(--text-muted)' }}>Receta</th>
                    <th className="text-right py-1 font-medium" style={{ color: 'var(--text-muted)' }}>Cantidad</th>
                    <th className="text-right py-1 font-medium hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>Costo/U</th>
                    <th className="text-right py-1 font-medium" style={{ color: 'var(--text-muted)' }}>Costo Total</th>
                  </tr>
                </thead>
                <tbody>
                  {combo.combo_items.map(ci => {
                    const receta = ci.recetas
                    // Calculamos el costo unitario por porcion sumando sus ingredientes
                    const costoUnitario = ci._costoUnitario ?? ((receta?.receta_ingredientes?.reduce((sum, ri) => {
                      const p = ri.stock ? (parseFloat(ri.stock.precio_unitario) || 0) : 0
                      const r = ri.stock ? (parseFloat(ri.stock.rendimiento) || 1) : 1
                      const c = parseFloat(ri.cantidad) || 0
                      return sum + c * (p / (r > 0 ? r : 1))
                    }, 0) / (parseFloat(receta?.porciones) || 1)) || 0);

                    const costoTotalLinea = ci._costoTotalLinea ?? (costoUnitario * ci.cantidad)

                    return (
                      <tr key={ci.id} style={{ borderTop: '1px solid var(--border)' }}>
                        <td className="py-1.5" style={{ color: 'var(--text-primary)' }}>
                          {receta?.nombre || 'Receta Desconocida'}
                        </td>
                        <td className="py-1.5 text-right tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {parseFloat(ci.cantidad)}{parseFloat(ci.piezas_por_unidad) > 0 ? ` pzas (de ${parseFloat(ci.piezas_por_unidad)})` : ''}
                        </td>
                        <td className="py-1.5 text-right tabular-nums hidden sm:table-cell" style={{ color: 'var(--text-muted)' }}>
                          ${costoUnitario.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-1.5 text-right tabular-nums font-semibold" style={{ color: '#f97316' }}>
                          ${costoTotalLinea.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ borderTop: '2px solid var(--border)' }}>
                    <td colSpan={3} className="py-2 text-right font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Total:
                    </td>
                    <td className="py-2 text-right font-bold tabular-nums" style={{ color: '#f97316' }}>
                      ${combo._costoTotal?.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) || 0}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// ── Página principal ─────────────────────────────────────────────────────────
export default function RecetasPage() {
  const [activeTab,    setActiveTab]    = useState('final') // 'final' | 'intermedia' | 'servicio' | 'reventa' | 'combos'
  const esRecetas = activeTab !== 'combos'
  // Pestaña de la receta: las de reventa (bebidas 1:1) van aparte de los platos.
  const tabDeReceta = (r) => esReventa(r) ? 'reventa' : tipoReceta(r)
  const tipoDelTab = activeTab === 'reventa' ? 'final' : activeTab
  const esTabFinal = tipoDelTab === 'final'
  const [search,       setSearch]       = useState('')
  const [modalOpen,    setModalOpen]    = useState(false)
  const [editItem,     setEditItem]     = useState(null)
  const [modalMode,    setModalMode]    = useState('create')
  
  // deleteTarget puede ser { type: 'receta', data: {...} } o { type: 'combo', data: {...} }
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting,     setDeleting]     = useState(false)

  // Data Recetas
  const {
    recetas, stockItems, menuItems,
    loading: loadingRecetas, error: errorRecetas, fetchAll,
    createReceta, updateReceta, deleteReceta,
    costoIngrediente,
  } = useRecetas()

  // Data Combos
  const {
    combos, loading: loadingCombos, error: errorCombos, fetchCombos,
    createCombo, updateCombo, deleteCombo, costoPorcionReceta
  } = useCombos(recetas, menuItems)

  const loading = esRecetas ? loadingRecetas : loadingCombos
  const error = esRecetas ? errorRecetas : errorCombos

  const handleRefresh = () => {
    if (esRecetas) fetchAll()
    else fetchCombos()
  }

  // Buscar
  const recetasDelTab = useMemo(
    () => recetas.filter(r => tabDeReceta(r) === activeTab),
    [recetas, activeTab],
  )
  const contarTipo = (t) => recetas.filter(r => tabDeReceta(r) === t).length

  const filteredRecetas = useMemo(() => {
    if (!search.trim()) return recetasDelTab
    const q = normalizeSearch(search)
    return recetasDelTab.filter(r =>
      normalizeSearch(r.nombre).includes(q) ||
      normalizeSearch(r._menuItem?.nombre).includes(q)
    )
  }, [recetasDelTab, search])

  const filteredCombos = useMemo(() => {
    if (!search.trim()) return combos
    const q = normalizeSearch(search)
    return combos.filter(c =>
      normalizeSearch(c.nombre).includes(q) ||
      normalizeSearch(c._menuItem?.nombre).includes(q)
    )
  }, [combos, search])

  // Stats Recetas
  const statsRecetas = useMemo(() => {
    const conMargen = recetasDelTab.filter(r => r._margen !== null)
    const bajoMargen = conMargen.filter(r => r._margen < 30)
    return {
      total: recetasDelTab.length,
      bajoMargen: bajoMargen.length,
    }
  }, [recetasDelTab])

  // Stats Combos
  const statsCombos = useMemo(() => {
    const conMargen = combos.filter(c => c._margen !== null)
    const bajoMargen = conMargen.filter(c => c._margen < 30)
    return {
      total: combos.length,
      bajoMargen: bajoMargen.length,
    }
  }, [combos])

  const stats = esRecetas ? statsRecetas : statsCombos

  // Handlers Modal
  const openNew = () => { setEditItem(null); setModalMode('create'); setModalOpen(true) }
  const openEdit = (item) => { setEditItem(item); setModalMode('edit'); setModalOpen(true) }
  const openDuplicate = (item) => { setEditItem(item); setModalMode('duplicate'); setModalOpen(true) }

  const handleSaveReceta = async (id, data) => {
    return id ? updateReceta(id, data) : createReceta(data)
  }

  const handleSaveCombo = async (id, data) => {
    return id ? updateCombo(id, data) : createCombo(data)
  }

  // Handler Delete
  const handleDeleteTarget = (item, type) => {
    setDeleteTarget({ data: item, type })
  }

  // Productos de la carta que descuentan stock por la receta que se quiere
  // eliminar: al borrarla se les va el vínculo y dejan de descontar.
  const [usanReceta, setUsanReceta] = useState([])
  useEffect(() => {
    setUsanReceta([])
    if (deleteTarget?.type !== 'receta') return undefined
    let vivo = true
    productosQueUsanReceta(deleteTarget.data.id).then(lista => { if (vivo) setUsanReceta(lista) })
    return () => { vivo = false }
  }, [deleteTarget])

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    if (deleteTarget.type === 'receta') {
      await deleteReceta(deleteTarget.data.id)
    } else {
      await deleteCombo(deleteTarget.data.id)
    }
    setDeleteTarget(null); setDeleting(false)
  }

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-6xl mx-auto flex flex-col h-full">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Fichas Técnicas
          </h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Productos finales, producción intermedia, rolls de servicio, bebidas de reventa y combos
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleRefresh} disabled={loading}
            className="p-2 rounded-lg disabled:opacity-50 transition-all"
            style={{ border: '1px solid var(--border)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} style={{ color: 'var(--text-muted)' }} />
          </button>
          
          {esRecetas ? (
            <button onClick={openNew}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:scale-105"
              style={{ background: 'var(--cta)', boxShadow: 'var(--cta-shadow)' }}>
              <Plus size={15} />
              <span className="hidden sm:inline">Nueva receta</span>
              <span className="sm:hidden">Nueva</span>
            </button>
          ) : (
            <button onClick={openNew}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all hover:scale-105"
              style={{ background: 'linear-gradient(135deg, #f97316, #ea580c)', boxShadow: '0 4px 16px rgba(249,115,22,0.25)' }}>
              <Plus size={15} />
              <span className="hidden sm:inline">Nuevo combo</span>
              <span className="sm:hidden">Nuevo</span>
            </button>
          )}
        </div>
      </div>

      {/* TABS: los tres niveles de receta + combos */}
      <div className="flex gap-4 border-b overflow-x-auto" style={{ borderColor: 'var(--border)' }}>
        {[
          ...TIPOS_RECETA.map(t => ({ id: t.id, label: t.label, icon: ChefHat, color: 'var(--accent)', count: contarTipo(t.id) })),
          { id: 'reventa', label: 'Bebidas y reventa', icon: Wine, color: '#0ea5e9', count: contarTipo('reventa') },
          { id: 'combos', label: 'Combos', icon: Package, color: '#f97316', count: combos.length },
        ].map(t => {
          const active = activeTab === t.id
          const TabIcon = t.icon
          return (
            <button key={t.id}
              onClick={() => setActiveTab(t.id)}
              className="pb-3 text-sm font-medium flex items-center gap-2 transition-colors relative whitespace-nowrap"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              <TabIcon size={16} style={{ color: active ? t.color : 'inherit' }} />
              {t.label}
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                style={{ background: 'var(--bg-input)', color: 'var(--text-muted)' }}>{t.count}</span>
              {active && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 rounded-t-full" style={{ background: t.color }} />
              )}
            </button>
          )
        })}
      </div>

      {/* Controles: Stats y Buscador */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
        {/* Buscador */}
        <div className="relative w-full max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-xmuted)' }} />
          <input
            value={search} onChange={e => setSearch(e.target.value)}
            placeholder={esRecetas ? "Buscar receta…" : "Buscar combo…"}
            className="w-full pl-9 pr-4 py-2 rounded-lg text-sm outline-none transition-all"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
          />
        </div>

        {/* Stats rápidas */}
        {!loading && stats.total > 0 && (
          <div className="flex items-center gap-4 text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{stats.total}</span> {esRecetas ? 'recetas' : 'combos'}
            </span>
            {stats.bajoMargen > 0 && (
              <>
                <span className="w-1 h-1 rounded-full" style={{ background: 'var(--border)' }} />
                <span className="flex items-center gap-1" style={{ color: '#E34D6B' }}>
                  <AlertTriangle size={11} />
                  <span className="font-semibold">{stats.bajoMargen}</span> con margen bajo (&lt;30%, sin IVA)
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-xl text-sm"
          style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#E34D6B' }}>
          {error}
        </div>
      )}

      {/* ═══════ TABLA ═══════ */}
      <div className="flex-1 min-h-0 relative">
        {loading ? (
          <div className="space-y-2">
            {[1,2,3].map(i => <div key={i} className="skeleton h-14 rounded-lg" />)}
          </div>
        ) : (
          <>
            {esRecetas && filteredRecetas.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 border rounded-xl" style={{ borderColor: 'var(--border)' }}>
                <BookOpen size={36} style={{ color: 'var(--text-xmuted)' }} />
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  {search ? `Sin resultados para "${search}"` : activeTab === 'reventa' ? 'No hay bebidas ni artículos de reventa todavía' : 'No hay recetas todavía'}
                </p>
                {!search && (
                  <button onClick={openNew} className="text-xs" style={{ color: 'var(--accent-lift)' }}>
                    + Crear primera receta
                  </button>
                )}
              </div>
            ) : activeTab === 'combos' && filteredCombos.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-3 border rounded-xl" style={{ borderColor: 'var(--border)' }}>
                <Package size={36} style={{ color: 'var(--text-xmuted)' }} />
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  {search ? `Sin resultados para "${search}"` : 'No hay combos todavía'}
                </p>
                {!search && (
                  <button onClick={openNew} className="text-xs" style={{ color: '#f97316' }}>
                    + Crear primer combo
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-xl overflow-hidden shadow-sm"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', boxShadow: 'var(--shadow-card)' }}>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)' }}>
                        <th className="w-10" />
                        {esRecetas ? (
                          [activeTab === 'reventa' ? 'Bebida / artículo' : 'Receta', esTabFinal ? 'Producto' : 'Stock', 'Ing.', 'Costo', 'Venta', 'Margen sin IVA', ''].map((h, i) => (
                            <th
                              key={i}
                              className={`px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-left whitespace-nowrap
                                ${i === 1 ? 'hidden md:table-cell' : ''}
                                ${i === 2 ? 'hidden sm:table-cell text-center' : ''}
                                ${i === 4 ? 'hidden md:table-cell' : ''}
                                ${i === 5 ? 'hidden sm:table-cell' : ''}
                              `}
                              style={{ color: 'var(--text-xmuted)' }}
                            >
                              {h}
                            </th>
                          ))
                        ) : (
                          ['Combo', 'Producto', 'Piezas', 'Costo', 'Venta', 'Margen sin IVA', ''].map((h, i) => (
                            <th
                              key={i}
                              className={`px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-left whitespace-nowrap
                                ${i === 1 ? 'hidden md:table-cell' : ''}
                                ${i === 2 ? 'hidden sm:table-cell text-center' : ''}
                                ${i === 4 ? 'hidden md:table-cell' : ''}
                                ${i === 5 ? 'hidden sm:table-cell' : ''}
                              `}
                              style={{ color: 'var(--text-xmuted)' }}
                            >
                              {h}
                            </th>
                          ))
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {esRecetas ? (
                        filteredRecetas.map(r => (
                          <RecetaRow
                            key={r.id}
                            receta={r}
                            recetas={recetas}
                            esFinal={esTabFinal}
                            stockItem={esTabFinal ? null : stockDeReceta(r.id, recetas, stockItems)}
                            onEdit={openEdit}
                            onDuplicate={openDuplicate}
                            onDelete={handleDeleteTarget}
                          />
                        ))
                      ) : (
                        filteredCombos.map(c => (
                          <ComboRow key={c.id} combo={c} onEdit={openEdit} onDelete={handleDeleteTarget} />
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal crear/editar receta */}
      {esRecetas && (
        <RecetaModal
          open={modalOpen}
          onClose={() => { setModalOpen(false); setEditItem(null); setModalMode('create') }}
          receta={editItem}
          mode={modalMode}
          recetas={recetas}
          stockItems={stockItems}
          menuItems={menuItems}
          onSave={handleSaveReceta}
          costoIngrediente={costoIngrediente}
          defaultTipo={tipoDelTab}
          defaultReventa={activeTab === 'reventa'}
        />
      )}

      {/* Modal crear/editar combo */}
      {activeTab === 'combos' && (
        <ComboModal
          open={modalOpen}
          onClose={() => { setModalOpen(false); setEditItem(null) }}
          combo={editItem}
          recetasDisponibles={recetas}
          menuItems={menuItems}
          onSave={handleSaveCombo}
          costoPorcionReceta={costoPorcionReceta}
        />
      )}

      {/* Delete confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div className="relative w-full max-w-sm rounded-2xl p-6 space-y-4"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', boxShadow: '0 32px 64px rgba(0,0,0,0.3)' }}>
            <div className="text-center space-y-2">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center mx-auto"
                style={{ background: 'rgba(227,77,107,0.1)' }}>
                <Trash2 size={18} style={{ color: '#E34D6B' }} />
              </div>
              <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                ¿Eliminar {deleteTarget.type}?
              </p>
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                "<span style={{ color: 'var(--text-primary)' }}>{deleteTarget.data.nombre}</span>" se eliminará permanentemente.
              </p>
              {usanReceta.length > 0 && (
                <p className="text-xs text-left rounded-lg px-3 py-2" data-receta-en-uso
                  style={{ background: 'rgba(232,162,63,0.10)', border: '1px solid rgba(232,162,63,0.30)', color: 'var(--warn)' }}>
                  Ojo: {usanReceta.length === 1 ? 'un producto de la carta descuenta' : `${usanReceta.length} productos de la carta descuentan`} stock
                  por esta receta ({usanReceta.map(x => `${x.nombre} · ${etiquetaTipo(x.tipo)}`).join(', ')}).
                  Si la eliminás, {usanReceta.length === 1 ? 'deja' : 'dejan'} de descontar.
                </p>
              )}
            </div>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors"
                style={{ color: 'var(--text-muted)', border: '1px solid var(--border)' }}
              >Cancelar</button>
              <button onClick={handleDelete} disabled={deleting}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-60"
                style={{ background: 'linear-gradient(135deg, #E34D6B, #A82C42)' }}>
                {deleting ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
