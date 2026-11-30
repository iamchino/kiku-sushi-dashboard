import { useEffect, useMemo, useState } from 'react'
import {
  CalendarClock, Save, Loader2, CheckCircle2, AlertTriangle,
  Sun, Moon, Plus, X, UtensilsCrossed, Trash2, Truck, Timer,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import ExperienciaHorario from './ExperienciaHorario'
import {
  EXPERIENCIAS_HORARIO, horarioParaGuardar, leerHorario, turnosDeNoche, validarHorario,
} from '../../lib/experienciasHorario'

/**
 * Configuración de los horarios de reserva de la web.
 *
 * Dos tablas (lectura pública, escritura admin):
 *   • reservas_dias   (7 filas dow 0..6): qué franjas abre cada día
 *                      (mediodía / noche) y si ese día se toman pedidos
 *                      online (delivery / take away), que es independiente:
 *                      el lunes abre el salón pero no hay delivery.
 *   • reservas_config (fila única id=1): los turnos (slots) de cada franja y,
 *                      desde los SQL 65 y 66, los días y turnos del Kiku
 *                      Libre y del Omakase.
 *
 * El form de reservas de la web lee exactamente esto. Un día sin franjas no
 * toma reservas; un turno que se saca de acá desaparece del form.
 */

// dow 0=Dom .. 6=Sáb. Los ordenamos Lun→Dom para que se lea natural.
const DIAS = [
  { dow: 1, label: 'Lunes' },
  { dow: 2, label: 'Martes' },
  { dow: 3, label: 'Miércoles' },
  { dow: 4, label: 'Jueves' },
  { dow: 5, label: 'Viernes' },
  { dow: 6, label: 'Sábado' },
  { dow: 0, label: 'Domingo' },
]

// "HH:MM" válido (00:00–23:59)
const ES_HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

const ordenarSlots = (arr) =>
  [...new Set(arr)].filter(s => ES_HHMM.test(s)).sort()

export default function ReservasConfig() {
  const [loading, setLoading] = useState(true)
  const [dias, setDias] = useState([])          // [{dow, mediodia, noche, pedidos}]
  const [cfg, setCfg] = useState({ mediodia_slots: [], noche_slots: [], orden_llegada_slots: [], anticipacion_min_minutos: 0, anticipacion_max_dias: 30 })
  // Menús ofrecidos al reservar mediodía: [{id, nombre, precio, detalle[], activo}]
  const [menus, setMenus] = useState([])
  // Kiku Libre y Omakase: días, turnos y horario que muestra la web
  // (experienciasHorario.js). { libre: estado, omakase: estado }
  const [horarios, setHorarios] = useState(() => Object.fromEntries(
    Object.values(EXPERIENCIAS_HORARIO).map(exp => [exp.id, leerHorario(exp, null)])))
  const [saveState, setSaveState] = useState('idle')  // idle|saving|ok|error
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      const [d, c] = await Promise.all([
        supabase.from('reservas_dias').select('*'),
        supabase.from('reservas_config').select('*').eq('id', 1).maybeSingle(),
      ])
      if (!alive) return
      if (d.error) setError(d.error.message)
      if (c.error) setError(c.error.message)

      // Aseguramos las 7 filas aunque la tabla venga incompleta.
      const porDow = new Map((d.data || []).map(r => [r.dow, r]))
      setDias(DIAS.map(({ dow }) => ({
        dow,
        mediodia: Boolean(porDow.get(dow)?.mediodia),
        noche: Boolean(porDow.get(dow)?.noche),
        pedidos: Boolean(porDow.get(dow)?.pedidos),
      })))

      setCfg({
        mediodia_slots: c.data?.mediodia_slots || [],
        noche_slots: c.data?.noche_slots || [],
        orden_llegada_slots: c.data?.orden_llegada_slots || [],
        anticipacion_min_minutos: Number(c.data?.anticipacion_min_minutos ?? 0),
        anticipacion_max_dias: Number(c.data?.anticipacion_max_dias ?? 30),
      })
      setHorarios(Object.fromEntries(Object.values(EXPERIENCIAS_HORARIO)
        .map(exp => [exp.id, leerHorario(exp, c.data, turnosDeNoche(c.data))])))
      setMenus(Array.isArray(c.data?.menus_mediodia)
        ? c.data.menus_mediodia.map(m => ({
            id: m.id || crypto.randomUUID().slice(0, 8),
            nombre: m.nombre || '',
            precio: m.precio ?? '',
            detalle: Array.isArray(m.detalle) ? m.detalle.join('\n') : '',
            activo: m.activo !== false,
          }))
        : [])
      setLoading(false)
    })()
    return () => { alive = false }
  }, [])

  const setDia = (dow, franja, val) =>
    setDias(ds => ds.map(d => (d.dow === dow ? { ...d, [franja]: val } : d)))

  const addSlot = (key, hhmm) => {
    if (!ES_HHMM.test(hhmm)) { setError(`"${hhmm}" no es una hora válida (HH:MM, 24 h).`); return }
    setError(null)
    setCfg(c => ({ ...c, [key]: ordenarSlots([...c[key], hhmm]) }))
  }
  const removeSlot = (key, hhmm) =>
    setCfg(c => ({ ...c, [key]: c[key].filter(s => s !== hhmm) }))

  // ── Menús de mediodía ──────────────────────────────────────────────────────
  const setMenu = (id, campo, val) =>
    setMenus(ms => ms.map(m => (m.id === id ? { ...m, [campo]: val } : m)))
  const agregarMenu = () =>
    setMenus(ms => [...ms, {
      id: crypto.randomUUID().slice(0, 8),
      nombre: '', precio: '', detalle: '', activo: true,
    }])
  const eliminarMenu = (id) => setMenus(ms => ms.filter(m => m.id !== id))

  // Lo que se guarda en la base: nombre obligatorio, detalle por renglones.
  const menusParaGuardar = () => menus
    .filter(m => m.nombre.trim() !== '')
    .map(m => ({
      id: m.id,
      nombre: m.nombre.trim(),
      precio: m.precio === '' || m.precio === null ? null : Number(m.precio) || null,
      detalle: String(m.detalle || '').split('\n').map(s => s.trim()).filter(Boolean),
      activo: m.activo !== false,
    }))

  // Avisos de coherencia (no bloquean, solo orientan).
  const avisos = useMemo(() => {
    const out = []
    const algunMediodia = dias.some(d => d.mediodia)
    const algunaNoche = dias.some(d => d.noche)
    if (algunMediodia && cfg.mediodia_slots.length === 0)
      out.push('Tenés días con mediodía habilitado pero no cargaste ningún turno de mediodía: esos días no van a mostrar horarios.')
    if (algunaNoche && cfg.noche_slots.length === 0 && cfg.orden_llegada_slots.length === 0)
      out.push('Tenés noches habilitadas pero sin turnos de noche cargados.')
    if (!dias.some(d => d.pedidos))
      out.push('Ningún día tiene Pedidos prendido: la web no va a tomar pedidos de delivery ni take away (si la columna no existe todavía, corré la migración 20261012).')
    return out
  }, [dias, cfg])

  const noche = useMemo(() => turnosDeNoche(cfg), [cfg])

  const guardar = async () => {
    // Cada experiencia solo se manda si la base tiene sus columnas (SQL 65 / 66).
    const conSql = Object.values(EXPERIENCIAS_HORARIO).filter(exp => horarios[exp.id].disponible)
    const errorHorario = conSql.map(exp => validarHorario(exp, horarios[exp.id], noche)).find(Boolean)
    if (errorHorario) { setSaveState('error'); setError(errorHorario); return }
    setSaveState('saving'); setError(null)
    try {
      const upDias = supabase.from('reservas_dias').upsert(
        dias.map(d => ({ dow: d.dow, mediodia: d.mediodia, noche: d.noche, pedidos: d.pedidos })),
        { onConflict: 'dow' },
      )
      const upCfg = supabase.from('reservas_config').upsert({
        id: 1,
        mediodia_slots: ordenarSlots(cfg.mediodia_slots),
        noche_slots: ordenarSlots(cfg.noche_slots),
        orden_llegada_slots: ordenarSlots(cfg.orden_llegada_slots),
        anticipacion_min_minutos: Math.max(0, Math.min(1440, Math.round(Number(cfg.anticipacion_min_minutos) || 0))),
        anticipacion_max_dias: Math.max(1, Math.min(365, Math.round(Number(cfg.anticipacion_max_dias) || 30))),
        menus_mediodia: menusParaGuardar(),
        ...Object.assign({}, ...conSql.map(exp => horarioParaGuardar(exp, horarios[exp.id], noche))),
        updated_at: new Date().toISOString(),
      })
      const [rd, rc] = await Promise.all([upDias, upCfg])
      if (rd.error) throw rd.error
      if (rc.error) throw rc.error
      setSaveState('ok')
      setTimeout(() => setSaveState('idle'), 1800)
    } catch (err) {
      setSaveState('error')
      setError(err.message || 'No se pudo guardar.')
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-sm" style={{ color: 'var(--text-muted)' }}>
        <Loader2 size={16} className="animate-spin mr-2" /> Cargando…
      </div>
    )
  }

  const card = { background: 'var(--bg-card)', border: '1px solid var(--border)' }

  return (
    <div className="space-y-5">
      {/* Explicación */}
      <div className="rounded-xl p-4 text-xs leading-relaxed" style={{ ...card, color: 'var(--text-secondary)' }}>
        <p>
          <strong style={{ color: 'var(--text-primary)' }}>Horarios de reserva.</strong> Elegí qué días
          abren para reservar y en qué franja: <strong>mediodía</strong>, <strong>noche</strong>, o las dos.
          Los turnos (horas puntuales) de cada franja se editan más abajo y valen para todos los días
          que tengan esa franja. Un día sin franjas no toma reservas.
        </p>
      </div>

      {/* Días */}
      <div className="rounded-xl p-4 space-y-1" style={card}>
        <div className="flex items-center gap-2 mb-2">
          <CalendarClock size={14} style={{ color: 'var(--accent)' }} />
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            Franjas por día
          </p>
        </div>
        <p className="text-[11px] leading-relaxed pb-2" style={{ color: 'var(--text-muted)' }}>
          Es el calendario del local para toda la web. <strong style={{ color: 'var(--text-secondary)' }}>Mediodía</strong> y{' '}
          <strong style={{ color: 'var(--text-secondary)' }}>Noche</strong> son las reservas del salón (y el horario del pie de página).{' '}
          <strong style={{ color: 'var(--text-secondary)' }}>Pedidos</strong> es aparte: qué días se toman pedidos online de
          delivery y take away. Ej.: lunes con Noche prendida y Pedidos apagada = se reserva, pero no hay delivery.
        </p>
        {/* Encabezado */}
        <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-1 pb-1">
          <span />
          <span className="text-[10px] font-semibold uppercase tracking-wide text-center w-20" style={{ color: 'var(--text-xmuted)' }}>Mediodía</span>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-center w-20" style={{ color: 'var(--text-xmuted)' }}>Noche</span>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-center w-20" style={{ color: 'var(--text-xmuted)' }} title="Delivery y take away">Pedidos</span>
        </div>
        {dias.map(d => {
          const cerrado = !d.mediodia && !d.noche
          return (
            <div key={d.dow} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 py-1.5 rounded-lg"
              style={{ borderTop: '1px solid var(--border)' }}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium" style={{ color: cerrado ? 'var(--text-xmuted)' : 'var(--text-primary)' }}>
                  {DIAS.find(x => x.dow === d.dow)?.label}
                </span>
                {cerrado && <span className="text-[10px]" style={{ color: 'var(--text-xmuted)' }}>cerrado</span>}
              </div>
              <div className="w-20 flex justify-center">
                <Toggle on={d.mediodia} onClick={() => setDia(d.dow, 'mediodia', !d.mediodia)} icon={Sun} />
              </div>
              <div className="w-20 flex justify-center">
                <Toggle on={d.noche} onClick={() => setDia(d.dow, 'noche', !d.noche)} icon={Moon} />
              </div>
              <div className="w-20 flex justify-center">
                <Toggle on={d.pedidos} onClick={() => setDia(d.dow, 'pedidos', !d.pedidos)} icon={Truck} />
              </div>
            </div>
          )
        })}
      </div>

      {/* Turnos de cada franja */}
      <div className="grid md:grid-cols-2 gap-4">
        <SlotEditor
          titulo="Turnos de mediodía" icon={Sun}
          slots={cfg.mediodia_slots}
          onAdd={h => addSlot('mediodia_slots', h)}
          onRemove={h => removeSlot('mediodia_slots', h)}
          placeholder="13:00"
        />
        <SlotEditor
          titulo="Turnos de noche" icon={Moon}
          slots={cfg.noche_slots}
          onAdd={h => addSlot('noche_slots', h)}
          onRemove={h => removeSlot('noche_slots', h)}
          placeholder="20:30"
        />
      </div>

      {/* Orden de llegada (noche) */}
      <SlotEditor
        titulo="Noche · por orden de llegada (sin mesa fija)" icon={Moon}
        slots={cfg.orden_llegada_slots}
        onAdd={h => addSlot('orden_llegada_slots', h)}
        onRemove={h => removeSlot('orden_llegada_slots', h)}
        placeholder="22:30"
        hint="Estos horarios se pueden reservar pero quedan como orden de llegada, sin mesa asignada."
      />

      {/* Kiku Libre y Omakase: días, turnos y horario de la web */}
      {Object.values(EXPERIENCIAS_HORARIO).map(exp => (
        <ExperienciaHorario key={exp.id} exp={exp} estado={horarios[exp.id]}
          onChange={nuevo => setHorarios(h => ({ ...h, [exp.id]: nuevo }))}
          diasConfig={dias} turnosNoche={noche} ordenLlegada={cfg.orden_llegada_slots} />
      ))}

      {/* Anticipación */}
      <div className="rounded-xl p-4 space-y-3" style={card}>
        <div className="flex items-center gap-2">
          <Timer size={14} style={{ color: 'var(--accent)' }} />
          <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            Con cuánta anticipación se puede reservar por la web
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Mínimo antes del turno</label>
            <div className="flex flex-wrap gap-1.5">
              {[[0, 'Sin mínimo'], [30, '30 min'], [60, '1 h'], [120, '2 h'], [180, '3 h']].map(([m, label]) => (
                <button key={m} type="button" onClick={() => setCfg(c => ({ ...c, anticipacion_min_minutos: m }))}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold"
                  style={Number(cfg.anticipacion_min_minutos) === m
                    ? { background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }
                    : { background: 'var(--bg-input)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
                  {label}
                </button>
              ))}
              <input type="number" min="0" max="1440" step="5"
                value={cfg.anticipacion_min_minutos}
                onChange={e => setCfg(c => ({ ...c, anticipacion_min_minutos: e.target.value === '' ? 0 : Number(e.target.value) }))}
                className="w-20 px-2 py-1.5 rounded-lg text-xs outline-none"
                style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
                title="Minutos" />
              <span className="text-[11px] self-center" style={{ color: 'var(--text-xmuted)' }}>min</span>
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>
              {Number(cfg.anticipacion_min_minutos) === 0
                ? 'Se puede reservar hasta el momento del turno: solo se rechaza un horario que ya pasó.'
                : `Un horario que esté a menos de ${cfg.anticipacion_min_minutos} minutos no se ofrece en la web.`}
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Hasta cuántos días adelante</label>
            <div className="flex items-center gap-2">
              <input type="number" min="1" max="365"
                value={cfg.anticipacion_max_dias}
                onChange={e => setCfg(c => ({ ...c, anticipacion_max_dias: e.target.value === '' ? 30 : Number(e.target.value) }))}
                className="w-24 px-3 py-2 rounded-lg text-sm outline-none"
                style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }} />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>días</span>
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>La web muestra fechas hasta ese límite.</p>
          </div>
        </div>
      </div>

      {/* Menús de mediodía */}
      <div className="rounded-xl p-4 space-y-3" style={card}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UtensilsCrossed size={14} style={{ color: 'var(--accent)' }} />
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Menús de mediodía
            </p>
          </div>
          <button type="button" onClick={agregarMenu}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
            <Plus size={13} /> Agregar menú
          </button>
        </div>
        <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>
          Son las opciones que la web ofrece al reservar un turno de mediodía. La opción
          &quot;carta habitual&quot; aparece siempre, no hace falta cargarla. Un menú desactivado
          deja de mostrarse sin perder su carga.
        </p>

        {menus.length === 0 && (
          <p className="text-xs py-2" style={{ color: 'var(--text-xmuted)' }}>
            Sin menús cargados: la web ofrece solo &quot;carta habitual&quot;.
          </p>
        )}

        {menus.map(m => (
          <div key={m.id} className="rounded-lg p-3 space-y-2"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', opacity: m.activo ? 1 : 0.55 }}>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={m.nombre}
                onChange={e => setMenu(m.id, 'nombre', e.target.value)}
                placeholder="MENÚ 1 · SUSHI"
                className="flex-1 min-w-[180px] px-3 py-2 rounded-lg text-sm font-semibold outline-none"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
              />
              <input
                value={m.precio}
                onChange={e => setMenu(m.id, 'precio', e.target.value.replace(/[^\d]/g, ''))}
                placeholder="Precio $"
                inputMode="numeric"
                className="w-28 px-3 py-2 rounded-lg text-sm tabular-nums outline-none"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
              />
              <Toggle on={m.activo} onClick={() => setMenu(m.id, 'activo', !m.activo)} />
              <button type="button" onClick={() => eliminarMenu(m.id)} title="Eliminar menú"
                className="p-1.5 rounded-lg transition-colors" style={{ color: 'var(--text-muted)' }}
                onMouseEnter={e => e.currentTarget.style.color = '#E34D6B'}
                onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}>
                <Trash2 size={14} />
              </button>
            </div>
            <textarea
              value={m.detalle}
              onChange={e => setMenu(m.id, 'detalle', e.target.value)}
              rows={3}
              placeholder={'Un renglón por línea del menú, ej:\nEntrada: 2 u. de gyozas\nPrincipal: 12 piezas de sushi\nBebida: gaseosa o agua'}
              className="w-full px-3 py-2 rounded-lg text-xs outline-none leading-relaxed"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
            />
          </div>
        ))}
      </div>

      {avisos.map((a, i) => (
        <div key={i} className="rounded-lg px-3 py-2 text-xs flex items-start gap-2"
          style={{ background: 'rgba(242,179,92,0.08)', border: '1px solid rgba(242,179,92,0.2)', color: '#E8A23F' }}>
          <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {a}
        </div>
      ))}

      {error && (
        <div className="rounded-lg px-3 py-2 text-xs flex items-start gap-2"
          style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
          <AlertTriangle size={13} className="shrink-0 mt-0.5" /> {error}
        </div>
      )}

      <div className="flex items-center justify-end gap-2">
        {saveState === 'ok' && (
          <span className="flex items-center gap-1 text-xs" style={{ color: '#3FBF8A' }}>
            <CheckCircle2 size={13} /> Guardado
          </span>
        )}
        <button type="button" onClick={guardar} disabled={saveState === 'saving'}
          className="px-4 py-2 rounded-xl text-sm font-semibold text-white flex items-center gap-1.5 disabled:opacity-50"
          style={{ background: 'var(--cta)' }}>
          {saveState === 'saving' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Guardar cambios
        </button>
      </div>
    </div>
  )
}

