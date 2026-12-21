// El dashboard nuevo contra una base SIN el SQL 67: la base sigue pidiendo rol
// admin. A quien edita la Caja se le dice qué falta (correr el SQL 67) en vez de
// "solo un administrador…"; el admin asigna igual que siempre.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkpreap'
const sql = (q) => sqlBase(q, DB)
async function hasta(fn, ms = 10000) {
  const fin = Date.now() + ms
  for (;;) { const v = await fn(); if (v || Date.now() > fin) return v; await new Promise(r => setTimeout(r, 200)) }
}
const txt = async (loc) => (await loc.innerText()).replace(/\s+/g, ' ')
const sinTurno = () => sql("select count(*) from pagos where caja_turno_id is null")
check('la base de esta prueba no tiene el SQL 67', sql("select prosrc like '%tiene_permiso%' from pg_proc where proname = 'asignar_pagos_a_turno'") === 'f')
{
  const { browser, page, errores } = await abrir('encargada', { viewport: { width: 1360, height: 1500 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Arqueo/ }).first().click()
  const main = page.locator('main')
  await hasta(async () => /Pedidos cobrados sin turno/.test(await txt(main)))
  await page.getByRole('button', { name: 'Asignar todos al turno' }).click()
  await hasta(async () => /SQL 67/.test(await txt(main)))
  const t = await txt(main)
  check('encargada: avisa que falta correr el SQL 67', /La base todavía exige ser administrador.*Falta correr el SQL 67/.test(t), t.slice(0, 240))
  check('y no cambia nada', sinTurno() === '3')
  await page.screenshot({ path: 'shots/asignar-3-falta-sql.png' })
  check('encargada: sin errores de página', errores.filter(e => /PAGEERROR/.test(e)).length === 0, errores.join(' | '))
  await browser.close()
}
{
  const { browser, page, errores } = await abrir('admin', { viewport: { width: 1360, height: 1500 } })
  await page.goto(BASE + '/caja', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Arqueo/ }).first().click()
  const main = page.locator('main')
  await hasta(async () => /Pedidos cobrados sin turno/.test(await txt(main)))
  await page.getByRole('button', { name: 'Asignar todos al turno' }).click()
  await hasta(async () => sinTurno() === '0')
  check('admin: asigna como siempre', sinTurno() === '0')
  check('admin: sin errores', errores.length === 0, errores.join(' | '))
  await browser.close()
}
process.exit(resumen() ? 1 : 0)
