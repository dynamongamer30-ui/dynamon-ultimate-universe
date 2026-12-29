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
const reconcileMigrationPath = new URL(
  "../supabase/migrations/20261208172000_reconcile_token_handoff_contract.sql",
  import.meta.url,
);
const reconcileMigrationSql = await readFile(reconcileMigrationPath, "utf8");
const publicOverridesViewPath = new URL(
  "../supabase/migrations/20261209061938_public_mod_overrides_safe_table.sql",
  import.meta.url,
);
const publicOverridesViewSql = await readFile(publicOverridesViewPath, "utf8");
const privateOverridesPath = new URL(
  "../supabase/migrations/20261209062258_restrict_mod_overrides_direct_reads.sql",
  import.meta.url,
);
const privateOverridesSql = await readFile(privateOverridesPath, "utf8");
const publicOverridesTableMigrationPath = new URL(
  "../supabase/migrations/20261209062559_replace_public_mod_overrides_view_with_table.sql",
  import.meta.url,
);
const publicOverridesTableMigrationSql = await readFile(publicOverridesTableMigrationPath, "utf8");
const privateTriggerMigrationPath = new URL(
  "../supabase/migrations/20261209063052_move_mod_override_sync_to_private_schema.sql",
  import.meta.url,
);
const privateTriggerMigrationSql = await readFile(privateTriggerMigrationPath, "utf8");
const zeroWaitMigrationPath = new URL(
  "../supabase/migrations/20261209120000_allow_zero_second_secure_download_wait.sql",
  import.meta.url,
);
const zeroWaitMigrationSql = await readFile(zeroWaitMigrationPath, "utf8");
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

