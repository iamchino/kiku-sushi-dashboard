// Lecturas y escrituras del «Control de descuento» de Inventario y de
// «Stock que descuenta» (menu_item_stock_vinculos). La lógica está en
// controlDescuento.js; acá solo se habla con la base.
import { supabase } from './supabase'
import { fusionarVinculos, normalizarControl, palabrasClave } from './controlDescuento'

// Falta la función o la tabla (SQL 64 sin correr): la pantalla lo avisa.
const faltaEsquema = (error) => {
  const msg = `${error?.code || ''} ${error?.message || ''}`
  return /PGRST202|PGRST205|42P01|42883|schema cache|Could not find|does not exist/i.test(msg)
}

/** Control del período [desde, hasta] (YYYY-MM-DD). → { disponible, control } */
export async function cargarControlDescuento(desde, hasta) {
  const { data, error } = await supabase.rpc('stock_control_descuento', { p_desde: desde, p_hasta: hasta })
  if (error) {
    if (faltaEsquema(error)) return { disponible: false, control: normalizarControl(null) }
    throw new Error(error.message || 'No se pudo leer el control.')
  }
  return { disponible: true, control: normalizarControl(data) }
}

/** Vínculos guardados de un producto. Tira si no se pudieron leer. */
export async function leerVinculosDeProducto(menuItemId) {
  const { data, error } = await supabase
    .from('menu_item_stock_vinculos')
    .select('id, menu_item_id, variante_id, receta_id, stock_id, cantidad, orden')
    .eq('menu_item_id', menuItemId)
    .order('orden')
  if (error) throw new Error(error.message || 'No se pudo leer qué descuenta el producto.')
  return data || []
}

/**
 * Reemplaza los vínculos de un producto por `filas`
 * ([{ variante_id, receta_id, stock_id, cantidad }]). Con el SQL 64 es un solo
 * paso en la base (todo o nada). Sin él, como antes: borrar y cargar.
 * Devuelve el error (o null).
 */
export async function guardarVinculosDeProducto(menuItemId, filas) {
  const limpias = (filas || [])
    .filter(f => f && (f.receta_id || f.stock_id))
    .map(f => ({
      variante_id: f.variante_id || null,
      receta_id: f.receta_id || null,
      stock_id: f.stock_id || null,
      cantidad: parseFloat(f.cantidad) || 1,
    }))

  const { error } = await supabase.rpc('menu_item_guardar_vinculos', {
    p_menu_item_id: menuItemId, p_vinculos: limpias,
  })
  if (!error) return null
  if (!faltaEsquema(error) || !/menu_item_guardar_vinculos/i.test(error.message || '')) return error

  // SQL 64 sin correr: el camino viejo, en dos pasos.
  const { error: delError } = await supabase
    .from('menu_item_stock_vinculos')
    .delete()
    .eq('menu_item_id', menuItemId)
  // Sin vínculos para guardar y la tabla no existe (SQL 48 sin correr): no
  // hay nada que perder.
  if (delError && limpias.length === 0 && /menu_item_stock_vinculos/i.test(delError.message || '')) return null
  if (delError) return delError
  if (limpias.length === 0) return null
  const { error: insError } = await supabase
    .from('menu_item_stock_vinculos')
    .insert(limpias.map((f, i) => ({ ...f, menu_item_id: menuItemId, orden: i })))
  return insError
}

/** Suma `nuevos` a lo que el producto ya descuenta (lee, fusiona y guarda). */
export async function agregarVinculosAProducto(menuItemId, nuevos) {
  const actuales = await leerVinculosDeProducto(menuItemId)
  const error = await guardarVinculosDeProducto(menuItemId, fusionarVinculos(actuales, nuevos))
  if (error) throw new Error(error.message || 'No se pudo guardar.')
}

/** Marca (o desmarca) un producto como «no lleva stock». */
export async function marcarSinStock(menuItemId, valor) {
  const tabla = supabase.from('menu_item_sin_stock')
  const { error } = valor
    ? await tabla.insert({ menu_item_id: menuItemId })
    : await tabla.delete().eq('menu_item_id', menuItemId)
  // 23505: ya estaba marcado (dos personas a la vez): es lo que se quería.
  if (error && error.code !== '23505') throw new Error(error.message || 'No se pudo guardar.')
}

/** Presentaciones de un producto (para cargar un vínculo por presentación). */
export async function leerVariantesDeProducto(menuItemId) {
  const { data, error } = await supabase
    .from('menu_item_variantes')
    .select('id, nombre, piezas, orden')
    .eq('menu_item_id', menuItemId)
    .order('orden')
  if (error) throw new Error(error.message || 'No se pudieron leer las presentaciones.')
  return data || []
}

/** Productos de la carta y del delivery, para conectar un ítem de Inventario. */
export async function cargarProductosDeCarta() {
  const { data, error } = await supabase
    .from('menu_items')
    .select('id, nombre, tipo, categoria, activo')
    .order('nombre')
  if (error) throw new Error(error.message || 'No se pudo leer la carta.')
  return (data || []).map(p => ({ ...p, claves: palabrasClave(p.nombre) }))
}

/**
 * Quién usa un ítem de Inventario (SQL 64).
 * → { disponible, productos: [{id,nombre,tipo}], recetas: [{id,nombre}], movimientos }
 */
export async function usosDeStock(stockId) {
  const { data, error } = await supabase.rpc('stock_usos', { p_stock_id: stockId })
  if (error) {
    if (faltaEsquema(error)) return { disponible: false, productos: [], recetas: [], movimientos: 0 }
    throw new Error(error.message || 'No se pudo revisar dónde se usa.')
  }
  return {
    disponible: true,
    productos: data?.productos || [],
    recetas: data?.recetas || [],
    movimientos: Number(data?.movimientos) || 0,
  }
}

/** Productos de la carta que descuentan una receta (para avisar antes de borrarla). */
export async function productosQueUsanReceta(recetaId) {
  const { data: filas, error } = await supabase
    .from('menu_item_stock_vinculos')
    .select('menu_item_id')
    .eq('receta_id', recetaId)
  if (error || !filas?.length) return []
  const ids = [...new Set(filas.map(f => f.menu_item_id))]
  const { data: productos, error: e2 } = await supabase
    .from('menu_items')
    .select('id, nombre, tipo')
    .in('id', ids)
  if (e2) return []
  return (productos || [])
    .map(p => ({ id: p.id, nombre: p.nombre, tipo: p.tipo }))
    .sort((x, y) => String(x.nombre).localeCompare(String(y.nombre)) || String(x.tipo).localeCompare(String(y.tipo)))
}
