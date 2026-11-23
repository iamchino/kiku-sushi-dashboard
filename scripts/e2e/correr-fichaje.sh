#!/bin/bash
# Batería de fichar sin el QR (SQL 62, 23/11). Uso, desde la raíz:
#
#   scripts/e2e/correr-fichaje.sh
#
# Deja capturas en scripts/e2e/shots/ (fq-*.png sirven para mostrar).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"

FALLAS=0
echo "── SQL (sin QR con la ubicación, punto más cercano, rechazos, permisos)"
./prep-db.sh kkfqsql si sin-datos >/dev/null
$PG -d kkfqsql -f fq-sql.sql > fq-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" fq-sql.out || true)
OK=si
[ "$ERR" = "8" ] || OK=no
for esperado in "f1|true" "f1|entrada|Entrada registrada (sin QR)" "f1 base|sin_qr|f1000000-0000-0000-0000-00000000000a|true" \
                "f6|salida|Salida registrada (sin QR)" "f7|salida|true" "f7 base|2|true|true" "f8|entrada|Entrada registrada" \
                "f8 base|qr" "f9|false" "f11|3"; do
  grep -qxF "$esperado" fq-sql.out || { OK=no; echo "    falta: $esperado"; }
done
# Correrlo dos veces no rompe nada y la verificación da t | t | t.
$PG -d kkfqsql -q -At -v ON_ERROR_STOP=1 -f "$RAIZ/SQL-CIERRES/62-fichar-sin-qr.sql" > fq-dosveces.out 2>&1 || OK=no
grep -qx "t|t|t" fq-dosveces.out || { OK=no; echo "    la verificación no dio t | t | t (ver fq-dosveces.out)"; }
cmp -s "$RAIZ/SQL-CIERRES/62-fichar-sin-qr.sql" "$RAIZ/supabase/migrations/20261123000000_fichar_sin_qr.sql" || { OK=no; echo "    SQL-CIERRES/62 ≠ migración"; }
if [ "$OK" = "si" ]; then echo "  ✓ fq-sql ($ERR rechazos esperados)"; else echo "  ✗ fq-sql ($ERR errores, ver fq-sql.out)"; FALLAS=1; fi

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
echo "── navegador, con el SQL 62 aplicado"
preparar kkfq si; correr kkfq fq-t1-sin-qr
echo "── navegador, SIN el SQL 62"
preparar kkprefq cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras; correr kkprefq fq-t2-pre

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería de fichaje sin QR OK" || echo "✗ hubo fallas"
exit $FALLAS
