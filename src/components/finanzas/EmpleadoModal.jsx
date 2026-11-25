import { useState } from 'react'
import { AlertTriangle, BadgeCheck, UserCog } from 'lucide-react'
import { Field, Select, TextArea, ModalShell } from './fields'
import { edad, estadoCarnet, validarDatosLegajo } from '../../lib/carnet'

const EMPTY = {
  nombre: '', apellido: '', puesto: '', sueldo_base: '', tipo_sueldo: 'fijo',
  fecha_ingreso: '', cuit_cuil: '', cbu: '', alias: '', telefono: '',
  frecuencia_pago: 'mensual', dia_pago: '', dia_pago_semana: '6',
  activo: true, notas: '',
  // Ficha nueva (SQL 63): solo se muestran y se mandan si la base los tiene.
  fecha_nacimiento: '', domicilio: '', carnet_manipulacion_numero: '', carnet_manipulacion_vence: '',
}

const COLOR_CARNET = { vencido: '#F2708C', por_vencer: '#E8A23F', vigente: '#3FBF8A', sin_dato: 'var(--text-xmuted)' }

const DIAS_SEMANA = [
  { value: '1', label: 'Lunes' },
  { value: '2', label: 'Martes' },
  { value: '3', label: 'Miércoles' },
  { value: '4', label: 'Jueves' },
  { value: '5', label: 'Viernes' },
  { value: '6', label: 'Sábado' },
  { value: '0', label: 'Domingo' },
]

