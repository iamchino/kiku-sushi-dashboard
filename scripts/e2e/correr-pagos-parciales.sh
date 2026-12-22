#!/bin/bash
# Batería de los pagos parciales (SQL 68) y del menú «Cuentas a pagar» (SQL 69):
# lógica pura, SQL contra Postgres real y el dashboard en un navegador. Uso,
# desde la raíz del repo:
#
#   scripts/e2e/correr-pagos-parciales.sh
#
# Deja capturas en scripts/e2e/shots/ (parcial-*.png y menu-*.png sirven para mostrar).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"
MIG68="$RAIZ/supabase/migrations/20261221010000_pagos_parciales.sql"
MIG69="$RAIZ/supabase/migrations/20261221020000_menu_cuentas_a_pagar.sql"
# Todo lo opcional de antes del 68 (para probar el dashboard sin los pagos parciales).
ANTES_DEL_68=cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras,fichar_sin_qr,empleados_legajo_carnet,stock_descuento_control,kiku_libre_horario,omakase_horario,asignar_pagos_por_permiso

FALLAS=0
echo "── lógica pura"
if (cd "$RAIZ" && npm run -s verificar:parcial) > pp-logica.out 2>&1; then echo "  ✓ verificar:parcial"; else echo "  ✗ verificar:parcial (ver pp-logica.out)"; FALLAS=1; fi

echo "── build de prueba"
(cd "$RAIZ" && VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x \
  VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1 npx vite build --outDir "$AQUI/dist" --emptyOutDir >/dev/null 2>&1)
(nohup node serve.mjs "$AQUI/dist" 4180 > serve.log 2>&1 &)

echo "── SQL 68 (pagos parciales: qué se puede, qué no, la caja, el IVA, los gastos fijos)"
./prep-db.sh kkppsql si sin-datos >/dev/null
if cmp -s "$MIG68" "$RAIZ/SQL-CIERRES/68-pagos-parciales.sql"; then echo "  ✓ SQL-CIERRES/68 = migración"; else echo "  ✗ SQL-CIERRES/68 difiere de la migración"; FALLAS=1; fi
# La batería termina corriendo el SQL 68 por segunda vez (P13).
$PG -d kkppsql -f pp-sql.sql > pp-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" pp-sql.out || true)
OK=si
# 16 errores son los rechazos esperados: lo que pagar_parcial no acepta (8), lo
# que un pago parcial no puede (6), IVA mayor que el total (1), factura ya pagada (1).
[ "$ERR" = "16" ] || OK=no
for esperado in \
  "p1 respuesta|false|524480.27|150000.00|674480.27|banco" "p1 factura|pendiente|524480.27|150000.00|1|vence:true" \
  "p1 pago|pagado|150000.00|transferencia|banco|true|FC783636 · pago parcial|0003-00783636|Primera parte|true|true|true|venc:-" \
  "p1 turno|1|transferencia|150000.00" 'p1 historial|editado|Pago parcial de $150.000,00.|674480.27>524480.27|150000.00' \
  "p2 factura|pendiente|300000.00|374480.27|3" "p2 caja|egreso|efectivo|200000.00|fuerte:egreso|24480.27" "p2 origenes|banco,caja,caja_fuerte" \
  "p3 factura|pendiente|300000.00|374480.27|3" \
  "p4 factura|pendiente|250000.00|424480.27|3|caja:250000.00" 'p4 historial|Se corrigió un pago parcial: de $200.000,00 a $250.000,00.' "p4 historial del pago|Eran 250 mil" \
  "p5 factura|pendiente|250000.00|424480.27|3|caja:250000.00" \
  "p6 factura|pendiente|274480.27|400000.00|2|fuerte:0" 'p6 historial|Se anuló un pago parcial de $24.480,27: el importe vuelve a la factura.' \
  "p7 resumen|1|674480.27|300000.00|374480.27|674480.27" "p7 factura|pendiente|174480.27|500000.00|3|iva:300000.00" \
  "p8 respuesta|true|0|674480.27|674480.27|true" 'p8 factura|pagado|174480.27|500000.00|3|efectivo|caja|venc:-|true|Gastos 24860.70$ + impuestos $130544.57 · Saldo' \
  "p8 caja|174480.27" "p8 todo lo pagado|674480.27" "p8 historial|Último pago de la factura: quedó saldada." "p8 iva|674480.27" \
  "p9 factura|pagado|174480.27|490000.00|3" \
  "p10|pagado|200000.00|300000.00|1|gasto fijo:500000.00" \
  "p11 canje|pendiente|60000.00|40000.00|1|canje|-" "p11 sueldo|pendiente|60000.00|30000.00|1|true|Sueldo Juan · pago parcial" "p11 de una|pagado|50000.00|0.00|0|Se pagó completa." \
  "p12|pagado:1244480.27|pendiente:120000.00" \
  'p1 historial del pago|editado|Pago parcial de la factura «FC783636» ($674.480,27).' \
  "p12b|pendiente|71000.00|50000.00|1|stock:10.00|productos en la factura:1|en el pago parcial:0" \
  "p12b corregida|pendiente|71000.00|50000.00|1|stock:10.00|Entregó Juan" \
  "2|2|t|t|t|5"; do
  grep -qxF "$esperado" pp-sql.out || { OK=no; echo "    falta: $esperado"; }
