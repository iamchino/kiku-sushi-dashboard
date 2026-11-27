// ────────────────────────────────────────────────────────────────────────────
// Verifica la lógica del «Control de descuento» de Inventario (27/11): leer el
// control de la base, los números del encabezado, comparar nombres (carta ↔
// recetas / inventario), las sugerencias para conectar un producto, sumar
// vínculos y saber si los renglones de un pedido cambiaron.
//
// Uso:  npm run verificar:descuento
// ────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as cd from '../src/lib/controlDescuento.js'

// ── Período ─────────────────────────────────────────────────────────────────
// 27/11 01:30 en Argentina (04:30 UTC): sigue siendo el 27.
assert.deepEqual(cd.rangoControl(7, new Date('2026-11-27T04:30:00Z')), { desde: '2026-11-21', hasta: '2026-11-27' })
// 27/11 22:30 en Argentina es 28/11 en UTC: hoy sigue siendo el 27.
assert.deepEqual(cd.rangoControl(30, new Date('2026-11-28T01:30:00Z')), { desde: '2026-10-29', hasta: '2026-11-27' })
assert.equal(cd.rangoControl(500, new Date('2026-11-27T15:00:00Z')).desde, '2026-08-28', 'tope de 92 días')

// ── Nombres ─────────────────────────────────────────────────────────────────
assert.equal(cd.normalizarNombre('Agua c/gas'), 'agua con gas')
assert.equal(cd.normalizarNombre('AGUA  S/GAS '), 'agua sin gas')
assert.equal(cd.normalizarNombre('Fusión 15 pzas'), 'fusion 15 pzas')
assert.deepEqual(cd.palabrasClave('Las Perdices Reserva Pinot Noir x 750cc'), ['perdice', 'reserva', 'pinot', 'noir'])
assert.deepEqual(cd.palabrasClave('Las Perdices Reserva Pinot Noir'), ['perdice', 'reserva', 'pinot', 'noir'])
assert.deepEqual(cd.palabrasClave('GIN Heredero Tradicional x 700 cc'), ['gin', 'heredero', 'tradicional'])
assert.deepEqual(cd.palabrasClave('Kiku 15 pzas'), ['kiku', '15', 'pza'], 'el número de piezas distingue')
assert.deepEqual(cd.palabrasClave('Gyozas de langostinos'), ['gyoza', 'langostino'])

assert.equal(cd.parecido('Agua c/gas', 'AGUA CON GAS'), 1)
assert.equal(cd.parecido('Sprite lata', 'Sprite Lata'), 1)
assert.ok(cd.parecido('Agua c/gas', 'AGUA SIN GAS') < cd.UMBRAL_PARECIDO, 'con gas no es sin gas')
assert.ok(cd.parecido('Kiku 15 pzas', 'Kiku 12 pzas') < cd.UMBRAL_PARECIDO, '15 piezas no es 12')
assert.ok(cd.parecido('Coca cola lata', 'Coca Cola') >= cd.UMBRAL_PARECIDO)
assert.equal(cd.parecido('Cubierto', 'Salmón'), 0)
assert.equal(cd.parecido('', 'Salmón'), 0)

const grupos = [
  { label: 'Productos finales', opciones: [
    { value: 'receta:r-kiku15', label: 'Kiku 15 pzas' },
    { value: 'receta:r-phila', label: 'Philadelphia Roll' },
  ] },
  { label: 'Inventario (bebidas, reventa, insumos)', opciones: [
    { value: 'stock:s-agua-con', label: 'AGUA CON GAS', detalle: 'u' },
    { value: 'stock:s-agua-sin', label: 'AGUA SIN GAS', detalle: 'u' },
    { value: 'stock:s-coca', label: 'Coca Cola Lata 354cc', detalle: 'u' },
    { value: 'stock:s-coca-zero', label: 'Coca Cola Zero Lata 354cc', detalle: 'u' },
    { value: 'stock:s-sprite', label: 'Sprite Lata', detalle: 'u' },
    { value: 'stock:s-borrado', label: 'Viejo', disabled: true },
  ] },
]
const cand = cd.candidatosDeGrupos(grupos)
assert.equal(cand.length, 7, 'sin los deshabilitados')

