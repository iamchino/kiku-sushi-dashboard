import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabase'

export {
  CATEGORIAS_STOCK, TIPOS_STOCK, getTipoStock, ESTADO_STOCK, ESTADO_CONFIG, costoReal,
} from '../lib/stockEstado'
import { CATEGORIAS_STOCK, ESTADO_STOCK, getTipoStock } from '../lib/stockEstado'

const COLS_MOVIMIENTO = 'id, tipo, cantidad, stock_antes, stock_despues, notas, created_at'

export function useStock() {
  const [items,   setItems]   = useState([])
  const [recetas, setRecetas] = useState([])
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState(null)

  const fetchStock = useCallback(async () => {
    setLoading(true)
    setError(null)
    // Con el SQL 56 cada movimiento trae quién lo hizo y si vino de una boleta.
    // Si la base todavía no tiene esas columnas, pedirlas hace fallar toda la
    // consulta: se reintenta sin ellas y la pantalla sigue como antes.
    const pedirStock = (columnas) => supabase
      .from('stock')
      .select(`*, stock_movimientos(${columnas})`)
      .order('nombre')
    const [resStock, resRecetas] = await Promise.all([
      pedirStock(`${COLS_MOVIMIENTO}, usuario_nombre, origen`)
        .then(res => (res.error ? pedirStock(COLS_MOVIMIENTO) : res)),
      supabase
        .from('recetas')
        .select('id, nombre, porciones, es_subreceta, tipo, lleva_stock')
        .order('nombre'),
    ])

    if (resStock.error) setError(resStock.error.message)
    else if (resRecetas.error) setError(resRecetas.error.message)
    else {
      const recetasData = resRecetas.data || []
      // Ordenar movimientos por fecha descendente en cada item
      const sorted = (resStock.data || []).map(item => ({
        ...item,
        tipo_stock: getTipoStock(item),
        _receta: item.receta_id
          ? recetasData.find(r => r.id === item.receta_id) || null
          : null,
        stock_movimientos: (item.stock_movimientos || [])
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
      }))
      setRecetas(recetasData)
      setItems(sorted)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchStock()
    const channel = supabase
      .channel('stock-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock' }, fetchStock)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [fetchStock])

  const stats = useMemo(() => ({
    criticos: items.filter(i => ESTADO_STOCK(i) === 'critico').length,
    bajos:    items.filter(i => ESTADO_STOCK(i) === 'bajo').length,
    ok:       items.filter(i => ['ok','medio'].includes(ESTADO_STOCK(i))).length,
    total:    items.length,
    materiaPrima: items.filter(i => getTipoStock(i) === 'materia_prima').length,
    produccion: items.filter(i => getTipoStock(i) === 'produccion').length,
    servicio: items.filter(i => getTipoStock(i) === 'servicio').length,
  }), [items])

  // Helper para normalizar categoría (quitar acentos y minúsculas)
  const normalizeCat = (cat) => {
    if (!cat) return 'almacen'
    return cat.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()
  }

  // Items agrupados por categoría
  const grouped = useMemo(() => {
    const map = {}
    CATEGORIAS_STOCK.forEach(cat => { map[cat.id] = [] })
    items.forEach(item => {
      let catId = normalizeCat(item.categoria)
      if (!map[catId]) catId = 'almacen' // fallback
      map[catId].push(item)
    })
    return map
  }, [items])

  // Registrar cualquier movimiento y actualizar stock_actual
  const registrarMovimiento = async ({ stockId, tipo, cantidad, notas }) => {
    const { error } = await supabase.rpc('registrar_movimiento_stock', {
      p_stock_id: stockId,
      p_tipo: tipo,
      p_cantidad: parseFloat(cantidad),
      p_notas: notas || null,
    })
    if (error) return error

    fetchStock()
    return null
  }

  // Actualización rápida de precio (inline edit)
  const updatePrecio = async (id, precio_unitario) => {
    const { error } = await supabase
      .from('stock')
      .update({ precio_unitario: parseFloat(precio_unitario) || 0 })
      .eq('id', id)
    if (!error) fetchStock()
    return error
  }

  // Conteo (cierre de servicio o inventario): deja cada ítem en lo contado y
  // registra la diferencia como ajuste, todo junto en la base.
  // conteos = [{ stock_id, contado }]
  const registrarConteo = async (conteos, nota) => {
    const { data, error } = await supabase.rpc('registrar_conteo_stock', {
      p_conteos: conteos,
      p_nota: nota || null,
    })
    if (error) return { error }
    fetchStock()
    return { data: data || [] }
  }

  // CRUD ingredientes
  const createItem = async (payload) => {
    const { error } = await supabase.from('stock').insert(payload)
    if (!error) fetchStock()
    return error
  }
  const updateItem = async (id, payload) => {
    const { error } = await supabase.from('stock').update(payload).eq('id', id)
    if (!error) fetchStock()
    return error
  }
  const deleteItem = async (id) => {
    const { error } = await supabase.from('stock').delete().eq('id', id)
    if (!error) fetchStock()
    return error
  }

  return {
    items, recetas, grouped, stats, loading, error,
    fetchStock, registrarMovimiento, registrarConteo,
    updatePrecio, createItem, updateItem, deleteItem,
  }
}
