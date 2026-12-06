-- Redeem codes with a spin wheel that extends a Royal Void license by a random number of hours.
-- Rules: the owner sets how many different keys can use a code; one key can use a code once;
-- a code deletes itself after its last use; the roll happens on the server only.
-- Extending does NOT bump session_version, so a player who is online keeps their session.

CREATE TABLE IF NOT EXISTS rv_v2.redeem_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9-]{6,32}$'),
  max_uses integer NOT NULL CHECK (max_uses BETWEEN 1 AND 100000),
  uses integer NOT NULL DEFAULT 0 CHECK (uses >= 0),
  expires_at timestamptz,
  outcomes jsonb NOT NULL DEFAULT '[
    {"tier":"none","weight":25,"min":0,"max":0},
    {"tier":"small","weight":35,"min":6,"max":12},
    {"tier":"medium","weight":25,"min":12,"max":24},
    {"tier":"big","weight":12,"min":24,"max":35},
    {"tier":"jackpot","weight":3,"min":36,"max":36}
  ]'::jsonb,
  note text CHECK (note IS NULL OR length(note) <= 200),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Kept after a code deletes itself, so "one key, one use" still holds if the same text is created again.
CREATE TABLE IF NOT EXISTS rv_v2.redeem_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code text NOT NULL,
  license_id uuid NOT NULL,
  tier text NOT NULL,
  hours integer NOT NULL CHECK (hours >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code, license_id)
);
CREATE INDEX IF NOT EXISTS redeem_log_created_idx ON rv_v2.redeem_log (created_at DESC);

-- Wrong-code attempts per key, so a code cannot be guessed (10 wrong tries per hour per key).
CREATE TABLE IF NOT EXISTS rv_v2.redeem_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  license_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS redeem_attempts_idx ON rv_v2.redeem_attempts (license_id, created_at DESC);

ALTER TABLE rv_v2.redeem_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_v2.redeem_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_v2.redeem_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_v2.redeem_codes, rv_v2.redeem_log, rv_v2.redeem_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON rv_v2.redeem_codes, rv_v2.redeem_log, rv_v2.redeem_attempts TO service_role;