let m = cd.mejoresCoincidencias('Agua c/gas', cand)
assert.equal(m.length, 1)
assert.equal(m[0].value, 'stock:s-agua-con')
assert.equal(m[0].exacta, true)
m = cd.mejoresCoincidencias('Coca cola zero lata', cand, { max: 2 })
assert.equal(m[0].value, 'stock:s-coca-zero', 'la que se llama igual va primero')
assert.equal(m[0].exacta, true)
assert.deepEqual(cd.mejoresCoincidencias('Cubierto', cand), [])
assert.deepEqual(cd.mejoresCoincidencias('', cand), [])

// ── Sugerencias para conectar un producto ───────────────────────────────────
const base = { menu_item_id: 'p1', nombre: 'Agua c/gas', tipo: 'carta', estado: 'sin_vinculo', combo: [], gemelos: [], vinculos: [], baja: [] }

let s = cd.sugerenciasDeProducto(base, cand)
assert.equal(s.length, 1)
assert.equal(s[0].tipo, 'nombre')
assert.equal(s[0].titulo, 'Baja 1 de «AGUA CON GAS»')
assert.deepEqual(s[0].vinculos, [{ receta_id: null, stock_id: 's-agua-con', variante_id: null, cantidad: 1 }])

s = cd.sugerenciasDeProducto({ ...base, nombre: 'Coca cola lata' }, cand)
assert.equal(s[0].vinculos[0].stock_id, 's-coca', 'se llama igual salvo la medida del envase')
assert.equal(s.length, 1, 'habiendo una igual, la parecida (zero) no se ofrece')

// Un combo: sus recetas, en porciones por unidad vendida. No busca por nombre.
s = cd.sugerenciasDeProducto({ ...base, nombre: 'Kiku 15 pzas',
  combo: [{ receta_id: 'r-ny', nombre: 'New York Roll', porciones: 0.5 }, { receta_id: 'r-phila', nombre: 'Philadelphia Roll', porciones: 1 }] }, cand)
assert.equal(s.length, 1)
assert.equal(s[0].tipo, 'combo')
assert.equal(s[0].detalle, '0,5 × New York Roll · 1 × Philadelphia Roll')
assert.deepEqual(s[0].vinculos, [
  { receta_id: 'r-ny', stock_id: null, variante_id: null, cantidad: 0.5 },
  { receta_id: 'r-phila', stock_id: null, variante_id: null, cantidad: 1 },
])

// El mismo producto en la otra carta ya descuenta: se copia.
s = cd.sugerenciasDeProducto({ ...base, tipo: 'delivery',
  gemelos: [{ menu_item_id: 'p2', nombre: 'Agua c/gas', tipo: 'carta', con_variantes: false, combo: [],
    vinculos: [{ receta_id: null, stock_id: 's-agua-con', cantidad: 1, nombre: 'AGUA CON GAS' }] }] }, cand)
assert.equal(s.length, 1)
assert.equal(s[0].tipo, 'gemelo')
assert.equal(s[0].titulo, 'Igual que en Carta')
assert.equal(s[0].detalle, '1 × AGUA CON GAS')
assert.deepEqual(s[0].vinculos, [{ receta_id: null, stock_id: 's-agua-con', variante_id: null, cantidad: 1 }])

// El gemelo tiene vínculos por presentación: no se pueden copiar tal cual → se busca por nombre.
s = cd.sugerenciasDeProducto({ ...base,
  gemelos: [{ menu_item_id: 'p2', nombre: 'Agua c/gas', tipo: 'delivery', con_variantes: true, combo: [], vinculos: [] }] }, cand)
assert.equal(s[0].tipo, 'nombre')

// El gemelo no descuenta pero tiene el combo armado.
s = cd.sugerenciasDeProducto({ ...base, nombre: 'Fusión 12 pzas',
  gemelos: [{ menu_item_id: 'p3', nombre: 'Fusión 12 pzas', tipo: 'delivery', con_variantes: false, vinculos: [],
    combo: [{ receta_id: 'r-phila', nombre: 'Philadelphia Roll', porciones: 2 }] }] }, cand)
assert.equal(s[0].titulo, 'Usar las recetas del combo de Delivery')
assert.deepEqual(s[0].vinculos, [{ receta_id: 'r-phila', stock_id: null, variante_id: null, cantidad: 2 }])

assert.deepEqual(cd.sugerenciasDeProducto({ ...base, nombre: 'Cubierto' }, cand), [], 'sin nada parecido, no inventa')

