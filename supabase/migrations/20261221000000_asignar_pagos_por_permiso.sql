-- ════════════════════════════════════════════════════════════════════════════
-- 67 — Caja: «Asignar al turno» para quien puede editar la Caja, no solo para
-- el rol admin. Idempotente. = migración 20261221000000.
--
-- Pedido de Noe (19/12): la caja quedó cerrada toda la noche y los cobros
-- quedaron "sin turno". Al apretar «Asignar todos al turno», el sistema
-- contestaba "Solo un administrador puede asignar pagos a un turno de caja" y
-- no podía hacer el arqueo.
--
-- Por qué pasaba: asignar_pagos_a_turno() quedó de antes de la matriz de
-- permisos y seguía preguntando por el rol "admin" a secas. Todo lo demás de la
-- Caja (abrir y cerrar el turno, movimientos, el propio listado de pagos) ya se
-- rige por el permiso «Caja → editar» de Personal → Permisos. Quedaba esta
-- función sola pidiendo otra cosa.
--
-- Qué cambia:
--   · Puede asignar quien tenga «Caja → editar» (o sea Finanzas), además del
--     admin.
--   · Quien no es admin solo puede hacer lo que hace la pantalla: llevar pagos
--     que NO tienen turno a un turno ABIERTO (o reabierto). No puede mover un
--     pago que ya está en un turno ni tocar un turno cerrado.
--   · El admin sigue igual que hasta hoy.
--
-- No modifica ningún dato: solo reemplaza la función. Se puede correr en
-- cualquier momento, también con el local abierto.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.asignar_pagos_a_turno(
  p_turno_id uuid,
  p_pago_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admin  boolean := coalesce(public.is_admin(), false);
  v_estado text;
  v_count  integer;
begin
  if not (v_admin
          or coalesce(public.tiene_permiso('caja', 'editar'), false)
          or coalesce(public.is_finanzas_user(), false)) then
    raise exception 'Tu usuario no puede editar la Caja, así que no puede asignar pagos a un turno. Lo habilita un administrador en Personal → Permisos (Caja → editar).';
  end if;
  if p_turno_id is null then
    raise exception 'Falta el turno destino.';
  end if;
  if p_pago_ids is null or array_length(p_pago_ids, 1) is null then
    return 0;
  end if;

  if v_admin then
    -- Admin: como siempre.
    update public.pagos
       set caja_turno_id = p_turno_id
     where id = any(p_pago_ids);
  else
    select estado into v_estado from public.caja_turnos where id = p_turno_id;
    if not found then
      raise exception 'Ese turno de caja no existe.';
    end if;
    if v_estado = 'cerrado' then
      raise exception 'Ese turno ya está cerrado. Los pagos se asignan a un turno abierto: abrí la caja y volvé a intentar.';
    end if;

    update public.pagos
       set caja_turno_id = p_turno_id
     where id = any(p_pago_ids)
       and caja_turno_id is null;
  end if;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

comment on function public.asignar_pagos_a_turno(uuid, uuid[]) is
  'Lleva pagos sin turno al turno indicado. Admin: cualquier pago, cualquier turno. Con «Caja → editar» (o Finanzas): solo pagos sin turno, a un turno abierto o reabierto. Devuelve cuántos asignó.';

revoke all on function public.asignar_pagos_a_turno(uuid, uuid[]) from public, anon;
grant execute on function public.asignar_pagos_a_turno(uuid, uuid[]) to authenticated;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: t | f | y, de yapa, cuántos cobros de los últimos 7 días
-- siguen sin turno (los que Noe ve en «Pedidos cobrados sin turno»).
select (select prosrc like '%tiene_permiso(''caja'', ''editar'')%' from pg_proc
         where oid = 'public.asignar_pagos_a_turno(uuid, uuid[])'::regprocedure) as obedece_el_permiso_de_caja,
       has_function_privilege('anon', 'public.asignar_pagos_a_turno(uuid, uuid[])', 'execute') as anon_puede,
       (select count(*) from public.pagos
         where caja_turno_id is null and created_at > now() - interval '7 days') as cobros_sin_turno_7_dias;
