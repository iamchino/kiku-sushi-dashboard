import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, BadgeDollarSign, ListChecks, UserCog, Users, QrCode, AlertTriangle, ShieldCheck } from 'lucide-react'
import { useHoras } from '../hooks/useHoras'
import { useEmpleados } from '../hooks/useEmpleados'
import { shiftSemana, esSemanaActual } from '../lib/horas'
import LiquidacionSection from '../components/personal/LiquidacionSection'
import FichajesSection from '../components/personal/FichajesSection'
import UsuariosSection from '../components/personal/UsuariosSection'
import PuntosQRSection from '../components/personal/PuntosQRSection'
import PermisosSection from '../components/personal/PermisosSection'
import EmpleadosSection from '../components/personal/EmpleadosSection'
import AvisoCarnets from '../components/inicio/AvisoCarnets'
import { usePermisos } from '../context/usePermisos'

const SECCIONES = [
  { id: 'liquidacion', label: 'Liquidación', icon: BadgeDollarSign },
  { id: 'fichajes',    label: 'Fichajes',    icon: ListChecks },
  // Legajo del equipo (antes en Finanzas → Sueldos): la ficha de cada
  // empleado, sin pagos — esos van por Liquidación o Caja → Pagos.
  { id: 'empleados',   label: 'Empleados',   icon: Users },
  { id: 'usuarios',    label: 'Usuarios',    icon: UserCog },
  { id: 'qr',          label: 'QR del local', icon: QrCode },
  // El tab de permisos aparece solo para quien tiene el recurso 'permisos'.
  { id: 'permisos',    label: 'Permisos',    icon: ShieldCheck, recurso: 'permisos' },
]

// Personal: control de horas y liquidación semanal (lunes → domingo).
// Exclusivo del usuario de Finanzas (guard en App.jsx + RLS en la BD).
export default function PersonalPage() {
  const [refDate, setRefDate] = useState(() => new Date())
  // ?seccion=empleados (el aviso de carnets de Inicio lleva directo a la ficha).
  const [params] = useSearchParams()
  const [seccion, setSeccion] = useState(() => (SECCIONES.some(x => x.id === params.get('seccion')) ? params.get('seccion') : 'liquidacion'))

  const horas = useHoras(refDate)
  const { empleados } = useEmpleados()
  const { puede } = usePermisos()
  const secciones = SECCIONES.filter(s => !s.recurso || puede(s.recurso))

  const enCurso = esSemanaActual(horas.semana.inicio)
  const conSemana = seccion === 'liquidacion' || seccion === 'fichajes'

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>Personal</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Fichaje y horas · semana lunes → domingo · minutos exactos
          </p>
        </div>
      </div>

      {/* Carnets de manipulación por vencer (la pestaña Empleados tiene el detalle) */}
      {seccion !== 'empleados' && <AvisoCarnets onVer={() => setSeccion('empleados')} />}

      {/* Sub-tabs */}
      <section className="flex flex-wrap gap-2">
        {secciones.map(item => {
          const Icon = item.icon
          return (
            <button key={item.id} onClick={() => setSeccion(item.id)}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors"
              style={seccion === item.id
                ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                : { color: 'var(--text-secondary)', border: '1px solid var(--border)' }}>
              <Icon size={14} />
              {item.label}
            </button>
          )
        })}
      </section>

      {/* Navegador de semana (solo para secciones con período) */}
      {conSemana && (
        <div className="flex items-center justify-center gap-3">
          <button onClick={() => setRefDate(d => shiftSemana(d, -1))}
            className="p-1.5 rounded-lg transition-colors" style={{ border: '1px solid var(--border)', color: 'var(--text-muted)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <ChevronLeft size={16} />
          </button>
          <div className="text-center min-w-[210px]">
            <span className="text-sm font-semibold capitalize" style={{ color: 'var(--text-primary)' }}>
              {horas.semana.label}
            </span>
            {enCurso && (
              <span className="ml-2 text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)' }}>
                En curso
              </span>
            )}
          </div>
          <button onClick={() => setRefDate(d => shiftSemana(d, 1))} disabled={enCurso}
            className="p-1.5 rounded-lg transition-colors disabled:opacity-30" style={{ border: '1px solid var(--border)', color: 'var(--text-muted)' }}
            onMouseEnter={e => { if (!enCurso) e.currentTarget.style.background = 'var(--bg-hover)' }} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {horas.error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm"
          style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
          <AlertTriangle size={14} /> {horas.error}
        </div>
      )}

      {/* Contenido */}
      <div className="mt-1">
        {seccion === 'liquidacion' && <LiquidacionSection horas={horas} enCurso={enCurso} />}
        {seccion === 'fichajes'    && <FichajesSection horas={horas} empleados={empleados} />}
        {seccion === 'empleados'   && <EmpleadosSection />}
        {seccion === 'usuarios'    && <UsuariosSection empleados={empleados} />}
        {seccion === 'qr'          && <PuntosQRSection horas={horas} />}
        {seccion === 'permisos'    && puede('permisos') && <PermisosSection />}
      </div>
    </div>
  )
}
