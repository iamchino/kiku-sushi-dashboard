#!/bin/bash
# Batería de pedidos programados y pagos adelantados (SQL 70): la lógica, el
# SQL contra Postgres real y el dashboard en un navegador. Uso, desde la raíz
# del repo:
#
#   scripts/e2e/correr-programados.sh
#
# Deja capturas en scripts/e2e/shots/ (programados-*.png sirven para mostrar).
# Ojo: entre las 5:55 y las 6:00 puede fallar un caso (r3): a las 6 cambia el
# día de servicio.
set -e
AQUI="$(cd "$(dirname "$0")" && pwd)"; RAIZ="$(cd "$AQUI/../.." && pwd)"
cd "$AQUI"; mkdir -p shots
./crear-base.sh
./stop-rest.sh; ./stop-serve.sh
PG="psql -h /var/tmp/pgtest -p 5499 -U postgres"
MIG="$RAIZ/supabase/migrations/20261222000000_pedidos_programados.sql"
ANTES_DEL_70=cuentas_corrientes,cashflow_mensual,stock_compras,iva_ventas,pedidos_sin_factura,canje_y_saldos_cuentas,gastos_fijos,iva_compras,fichar_sin_qr,empleados_legajo_carnet,stock_descuento_control,kiku_libre_horario,omakase_horario,asignar_pagos_por_permiso,pagos_parciales

FALLAS=0
echo "── lógica"
if (cd "$RAIZ" && npm run -s verificar:programados > "$AQUI/pr-logica.out" 2>&1); then echo "  ✓ verificar:programados"; else echo "  ✗ verificar:programados (ver pr-logica.out)"; FALLAS=1; fi

