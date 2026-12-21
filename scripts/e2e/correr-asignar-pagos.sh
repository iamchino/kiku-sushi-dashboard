#!/bin/bash
# Batería de «Asignar al turno» por permiso de Caja (SQL 67): SQL contra
# Postgres real y el dashboard en un navegador. Uso, desde la raíz del repo:
#
#   scripts/e2e/correr-asignar-pagos.sh
#
# Deja capturas en scripts/e2e/shots/ (asignar-*.png sirven para mostrar).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"
MIG="$RAIZ/supabase/migrations/20261221000000_asignar_pagos_por_permiso.sql"

FALLAS=0
echo "── build de prueba"
(cd "$RAIZ" && VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x \
  VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1 npx vite build --outDir "$AQUI/dist" --emptyOutDir >/dev/null 2>&1)
(nohup node serve.mjs "$AQUI/dist" 4180 > serve.log 2>&1 &)

echo "── SQL (quién puede, qué pagos, a qué turno)"
./prep-db.sh kkapsql si sin-datos >/dev/null
if cmp -s "$MIG" "$RAIZ/SQL-CIERRES/67-asignar-pagos-por-permiso.sql"; then echo "  ✓ SQL-CIERRES/67 = migración"; else echo "  ✗ SQL-CIERRES/67 difiere de la migración"; FALLAS=1; fi
# La batería termina corriendo el SQL 67 por segunda vez (A9).
$PG -d kkapsql -f ap-sql.sql > ap-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" ap-sql.out || true)
OK=si
# 6 errores son los rechazos esperados: sin permiso de Caja (2), anon (1),
# turno cerrado / inexistente / sin turno (3).
[ "$ERR" = "6" ] || OK=no
for esperado in \
  "a0|p0:T0 p1:- p2:- p3:- p4:- p5:-" "a2|p0:T0 p1:- p2:- p3:- p4:- p5:-" \
  "a3 uno|1" "a3 todos|2" "a3|p0:T0 p1:T1 p2:T1 p3:T1 p4:- p5:-" \
  "a4 con turno|0" "a4 repetido|0" "a4 mezcla|1" "a4 vacio|0|0" "a4|p0:T0 p1:T1 p2:T1 p3:T1 p4:T1 p5:-" \
  "a5|p0:T0 p1:T1 p2:T1 p3:T1 p4:T1 p5:-" \
  "a6|1" "a6|p0:T0 p1:T1 p2:T1 p3:T1 p4:T1 p5:T0|auditoria:1" \
  "a7|1" "a8|2" "a8|p0:T1 p1:T1 p2:T1 p3:T1 p4:T1 p5:T1" \
  "t|f|0"; do
  grep -qxF "$esperado" ap-sql.out || { OK=no; echo "    falta: $esperado"; }
done
grep -c "Tu usuario no puede editar la Caja" ap-sql.out | grep -qx 2 || { OK=no; echo "    falta: los 2 rechazos por permiso"; }
grep -q "permission denied for function asignar_pagos_a_turno" ap-sql.out || { OK=no; echo "    falta: rechazo de anon"; }
if [ "$OK" = "si" ]; then echo "  ✓ ap-sql ($ERR rechazos esperados; el SQL 67 corre dos veces)"; else echo "  ✗ ap-sql ($ERR errores, ver ap-sql.out)"; FALLAS=1; fi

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
  $PG -d "$1" -q -v ON_ERROR_STOP=1 -f seed-asignar.sql
}
echo "── navegador, con el SQL 67 aplicado"
preparar kkap si;  correr kkap ap-t1-asignar
echo "── navegador, SIN el SQL 67"
preparar kkpreap cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras,fichar_sin_qr,empleados_legajo_carnet,stock_descuento_control,kiku_libre_horario,omakase_horario; correr kkpreap ap-t2-pre

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería de asignar pagos OK" || echo "✗ hubo fallas"
exit $FALLAS