// ── De un ítem de Inventario a sus productos de la carta ────────────────────
const carta = [
  { id: 'c1', nombre: 'Agua c/gas', tipo: 'carta' },
  { id: 'd1', nombre: 'Agua c/gas', tipo: 'delivery' },
  { id: 'c2', nombre: 'Agua s/gas', tipo: 'carta' },
  { id: 'c3', nombre: 'Sprite lata', tipo: 'carta' },
]
assert.deepEqual(cd.productosParecidos('AGUA CON GAS', carta).map(p => p.value).sort(), ['c1', 'd1'], 'el de carta y el de delivery')
assert.deepEqual(cd.productosParecidos('Sprite Lata', carta).map(p => p.value), ['c3'])
assert.deepEqual(cd.productosParecidos('Servilletas', carta), [])

// ── Sumar vínculos ──────────────────────────────────────────────────────────
assert.deepEqual(
  cd.fusionarVinculos(
    [{ id: 'x', receta_id: 'r1', stock_id: null, variante_id: null, cantidad: '1.000' }, { receta_id: null, stock_id: 's1', variante_id: 'v1', cantidad: 2 }],
    [{ receta_id: 'r1', cantidad: 0.5 }, { stock_id: 's1', cantidad: 1 }, { stock_id: 's2', cantidad: 0 }, null, { cantidad: 3 }]),
  [
    { variante_id: null, receta_id: 'r1', stock_id: null, cantidad: 1.5 },
    { variante_id: 'v1', receta_id: null, stock_id: 's1', cantidad: 2 },
    { variante_id: null, receta_id: null, stock_id: 's1', cantidad: 1 },
  ], 'mismo destino se suma; por presentación es otra fila; sin cantidad o sin destino se descarta')
assert.deepEqual(cd.fusionarVinculos(null, null), [])

// ── Leer el control y el encabezado ─────────────────────────────────────────
const control = cd.normalizarControl({
  desde: '2026-10-29', hasta: '2026-11-27',
  pedidos: { entregados: 196, con_descuento: 54, sin_descuento: 142, con_error: 0, cobrados_sin_cerrar: 0, ultimo_descuento: '2026-11-22T01:11:00Z' },
  renglones: { total: 719, sin_producto: 0, unidades: '968', unidades_que_descuentan: '96', unidades_que_no: '645', unidades_no_aplica: '227' },
  dias: [{ fecha: '2026-11-21', entregados: 12, con_descuento: 4 }],
  productos: [
    { menu_item_id: 'a', nombre: 'Cubierto', tipo: 'carta', categoria: 'Salon', unidades: '165', pedidos: 60, estado: 'no_aplica' },
    { menu_item_id: 'b', nombre: 'Agua c/gas', tipo: 'carta', categoria: 'Bebidas sin alcohol', unidades: '50', pedidos: 30, estado: 'sin_vinculo' },
    { menu_item_id: 'c', nombre: 'Copa Dulce', tipo: 'carta', categoria: 'Postres', unidades: 16, pedidos: 10, estado: 'descuenta',
      baja: [{ stock_id: 's', nombre: 'WAFLES', unidad: 'u' }], vinculos: [{ receta_id: 'r', nombre: 'Copa Dulce', cantidad: '1.000', vacia: false }] },
    { menu_item_id: 'd', nombre: 'Tataki', tipo: 'delivery', categoria: 'Entradas', unidades: 2, pedidos: 2, estado: 'receta_vacia',
      vinculos: [{ receta_id: 'r2', nombre: 'Tataki', cantidad: 1, vacia: true }] },
  ],
  sueltos: [
    { stock_id: 's1', nombre: 'Servilletas', categoria: 'Varios', unidad: 'u', stock_actual: '100.00' },
    { stock_id: 's2', nombre: 'AGUA CON GAS', categoria: 'Bebidas', unidad: 'u', stock_actual: '44.00', en_recetas: [] },
    { stock_id: 's3', nombre: 'Sprite Lata', categoria: 'bebidas', unidad: 'u', stock_actual: 11 },
    { stock_id: 's4', nombre: 'Lavandina', categoria: null, unidad: 'l', stock_actual: 3 },
  ],
})
assert.equal(control.productos[0].unidades, 165)
assert.deepEqual(control.productos[1].gemelos, [], 'las listas siempre están')
assert.equal(control.productos[2].vinculos[0].cantidad, 1)
assert.equal(control.sueltos[0].stock_actual, 100)
assert.deepEqual(control.libres, [])

