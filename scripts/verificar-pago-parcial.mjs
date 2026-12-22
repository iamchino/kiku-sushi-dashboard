// ────────────────────────────────────────────────────────────────────────────
// Verifica la lógica pura de los pagos parciales (SQL 68) y del menú «Cuentas
// a pagar» (SQL 69): los tres números de una factura, qué admite un pago
// parcial, cómo se lee el monto, las marcas de las listas, el total de la
// factura para el IVA, y dónde dice el dashboard que está cada pantalla.
//
// Uso:  npm run verificar:parcial
// ────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as p from '../src/lib/pagoParcial.js'
import { filasLibroIvaCompras, resumenIvaCompras, totalFactura } from '../src/lib/ivaCompras.js'
import { DOMINIOS, dominiosVisibles, dondeEsta, pagosTienePantalla } from '../src/components/layout/dominios.js'

// ══ 1) La factura de la consulta: $674.480,27; se le transfieren $150.000 ════
const vieja = { id: 'v', estado: 'pendiente', monto: 1000 }                       // base sin el SQL 68
const entera = { id: 'f', estado: 'pendiente', monto: '674480.27', pagado_parcial: 0, pago_parcial_de: null }
const enParte = { ...entera, monto: '524480.27', pagado_parcial: '150000.00' }
const pago = { id: 'h', estado: 'pagado', monto: 150000, pagado_parcial: 0, pago_parcial_de: 'f' }
const saldada = { ...entera, estado: 'pagado', monto: '174480.27', pagado_parcial: '500000.00' }

assert.equal(p.parcialesDisponibles([vieja]), false, 'sin la columna, la base no tiene los pagos parciales')
assert.equal(p.parcialesDisponibles([vieja, entera]), true)
assert.equal(p.parcialesDisponibles([]), false)

assert.deepEqual(p.resumenFactura(entera), { total: 674480.27, pagado: 0, resta: 674480.27, enPartes: 0, saldada: false })
assert.deepEqual(p.resumenFactura(enParte), { total: 674480.27, pagado: 150000, resta: 524480.27, enPartes: 150000, saldada: false })
assert.deepEqual(p.resumenFactura(saldada), { total: 674480.27, pagado: 674480.27, resta: 0, enPartes: 500000, saldada: true })

// ══ 2) A qué se le puede cargar un pago parcial ═════════════════════════════
assert.ok(p.admiteParcial(entera))
assert.ok(p.admiteParcial(enParte), 'una factura que ya tiene pagos parciales admite otro')
assert.ok(!p.admiteParcial(pago), 'un pago parcial no admite otro adentro')
assert.ok(!p.admiteParcial(saldada), 'una factura pagada, tampoco')
assert.ok(!p.admiteParcial(vieja), 'sin el SQL 68 no se ofrece')
assert.ok(!p.admiteParcial(null))
assert.ok(!p.admiteParcial({ ...entera, medio_pago: 'tarjeta_credito' }), 'lo de la tarjeta se paga con el resumen')
assert.ok(p.admiteParcial({ ...entera, medio_pago: 'transferencia' }))
assert.ok(p.esPagoParcial(pago) && !p.esPagoParcial(enParte))
assert.ok(p.tieneParciales(enParte) && !p.tieneParciales(entera) && !p.tieneParciales(pago))

