import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, ChevronDown, ChevronRight, Link2, Loader2, Search, Unplug, X } from 'lucide-react'
import Buscador from '../ui/Buscador'
import VinculosStockSection from '../menu/VinculosStockSection'
import { useOpcionesVinculo, destinoDeVinculo, vinculoDeDestino } from '../../hooks/useVinculosStock'
import { usePermisos } from '../../context/usePermisos'
import {
  ESTADOS_PENDIENTES, PERIODOS_CONTROL, agruparSueltos, candidatosDeGrupos, cantidadCorta, etiquetaTipo,
  filtrarProductos, motivoPendiente, productosParecidos, rangoControl, resumenControl, sugerenciasDeProducto, textoBaja,
} from '../../lib/controlDescuento'
import {
  agregarVinculosAProducto, cargarControlDescuento, cargarProductosDeCarta, guardarVinculosDeProducto,
  leerVariantesDeProducto, leerVinculosDeProducto, marcarSinStock,
} from '../../lib/controlDescuentoApi'

// Control de descuento de stock (SQL 64). El stock baja al cerrar un pedido
// según lo que cada producto de la carta tiene en «Stock que descuenta». Un
// producto sin nada cargado se vende y no baja nada, sin dar error: esta
// pantalla muestra qué se vendió y si descontó, y deja conectar lo que falta
// sin pasar producto por producto por Menú.

const fechaCorta = (iso) => {
  const [a, m, d] = String(iso || '').slice(0, 10).split('-')
  return d ? `${d}/${m}/${a}` : ''
}
const fechaHora = (ts) => ts
  ? new Date(ts).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '')
  : ''

