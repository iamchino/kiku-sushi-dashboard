import { supabase } from './supabase'
import { localDateISO } from './finanzas'
import { DIAS_AVISO_CARNET, avisosCarnet } from './carnet'

// Lecturas de la ficha nueva del empleado (SQL 63). Sin el SQL, todo responde
// "no disponible" y las pantallas esconden los campos y el aviso.

let disponible = null

function faltaEsquema(error) {
  const msg = `${error?.code || ''} ${error?.message || ''} ${error?.details || ''}`
  return /PGRST202|PGRST204|PGRST205|42703|42883|42P01|schema cache|Could not find|does not exist/i.test(msg)
}

/** ¿Corrió el SQL 63? Filtra por la columna (no solo la pide): así falla sin el SQL en cualquier servidor. */
export async function legajoNuevoDisponible() {
  if (disponible !== null) return disponible
  const { error } = await supabase.from('empleados').select('id').is('carnet_manipulacion_vence', null).limit(1)
  if (error && !faltaEsquema(error)) return false
  disponible = !error
  return disponible
}

/** Avisos de carnet para Inicio: activos con el carnet vencido o que vence en los próximos 30 días. null = sin el SQL. */
export async function cargarAvisosCarnet(hoyISO = localDateISO()) {
  const [y, m, d] = hoyISO.split('-').map(Number)
  const limite = new Date(Date.UTC(y, m - 1, d + DIAS_AVISO_CARNET)).toISOString().slice(0, 10)
  const { data, error } = await supabase.from('empleados')
    .select('id, nombre, apellido, activo, carnet_manipulacion_vence')
    .eq('activo', true)
    .not('carnet_manipulacion_vence', 'is', null)
    .lte('carnet_manipulacion_vence', limite)
    .order('carnet_manipulacion_vence', { ascending: true })
  if (error) {
    if (faltaEsquema(error)) return null
    throw new Error(error.message)
  }
  return avisosCarnet(data || [], hoyISO)
}
