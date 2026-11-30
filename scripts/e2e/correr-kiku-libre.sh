#!/bin/bash
# Batería del horario del Kiku Libre (SQL 65): lógica pura, SQL contra Postgres
# real y el dashboard en un navegador. Uso, desde la raíz del repo:
#
#   scripts/e2e/correr-kiku-libre.sh
#
# Deja capturas en scripts/e2e/shots/ (kiku-libre-*.png sirven para mostrar).
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"
MIG="$RAIZ/supabase/migrations/20261130000000_kiku_libre_horario.sql"

FALLAS=0
echo "── lógica pura"
if (cd "$RAIZ" && npm run -s verificar:kikulibre) > kl-logica.out 2>&1; then echo "  ✓ verificar:kikulibre"; else echo "  ✗ verificar:kikulibre (ver kl-logica.out)"; FALLAS=1; fi

echo "── build de prueba"
(cd "$RAIZ" && VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x \
  VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1 npx vite build --outDir "$AQUI/dist" --emptyOutDir >/dev/null 2>&1)
(nohup node serve.mjs "$AQUI/dist" 4180 > serve.log 2>&1 &)

echo "── SQL (días, turnos, lo que no cambia, permisos)"
./prep-db.sh kkklsql si sin-datos >/dev/null
if cmp -s "$MIG" "$RAIZ/SQL-CIERRES/65-horario-del-kiku-libre.sql"; then echo "  ✓ SQL-CIERRES/65 = migración"; else echo "  ✗ SQL-CIERRES/65 difiere de la migración"; FALLAS=1; fi
# La batería termina corriendo el SQL 65 por segunda vez (L9).
$PG -d kkklsql -f kl-sql.sql > kl-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" kl-sql.out || true)
OK=si
# 4 errores son los rechazos esperados: días inválidos (2) y la web sin
# permiso para escribir ni para llamar la función interna (2).
[ "$ERR" = "4" ] || OK=no
for esperado in \
  "setup|{3,4}|{}|De 20:00 a 23:40 hs (cierra la barra de sushi)|{20:00,20:30,21:00,21:30,22:30}" \
  "l1 mié 20:30|ok" "l1 jue 22:30|ok" \
  "l1 vie 20:30|Esa experiencia no está disponible ese día." "l1 mar 20:30|Esa experiencia no está disponible ese día." \
  "l1 mié 12:30|El Kiku Libre se reserva en estos horarios: 20:00, 20:30, 21:00, 21:30, 22:30." \
  "l1 carta mié 12:30|ok" "l1 omakase vie 21:00|ok" "l1 omakase mié 21:00|Esa experiencia no está disponible ese día." \
  "l1 sin experiencia lun 20:00|ok" "l1 domingo|No tomamos reservas ese día." \
  "l2 mar 20:30|ok" "l2 vie 21:00|ok" "l2 mié 20:30|Esa experiencia no está disponible ese día." \
  "l2 lee la web|{2,5}|De 20:00 a 23:40 hs (cierra la barra de sushi)" \
  "l3 turnos|{20:00,20:30}" "l3 mar 20:00|ok" "l3 mar 21:00|El Kiku Libre se reserva en estos horarios: 20:00, 20:30." "l3 carta mar 21:00|ok" \
  "l4 turnos|{20:00,20:30,21:00,21:30,22:30}" "l4 mar 21:30|ok" "l4b turnos|{21:00}" \
  "l5 dom 20:30|No tomamos reservas ese día." "l6|true" "l7|{2,5,0}" \
  "l8 anon|{2,5,0}" "l8 mozo|{2,5,0}" "l8 admin|{4}|De 20:30 a 23:00 hs" \
  "3|t|t|{4}|{20:00,20:30,21:00,21:30,22:30}"; do
  grep -qxF "$esperado" kl-sql.out || { OK=no; echo "    falta: $esperado"; }
done
if [ "$OK" = "si" ]; then echo "  ✓ kl-sql ($ERR rechazos esperados; el SQL 65 corre dos veces y no pisa lo cargado)"; else echo "  ✗ kl-sql ($ERR errores, ver kl-sql.out)"; FALLAS=1; fi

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
  $PG -d "$1" -q -v ON_ERROR_STOP=1 -f seed-kiku-libre.sql
}
echo "── navegador, con el SQL 65 aplicado"
preparar kkkl si;  correr kkkl kl-t1-config
echo "── navegador, SIN el SQL 65"
preparar kkprekl cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras,fichar_sin_qr,empleados_legajo_carnet,stock_descuento_control; correr kkprekl kl-t2-pre

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería del horario del Kiku Libre OK" || echo "✗ hubo fallas"
exit $FALLAS
