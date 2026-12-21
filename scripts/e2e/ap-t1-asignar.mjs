// «Asignar al turno» con el SQL 67: quien edita la Caja (sin ser admin) lleva al
// turno los cobros que quedaron sin turno y puede hacer el arqueo. Es lo que no
// podía hacer Noe ("Solo un administrador puede asignar pagos…").
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkap'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const TURNO = '20000000-0000-0000-0000-000000000001'
const sinTurno = () => sql("select count(*) from pagos where caja_turno_id is null")
const enTurno = () => sql(`select count(*) || '|' || coalesce(sum(monto), 0) from pagos where caja_turno_id = '${TURNO}' and id::text like 'fa000000-%'`)

console.log('— Encargada (edita la Caja, no es admin)')
{
  const { browser, page, errores } = await abrir('encargada', { viewport: { width: 1360, height: 1500 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Arqueo/ }).first().click()
  const main = page.locator('main')
  await hasta(async () => /Pedidos cobrados sin turno/.test(await txt(main)))
  const t0 = await txt(main)
  check('ve el aviso: 3 pagos por $96.000 sin turno', /3 pagos por \$96\.000,00 se cobraron sin un turno abierto/.test(t0), t0.slice(0, 300))
  check('el efectivo esperado todavía no los cuenta (solo el fondo)', /Efectivo esperado \$20\.000,00/i.test(t0), (t0.match(/Efectivo esperado[^A-Z]{0,30}/i) || [''])[0])
  await page.screenshot({ path: 'shots/asignar-1-sin-turno.png' })

  // Uno solo
  check('un botón «Asignar» por cobro', await page.getByRole('button', { name: 'Asignar', exact: true }).count() === 3)
  await page.getByRole('button', { name: 'Asignar', exact: true }).first().click()
  await hasta(async () => sinTurno() === '2')
  check('«Asignar» de un renglón: ese pago pasa al turno', sinTurno() === '2' && enTurno().startsWith('1|'), `${sinTurno()} · ${enTurno()}`)
  await hasta(async () => /Pedido asignado al turno\./.test(await txt(main)))
  check('avisa "Pedido asignado al turno."', /Pedido asignado al turno\./.test(await txt(main)))
  check('ya no aparece el cartel de "solo un administrador"', !/Solo un administrador/i.test(await txt(main)))

  // Todos
  await page.getByRole('button', { name: 'Asignar todos al turno' }).click()
  await hasta(async () => sinTurno() === '0')
  check('«Asignar todos al turno»: no queda ninguno sin turno', sinTurno() === '0' && enTurno() === '3|96000.00', `${sinTurno()} · ${enTurno()}`)
  await hasta(async () => /Pedidos asignados al turno\./.test(await txt(main)))
  check('avisa "Pedidos asignados al turno."', /Pedidos asignados al turno\./.test(await txt(main)))
  await hasta(async () => !/Pedidos cobrados sin turno/.test(await txt(main)))
  const t1 = await txt(main)
  check('el aviso de "sin turno" desaparece', !/Pedidos cobrados sin turno/.test(t1))
  check('y el arqueo ahora los cuenta: efectivo esperado = 20.000 + 21.000 + 43.000', /Efectivo esperado \$84\.000,00/i.test(t1), (t1.match(/Efectivo esperado[^A-Z]{0,30}/i) || [''])[0])
  await page.screenshot({ path: 'shots/asignar-2-asignados.png' })
  check('encargada: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}

console.log('— Quien solo mira la Caja no puede')
{
  sql("update pagos set caja_turno_id = null where id = 'fa000000-0000-0000-0000-000000000003'")
  const { browser, page } = await abrir('veedora', { viewport: { width: 1360, height: 1500 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Arqueo/ }).first().click()
  const main = page.locator('main')
  await hasta(async () => /Pedidos cobrados sin turno/.test(await txt(main)))
  await page.getByRole('button', { name: 'Asignar todos al turno' }).click()
  await hasta(async () => /no puede editar la Caja/.test(await txt(main)))
  const t = await txt(main)
  check('le explica por qué y dónde se habilita', /Tu usuario no puede editar la Caja.*Personal → Permisos/.test(t), t.slice(0, 200))
  check('y no cambia nada', sinTurno() === '1')
  await browser.close()
}

console.log('— El admin, como siempre')
{
  const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1500 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Arqueo/ }).first().click()
  const main = page.locator('main')
  await hasta(async () => /Pedidos cobrados sin turno/.test(await txt(main)))
  await page.getByRole('button', { name: 'Asignar todos al turno' }).click()
  await hasta(async () => sinTurno() === '0')
  check('admin asigna el que quedaba', sinTurno() === '0')
  check('admin: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}
process.exit(resumen() ? 1 : 0)
