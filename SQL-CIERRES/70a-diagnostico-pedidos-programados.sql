-- ══════════════════════════════════════════════════════════════════════════
-- 70a — Diagnóstico de pedidos programados. SOLO LEE: no cambia nada.
--
-- Sirve para ver, antes o después del SQL 70, qué pedidos conviene pasar con
-- «Programar» (Órdenes → abrir el pedido → Programar):
--   1) pedidos abiertos con «Horario de salida» de mañana en adelante;
--   2) pedidos cobrados en los últimos 30 días cuyo cobro quedó "sin turno"
--      (los que se cobraron para dejar asentado que estaban pagos).
-- Se puede correr a cualquier hora.
-- ══════════════════════════════════════════════════════════════════════════

select 'abierto con horario futuro' as caso,
       p.numero,
       coalesce(p.cliente_nombre, '(sin nombre)') as cliente,
       p.canal, p.origen, p.estado, p.total,
       to_char(p.created_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') as fecha_del_pedido,
       to_char(p.programado_para at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') as horario_de_salida,
       null::text as medio_del_cobro,
       null::numeric as cobrado,
       case when p.created_at = p.programado_para then 'ya está en la agenda'
            when coalesce(p.origen, '') = 'web' then 'pedido de la web: queda como está'
            else 'falta pasarlo con «Programar»' end as que_hacer
  from public.pedidos p
 where p.estado in ('pendiente', 'preparando', 'listo')
   and p.mesa_id is null and coalesce(p.canal, '') <> 'salon'
   and p.programado_para is not null
   and ((p.programado_para at time zone 'America/Argentina/Buenos_Aires') - interval '6 hours')::date
       > ((now() at time zone 'America/Argentina/Buenos_Aires') - interval '6 hours')::date
union all
select 'cobrado sin turno',
       p.numero,
       coalesce(p.cliente_nombre, '(sin nombre)'),
       p.canal, p.origen, p.estado, p.total,
       to_char(p.created_at at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI'),
       to_char(p.programado_para at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI'),
       string_agg(distinct g.medio_pago, ' + '),
       sum(g.monto),
       'si es un pedido para otro día: abrirlo y «Programar»'
  from public.pagos g
  join public.pedidos p on p.id = g.pedido_id
 where g.caja_turno_id is null
   and g.created_at > now() - interval '30 days'
   and p.estado <> 'cancelado'
 group by p.id
 order by 1, 2;