-- Server-only: called by the royal-void-v2 Worker after it verified the device proof and rolled p_roll/p_pick.
CREATE OR REPLACE FUNCTION public.rv2_redeem_code(
  p_license_id uuid, p_key text, p_key_hmac text, p_thumbprint text,
  p_code text, p_roll double precision, p_pick double precision
) RETURNS TABLE(status text, tier text, hours integer, license_expiry bigint, uses_left integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE
  v_license rv_v2.licenses%ROWTYPE;
  v_code rv_v2.redeem_codes%ROWTYPE;
  v_data jsonb;
  v_now bigint := floor(extract(epoch FROM now()))::bigint;
  v_total numeric := 0;
  v_target numeric;
  v_acc numeric := 0;
  v_out jsonb;
  v_pick jsonb;
  v_tier text;
  v_hours integer := 0;
  v_expiry bigint;
  v_dur integer;
  v_left integer;
BEGIN
  IF p_key IS NULL OR p_key !~ '^(DG|VIP|DGVIP)-[A-Z0-9]{6,16}$'
     OR p_key_hmac IS NULL OR p_key_hmac !~ '^[0-9a-f]{64}$'
     OR p_thumbprint IS NULL OR p_thumbprint !~ '^[0-9a-f]{64}$'
     OR p_code IS NULL OR p_code !~ '^[A-Z0-9-]{6,32}$'
     OR p_roll IS NULL OR p_roll < 0 OR p_roll >= 1
     OR p_pick IS NULL OR p_pick < 0 OR p_pick >= 1 THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;

  SELECT * INTO v_license FROM rv_v2.licenses l
   WHERE l.id = p_license_id AND l.key_hmac = p_key_hmac AND l.status = 'active'
     AND (l.expires_at IS NULL OR l.expires_at > now())
     AND EXISTS (SELECT 1 FROM rv_v2.license_devices d
                  WHERE d.license_id = l.id AND d.revoked_at IS NULL AND d.device_thumbprint = p_thumbprint)
     AND NOT EXISTS (SELECT 1 FROM rv_v2.device_bans b
                      WHERE b.device_thumbprint = p_thumbprint AND b.unbanned_at IS NULL)
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'license'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;
  -- A lifetime key has nothing to extend. The code is not used up.
  IF v_license.expires_at IS NULL AND v_license.duration_seconds IS NULL THEN
    RETURN QUERY SELECT 'lifetime'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;

  DELETE FROM rv_v2.redeem_codes c WHERE c.expires_at IS NOT NULL AND c.expires_at <= now();
  DELETE FROM rv_v2.redeem_attempts a WHERE a.created_at < now() - interval '1 day';
  IF (SELECT count(*) FROM rv_v2.redeem_attempts a
       WHERE a.license_id = v_license.id AND a.created_at > now() - interval '1 hour') >= 10 THEN
    RETURN QUERY SELECT 'rate'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;
  SELECT * INTO v_code FROM rv_v2.redeem_codes c WHERE c.code = p_code FOR UPDATE;
  IF NOT FOUND OR v_code.uses >= v_code.max_uses THEN
    INSERT INTO rv_v2.redeem_attempts(license_id) VALUES (v_license.id);
    RETURN QUERY SELECT 'invalid'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM rv_v2.redeem_log r WHERE r.code = p_code AND r.license_id = v_license.id) THEN
    RETURN QUERY SELECT 'used'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;

  FOR v_out IN SELECT * FROM jsonb_array_elements(v_code.outcomes) LOOP
    v_total := v_total + (v_out->>'weight')::numeric;
  END LOOP;
  IF v_total <= 0 THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text, 0, NULL::bigint, NULL::integer; RETURN;
  END IF;
  v_target := p_roll * v_total;
  FOR v_out IN SELECT * FROM jsonb_array_elements(v_code.outcomes) LOOP
    v_acc := v_acc + (v_out->>'weight')::numeric;
    IF v_target < v_acc THEN v_pick := v_out; EXIT; END IF;
  END LOOP;
  IF v_pick IS NULL THEN v_pick := (v_code.outcomes->-1); END IF;
  v_tier := v_pick->>'tier';
  v_hours := (v_pick->>'min')::integer
           + floor(p_pick * (((v_pick->>'max')::integer - (v_pick->>'min')::integer) + 1))::integer;

  INSERT INTO rv_v2.redeem_log(code, license_id, tier, hours) VALUES (p_code, v_license.id, v_tier, v_hours);
  v_left := v_code.max_uses - (v_code.uses + 1);
  IF v_left <= 0 THEN
    DELETE FROM rv_v2.redeem_codes c WHERE c.id = v_code.id;      -- all uses done: the code deletes itself
    v_left := 0;
  ELSE
    UPDATE rv_v2.redeem_codes c SET uses = c.uses + 1 WHERE c.id = v_code.id;
  END IF;

  v_expiry := CASE WHEN v_license.expires_at IS NULL THEN NULL
                   ELSE floor(extract(epoch FROM v_license.expires_at))::bigint END;
  IF v_hours > 0 THEN
    v_dur := LEAST(87600 * 3600, COALESCE(v_license.duration_seconds, 0) + v_hours * 3600);
    IF v_expiry IS NOT NULL THEN
      v_expiry := GREATEST(v_now, v_expiry) + v_hours * 3600;
      UPDATE rv_v2.licenses l SET expires_at = to_timestamp(v_expiry), duration_seconds = v_dur, updated_at = now()
       WHERE l.id = v_license.id;                                  -- session_version is NOT changed
    ELSE
      UPDATE rv_v2.licenses l SET duration_seconds = v_dur, updated_at = now() WHERE l.id = v_license.id;
    END IF;
    -- The older login check reads valid_keys, so it must see the same expiry.
    SELECT k.data INTO v_data FROM public.valid_keys k WHERE k.id = p_key FOR UPDATE;
    IF FOUND THEN
      UPDATE public.valid_keys k SET data = v_data || jsonb_build_object(
        'durationHours', COALESCE((v_data->>'durationHours')::integer, 0) + v_hours,
        'expiry', COALESCE(v_expiry, (v_data->>'expiry')::bigint, 0)
      ) WHERE k.id = p_key;
    END IF;
  END IF;

  INSERT INTO rv_v2.admin_audit(actor_id, action, license_id, device_thumbprint, detail)
  VALUES ('redeem', 'redeem_code', v_license.id, p_thumbprint,
          jsonb_build_object('code', p_code, 'tier', v_tier, 'hours', v_hours));
  RETURN QUERY SELECT CASE WHEN v_hours > 0 THEN 'won' ELSE 'none' END, v_tier, v_hours, v_expiry, v_left;
