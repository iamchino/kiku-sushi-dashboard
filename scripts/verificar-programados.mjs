// ─────────────────────────────────────────────────────────────────────────────
// Verifica la lógica pura de los pedidos programados y los pagos adelantados
// (SQL 70): qué es "para otro día" (con el corte de las 6), la ventana de hoy
// de Cocina, los números de un pedido con adelanto, las marcas de las listas,
// la agenda por día y el campo de fecha de «Programar».
//
// Uso:  npm run verificar:programados
// ─────────────────────────────────────────────────────────────────────────────
import assert from 'node:assert/strict'
import * as p from '../src/lib/programados.js'

const L = (a, m, d, h = 0, mi = 0) => new Date(a, m - 1, d, h, mi)       // hora local
const ahora = L(2026, 12, 22, 19, 30)                                     // martes 22/12, 19:30
const ped = (extra = {}) => ({ id: 'x', numero: 1, canal: 'takeaway', estado: 'pendiente', total: 80000, adelantos: [], ...extra })

// ══ 1) El día de servicio: la madrugada es de la noche anterior ═════════════
assert.equal(p.diaServicio(L(2026, 12, 22, 19, 30)), '2026-12-22')
assert.equal(p.diaServicio(L(2026, 12, 23, 0, 30)), '2026-12-22', 'las 0:30 del 23 son de la noche del 22')
assert.equal(p.diaServicio(L(2026, 12, 23, 5, 59)), '2026-12-22')
assert.equal(p.diaServicio(L(2026, 12, 23, 6, 0)), '2026-12-23')
assert.equal(p.diaServicio('no es una fecha'), null)

// ══ 2) Qué es un pedido programado ══════════════════════════════════════════
assert.equal(p.esParaOtroDia(ped({ programado_para: L(2026, 12, 24, 20, 30) }), ahora), true)
assert.equal(p.esParaOtroDia(ped({ programado_para: L(2026, 12, 22, 21, 0) }), ahora), false, 'más tarde hoy no es otro día')
assert.equal(p.esParaOtroDia(ped({ programado_para: L(2026, 12, 23, 0, 30) }), ahora), false, 'las 0:30 de esta noche tampoco')
assert.equal(p.esParaOtroDia(ped({ programado_para: L(2026, 12, 23, 13, 0) }), ahora), true)
assert.equal(p.esParaOtroDia(ped(), ahora), false, 'sin horario')
assert.equal(p.esProgramado(ped({ programado_para: L(2026, 12, 24, 20, 30) }), ahora), true)
assert.equal(p.esProgramado(ped({ programado_para: L(2026, 12, 24, 20, 30), estado: 'entregado' }), ahora), false, 'cerrado ya no es programado')
assert.equal(p.esProgramado(ped({ programado_para: L(2026, 12, 24, 20, 30), estado: 'cancelado' }), ahora), false)
assert.equal(p.esProgramado(ped({ programado_para: L(2026, 12, 24, 20, 30), canal: 'salon' }), ahora), false, 'una mesa no se programa')
assert.equal(p.esProgramado(ped({ programado_para: L(2026, 12, 24, 20, 30), mesa_id: 'm' }), ahora), false)
assert.equal(p.estaAtrasado(ped({ programado_para: L(2026, 12, 20, 20, 30) }), ahora), true)
assert.equal(p.estaAtrasado(ped({ programado_para: L(2026, 12, 22, 13, 0) }), ahora), false, 'el de hoy al mediodía no está atrasado: es de hoy')
assert.equal(p.estaAtrasado(ped({ programado_para: L(2026, 12, 20, 20, 30), estado: 'entregado' }), ahora), false)
assert.equal(p.sePuedeProgramar(ped()), true)
assert.equal(p.sePuedeProgramar(ped({ estado: 'entregado' })), true, 'uno cerrado se puede pasar a programado')
assert.equal(p.sePuedeProgramar(ped({ estado: 'cancelado' })), false)
assert.equal(p.sePuedeProgramar(ped({ canal: 'salon' })), false)

// ══ 3) La ventana de hoy de Cocina: el día de servicio, de 6 a 6 ════════════
const v = p.ventanaDeHoy(ahora)
assert.equal(new Date(v.desde).getTime(), L(2026, 12, 22, 6).getTime())
assert.equal(new Date(v.hasta).getTime(), L(2026, 12, 23, 6).getTime())
const madrugada = p.ventanaDeHoy(L(2026, 12, 23, 1, 0))
assert.equal(new Date(madrugada.desde).getTime(), L(2026, 12, 22, 6).getTime(), 'a la 1 de la mañana sigue siendo la noche del 22')
assert.equal(new Date(madrugada.hasta).getTime(), L(2026, 12, 23, 6).getTime())

// ══ 4) Los números de un pedido con pago adelantado ═════════════════════════
const a = (monto, medio = 'transferencia', extra = {}) => ({ id: 'a' + monto + medio, monto, medio_pago: medio, recibido_el: '2026-12-20', ...extra })
assert.deepEqual(
  (({ lineas, ...r }) => r)(p.resumenAdelanto(ped())),
  { total: 80000, adelantado: 0, resta: 80000, sobra: 0, estado: 'sin_pago' })