const CHIP_OK = { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
const CHIP = { background: 'var(--bg-input)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }
const CONTROL = { background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }

function Kpi({ id, label, value, detalle, color }) {
  return (
    <div className="rounded-xl px-4 py-3" data-cd-kpi={id} style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)' }}>
      <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{label}</p>
      <p className="text-xl font-bold tabular-nums leading-tight" style={{ color: color || 'var(--text-primary)' }}>{value}</p>
      {detalle && <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>{detalle}</p>}
    </div>
  )
}

function TipoTag({ tipo }) {
  return (
    <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
      style={{ background: 'var(--bg-input)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
      {etiquetaTipo(tipo)}
    </span>
  )
}

// Editor de «Stock que descuenta» de un producto, el mismo de Menú.
function EditorVinculos({ producto, onGuardado, onCancelar }) {
  const [carga, setCarga] = useState({ lista: false, error: null, variantes: [] })
  const [filas, setFilas] = useState([])
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let vivo = true
    Promise.all([leerVariantesDeProducto(producto.menu_item_id), leerVinculosDeProducto(producto.menu_item_id)])
      .then(([variantes, vinculos]) => {
        if (!vivo) return
        const orden = variantes.map(v => v.id)
        const iniciales = vinculos.map(v => {
          const idx = v.variante_id ? orden.indexOf(v.variante_id) : -1
          return { destino: destinoDeVinculo(v), cantidad: String(parseFloat(v.cantidad) || 1), varianteIdx: idx >= 0 ? idx : null }
        })
        setFilas(iniciales.length > 0 ? iniciales : [{ destino: '', cantidad: '1', varianteIdx: null }])
        setCarga({ lista: true, error: null, variantes })
      })
      .catch(e => { if (vivo) setCarga({ lista: false, error: e.message, variantes: [] }) })
    return () => { vivo = false }
  }, [producto.menu_item_id])

  const guardar = async () => {
    if (filas.some(f => !f.destino || !(parseFloat(f.cantidad) > 0))) {
      setError('Elegí qué baja y una cantidad mayor a cero en cada fila (o sacá la fila).')
      return
    }
    setGuardando(true); setError(null)
    const payload = filas.map(f => ({
      ...vinculoDeDestino(f.destino),
      cantidad: parseFloat(f.cantidad),
      variante_id: f.varianteIdx === null || f.varianteIdx === undefined ? null : (carga.variantes[f.varianteIdx]?.id || null),
    }))
    const err = await guardarVinculosDeProducto(producto.menu_item_id, payload)
    setGuardando(false)
    if (err) setError(err.message || 'No se pudo guardar.')
    else onGuardado()
  }

  if (carga.error) {
    return <p className="text-xs" style={{ color: 'var(--bad)' }}>No pude leer lo que descuenta este producto: {carga.error}</p>
  }
  if (!carga.lista) {
    return <p className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}><Loader2 size={12} className="animate-spin" /> Cargando…</p>
  }
  return (
    <div className="space-y-2" data-cd-editor>
      <VinculosStockSection open vinculos={filas} onChange={setFilas} variantes={carga.variantes} />
      {error && <p className="text-xs" style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="rounded-lg px-3 py-1.5 text-xs font-medium"
          style={{ color: 'var(--text-muted)', border: '1px solid var(--border)' }}>Cancelar</button>
        <button type="button" onClick={guardar} disabled={guardando} data-cd-guardar
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          style={{ background: 'var(--cta)' }}>
          {guardando ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Guardar
        </button>
      </div>
    </div>
  )
}

function FilaProducto({ p, sugerencias, editable, ocupado, abierto, onAplicar, onNoLleva, onVolver, onEditar, onCerrarEditor, onGuardado }) {
  const pendiente = ESTADOS_PENDIENTES.includes(p.estado)
  return (
    <div className="rounded-xl px-3 py-2.5 space-y-2" data-cd-fila={`${p.nombre}|${p.tipo}`} data-cd-estado={p.estado}
      style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)' }}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>{p.nombre}</span>
        <TipoTag tipo={p.tipo} />
        {p.categoria && <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{p.categoria}</span>}
        {p.activo === false && <span className="text-[11px] italic" style={{ color: 'var(--text-xmuted)' }}>oculto</span>}
        <span className="ml-auto text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          <b>{cantidadCorta(p.unidades)}</b> vendid{p.unidades === 1 ? 'a' : 'as'}
        </span>
      </div>

      {p.estado === 'descuenta' && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          <span style={{ color: 'var(--ok)' }}>Baja:</span> {textoBaja(p)}
        </p>
      )}
      {p.estado === 'receta_vacia' && <p className="text-xs" style={{ color: 'var(--warn)' }}>{motivoPendiente(p)}</p>}
      {p.estado === 'no_aplica' && (
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Marcado como que no lleva stock.</p>
      )}

      {abierto ? (
        <EditorVinculos producto={p} onGuardado={onGuardado} onCancelar={onCerrarEditor} />
      ) : editable && (
        <div className="flex flex-wrap items-center gap-2">
          {p.estado === 'sin_vinculo' && sugerencias.map(s => (
            <button key={s.id} type="button" disabled={ocupado} onClick={() => onAplicar(p, s)}
              data-cd-sugerencia={s.tipo} title={s.detalle}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold disabled:opacity-50"
              style={CHIP_OK}>
              <Link2 size={12} className="flex-shrink-0" />
              <span className="min-w-0">
                {s.titulo}
                <span className="block text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>{s.detalle}</span>
              </span>
            </button>
          ))}
          {p.estado !== 'no_aplica' && (
            <button type="button" disabled={ocupado} onClick={() => onEditar(p)} data-cd-elegir
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50" style={CHIP}>
              {p.estado === 'descuenta' ? 'Cambiar' : p.estado === 'receta_vacia' ? 'Cambiar qué descuenta' : sugerencias.length > 0 ? 'Elegir otra cosa…' : 'Elegir qué descuenta…'}
            </button>
          )}
          {pendiente && (
            <button type="button" disabled={ocupado} onClick={() => onNoLleva(p)} data-cd-no-lleva
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
              style={{ color: 'var(--text-muted)', border: '1px dashed var(--border)' }}
              title="Para cubierto, promociones y servicios: deja de figurar como pendiente">
              No lleva stock
            </button>
          )}
          {p.estado === 'no_aplica' && (
            <button type="button" disabled={ocupado} onClick={() => onVolver(p)} data-cd-volver
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50" style={CHIP}>
              Sí lleva stock
            </button>
          )}
          {ocupado && <Loader2 size={13} className="animate-spin" style={{ color: 'var(--text-muted)' }} />}
        </div>
      )}
    </div>
  )
}

