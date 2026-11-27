// Lógica pura del «Control de descuento» de Inventario (sin React ni Supabase;
// la prueba scripts/verificar-control-descuento.mjs la corre con Node).
//
// El stock baja al cerrar un pedido según lo que cada producto de la carta
// tiene cargado en «Stock que descuenta» (menu_item_stock_vinculos). Un
// producto sin nada cargado se vende y no baja nada, sin dar error. El control
// (SQL 64, stock_control_descuento) muestra qué se vendió y si descontó; acá
// está lo que la pantalla necesita para leerlo y para proponer con qué
// conectar cada producto.

const TZ = 'America/Argentina/Buenos_Aires'

export const PERIODOS_CONTROL = [
  { id: '7', label: '7 días', dias: 7 },
  { id: '30', label: '30 días', dias: 30 },
  { id: '90', label: '90 días', dias: 90 },
]

const isoAR = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)

/** Período de los últimos `dias` días, contando hoy. → { desde, hasta } (YYYY-MM-DD). */
export function rangoControl(dias, hoy = new Date()) {
  const n = Math.max(1, Math.min(92, Number(dias) || 30))
  return { desde: isoAR(new Date(hoy.getTime() - (n - 1) * 86400000)), hasta: isoAR(hoy) }
}

export const ETIQUETA_TIPO = { carta: 'Carta', delivery: 'Delivery' }
export const etiquetaTipo = (tipo) => ETIQUETA_TIPO[tipo] || tipo || ''

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

/** Cantidad sin ceros de más: 2 · 0,5 · 1,333. */
export function cantidadCorta(v) {
  return (Math.round(num(v) * 1000) / 1000).toLocaleString('es-AR', { maximumFractionDigits: 3 })
}

// ── Lectura del control ─────────────────────────────────────────────────────

/** Deja el JSON de la base con números y listas siempre presentes. */
export function normalizarControl(data) {
  const d = data || {}
  const producto = (p) => ({
    ...p,
    unidades: num(p.unidades),
    pedidos: num(p.pedidos),
    baja: p.baja || [],
    vinculos: (p.vinculos || []).map(v => ({ ...v, cantidad: num(v.cantidad) })),
    combo: (p.combo || []).map(c => ({ ...c, porciones: num(c.porciones) })),
    gemelos: (p.gemelos || []).map(g => ({
      ...g,
      vinculos: (g.vinculos || []).map(v => ({ ...v, cantidad: num(v.cantidad) })),
      combo: (g.combo || []).map(c => ({ ...c, porciones: num(c.porciones) })),
    })),
  })
  return {
    desde: d.desde || null,
    hasta: d.hasta || null,
    pedidos: {
      entregados: num(d.pedidos?.entregados),
      con_descuento: num(d.pedidos?.con_descuento),
      sin_descuento: num(d.pedidos?.sin_descuento),
      con_error: num(d.pedidos?.con_error),
      cobrados_sin_cerrar: num(d.pedidos?.cobrados_sin_cerrar),
      ultimo_descuento: d.pedidos?.ultimo_descuento || null,
    },
    renglones: {
      total: num(d.renglones?.total),
      sin_producto: num(d.renglones?.sin_producto),
      unidades: num(d.renglones?.unidades),
      unidades_que_descuentan: num(d.renglones?.unidades_que_descuentan),
      unidades_que_no: num(d.renglones?.unidades_que_no),
      unidades_no_aplica: num(d.renglones?.unidades_no_aplica),
    },
    dias: (d.dias || []).map(x => ({ fecha: x.fecha, entregados: num(x.entregados), con_descuento: num(x.con_descuento) })),
    errores: d.errores || [],
    libres: (d.libres || []).map(x => ({ nombre: x.nombre, unidades: num(x.unidades) })),
    productos: (d.productos || []).map(producto),
    sueltos: (d.sueltos || []).map(s => ({ ...s, stock_actual: num(s.stock_actual), en_recetas: s.en_recetas || [] })),
  }
}

export const ESTADOS_PENDIENTES = ['sin_vinculo', 'receta_vacia']
export const estaPendiente = (p) => ESTADOS_PENDIENTES.includes(p.estado)

