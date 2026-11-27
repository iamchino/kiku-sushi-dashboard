// Excel de Inventario (26/11): «Exportar Excel» baja lo que está en pantalla
// (pestaña, categoría, buscador), con «Contado» vacío y «Diferencia» que se
// calcula sola. El caso de la consulta: los vinos de Materia prima → Bebidas.
import { abrir, BASE, sql as sqlBase, check, resumen } from './lib.mjs'
import { createRequire } from 'node:module'
const XLSX = createRequire(new URL('../../package.json', import.meta.url))('xlsx')
const DB = process.env.DB || 'kkst'
const sql = (q) => sqlBase(q, DB)
const HOY = sql("select to_char((now() at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD')")
// Tres bebidas (dos vinos, uno sin precio) además del seed de stock.
sql(`insert into stock (id, nombre, unidad, stock_actual, stock_minimo, precio_unitario, tipo_stock, categoria, proveedor) values
  ('c5000000-0000-0000-0000-000000000001', 'Cerveza Corona x330cc', 'u', 6, 4, 1977.6, 'materia_prima', 'Bebidas', 'VINESCO SAS'),
  ('c5000000-0000-0000-0000-000000000002', 'Las Perdices LATE HARVEST x 500cc', 'u', 16, 5, 7945.04, 'materia_prima', 'Bebidas', null),
  ('c5000000-0000-0000-0000-000000000003', 'Las Perdices EXPLORACION RIESLING x 750cc', 'u', 8, 2, 10136.78, 'materia_prima', 'Bebidas', 'VINESCO SAS')`)

const { browser, page, errores } = await abrir('admin', { viewport: { width: 1440, height: 1100 } })
await page.goto(BASE + '/stock', { waitUntil: 'networkidle' })
const boton = page.locator('[data-exportar-inventario]')
await boton.waitFor({ timeout: 15000 })
check('Inventario tiene «Exportar Excel»', (await boton.innerText()).includes('Exportar Excel'))
await page.locator('select').first().selectOption('bebidas')
await page.waitForTimeout(300)
const descargar = async (archivo) => {
  const dl = page.waitForEvent('download', { timeout: 20000 })
  await boton.click()
  const d = await dl
  await d.saveAs(`shots/${archivo}`)
  return { nombre: d.suggestedFilename(), wb: XLSX.readFile(`shots/${archivo}`, { cellFormula: true, cellNF: true }) }
}

console.log('— Materia prima → Bebidas')
const { nombre, wb } = await descargar('inventario-bebidas.xlsx')
check('el archivo dice qué es', nombre === `kiku-sushi_inventario_materia-prima_bebidas_${HOY}.xlsx`, nombre)
const ws = wb.Sheets.Inventario
const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null })
check('encabezado: vista y categoría, cantidad y valor del stock', aoa[1][0] === 'Materia prima · Bebidas'
  && /3 productos · Valor del stock: \$220\.080,48/.test(aoa[2][0]), `${aoa[1][0]} | ${aoa[2][0]}`)
check('las columnas, con Contado y Diferencia', aoa[5].join('|') === 'Producto|Tipo|Categoría|Proveedor / receta|Unidad|Stock (sistema)|Mínimo|Estado|Precio/u|Valor del stock|Último movimiento|Contado|Diferencia|Diferencia en $|Notas')
const datos = aoa.slice(6, 9)
check('solo las 3 bebidas, en el orden de la pantalla (por alertas: la Corona está en Medio)', datos.every(r => r[2] === 'Bebidas') && aoa[9][0] === 'TOTAL'
  && datos.map(r => r[0]).join('|') === 'Cerveza Corona x330cc|Las Perdices EXPLORACION RIESLING x 750cc|Las Perdices LATE HARVEST x 500cc', datos.map(r => r[0]).join('|'))
const corona = datos[0]
check('la Corona: stock 6, mínimo 4, Medio, $1.977,6, valor $11.865,6', corona[5] === 6 && corona[6] === 4 && corona[7] === 'Medio' && corona[8] === 1977.6 && corona[9] === 11865.6, JSON.stringify(corona))
check('«Contado» vacío y «Diferencia» con fórmula', corona[11] === null && ws.M7?.f === 'IF(L7="","",L7-F7)' && ws.N7?.f === 'IF(OR(L7="",I7=""),"",M7*I7)', `${ws.M7?.f} | ${ws.N7?.f}`)
check('el total del valor también es fórmula', ws.J10?.f === 'SUM(J7:J9)' && ws.N10?.f === 'SUM(N7:N9)')
check('la plata con formato de pesos', ws.I7?.z === '"$"#,##0.00' && ws.J7?.z === '"$"#,##0.00')
check('con filtro en los títulos', ws['!autofilter']?.ref === 'A6:O9', ws['!autofilter']?.ref)

console.log('— con el buscador')
await page.getByPlaceholder('Buscar stock...').fill('perdices')
await page.waitForTimeout(300)
const b = await descargar('inventario-perdices.xlsx')
const aoaB = XLSX.utils.sheet_to_json(b.wb.Sheets.Inventario, { header: 1, defval: null })
check('baja solo lo que se ve (2 vinos) y lo dice arriba', aoaB[1][0] === 'Materia prima · Bebidas · búsqueda «perdices»' && aoaB.slice(6).filter(r => r[0] && r[0] !== 'TOTAL').length === 2, aoaB[1][0])

console.log('— la pestaña de servicio')
await page.getByPlaceholder('Buscar stock...').fill('')
await page.getByRole('button', { name: /^Servicio/ }).click()
const s = await descargar('inventario-servicio.xlsx')
const aoaS = XLSX.utils.sheet_to_json(s.wb.Sheets.Inventario, { header: 1, defval: null })
check('servicio: el Roll Kiku, sin categoría', s.nombre === `kiku-sushi_inventario_servicio_${HOY}.xlsx` && aoaS[6][0] === 'Roll Kiku' && aoaS[6][1] === 'Servicio' && !aoaS[6][2], JSON.stringify(aoaS[6]))
check('sin errores de consola', errores.length === 0, errores.join(' || '))
await page.getByRole('button', { name: /^Materia prima/ }).click()
await page.screenshot({ path: 'shots/st-5-excel.png' })
await browser.close()
process.exit(resumen() ? 1 : 0)