// ══ 3) El monto que se escribe ══════════════════════════════════════════════
assert.deepEqual(p.validarParcial({ monto: '', resta: 524480.27 }), { ok: false, vacio: true, error: null })
assert.deepEqual(p.validarParcial({ monto: '200000', resta: 524480.27 }), { ok: true, monto: 200000, esUltimo: false, restaDespues: 324480.27, error: null })
assert.deepEqual(p.validarParcial({ monto: '200.000,50', resta: 524480.27 }), { ok: true, monto: 200000.5, esUltimo: false, restaDespues: 324479.77, error: null })
assert.equal(p.validarParcial({ monto: '524480.27', resta: '524480.27' }).esUltimo, true, 'todo lo que resta = el último pago')
assert.equal(p.validarParcial({ monto: '524480,27', resta: 524480.27 }).restaDespues, 0)
assert.match(p.validarParcial({ monto: '524480.28', resta: 524480.27 }).error, /más de lo que resta pagar \(\$524\.480,27\)/)
assert.match(p.validarParcial({ monto: '0', resta: 100 }).error, /mayor a cero/)
assert.match(p.validarParcial({ monto: '-5', resta: 100 }).error, /mayor a cero/)
assert.match(p.validarParcial({ monto: 'abc', resta: 100 }).error, /no es un número/)
// Un punto solo es decimal, como en Registrar pago: "150.000" son 150 pesos.
assert.equal(p.validarParcial({ monto: '150.000', resta: 524480.27 }).monto, 150)

// ══ 4) Las marcas de las listas y los avisos ════════════════════════════════
assert.equal(p.marcaParcial(entera), null)
assert.equal(p.marcaParcial(vieja), null)
assert.deepEqual([p.marcaParcial(enParte).tipo, p.marcaParcial(enParte).texto], ['resta', 'pagado $150.000 de $674.480,27'])
assert.deepEqual([p.marcaParcial(pago).tipo, p.marcaParcial(pago).texto], ['parcial', 'pago parcial'])
assert.deepEqual([p.marcaParcial(saldada).tipo, p.marcaParcial(saldada).texto], ['saldada', 'último pago · factura de $674.480,27'])

assert.equal(p.avisoAlCorregir(entera), null)
assert.match(p.avisoAlCorregir(enParte), /era de \$674\.480,27 y se pagaron \$150\.000\. El monto de acá es lo que resta/)
assert.match(p.avisoAlCorregir(pago), /Es un pago parcial de una factura.*No puede quedar pendiente/)
assert.match(p.avisoAlCorregir(saldada), /se pagó en partes: era de \$674\.480,27/)

assert.equal(p.mensajePagoParcial({ saldada: false, monto: 150000, resta: 524480.27, total: 674480.27, origen: 'banco' }),
  'Pago parcial registrado por $150.000. Quedan por pagar $524.480,27 de $674.480,27.')
assert.match(p.mensajePagoParcial({ saldada: false, monto: 200000, resta: 324480.27, total: 674480.27, origen: 'caja' }), /Salió de la caja del día/)
assert.match(p.mensajePagoParcial({ saldada: true, monto: 174480.27, resta: 0, total: 674480.27, origen: 'caja_fuerte' }),
  /La factura quedó saldada \(\$674\.480,27 en total\) y salió de los pendientes\. Salió de la caja fuerte/)

// ══ 5) El IVA es de la factura entera ═══════════════════════════════════════
const conIva = { ...enParte, iva_credito: 117058.56, iva_alicuota: '21', factura_fecha: '2026-11-13', descripcion: 'FC783636', proveedor: { razon_social: 'Pesce' } }
assert.equal(totalFactura(conIva), 674480.27, 'lo que resta + lo pagado en partes')
assert.equal(totalFactura({ monto: 1000 }), 1000, 'sin pagos parciales (o sin el SQL 68), el monto')
assert.deepEqual(resumenIvaCompras([conIva]), { facturas: 1, total: 674480.27, iva: 117058.56, sinIva: 557421.71 })
const libro = filasLibroIvaCompras([conIva])
assert.equal(libro[0]['Total'], 674480.27)
assert.equal(libro[0]['Sin IVA (neto y otros)'], 557421.71)
assert.equal(libro[0]['Estado'], 'Pagada en parte')
assert.equal(filasLibroIvaCompras([{ ...conIva, pagado_parcial: 0, monto: 674480.27 }])[0]['Estado'], 'Pendiente de pago')
assert.equal(filasLibroIvaCompras([{ ...conIva, estado: 'pagado' }])[0]['Estado'], 'Pagada')

