// ────────────────────────────────────────────────────────────────────────────
// Verifica la matriz del Excel de Inventario (26/11): columnas, filas en el
// orden de pantalla, valor del stock, fórmulas de Contado/Diferencia, total y
// nombre del archivo.
//
// Uso:  npm run verificar:inventario
// ────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as inv from '../src/lib/inventarioExcel.js'

const items = [
  { nombre: 'Cerveza Corona x330cc', tipo_stock: 'materia_prima', categoria: 'Bebidas', proveedor: 'VINESCO SAS', unidad: 'u',
    stock_actual: '6.00', stock_minimo: '4.00', precio_unitario: '1977.6', stock_movimientos: [{ created_at: '2026-11-20T15:00:00Z' }, { created_at: '2026-11-01T15:00:00Z' }] },
  { nombre: 'Las Perdices LATE HARVEST x 500cc', tipo_stock: 'materia_prima', categoria: 'bebidas', proveedor: null, unidad: 'u',
    stock_actual: 16, stock_minimo: 5, precio_unitario: 7945.04, notas: 'estante 2' },
  { nombre: 'Vino sin precio', tipo_stock: 'materia_prima', categoria: 'Bebidas', unidad: 'u', stock_actual: 0, stock_minimo: 2, precio_unitario: 0 },
  { nombre: 'Arroz cocido', tipo_stock: 'produccion', unidad: 'kg', stock_actual: 2.5, stock_minimo: 1, _receta: { nombre: 'Arroz de sushi' } },
]

assert.equal(inv.COLUMNAS_INVENTARIO.length, 15)
assert.deepEqual(inv.COLUMNAS_INVENTARIO.slice(11, 14), ['Contado', 'Diferencia', 'Diferencia en $'])

const f = inv.filasInventario(items)
assert.deepEqual(f.map(x => x.producto), items.map(i => i.nombre), 'en el orden de la pantalla')
assert.equal(f[0].categoria, 'Bebidas')
assert.equal(f[1].categoria, 'Bebidas', 'la categoría se normaliza')
assert.equal(f[0].origen, 'VINESCO SAS')
assert.equal(f[1].origen, '')
assert.equal(f[3].origen, 'Receta: Arroz de sushi')
assert.equal(f[3].tipo, 'Intermedia')
assert.equal(f[3].categoria, '', 'los elaborados no tienen categoría')
assert.equal(f[0].stock, 6)
assert.equal(f[0].estado, 'Medio')
assert.equal(f[2].estado, 'Crítico')
assert.equal(f[0].valor, 11865.6, '6 × $1.977,6')
assert.equal(f[1].valor, 127120.64)
assert.equal(f[2].precio, null, 'sin precio, vacío (no $0)')
assert.equal(f[2].valor, null)
assert.equal(f[0].ultimoMovimiento, '20/11/2026', 'el movimiento más nuevo')
assert.equal(f[1].ultimoMovimiento, '')
assert.equal(f[1].notas, 'estante 2')

const m = inv.matrizInventario(items, { vista: 'Materia prima', filtros: ['Bebidas', null, 'búsqueda «perdices»'], exportadoEl: new Date('2026-11-26T17:05:00Z') })
assert.equal(m.matriz[0][0], 'Kiku Sushi · Inventario')
assert.equal(m.matriz[1][0], 'Materia prima · Bebidas · búsqueda «perdices»')
assert.equal(m.matriz[2][0], 'Exportado el 26/11/2026 14:05 · 4 productos · Valor del stock: $138.986,24')
assert.match(m.matriz[3][0], /anotá lo contado en «Contado» y la diferencia se calcula sola/)
assert.equal(m.filaTitulos, 5)
assert.deepEqual(m.matriz[5], inv.COLUMNAS_INVENTARIO)
assert.equal(m.primeraFila, 6)
assert.equal(m.ultimaFila, 9)
assert.deepEqual(m.matriz[6].slice(0, 11), ['Cerveza Corona x330cc', 'Materia prima', 'Bebidas', 'VINESCO SAS', 'u', 6, 4, 'Medio', 1977.6, 11865.6, '20/11/2026'])
assert.equal(m.matriz[6][11], null, '«Contado» vacío para anotar')
assert.equal(m.matriz[10][0], 'TOTAL')
assert.equal(m.matriz[10][9], 138986.24)
assert.equal(m.totalValor, 138986.24)

const fx = inv.formulasInventario(m)
assert.equal(fx.M7, 'IF(L7="","",L7-F7)', 'Diferencia = Contado − Stock, solo si se anotó')
assert.equal(fx.N7, 'IF(OR(L7="",I7=""),"",M7*I7)', 'en pesos, al precio')
assert.equal(fx.M10, 'IF(L10="","",L10-F10)')
assert.equal(fx.J11, 'SUM(J7:J10)')
assert.equal(fx.N11, 'SUM(N7:N10)')
assert.equal(Object.keys(inv.formulasInventario(inv.matrizInventario([]))).length, 0, 'sin productos, sin fórmulas')

assert.equal(inv.nombreArchivoInventario({ vista: 'Materia prima', categoria: 'Bebidas', hoyISO: '2026-11-26' }), 'kiku-sushi_inventario_materia-prima_bebidas_2026-11-26.xlsx')
assert.equal(inv.nombreArchivoInventario({ vista: 'Producción intermedia', hoyISO: '2026-11-26' }), 'kiku-sushi_inventario_produccion-intermedia_2026-11-26.xlsx')

console.log('Excel de Inventario: lógica OK')