/** Números del encabezado. */
export function resumenControl(control) {
  const c = control
  const cuentan = c.renglones.unidades - c.renglones.unidades_no_aplica   // lo que debería bajar algo
  return {
    unidades: c.renglones.unidades,
    descuentan: c.renglones.unidades_que_descuentan,
    no: c.renglones.unidades_que_no,
    noAplica: c.renglones.unidades_no_aplica,
    // De lo que debería bajar stock, cuánto lo baja.
    pct: cuentan > 0 ? Math.round((c.renglones.unidades_que_descuentan / cuentan) * 100) : null,
    productosPendientes: c.productos.filter(estaPendiente).length,
    productosConectados: c.productos.filter(p => p.estado === 'descuenta').length,
    productosNoAplica: c.productos.filter(p => p.estado === 'no_aplica').length,
    sueltos: c.sueltos.length,
    errores: c.pedidos.con_error,
    pedidos: c.pedidos.entregados,
    pedidosConDescuento: c.pedidos.con_descuento,
  }
}

// ── Nombres: comparar un producto de la carta con recetas e inventario ──────

const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'a', 'al', 'en', 'x'])
// Medidas de envase: no distinguen un producto de otro ("x 750cc", "500 ml").
const ES_MEDIDA = /^\d+([.,]\d+)?(cc|ml|cl|l|lt|lts|g|gr|grs|kg|u|un)$/
const UNIDADES_SUELTAS = new Set(['cc', 'ml', 'cl', 'lt', 'lts', 'gr', 'grs', 'kg'])

/** Minúsculas, sin acentos, "c/" → con, "s/" → sin, solo letras y números. */
export function normalizarNombre(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/(^|[^a-z0-9])c\//g, '$1con ')
    .replace(/(^|[^a-z0-9])s\//g, '$1sin ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Palabras que identifican el nombre (sin artículos ni medidas de envase). */
export function palabrasClave(s) {
  const partes = normalizarNombre(s).split(' ').filter(Boolean)
  const out = []
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i]
    if (VACIAS.has(p) || ES_MEDIDA.test(p) || UNIDADES_SUELTAS.has(p)) continue
    // "750 cc": el número de una medida escrita en dos palabras
    if (/^\d+$/.test(p) && UNIDADES_SUELTAS.has(partes[i + 1])) continue
    out.push(p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p)   // gyozas = gyoza
  }
  return [...new Set(out)]
}

/** Parecido entre dos nombres, de 0 a 1 (1 = las mismas palabras). */
export function parecido(a, b) {
  const pa = Array.isArray(a) ? a : palabrasClave(a)
  const pb = Array.isArray(b) ? b : palabrasClave(b)
  if (pa.length === 0 || pb.length === 0) return 0
  const sb = new Set(pb)
  const comunes = pa.filter(p => sb.has(p)).length
  if (comunes === 0) return 0
  const union = pa.length + pb.length - comunes
  return (comunes / union + comunes / Math.min(pa.length, pb.length)) / 2
}

export const UMBRAL_PARECIDO = 0.7

/**
 * Los candidatos que más se parecen a `nombre`, del más al menos parecido.
 * `candidatos`: [{ value, label, ... }]. Devuelve hasta `max` con
 * { ...candidato, puntaje, exacta }.
 */
export function mejoresCoincidencias(nombre, candidatos, { max = 1, umbral = UMBRAL_PARECIDO } = {}) {
  const base = palabrasClave(nombre)
  if (base.length === 0) return []
  return (candidatos || [])
    .map(c => ({ ...c, puntaje: parecido(base, c.claves || palabrasClave(c.label)) }))
    .filter(c => c.puntaje >= umbral)
    .sort((x, y) => y.puntaje - x.puntaje || String(x.label).length - String(y.label).length
      || String(x.label).localeCompare(String(y.label)))
    .slice(0, max)
    .map(c => ({ ...c, exacta: c.puntaje >= 0.999 }))
}

