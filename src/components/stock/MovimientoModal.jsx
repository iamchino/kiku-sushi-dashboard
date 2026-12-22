import { useState, useEffect } from 'react'
import { X, Loader2, Minus, RotateCcw, Truck } from 'lucide-react'
import { CATEGORIAS_STOCK } from '../../hooks/useStock'
import { TIPOS_STOCK, normTipoStock } from '../../lib/stockNiveles'
import { useDonde } from '../../context/useDonde'

const TIPOS = [
  { id: 'entrada', label: 'Entrada', icon: Truck, color: '#3FBF8A', desc: 'Suma stock a mano, sin boleta. Si hay boleta, cargala en Caja → Pagos con sus productos: entra sola al stock.' },
  { id: 'ajuste', label: 'Ajuste', icon: RotateCcw, color: '#6B93E6', desc: 'Setea el stock exacto contado' },
  { id: 'merma', label: 'Merma', icon: Minus, color: '#E34D6B', desc: 'Resta stock por uso, perdida o ajuste' },
]

const emptyForm = (tipoStock = 'materia_prima') => ({
  nombre: '',
  stock_actual: '',
  stock_minimo: '',
  unidad: 'kg',
  proveedor: '',
  precio_unitario: '',
  rendimiento: '1',
  categoria: 'Almacen',
  tipo_stock: tipoStock,
  receta_id: '',
  notas: '',
})

