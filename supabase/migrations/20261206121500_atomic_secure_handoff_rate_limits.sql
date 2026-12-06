BEGIN;

-- Keep a bounded, per-account sliding window for RPC attempts. Each user has
-- at most one row per operation; timestamps are retained only within the cap.
CREATE TABLE public.secure_handoff_rate_limits (
  user_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('create', 'redeem')),
  request_times timestamptz[] NOT NULL DEFAULT '{}'::timestamptz[],
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (user_id, operation)
);

CREATE INDEX IF NOT EXISTS secure_sessions_user_timestamp_idx
  ON public.secure_sessions ((data->>'userId'), ((data->>'timestamp')::bigint));
CREATE INDEX IF NOT EXISTS secure_sessions_handoff_match_idx
  ON public.secure_sessions (
    (data->>'userId'),
    (data->>'fingerprint'),
    (data->>'version'),
    (data->>'modVersion'),
    (data->'used')
  );

ALTER TABLE public.secure_handoff_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.secure_handoff_rate_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.secure_handoff_rate_limits
  FROM PUBLIC, anon, authenticated, service_role;

-- Preserve the existing create cap for passes created before this migration.
-- Legacy timestamps/user ids are parsed defensively; no pass content is copied.
WITH parsed AS (
  SELECT
    CASE
      WHEN data->>'userId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN (data->>'userId')::uuid
      ELSE NULL
    END AS user_id,
    CASE
      WHEN data->>'timestamp' ~ '^[0-9]{1,16}$'
      THEN (data->>'timestamp')::bigint
      ELSE NULL
    END AS timestamp_ms
  FROM public.secure_sessions
), recent AS (
  SELECT
    user_id,
    pg_catalog.to_timestamp(timestamp_ms::double precision / 1000.0) AS requested_at
  FROM parsed
  WHERE user_id IS NOT NULL
    AND timestamp_ms > (pg_catalog.date_part('epoch', pg_catalog.clock_timestamp() - interval '1 hour') * 1000)::bigint
    AND timestamp_ms <= (pg_catalog.date_part('epoch', pg_catalog.clock_timestamp()) * 1000)::bigint
)
INSERT INTO public.secure_handoff_rate_limits (user_id, operation, request_times)
SELECT user_id, 'create', pg_catalog.array_agg(requested_at ORDER BY requested_at)
FROM recent
GROUP BY user_id
ON CONFLICT (user_id, operation) DO NOTHING;

-- Returns zero when an attempt is admitted; otherwise seconds until the oldest
-- counted attempt exits the rolling one-hour window. The transaction-scoped
-- advisory lock serializes all attempts for the same account and operation.
CREATE FUNCTION public.consume_secure_handoff_rate_limit(p_operation text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_limit integer;
  v_events timestamptz[] := '{}'::timestamptz[];
  v_recent timestamptz[] := '{}'::timestamptz[];
BEGIN
  IF v_user_id IS NULL THEN
    RETURN 3600;
  END IF;
  IF p_operation = 'create' THEN
    v_limit := 8;
  ELSIF p_operation = 'redeem' THEN
    v_limit := 60;
  ELSE
    RETURN 3600;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('secure-handoff-rate:' || p_operation || ':' || v_user_id::text, 0)
  );

  SELECT request_times
    INTO v_events
    FROM public.secure_handoff_rate_limits
   WHERE user_id = v_user_id
     AND operation = p_operation
   FOR UPDATE;
  IF NOT FOUND THEN
    v_events := '{}'::timestamptz[];
  END IF;

  SELECT COALESCE(
           pg_catalog.array_agg(event.attempted_at ORDER BY event.attempted_at),
           '{}'::timestamptz[]
         )
    INTO v_recent
    FROM pg_catalog.unnest(v_events) AS event(attempted_at)
   WHERE event.attempted_at > v_now - interval '1 hour'
     AND event.attempted_at <= v_now;

  IF pg_catalog.cardinality(v_recent) >= v_limit THEN
    RETURN GREATEST(
      1,
      CEIL(pg_catalog.date_part('epoch', v_recent[1] + interval '1 hour' - v_now))::integer
    );
  END IF;

  v_recent := pg_catalog.array_append(v_recent, v_now);
  INSERT INTO public.secure_handoff_rate_limits (user_id, operation, request_times, updated_at)
  VALUES (v_user_id, p_operation, v_recent, v_now)
  ON CONFLICT (user_id, operation) DO UPDATE
    SET request_times = EXCLUDED.request_times,
        updated_at = EXCLUDED.updated_at;
  RETURN 0;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_secure_handoff_rate_limit(text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Move the existing implementations behind the rate-limited RPC wrappers.
-- The internal entry points are not executable by API roles.
ALTER FUNCTION public.create_secure_session(text, text, text)
  RENAME TO create_secure_session_internal;
ALTER FUNCTION public.redeem_secure_handoff(text, text, text)
  RENAME TO redeem_secure_handoff_internal;
REVOKE ALL ON FUNCTION public.create_secure_session_internal(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.redeem_secure_handoff_internal(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.create_secure_session(
  p_slug text,
  p_fingerprint text,
  p_version text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_retry_after integer;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  v_retry_after := public.consume_secure_handoff_rate_limit('create');
  IF v_retry_after > 0 THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'rate_limited',
      'retryAfter', v_retry_after
    );
  END IF;

  RETURN public.create_secure_session_internal(p_slug, p_fingerprint, p_version);
END;
$function$;

CREATE FUNCTION public.redeem_secure_handoff(
  p_fingerprint text,
  p_version text,
  p_slug text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_retry_after integer;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;

  v_retry_after := public.consume_secure_handoff_rate_limit('redeem');
  IF v_retry_after > 0 THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'rate_limited',
      'retryAfter', v_retry_after
    );
  END IF;

  RETURN public.redeem_secure_handoff_internal(p_fingerprint, p_version, p_slug);
END;
$function$;

REVOKE ALL ON FUNCTION public.create_secure_session(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_secure_session(text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.redeem_secure_handoff(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.redeem_secure_handoff(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