/** Prepara las opciones del buscador (grupos de recetas e inventario) para comparar nombres. */
export function candidatosDeGrupos(grupos) {
  const out = []
  for (const g of grupos || []) {
    for (const o of g.opciones || []) {
      if (o.disabled) continue
      out.push({ value: o.value, label: o.label, detalle: o.detalle || '', grupo: g.label, claves: palabrasClave(o.label) })
    }
  }
  return out
}

const vinculoDeValor = (value, cantidad = 1) => {
  const [tipo, id] = String(value || '').split(':')
  return tipo === 'stock'
    ? { receta_id: null, stock_id: id, variante_id: null, cantidad }
    : { receta_id: id, stock_id: null, variante_id: null, cantidad }
}

const textoDeFilas = (filas, campo) =>
  filas.map(f => `${cantidadCorta(f[campo])} × ${f.nombre}`).join(' · ')

/**
 * Con qué se puede conectar un producto que hoy no descuenta, de lo más seguro
 * a lo menos: las recetas de su combo, lo que ya tiene cargado el mismo
 * producto en la otra carta, y por último lo que se llama igual en Recetas o
 * Inventario. Cada sugerencia trae los vínculos listos para guardar.
 */
export function sugerenciasDeProducto(producto, candidatos) {
  const out = []
  if ((producto.combo || []).length > 0) {
    out.push({
      id: 'combo', tipo: 'combo',
      titulo: 'Usar las recetas de su combo',
      detalle: textoDeFilas(producto.combo, 'porciones'),
      vinculos: producto.combo.map(c => ({ receta_id: c.receta_id, stock_id: null, variante_id: null, cantidad: c.porciones })),
    })
  }
  for (const g of producto.gemelos || []) {
    const donde = etiquetaTipo(g.tipo)
    if ((g.vinculos || []).length > 0 && !g.con_variantes) {
      out.push({
        id: `gemelo:${g.menu_item_id}`, tipo: 'gemelo',
        titulo: `Igual que en ${donde}`,
        detalle: textoDeFilas(g.vinculos, 'cantidad'),
        vinculos: g.vinculos.map(v => ({ receta_id: v.receta_id || null, stock_id: v.stock_id || null, variante_id: null, cantidad: v.cantidad })),
      })
    } else if ((g.combo || []).length > 0 && (g.vinculos || []).length === 0) {
      out.push({
        id: `combo:${g.menu_item_id}`, tipo: 'combo',
        titulo: `Usar las recetas del combo de ${donde}`,
        detalle: textoDeFilas(g.combo, 'porciones'),
        vinculos: g.combo.map(c => ({ receta_id: c.receta_id, stock_id: null, variante_id: null, cantidad: c.porciones })),
      })
    }
  }
  if (out.length === 0) {
    for (const c of mejoresCoincidencias(producto.nombre, candidatos, { max: 2 })) {
      out.push({
        id: `nombre:${c.value}`, tipo: 'nombre', exacta: c.exacta,
        titulo: `Baja 1 de «${c.label}»`,
        detalle: c.exacta ? 'se llama igual' : 'se llama parecido: revisá que sea ese',
        vinculos: [vinculoDeValor(c.value, 1)],
      })
    }
    // Si hay una que se llama igual, la parecida solo confunde.
    if (out.length > 1 && out[0].exacta && !out[1].exacta) out.length = 1
  }
  return out
}

/**
 * Productos de la carta que se llaman como un ítem de Inventario (para
 * conectar una bebida suelta con su producto). `productos`: [{ id, nombre, tipo }].
 */
export function productosParecidos(nombreItem, productos, max = 4) {
  const cand = (productos || []).map(p => ({
    value: p.id, label: p.nombre, tipo: p.tipo, claves: p.claves || palabrasClave(p.nombre),
  }))
  const mejores = mejoresCoincidencias(nombreItem, cand, { max })
  // Si alguno se llama igual, los parecidos sobran.
  return mejores.some(m => m.exacta) ? mejores.filter(m => m.exacta) : mejores
}

// ── Vínculos ────────────────────────────────────────────────────────────────

const claveVinculo = (v) => `${v.variante_id || ''}|${v.receta_id || ''}|${v.stock_id || ''}`