done
if [ "$OK" = "si" ]; then echo "  ✓ pp-sql ($ERR rechazos esperados; el SQL 68 corre dos veces)"; else echo "  ✗ pp-sql ($ERR errores, ver pp-sql.out)"; FALLAS=1; fi

# Sin el SQL 61 o sin el 60, el 68 avisa cuál falta y no deja nada a medias.
./prep-db.sh kkpp61 cuentas_corrientes,canje_y_saldos_cuentas,gastos_fijos sin-datos >/dev/null
SAL=$($PG -d kkpp61 -v ON_ERROR_STOP=1 -f "$MIG68" 2>&1 || true)
if echo "$SAL" | grep -q "Primero hay que correr el SQL 61" && [ "$($PG -d kkpp61 -Atc "select count(*) from information_schema.columns where table_name = 'egresos' and column_name = 'pagado_parcial'")" = "0" ]; then
  echo "  ✓ sin el SQL 61: avisa y no cambia nada"; else echo "  ✗ sin el SQL 61 no avisó"; FALLAS=1; fi
./prep-db.sh kkpp60 cuentas_corrientes,canje_y_saldos_cuentas sin-datos >/dev/null
SAL=$($PG -d kkpp60 -v ON_ERROR_STOP=1 -f "$MIG68" 2>&1 || true)
if echo "$SAL" | grep -q "Primero hay que correr el SQL 60" && [ "$($PG -d kkpp60 -Atc "select count(*) from information_schema.columns where table_name = 'egresos' and column_name = 'pagado_parcial'")" = "0" ]; then
  echo "  ✓ sin el SQL 60: avisa y no cambia nada"; else echo "  ✗ sin el SQL 60 no avisó"; FALLAS=1; fi

echo "── SQL 69 (menú)"
if cmp -s "$MIG69" "$RAIZ/SQL-CIERRES/69-menu-cuentas-a-pagar.sql"; then echo "  ✓ SQL-CIERRES/69 = migración"; else echo "  ✗ SQL-CIERRES/69 difiere de la migración"; FALLAS=1; fi
./prep-db.sh kkmnsql si sin-datos >/dev/null
ANTES=$($PG -d kkmnsql -Atc "select md5(string_agg(rol_id || recurso_id || ver || editar, ',' order by rol_id, recurso_id)) from rol_permisos")
$PG -At -d kkmnsql -v ON_ERROR_STOP=1 -f "$MIG69" > mn-sql.out 2>&1 && $PG -At -d kkmnsql -v ON_ERROR_STOP=1 -f "$MIG69" >> mn-sql.out 2>&1 || true
if [ "$(grep -c "ERROR" mn-sql.out || true)" = "0" ] \
   && grep -q "Pagos|Cuentas a pagar|/pagos|admin, finanzas|admin, finanzas" mn-sql.out \
   && grep -q "Proveedores|Cuentas a pagar|/proveedores|" mn-sql.out \
   && grep -q "Cuentas corrientes|Cuentas a pagar|/cuentas-corrientes|admin, finanzas|admin, finanzas" mn-sql.out; then
  echo "  ✓ el SQL 69 corre dos veces y la verificación muestra qué roles ven cada pantalla"; else echo "  ✗ SQL 69 (ver mn-sql.out)"; FALLAS=1; fi