// `legajoNuevo`: la base tiene el SQL 63 (fecha de nacimiento, domicilio y
// carnet de manipulación). Sin él, esos campos no aparecen.
export default function EmpleadoModal({ initial, onClose, onSave, legajoNuevo = false }) {
  const [form, setForm] = useState(() => initial
    ? {
        ...EMPTY, ...initial,
        fecha_ingreso: initial.fecha_ingreso?.slice(0, 10) || '',
        tipo_sueldo: initial.tipo_sueldo || 'fijo',
        frecuencia_pago: initial.frecuencia_pago || 'mensual',
        dia_pago: initial.dia_pago ?? '',
        dia_pago_semana: initial.dia_pago_semana != null ? String(initial.dia_pago_semana) : '6',
        fecha_nacimiento: initial.fecha_nacimiento?.slice(0, 10) || '',
        domicilio: initial.domicilio || '',
        carnet_manipulacion_numero: initial.carnet_manipulacion_numero || '',
        carnet_manipulacion_vence: initial.carnet_manipulacion_vence?.slice(0, 10) || '',
      }
    : EMPTY)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.nombre.trim()) { setErr('El nombre es obligatorio.'); return }
    if (legajoNuevo) {
      const problema = validarDatosLegajo({
        fecha_nacimiento: form.fecha_nacimiento,
        domicilio: form.domicilio?.trim(),
        carnet_manipulacion_numero: form.carnet_manipulacion_numero?.trim(),
      })
      if (problema) { setErr(problema); return }
    }
    setSaving(true); setErr(null)
    const payload = {
      nombre: form.nombre.trim(),
      apellido: form.apellido?.trim() || null,
      puesto: form.puesto?.trim() || null,
      sueldo_base: Number(form.sueldo_base) || 0,
      tipo_sueldo: form.tipo_sueldo === 'hora' ? 'hora' : 'fijo',
      fecha_ingreso: form.fecha_ingreso || null,
      cuit_cuil: form.cuit_cuil?.trim() || null,
      cbu: form.cbu?.trim() || null,
      alias: form.alias?.trim() || null,
      telefono: form.telefono?.trim() || null,
      frecuencia_pago: form.frecuencia_pago || 'mensual',
      dia_pago: ['semanal', 'diario'].includes(form.frecuencia_pago) ? null : (form.dia_pago ? Number(form.dia_pago) : null),
      dia_pago_semana: form.frecuencia_pago === 'semanal'
        ? (form.dia_pago_semana !== '' ? Number(form.dia_pago_semana) : 6)
        : null,
      activo: form.activo === true || form.activo === 'true',
      notas: form.notas?.trim() || null,
      ...(legajoNuevo ? {
        fecha_nacimiento: form.fecha_nacimiento || null,
        domicilio: form.domicilio?.trim() || null,
        carnet_manipulacion_numero: form.carnet_manipulacion_numero?.trim() || null,
        carnet_manipulacion_vence: form.carnet_manipulacion_vence || null,
      } : {}),
    }
    try {
      await onSave(payload)
      onClose()
    } catch (e) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell title={initial ? 'Editar empleado' : 'Nuevo empleado'} icon={UserCog} onClose={onClose}>
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {err && (
          <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs"
            style={{ background: 'rgba(227,77,107,0.08)', border: '1px solid rgba(227,77,107,0.15)', color: '#F2708C' }}>
            <AlertTriangle size={12} /> {err}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nombre" value={form.nombre} onChange={v => set('nombre', v)} placeholder="Juan" required />
          <Field label="Apellido" value={form.apellido} onChange={v => set('apellido', v)} placeholder="Pérez" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Puesto" value={form.puesto} onChange={v => set('puesto', v)} placeholder="Cocinero / Mozo / Cajero" />
          <Select label="Tipo de sueldo" value={form.tipo_sueldo} onChange={v => set('tipo_sueldo', v)}
            options={[{ value: 'fijo', label: 'Fijo (mensual)' }, { value: 'hora', label: 'Por hora' }]} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={form.tipo_sueldo === 'hora' ? 'Valor por hora' : 'Sueldo base'}
            value={form.sueldo_base} onChange={v => set('sueldo_base', v.replace(/[^\d.]/g, ''))} placeholder="0" inputMode="decimal" />
          <Field label="Fecha de ingreso" value={form.fecha_ingreso} onChange={v => set('fecha_ingreso', v)} type="date" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select label="Frecuencia de pago" value={form.frecuencia_pago} onChange={v => set('frecuencia_pago', v)}
            options={[
              { value: 'mensual', label: 'Mensual' },
              { value: 'quincenal', label: 'Quincenal' },
              { value: 'semanal', label: 'Semanal' },
              { value: 'diario', label: 'Por día' },
            ]} />
          {form.frecuencia_pago === 'semanal'
            ? <Select label="Día de la semana" value={form.dia_pago_semana} onChange={v => set('dia_pago_semana', v)} options={DIAS_SEMANA} />
            : form.frecuencia_pago === 'diario'
              ? <div className="flex items-end pb-2.5">
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Se paga al final de cada día trabajado.</p>
                </div>
              : <Field label="Día de pago (1-31)" value={form.dia_pago} onChange={v => set('dia_pago', v.replace(/\D/g, '').slice(0, 2))} placeholder="Ej: 5" inputMode="numeric" />}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="CUIT / CUIL" value={form.cuit_cuil} onChange={v => set('cuit_cuil', v)} placeholder="20-12345678-9" inputMode="numeric" />
          <Field label="Teléfono" value={form.telefono} onChange={v => set('telefono', v)} placeholder="+54 9 11 …" inputMode="tel" />
        </div>
        {legajoNuevo && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Fecha de nacimiento" value={form.fecha_nacimiento} onChange={v => set('fecha_nacimiento', v)} type="date" />
              <div className="flex items-end pb-2.5">
                {edad(form.fecha_nacimiento) !== null && edad(form.fecha_nacimiento) >= 0 && (
                  <p className="text-[11px]" data-edad style={{ color: 'var(--text-muted)' }}>{edad(form.fecha_nacimiento)} años</p>
                )}
              </div>
            </div>
            <Field label="Domicilio actual" value={form.domicilio} onChange={v => set('domicilio', v)} placeholder="Calle, número, piso/depto, ciudad" maxLength={300} />
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="CBU" value={form.cbu} onChange={v => set('cbu', v.replace(/\D/g, ''))} placeholder="22 dígitos" inputMode="numeric" maxLength={22} />
          <Field label="Alias" value={form.alias} onChange={v => set('alias', v)} placeholder="mi.alias.banco" />
        </div>
        {legajoNuevo && (
          <div className="rounded-lg px-3 py-2.5 space-y-2.5" data-carnet
            style={{ border: '1px solid var(--border)', background: 'var(--bg-input)' }}>
            <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              <BadgeCheck size={14} /> Carnet de manipulación de alimentos
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Número (opcional)" value={form.carnet_manipulacion_numero} onChange={v => set('carnet_manipulacion_numero', v)} maxLength={60} />
              <Field label="Vence" value={form.carnet_manipulacion_vence} onChange={v => set('carnet_manipulacion_vence', v)} type="date" />
            </div>
            {(() => {
              const e = estadoCarnet(form.carnet_manipulacion_vence || null)
              return (
                <p className="text-[11px]" data-estado-carnet={e.estado} style={{ color: COLOR_CARNET[e.estado] }}>
                  {e.estado === 'sin_dato'
                    ? 'Con la fecha de vencimiento, el sistema avisa un mes antes en Inicio y en Personal → Empleados.'
                    : e.estado === 'vigente'
                      ? `${e.texto}. Se avisa desde un mes antes.`
                      : `${e.texto}. Hay que renovarlo y cargar la fecha nueva.`}
                </p>
              )
            })()}
          </div>
        )}
        <Select label="Estado" value={String(form.activo)} onChange={v => set('activo', v === 'true')}
          options={[{ value: 'true', label: 'Activo' }, { value: 'false', label: 'Inactivo / baja' }]} />
        <TextArea label="Notas" value={form.notas} onChange={v => set('notas', v)} placeholder="Observaciones…" />

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
            style={{ border: '1px solid var(--border)', color: 'var(--text-secondary)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50 transition-all"
            style={{ background: 'var(--cta)' }}>
            {saving ? 'Guardando…' : (initial ? 'Guardar cambios' : 'Crear empleado')}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}
