import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, CreditCard, Edit2, Flame, HandCoins, History, Plus, Repeat, Trash2 } from 'lucide-react'
import { useEgresos } from '../../hooks/useEgresos'
import { useProveedores } from '../../hooks/useProveedores'
import { useEmpleados } from '../../hooks/useEmpleados'
import { fmtMoney, fmtFecha, catLabel, catColor, localDateISO, DIAS_ANTES_DE_SER_DEUDA, naturalezaPendiente } from '../../lib/finanzas'
import EgresoModal from './EgresoModal'
import ConfirmDelete from './ConfirmDelete'
import HistorialPago from '../pagos/HistorialPago'
import RegistrarPagoModal from '../pagos/RegistrarPagoModal'
import GastosFijosModal from '../pagos/GastosFijosModal'
import { gastosFijosDisponibles } from '../../lib/gastosFijosApi'
import { resumenTarjeta, separarPendientes, textoCompras, textoFilaTarjeta } from '../../lib/tarjeta'
import { usePermisos } from '../../context/usePermisos'
import { useDonde } from '../../context/useDonde'
import PagarResumenModal from './PagarResumenModal'
import PagoParcialModal from '../pagos/PagoParcialModal'
import { admiteParcial, marcaParcial, tieneParciales } from '../../lib/pagoParcial'

// Proyección de pagos: lo pendiente de pagar, separado en dos naturalezas:
//
//   DEUDA       → ya venció, o vence dentro de los próximos 3 días.
//                 Es plata que hay que poner YA.
//   PROYECCIÓN  → vence a más de 3 días (o no tiene fecha).
//                 Es plata comprometida a futuro, no una deuda todavía.
//
// Un pendiente pasa de proyección a deuda solo, cuando el calendario lo
// alcanza. Se marca pagado editándolo con el lápiz.
//
// TARJETA DE CRÉDITO (18/11): los pendientes con medio "Tarjeta crédito" no
// son deuda con el proveedor (ya cobró): son compras que se pagan con el
// resumen. Van aparte, con su total, y "Pagar el resumen" los marca pagados
// juntos con la fecha del pago (src/lib/tarjeta.js).


function sumar(items) {
  return items.reduce((s, e) => s + Number(e.monto || 0), 0)
}

function sumarDias(iso, dias) {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + dias)
  return localDateISO(d)
}

// Diferencia en días entre hoy y un vencimiento 'YYYY-MM-DD' (negativo = vencido).
function diasHasta(vencimiento, hoy) {
  const a = new Date(`${hoy}T00:00:00`)
  const b = new Date(`${vencimiento}T00:00:00`)
  return Math.round((b - a) / 86400000)
}

function tiempoLabel(e, hoy) {
  if (!e.vencimiento) return 'sin fecha de vencimiento'
  const d = diasHasta(e.vencimiento, hoy)
  if (d < 0)  return `venció hace ${-d} día${d === -1 ? '' : 's'}`
  if (d === 0) return 'vence HOY'
  if (d === 1) return 'vence mañana'
  return `vence en ${d} días`
}

