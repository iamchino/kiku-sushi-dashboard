-- ════════════════════════════════════════════════════════════════════════════
-- 69 — Menú: área «Cuentas a pagar» con Pagos, Proveedores y Cuentas
-- corrientes. Idempotente. = migración 20261221020000.
--
-- Pedido de administración (21/12): "a la izquierda poner una solapa que sea
-- Ctas a Pagar y que concentre lo de cuentas corrientes y Proveedores que está
-- en Productos. También pondría el botón Pagos, y lo saco de Dinero".
--
-- El menú del dashboard sale de la tabla `recursos` (el área, el orden y la
-- pantalla de cada cosa). Este SQL solo cambia eso:
--   · Pagos pasa a tener pantalla propia (/pagos). Hasta hoy era una pestaña
--     adentro de Caja y facturación, así que quien no veía la Caja no llegaba.
--   · Pagos, Proveedores y Cuentas corrientes pasan al área «Cuentas a pagar».
--     Proveedores sale de Producto; Cuentas corrientes y Pagos, de Dinero.
--
-- NO cambia quién ve cada pantalla: los permisos de cada rol quedan como
-- están. Para que Pagos lo vea solo gerencia y administración, se destilda en
-- Personal → Permisos (área «Cuentas a pagar») a los roles que no corresponda.
-- La verificación del final muestra qué roles ven hoy cada una de las tres.
--
-- CONVIENE CORRERLO DESPUÉS DE PUBLICAR EL DASHBOARD NUEVO: con el dashboard
-- viejo el área aparece igual, pero «Pagos» ahí no abre nada (se sigue
-- entrando por Caja). Con el dashboard nuevo y sin este SQL, el menú queda
-- como estaba. Es un cambio de menú para todos: mejor de día, antes del
-- servicio. Para volver atrás, las tres líneas están al final, comentadas.
-- ════════════════════════════════════════════════════════════════════════════

insert into public.recursos (id, nombre, descripcion, ruta, grupo, sensible, orden) values
  ('pagos', 'Pagos',
   'Registrar y corregir todo lo que el negocio paga (proveedores, servicios, impuestos, sueldos), con la caja abierta o cerrada. Incluye los montos de sueldos.',
   '/pagos', 'Cuentas a pagar', true, 230)
on conflict (id) do update
  set nombre = excluded.nombre, descripcion = excluded.descripcion, ruta = excluded.ruta,
      grupo = excluded.grupo, sensible = excluded.sensible, orden = excluded.orden;

update public.recursos set grupo = 'Cuentas a pagar', orden = 235 where id = 'proveedores';
update public.recursos set grupo = 'Cuentas a pagar', orden = 240 where id = 'cuentas_corrientes';

update public.recursos
   set descripcion = 'Arqueo, turnos de caja y facturación fiscal.'
 where id = 'caja';

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver tres filas, las tres con área «Cuentas a pagar», y Pagos
-- con la pantalla /pagos. Las dos últimas columnas dicen qué roles ven y
-- editan hoy cada pantalla: ahí se ve a quién hay que sacárselo en Permisos.
select r.nombre as pantalla, r.grupo as area, r.ruta as direccion,
       coalesce((select string_agg(rp.rol_id, ', ' order by rp.rol_id)
                   from public.rol_permisos rp where rp.recurso_id = r.id and rp.ver), '(nadie)') as roles_que_la_ven,
       coalesce((select string_agg(rp.rol_id, ', ' order by rp.rol_id)
                   from public.rol_permisos rp where rp.recurso_id = r.id and rp.editar), '(nadie)') as roles_que_editan
  from public.recursos r
 where r.id in ('pagos', 'proveedores', 'cuentas_corrientes')
 order by r.orden;

-- ── Para volver atrás (menú como estaba) ────────────────────────────────────
-- update public.recursos set grupo = 'Dinero',   orden = 215, ruta = null where id = 'pagos';
-- update public.recursos set grupo = 'Producto', orden = 150 where id = 'proveedores';
-- update public.recursos set grupo = 'Dinero',   orden = 225 where id = 'cuentas_corrientes';