function FilaSuelto({ s, parecidos, gruposCarta, editable, ocupado, onConectar }) {
  const [eligiendo, setEligiendo] = useState(false)
  const [productoId, setProductoId] = useState('')
  const [cantidad, setCantidad] = useState('1')
  return (
    <div className="rounded-lg px-3 py-2 space-y-1.5" data-cd-suelto={s.nombre} style={{ border: '1px solid var(--border)' }}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{s.nombre}</span>
        <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
          hay {cantidadCorta(s.stock_actual)} {s.unidad || ''}
        </span>
      </div>
      {s.en_recetas.length > 0 && (
        <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Está en {s.en_recetas.length === 1 ? 'la receta' : 'las recetas'} {s.en_recetas.map(n => `«${n}»`).join(', ')},
          {' '}que ningún producto de la carta usa.
        </p>
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          {parecidos.map(c => (
            <button key={c.value} type="button" disabled={ocupado} onClick={() => onConectar(s, c.value, 1)}
              data-cd-conectar={`${c.label}|${c.tipo}`}
              title={c.exacta ? 'Se llama igual' : 'Se llama parecido: revisá que sea ese'}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50" style={CHIP_OK}>
              <Link2 size={12} /> Lo baja «{c.label}» · {etiquetaTipo(c.tipo)}
            </button>
          ))}
          {!eligiendo ? (
            <button type="button" disabled={ocupado} onClick={() => setEligiendo(true)} data-cd-elegir-producto
              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50" style={CHIP}>
              Elegir el producto…
            </button>
          ) : (
            <div className="flex w-full flex-wrap items-center gap-2">
              <div className="min-w-[14rem] flex-1">
                <Buscador value={productoId} onChange={setProductoId} grupos={gruposCarta} allowEmpty={false}
                  placeholder="Producto de la carta que lo vende…" compact />
              </div>
              <span className="text-[10px] font-medium uppercase" style={{ color: 'var(--text-xmuted)' }}>baja</span>
              <input type="number" min="0.001" step="any" value={cantidad} onChange={e => setCantidad(e.target.value)}
                className="rounded-lg px-2 py-1.5 text-center text-xs outline-none" style={{ ...CONTROL, width: 64 }}
                aria-label="Cantidad que baja por unidad vendida" />
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{s.unidad || 'u'} por venta</span>
              <button type="button" disabled={ocupado || !productoId || !(parseFloat(cantidad) > 0)}
                onClick={() => onConectar(s, productoId, parseFloat(cantidad))} data-cd-conectar-elegido
                className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" style={{ background: 'var(--cta)' }}>
                Conectar
              </button>
              <button type="button" onClick={() => setEligiendo(false)} className="text-xs" style={{ color: 'var(--text-muted)' }}>Cancelar</button>
            </div>
          )}
          {ocupado && <Loader2 size={13} className="animate-spin" style={{ color: 'var(--text-muted)' }} />}
        </div>
      )}
    </div>
  )
}