echo "── build de prueba"
(cd "$RAIZ" && VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=eyJx.eyJ9.x \
  VITE_ARCA_API_URL=http://127.0.0.1:54321/functions/v1 npx vite build --outDir "$AQUI/dist" --emptyOutDir >/dev/null 2>&1)
(nohup node serve.mjs "$AQUI/dist" 4180 > serve.log 2>&1 &)

echo "── SQL (la fecha del pedido, los adelantos, «Programar»)"
./prep-db.sh kkprsql si sin-datos >/dev/null
if cmp -s "$MIG" "$RAIZ/SQL-CIERRES/70-pedidos-programados.sql"; then echo "  ✓ SQL-CIERRES/70 = migración"; else echo "  ✗ SQL-CIERRES/70 difiere de la migración"; FALLAS=1; fi
# La batería corre el diagnóstico 70a y termina corriendo el SQL 70 otra vez.
$PG -d kkprsql -f pr-sql.sql > pr-sql.out 2>&1 || true
ERR=$(grep -c "ERROR" pr-sql.out || true)
OK=si
# 23 errores son los rechazos esperados: adelantos sin permiso (2), datos que
# no van (6), de más (1), anular dos veces (1), escribir la tabla a mano (1),
# pedido cerrado (2), con un cobro común (1); programar sin permiso (2),
# fechas que no van (3) y lo que no se toca (4).
[ "$ERR" = "23" ] || OK=no
for esperado in \
  "r0|pendiente|-|true|false" "r1|pendiente|true|false|true|true" "r2 web|pendiente|false|true|false" \
  "r3 hoy|pendiente|false|true|false" "r4 salon|pendiente|false|true|false" "r5|pendiente|true|false|true|true" \
  "r6 otra fecha|pendiente|true|false|true|13:00" "r7 otro cambio|pendiente|true|false|true" \
  "r8 fecha a mano|pendiente|true|false|true" "r9 sin horario|pendiente|-|true|true" \
  "r10 cancelado|cancelado|false|true|true" "r11 restaurado|pendiente|true|false|true" \
  "r12 cerrado antes|entregado|false|true|true" "r13 reabierto|preparando|false|true|true" \
  "r14 web|true|true" "r14 web|pendiente:30000:true:true pendiente:30000:true:true" \
  "d2|30000.00|50000.00|80000.00" "d4|80000.00|0.00" \
  "d5 caja intacta|nada|transferencia:30000:guardado efectivo:50000:guardado" "d6|30000.00|50000.00" \
  "d7 admin ve|2" "d7 cocina ve|2" "d7 empleado ve|0" \
  "d8|transferencia:40000:-:A|transferencia:40000:en caja" \
  "d9|entregado|false|true|true|transferencia:30000:T1:A|transferencia:30000:en caja efectivo:50000:anulado" "d9 nota|true" \
  "d10 reabierto|transferencia:30000:T1:A|transferencia:30000:guardado efectivo:50000:anulado" \
  "d10 recerrado|transferencia:30000:T1:A|transferencia:30000:en caja efectivo:50000:anulado" \
  "d12|transferencia:30000:T1:A efectivo:50000:T1:-" \
  "d13|efectivo:50000:T1:-|transferencia:50000:en caja" "d14|efectivo:30000:T1:A" \
  "p0|transferencia:120000:-:-|efectivo:45000:T1:-|efectivo:33000:T0:-" \
  "p2|false|0|0" "p2|pendiente|true|false|true" \
  "p4|true|1|120000.00|120000.00" "p4|pendiente|true|false|true|nada|transferencia:120000:guardado" \
  "p4 recibido|true" "p4 cocina de cero|true" "p4 sin turno quedan|0" \
  "p5|true|1|45000.00" "p5|pendiente|true|false|true|nada|efectivo:45000:guardado" \
  "p6|entregado|-|true|false|efectivo:33000:T0:-|tarjeta_debito:70000:T1:-" \
  "p7|true|1|90000.00" "p7|pendiente|true|false|true|true|transferencia:90000:guardado" \
  "p8 antes|pendiente|false|true|false" "p8|pendiente|true|false|true" \
  "p9|entregado|false|true|true|transferencia:120000:T1:A|transferencia:120000:en caja" \
  "2|t|2|3|8|1" "fin|transferencia:120000:en caja|9"; do
  grep -qxF "$esperado" pr-sql.out || { OK=no; echo "    falta: $esperado"; }
done
for mensaje in \
  "Tu usuario no puede registrar cobros." "permission denied for function pedido_adelanto_registrar" \
  "como mucho se pueden anotar \$50.000,00" "Este pedido ya está pago por adelantado (\$80.000,00)." \
  "permission denied for table pedido_adelantos" "Este pedido ya tiene un cobro cargado (\$25.000,00)" \
  "Tu usuario no puede modificar pedidos." "Este pedido ya está cobrado y tu usuario no puede modificar cobros." \
  "Elegí una fecha de mañana en adelante" "ya entró en un turno de caja cerrado" \
  "Este pedido ya está facturado: no se puede pasar a programado." \
  "abierto con horario futuro|9102|(sin nombre)|delivery|web|pendiente|30000.00" \
  "cobrado sin turno|9105|"; do
  grep -qF "$mensaje" pr-sql.out || { OK=no; echo "    falta: $mensaje"; }
done
if [ "$OK" = "si" ]; then echo "  ✓ pr-sql ($ERR rechazos esperados; el 70a lee; el SQL 70 corre dos veces)"; else echo "  ✗ pr-sql ($ERR errores, ver pr-sql.out)"; FALLAS=1; fi

correr() {   # correr <db> <test…>
  ./stop-rest.sh; sleep 0.6
  (nohup node minirest.mjs 54321 "$1" > "rest-$1.log" 2>&1 &); sleep 1.2
  local db="$1"; shift
  for t in "$@"; do
    if DB="$db" SHOTS=shots node "$t.mjs" > "$t.out" 2>&1; then echo "  ✓ $t ($(grep -c '✓' "$t.out") chequeos)"
    else echo "  ✗ $t"; grep "✗\|Error" "$t.out" | head -5; FALLAS=1; fi
  done
}
echo "── navegador, con el SQL 70 aplicado"
./prep-db.sh kkpr si >/dev/null
$PG -d kkpr -q -v ON_ERROR_STOP=1 -f seed-programados.sql
correr kkpr pr-t1-programados
echo "── navegador, SIN el SQL 70"
./prep-db.sh kkprepr "$ANTES_DEL_70" >/dev/null
$PG -d kkprepr -q -v ON_ERROR_STOP=1 -f seed-programados-pre.sql
correr kkprepr pr-t2-pre

./stop-rest.sh; ./stop-serve.sh
[ "$FALLAS" = "0" ] && echo "✓ batería de pedidos programados OK" || echo "✗ hubo fallas"
exit $FALLAS