function FilaPendiente({ e, hoy, onEditar, onEliminar, onParcial = null, tarjeta = false }) {
  const urgente = !tarjeta && e.vencimiento && diasHasta(e.vencimiento, hoy) <= 0
  const [historial, setHistorial] = useState(false)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2.5"
      style={{ background: 'var(--bg-input)' }}>
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="h-9 w-1.5 flex-shrink-0 rounded-full" style={{ background: catColor(e.categoria) }} />
        <div className="min-w-0">
          <p className="truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
            {e.descripcion}
            {e.proveedor?.razon_social && <span style={{ color: 'var(--text-muted)' }}> · {e.proveedor.razon_social}</span>}
            {e.empleado?.nombre && <span style={{ color: 'var(--text-muted)' }}> · {e.empleado.nombre} {e.empleado.apellido || ''}</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px]" style={{ color: 'var(--text-xmuted)' }}>
            <span className="font-semibold rounded-full px-1.5 py-0.5"
              style={{ background: `${catColor(e.categoria)}22`, color: catColor(e.categoria) }}>
              {catLabel(e.categoria)}
            </span>
            {!tarjeta && e.vencimiento && <span>{fmtFecha(e.vencimiento)}</span>}
            {e.gasto_fijo_id && (
              <span data-gasto-fijo-chip className="flex items-center gap-0.5" title="Gasto fijo: se carga solo todos los meses">
                · <Repeat size={9} /> fijo
              </span>
            )}
            <span style={{ color: urgente ? '#F2708C' : 'var(--text-muted)', fontWeight: urgente ? 600 : 400 }}>
              · {tarjeta ? textoFilaTarjeta(e) : tiempoLabel(e, hoy)}
            </span>
            {marcaParcial(e) && (
              <span data-parcial-chip={marcaParcial(e).tipo} className="flex items-center gap-0.5 font-semibold"
                style={{ color: '#5FD3A3' }} title={marcaParcial(e).titulo}>
                · <HandCoins size={9} /> {marcaParcial(e).texto}
              </span>
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-shrink-0 items-center gap-1.5">
        {onParcial && admiteParcial(e) && (
          <button type="button" data-accion-parcial onClick={() => onParcial(e)}
            title="Pagar una parte de esta factura. Lo que resta sigue pendiente."
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
            <HandCoins size={12} /> Pago parcial
          </button>
        )}
        <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }} data-monto-fila>
          {tieneParciales(e) && (
            <span className="mr-1 text-[10px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-xmuted)' }}>resta</span>
          )}
          {fmtMoney(e.monto)}
        </span>
        <button onClick={() => setHistorial(v => !v)} title="Ver el historial de este pago"
          className="p-1 rounded-md transition-colors"
          style={{ color: historial ? 'var(--accent-lift)' : 'var(--text-xmuted)' }}
          onMouseEnter={ev => ev.currentTarget.style.background = 'var(--bg-hover)'}
          onMouseLeave={ev => ev.currentTarget.style.background = 'transparent'}>
          <History size={12} />
        </button>
        <button onClick={() => onEditar(e)} title="Editar / marcar pagado"
          className="p-1 rounded-md transition-colors" style={{ color: 'var(--text-xmuted)' }}
          onMouseEnter={ev => ev.currentTarget.style.background = 'var(--bg-hover)'}
          onMouseLeave={ev => ev.currentTarget.style.background = 'transparent'}>
          <Edit2 size={12} />
        </button>
        <button onClick={() => onEliminar(e)} title="Eliminar de la proyección"
          className="p-1 rounded-md transition-colors" style={{ color: 'var(--text-xmuted)' }}
          onMouseEnter={ev => { ev.currentTarget.style.background = 'rgba(242,112,140,0.12)'; ev.currentTarget.style.color = '#F2708C' }}
          onMouseLeave={ev => { ev.currentTarget.style.background = 'transparent'; ev.currentTarget.style.color = 'var(--text-xmuted)' }}>
          <Trash2 size={12} />
        </button>
      </div>

      {historial && (
        <div className="w-full pt-2" style={{ borderTop: '1px solid var(--border)' }}>
          <HistorialPago pagoId={e.id} />
        </div>
      )}
    </div>
  )
}

function Grupo({ titulo, color, items, hoy, onEditar, onEliminar, onParcial }) {
  if (items.length === 0) return null
  return (
    <div className="rounded-xl p-4"
      style={{ background: 'var(--bg-card)', border: `1px solid ${color}45`, boxShadow: 'var(--shadow-card)' }}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold" style={{ color }}>{titulo}</p>
        <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{fmtMoney(sumar(items))}</span>
      </div>
      <div className="space-y-1.5">
        {items.map(e => <FilaPendiente key={e.id} e={e} hoy={hoy} onEditar={onEditar} onEliminar={onEliminar} onParcial={onParcial} />)}
      </div>
    </div>
  )
}

