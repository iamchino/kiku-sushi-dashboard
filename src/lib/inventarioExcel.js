// Exporta a Excel el inventario que está en pantalla (pestaña, categoría,
// buscador y orden), con dos columnas para el control de cada mes: «Contado»
// (vacía, para anotar) y «Diferencia», que el Excel calcula solo. Pedido de
// administración del 26/11 (revisando los vinos de Bebidas).
// La matriz es lógica pura (`npm run verificar:inventario`); xlsx se carga
// recién al exportar, como en los otros Excel.

import { CATEGORIAS_STOCK, ESTADO_CONFIG, ESTADO_STOCK, getTipoStock } from './stockEstado'
import { TIPOS_STOCK } from './stockNiveles'

export const COLUMNAS_INVENTARIO = [
  'Producto', 'Tipo', 'Categoría', 'Proveedor / receta', 'Unidad', 'Stock (sistema)', 'Mínimo', 'Estado',
  'Precio/u', 'Valor del stock', 'Último movimiento', 'Contado', 'Diferencia', 'Diferencia en $', 'Notas',
]
// Letras de las columnas que usan las fórmulas (A = Producto).
const COL = { stock: 'F', precio: 'I', valor: 'J', contado: 'L', dif: 'M', difPlata: 'N' }

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n) => Math.round(n * 100) / 100
const fechaCorta = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' })
}
const etiquetaTipo = (item) => TIPOS_STOCK.find(t => t.id === getTipoStock(item))?.corto || 'Materia prima'
const etiquetaCategoria = (item) => {
  if (getTipoStock(item) !== 'materia_prima') return ''
  const id = String(item.categoria || 'Almacen').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
  return CATEGORIAS_STOCK.find(c => c.id === id)?.label || item.categoria || 'Almacén'
}

/** Una fila por producto, en el orden en que vienen (el de la pantalla). */
export function filasInventario(items = []) {
  return items.map(item => {
    const stock = num(item.stock_actual)
    const precio = num(item.precio_unitario)
    const elaborado = getTipoStock(item) !== 'materia_prima'
    return {
      producto: item.nombre || '',
      tipo: etiquetaTipo(item),
      categoria: etiquetaCategoria(item),
      origen: elaborado ? (item._receta?.nombre ? `Receta: ${item._receta.nombre}` : '') : (item.proveedor || ''),
      unidad: item.unidad || '',
      stock,
      minimo: num(item.stock_minimo),
      estado: ESTADO_CONFIG[ESTADO_STOCK(item)]?.label || '',
      precio: precio > 0 ? precio : null,
      valor: precio > 0 ? r2(stock * precio) : null,
      ultimoMovimiento: fechaCorta(item.stock_movimientos?.[0]?.created_at),
      notas: item.notas || '',
    }
  })
}

/**
 * Matriz del Excel: encabezado, títulos de columna, una fila por producto y la
 * fila de TOTAL. Las fórmulas van como { f } (las pone exportarInventarioExcel).
 * @returns {{ matriz: any[][], filaTitulos: number, primeraFila: number, ultimaFila: number, totalValor: number }}
 *   filas en base 0 (como la matriz).
 */