function Toggle({ on, onClick, icon: Icon }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className="relative w-12 h-7 rounded-full transition-colors shrink-0"
      style={{ background: on ? 'var(--accent)' : 'var(--bg-input)', border: '1px solid var(--border)' }}>
      <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all flex items-center justify-center"
        style={{ left: on ? '24px' : '4px' }}>
        {Icon && <Icon size={11} style={{ color: on ? 'var(--accent)' : 'var(--text-xmuted)' }} />}
      </span>
    </button>
  )
}

function SlotEditor({ titulo, icon: Icon, slots, onAdd, onRemove, placeholder, hint }) {
  const [nuevo, setNuevo] = useState('')
  const confirmar = () => {
    const v = nuevo.trim()
    if (!v) return
    onAdd(v)
    setNuevo('')
  }
  return (
    <div className="rounded-xl p-4 space-y-3" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
      <div className="flex items-center gap-2">
        {Icon && <Icon size={13} style={{ color: 'var(--accent)' }} />}
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>{titulo}</p>
      </div>
      {hint && <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>{hint}</p>}

      {slots.length === 0 ? (
        <p className="text-[11px]" style={{ color: 'var(--text-xmuted)' }}>Sin turnos cargados.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {slots.map(s => (
            <span key={s} className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg text-xs tabular-nums"
              style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
              {s}
              <button type="button" onClick={() => onRemove(s)} aria-label={`Quitar ${s}`}
                className="p-0.5 rounded transition-colors" style={{ color: 'var(--text-muted)' }}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="time"
          value={nuevo}
          onChange={e => setNuevo(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmar() } }}
          placeholder={placeholder}
          className="px-3 py-2 rounded-lg text-sm outline-none tabular-nums"
          style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}
        />
        <button type="button" onClick={confirmar}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all"
          style={{ background: 'var(--accent-soft)', color: 'var(--accent-lift)', border: '1px solid var(--accent-border)' }}>
          <Plus size={13} /> Agregar
        </button>
      </div>
    </div>
  )
}