if [ "$ANTES" = "$($PG -d kkmnsql -Atc "select md5(string_agg(rol_id || recurso_id || ver || editar, ',' order by rol_id, recurso_id)) from rol_permisos")" ]; then
  echo "  ✓ no toca los permisos de ningún rol"; else echo "  ✗ el SQL 69 cambió permisos"; FALLAS=1; fi
if [ "$($PG -d kkmnsql -Atc "select string_agg(id, ',' order by orden) from recursos where ruta is not null and id in ('caja','finanzas','pagos','analiticas')")" = "caja,finanzas,pagos,analiticas" ]; then
  echo "  ✓ el área nueva va después de Dinero y antes de Análisis (no cambia la pantalla de entrada de nadie)"; else echo "  ✗ el orden del menú no es el esperado"; FALLAS=1; fi
# Las tres líneas comentadas del final dejan el menú como estaba.
grep "^-- update public.recursos" "$MIG69" | sed 's/^-- //' | $PG -d kkmnsql -q -v ON_ERROR_STOP=1 >/dev/null 2>&1
if [ "$($PG -d kkmnsql -Atc "select string_agg(id || ':' || grupo || ':' || coalesce(ruta, '-') || ':' || orden, ' ' order by id) from recursos where id in ('pagos','proveedores','cuentas_corrientes')")" = "cuentas_corrientes:Dinero:/cuentas-corrientes:225 pagos:Dinero:-:215 proveedores:Producto:/proveedores:150" ]; then
  echo "  ✓ «para volver atrás» deja el menú como estaba"; else echo "  ✗ volver atrás no dejó el menú como estaba"; FALLAS=1; fi

correr() {   # correr <db> <test…>
  ./stop-rest.sh; sleep 0.6
  (nohup node minirest.mjs 54321 "$1" > "rest-$1.log" 2>&1 &); sleep 1.2
  local db="$1"; shift
  for t in "$@"; do
    if DB="$db" SHOTS=shots node "$t.mjs" > "$t.out" 2>&1; then echo "  ✓ $t ($(grep -c '✓' "$t.out") chequeos)"
    else echo "  ✗ $t"; grep "✗\|Error" "$t.out" | head -5; FALLAS=1; fi
  done
}
preparar() {  # preparar <db> <opcionales>
  ./prep-db.sh "$1" "$2" >/dev/null
  $PG -d "$1" -q -v ON_ERROR_STOP=1 -f seed-parciales.sql
}
echo "── navegador, con el SQL 68 y sin el 69 (Pagos sigue en Caja)"
preparar kkpp si;  correr kkpp pp-t1-pagos-parciales
preparar kkpp si;  correr kkpp mn-t2-pre
echo "── navegador, SIN el SQL 68"
preparar kkprepp "$ANTES_DEL_68"; correr kkprepp pp-t2-pre
echo "── navegador, con el SQL 69 (área «Cuentas a pagar»)"
preparar kkmn si,menu_cuentas_a_pagar; correr kkmn mn-t1-menu
preparar kkmn si,menu_cuentas_a_pagar; correr kkmn pp-t1-pagos-parciales

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería de pagos parciales y menú OK" || echo "✗ hubo fallas"
exit $FALLAS
