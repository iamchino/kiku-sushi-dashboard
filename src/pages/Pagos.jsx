import { Navigate } from 'react-router-dom'
import { usePermisos } from '../context/usePermisos'
import PagosPanel from '../components/caja/PagosPanel'

// Cuentas a pagar → Pagos (desde el SQL 69).
//
// Pedido de administración (21/12): sacar Pagos de adentro de Caja y ponerlo
// en un área propia, junto con Proveedores y Cuentas corrientes, para entrar
// directo y para que lo vea solo quien tiene que verlo. Hasta ahora era una
// pestaña de Caja y facturación: quien no veía la Caja no llegaba a Pagos.
//
// Es la misma lista y el mismo formulario de siempre (PagosPanel). La pantalla
// se protege sola con el permiso `pagos`: la ruta existe aunque la base todavía
// no la tenga en el menú (sin el SQL 69 se sigue entrando por la pestaña de
// Caja), y en ese caso el guard de rutas no la conoce.
export default function PagosPage() {
  const { puede, rutaPorDefecto } = usePermisos()
  if (!puede('pagos')) return <Navigate to={rutaPorDefecto()} replace />

  return (
    <div className="p-4 lg:p-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-5">
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>
            Cuentas a pagar
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-4xl" style={{ color: 'var(--text-primary)' }}>
            Pagos
          </h1>
        </header>
        <PagosPanel />
      </div>
    </div>
  )
}
