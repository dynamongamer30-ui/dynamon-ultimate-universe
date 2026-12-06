import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migrationPath = new URL(
  "../supabase/migrations/20261206113300_server_side_secure_unlock_handoff.sql",
  import.meta.url,
);
const migrationSql = await readFile(migrationPath, "utf8");
const rateLimitMigrationPath = new URL(
  "../supabase/migrations/20261206121500_atomic_secure_handoff_rate_limits.sql",
  import.meta.url,
);
const rateLimitMigrationSql = await readFile(rateLimitMigrationPath, "utf8");
const db = new PGlite();
const userA = "11111111-1111-4111-8111-111111111111";
const userB = "22222222-2222-4222-8222-222222222222";
const fingerprint = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const version = "1.13.64";
const mockCiphertext = "MOCK-CIPHERTEXT-NOT-A-REAL-DOWNLOAD-LINK";

async function setUser(userId) {
  await db.query("SELECT pg_catalog.set_config('request.jwt.claim.sub', $1, false)", [userId]);
}

async function createPass(slug = "example-mod", requestedVersion = version, fp = fingerprint) {
  const { rows } = await db.query("SELECT public.create_secure_session($1, $2, $3) AS result", [
    slug,
    fp,
    requestedVersion,
  ]);
  return rows[0].result;
}

async function redeem({ fp = fingerprint, requestedVersion = version, slug = null } = {}) {
  const { rows } = await db.query("SELECT public.redeem_secure_handoff($1, $2, $3) AS result", [
    fp,
    requestedVersion,
    slug,
  ]);
  return rows[0].result;
}

async function sessionRows() {
  const { rows } = await db.query(
    "SELECT id, data->>'used' AS used, data->>'timestamp' AS timestamp_ms FROM public.secure_sessions ORDER BY id LIMIT 10",
  );
  return rows;
}

async function moveSessionBack(slug, milliseconds) {
  const { rows } = await db.query(
    "SELECT data->>'timestamp' AS timestamp_ms FROM public.secure_sessions WHERE data->>'modVersion' = $1 LIMIT 1",
    [slug],
  );
  assert.equal(rows.length, 1, "expected one local mock session");
  const timestamp = Number(rows[0].timestamp_ms) - milliseconds;
  await db.query(
    "UPDATE public.secure_sessions SET data = pg_catalog.jsonb_set(data, '{timestamp}', pg_catalog.to_jsonb($2::bigint)) WHERE data->>'modVersion' = $1",
    [slug, timestamp],
  );
}

