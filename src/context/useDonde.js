import { useCallback } from 'react'
import { usePermisos } from './usePermisos'
import { dondeEsta } from '../components/layout/dominios'

/**
 * Para los textos que le dicen a alguien adónde ir ("Se cargan en … → Pagos").
 * El menú sale de la base, así que el lugar también: con el SQL 69 Pagos está
 * en «Cuentas a pagar»; sin él, sigue siendo una pestaña de Caja.
 *
 *   const donde = useDonde()
 *   donde('pagos', 'Caja → Pagos')   // → 'Cuentas a pagar → Pagos' o el respaldo
 */
export function useDonde() {
  const { recursos } = usePermisos()
  return useCallback((id, respaldo) => dondeEsta(recursos, id, respaldo), [recursos])
}
