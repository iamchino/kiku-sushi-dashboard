#!/bin/bash
# Batería de la ficha del empleado con el carnet de manipulación (SQL 63, 25/11). Uso, desde la raíz:
#
#   scripts/e2e/correr-legajo.sh
#
# Deja capturas en scripts/e2e/shots/ (le-*.png sirven para mostrar).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"

FALLAS=0
echo "── lógica pura"
if (cd "$RAIZ" && npm run -s verificar:carnet) > le-logica.out 2>&1; then echo "  ✓ verificar:carnet"; else echo "  ✗ verificar:carnet (ver le-logica.out)"; FALLAS=1; fi

echo "── SQL (columnas, reglas, quién ve qué)"
./prep-db.sh kklesql si sin-datos >/dev/null
$PG -d kklesql -f le-sql.sql > le-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" le-sql.out || true)
OK=si
[ "$ERR" = "4" ] || OK=no
for esperado in "e1|1969-05-08|Calle de prueba 123, Rosario|CM-0001|20" "e3|1|CM-0001" "e3b|0"; do
  grep -qxF "$esperado" le-sql.out || { OK=no; echo "    falta: $esperado"; }
done
$PG -d kklesql -q -At -v ON_ERROR_STOP=1 -f "$RAIZ/SQL-CIERRES/63-empleados-nacimiento-domicilio-carnet.sql" > le-dosveces.out 2>&1 || OK=no
grep -qx "4|3" le-dosveces.out || { OK=no; echo "    la verificación no dio 4 | 3 (ver le-dosveces.out)"; }
cmp -s "$RAIZ/SQL-CIERRES/63-empleados-nacimiento-domicilio-carnet.sql" "$RAIZ/supabase/migrations/20261125000000_empleados_legajo_carnet.sql" || { OK=no; echo "    SQL-CIERRES/63 ≠ migración"; }
if [ "$OK" = "si" ]; then echo "  ✓ le-sql ($ERR rechazos esperados)"; else echo "  ✗ le-sql ($ERR errores, ver le-sql.out)"; FALLAS=1; fi

echo "── build de prueba"
(cd "$RAIZ" && VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x \
  VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1 npx vite build --outDir "$AQUI/dist" --emptyOutDir >/dev/null 2>&1)
(nohup node serve.mjs "$AQUI/dist" 4180 > serve.log 2>&1 &)

correr() {   # correr <db> <test…>
  ./stop-rest.sh; sleep 0.6
  (nohup node minirest.mjs 54321 "$1" > "rest-$1.log" 2>&1 &); sleep 1.2
  local db="$1"; shift
  for t in "$@"; do
    if DB="$db" node "$t.mjs" > "$t.out" 2>&1; then echo "  ✓ $t ($(grep -c '✓' "$t.out") chequeos)"
    else echo "  ✗ $t"; grep "✗\|Error" "$t.out" | head -5; FALLAS=1; fi
  done
}
preparar() {  # preparar <db> <migraciones>
  ./prep-db.sh "$1" "$2" >/dev/null
  $PG -d "$1" -q -v ON_ERROR_STOP=1 -v hoy="$(date +%F)" -f seed-finanzas.sql
}
echo "── navegador, con el SQL 63 aplicado"
preparar kkle si; correr kkle le-t1-ficha
echo "── navegador, SIN el SQL 63"
preparar kkprele cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras,fichar_sin_qr; correr kkprele le-t2-pre

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería de la ficha del empleado OK" || echo "✗ hubo fallas"
exit $FALLAS