before(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $$ SELECT NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid $$;

    CREATE TABLE public.secure_sessions (
      id text PRIMARY KEY,
      data jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.app_config (
      id text PRIMARY KEY,
      data jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.mod_overrides (
      slug text PRIMARY KEY,
      version text,
      mega_enc text,
      real_downloads integer NOT NULL DEFAULT 0
    );
    CREATE FUNCTION public.redeem_secure_session(text, text, text DEFAULT NULL)
      RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"ok":false,"error":"mock_only"}'::jsonb $$;
    INSERT INTO public.app_config(id, data)
      VALUES ('Security', '{"timer":1200,"minTimer":45}'::jsonb);
    INSERT INTO public.mod_overrides(slug, version, mega_enc, real_downloads)
      VALUES ('example-mod', '1.13.64', 'MOCK-CIPHERTEXT-NOT-A-REAL-DOWNLOAD-LINK', 0);
    INSERT INTO public.mod_overrides(slug, version, mega_enc, real_downloads)
      VALUES ('other-mod', '1.13.64', 'MOCK-OTHER-CIPHERTEXT', 0);
  `);
  await db.exec(migrationSql);
  await db.exec(rateLimitMigrationSql);
});

beforeEach(async () => {
  await db.exec(`
    TRUNCATE public.secure_sessions;
    TRUNCATE public.secure_handoff_rate_limits;
    UPDATE public.app_config
       SET data = '{"timer":1200,"minTimer":60}'::jsonb
     WHERE id = 'Security';
    UPDATE public.mod_overrides SET real_downloads = 0;
  `);
  await setUser(userA);
});

test("the creator returns no token and a second same-profile tab resolves the server pass", async () => {
  const created = await createPass();
  assert.deepEqual(Object.keys(created).sort(), ["ok", "waitSeconds"]);
  assert.equal(created.ok, true);
  assert.equal(created.waitSeconds, 60);

  // The new tab shares only the first-party fingerprint and auth identity.
  // It does not receive a token from the creating tab.
  const result = await redeem({ slug: "example-mod" });
  assert.equal(result.ok, false);
  assert.equal(result.error, "too_fast");
  assert.equal(result.waitSeconds, 60);
  assert.equal((await sessionRows())[0].used, "false");
});

test("the server enforces a 60-second floor even if an owner setting is lower", async () => {
  await db.query(
    "UPDATE public.app_config SET data = '{\"timer\":1200,\"minTimer\":20}'::jsonb WHERE id = 'Security'",
  );
  const created = await createPass();
  assert.equal(created.ok, true);
  assert.equal(created.waitSeconds, 60);
});

test("a second mod pass for the same browser/version is blocked while the first is pending", async () => {
  const first = await createPass("example-mod");
  assert.equal(first.ok, true);

  const second = await createPass("other-mod");
  assert.equal(second.ok, false);
  assert.equal(second.error, "ambiguous_session");
  assert.equal((await sessionRows()).length, 1);
});

test("creation is capped at 8 attempts per hour across fingerprints for one account", async () => {
  for (let i = 0; i < 8; i += 1) {
    const result = await createPass("example-mod", version, `profile-${i}`);
    assert.equal(result.ok, true);
  }

  const blocked = await createPass("example-mod", version, "profile-8");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "rate_limited");
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 3600);

  const { rows } = await db.query(
    "SELECT pg_catalog.cardinality(request_times) AS request_count FROM public.secure_handoff_rate_limits WHERE user_id = $1 AND operation = 'create' LIMIT 1",
    [userA],
  );
  assert.equal(rows[0].request_count, 8);

  await setUser(userB);
  assert.equal((await createPass()).ok, true, "the limit is isolated to the signed-in account");
});

test("redemption is capped at 60 attempts per hour per account, even across profiles", async () => {
  for (let i = 0; i < 60; i += 1) {
    const result = await redeem({
      fp: `unmatched-profile-${i}`,
      requestedVersion: `1.13.${i}`,
    });
    assert.equal(result.error, "not_found");
  }

  const blocked = await redeem({ fp: "another-profile", requestedVersion: "1.13.99" });
  assert.equal(blocked.error, "rate_limited");
  assert.ok(blocked.retryAfter > 0 && blocked.retryAfter <= 3600);
});

test("attempts expire from the sliding one-hour window and the lock is account-scoped", async () => {
  await createPass();
  await db.query(
    "UPDATE public.secure_handoff_rate_limits SET request_times = ARRAY(SELECT attempted_at - interval '61 minutes' FROM pg_catalog.unnest(request_times) AS event(attempted_at)) WHERE user_id = $1 AND operation = 'create'",
    [userA],
  );
  assert.equal((await createPass("example-mod", version, "new-profile")).ok, true);

  const { rows } = await db.query(
    "SELECT pg_catalog.pg_get_functiondef('public.consume_secure_handoff_rate_limit(text)'::regprocedure) AS definition LIMIT 1",
  );
  assert.match(rows[0].definition, /pg_advisory_xact_lock/);
});

test("waiting past 60 seconds alone does nothing; opening the URL after the wait redeems once", async () => {
  await createPass();
  await moveSessionBack("example-mod", 61_000);
  assert.equal(
    (await sessionRows())[0].used,
    "false",
    "no redemption occurs without an RPC request",
  );

  const openedUnlockUrl = await redeem({ slug: "example-mod" });
  assert.equal(openedUnlockUrl.ok, true);
  assert.equal(openedUnlockUrl.link, mockCiphertext);
  assert.equal(openedUnlockUrl.encrypted, true);
  assert.equal((await sessionRows())[0].used, "true");

  const replay = await redeem({ slug: "example-mod" });
  assert.equal(replay.ok, false);
  assert.equal(replay.error, "already_used");
  const { rows } = await db.query(
    "SELECT real_downloads FROM public.mod_overrides WHERE slug = 'example-mod' LIMIT 1",
  );
  assert.equal(rows[0].real_downloads, 1, "the download counter increments exactly once");
});

test("wrong profile, account, version, or slug cannot redeem", async () => {
  await createPass();
  assert.equal(
    (await redeem({ fp: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", slug: "example-mod" })).error,
    "not_found",
  );
  assert.equal(
    (await redeem({ requestedVersion: "9.9.9", slug: "example-mod" })).error,
    "not_found",
  );
  assert.equal((await redeem({ slug: "other-mod" })).error, "not_found");

  await setUser(userB);
  assert.equal((await redeem({ slug: "example-mod" })).error, "not_found");
  assert.equal((await sessionRows())[0].used, "false");
});

test("an expired pending pass returns expired and remains unconsumed", async () => {
  await createPass();
  await moveSessionBack("example-mod", 1_201_000);
  const result = await redeem({ slug: "example-mod" });
  assert.equal(result.error, "expired");
  assert.equal((await sessionRows())[0].used, "false");
});

test("missing and malformed version/slug inputs are rejected without consuming a pass", async () => {
  await createPass();
  assert.equal(
    (await redeem({ requestedVersion: null, slug: "example-mod" })).error,
    "invalid_version",
  );
  assert.equal(
    (await redeem({ requestedVersion: "bad version", slug: "example-mod" })).error,
    "invalid_version",
  );
  assert.equal((await redeem({ slug: "../bad" })).error, "invalid_slug");
  assert.equal((await sessionRows())[0].used, "false");
});

test("version-only lookup refuses ambiguous matching pending passes instead of picking one", async () => {
  await createPass("example-mod");
  // Simulate a legacy second pass created before version-only collision checks.
  await db.exec(`
    INSERT INTO public.secure_sessions(id, data)
    SELECT
      'legacy-duplicate-pass',
      pg_catalog.jsonb_set(data, '{modVersion}', '"other-mod"'::jsonb, true)
    FROM public.secure_sessions
    WHERE data->>'modVersion' = 'example-mod'
  `);
  const result = await redeem();
  assert.equal(result.error, "ambiguous_session");
  assert.equal(
    (await sessionRows()).every((row) => row.used === "false"),
    true,
  );
});

test("the frontend does not persist or transmit pass tokens and has no wait-expiry auto-redeem loop", async () => {
  const [modPage, unlockPage] = await Promise.all([
    readFile(new URL("../src/routes/mods.$slug.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/routes/unlock.tsx", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(modPage, /sessionStorage\.setItem\(["']dg_token/);
  assert.doesNotMatch(modPage, /search:\s*\{[^}]*token/i);
  assert.match(modPage, /p_version:\s*version/);
  assert.match(modPage, /retryAfter/);
  assert.match(modPage, /download-start limit/);
  assert.doesNotMatch(modPage, /Open or reopen unlock page/);
  assert.match(modPage, /\{!followUrl && \(\s*<a\s+href=\{`\/unlock\?v=/);
  assert.match(modPage, /use the version URL it gives you at the end/);
  assert.match(unlockPage, /redeem_secure_handoff/);
  assert.match(unlockPage, /case "rate_limited"/);
  assert.match(unlockPage, /retryAfter/);
  assert.doesNotMatch(unlockPage, /redeem_secure_session/);
  assert.doesNotMatch(unlockPage, /while\s*\(Date\.now\(\)/);
  assert.match(unlockPage, /sessionStorage\.removeItem\("dg_token"\)/);
});

