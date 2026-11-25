import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck } from 'lucide-react'
import { cargarAvisosCarnet } from '../../lib/carnetApi'

// Carnets de manipulación de alimentos vencidos o que vencen en el próximo
// mes (SQL 63). Va en Inicio y arriba de Personal (en cualquier pestaña menos
// Empleados, que tiene el suyo), solo para quien ve Personal; sin avisos, no
// aparece. Con `onVer` el botón no navega: lo resuelve quien lo usa.
const COLOR = { vencido: '#F2708C', por_vencer: '#E8A23F' }

export default function AvisoCarnets({ onVer = null }) {
  const [avisos, setAvisos] = useState([])

  useEffect(() => {
    let vivo = true
    cargarAvisosCarnet()
      .then(r => { if (vivo) setAvisos(r || []) })
      .catch(() => { if (vivo) setAvisos([]) })
    return () => { vivo = false }
  }, [])

  if (avisos.length === 0) return null
  return (
    <div className="rounded-2xl p-5 space-y-3" data-inicio-carnets
      style={{ background: 'rgba(232,162,63,0.06)', border: '1px solid rgba(232,162,63,0.3)' }}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: '#E8A23F' }}>
          <BadgeCheck size={16} /> Carnet de manipulación de alimentos: {avisos.length === 1 ? '1 para renovar' : `${avisos.length} para renovar`}
        </p>
        {onVer ? (
          <button type="button" onClick={onVer} className="flex items-center gap-1 text-xs font-semibold"
            style={{ color: 'var(--accent-lift)' }}>
            Ver en Empleados <ArrowRight size={13} />
          </button>
        ) : (
          <Link to="/personal?seccion=empleados" className="flex items-center gap-1 text-xs font-semibold"
            style={{ color: 'var(--accent-lift)' }}>
            Ver en Personal <ArrowRight size={13} />
          </Link>
        )}
      </div>
      <div className="space-y-1.5">
        {avisos.map(a => (
          <p key={a.empleado.id} className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            <strong style={{ color: 'var(--text-primary)' }}>{a.empleado.nombre} {a.empleado.apellido || ''}</strong>
            {' · '}<span style={{ color: COLOR[a.estado] }}>{a.texto}</span>
          </p>
        ))}
      </div>
    </div>
  )
}
