BEGIN;

-- Preserve admin timing controls, but enforce the requested 60-second floor.
-- Keep the configured maximum above the normalized minimum.
WITH normalized AS (
  SELECT
    GREATEST(
      60,
      LEAST(
        CASE
          WHEN data->>'minTimer' ~ '^[0-9]{1,6}$' THEN (data->>'minTimer')::integer
          ELSE 60
        END,
        1800
      )
    ) AS min_timer,
    CASE
      WHEN data->>'timer' ~ '^[0-9]{1,6}$' THEN (data->>'timer')::integer
      ELSE 1200
    END AS max_timer
  FROM public.app_config
  WHERE id = 'Security'
)
UPDATE public.app_config AS config
SET data = pg_catalog.jsonb_set(
  pg_catalog.jsonb_set(
    COALESCE(config.data, '{}'::jsonb),
    '{minTimer}',
    pg_catalog.to_jsonb(normalized.min_timer),
    true
  ),
  '{timer}',
  pg_catalog.to_jsonb(GREATEST(LEAST(normalized.max_timer, 86400), normalized.min_timer + 1)),
  true
),
updated_at = pg_catalog.now()
FROM normalized
WHERE config.id = 'Security';

-- The session id remains inside secure_sessions and is never returned to the
-- browser. Version is explicit so a version-only Sub2Unlock URL can resolve
-- exactly the pass created for that requested build.
DROP FUNCTION IF EXISTS public.create_secure_session(text, text);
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
  v_link text;
  v_db_version text;
  v_token text;
  v_now bigint := (pg_catalog.date_part('epoch', pg_catalog.clock_timestamp()) * 1000)::bigint;
  v_recent integer;
  v_min_timer integer := 60;
  v_timer integer := 1200;
  v_user_id uuid := auth.uid();
  v_data jsonb;
  v_match_count integer;
  v_existing public.secure_sessions%ROWTYPE;
  v_existing_ts bigint;
  v_existing_min integer;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;
  IF p_fingerprint IS NULL OR pg_catalog.length(p_fingerprint) = 0 OR pg_catalog.length(p_fingerprint) > 200 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_fingerprint');
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.length(p_slug) > 80 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_slug');
  END IF;
  IF p_version IS NULL OR p_version !~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$' THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_version');
  END IF;

  SELECT
    CASE
      WHEN data->>'minTimer' ~ '^[0-9]{1,6}$' THEN (data->>'minTimer')::integer
      ELSE 60
    END,
    CASE
      WHEN data->>'timer' ~ '^[0-9]{1,6}$' THEN (data->>'timer')::integer
      ELSE 1200
    END
  INTO v_min_timer, v_timer
  FROM public.app_config
  WHERE id = 'Security';
  v_min_timer := GREATEST(60, LEAST(COALESCE(v_min_timer, 60), 1800));
  v_timer := GREATEST(v_min_timer + 1, LEAST(COALESCE(v_timer, 1200), 86400));

  SELECT mod_overrides.mega_enc, mod_overrides.version
    INTO v_link, v_db_version
    FROM public.mod_overrides
   WHERE mod_overrides.slug = p_slug;
  IF v_link IS NULL OR v_link = '' THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'no_link');
  END IF;
  IF v_db_version IS NOT NULL AND v_db_version <> '' AND v_db_version <> p_version THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'version_mismatch');
  END IF;

  -- Serialize create and handoff for this signed-in browser/version. Slug is
  -- intentionally omitted: a version-only URL must not race another slug.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':' || p_fingerprint || ':' || p_version, 0)
  );

  SELECT count(*) INTO v_recent
    FROM public.secure_sessions AS session
   WHERE session.data->>'userId' = v_user_id::text
     AND CASE
           WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$'
           THEN (session.data->>'timestamp')::bigint > (v_now - 3600000)
           ELSE false
         END;
  IF v_recent >= 8 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'rate_limited');
  END IF;

  -- Reuse a sole matching unexpired pass if a request was retried. Older
  -- expired rows do not block a new session. Never choose a row by recency.
  SELECT count(*) INTO v_match_count
    FROM public.secure_sessions AS session
   WHERE session.data->>'userId' = v_user_id::text
     AND session.data->>'fingerprint' = p_fingerprint
     AND session.data->>'version' = p_version
     AND session.data->>'modVersion' = p_slug
     AND session.data->'used' = 'false'::jsonb
     AND CASE
           WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$' THEN
             (session.data->>'timestamp')::bigint >= v_now -
               (CASE
                  WHEN session.data->>'timer' ~ '^[0-9]{1,6}$' THEN
                    CASE
                      WHEN (session.data->>'timer')::integer BETWEEN 61 AND 86400
                      THEN (session.data->>'timer')::integer
                      ELSE v_timer
                    END
                  ELSE v_timer
                END)::bigint * 1000
             AND (session.data->>'timestamp')::bigint <= v_now
           ELSE false
         END;
  IF v_match_count > 1 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'ambiguous_session');
  ELSIF v_match_count = 1 THEN
    SELECT * INTO v_existing
      FROM public.secure_sessions AS session
     WHERE session.data->>'userId' = v_user_id::text
       AND session.data->>'fingerprint' = p_fingerprint
       AND session.data->>'version' = p_version
       AND session.data->>'modVersion' = p_slug
       AND session.data->'used' = 'false'::jsonb
       AND CASE
             WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$' THEN
               (session.data->>'timestamp')::bigint >= v_now -
                 (CASE
                    WHEN session.data->>'timer' ~ '^[0-9]{1,6}$' THEN
                      CASE
                        WHEN (session.data->>'timer')::integer BETWEEN 61 AND 86400
                        THEN (session.data->>'timer')::integer
                        ELSE v_timer
                      END
                    ELSE v_timer
                  END)::bigint * 1000
               AND (session.data->>'timestamp')::bigint <= v_now
             ELSE false
           END
     LIMIT 1
     FOR UPDATE;
    v_existing_ts := CASE
      WHEN v_existing.data->>'timestamp' ~ '^[0-9]{1,16}$'
      THEN (v_existing.data->>'timestamp')::bigint
      ELSE v_now
    END;
    v_existing_min := CASE
      WHEN v_existing.data->>'minTimer' ~ '^[0-9]{1,6}$'
      THEN GREATEST(60, LEAST((v_existing.data->>'minTimer')::integer, 1800))
      ELSE v_min_timer
    END;
    RETURN pg_catalog.jsonb_build_object(
      'ok', true,
      'waitSeconds', GREATEST(0, CEIL(v_existing_min - ((v_now - v_existing_ts) / 1000.0))::integer)
    );
  END IF;

  -- Version-only unlock URLs cannot disambiguate concurrent passes for
  -- different mods, so refuse a second active pass under this profile/version.
  SELECT count(*) INTO v_match_count
    FROM public.secure_sessions AS session
   WHERE session.data->>'userId' = v_user_id::text
     AND session.data->>'fingerprint' = p_fingerprint
     AND session.data->>'version' = p_version
     AND session.data->>'modVersion' <> p_slug
     AND session.data->'used' = 'false'::jsonb
     AND CASE
           WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$' THEN
             (session.data->>'timestamp')::bigint >= v_now -
               (CASE
                  WHEN session.data->>'timer' ~ '^[0-9]{1,6}$' THEN
                    CASE
                      WHEN (session.data->>'timer')::integer BETWEEN 61 AND 86400
                      THEN (session.data->>'timer')::integer
                      ELSE v_timer
                    END
                  ELSE v_timer
                END)::bigint * 1000
             AND (session.data->>'timestamp')::bigint <= v_now
           ELSE false
         END;
  IF v_match_count > 0 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'ambiguous_session');
  END IF;

  v_token := pg_catalog.gen_random_uuid()::text;
  v_data := pg_catalog.jsonb_build_object(
    'megaLink', v_link,
    'timestamp', v_now,
    'fingerprint', p_fingerprint,
    'modVersion', p_slug,
    'version', p_version,
    'userId', v_user_id::text,
    'minTimer', v_min_timer,
    'timer', v_timer,
    'used', false
  );

  INSERT INTO public.secure_sessions (id, data)
  VALUES (v_token, v_data);

  RETURN pg_catalog.jsonb_build_object('ok', true, 'waitSeconds', v_min_timer);