const r = cd.resumenControl(control)
assert.equal(r.unidades, 968)
assert.equal(r.descuentan, 96)
assert.equal(r.no, 645)
assert.equal(r.noAplica, 227)
assert.equal(r.pct, 13, '96 de las 741 que deberían bajar algo')
assert.equal(r.productosPendientes, 2, 'sin vínculo + receta vacía')
assert.equal(r.productosConectados, 1)
assert.equal(r.productosNoAplica, 1)
assert.equal(r.sueltos, 4)
assert.equal(cd.resumenControl(cd.normalizarControl(null)).pct, null, 'sin ventas no hay porcentaje')

assert.equal(cd.motivoPendiente(control.productos[1]), 'No tiene cargado qué descuenta: se vende y no baja nada del stock.')
assert.equal(cd.motivoPendiente(control.productos[3]), 'Está conectado a la receta «Tataki», que no tiene ingredientes cargados: no baja nada.')
assert.equal(cd.textoBaja(control.productos[2]), 'WAFLES')

// ── Filtros ─────────────────────────────────────────────────────────────────
assert.deepEqual(cd.filtrarProductos(control.productos, { estados: cd.ESTADOS_PENDIENTES }).map(p => p.menu_item_id), ['b', 'd'])
assert.deepEqual(cd.filtrarProductos(control.productos, { estados: cd.ESTADOS_PENDIENTES, tipo: 'delivery' }).map(p => p.menu_item_id), ['d'])
assert.deepEqual(cd.filtrarProductos(control.productos, { texto: 'AGUA gas' }).map(p => p.menu_item_id), ['b'])
assert.deepEqual(cd.filtrarProductos(control.productos, { texto: 'wafles' }).map(p => p.menu_item_id), ['c'], 'busca también en lo que baja')
assert.deepEqual(cd.filtrarProductos(control.productos, { texto: 'postres' }).map(p => p.menu_item_id), ['c'], 'y en la categoría')

const g = cd.agruparSueltos(control.sueltos)
assert.deepEqual(g.map(x => x.categoria), ['Bebidas', 'Sin categoría', 'Varios'], 'bebidas primero; Bebidas y bebidas son una')
assert.equal(g[0].bebidas, true)
assert.deepEqual(g[0].items.map(x => x.nombre), ['AGUA CON GAS', 'Sprite Lata'])
assert.deepEqual(cd.agruparSueltos(control.sueltos, 'sprite').map(x => x.items.length), [1])

// ── Renglones de un pedido ──────────────────────────────────────────────────
const renglones = [
  { nombre: 'Coca Cola', cantidad: 2, precio_unitario: '2000.00', notas: null, menu_item_id: 'm1', variante_id: null, enviado_cocina: true },
  { nombre: 'Roll', cantidad: 1, precio_unitario: 9000, notas: 'sin queso', menu_item_id: 'm2', variante_id: 'v1' },
]
const iguales = [
  { nombre: ' Roll', cantidad: 1, precio_unitario: 9000, notas: 'sin queso', menu_item_id: 'm2', variante_id: 'v1' },
  { nombre: 'Coca Cola', cantidad: 2, precio_unitario: 2000, notas: '', menu_item_id: 'm1' },
]
assert.equal(cd.mismosRenglones(renglones, iguales), true, 'mismo contenido en otro orden')
assert.equal(cd.mismosRenglones(renglones, [iguales[0], { ...iguales[1], cantidad: 3 }]), false)
assert.equal(cd.mismosRenglones(renglones, [iguales[0], { ...iguales[1], precio_unitario: 2100 }]), false)
assert.equal(cd.mismosRenglones(renglones, [iguales[0], { ...iguales[1], menu_item_id: 'm9' }]), false)
assert.equal(cd.mismosRenglones(renglones, [iguales[0], { ...iguales[1], notas: 'sin hielo' }]), false)
assert.equal(cd.mismosRenglones(renglones, [iguales[0]]), false)
assert.equal(cd.mismosRenglones([], []), true)
assert.equal(cd.mismosRenglones(null, iguales), false)

assert.equal(cd.cantidadCorta(0.5), '0,5')
assert.equal(cd.cantidadCorta('2.000'), '2')
assert.equal(cd.etiquetaTipo('delivery'), 'Delivery')

console.log('✓ Control de descuento: período, nombres, sugerencias, vínculos, encabezado, filtros y renglones')