export default function ProyeccionPagos() {
  // Sin rango: las cuentas por pagar importan todas, sea cual sea su fecha.
  const { pendientes, loading, error, actualizarEgreso, eliminarEgreso, refetch } = useEgresos(null, null)
  const { proveedores } = useProveedores()
  const { empleados } = useEmpleados()
  const [editando, setEditando] = useState(null)
  const [nueva, setNueva] = useState(false)
  const [borrando, setBorrando] = useState(null)
  const [aviso, setAviso] = useState(null)
  const [pagandoResumen, setPagandoResumen] = useState(false)
  // Pago parcial (SQL 68): la factura a la que se le está pagando una parte.
  const [parcial, setParcial] = useState(null)
  const { puedeEditar } = usePermisos()
  const donde = useDonde()
  const editable = puedeEditar('finanzas') || puedeEditar('pagos')
  const abrirParcial = editable ? (e) => { setAviso(null); setParcial(e) } : null
  // Gastos fijos (SQL 60): el botón aparece solo si la base los tiene.
  const [fijos, setFijos] = useState(false)
  const [verFijos, setVerFijos] = useState(false)
  useEffect(() => {
    let vivo = true
    gastosFijosDisponibles().then(ok => { if (vivo) setFijos(ok) }).catch(() => {})
    return () => { vivo = false }
  }, [])

  const hoy = localDateISO()

  // Lo de la tarjeta va aparte: no es deuda con el proveedor.
  const { tarjeta, resto } = useMemo(() => separarPendientes(pendientes), [pendientes])
  const enTarjeta = resumenTarjeta(tarjeta)

  const grupos = useMemo(() => {
    const limiteDeuda = sumarDias(hoy, DIAS_ANTES_DE_SER_DEUDA)
    const vencidos = [], porVencer = [], proyectados = [], sinFecha = []
    resto.forEach(e => {
      if (!e.vencimiento) sinFecha.push(e)
      else if (e.vencimiento < hoy) vencidos.push(e)
      else if (e.vencimiento <= limiteDeuda) porVencer.push(e)
      else proyectados.push(e)
    })
    return { vencidos, porVencer, proyectados, sinFecha }
  }, [resto, hoy])

  const totalDeuda = sumar(grupos.vencidos) + sumar(grupos.porVencer)
  const totalProyeccion = sumar(grupos.proyectados) + sumar(grupos.sinFecha)
  const cantDeuda = grupos.vencidos.length + grupos.porVencer.length
  const cantProyeccion = grupos.proyectados.length + grupos.sinFecha.length

  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-xl px-4 py-3 text-sm"
        style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
        <AlertTriangle size={14} /> {error}
      </div>
    )
  }
  if (loading) {
    return <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Lo que falta pagar: cuánto y cuándo. Los pagos ya hechos están en el Resumen.
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          {fijos && (
            <button onClick={() => { setAviso(null); setVerFijos(true) }}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
              <Repeat size={14} /> Gastos fijos
            </button>
          )}
          <button onClick={() => { setAviso(null); setNueva(true) }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white"
            style={{ background: 'var(--cta)' }}>
            <Plus size={14} /> Nueva proyección de pago
          </button>
        </div>
      </div>

      {aviso && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm"
          style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent-lift)' }}>
          <CheckCircle2 size={14} /> {aviso}
        </div>
      )}

      {/* Deuda vs proyección: dos números distintos, no una sola bolsa */}
      <div className={`grid grid-cols-1 gap-3 ${tarjeta.length > 0 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <div className="rounded-xl p-4"
          style={{ background: 'var(--bg-card)', border: `1px solid ${totalDeuda > 0 ? 'rgba(242,112,140,0.4)' : 'var(--border-card)'}`, boxShadow: 'var(--shadow-card)' }}>
          <div className="flex items-center gap-2">
            <Flame size={15} style={{ color: '#F2708C' }} />
            <p className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-xmuted)' }}>Deuda</p>
          </div>
          <p className="mt-1 text-3xl font-bold tracking-tight" style={{ color: totalDeuda > 0 ? '#F2708C' : '#3FBF8A' }}>
            {fmtMoney(totalDeuda)}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {totalDeuda > 0
              ? `${cantDeuda} pago${cantDeuda !== 1 ? 's' : ''} vencido${cantDeuda !== 1 ? 's' : ''} o por vencer en ${DIAS_ANTES_DE_SER_DEUDA} días`
              : 'Sin deudas: nada vencido ni por vencer'}
          </p>
        </div>
        <div className="rounded-xl p-4"
          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', boxShadow: 'var(--shadow-card)' }}>
          <div className="flex items-center gap-2">
            <CalendarClock size={15} style={{ color: '#7FA6F0' }} />
            <p className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-xmuted)' }}>Proyección</p>
          </div>
          <p className="mt-1 text-3xl font-bold tracking-tight" style={{ color: '#7FA6F0' }}>
            {fmtMoney(totalProyeccion)}
          </p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {cantProyeccion > 0
              ? `${cantProyeccion} pago${cantProyeccion !== 1 ? 's' : ''} comprometido${cantProyeccion !== 1 ? 's' : ''} a futuro — todavía no es deuda`
              : 'Nada comprometido a futuro'}
          </p>
        </div>
        {tarjeta.length > 0 && (
          <div className="rounded-xl p-4" data-total-tarjeta
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', boxShadow: 'var(--shadow-card)' }}>
            <div className="flex items-center gap-2">
              <CreditCard size={15} style={{ color: '#C9A0F2' }} />
              <p className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-xmuted)' }}>Tarjeta de crédito</p>
            </div>
            <p className="mt-1 text-3xl font-bold tracking-tight" style={{ color: '#C9A0F2' }}>
              {fmtMoney(enTarjeta.total)}
            </p>
            <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {textoCompras(enTarjeta.cantidad)} sin pagar · se pagan con el resumen
            </p>
          </div>
        )}
      </div>

      {pendientes.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ background: 'rgba(63,191,138,0.12)' }}>
            <CheckCircle2 size={22} style={{ color: '#3FBF8A' }} />
          </div>
          <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>No hay pagos pendientes</p>
          <button onClick={() => { setAviso(null); setNueva(true) }}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg transition-all"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
            + Cargar la primera
          </button>
        </div>
      ) : (
        <>
          <Grupo titulo="Deuda · vencidos" color="#F2708C"
            items={grupos.vencidos} hoy={hoy} onEditar={setEditando} onEliminar={setBorrando} onParcial={abrirParcial} />
          <Grupo titulo={`Deuda · vencen en los próximos ${DIAS_ANTES_DE_SER_DEUDA} días`} color="#E8A23F"
            items={grupos.porVencer} hoy={hoy} onEditar={setEditando} onEliminar={setBorrando} onParcial={abrirParcial} />
          <Grupo titulo="Proyección · más adelante" color="#7FA6F0"
            items={grupos.proyectados} hoy={hoy} onEditar={setEditando} onEliminar={setBorrando} onParcial={abrirParcial} />
          <Grupo titulo="Proyección · sin fecha de vencimiento" color="#94a3b8"
            items={grupos.sinFecha} hoy={hoy} onEditar={setEditando} onEliminar={setBorrando} onParcial={abrirParcial} />
          {tarjeta.length > 0 && (
            <div className="rounded-xl p-4" data-seccion-tarjeta
              style={{ background: 'var(--bg-card)', border: '1px solid rgba(201,160,242,0.35)', boxShadow: 'var(--shadow-card)' }}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: '#C9A0F2' }}>
                    <CreditCard size={14} /> Tarjeta de crédito · se pagan con el resumen
                  </p>
                  <p className="text-[10px]" style={{ color: 'var(--text-xmuted)' }}>
                    El proveedor ya cobró: la plata sale cuando se paga la tarjeta. No es deuda vencida.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{fmtMoney(enTarjeta.total)}</span>
                  {editable && (
                    <button onClick={() => { setAviso(null); setPagandoResumen(true) }}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                      style={{ background: 'rgba(201,160,242,0.12)', color: '#C9A0F2', border: '1px solid rgba(201,160,242,0.35)' }}>
                      Pagar el resumen
                    </button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                {tarjeta.map(e => <FilaPendiente key={e.id} e={e} hoy={hoy} tarjeta onEditar={setEditando} onEliminar={setBorrando} />)}
              </div>
            </div>
          )}
          <p className="text-center text-[10px]" style={{ color: 'var(--text-xmuted)' }}>
            Un pago pasa de proyección a deuda solo, {DIAS_ANTES_DE_SER_DEUDA} días antes de su vencimiento ·
            para pagarlo registralo en {donde('pagos', 'Caja → Pagos')} o marcalo pagado con el lápiz
          </p>
        </>
      )}

      {nueva && (
        <RegistrarPagoModal
          estadoInicial="pendiente"
          modoProyeccion
          titulo="Nueva proyección de pago"
          onClose={() => setNueva(false)}
          onRegistrado={(mensaje) => { setAviso(mensaje); refetch() }}
        />
      )}

      {pagandoResumen && (
        <PagarResumenModal items={tarjeta} onClose={() => setPagandoResumen(false)}
          onPagado={(msg) => { if (msg) setAviso(msg); refetch() }} />
      )}

      {verFijos && (
        <GastosFijosModal onClose={() => setVerFijos(false)} onCambio={() => refetch()} />
      )}

      {parcial && (
        <PagoParcialModal factura={parcial} onClose={() => setParcial(null)}
          onPagado={(mensaje) => { setAviso(mensaje); refetch() }} />
      )}

      {editando && (
        <EgresoModal
          title={naturalezaPendiente(editando.vencimiento || null) === 'deuda'
            ? 'Editar deuda'
            : 'Editar proyección de pago'}
          initial={editando}
          proveedores={proveedores}
          empleados={empleados}
          onClose={() => setEditando(null)}
          onSave={async (form) => { await actualizarEgreso(editando.id, form) }}
        />
      )}

      {borrando && (
        <ConfirmDelete titulo="Eliminar de la proyección"
          mensaje={`¿Borrás "${borrando.descripcion}" por ${fmtMoney(borrando.monto)}? Se elimina del listado de pendientes, pero queda en el historial del pago con la fecha y quién lo hizo.`}
          onClose={() => setBorrando(null)}
          onConfirm={async () => { await eliminarEgreso(borrando.id) }} />
      )}
    </div>
  )
}
