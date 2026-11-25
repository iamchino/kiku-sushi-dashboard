// ────────────────────────────────────────────────────────────────────────────
// Verifica la lógica pura de la ficha nueva del empleado (25/11): el estado
// del carnet de manipulación (aviso desde 30 días antes), la lista de avisos,
// la edad y las validaciones.
//
// Uso:  npm run verificar:carnet
// ────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as c from '../src/lib/carnet.js'

const HOY = '2026-11-25'
assert.equal(c.DIAS_AVISO_CARNET, 30)
assert.equal(c.diasEntre('2026-11-25', '2026-12-25'), 30)
assert.equal(c.diasEntre('2026-02-28', '2026-03-01'), 1, 'sin zona horaria ni horario de verano')
assert.equal(c.diasEntre('2026-11-25', '2026-11-20'), -5)

// ══ 1) Estado ═══════════════════════════════════════════════════════════════
assert.deepEqual(c.estadoCarnet(null, HOY), { estado: 'sin_dato', dias: null, texto: 'Sin carnet cargado', corto: 'sin carnet' })
assert.equal(c.estadoCarnet('2026-12-26', HOY).estado, 'vigente', '31 días: todavía no avisa')
assert.equal(c.estadoCarnet('2026-12-26', HOY).texto, 'Vigente hasta el 26/12/2026')
assert.deepEqual(c.estadoCarnet('2026-12-25', HOY), { estado: 'por_vencer', dias: 30, texto: 'Vence el 25/12/2026 (faltan 30 días)', corto: 'carnet vence en 30 días' }, 'a los 30 días ya avisa')
assert.equal(c.estadoCarnet('2026-11-26', HOY).texto, 'Vence el 26/11/2026 (falta 1 día)')
assert.equal(c.estadoCarnet('2026-11-26', HOY).corto, 'carnet vence en 1 día')
assert.deepEqual(c.estadoCarnet('2026-11-25', HOY), { estado: 'por_vencer', dias: 0, texto: 'Vence hoy (25/11/2026)', corto: 'carnet vence hoy' })
assert.deepEqual(c.estadoCarnet('2026-11-24', HOY), { estado: 'vencido', dias: -1, texto: 'Venció el 24/11/2026 (hace 1 día)', corto: 'carnet vencido' })
assert.equal(c.estadoCarnet('2026-10-01', HOY).texto, 'Venció el 01/10/2026 (hace 55 días)')

// ══ 2) Avisos ═══════════════════════════════════════════════════════════════
const emps = [
  { id: 'a', nombre: 'Ana', activo: true, carnet_manipulacion_vence: '2026-12-20' },
  { id: 'b', nombre: 'Beto', activo: true, carnet_manipulacion_vence: '2026-11-01' },
  { id: 'c', nombre: 'Caro', activo: true, carnet_manipulacion_vence: '2027-05-01' },
  { id: 'd', nombre: 'Dani', activo: false, carnet_manipulacion_vence: '2026-11-01' },
  { id: 'e', nombre: 'Eli', activo: true, carnet_manipulacion_vence: null },
  { id: 'f', nombre: 'Fede', activo: true },
]
const av = c.avisosCarnet(emps, HOY)
assert.deepEqual(av.map(a => a.empleado.id), ['b', 'a'], 'vencido primero, después el que vence; ni la baja, ni el vigente, ni sin dato')
assert.deepEqual(av.map(a => a.estado), ['vencido', 'por_vencer'])
assert.equal(av[1].dias, 25)
assert.equal(c.sinCarnet(emps), 2, 'activos sin el vencimiento cargado')
assert.deepEqual(c.avisosCarnet([], HOY), [])

// ══ 3) Edad y validaciones ══════════════════════════════════════════════════
assert.equal(c.edad('1969-05-08', HOY), 57)
assert.equal(c.edad('2000-11-25', HOY), 26, 'cumple hoy')
assert.equal(c.edad('2000-11-26', HOY), 25, 'cumple mañana')
assert.equal(c.edad(null, HOY), null)
assert.equal(c.validarDatosLegajo({ fecha_nacimiento: '1990-01-01', domicilio: 'Pasco 100', carnet_manipulacion_numero: '123' }, HOY), null)
assert.equal(c.validarDatosLegajo({}, HOY), null, 'todo opcional')
assert.match(c.validarDatosLegajo({ fecha_nacimiento: '2026-12-01' }, HOY), /futura/)
assert.match(c.validarDatosLegajo({ fecha_nacimiento: '1890-01-01' }, HOY), /Revisá/)
assert.match(c.validarDatosLegajo({ fecha_nacimiento: '2020-01-01' }, HOY), /menos de 14/)
assert.match(c.validarDatosLegajo({ domicilio: 'x'.repeat(301) }, HOY), /largo/)
assert.match(c.validarDatosLegajo({ carnet_manipulacion_numero: '9'.repeat(61) }, HOY), /largo/)

console.log('Ficha del empleado y carnet: lógica OK')