const sena = ped({ adelantos: [a(30000)] })
assert.deepEqual((({ lineas, ...r }) => r)(p.resumenAdelanto(sena)), { total: 80000, adelantado: 30000, resta: 50000, sobra: 0, estado: 'sena' })
const pago = ped({ adelantos: [a(30000), a(50000, 'efectivo')] })
assert.deepEqual((({ lineas, ...r }) => r)(p.resumenAdelanto(pago)), { total: 80000, adelantado: 80000, resta: 0, sobra: 0, estado: 'pago' })
const conAnulado = ped({ adelantos: [a(30000), a(50000, 'efectivo', { anulado_at: '2026-12-21T10:00:00Z' })] })
assert.equal(p.resumenAdelanto(conAnulado).adelantado, 30000, 'un adelanto anulado no cuenta')
assert.equal(p.adelantosVigentes(conAnulado).length, 1)
const sobra = ped({ total: 20000, adelantos: [a(30000)] })
assert.deepEqual((({ lineas, ...r }) => r)(p.resumenAdelanto(sobra)), { total: 20000, adelantado: 30000, resta: 0, sobra: 10000, estado: 'sobra' })
assert.equal(p.resumenAdelanto(ped({ total: '674480.27', adelantos: [a('150000.00')] })).resta, 524480.27, 'los importes llegan como texto')
assert.equal(p.resumenAdelanto(ped({ total: 80000, adelantos: [a(79999.8)] })).estado, 'pago', 'una diferencia de centavos es pago')

assert.equal(p.mediosDeAdelanto(pago), 'transferencia + efectivo')
assert.equal(p.mediosDeAdelanto(ped({ adelantos: [a(1), a(2)] })), 'transferencia')
assert.equal(p.marcaAdelanto(ped()), null)
assert.deepEqual(p.marcaAdelanto(sena), { tipo: 'sena', texto: 'Seña $30.000 · resta $50.000', detalle: 'transferencia' })
assert.deepEqual(p.marcaAdelanto(pago), { tipo: 'pago', texto: 'Pagado por adelantado', detalle: '$80.000 · transferencia + efectivo' })
assert.equal(p.marcaAdelanto(sobra).tipo, 'sobra')
assert.deepEqual(p.marcaAdelanto({ ...sena, estado: 'entregado' }), { tipo: 'cerrado', texto: 'Con pago adelantado', detalle: '$30.000 · transferencia' },
  'cerrado: ya no "resta" nada')
assert.match(p.marcaAdelanto({ ...sena, estado: 'cancelado' }).texto, /Adelantó \$30\.000: hay que devolverlo/)

// Lo que se le dice a quien cierra el pedido.
assert.equal(p.avisoAlCerrar(ped()), null)
assert.match(p.avisoAlCerrar(sena), /Dejó \$30\.000 de seña \(transferencia\)\. Ahora se cobra lo que resta: \$50\.000\. Al cerrarlo, ese pago entra a la caja de hoy\./)
assert.match(p.avisoAlCerrar(pago), /Ya está pagado por adelantado \(\$80\.000 · transferencia \+ efectivo\)\. Al cerrarlo, esos pagos entran a la caja de hoy\./)
assert.match(p.avisoAlCerrar(sobra), /sobran \$10\.000/)

// ══ 5) El formulario de pago adelantado ═════════════════════════════════════
assert.deepEqual(p.validarAdelanto({ monto: '30000', medio: 'transferencia', resta: 80000 }), { ok: true, monto: 30000, error: null })
assert.deepEqual(p.validarAdelanto({ monto: '30.000,50', medio: 'efectivo', resta: 80000 }), { ok: true, monto: 30000.5, error: null })
assert.equal(p.validarAdelanto({ monto: '', medio: 'efectivo', resta: 80000 }).ok, false)
assert.equal(p.validarAdelanto({ monto: '0', medio: 'efectivo', resta: 80000 }).ok, false)
assert.match(p.validarAdelanto({ monto: '90000', medio: 'efectivo', resta: 80000 }).error, /más de lo que resta \(\$80\.000\)/)
assert.match(p.validarAdelanto({ monto: '1000', medio: 'tarjeta_debito', resta: 80000 }).error, /número de operación/)
assert.equal(p.validarAdelanto({ monto: '1000', medio: 'tarjeta_debito', nroOp: '4471', resta: 80000 }).ok, true)
assert.equal(p.validarAdelanto({ monto: '1000', medio: 'cheque', resta: 80000 }).ok, false)