export default function MovimientoModal({
  open,
  onClose,
  item,
  recetas = [],
  defaultTipoStock = 'materia_prima',
  // 'entrada' | 'ajuste' | 'merma' | null: abre el modal ya parado en ese
  // movimiento (botón "+" de la fila). null = editar datos.
  movimientoInicial = null,
  onSaveItem,
  onSaveMovimiento,
}) {
  const donde = useDonde()
  const [form, setForm] = useState(emptyForm(defaultTipoStock))
  const [registrarMov, setRegistrarMov] = useState(false)
  const [tipoMov, setTipoMov] = useState('entrada')
  const [cantidadMov, setCantidadMov] = useState('')
  const [notasMov, setNotasMov] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open) return

    setError(null)
    setRegistrarMov(Boolean(item && movimientoInicial))
    setTipoMov(movimientoInicial || 'entrada')
    setCantidadMov('')
    setNotasMov('')

    setForm(item ? {
      nombre: item.nombre || '',
      stock_actual: item.stock_actual ?? '',
      stock_minimo: item.stock_minimo ?? '',
      unidad: item.unidad || 'kg',
      proveedor: item.proveedor || '',
      precio_unitario: item.precio_unitario ?? '',
      rendimiento: item.rendimiento ?? '1',
      categoria: item.categoria || 'Almacen',
      tipo_stock: normTipoStock(item),
      receta_id: item.receta_id || '',
      notas: item.notas || '',
    } : emptyForm(defaultTipoStock))
  }, [open, item, defaultTipoStock, movimientoInicial])

  if (!open) return null

  // Elaborado = producción intermedia o servicio (viene de una receta).
  const isProduccion = normTipoStock(form) !== 'materia_prima'
  const actual = parseFloat(form.stock_actual || 0)
  const cant = parseFloat(cantidadMov) || 0
  const preview = tipoMov === 'ajuste'
    ? cant
    : tipoMov === 'entrada'
      ? actual + cant
      : Math.max(0, actual - cant)

  const inputStyle = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border)',
    color: 'var(--text-primary)',
  }

  const labelStyle = { color: 'var(--text-secondary)', fontSize: 12, fontWeight: 500 }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)

    if (registrarMov && (!cantidadMov || isNaN(cant) || cant <= 0)) {
      setError('Ingresa una cantidad valida para el movimiento.')
      setSaving(false)
      return
    }

    const finalStock = registrarMov ? preview : actual
    const stockForItemSave = item && registrarMov ? actual : finalStock

    const errItem = await onSaveItem({
      ...form,
      tipo_stock: normTipoStock(form),
      receta_id: isProduccion ? (form.receta_id || null) : null,
      proveedor: isProduccion ? null : (form.proveedor || null),
      categoria: isProduccion ? null : (form.categoria || 'Almacen'),
      precio_unitario: isProduccion ? 0 : (parseFloat(form.precio_unitario) || 0),
      rendimiento: isProduccion ? 1 : (parseFloat(form.rendimiento) || 1),
      stock_actual: stockForItemSave,
      stock_minimo: parseFloat(form.stock_minimo) || 0,
    })

    if (errItem) {
      setError(errItem.message || 'Error al guardar el item.')
      setSaving(false)
      return
    }

    if (item && registrarMov) {
      const errMov = await onSaveMovimiento({
        stockId: item.id,
        tipo: tipoMov,
        cantidad: cant,
        notas: notasMov,
      })
      if (errMov) {
        setError(errMov.message || 'Item guardado, pero fallo el historial.')
        setSaving(false)
        return
      }
    }

    setSaving(false)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-md rounded-2xl flex flex-col max-h-[90vh]"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          boxShadow: '0 32px 64px rgba(0,0,0,0.3)',
        }}
      >
        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
          <p className="font-semibold text-base" style={{ color: 'var(--text-primary)' }}>
            {item
              ? `Editar · ${TIPOS_STOCK.find(t => t.id === normTipoStock(form))?.label}`
              : `Nuevo · ${TIPOS_STOCK.find(t => t.id === normTipoStock(form))?.label}`}
          </p>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors"
            style={{ color: 'var(--text-muted)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {item && (
            <div className="rounded-xl p-4 space-y-3" style={{ background: 'var(--bg-input)', border: `1px solid ${registrarMov ? 'var(--accent-border)' : 'var(--border)'}` }}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: 'var(--text-muted)' }}>Stock actual</p>
                  <p className="text-2xl font-bold tabular-nums leading-tight" style={{ color: actual < 0 ? '#E34D6B' : 'var(--text-primary)' }}>
                    {actual.toLocaleString('es-AR', { maximumFractionDigits: 2 })} <span className="text-sm font-normal" style={{ color: 'var(--text-muted)' }}>{form.unidad}</span>
                  </p>
                </div>
                {registrarMov && (
                  <button type="button" onClick={() => { setRegistrarMov(false); setCantidadMov(''); setError(null) }}
                    className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                    No cambiar el stock
                  </button>
                )}
              </div>
              {actual < 0 && !registrarMov && (
                <p className="text-[11px] leading-relaxed" style={{ color: '#E34D6B' }}>
                  Quedó en negativo: se descontaron ventas o producciones sin haber cargado la compra. Cargá la
                  <strong> Entrada</strong> de lo que compraron, o un <strong>Ajuste</strong> con lo que hay contado.
                </p>
              )}
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                El stock se cambia con un movimiento, así queda en el historial quién, cuándo y cuánto:
              </p>
              <div className="grid grid-cols-3 gap-2">
                {TIPOS.map(t => {
                  const TIcon = t.icon
                  const active = registrarMov && tipoMov === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => { setTipoMov(t.id); setRegistrarMov(true); setError(null) }}
                      className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl transition-all"
                      style={{
                        background: active ? `${t.color}15` : 'var(--bg-card)',
                        border: `1px solid ${active ? t.color + '40' : 'var(--border)'}`,
                        color: active ? t.color : 'var(--text-secondary)',
                      }}
                    >
                      <TIcon size={14} />
                      <span className="text-[10px] font-semibold">{t.label}</span>
                    </button>
                  )
                })}
              </div>

              {registrarMov && (
                <div className="space-y-3 pt-1">
                  <p className="text-[10px] text-center" style={{ color: 'var(--text-muted)' }}>
                    {TIPOS.find(t => t.id === tipoMov)?.desc.replace('Caja → Pagos', donde('pagos', 'Caja → Pagos'))}
                  </p>
                  <div className="space-y-1.5">
                    <label style={labelStyle}>
                      {tipoMov === 'ajuste' ? 'Nuevo stock exacto' : 'Cantidad a sumar/restar'}
                      <span className="ml-1" style={{ color: 'var(--text-xmuted)' }}>({form.unidad})</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={cantidadMov}
                      onChange={e => setCantidadMov(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none text-center text-lg font-semibold"
                      style={{ ...inputStyle, background: 'var(--bg-card)' }}
                      placeholder="0"
                      autoFocus
                    />
                  </div>

                  {cantidadMov && !isNaN(cant) && (
                    <div className="flex items-center justify-between px-4 py-3 rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                      <div className="text-center flex-1">
                        <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Actual</p>
                        <p className="text-base font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{actual} {form.unidad}</p>
                      </div>
                      <div className="text-2xl font-light" style={{ color: 'var(--text-xmuted)' }}>→</div>
                      <div className="text-center flex-1">
                        <p className="text-xs mb-1" style={{ color: 'var(--text-muted)' }}>Nuevo</p>
                        <p className="text-base font-bold tabular-nums" style={{ color: preview < parseFloat(form.stock_minimo || 0) ? '#E34D6B' : '#3FBF8A' }}>
                          {preview.toFixed(2)} {form.unidad}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label style={labelStyle}>Notas del movimiento <span style={{ color: 'var(--text-xmuted)' }}>(opcional)</span></label>
                    <input
                      value={notasMov}
                      onChange={e => setNotasMov(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                      style={{ ...inputStyle, background: 'var(--bg-card)' }}
                      placeholder="Ej: bonificación del proveedor, devolución"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label style={labelStyle}>Nombre *</label>
            <input
              value={form.nombre}
              onChange={e => setForm(f => ({ ...f, nombre: e.target.value }))}
              required
              className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
              style={inputStyle}
              placeholder={isProduccion ? 'Ej: Shari preparado' : 'Ej: Salmon rosado'}
            />
          </div>

          <div className="space-y-1.5">
            <label style={labelStyle}>Tipo de stock</label>
            <div className="grid grid-cols-3 gap-2">
              {TIPOS_STOCK.map(t => {
                const active = form.tipo_stock === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setForm(f => ({ ...f, tipo_stock: t.id, receta_id: t.id !== 'materia_prima' ? f.receta_id : '', unidad: t.id === 'servicio' && !item ? 'roll' : f.unidad }))}
                    className="py-2 rounded-lg text-xs font-semibold transition-all"
                    style={active
                      ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                      : { background: 'var(--bg-input)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}
                  >
                    {t.corto}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={`grid ${item ? 'grid-cols-2' : 'grid-cols-3'} gap-3`}>
            {!item && (
              <div className="space-y-1.5">
                <label style={labelStyle}>Stock actual</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.stock_actual}
                  onChange={e => setForm(f => ({ ...f, stock_actual: e.target.value }))}
                  className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                  style={inputStyle}
                  placeholder="0"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label style={labelStyle}>{normTipoStock(form) === 'servicio' ? 'Objetivo' : 'Minimo'}</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.stock_minimo}
                onChange={e => setForm(f => ({ ...f, stock_minimo: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                style={inputStyle}
                placeholder="0"
              />
            </div>
            <div className="space-y-1.5">
              <label style={labelStyle}>Unidad</label>
              <select
                value={form.unidad}
                onChange={e => setForm(f => ({ ...f, unidad: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                style={inputStyle}
              >
                {[...new Set(['kg', 'g', 'u', 'l', 'ml', 'caja', 'paq', 'porc', 'roll', form.unidad].filter(Boolean))].map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>

          {!isProduccion && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label style={labelStyle}>Precio / unidad ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.precio_unitario}
                    onChange={e => setForm(f => ({ ...f, precio_unitario: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                    style={inputStyle}
                    placeholder="0.00"
                  />
                </div>
                <div className="space-y-1.5">
                  <label style={labelStyle}>Rendimiento (%)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={Math.round((parseFloat(form.rendimiento) || 1) * 100)}
                      onChange={e => setForm(f => ({ ...f, rendimiento: String((parseInt(e.target.value) || 100) / 100) }))}
                      className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                      style={inputStyle}
                      placeholder="100"
                    />
                    <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>%</span>
                  </div>
                </div>
              </div>

              {parseFloat(form.precio_unitario) > 0 && (
                <div className="flex items-center justify-between px-4 py-3 rounded-xl" style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}>
                  <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Costo real / {form.unidad}</span>
                  <span className="text-sm font-bold" style={{ color: 'var(--accent-lift)' }}>
                    ${((parseFloat(form.precio_unitario) || 0) / (parseFloat(form.rendimiento) || 1)).toFixed(2)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label style={labelStyle}>Categoria</label>
                  <select
                    value={form.categoria}
                    onChange={e => setForm(f => ({ ...f, categoria: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                    style={inputStyle}
                  >
                    {CATEGORIAS_STOCK.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label style={labelStyle}>Proveedor</label>
                  <input
                    value={form.proveedor}
                    onChange={e => setForm(f => ({ ...f, proveedor: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                    style={inputStyle}
                    placeholder="Nombre del proveedor"
                  />
                </div>
              </div>
            </>
          )}

          {isProduccion && (
            <div className="space-y-1.5">
              <label style={labelStyle}>Receta vinculada</label>
              <select
                value={form.receta_id}
                onChange={e => setForm(f => ({ ...f, receta_id: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-lg text-sm outline-none"
                style={inputStyle}
              >
                <option value="">Sin vincular</option>
                {recetas.map(r => (
                  <option key={r.id} value={r.id}>{r.nombre}</option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label style={labelStyle}>Notas (opcional)</label>
            <textarea
              value={form.notas}
              onChange={e => setForm(f => ({ ...f, notas: e.target.value }))}
              rows={2}
              className="w-full px-3 py-2.5 rounded-lg text-sm outline-none resize-none"
              style={inputStyle}
              placeholder="Observaciones"
            />
          </div>

          {error && <p className="text-xs" style={{ color: '#E34D6B' }}>{error}</p>}

          <div className="flex gap-3 pt-2 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl text-sm font-medium transition-colors"
              style={{ color: 'var(--text-muted)', border: '1px solid var(--border)' }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
              onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white transition-all disabled:opacity-50"
              style={{ background: 'var(--cta)', boxShadow: 'var(--cta-shadow)' }}
            >
              {saving ? <Loader2 size={16} className="animate-spin mx-auto" /> : (item ? (registrarMov ? `Registrar ${TIPOS.find(t => t.id === tipoMov)?.label.toLowerCase()} y guardar` : 'Guardar cambios') : 'Crear item')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
