// Constantes y reglas puras del inventario (sin Supabase), para que las use
// también la lógica que se prueba en Node (el Excel de Inventario). El hook
// useStock las re-exporta: los imports de siempre siguen andando.
import { normTipoStock, TIPOS_STOCK as TIPOS_STOCK_NIVELES } from './stockNiveles'

export const CATEGORIAS_STOCK = [
  { id: 'almacen',        label: 'Almacén',          emoji: '📦' },
  { id: 'verduleria',     label: 'Verdulería',       emoji: '🥬' },
  { id: 'pescaderia',     label: 'Pescadería',       emoji: '🐟' },
  { id: 'carniceria',     label: 'Carnicería',       emoji: '🥩' },
  { id: 'bebidas',        label: 'Bebidas',          emoji: '🥤' },
  { id: 'delivery',       label: 'Delivery',         emoji: '🛵' },
  { id: 'varios',         label: 'Varios',           emoji: '🏷️' },
]

export const TIPOS_STOCK = TIPOS_STOCK_NIVELES

export const getTipoStock = normTipoStock

export const ESTADO_STOCK = (item) => {
  const actual  = parseFloat(item.stock_actual)
  const minimo  = parseFloat(item.stock_minimo)
  if (actual <= 0)           return 'critico'
  if (actual <= minimo)      return 'bajo'
  if (actual <= minimo * 1.5) return 'medio'
  return 'ok'
}

export const ESTADO_CONFIG = {
  critico: { label: 'Crítico', color: '#ef4444', bg: 'rgba(239,68,68,0.08)', border: 'rgba(239,68,68,0.18)' },
  bajo:    { label: 'Bajo',    color: '#f59e0b', bg: 'rgba(245,158,11,0.08)', border: 'rgba(245,158,11,0.18)' },
  medio:   { label: 'Medio',   color: 'var(--accent-lift)', bg: 'rgba(var(--accent-rgb),0.06)', border: 'rgba(var(--accent-rgb),0.15)' },
  ok:      { label: 'OK',      color: '#22c55e', bg: 'rgba(34,197,94,0.06)',  border: 'rgba(34,197,94,0.15)' },
}

/**
 * Calcula el costo real por unidad utilizable (después de merma).
 * costo_real = precio_unitario / rendimiento
 */
export function costoReal(item) {
  const precio = parseFloat(item.precio_unitario) || 0
  const rend   = parseFloat(item.rendimiento) || 1
  if (rend <= 0) return precio
  return precio / rend
}