// ══ 6) La agenda, por día ════════════════════════════════════════════════════
const agenda = p.agruparAgenda([
  ped({ id: '1', programado_para: L(2026, 12, 24, 21, 0), total: 120000, adelantos: [a(120000)] }),
  ped({ id: '2', programado_para: L(2026, 12, 24, 20, 0), total: 80000, adelantos: [a(30000)] }),
  ped({ id: '3', programado_para: L(2026, 12, 31, 20, 30), total: 50000 }),
  ped({ id: '4', programado_para: L(2026, 12, 22, 21, 0), total: 40000 }),                 // hoy más tarde
  ped({ id: '5', programado_para: L(2026, 12, 23, 0, 30), total: 10000 }),                 // esta noche, 0:30
  ped({ id: '6', programado_para: L(2026, 12, 23, 13, 0), total: 15000 }),                 // mañana
  ped({ id: '7', programado_para: L(2026, 12, 19, 20, 0), total: 9000 }),                  // quedó abierto
  ped({ id: '8', programado_para: L(2026, 12, 24, 20, 0), estado: 'entregado' }),          // cerrado: no va
  ped({ id: '9', programado_para: L(2026, 12, 24, 20, 0), canal: 'salon' }),               // mesa: no va
  ped({ id: '10' }),                                                                       // sin horario: no va
], ahora)
assert.deepEqual(agenda.map(g => g.clave), ['atrasados', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-31'])
assert.deepEqual(agenda.map(g => g.titulo), [
  'Quedaron abiertos de días anteriores', 'Hoy · martes 22/12', 'Mañana · miércoles 23/12', 'Jueves 24/12', 'Jueves 31/12'])
assert.deepEqual(agenda[1].pedidos.map(x => x.id), ['4', '5'], 'el de las 0:30 es de hoy, después del de las 21')
assert.equal(agenda[1].esHoy, true)
assert.equal(agenda[0].atrasado, true)
const d24 = agenda[3]
assert.deepEqual(d24.pedidos.map(x => x.id), ['2', '1'], 'dentro del día, por hora')
assert.deepEqual([d24.total, d24.adelantado, d24.resta], [200000, 150000, 50000])
assert.equal(p.contarProgramados([
  ped({ programado_para: L(2026, 12, 24, 21, 0) }), ped({ programado_para: L(2026, 12, 22, 21, 0) }), ped(),
], ahora), 1, 'solo los que son para otro día')

assert.equal(p.horaCorta(L(2026, 12, 24, 20, 30)), '20:30')
assert.equal(p.fechaCorta(L(2026, 12, 24, 20, 30)), 'jue 24/12')
assert.equal(p.cuandoCorto(L(2026, 12, 24, 20, 30)), 'jue 24/12 · 20:30')
assert.equal(p.cuandoCorto(null), '')

// ══ 7) El campo de «Programar» ══════════════════════════════════════════════
assert.equal(p.minimoParaProgramar(ahora), '2026-12-23T06:00')
assert.equal(p.propuestaParaProgramar(ahora), '2026-12-23T20:30')
assert.equal(p.minimoParaProgramar(L(2026, 12, 23, 1, 0)), '2026-12-23T06:00', 'a la 1 de la mañana "mañana" sigue siendo el 23')
assert.equal(p.aCampoFecha(L(2026, 12, 24, 20, 30)), '2026-12-24T20:30')
assert.equal(p.validarProgramacion('', ahora).ok, false)
assert.equal(p.validarProgramacion('2026-12-22T21:00', ahora).ok, false, 'hoy no')
assert.equal(p.validarProgramacion('2026-12-23T00:30', ahora).ok, false, 'las 0:30 de esta noche tampoco')
assert.equal(p.validarProgramacion('2028-02-01T20:00', ahora).ok, false, 'a más de un año, no')
const okp = p.validarProgramacion('2026-12-24T20:30', ahora)
assert.equal(okp.ok, true)
assert.equal(new Date(okp.iso).getTime(), L(2026, 12, 24, 20, 30).getTime())

assert.equal(p.mensajeProgramado({ reabierto: false, cobros_convertidos: 0 }, L(2026, 12, 24, 20, 30)), 'Quedó programado para el jue 24/12 · 20:30.')
assert.match(
  p.mensajeProgramado({ reabierto: true, cobros_convertidos: 1, adelantado: 120000 }, L(2026, 12, 31, 21, 0)),
  /jue 31\/12 · 21:00\. Volvió a quedar abierto\. El cobro pasó a ser pago adelantado \(\$120\.000\): no entra a la caja hasta que se cierre el pedido\./)

// ══ 8) La base sin el SQL 70 ═════════════════════════════════════════════════
assert.equal(p.faltaElSql({ code: '42P01', message: 'relation "public.pedido_adelantos" does not exist' }), true)
assert.equal(p.faltaElSql({ code: 'PGRST202', message: 'Could not find the function public.pedido_programar(p_para, p_pedido_id) in the schema cache' }), true)
assert.equal(p.faltaElSql({ code: 'PGRST205', message: "Could not find the table 'public.pedido_adelantos' in the schema cache" }), true)
assert.equal(p.faltaElSql({ code: 'P0001', message: 'Tu usuario no puede registrar cobros.' }), false)
assert.equal(p.faltaElSql(null), false)

console.log('✓ Pedidos programados: el día de servicio, qué es para otro día, los números del adelanto, las marcas, la agenda y el campo de fecha.')