// ══ 6) El menú: con el SQL 69 y sin él ══════════════════════════════════════
const base = [
  { id: 'caja', nombre: 'Caja y facturación', ruta: '/caja', grupo: 'Dinero', orden: 210 },
  { id: 'finanzas', nombre: 'Finanzas', ruta: '/finanzas', grupo: 'Dinero', orden: 220 },
  { id: 'stock', nombre: 'Inventario', ruta: '/stock', grupo: 'Producto', orden: 130 },
]
const antes = [...base,
  { id: 'pagos', nombre: 'Pagos', ruta: null, grupo: 'Dinero', orden: 215 },
  { id: 'cuentas_corrientes', nombre: 'Cuentas corrientes', ruta: '/cuentas-corrientes', grupo: 'Dinero', orden: 225 },
  { id: 'proveedores', nombre: 'Proveedores', ruta: '/proveedores', grupo: 'Producto', orden: 150 },
]
const despues = [...base,
  { id: 'pagos', nombre: 'Pagos', ruta: '/pagos', grupo: 'Cuentas a pagar', orden: 230 },
  { id: 'proveedores', nombre: 'Proveedores', ruta: '/proveedores', grupo: 'Cuentas a pagar', orden: 235 },
  { id: 'cuentas_corrientes', nombre: 'Cuentas corrientes', ruta: '/cuentas-corrientes', grupo: 'Cuentas a pagar', orden: 240 },
]
const menu = (recursos) => dominiosVisibles([...recursos].sort((a, b) => a.orden - b.orden)).map(d => `${d.grupo}: ${d.items.map(i => i.nombre).join(', ')}`)
assert.deepEqual(menu(antes), ['Producto: Inventario, Proveedores', 'Dinero: Caja y facturación, Finanzas, Cuentas corrientes'])
assert.deepEqual(menu(despues), ['Producto: Inventario', 'Dinero: Caja y facturación, Finanzas', 'Cuentas a pagar: Pagos, Proveedores, Cuentas corrientes'])
assert.equal(dominiosVisibles(despues.sort((a, b) => a.orden - b.orden)).find(d => d.grupo === 'Cuentas a pagar').ruta, '/pagos', 'el área abre en Pagos')
assert.ok(DOMINIOS.findIndex(d => d.grupo === 'Cuentas a pagar') === DOMINIOS.findIndex(d => d.grupo === 'Dinero') + 1, 'va justo después de Dinero')
// Quien no ve Pagos (el encargado, si se lo sacan): el área queda con lo que sí ve.
assert.deepEqual(menu(despues.filter(r => r.id !== 'pagos' && r.id !== 'cuentas_corrientes')).at(-1), 'Cuentas a pagar: Proveedores')

assert.equal(pagosTienePantalla(antes), false)
assert.equal(pagosTienePantalla(despues), true)
assert.equal(pagosTienePantalla([]), false, 'modo de respaldo (sin la matriz): Pagos sigue en Caja')
assert.equal(dondeEsta(antes, 'pagos', 'Caja → Pagos'), 'Caja → Pagos')
assert.equal(dondeEsta(despues, 'pagos', 'Caja → Pagos'), 'Cuentas a pagar → Pagos')
assert.equal(dondeEsta(antes, 'cuentas_corrientes', 'x'), 'Dinero → Cuentas corrientes')
assert.equal(dondeEsta(despues, 'cuentas_corrientes', 'x'), 'Cuentas a pagar → Cuentas corrientes')
assert.equal(dondeEsta([], 'pagos', 'Caja y facturación → Pagos'), 'Caja y facturación → Pagos')

console.log('✓ Pagos parciales: los números de la factura, qué lo admite, el monto, las marcas, el IVA sobre el total. Menú «Cuentas a pagar»: con el SQL 69 y sin él.')
