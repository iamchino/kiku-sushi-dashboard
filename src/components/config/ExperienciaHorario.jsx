import { Infinity as InfinityIcon, Sparkles, AlertTriangle } from 'lucide-react'
import {
  DIAS_CORTOS, HORARIO_TEXTO_MAX, ORDEN_SEMANA, avisosHorario, turnosVigentes, vistaWeb,
} from '../../lib/experienciasHorario'

// Recuadro de una experiencia (Kiku Libre u Omakase) en Configuración →
// Reservas (SQL 65 y 66): qué días se ofrece, en qué turnos se puede reservar
// y el renglón de horario que muestra su página en la web. Se guarda con el
// «Guardar cambios» de la pestaña.
//
// `exp`: una entrada de EXPERIENCIAS_HORARIO (experienciasHorario.js)
// `estado`: { disponible, dias, slots, soloAlgunos, texto }
const ICONOS = { libre: InfinityIcon, omakase: Sparkles }

export default function ExperienciaHorario({ exp, estado, onChange, diasConfig, turnosNoche, ordenLlegada = [] }) {
  const card = { background: 'var(--bg-card)', border: '1px solid var(--border)' }
  const Icono = ICONOS[exp.id] || Sparkles
  const titulo = (
    <div className="flex items-center gap-2">
      <Icono size={14} style={{ color: 'var(--accent)' }} />
      <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>{exp.nombre}</p>
    </div>
  )

  if (!estado.disponible) {
    return (
      <div className="rounded-xl p-4 space-y-2" style={card} data-exp-horario={exp.id} data-exp-falta-sql>
        {titulo}
        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Para cambiar desde acá los días y los turnos {exp.delNombre} falta correr el SQL {exp.sql} en Supabase.
          Mientras tanto se ofrece como siempre: {exp.diasEnPalabras}.
        </p>
      </div>
    )
  }

  const chip = (activo) => activo
    ? { background: 'var(--accent)', color: '#fff', border: '1px solid var(--accent)' }
    : { background: 'var(--bg-input)', color: 'var(--text-secondary)', border: '1px solid var(--border)' }
  const toggleDia = (d) => onChange({
    ...estado,
    dias: estado.dias.includes(d) ? estado.dias.filter(x => x !== d) : [...estado.dias, d],
  })
  const toggleTurno = (t) => onChange({
    ...estado,
    slots: estado.slots.includes(t) ? estado.slots.filter(x => x !== t) : [...estado.slots, t],
  })
  // Al pasar a «Solo en estos» sin nada elegido, arrancan todos marcados: se
  // destildan los que no van (más fácil que tildar de cero).
  const elegirModo = (soloAlgunos) => onChange({
    ...estado,
    soloAlgunos,
    slots: soloAlgunos && !estado.slots.some(s => turnosNoche.includes(s)) ? [...turnosNoche] : estado.slots,
  })
  const avisos = avisosHorario(exp, estado, diasConfig, turnosNoche)
  const vigentes = turnosVigentes(estado.soloAlgunos ? estado.slots : [], turnosNoche)
  const label = 'text-xs font-medium'
  const idTexto = `horario-texto-${exp.id}`

  return (
    <div className="rounded-xl p-4 space-y-4" style={card} data-exp-horario={exp.id}>
      <div className="space-y-1.5">
        {titulo}
        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Cuándo se puede reservar {exp.elNombre} por la web. Lo usan el formulario de reservas y la
          página {exp.delNombre}. No cambia lo que el local carga a mano desde Reservas.
        </p>
      </div>

      <div className="space-y-1.5">
        <p className={label} style={{ color: 'var(--text-secondary)' }}>Días en que se ofrece</p>
        <div className="flex flex-wrap gap-1.5">
          {ORDEN_SEMANA.map(d => (
            <button key={d} type="button" onClick={() => toggleDia(d)} aria-pressed={estado.dias.includes(d)}
              data-exp-dia={d}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors" style={chip(estado.dias.includes(d))}>
              {DIAS_CORTOS[d]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        <p className={label} style={{ color: 'var(--text-secondary)' }}>Turnos en los que se puede reservar</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-primary)' }}>
          <label className="inline-flex items-center gap-1.5">
            <input type="radio" name={`modo-${exp.id}`} checked={!estado.soloAlgunos} onChange={() => elegirModo(false)} data-exp-modo="todos" />
            En todos los turnos de noche
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="radio" name={`modo-${exp.id}`} checked={estado.soloAlgunos} onChange={() => elegirModo(true)} data-exp-modo="algunos" />
            Solo en estos
          </label>
        </div>
        {turnosNoche.length === 0 ? (
          <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>Sin turnos de noche cargados.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {turnosNoche.map(t => {
              const activo = estado.soloAlgunos ? estado.slots.includes(t) : true
              return (
                <button key={t} type="button" disabled={!estado.soloAlgunos} onClick={() => toggleTurno(t)}
                  aria-pressed={activo} data-exp-turno={t}
                  title={ordenLlegada.includes(t) ? 'Por orden de llegada, sin mesa fija' : undefined}
                  className="px-2.5 py-1 rounded-lg text-xs tabular-nums transition-colors disabled:cursor-default"
                  style={{ ...chip(activo), opacity: estado.soloAlgunos ? 1 : 0.55 }}>
                  {t}
                </button>
              )
            })}
          </div>
        )}
        <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>
          Son los turnos de noche de arriba (también los de orden de llegada). {exp.elNombre.charAt(0).toUpperCase() + exp.elNombre.slice(1)} no se reserva en turnos de mediodía.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className={label} style={{ color: 'var(--text-secondary)' }} htmlFor={idTexto}>
          Horario que muestra la web{exp.textoOpcional ? ' (opcional)' : ''}
        </label>
        <input id={idTexto} type="text" value={estado.texto} maxLength={HORARIO_TEXTO_MAX} data-exp-texto
          onChange={e => onChange({ ...estado, texto: e.target.value })}
          placeholder={exp.textoOpcional ? 'Por ejemplo: Único turno, 21:00 hs' : exp.texto}
          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
        <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>
          {exp.textoOpcional
            ? `Si lo completás, aparece en la página ${exp.delNombre}, debajo de los días. Vacío, no se muestra nada.`
            : `Es el renglón que aparece debajo de los días en la página ${exp.delNombre}. No se arma solo: si cambian los turnos, cambialo acá.`}
        </p>
      </div>

      {avisos.map((a, i) => (
        <div key={i} className="rounded-lg px-3 py-2 text-xs flex items-start gap-2" data-exp-aviso
          style={{ background: 'rgba(232,162,63,0.10)', border: '1px solid rgba(232,162,63,0.30)', color: 'var(--warn)' }}>
          <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {a}
        </div>
      ))}

      <div className="rounded-lg px-3 py-2 text-xs space-y-0.5" data-exp-vista
        style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
        <p><span style={{ color: 'var(--text-xmuted)' }}>En la página {exp.delNombre}: </span>{vistaWeb(exp, estado)}</p>
        <p><span style={{ color: 'var(--text-xmuted)' }}>Al reservar se puede elegir: </span>
          {vigentes.length ? vigentes.join(' · ') : 'ningún turno'}</p>
      </div>
    </div>
  )
}