export default function ControlDescuentoModal({ open, onClose, onCambio }) {
  const { puedeEditar } = usePermisos()
  const editable = puedeEditar('menu') || puedeEditar('recetas')

  const [periodo, setPeriodo] = useState('30')
  const [estado, setEstado] = useState({ cargando: false, disponible: true, control: null, error: null })
  const [version, setVersion] = useState(0)
  const [tab, setTab] = useState('pendientes')
  const [tipo, setTipo] = useState('todos')
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(null)      // menu_item_id con el editor abierto
  const [ocupado, setOcupado] = useState(null)      // id de la fila que está guardando
  const [aviso, setAviso] = useState(null)
  const [carta, setCarta] = useState(null)
  const [categoriasAbiertas, setCategoriasAbiertas] = useState({})
  const [verDias, setVerDias] = useState(false)

  const { grupos } = useOpcionesVinculo(open)
  const candidatos = useMemo(() => candidatosDeGrupos(grupos), [grupos])

  useEffect(() => {
    if (!open) return undefined
    let vivo = true
    const { desde, hasta } = rangoControl(PERIODOS_CONTROL.find(p => p.id === periodo)?.dias || 30)
    setEstado(e => ({ ...e, cargando: true, error: null }))
    cargarControlDescuento(desde, hasta)
      .then(res => { if (vivo) setEstado({ cargando: false, disponible: res.disponible, control: res.control, error: null }) })
      .catch(err => { if (vivo) setEstado(e => ({ ...e, cargando: false, error: err.message })) })
      // La fila que estaba guardando se libera recién con la lista nueva: así
      // no se puede tocar dos veces lo mismo mientras se actualiza.
      .finally(() => { if (vivo) setOcupado(null) })
    return () => { vivo = false }
  }, [open, periodo, version])

  // La carta completa solo hace falta para conectar ítems de Inventario.
  useEffect(() => {
    if (!open || tab !== 'sueltos' || carta) return undefined
    let vivo = true
    cargarProductosDeCarta().then(lista => { if (vivo) setCarta(lista) }).catch(e => { if (vivo) setAviso(e.message) })
    return () => { vivo = false }
  }, [open, tab, carta])

  const control = estado.control
  const resumen = useMemo(() => (control ? resumenControl(control) : null), [control])

  const filas = useMemo(() => {
    if (!control) return []
    const estados = tab === 'pendientes' ? ESTADOS_PENDIENTES : tab === 'conectados' ? ['descuenta'] : ['no_aplica']
    return filtrarProductos(control.productos, { estados, tipo, texto })
  }, [control, tab, tipo, texto])

  const sugerencias = useMemo(() => {
    const m = new Map()
    if (tab !== 'pendientes') return m
    for (const p of filas) m.set(p.menu_item_id, p.estado === 'sin_vinculo' ? sugerenciasDeProducto(p, candidatos) : [])
    return m
  }, [filas, candidatos, tab])

  const gruposSueltos = useMemo(() => (control ? agruparSueltos(control.sueltos, texto) : []), [control, texto])
  const gruposCarta = useMemo(() => {
    const de = (t) => (carta || []).filter(p => p.tipo === t).map(p => ({
      value: p.id, label: p.nombre, detalle: `${p.categoria || ''}${p.activo === false ? ' · oculto' : ''}`,
    }))
    return [{ label: 'Carta', opciones: de('carta') }, { label: 'Delivery', opciones: de('delivery') }]
  }, [carta])

  const recargar = useCallback(() => { setVersion(v => v + 1); onCambio?.() }, [onCambio])

  // Una acción sobre una fila: mientras guarda no se puede tocar otra cosa de
  // esa fila. Salga bien o mal, se vuelve a leer el control (y ahí se libera).
  const hacer = async (id, accion) => {
    setOcupado(id); setAviso(null)
    try {
      await accion()
      onCambio?.()
    } catch (e) {
      setAviso(e.message || 'No se pudo guardar.')
    } finally {
      setVersion(v => v + 1)
    }
  }

  const aplicar = (p, s) => hacer(p.menu_item_id, async () => {
    // Si mientras tanto alguien lo conectó desde Menú, no se le suma nada encima.
    const actuales = await leerVinculosDeProducto(p.menu_item_id)
    if (actuales.length > 0) throw new Error(`«${p.nombre}» ya fue conectado desde otra pantalla. Actualicé la lista.`)
    const err = await guardarVinculosDeProducto(p.menu_item_id, s.vinculos)
    if (err) throw new Error(err.message || 'No se pudo guardar.')
  })

  const conectarSuelto = (s, productoId, cantidad) => hacer(s.stock_id, () =>
    agregarVinculosAProducto(productoId, [{ stock_id: s.stock_id, receta_id: null, variante_id: null, cantidad }]))

  if (!open) return null

  const tabs = control ? [
    { id: 'pendientes', label: 'Sin conectar', n: resumen.productosPendientes },
    { id: 'conectados', label: 'Descuentan', n: resumen.productosConectados },
    { id: 'no_aplica', label: 'No llevan stock', n: resumen.productosNoAplica },
    { id: 'sueltos', label: 'Inventario sin conectar', n: resumen.sueltos },
    ...(resumen.errores > 0 ? [{ id: 'errores', label: 'Errores', n: resumen.errores }] : []),
  ] : []
  const deProductos = ['pendientes', 'conectados', 'no_aplica'].includes(tab)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6"
      style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)' }}
      role="dialog" aria-modal="true" aria-label="Control de descuento de stock" data-control-descuento>
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl"
        style={{ background: 'var(--bg-app)', border: '1px solid var(--border-card)' }}>
        <div className="flex items-center justify-between gap-3 px-5 py-4"
          style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg" style={{ background: 'var(--accent-soft)' }}>
              <Unplug size={16} style={{ color: 'var(--accent-lift)' }} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Control de descuento de stock</h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Qué se vendió y si bajó el stock. Lo que no está conectado se vende y no baja nada.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-lg p-1.5" style={{ color: 'var(--text-muted)' }}>
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Ventas de los últimos</span>
            {PERIODOS_CONTROL.map(p => (
              <button key={p.id} type="button" onClick={() => setPeriodo(p.id)} data-cd-periodo={p.id}
                className="rounded-lg px-3 py-2 text-xs font-semibold" style={periodo === p.id ? CHIP_OK : CHIP}>
                {p.label}
              </button>
            ))}
            {estado.cargando && <Loader2 size={14} className="animate-spin" style={{ color: 'var(--text-muted)' }} />}
          </div>

          {!estado.disponible ? (
            <div className="flex items-start gap-2 rounded-xl px-4 py-3 text-sm" data-cd-falta-sql
              style={{ background: 'rgba(232,162,63,0.10)', border: '1px solid rgba(232,162,63,0.30)', color: 'var(--warn)' }}>
              <AlertTriangle size={15} className="mt-0.5 flex-shrink-0" />
              <span>Para ver este control falta correr el SQL 64 en Supabase. El resto de Inventario funciona igual.</span>
            </div>
          ) : estado.error && !control ? (
            <div className="rounded-xl px-4 py-3 text-sm"
              style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: 'var(--bad)' }}>
              {estado.error}
            </div>
          ) : !control ? null : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi id="unidades" label="Unidades vendidas" value={cantidadCorta(resumen.unidades)}
                  detalle={`en ${resumen.pedidos} pedido${resumen.pedidos === 1 ? '' : 's'} entregado${resumen.pedidos === 1 ? '' : 's'}`} />
                <Kpi id="descuentan" label="De productos conectados" value={cantidadCorta(resumen.descuentan)}
                  color={resumen.descuentan > 0 ? 'var(--ok)' : undefined}
                  detalle={resumen.pct === null ? 'Sin ventas en el período' : `${resumen.pct}% de lo vendido que lleva stock`} />
                <Kpi id="no" label="De productos sin conectar" value={cantidadCorta(resumen.no)}
                  color={resumen.no > 0 ? 'var(--bad)' : undefined}
                  detalle={`${resumen.productosPendientes} producto${resumen.productosPendientes === 1 ? '' : 's'}: se venden y no bajan nada`} />
                <Kpi id="errores" label="Pedidos con error" value={resumen.errores}
                  color={resumen.errores > 0 ? 'var(--bad)' : undefined}
                  detalle={resumen.errores > 0 ? 'Mirá la pestaña Errores' : 'El descuento no falló en ningún pedido'} />
              </div>

              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <button type="button" onClick={() => setVerDias(v => !v)} className="inline-flex items-center gap-1" data-cd-ver-dias>
                  {verDias ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  {resumen.pedidosConDescuento} de {resumen.pedidos} pedidos del período bajaron algo de stock al cerrarse
                  {control.pedidos.ultimo_descuento && <> · el último, el {fechaHora(control.pedidos.ultimo_descuento)}</>}
                  {resumen.noAplica > 0 && <> · {cantidadCorta(resumen.noAplica)} unidades son de productos que no llevan stock</>}
                </button>
                {verDias && (
                  <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-0.5 sm:grid-cols-3 lg:grid-cols-4" data-cd-dias>
                    {control.dias.map(d => (
                      <span key={d.fecha} className="tabular-nums">
                        {fechaCorta(d.fecha)}: <b style={{ color: d.con_descuento > 0 ? 'var(--text-secondary)' : 'var(--bad)' }}>{d.con_descuento}</b> de {d.entregados}
                      </span>
                    ))}
                    {control.dias.length === 0 && <span>No hubo pedidos entregados.</span>}
                  </div>
                )}
              </div>

              {control.pedidos.cobrados_sin_cerrar > 0 && (
                <p className="rounded-lg px-3 py-2 text-xs" style={{ border: '1px dashed var(--border)', color: 'var(--text-muted)' }}>
                  Hay {control.pedidos.cobrados_sin_cerrar} pedido{control.pedidos.cobrados_sin_cerrar === 1 ? '' : 's'} cobrado{control.pedidos.cobrados_sin_cerrar === 1 ? '' : 's'} pero sin cerrar: el stock baja recién cuando el pedido se cierra.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {tabs.map(t => (
                  <button key={t.id} type="button" onClick={() => { setTab(t.id); setAbierto(null) }} data-cd-tab={t.id}
                    className="rounded-lg px-3 py-2 text-xs font-semibold" style={tab === t.id ? CHIP_OK : CHIP}>
                    {t.label} <span className="tabular-nums opacity-70">({t.n})</span>
                  </button>
                ))}
              </div>

              {tab !== 'errores' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[12rem] flex-1">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-xmuted)' }} />
                    <input value={texto} onChange={e => setTexto(e.target.value)} placeholder="Buscar…" aria-label="Buscar"
                      className="w-full rounded-lg py-2 pl-8 pr-3 text-xs outline-none" style={CONTROL} />
                  </div>
                  {deProductos && (
                    <select value={tipo} onChange={e => setTipo(e.target.value)} aria-label="Carta o delivery"
                      className="rounded-lg px-3 py-2 text-xs outline-none" style={CONTROL}>
                      <option value="todos">Carta y delivery</option>
                      <option value="carta">Solo carta</option>
                      <option value="delivery">Solo delivery</option>
                    </select>
                  )}
                </div>
              )}

              {aviso && (
                <div className="rounded-xl px-4 py-2.5 text-xs" data-cd-aviso
                  style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: 'var(--bad)' }}>
                  {aviso}
                </div>
              )}
              {!editable && tab !== 'errores' && (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Para conectar productos hace falta permiso para editar Menú o Recetas.
                </p>
              )}

              {tab === 'pendientes' && (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Del más vendido al menos. La carta y el delivery son productos separados: cada uno se conecta por su lado.
                  Lo que conectes vale para las ventas de acá en adelante; lo ya vendido no se descuenta.
                </p>
              )}
              {tab === 'sueltos' && (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Ítems que se compran y que hoy ninguna venta ni producción baja. Los que se venden tal cual (una bebida)
                  hay que conectarlos con su producto de la carta. Los que no se venden (limpieza, descartables) quedan acá: se ajustan con el conteo.
                </p>
              )}

              {deProductos && (
                <div className="space-y-2" data-cd-lista={tab}>
                  {filas.map(p => (
                    <FilaProducto key={p.menu_item_id} p={p} editable={editable}
                      sugerencias={sugerencias.get(p.menu_item_id) || []}
                      ocupado={ocupado === p.menu_item_id} abierto={abierto === p.menu_item_id}
                      onAplicar={aplicar}
                      onNoLleva={x => hacer(x.menu_item_id, () => marcarSinStock(x.menu_item_id, true))}
                      onVolver={x => hacer(x.menu_item_id, () => marcarSinStock(x.menu_item_id, false))}
                      onEditar={x => setAbierto(x.menu_item_id)}
                      onCerrarEditor={() => setAbierto(null)}
                      onGuardado={() => { setAbierto(null); recargar() }} />
                  ))}
                  {filas.length === 0 && (
                    <p className="rounded-xl px-4 py-6 text-center text-sm" style={{ border: '1px dashed var(--border)', color: 'var(--text-muted)' }}>
                      {tab === 'pendientes'
                        ? (resumen.productosPendientes === 0 ? 'Todo lo que se vendió en el período tiene cargado qué descuenta.' : 'Nada con ese filtro.')
                        : tab === 'conectados'
                          ? (resumen.productosConectados === 0 ? 'Ningún producto vendido en el período descuenta stock.' : 'Nada con ese filtro.')
                          : 'Ningún producto marcado como que no lleva stock.'}
                    </p>
                  )}
                  {tab === 'pendientes' && control.libres.length > 0 && !texto && (
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }} data-cd-libres>
                      Además se vendieron renglones que no son productos de la carta (cargados a mano, o de un producto que se borró) y
                      no bajan stock: {control.libres.map(l => `${l.nombre} × ${cantidadCorta(l.unidades)}`).join(' · ')}.
                    </p>
                  )}
                </div>
              )}

              {tab === 'sueltos' && (
                <div className="space-y-3" data-cd-lista="sueltos">
                  {gruposSueltos.map(g => {
                    const abierta = categoriasAbiertas[g.categoria] ?? (g.bebidas || !!texto)
                    return (
                      <div key={g.categoria} className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)' }}>
                        <button type="button" data-cd-categoria={g.categoria}
                          onClick={() => setCategoriasAbiertas(c => ({ ...c, [g.categoria]: !abierta }))}
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {abierta ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          {g.categoria} <span className="text-xs font-normal tabular-nums" style={{ color: 'var(--text-muted)' }}>({g.items.length})</span>
                        </button>
                        {abierta && (
                          <div className="space-y-2 px-3 pb-3">
                            {g.items.map(s => (
                              <FilaSuelto key={s.stock_id} s={s} editable={editable} ocupado={ocupado === s.stock_id}
                                parecidos={carta ? productosParecidos(s.nombre, carta) : []}
                                gruposCarta={gruposCarta} onConectar={conectarSuelto} />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  {gruposSueltos.length === 0 && (
                    <p className="rounded-xl px-4 py-6 text-center text-sm" style={{ border: '1px dashed var(--border)', color: 'var(--text-muted)' }}>
                      {control.sueltos.length === 0 ? 'Todo lo que se compra lo baja alguna venta o producción.' : 'Nada con ese filtro.'}
                    </p>
                  )}
                </div>
              )}

              {tab === 'errores' && (
                <div className="space-y-2" data-cd-lista="errores">
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Pedidos que se cerraron pero el descuento falló. El pedido quedó bien cobrado; lo que no bajó es el stock.
                  </p>
                  {control.errores.map(e => (
                    <div key={e.pedido_id} className="rounded-lg px-3 py-2 text-xs" style={{ border: '1px solid var(--border)' }}>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Pedido #{e.numero}</span>
                      <span className="ml-2 tabular-nums" style={{ color: 'var(--text-muted)' }}>{fechaHora(e.fecha)}</span>
                      <p style={{ color: 'var(--bad)' }}>{e.error}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
