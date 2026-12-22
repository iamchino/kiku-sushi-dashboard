// El dashboard nuevo contra una base SIN el SQL 70 (pedidos programados): la
// pestaña avisa que falta, no se ofrece «Programar» ni «Pago adelantado», y
// Órdenes, el cierre de un pedido y la Cocina siguen andando como siempre.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkprepr'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const dos = (n) => String(n).padStart(2, '0')
const servicio = new Date(Date.now() - 6 * 3600 * 1000)
const campo = (n, hora) => {
  const d = new Date(servicio.getFullYear(), servicio.getMonth(), servicio.getDate() + n)
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${hora}`
}
check('la base de esta prueba no tiene el SQL 70', sql("select to_regclass('public.pedido_adelantos') is null") === 't')

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1100 } })
const tab = (nombre) => page.locator('button', { hasText: new RegExp(`^\\s*${nombre}`) }).first()
await page.goto(BASE + '/pedidos', { waitUntil: 'networkidle' })
const main = page.locator('main')
await hasta(async () => /Rolls para el futuro/.test(await txt(main)))
check('Órdenes carga; el pedido con horario a futuro sigue en la lista de hoy', /Rolls para el futuro/.test(await txt(main)) && /Omakase 60 piezas/.test(await txt(main)))

await tab('Programados').click()
await page.locator('[data-agenda]').waitFor()
check('la pestaña avisa que falta el SQL 70', /Falta correr el SQL 70 en Supabase/.test(await txt(page.locator('[data-agenda-falta-sql]'))))
const fila = page.locator('[data-agenda-pedido="9302"]')
check('igual muestra los pedidos con horario', /20:30 Lucas a futuro/.test(await txt(fila)), await txt(fila).catch(() => ''))
check('sin «Pagó»: no hay pagos adelantados todavía', await page.locator('[data-agenda-adelanto]').count() === 0)
await fila.click()
await page.getByRole('button', { name: /Editar datos/ }).waitFor()
check('el detalle no ofrece «Programar» ni «Pago adelantado»', await page.locator('[data-accion-programar]').count() === 0 && await page.locator('[data-accion-adelanto]').count() === 0)
await page.keyboard.press('Escape')

// Un pedido nuevo con fecha a futuro: se carga como siempre (queda con fecha de hoy).
await page.getByRole('button', { name: /Nueva Orden/ }).click()
await page.getByRole('button', { name: 'Para Llevar', exact: true }).click()
const nuevo = page.locator('div.fixed', { hasText: 'Nuevo pedido' }).last()
await nuevo.locator('button', { hasText: 'Combinado x15' }).first().click()
await nuevo.getByPlaceholder('Nombre').fill('Sin el 70')
await nuevo.locator('input[type="datetime-local"]').fill(campo(6, '20:00'))
await nuevo.locator('[data-programado-aviso]').waitFor()
check('no pregunta si ya pagó', await nuevo.locator('[data-adelanto-modo]').count() === 0)
await nuevo.getByRole('button', { name: 'Crear pedido' }).click()
await nuevo.waitFor({ state: 'detached', timeout: 15000 })
check('se crea, con su horario y la fecha de hoy', await hasta(() => sql("select (programado_para > now() + interval '4 days') || '|' || (abs(extract(epoch from (created_at - now()))) < 120) from pedidos where cliente_nombre = 'Sin el 70'") === 'true|true'))

// Cerrar un pedido común sigue igual.
await tab('Todas').click()
await page.locator('tr', { hasText: '2x Philadelphia x10' }).locator('button[title="Cerrar pedido"]').click()
const mc = page.locator('div.fixed', { hasText: 'Medio de pago' }).last()
await mc.getByRole('button', { name: 'Ticket no fiscal' }).waitFor()
check('el cierre no habla de adelantos', await mc.locator('[data-cerrar-adelanto]').count() === 0 && /^Total \$36\.500,00$/.test(await txt(mc.locator('[data-cerrar-total]'))), await txt(mc.locator('[data-cerrar-total]')))
await mc.getByRole('button', { name: 'Ticket no fiscal' }).click()
await mc.getByRole('button', { name: 'Cerrar pedido' }).click()
await mc.waitFor({ state: 'detached', timeout: 15000 })
check('cierra y registra el cobro como siempre', await hasta(() => sql("select p.estado || '|' || g.medio_pago || '|' || g.monto::int from pedidos p join pagos g on g.pedido_id = p.id where p.numero = 9009") === 'entregado|efectivo|36500'))

// Cocina: lo de hoy, y no lo que es para otro día.
await page.goto(BASE + '/cocina', { waitUntil: 'networkidle' })
await hasta(async () => /Combinado x15/.test(await txt(page.locator('main'))))
const c = await txt(page.locator('main'))
check('la cocina muestra lo de hoy', /Combinado x15/.test(c))
check('y no los pedidos con horario para otro día', !/Rolls para el futuro/.test(c), c.slice(0, 200))
check('sin errores de consola', errores.length === 0, errores.join(' | '))
await browser.close()
process.exit(resumen() ? 1 : 0)