END;
$function$;

CREATE OR REPLACE FUNCTION public.redeem_secure_handoff(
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
  v_row public.secure_sessions%ROWTYPE;
  v_now bigint := (pg_catalog.date_part('epoch', pg_catalog.clock_timestamp()) * 1000)::bigint;
  v_user_id uuid := auth.uid();
  v_min_timer integer := 60;
  v_timer integer := 1200;
  v_match_count integer;
  v_expired_count integer;
  v_timestamp bigint;
  v_row_min integer;
  v_row_timer integer;
  v_elapsed numeric;
  v_link text;
  v_burned integer;
  v_slug text;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'authentication_required');
  END IF;
  IF p_fingerprint IS NULL OR pg_catalog.length(p_fingerprint) = 0 OR pg_catalog.length(p_fingerprint) > 200 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_fingerprint');
  END IF;
  IF p_version IS NULL OR p_version !~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$' THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_version');
  END IF;
  IF p_slug IS NOT NULL AND (p_slug = '' OR p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' OR pg_catalog.length(p_slug) > 80) THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_slug');
  END IF;

  SELECT
    CASE
      WHEN data->>'minTimer' ~ '^[0-9]{1,6}$' THEN (data->>'minTimer')::integer
      ELSE 60
    END,
    CASE
      WHEN data->>'timer' ~ '^[0-9]{1,6}$' THEN (data->>'timer')::integer
      ELSE 1200
    END
  INTO v_min_timer, v_timer
  FROM public.app_config
  WHERE id = 'Security';
  v_min_timer := GREATEST(60, LEAST(COALESCE(v_min_timer, 60), 1800));
  v_timer := GREATEST(v_min_timer + 1, LEAST(COALESCE(v_timer, 1200), 86400));

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text || ':' || p_fingerprint || ':' || p_version, 0)
  );

  -- Count all matching unexpired pending passes (including too-early ones)
  -- before selecting a row. NULL slug explicitly means version-only matching.
  SELECT count(*) INTO v_match_count
    FROM public.secure_sessions AS session
   WHERE session.data->>'userId' = v_user_id::text
     AND session.data->>'fingerprint' = p_fingerprint
     AND session.data->>'version' = p_version
     AND (p_slug IS NULL OR session.data->>'modVersion' = p_slug)
     AND session.data->'used' = 'false'::jsonb
     AND CASE
           WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$' THEN
             (session.data->>'timestamp')::bigint >= v_now -
               (CASE
                  WHEN session.data->>'timer' ~ '^[0-9]{1,6}$' THEN
                    CASE
                      WHEN (session.data->>'timer')::integer BETWEEN 61 AND 86400
                      THEN (session.data->>'timer')::integer
                      ELSE v_timer
                    END
                  ELSE v_timer
                END)::bigint * 1000
             AND (session.data->>'timestamp')::bigint <= v_now
           ELSE false
         END;

  IF v_match_count > 1 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'ambiguous_session');
  ELSIF v_match_count = 0 THEN
    SELECT count(*) INTO v_expired_count
      FROM public.secure_sessions AS session
     WHERE session.data->>'userId' = v_user_id::text
       AND session.data->>'fingerprint' = p_fingerprint
       AND session.data->>'version' = p_version
       AND (p_slug IS NULL OR session.data->>'modVersion' = p_slug)
       AND session.data->'used' = 'false'::jsonb
       AND CASE
             WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$' THEN
               (session.data->>'timestamp')::bigint < v_now -
                 (CASE
                    WHEN session.data->>'timer' ~ '^[0-9]{1,6}$' THEN
                      CASE
                        WHEN (session.data->>'timer')::integer BETWEEN 61 AND 86400
                        THEN (session.data->>'timer')::integer
                        ELSE v_timer
                      END
                    ELSE v_timer
                  END)::bigint * 1000
             ELSE false
           END;
    IF v_expired_count > 0 THEN
      RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'expired');
    END IF;

    SELECT count(*) INTO v_expired_count
      FROM public.secure_sessions AS session
     WHERE session.data->>'userId' = v_user_id::text
       AND session.data->>'fingerprint' = p_fingerprint
       AND session.data->>'version' = p_version
       AND (p_slug IS NULL OR session.data->>'modVersion' = p_slug)
       AND session.data->'used' = 'true'::jsonb;
    IF v_expired_count > 0 THEN
      RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'already_used');
    END IF;
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  SELECT * INTO v_row
    FROM public.secure_sessions AS session
   WHERE session.data->>'userId' = v_user_id::text
     AND session.data->>'fingerprint' = p_fingerprint
     AND session.data->>'version' = p_version
     AND (p_slug IS NULL OR session.data->>'modVersion' = p_slug)
     AND session.data->'used' = 'false'::jsonb
     AND CASE
           WHEN session.data->>'timestamp' ~ '^[0-9]{1,16}$' THEN
             (session.data->>'timestamp')::bigint >= v_now -
               (CASE
                  WHEN session.data->>'timer' ~ '^[0-9]{1,6}$' THEN
                    CASE
                      WHEN (session.data->>'timer')::integer BETWEEN 61 AND 86400
                      THEN (session.data->>'timer')::integer
                      ELSE v_timer
                    END
                  ELSE v_timer
                END)::bigint * 1000
             AND (session.data->>'timestamp')::bigint <= v_now
           ELSE false
         END
   LIMIT 1
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'already_used');
  END IF;

  v_timestamp := CASE
    WHEN v_row.data->>'timestamp' ~ '^[0-9]{1,16}$'
    THEN (v_row.data->>'timestamp')::bigint
    ELSE -1
  END;
  v_row_min := CASE
    WHEN v_row.data->>'minTimer' ~ '^[0-9]{1,6}$'
    THEN GREATEST(60, LEAST((v_row.data->>'minTimer')::integer, 1800))
    ELSE v_min_timer
  END;
  v_row_timer := CASE
    WHEN v_row.data->>'timer' ~ '^[0-9]{1,6}$' THEN
      CASE
        WHEN (v_row.data->>'timer')::integer BETWEEN v_row_min + 1 AND 86400
        THEN (v_row.data->>'timer')::integer
        ELSE v_timer
      END
    ELSE v_timer
  END;
  v_elapsed := (v_now - v_timestamp) / 1000.0;

  IF v_elapsed < v_row_min THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', false,
      'error', 'too_fast',
      'waitSeconds', GREATEST(1, CEIL(v_row_min - v_elapsed)::integer)
    );
  END IF;
  IF v_elapsed > v_row_timer THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'expired');
  END IF;

  v_link := COALESCE(NULLIF(v_row.data->>'link', ''), NULLIF(v_row.data->>'megaLink', ''));
  IF v_link IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'no_link');
  END IF;

  UPDATE public.secure_sessions
     SET data = pg_catalog.jsonb_set(data, '{used}', 'true'::jsonb),
         updated_at = pg_catalog.now()
   WHERE id = v_row.id
     AND data->>'userId' = v_user_id::text
     AND data->>'fingerprint' = p_fingerprint
     AND data->>'version' = p_version
     AND data->'used' = 'false'::jsonb;
  GET DIAGNOSTICS v_burned = ROW_COUNT;
  IF v_burned <> 1 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'already_used');
  END IF;

  v_slug := v_row.data->>'modVersion';
  IF v_slug IS NOT NULL THEN
    UPDATE public.mod_overrides
       SET real_downloads = real_downloads + 1
     WHERE slug = v_slug;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'link', v_link,
    'encrypted', (v_row.data ? 'megaLink') AND NOT (v_row.data ? 'link')
  );
END;
$function$;

-- Disable direct token-based browser redemption. The handoff RPC is the only
-- authenticated browser redemption entry point; PUBLIC and anon remain denied.
REVOKE ALL ON FUNCTION public.create_secure_session(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_secure_session(text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.redeem_secure_session(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_secure_handoff(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_secure_handoff(text, text, text) TO authenticated;

COMMIT;
