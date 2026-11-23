-- ════════════════════════════════════════════════════════════════════════════
-- 62 — Fichar sin el QR, con la ubicación. Idempotente. = migración 20261123000000.
--
-- Pedido de Manu (23/11): un empleado con la cámara del celular rota no pudo
-- fichar. Ahora, en la pantalla Fichar, «No puedo escanear el QR» registra la
-- entrada o la salida si el GPS dice que está en el local.
--
--   A) fichajes.origen admite 'sin_qr' (además de 'qr' y 'manual'): esas
--      marcas cuentan igual para las horas, pero el encargado las ve con la
--      etiqueta «sin QR» en Personal → Fichajes.
--   B) fichar() con p_token null = fichar sin QR. Busca el punto de fichaje
--      activo CON geocerca más cercano y exige estar dentro de su radio. Sin
--      ningún punto con geocerca, no se puede (no hay con qué probar que está
--      en el local). Todo lo demás (alternar entrada/salida, confirmación,
--      60 segundos, turno abandonado, corregir una salida) es lo mismo que con
--      el QR. Con token, igual que antes.
--   C) fichar_sin_qr_disponible(): ¿hay algún punto activo con geocerca? La
--      pantalla lo pregunta para mostrar el botón (los empleados no pueden
--      leer puntos_fichaje: ahí están los tokens).
--
-- Sin este SQL el dashboard nuevo funciona igual, sin el botón. Se puede
-- correr a cualquier hora (no toca datos), pero conviene fuera del servicio.
-- ════════════════════════════════════════════════════════════════════════════

-- ══ A) EL ORIGEN NUEVO ══════════════════════════════════════════════════════
alter table public.fichajes drop constraint if exists fichajes_origen_check;
alter table public.fichajes add constraint fichajes_origen_check
  check (origen in ('qr', 'manual', 'sin_qr'));

