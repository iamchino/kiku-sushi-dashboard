// Control de descuento según el rol (27/11, SQL 64): verlo alcanza con ver
// Inventario; conectar productos necesita poder editar Menú o Recetas.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
const DB = process.env.DB || 'kkds'
const sql = (q) => sqlBase(q, DB)
sql(`insert into auth.users (id, email, raw_app_meta_data) values ('00000000-0000-0000-0000-0000000000c1','cocina@kiku.test','{"role":"cocina"}') on conflict do nothing`)
const AGUA = 'a6000000-0000-0000-0000-000000000001'

console.log('— el mozo ve Inventario pero no edita Menú ni Recetas')
{
  const { browser, page, errores } = await abrir('mozo', { viewport: { width: 1440, height: 1100 } })
  await page.goto(BASE + '/stock', { waitUntil: 'networkidle' })
  await page.locator('[data-control-descuento-abrir]').click()
  const modal = page.locator('[data-control-descuento]')
  await modal.locator('[data-cd-fila="Agua c/gas|carta"]').waitFor({ timeout: 15000 })
  check('ve el control', (await modal.locator('[data-cd-kpi="no"]').innerText()).replace(/\s+/g, ' ').startsWith('De productos sin conectar 21 '))
  check('y le dice por qué no puede conectar', (await modal.innerText()).includes('Para conectar productos hace falta permiso para editar Menú o Recetas.'))
  check('sin botones para conectar ni marcar', await modal.locator('[data-cd-sugerencia], [data-cd-elegir], [data-cd-no-lleva]').count() === 0)
  await modal.locator('[data-cd-tab="sueltos"]').click()
  await modal.locator('[data-cd-suelto="AGUA CON GAS"]').waitFor({ timeout: 15000 })
  check('tampoco en el inventario sin conectar', await modal.locator('[data-cd-conectar], [data-cd-elegir-producto]').count() === 0)
  check('sin errores de consola', errores.length === 0, errores.join(' | '))
  await browser.close()
}

console.log('— cocina edita Recetas: puede conectar')
{
  const { browser, page, errores } = await abrir('cocina', { viewport: { width: 1440, height: 1100 } })
  await page.goto(BASE + '/stock', { waitUntil: 'networkidle' })
  await page.locator('[data-control-descuento-abrir]').click()
  const modal = page.locator('[data-control-descuento]')
  const fila = modal.locator('[data-cd-fila="Agua c/gas|carta"]')
  await fila.locator('[data-cd-sugerencia]').waitFor({ timeout: 15000 })
  await fila.locator('[data-cd-sugerencia]').click()
  await fila.waitFor({ state: 'detached', timeout: 15000 })
  check('conecta el agua con su botella', sql(`select count(*) || '|' || max(stock_id::text) from menu_item_stock_vinculos where menu_item_id = '${AGUA}'`) === '1|c6000000-0000-0000-0000-000000000001')
  await modal.locator('[data-cd-fila="Cubierto|carta"] [data-cd-no-lleva]').click()
  await modal.locator('[data-cd-fila="Cubierto|carta"]').waitFor({ state: 'detached', timeout: 15000 })
  check('y marca el cubierto como que no lleva stock', sql('select count(*) from menu_item_sin_stock') === '1')
  check('sin errores de consola', errores.length === 0, errores.join(' | '))
  await browser.close()
}
process.exit(resumen() ? 1 : 0)
