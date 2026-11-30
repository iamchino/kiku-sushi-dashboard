import { Infinity as InfinityIcon, AlertTriangle } from 'lucide-react'
import {
  DIAS_CORTOS, LIBRE_TEXTO_MAX, ORDEN_SEMANA, avisosLibre, turnosLibreVigentes, vistaWebLibre,
} from '../../lib/kikuLibreHorario'

// Recuadro «Kiku Libre» de Configuración → Reservas (SQL 65): qué días se
// ofrece, en qué turnos se puede reservar y el renglón de horario que muestra
// su página en la web. Se guarda con el «Guardar cambios» de la pestaña.
//
// `estado`: { disponible, dias, slots, soloAlgunos, texto } (kikuLibreHorario.js)
export default function KikuLibreHorario({ estado, onChange, diasConfig, turnosNoche, ordenLlegada = [] }) {
  const card = { background: 'var(--bg-card)', border: '1px solid var(--border)' }
  const titulo = (
    <div className="flex items-center gap-2">
      <InfinityIcon size={14} style={{ color: 'var(--accent)' }} />
      <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Kiku Libre</p>
    </div>
  )

  if (!estado.disponible) {
    return (
      <div className="rounded-xl p-4 space-y-2" style={card} data-kiku-libre data-libre-falta-sql>
        {titulo}
        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Para cambiar desde acá los días y los turnos del Kiku Libre falta correr el SQL 65 en Supabase.
          Mientras tanto se ofrece como siempre: miércoles y jueves.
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
  const avisos = avisosLibre(estado, diasConfig, turnosNoche)
  const vigentes = turnosLibreVigentes(estado.soloAlgunos ? estado.slots : [], turnosNoche)
  const label = 'text-xs font-medium'

  return (
    <div className="rounded-xl p-4 space-y-4" style={card} data-kiku-libre>
      <div className="space-y-1.5">
        {titulo}
        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          Cuándo se puede reservar el Kiku Libre por la web. Lo usan el formulario de reservas y la página del
          Kiku Libre. No cambia lo que el local carga a mano desde Reservas.
        </p>
      </div>

      <div className="space-y-1.5">
        <p className={label} style={{ color: 'var(--text-secondary)' }}>Días en que se ofrece</p>
        <div className="flex flex-wrap gap-1.5">
          {ORDEN_SEMANA.map(d => (
            <button key={d} type="button" onClick={() => toggleDia(d)} aria-pressed={estado.dias.includes(d)}
              data-libre-dia={d}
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
            <input type="radio" name="libre-modo" checked={!estado.soloAlgunos} onChange={() => elegirModo(false)} data-libre-modo="todos" />
            En todos los turnos de noche
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="radio" name="libre-modo" checked={estado.soloAlgunos} onChange={() => elegirModo(true)} data-libre-modo="algunos" />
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
                  aria-pressed={activo} data-libre-turno={t}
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
          Son los turnos de noche de arriba (también los de orden de llegada). El Kiku Libre no se reserva en turnos de mediodía.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className={label} style={{ color: 'var(--text-secondary)' }} htmlFor="libre-texto">Horario que muestra la web</label>
        <input id="libre-texto" type="text" value={estado.texto} maxLength={LIBRE_TEXTO_MAX} data-libre-texto
          onChange={e => onChange({ ...estado, texto: e.target.value })}
          placeholder="De 20:00 a 23:40 hs (cierra la barra de sushi)"
          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
        <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>
          Es el renglón que aparece debajo de los días en la página del Kiku Libre. No se arma solo: si cambian los turnos, cambialo acá.
        </p>
      </div>

      {avisos.map((a, i) => (
        <div key={i} className="rounded-lg px-3 py-2 text-xs flex items-start gap-2" data-libre-aviso
          style={{ background: 'rgba(232,162,63,0.10)', border: '1px solid rgba(232,162,63,0.30)', color: 'var(--warn)' }}>
          <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {a}
        </div>
      ))}

      <div className="rounded-lg px-3 py-2 text-xs space-y-0.5" data-libre-vista
        style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
        <p><span style={{ color: 'var(--text-xmuted)' }}>En la página del Kiku Libre: </span>{vistaWebLibre(estado)}</p>
        <p><span style={{ color: 'var(--text-xmuted)' }}>Al reservar se puede elegir: </span>
          {vigentes.length ? vigentes.join(' · ') : 'ningún turno'}</p>
      </div>
    </div>
  )
}