export function matrizInventario(items = [], { vista = 'Materia prima', filtros = [], exportadoEl = new Date(), negocio = 'Kiku Sushi' } = {}) {
  const filas = filasInventario(items)
  const totalValor = r2(filas.reduce((a, f) => a + (f.valor || 0), 0))
  const partes = Object.fromEntries(new Intl.DateTimeFormat('es-AR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires',
  }).formatToParts(exportadoEl).map(p => [p.type, p.value]))
  const cuando = `${partes.day}/${partes.month}/${partes.year} ${partes.hour}:${partes.minute}`
  const plata = (n) => `$${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const matriz = [
    [`${negocio} · Inventario`],
    [[vista, ...filtros].filter(Boolean).join(' · ')],
    [`Exportado el ${cuando} · ${filas.length} ${filas.length === 1 ? 'producto' : 'productos'} · Valor del stock: ${plata(totalValor)}`],
    ['Para el control del mes: anotá lo contado en «Contado» y la diferencia se calcula sola (negativa = falta). Después, cargá el conteo en el sistema con «Contar».'],
    [],
    COLUMNAS_INVENTARIO,
  ]
  const filaTitulos = matriz.length - 1
  for (const f of filas) {
    matriz.push([f.producto, f.tipo, f.categoria, f.origen, f.unidad, f.stock, f.minimo, f.estado,
      f.precio, f.valor, f.ultimoMovimiento, null, null, null, f.notas])
  }
  const primeraFila = filaTitulos + 1
  const ultimaFila = matriz.length - 1
  matriz.push(['TOTAL', '', '', '', '', null, null, '', null, totalValor, '', null, null, null, ''])
  return { matriz, filaTitulos, primeraFila, ultimaFila, totalValor }
}

/** Las fórmulas de cada fila (filas Excel, base 1) y del total. */
export function formulasInventario({ primeraFila, ultimaFila }) {
  const out = {}
  for (let r = primeraFila + 1; r <= ultimaFila + 1; r++) {
    out[`${COL.dif}${r}`] = `IF(${COL.contado}${r}="","",${COL.contado}${r}-${COL.stock}${r})`
    out[`${COL.difPlata}${r}`] = `IF(OR(${COL.contado}${r}="",${COL.precio}${r}=""),"",${COL.dif}${r}*${COL.precio}${r})`
  }
  const tot = ultimaFila + 2
  if (ultimaFila >= primeraFila) {
    out[`${COL.valor}${tot}`] = `SUM(${COL.valor}${primeraFila + 1}:${COL.valor}${ultimaFila + 1})`
    out[`${COL.difPlata}${tot}`] = `SUM(${COL.difPlata}${primeraFila + 1}:${COL.difPlata}${ultimaFila + 1})`
  }
  return out
}

export function nombreArchivoInventario({ vista = 'Materia prima', categoria = null, hoyISO, negocio = 'Kiku Sushi' }) {
  const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${[slug(negocio), 'inventario', slug(vista), categoria ? slug(categoria) : null, hoyISO].filter(Boolean).join('_')}.xlsx`
}

export async function exportarInventarioExcel(items, { vista, categoria = null, filtros = [], hoyISO, negocio = 'Kiku Sushi' }) {
  const XLSX = await import('xlsx')
  const m = matrizInventario(items, { vista, filtros: [categoria, ...filtros], negocio })
  const ws = XLSX.utils.aoa_to_sheet(m.matriz)
  // Cada fórmula lleva su resultado de hoy (Contado vacío → Diferencia vacía;
  // totales de hoy), así el archivo se ve bien en cualquier programa, y Excel
  // la recalcula apenas se anota algo.
  for (const [addr, f] of Object.entries(formulasInventario(m))) {
    const anterior = ws[addr]
    ws[addr] = anterior && typeof anterior.v === 'number'
      ? { t: 'n', v: anterior.v, f }
      : f.startsWith('SUM(') ? { t: 'n', v: 0, f } : { t: 's', v: '', f }
  }
  // Plata con dos decimales (las cantidades quedan en General: 6, 2,5).
  const range = XLSX.utils.decode_range(ws['!ref'])
  for (let R = m.filaTitulos + 1; R <= range.e.r; R++) {
    for (const C of [8, 9, 13]) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C })
      if (ws[addr]) ws[addr].z = '"$"#,##0.00'
    }
  }
  ws['!cols'] = [{ wch: 42 }, { wch: 13 }, { wch: 12 }, { wch: 24 }, { wch: 8 }, { wch: 14 }, { wch: 9 }, { wch: 9 },
    { wch: 13 }, { wch: 15 }, { wch: 16 }, { wch: 10 }, { wch: 11 }, { wch: 15 }, { wch: 30 }]
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: m.filaTitulos, c: 0 }, e: { r: m.ultimaFila, c: COLUMNAS_INVENTARIO.length - 1 } }) }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Inventario')
  XLSX.writeFile(wb, nombreArchivoInventario({ vista, categoria, hoyISO, negocio }))
}