// Redeems by the opaque per-session token returned from createPass — this is
// the contract the real client (mods.$slug.tsx / unlock.tsx) actually uses.
async function redeem({ token, requestedVersion = version, slug = null } = {}) {
  const { rows } = await db.query("SELECT public.redeem_secure_handoff($1, $2, $3) AS result", [
    token ?? null,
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
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS 'SELECT NULLIF(pg_catalog.current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    CREATE FUNCTION public.dg_is_owner() RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER
      AS 'SELECT auth.uid() = ''11111111-1111-4111-8111-111111111111''::uuid';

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
      hidden boolean NOT NULL DEFAULT false,
      featured boolean NOT NULL DEFAULT false,
      name text,
      tagline text,
      description text,
      version text,
      size text,
      updated_date text,
      youtube_id text,
      features jsonb,
      changelog jsonb,
      downloads_boost integer NOT NULL DEFAULT 0,
      likes_boost integer NOT NULL DEFAULT 0,
      rating numeric,
      download_url text,
      updated_at timestamptz NOT NULL DEFAULT now(),
      rating_count integer,
      downloads_absolute integer,
      likes_absolute integer,
      follow_enc text,
      mega_enc text,
      real_downloads integer NOT NULL DEFAULT 0,
      seed_rating_points numeric,
      seed_rating_count integer,
      seed_review_likes integer
    );
    CREATE FUNCTION public.redeem_secure_session(text, text, text DEFAULT NULL)
      RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"ok":false,"error":"mock_only"}'::jsonb $$;
    INSERT INTO public.app_config(id, data)
      VALUES ('Security', '{"timer":1200,"minTimer":45}'::jsonb);
    INSERT INTO public.mod_overrides(slug, version, mega_enc, real_downloads)
      VALUES ('example-mod', '1.13.64', 'MOCK-CIPHERTEXT-NOT-A-REAL-DOWNLOAD-LINK', 0);
    INSERT INTO public.mod_overrides(slug, version, mega_enc, real_downloads)
      VALUES
        ('other-mod', '1.13.64', 'MOCK-OTHER-CIPHERTEXT', 0),
        ('third-mod', '1.13.64', 'MOCK-THIRD-CIPHERTEXT', 0);
    INSERT INTO public.mod_overrides(slug, version, download_url, real_downloads)
      VALUES ('plain-url-mod', '1.13.64', 'https://example.com/plain-build.apk', 0);
  `);
  await db.exec(migrationSql);
  await db.exec(rateLimitMigrationSql);
  await db.exec(reconcileMigrationSql);
  await db.exec(publicOverridesViewSql);
  await db.exec(privateOverridesSql);
  // PGlite does not implement PostgreSQL DO blocks. The clean test schema
  // already has the safe table from the base migration, so execute the
  // compatibility migration body without its production-only conditional
  // DROP VIEW block.
  const publicOverridesTableMigrationForPglite = publicOverridesTableMigrationSql.replace(
    /^DO \$\$[\s\S]*?\$\$;\s*/,
    "",
  );
  await db.exec(publicOverridesTableMigrationForPglite);
  await db.exec(privateTriggerMigrationSql);
  await db.exec(zeroWaitMigrationSql);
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

test("public mod overrides table exposes availability but not raw download destinations", async () => {
  const { rows: relation } = await db.query(
    "SELECT relkind FROM pg_catalog.pg_class WHERE oid = 'public.public_mod_overrides'::regclass",
  );
  assert.equal(relation[0].relkind, "r");
  const { rows: columns } = await db.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'public_mod_overrides'",
  );
  const names = columns.map((row) => row.column_name);
  assert.equal(names.includes("mega_enc"), false);
  assert.equal(names.includes("download_url"), false);
  const { rows } = await db.query(
    "SELECT has_download, follow_enc FROM public.public_mod_overrides WHERE slug = 'example-mod'",
  );
  assert.equal(rows[0].has_download, true);
  assert.equal(rows[0].follow_enc, null);
});

test("public metadata stays synchronized without exposing download ciphertext", async () => {
  await db.query("UPDATE public.mod_overrides SET mega_enc = NULL, download_url = NULL WHERE slug = 'example-mod'");
  const { rows: unavailable } = await db.query("SELECT has_download FROM public.public_mod_overrides WHERE slug = 'example-mod'");
  assert.equal(unavailable[0].has_download, false);
  await db.query("UPDATE public.mod_overrides SET mega_enc = $1 WHERE slug = 'example-mod'", [mockCiphertext]);
  const { rows: available } = await db.query("SELECT has_download FROM public.public_mod_overrides WHERE slug = 'example-mod'");
  assert.equal(available[0].has_download, true);
  const { rows: acl } = await db.query("SELECT has_function_privilege('anon', 'secure_internal.sync_public_mod_overrides()', 'EXECUTE') AS anon_exec, has_function_privilege('authenticated', 'secure_internal.sync_public_mod_overrides()', 'EXECUTE') AS authenticated_exec");
  assert.equal(acl[0].anon_exec, false);
  assert.equal(acl[0].authenticated_exec, false);
});

test("anonymous users see only the safe table; raw download fields are owner-only", async () => {
  await setUser(userB);
  await db.exec("SET ROLE anon");
  const { rows: publicRows } = await db.query(
    "SELECT has_download FROM public.public_mod_overrides WHERE slug = 'example-mod'",
  );
  assert.equal(publicRows[0].has_download, true);
  await assert.rejects(
    db.query("SELECT mega_enc FROM public.mod_overrides WHERE slug = 'example-mod'"),
  );
  await db.exec("RESET ROLE");

  await setUser(userB);
  await db.exec("SET ROLE authenticated");
  const { rows: nonOwnerRows } = await db.query(
    "SELECT mega_enc FROM public.mod_overrides WHERE slug = 'example-mod'",
  );
  assert.equal(nonOwnerRows.length, 0);
  await db.exec("RESET ROLE");

  await setUser(userA);
  await db.exec("SET ROLE authenticated");
  const { rows: ownerRows } = await db.query(
    "SELECT mega_enc FROM public.mod_overrides WHERE slug = 'example-mod'",
  );
  assert.equal(ownerRows.length, 1);
  assert.equal(ownerRows[0].mega_enc, mockCiphertext);
  await db.exec("RESET ROLE");
});

test("create returns a token identifying the inserted session row", async () => {
  const created = await createPass();
  assert.deepEqual(Object.keys(created).sort(), ["ok", "token", "waitSeconds"]);
  assert.equal(created.ok, true);
  assert.equal(created.waitSeconds, 60);
  assert.equal(typeof created.token, "string");
  assert.ok(created.token.length > 0);

  const rows = await sessionRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, created.token, "the returned token is the session row's own id");
});

test("retrying a pending create recovers the same token instead of creating an ambiguous pass", async () => {
  const first = await createPass();
  const second = await createPass();
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.token, first.token, "the pending pass is recovered, not duplicated");
  assert.equal((await sessionRows()).length, 1);
});

test("redeeming before the minimum wait returns too_fast and does not consume the token", async () => {
  const created = await createPass();
  const result = await redeem({ token: created.token, slug: "example-mod" });
  assert.equal(result.ok, false);
  assert.equal(result.error, "too_fast");
  assert.equal(result.waitSeconds, 60);
  assert.equal((await sessionRows())[0].used, "false");
});

test("the server honors an owner-configured minimum below the former 60-second floor", async () => {
  await db.query(
    "UPDATE public.app_config SET data = '{\"timer\":1200,\"minTimer\":20}'::jsonb WHERE id = 'Security'",
  );
  const created = await createPass();
  assert.equal(created.ok, true);
  assert.equal(created.waitSeconds, 20);
  const early = await redeem({ token: created.token, slug: "example-mod" });
  assert.equal(early.error, "too_fast");
  assert.equal(early.waitSeconds, 20);
});

test("a zero-second owner setting permits immediate one-time redemption", async () => {
  await db.query(
    "UPDATE public.app_config SET data = '{\"timer\":1200,\"minTimer\":0}'::jsonb WHERE id = 'Security'",
  );
  const created = await createPass();
  assert.equal(created.ok, true);
  assert.equal(created.waitSeconds, 0);
  const result = await redeem({ token: created.token, slug: "example-mod" });
  assert.equal(result.ok, true);
  assert.equal(result.link, mockCiphertext);
  assert.equal((await sessionRows())[0].used, "true");
});

test("a second mod pass for the same browser/version is blocked while the first is pending", async () => {
  const first = await createPass("example-mod");
  assert.equal(first.ok, true);

  const second = await createPass("other-mod");
  assert.equal(second.ok, false);
  assert.equal(second.error, "ambiguous_session");
  assert.equal((await sessionRows()).length, 1);
});

test("a mod configured only with download_url can still be delivered (validated, credential-free http/https only)", async () => {
  const created = await createPass("plain-url-mod");
  assert.equal(created.ok, true);
  await moveSessionBack("plain-url-mod", 61_000);
  const result = await redeem({ token: created.token, slug: "plain-url-mod" });
  assert.equal(result.ok, true);
  assert.equal(result.link, "https://example.com/plain-build.apk");
  assert.equal(result.encrypted, false, "a plain download_url is never marked encrypted");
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

test("redemption is capped at 60 attempts per hour per account, even across unknown tokens", async () => {
  for (let i = 0; i < 60; i += 1) {
    const result = await redeem({
      token: `nonexistent-token-${i}`,
      requestedVersion: `1.13.${i}`,
    });
    assert.equal(result.error, "not_found");
  }

  const blocked = await redeem({ token: "another-nonexistent-token", requestedVersion: "1.13.99" });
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

test("waiting past 60 seconds alone does nothing; redeeming the token after the wait redeems once", async () => {
  const created = await createPass();
  await moveSessionBack("example-mod", 61_000);
  assert.equal(
    (await sessionRows())[0].used,
    "false",
    "no redemption occurs without an RPC request",
  );

  const openedUnlockUrl = await redeem({ token: created.token, slug: "example-mod" });
  assert.equal(openedUnlockUrl.ok, true);
  assert.equal(openedUnlockUrl.link, mockCiphertext);
  assert.equal(openedUnlockUrl.encrypted, true);
  assert.equal((await sessionRows())[0].used, "true");

  const replay = await redeem({ token: created.token, slug: "example-mod" });
  assert.equal(replay.ok, false);
  assert.equal(replay.error, "already_used");
  const { rows } = await db.query(
    "SELECT real_downloads FROM public.mod_overrides WHERE slug = 'example-mod' LIMIT 1",
  );
  assert.equal(rows[0].real_downloads, 1, "the download counter increments exactly once");
});

test("a wrong/unknown token cannot redeem", async () => {
  await createPass();
  await moveSessionBack("example-mod", 61_000);
  assert.equal(
    (await redeem({ token: "11111111-1111-4111-8111-999999999999", slug: "example-mod" })).error,
    "not_found",
  );
  assert.equal((await sessionRows())[0].used, "false");
});

test("a correct token still rejects a mismatched account, version, or slug without consuming it", async () => {
  const created = await createPass();
  await moveSessionBack("example-mod", 61_000);

  assert.equal(
    (await redeem({ token: created.token, requestedVersion: "9.9.9", slug: "example-mod" })).error,
    "version_mismatch",
  );
  assert.equal(
    (await redeem({ token: created.token, slug: "other-mod" })).error,
    "invalid_slug",
  );

  await setUser(userB);
  assert.equal((await redeem({ token: created.token, slug: "example-mod" })).error, "account_mismatch");

  await setUser(userA);
  assert.equal((await sessionRows())[0].used, "false");
});

test("an expired pending pass returns expired and remains unconsumed", async () => {
  const created = await createPass();
  await moveSessionBack("example-mod", 1_201_000);
  const result = await redeem({ token: created.token, slug: "example-mod" });
  assert.equal(result.error, "expired");
  assert.equal((await sessionRows())[0].used, "false");
});

test("missing or malformed token/version/slug inputs are rejected without consuming a pass", async () => {
  const created = await createPass();
  await moveSessionBack("example-mod", 61_000);
  assert.equal((await redeem({ token: null, slug: "example-mod" })).error, "invalid_token");
  assert.equal(
    (await redeem({ token: created.token, requestedVersion: null, slug: "example-mod" })).error,
    "invalid_version",
  );
  assert.equal(
    (await redeem({ token: created.token, requestedVersion: "bad version", slug: "example-mod" }))
      .error,
    "invalid_version",
  );
  assert.equal((await redeem({ token: created.token, slug: "../bad" })).error, "invalid_slug");
  assert.equal((await sessionRows())[0].used, "false");
});

test("version-only create still refuses ambiguous matching pending passes instead of picking one", async () => {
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
  const result = await createPass("third-mod");
  assert.equal(result.error, "ambiguous_session");
  assert.equal(
    (await sessionRows()).every((row) => row.used === "false"),
    true,
  );
});

test("the follow gate requires and threads the create response's token through the first-party unlock URL", async () => {
  const [modPage, unlockPage, rootPage, serverPage, adminPage, settingsHook] = await Promise.all([
    readFile(new URL("../src/routes/mods.$slug.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/routes/unlock.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/routes/__root.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/server.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/routes/admin-control.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/hooks/useSiteSettings.tsx", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(modPage, /sessionStorage\.setItem\(["']dg_token/);
  assert.match(modPage, /p_version:\s*version/);
  assert.match(modPage, /retryAfter/);
  assert.match(modPage, /download-start limit/);
  assert.match(modPage, /if \(!res\.token\)/, "create response without a token is treated as an error");
  // External steps must finish at the configured destination; do not expose
  // a separate button that lets a user bypass the shortener chain.
  assert.doesNotMatch(modPage, /I finished — open secure download/);
  assert.doesNotMatch(modPage, /use the secure pass link below/);
  assert.match(modPage, /Complete the page that opened/);
  assert.match(modPage, /ov\?\.has_download === true/);
  assert.doesNotMatch(modPage, /ov\?\.mega_enc|ov\?\.download_url/);
  assert.match(settingsHook, /from\("public_mod_overrides"\)/);
  assert.doesNotMatch(settingsHook, /from\("mod_overrides"\)/);
  assert.match(adminPage, /function assertSafeHttpUrl/);
  assert.match(adminPage, /new URL\(trimmed\)/);
  assert.match(adminPage, /parsed\.username \|\| parsed\.password/);
  assert.match(adminPage, /assertSafeHttpUrl\(v\.download_url/);
  assert.match(adminPage, /assertSafeHttpUrl\(v\.mega/);
  assert.match(adminPage, /assertSafeHttpUrl\(v\.follow/);

  assert.match(unlockPage, /t:\s*typeof s\.t === "string" \? s\.t : undefined/);
  assert.match(unlockPage, /p_token:\s*token/);
  assert.match(unlockPage, /redeem_secure_handoff/);
  assert.match(unlockPage, /case "rate_limited"/);
  assert.match(unlockPage, /retryAfter/);
  assert.doesNotMatch(unlockPage, /redeem_secure_session/);
  assert.doesNotMatch(unlockPage, /while\s*\(Date\.now\(\)/);
  assert.match(unlockPage, /sessionStorage\.removeItem\("dg_token"\)/);
  assert.match(unlockPage, /history\.replaceState\(/);
  assert.match(unlockPage, /name: "referrer", content: "no-referrer"/);
  // The URL-specific response headers are applied by the server entry, not the React root shell.
  assert.match(serverPage, /pathname === "\/unlock"/);
  const rootHeadScripts = rootPage.slice(rootPage.indexOf("scripts:"), rootPage.indexOf("links:"));
  assert.doesNotMatch(rootHeadScripts, /bellnewyork\.org|accountut\.com/);
  assert.match(serverPage, /Content-Security-Policy/);
  assert.ok(serverPage.includes("script-src 'self' 'unsafe-inline'"));
});

test("the unlock page rejects an unsafe redeemed destination before it reaches an anchor or navigation", async () => {
  const unlockPage = await readFile(new URL("../src/routes/unlock.tsx", import.meta.url), "utf8");
  assert.match(unlockPage, /new URL\(out\)/);
  assert.match(unlockPage, /\["http:", "https:"\]\.includes\(parsed\.protocol\)/);
  assert.match(unlockPage, /parsed\.username\s*\|\|\s*parsed\.password/);
  assert.match(unlockPage, /unsafe_destination/);
  assert.match(unlockPage, /secure_unlock_failed/);
});

test("follow-gate state changes are announced and handled failures use sanitized telemetry", async () => {
  const modPage = await readFile(new URL("../src/routes/mods.$slug.tsx", import.meta.url), "utf8");
  assert.match(modPage, /role="status" aria-live="polite" aria-atomic="true"/);
  assert.match(modPage, /role="alert"/);
  assert.match(modPage, /secure_handoff_create_failed/);
});

test("only authenticated users can create or redeem; direct token redemption of the superseded contract is revoked", async () => {
  const { rows } = await db.query(`
    SELECT
      pg_catalog.has_function_privilege('authenticated', 'public.create_secure_session(text,text,text)', 'EXECUTE') AS can_create,
      pg_catalog.has_function_privilege('authenticated', 'public.redeem_secure_handoff(text,text,text)', 'EXECUTE') AS can_handoff,
      pg_catalog.has_function_privilege('anon', 'public.create_secure_session(text,text,text)', 'EXECUTE') AS anon_can_create,
      pg_catalog.has_function_privilege('anon', 'public.redeem_secure_handoff(text,text,text)', 'EXECUTE') AS anon_can_handoff,
      pg_catalog.has_function_privilege('authenticated', 'public.redeem_secure_session(text,text,text)', 'EXECUTE') AS can_redeem_token,
      pg_catalog.has_function_privilege('authenticated', 'public.create_secure_session_internal(text,text,text)', 'EXECUTE') AS can_call_internal_create,
      pg_catalog.has_function_privilege('authenticated', 'public.redeem_secure_handoff_internal(text,text,text)', 'EXECUTE') AS can_call_internal_handoff,
      pg_catalog.has_function_privilege('authenticated', 'public.consume_secure_handoff_rate_limit(text)', 'EXECUTE') AS can_call_limiter,
      pg_catalog.has_function_privilege('anon', 'public.redeem_secure_handoff_internal(text,text,text)', 'EXECUTE') AS anon_can_call_internal_handoff,
      pg_catalog.has_function_privilege('service_role', 'public.redeem_secure_handoff(text,text,text)', 'EXECUTE') AS service_can_handoff,
      pg_catalog.has_function_privilege('service_role', 'public.redeem_secure_handoff_internal(text,text,text)', 'EXECUTE') AS service_can_call_internal_handoff,
      pg_catalog.has_table_privilege('anon', 'public.secure_handoff_rate_limits', 'SELECT') AS anon_can_read_rate_limits,
      pg_catalog.has_table_privilege('authenticated', 'public.secure_handoff_rate_limits', 'SELECT') AS authenticated_can_read_rate_limits,
      pg_catalog.has_table_privilege('service_role', 'public.secure_handoff_rate_limits', 'SELECT') AS service_can_read_rate_limits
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
    anon_can_call_internal_handoff: false,
    service_can_handoff: false,
    service_can_call_internal_handoff: false,
    anon_can_read_rate_limits: false,
    authenticated_can_read_rate_limits: false,
    service_can_read_rate_limits: false,
  });
});

after(async () => {
  await db.close();
});