-- ══ B) fichar(): CON TOKEN, COMO SIEMPRE; SIN TOKEN, CON LA UBICACIÓN ═══════
create or replace function public.fichar(
  p_token           text,
  p_lat             double precision default null,
  p_lng             double precision default null,
  p_precision_m     double precision default null,
  p_tipo_esperado   text             default null,
  p_corregir_salida boolean          default false
)
returns table (fichaje_id uuid, tipo text, ts timestamptz, mensaje text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp        public.empleados%rowtype;
  v_punto      public.puntos_fichaje%rowtype;
  v_last       public.fichajes%rowtype;
  v_prev       public.fichajes%rowtype;
  v_tipo       text;
  v_fichaje_id uuid;
  v_ts         timestamptz;
  v_dist_m     double precision;
  v_tolerancia double precision;
  v_abandonada boolean := false;
  v_sin_qr     boolean := p_token is null;
  v_origen     text    := case when p_token is null then 'sin_qr' else 'qr' end;
begin
  if p_tipo_esperado is not null and p_tipo_esperado not in ('entrada', 'salida') then
    raise exception 'Tipo de fichaje inválido: %', p_tipo_esperado;
  end if;

  select * into v_emp
  from public.empleados
  where user_id = auth.uid() and activo
  limit 1;
  if not found then
    raise exception 'Tu usuario no está vinculado a un empleado activo. Avisale al encargado.';
  end if;

  if v_sin_qr then
    -- Sin QR la única prueba de que está en el local es la ubicación.
    if p_lat is null or p_lng is null then
      raise exception 'Para fichar sin el QR necesitamos tu ubicación. Activá el GPS y dale permiso al navegador.';
    end if;
    select * into v_punto
    from public.puntos_fichaje pf
    where pf.activo and pf.lat is not null and pf.lng is not null
    order by power(pf.lat - p_lat, 2) + power((pf.lng - p_lng) * cos(radians(p_lat)), 2)
    limit 1;
    if not found then
      raise exception 'Fichar sin el QR no está habilitado: falta configurar la ubicación del local. Escaneá el QR o pedile al encargado que cargue tu marca.';
    end if;
  else
    select * into v_punto
    from public.puntos_fichaje
    where token = p_token and activo
    limit 1;
    if not found then
      raise exception 'QR inválido o inactivo. Escaneá el QR oficial del local.';
    end if;
  end if;

  if v_punto.lat is not null and v_punto.lng is not null then
    if p_lat is null or p_lng is null then
      raise exception 'Necesitamos tu ubicación para fichar. Activá el GPS y dale permiso al navegador.';
    end if;

    v_dist_m := 2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat - v_punto.lat) / 2), 2) +
      cos(radians(v_punto.lat)) * cos(radians(p_lat)) *
      power(sin(radians(p_lng - v_punto.lng) / 2), 2)
    ));
    v_tolerancia := v_punto.radio_m + least(coalesce(p_precision_m, 0), 60);

    if v_dist_m > v_tolerancia then
      if v_sin_qr then
        raise exception 'Estás a ~% m del local (máx. % m). Para fichar sin el QR tenés que estar en el local.',
          round(v_dist_m)::int, v_punto.radio_m;
      end if;
      raise exception 'Estás a ~% m del local (máx. % m). Tenés que fichar desde el local.',
        round(v_dist_m)::int, v_punto.radio_m;
    end if;
  end if;

  perform 1 from public.empleados where id = v_emp.id for update;

  select * into v_last
  from public.fichajes f
  where f.empleado_id = v_emp.id
  order by f.ts desc, f.created_at desc
  limit 1;

  if v_last.id is not null and now() - v_last.ts < interval '60 seconds' then
    raise exception 'Ya fichaste hace instantes. Esperá un momento.';
  end if;

  if p_corregir_salida then
    if v_last.id is null or v_last.tipo <> 'salida' or v_last.origen not in ('qr', 'sin_qr')
       or now() - v_last.ts > interval '10 hours' then
      raise exception 'No hay una salida reciente para corregir. Avisale al encargado.';
    end if;

    select * into v_prev
    from public.fichajes f
    where f.empleado_id = v_emp.id
      and (f.ts, f.created_at) < (v_last.ts, v_last.created_at)
    order by f.ts desc, f.created_at desc
    limit 1;

    if v_prev.id is null or v_prev.tipo <> 'entrada'
       or now() - v_prev.ts > interval '16 hours' then
      raise exception 'Esa salida no cierra un turno de hoy. Avisale al encargado para corregirla.';
    end if;

    update public.fichajes f
       set ts             = now(),
           punto_id       = v_punto.id,
           origen         = v_origen,
           lat            = p_lat,
           lng            = p_lng,
           precision_m    = p_precision_m,
           distancia_m    = case when v_dist_m is null then null else round(v_dist_m)::int end,
           registrado_por = auth.uid(),
           nota           = concat_ws(' · ', nullif(f.nota, ''),
                              'Salida corrida por el empleado (estaba a las ' ||
                              to_char(v_last.ts at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') || ')')
     where f.id = v_last.id
     returning f.id, f.ts into v_fichaje_id, v_ts;

    fichaje_id := v_fichaje_id;
    tipo       := 'salida';
    ts         := v_ts;
    mensaje    := 'Salida corregida: tu turno ahora termina a las ' ||
                  to_char(v_ts at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI');
    return next;
    return;
  end if;

  if v_last.id is null or v_last.tipo = 'salida' then
    v_tipo := 'entrada';
  elsif now() - v_last.ts > interval '16 hours' then
    v_tipo       := 'entrada';
    v_abandonada := true;
  else
    v_tipo := 'salida';
  end if;

  if p_tipo_esperado is not null and p_tipo_esperado <> v_tipo then
    raise exception 'Tu fichaje cambió mientras confirmabas: ahora corresponde registrar %. Revisá la pantalla y volvé a intentar.',
      upper(v_tipo);
  end if;

  insert into public.fichajes
    (empleado_id, tipo, ts, punto_id, origen, lat, lng, precision_m, distancia_m, registrado_por)
  values
    (v_emp.id, v_tipo, now(), v_punto.id, v_origen, p_lat, p_lng, p_precision_m,
     case when v_dist_m is null then null else round(v_dist_m)::int end,
     auth.uid())
  returning id, fichajes.ts into v_fichaje_id, v_ts;

  fichaje_id := v_fichaje_id;
  tipo       := v_tipo;
  ts         := v_ts;
  mensaje    := case
    when v_abandonada then
      'Entrada registrada. Ojo: quedó una entrada del ' ||
      to_char(v_last.ts at time zone 'America/Argentina/Buenos_Aires', 'DD/MM HH24:MI') ||
      ' sin salida. Avisale al encargado para que la corrija.'
    when v_tipo = 'entrada' then 'Entrada registrada'
    else 'Salida registrada'
  end || case when v_sin_qr then ' (sin QR)' else '' end;
  return next;
end;
$$;

comment on function public.fichar(text, double precision, double precision, double precision, text, boolean) is
  'Registra entrada/salida por QR con geocerca, o sin QR (p_token null) solo con la ubicación: el punto activo con geocerca más cercano, dentro de su radio; queda con origen sin_qr. Alterna según la ÚLTIMA marca. Entrada de más de 16 h = turno abandonado. p_tipo_esperado: lo que el empleado confirmó en pantalla. p_corregir_salida: mueve a ahora una salida (qr o sin_qr) de las últimas 10 h que cierra una entrada.';

revoke all on function public.fichar(text, double precision, double precision, double precision, text, boolean) from public, anon;
grant execute on function public.fichar(text, double precision, double precision, double precision, text, boolean) to authenticated;

-- ══ C) ¿SE PUEDE FICHAR SIN QR? ═════════════════════════════════════════════
create or replace function public.fichar_sin_qr_disponible()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.puntos_fichaje
                  where activo and lat is not null and lng is not null)
$$;

revoke all on function public.fichar_sin_qr_disponible() from public, anon;
grant execute on function public.fichar_sin_qr_disponible() to authenticated;

notify pgrst, 'reload schema';

-- ── Verificación ────────────────────────────────────────────────────────────
-- Tiene que devolver: t | t | t
-- (sin_qr_habilitado = hay un punto activo con geocerca; si da f, configurar
-- la ubicación en Personal → Puntos QR para que aparezca el botón).
select pg_get_constraintdef(c.oid) like '%sin_qr%' as origen_sin_qr,
       to_regprocedure('public.fichar_sin_qr_disponible()') is not null as funcion,
       (select exists (select 1 from public.puntos_fichaje where activo and lat is not null and lng is not null)) as sin_qr_habilitado
  from pg_constraint c
 where c.conname = 'fichajes_origen_check';
