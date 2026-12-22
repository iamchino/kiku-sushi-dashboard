import { useEffect, useState } from 'react'
import { Plus, Edit2, Trash2, Users, AlertTriangle, BadgeCheck } from 'lucide-react'
import { useEmpleados } from '../../hooks/useEmpleados'
import { fmtMoney } from '../../lib/finanzas'
import EmpleadoModal from '../finanzas/EmpleadoModal'
import ConfirmDelete from '../finanzas/ConfirmDelete'
import { avisosCarnet, estadoCarnet, sinCarnet } from '../../lib/carnet'
import { legajoNuevoDisponible } from '../../lib/carnetApi'
import { useDonde } from '../../context/useDonde'

const COLOR_CARNET = { vencido: '#F2708C', por_vencer: '#E8A23F' }

// Legajo del equipo (antes vivía en Finanzas → Sueldos). Acá queda SOLO la
// ficha de cada empleado: alta, edición y baja. Los pagos de sueldos van por
// el alta centralizada (Caja → Pagos o Liquidación) y el historial se ve en
// Finanzas → Resumen.
export default function EmpleadosSection() {
  const donde = useDonde()
  const { empleados, loading, error, crearEmpleado, actualizarEmpleado, eliminarEmpleado } = useEmpleados()
  const [empModal, setEmpModal] = useState(null)  // null | 'nuevo' | empleado
  const [delEmp, setDelEmp]     = useState(null)
  // Ficha nueva (SQL 63): fecha de nacimiento, domicilio y carnet de manipulación.
  const [legajoNuevo, setLegajoNuevo] = useState(false)
  useEffect(() => {
    let vivo = true
    legajoNuevoDisponible().then(ok => { if (vivo) setLegajoNuevo(ok) }).catch(() => {})
    return () => { vivo = false }
  }, [])
  const avisos = legajoNuevo ? avisosCarnet(empleados) : []
  const faltan = legajoNuevo ? sinCarnet(empleados) : 0

  const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
  const descPago = (emp) => {
    if (emp.frecuencia_pago === 'diario')
      return 'pago por día'
    if (emp.frecuencia_pago === 'semanal')
      return `pago semanal${emp.dia_pago_semana != null ? ` (${DIAS_SEMANA[emp.dia_pago_semana]})` : ''}`
    if (emp.frecuencia_pago === 'quincenal')
      return `quincenal${emp.dia_pago ? ` (día ${emp.dia_pago})` : ''}`
    return emp.dia_pago ? `pago día ${emp.dia_pago}` : null
  }

  const handleSaveEmp = async (form) => {
    if (empModal === 'nuevo') await crearEmpleado(form)
    else await actualizarEmpleado(empModal.id, form)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Ficha de cada empleado. Los sueldos se pagan desde Liquidación o {donde('pagos', 'Caja → Pagos')}.
        </p>
        <button onClick={() => setEmpModal('nuevo')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all"
          style={{ background: 'var(--cta)' }}>
          <Plus size={14} /> Nuevo empleado
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm"
          style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
          <AlertTriangle size={14} /> {error}
        </div>
      )}

      {/* Carnets de manipulación vencidos o por vencer (un mes antes) */}
      {!loading && avisos.length > 0 && (
        <div className="rounded-xl px-4 py-3 space-y-2" data-avisos-carnet
          style={{ background: 'rgba(232,162,63,0.08)', border: '1px solid rgba(232,162,63,0.25)' }}>
          <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: '#E8A23F' }}>
            <BadgeCheck size={14} /> Carnet de manipulación de alimentos · {avisos.length} para renovar
          </p>
          {avisos.map(a => (
            <div key={a.empleado.id} className="flex items-center justify-between gap-3 text-xs" data-aviso-carnet>
              <span className="min-w-0" style={{ color: 'var(--text-secondary)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>{a.empleado.nombre} {a.empleado.apellido || ''}</strong>
                {' · '}<span style={{ color: COLOR_CARNET[a.estado] }}>{a.texto}</span>
              </span>
              <button onClick={() => setEmpModal(a.empleado)} className="flex-shrink-0 text-[11px] font-semibold underline"
                style={{ color: 'var(--accent-lift)' }}>
                Cargar la fecha nueva
              </button>
            </div>
          ))}
        </div>
      )}
      {!loading && legajoNuevo && faltan > 0 && (
        <p className="text-[11px]" data-sin-carnet style={{ color: 'var(--text-xmuted)' }}>
          {faltan === 1 ? '1 empleado activo no tiene' : `${faltan} empleados activos no tienen`} cargado el vencimiento del carnet de manipulación: se carga con el lápiz.
        </p>
      )}

      {loading ? (
        <div className="space-y-2.5">{[1, 2].map(i => <div key={i} className="skeleton h-16 rounded-xl" />)}</div>
      ) : empleados.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ background: 'var(--accent-soft)' }}>
            <Users size={22} style={{ color: 'var(--accent-lift)' }} />
          </div>
          <p className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>No hay empleados cargados</p>
          <button onClick={() => setEmpModal('nuevo')}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg transition-all"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
            + Agregar el primero
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {empleados.map(emp => (
            <div key={emp.id} className="flex items-center justify-between rounded-xl px-4 py-3 gap-3"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-card)', opacity: emp.activo ? 1 : 0.6 }}>
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 text-xs font-bold"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)' }}>
                  {emp.nombre?.[0]?.toUpperCase()}{emp.apellido?.[0]?.toUpperCase() || ''}
                </div>
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                    {emp.nombre} {emp.apellido || ''}
                    {!emp.activo && <span className="ml-2 text-[10px]" style={{ color: 'var(--text-xmuted)' }}>(baja)</span>}
                  </p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    {emp.puesto && <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{emp.puesto}</span>}
                    {emp.sueldo_base > 0 && <span className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>· {emp.tipo_sueldo === 'hora' ? `${fmtMoney(emp.sueldo_base)}/h` : `base ${fmtMoney(emp.sueldo_base)}`}</span>}
                    {descPago(emp) && <span className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>· {descPago(emp)}</span>}
                    {legajoNuevo && emp.activo && (() => {
                      const e = estadoCarnet(emp.carnet_manipulacion_vence)
                      if (e.estado !== 'vencido' && e.estado !== 'por_vencer') return null
                      return (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold" data-chip-carnet={e.estado} title={e.texto}
                          style={{ background: e.estado === 'vencido' ? 'rgba(242,112,140,0.12)' : 'rgba(232,162,63,0.14)', color: COLOR_CARNET[e.estado] }}>
                          {e.corto}
                        </span>
                      )
                    })()}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button onClick={() => setEmpModal(emp)} className="p-1.5 rounded-lg transition-colors" style={{ color: 'var(--text-muted)' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <Edit2 size={13} />
                </button>
                <button onClick={() => setDelEmp(emp)} className="p-1.5 rounded-lg transition-colors" style={{ color: 'var(--text-muted)' }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(242,112,140,0.1)'; e.currentTarget.style.color = '#F2708C' }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-muted)' }}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {empModal && (
        <EmpleadoModal initial={empModal !== 'nuevo' ? empModal : null} onClose={() => setEmpModal(null)} onSave={handleSaveEmp}
          legajoNuevo={legajoNuevo} />
      )}
      {delEmp && (
        <ConfirmDelete titulo="Eliminar empleado"
          mensaje={`¿Eliminás a ${delEmp.nombre} ${delEmp.apellido || ''}? Los pagos ya registrados se conservan.`}
          onClose={() => setDelEmp(null)} onConfirm={() => eliminarEmpleado(delEmp.id)} />
      )}
    </div>
  )
}