END;
$function$;
REVOKE ALL ON FUNCTION public.rv2_redeem_code(uuid,text,text,text,text,double precision,double precision) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rv2_redeem_code(uuid,text,text,text,text,double precision,double precision) TO service_role;

-- Owner tools for the website admin page. Each one checks dg_is_owner().
CREATE OR REPLACE FUNCTION public.owner_redeem_codes_list()
RETURNS TABLE(id uuid, code text, max_uses integer, uses integer, uses_left integer,
              expires_at timestamptz, note text, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF NOT public.dg_is_owner() THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE = '42501'; END IF;
  DELETE FROM rv_v2.redeem_codes c WHERE c.expires_at IS NOT NULL AND c.expires_at <= now();
  RETURN QUERY SELECT c.id, c.code, c.max_uses, c.uses, c.max_uses - c.uses, c.expires_at, c.note, c.created_at
                 FROM rv_v2.redeem_codes c ORDER BY c.created_at DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.owner_redeem_code_create(
  p_code text, p_max_uses integer, p_expires_at timestamptz, p_note text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE v_code text := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF NOT public.dg_is_owner() THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE = '42501'; END IF;
  IF p_max_uses IS NULL OR p_max_uses < 1 OR p_max_uses > 100000 THEN
    RAISE EXCEPTION 'Max uses must be between 1 and 100000' USING ERRCODE = '22023';
  END IF;
  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN
    RAISE EXCEPTION 'Expiry must be in the future' USING ERRCODE = '22023';
  END IF;
  IF v_code = '' THEN v_code := 'RV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)); END IF;
  IF v_code !~ '^[A-Z0-9-]{6,32}$' THEN
    RAISE EXCEPTION 'Use 6 to 32 letters, numbers or dashes' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM rv_v2.redeem_log r WHERE r.code = v_code) THEN
    RAISE EXCEPTION 'This code text was used before. Pick a new one.' USING ERRCODE = '23505';
  END IF;
  INSERT INTO rv_v2.redeem_codes(code, max_uses, expires_at, note, created_by)
  VALUES (v_code, p_max_uses, p_expires_at, nullif(btrim(coalesce(p_note, '')), ''), auth.uid());
  RETURN v_code;
END;
$function$;

CREATE OR REPLACE FUNCTION public.owner_redeem_code_delete(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF NOT public.dg_is_owner() THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE = '42501'; END IF;
  DELETE FROM rv_v2.redeem_codes c WHERE c.id = p_id;
  RETURN FOUND;
END;
$function$;

CREATE OR REPLACE FUNCTION public.owner_redeem_log(p_limit integer DEFAULT 100)
RETURNS TABLE(code text, license_ref text, tier text, hours integer, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF NOT public.dg_is_owner() THEN RAISE EXCEPTION 'Owner access required' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.code, substr(r.license_id::text, 1, 8), r.tier, r.hours, r.created_at
                 FROM rv_v2.redeem_log r ORDER BY r.created_at DESC LIMIT least(greatest(coalesce(p_limit, 100), 1), 500);
END;
$function$;

REVOKE ALL ON FUNCTION public.owner_redeem_codes_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owner_redeem_code_create(text,integer,timestamptz,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owner_redeem_code_delete(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owner_redeem_log(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_redeem_codes_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_redeem_code_create(text,integer,timestamptz,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_redeem_code_delete(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_redeem_log(integer) TO authenticated;