test("only authenticated users can create or redeem; direct token redemption is revoked", async () => {
  const { rows } = await db.query(`
    SELECT
      pg_catalog.has_function_privilege('authenticated', 'public.create_secure_session(text,text,text)', 'EXECUTE') AS can_create,
      pg_catalog.has_function_privilege('authenticated', 'public.redeem_secure_handoff(text,text,text)', 'EXECUTE') AS can_handoff,
      pg_catalog.has_function_privilege('anon', 'public.create_secure_session(text,text,text)', 'EXECUTE') AS anon_can_create,
      pg_catalog.has_function_privilege('anon', 'public.redeem_secure_handoff(text,text,text)', 'EXECUTE') AS anon_can_handoff,
      pg_catalog.has_function_privilege('authenticated', 'public.redeem_secure_session(text,text,text)', 'EXECUTE') AS can_redeem_token,
      pg_catalog.has_function_privilege('authenticated', 'public.create_secure_session_internal(text,text,text)', 'EXECUTE') AS can_call_internal_create,
      pg_catalog.has_function_privilege('authenticated', 'public.redeem_secure_handoff_internal(text,text,text)', 'EXECUTE') AS can_call_internal_handoff,
      pg_catalog.has_function_privilege('authenticated', 'public.consume_secure_handoff_rate_limit(text)', 'EXECUTE') AS can_call_limiter
  `);
  assert.deepEqual(rows[0], {
    can_create: true,
    can_handoff: true,
    anon_can_create: false,
    anon_can_handoff: false,
    can_redeem_token: false,
    can_call_internal_create: false,
    can_call_internal_handoff: false,
    can_call_limiter: false,
  });
});

after(async () => {
  await db.close();
});