/** Suma los vínculos nuevos a los que ya tiene el producto (mismo destino = una fila). */
export function fusionarVinculos(existentes, nuevos) {
  const mapa = new Map()
  for (const v of [...(existentes || []), ...(nuevos || [])]) {
    if (!v || (!v.receta_id && !v.stock_id)) continue
    const cantidad = num(v.cantidad)
    if (!(cantidad > 0)) continue
    const k = claveVinculo(v)
    const previo = mapa.get(k)
    if (previo) previo.cantidad = Math.round((previo.cantidad + cantidad) * 1000) / 1000
    else mapa.set(k, { variante_id: v.variante_id || null, receta_id: v.receta_id || null, stock_id: v.stock_id || null, cantidad })
  }
  return [...mapa.values()]
}

// ── Filtros y grupos de la pantalla ─────────────────────────────────────────

export function filtrarProductos(productos, { estados, tipo = 'todos', texto = '' } = {}) {
  const palabras = normalizarNombre(texto).split(' ').filter(Boolean)
  return (productos || []).filter(p => {
    if (estados && !estados.includes(p.estado)) return false
    if (tipo !== 'todos' && p.tipo !== tipo) return false
    if (palabras.length === 0) return true
    const donde = normalizarNombre(`${p.nombre} ${p.categoria || ''} ${(p.baja || []).map(b => b.nombre).join(' ')}`)
    return palabras.every(w => donde.includes(w))
  })
}

/** Ítems sueltos por categoría, con Bebidas primero (es lo que se vende tal cual). */
export function agruparSueltos(sueltos, texto = '') {
  const palabras = normalizarNombre(texto).split(' ').filter(Boolean)
  const grupos = new Map()
  for (const s of sueltos || []) {
    if (palabras.length > 0 && !palabras.every(w => normalizarNombre(`${s.nombre} ${s.categoria || ''}`).includes(w))) continue
    // "Bebidas" y "bebidas" son la misma categoría.
    const cruda = String(s.categoria || '').trim() || 'Sin categoría'
    const clave = normalizarNombre(cruda)
    if (!grupos.has(clave)) grupos.set(clave, { categoria: cruda.charAt(0).toUpperCase() + cruda.slice(1), items: [] })
    grupos.get(clave).items.push(s)
  }
  return [...grupos.entries()]
    .map(([clave, g]) => ({ ...g, bebidas: clave.startsWith('bebida') }))
    .sort((a, b) => Number(b.bebidas) - Number(a.bebidas) || a.categoria.localeCompare(b.categoria))
}

/** "Baja: Salmón · Arroz cocido" para un producto conectado. */
export function textoBaja(producto) {
  return (producto.baja || []).map(b => b.nombre).join(' · ')
}

/** Por qué un producto pendiente no baja nada. */
export function motivoPendiente(producto) {
  if (producto.estado === 'receta_vacia') {
    const vacias = (producto.vinculos || []).filter(v => v.vacia).map(v => `«${v.nombre}»`)
    return vacias.length === 1
      ? `Está conectado a la receta ${vacias[0]}, que no tiene ingredientes cargados: no baja nada.`
      : `Está conectado a recetas sin ingredientes cargados (${vacias.join(', ')}): no baja nada.`
  }
  return 'No tiene cargado qué descuenta: se vende y no baja nada del stock.'
}

// ── Renglones de un pedido (Caja) ───────────────────────────────────────────

const claveRenglon = (i) => [
  String(i.nombre || '').trim(), num(i.cantidad), Math.round(num(i.precio_unitario) * 100),
  String(i.notas || '').trim(), i.menu_item_id || '', i.variante_id || '',
].join('|')

/**
 * ¿Los renglones nuevos son los mismos que ya tiene el pedido? (sin importar
 * el orden). Si es así no hace falta borrarlos y volver a cargarlos: eso
 * pierde lo que cocina ya marcó y, en un pedido entregado, mueve el stock.
 */
export function mismosRenglones(actuales, nuevos) {
  const a = (actuales || []).map(claveRenglon).sort()
  const b = (nuevos || []).map(claveRenglon).sort()
  return a.length === b.length && a.every((x, i) => x === b[i])
}
