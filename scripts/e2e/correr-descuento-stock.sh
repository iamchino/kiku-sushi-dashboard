#!/bin/bash
# Batería del descuento de stock con las ventas y su control (SQL 64): lógica
# pura, SQL contra Postgres real y el dashboard en un navegador. Uso, desde la
# raíz del repo:
#
#   scripts/e2e/correr-descuento-stock.sh
#
# Deja capturas en scripts/e2e/shots/ (descuento-*.png sirven para mostrar).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"
MIG="$RAIZ/supabase/migrations/20261127000000_stock_descuento_control.sql"

FALLAS=0
echo "── lógica pura"
if (cd "$RAIZ" && npm run -s verificar:descuento) > ds-logica.out 2>&1; then echo "  ✓ verificar:descuento"; else echo "  ✗ verificar:descuento (ver ds-logica.out)"; FALLAS=1; fi

echo "── build de prueba"
(cd "$RAIZ" && VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x \
  VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1 npx vite build --outDir "$AQUI/dist" --emptyOutDir >/dev/null 2>&1)
(nohup node serve.mjs "$AQUI/dist" 4180 > serve.log 2>&1 &)

echo "── SQL (descuento por cada camino de venta, correcciones, guardas, control, permisos)"
./prep-db.sh kkdssql si sin-datos >/dev/null
if cmp -s "$MIG" "$RAIZ/SQL-CIERRES/64-control-del-descuento-de-stock.sql"; then echo "  ✓ SQL-CIERRES/64 = migración"; else echo "  ✗ SQL-CIERRES/64 difiere de la migración"; FALLAS=1; fi
# El diagnóstico (64a) solo lee: tiene que correr y no cambiar nada.
ANTES=$($PG -d kkdssql -Atc "select md5(string_agg(n::text, ',' order by t)) from (select 'stock' t, count(*) n from stock union all select 'vinc', count(*) from menu_item_stock_vinculos union all select 'movs', count(*) from stock_movimientos) x")
if $PG -d kkdssql -q -v ON_ERROR_STOP=1 -f "$RAIZ/SQL-CIERRES/64a-diagnostico-descuento-de-stock.sql" > ds-diagnostico.out 2>&1 \
   && grep -q "Trigger que descuenta al cerrar el pedido" ds-diagnostico.out \
   && [ "$ANTES" = "$($PG -d kkdssql -Atc "select md5(string_agg(n::text, ',' order by t)) from (select 'stock' t, count(*) n from stock union all select 'vinc', count(*) from menu_item_stock_vinculos union all select 'movs', count(*) from stock_movimientos) x")" ]; then
  echo "  ✓ el diagnóstico 64a corre y no modifica nada"; else echo "  ✗ el diagnóstico 64a falla (ver ds-diagnostico.out)"; FALLAS=1; fi
# La batería termina corriendo el SQL 64 por segunda vez (D16).
$PG -d kkdssql -f ds-sql.sql > ds-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" ds-sql.out || true)
OK=si
# 13 errores son los rechazos esperados: borrar un ítem en uso (2), vínculos
# inválidos (3), mozo sin permiso (2), empleado y anon (5), período (1).
[ "$ERR" = "13" ] || OK=no
for esperado in \
  "d1 abierto|24|10" "d1|21|9.8|-0.4|20|true|3" "d1 movs|3|true" \
  "d2 listo|9.8" "d2|21|9.6|1" "d3|19|true" \
  "d4 reabierto|22|9.8|0|false|null" "d4|19|9.6|-0.4" "d5|21|false" \
  "d6a|23|9.6" "d6b borrado|24|9.8|false" "d6b|22|9.7|-0.2|true" "d6c|22|false" \
  "d7 vendido|17|96" "d7|17|96|1|true|2" "d7b|true|2" "d7c|22|false" "d7c vuelve|17" \
  "d8 usos|Coca Cola [carta], Coca Cola [delivery]|Langostino (1 pieza)|0|12" "d8|2|2" \
  "d9a|1|c1000000-0000-0000-0000-000000000001" "d9b|1" "d9c|2" "d9c queda|1.5,1:x2" "d9d|0" "d9e|1|c1000000-0000-0000-0000-000000000001" \
  "d10|entregado|false|null|8" "d11|entregado|false|falla de prueba|17" \
  'd12 renglones|{"total": 10, "unidades": 20, "sin_producto": 2, "unidades_que_no": 8, "unidades_no_aplica": 0, "unidades_que_descuentan": 12}' \
  "d12 Coca Cola [carta]|8|descuenta|Coca lata|vínculos:Coca lata x1|combo:-|gemelos:-" \
  "d12 Combinado 2 rolls [carta]|1|sin_vinculo|-|vínculos:-|combo:Roll salmón x2|gemelos:-" \
  "d12 Roll salmón [carta]|1|descuenta|Arroz cocido+Salmón|vínculos:Roll salmón x1|combo:-|gemelos:-" \
  "d12 sueltos|Servilletas (en Postre), Vino Riesling x750" "d12 errores|1|falla de prueba" \
  "d13|0.2|true" "d13b gemelo|sin_vinculo|carta|Roll salmón x2|combo del gemelo: 1|con variantes: false" \
  "d13b no aplica|no_aplica|3|8" "d13b vuelve|sin_vinculo" "d13b mozo|0" \
  "4|3|t|t"; do
  grep -qxF "$esperado" ds-sql.out || { OK=no; echo "    falta: $esperado"; }
done
grep -q '^d12 pedidos|{"con_error": 1, "entregados": 5, "con_descuento": 3, "sin_descuento": 2, "ultimo_descuento": "' ds-sql.out || { OK=no; echo "    falta: d12 pedidos"; }
if [ "$OK" = "si" ]; then echo "  ✓ ds-sql ($ERR rechazos esperados; el SQL 64 corre dos veces)"; else echo "  ✗ ds-sql ($ERR errores, ver ds-sql.out)"; FALLAS=1; fi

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
  $PG -d "$1" -q -v ON_ERROR_STOP=1 -f seed-descuento.sql
}
echo "── navegador, con el SQL 64 aplicado"
preparar kkds si;  correr kkds ds-t1-control
preparar kkds si;  correr kkds ds-t2-guardas
preparar kkds si;  correr kkds ds-t3-roles
echo "── navegador, SIN el SQL 64"
preparar kkpreds cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras,fichar_sin_qr,empleados_legajo_carnet; correr kkpreds ds-t4-pre

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería del descuento de stock OK" || echo "✗ hubo fallas"
exit $FALLAS
