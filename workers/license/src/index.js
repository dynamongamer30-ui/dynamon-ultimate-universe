import { publicUiConfig, safeLink } from "./public-ui.js";
// Pure policy helpers: no credentials, database access, or request state.
function licenseReason(activation, keyData, fingerprint, now) {
  if (!activation || !keyData) return "no-login";
  const key = String(activation.key || activation.Key || "");
  if (!key || String(keyData.device || "") !== fingerprint) return "device_mismatch";
  if (String(keyData.status || "active").toLowerCase() !== "active") return "suspended";
  let last = Number(activation.lastLogin || 0);
  if (last > 0 && last < 1e12) last *= 1000;
  if (!Number.isFinite(last) || last > now + 60000 || now - last > 1800000 || last <= 0)
    return "no-login";
  const expiry = Number(keyData.expiry || 0);
  if (!Number.isFinite(expiry) || expiry < 0) return "invalid_license";
  if (expiry > 0 && expiry * 1000 <= now) return "expired";
  return "";
}
function maintenance(config, locks) {
  return config === true || !!(locks && (locks.app === true || locks.mods === true));
}
function mandatoryUpdate(update, version) {
  const installed = Number.isSafeInteger(version) && version >= 0 ? version : 0;
  return (
    update?.Enabled === true &&
    update.Force === true &&
    Number.isSafeInteger(update.VersionCode) &&
    update.VersionCode > installed
  );
}

/* Royal Void 0.3 compatible DG Worker.
 * Replace the existing dg Worker module, preserving its bindings and secrets.
 * DG: KV fallback; DG_R2: encrypted payload and gated key storage.
 * ADMIN_KEY, SUPABASE_URL, SUPABASE_SERVICE_KEY: existing secrets.
 * /heartbeat is a compatibility no-op: no storage reads or writes.
 * /tamper does not ban devices based on unauthenticated reports.
 * Existing verification and public-config routes remain compatible.
 * Deploying this file does not generate or upload a signed game payload.
 */
const LOGIN_GRACE = 1800;
// Generated OTA bundles can contain several megabytes of Base64 ciphertext.
// Keep this comfortably above the current build size while still rejecting
// unreasonable requests before writing to KV.
const MAX_PAYLOAD_B64_CHARS = 10_000_000;

// Ban lookups are cached per Worker instance for 60 seconds to save Supabase calls.
const BAN_CACHE_MS = 60 * 1000;
const BAN_CACHE = new Map();
async function safeR2Get(bucket, key) {
  try {
    return bucket ? await bucket.get(key) : null;
  } catch (_) {
    return null;
  }
}

// Two versioned payload objects plus one small R2 manifest. The public wire
// format remains unchanged: /payload defaults to latest and slot=previous is optional.
const ACTIVE_PAYLOAD = "active_payload"; // legacy compatibility only
const PAYLOAD_MANIFEST = "payload_manifest.json";
function validGameVersion(value) {
  return typeof value === "string" &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value) &&
    value.split(".").every((part) => Number.isSafeInteger(Number(part)));
}
function compareGameVersions(a, b) {
  const aa = a.split(".").map(Number), bb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i] > bb[i] ? 1 : -1;
  return 0;
}
function payloadKey(version) { return "payload-" + version + ".json"; }
async function readPayloadManifest(bucket) {
  if (!bucket) return { schema: 1, versions: [] };
  const object = await bucket.get(PAYLOAD_MANIFEST);
  if (!object) return { schema: 1, versions: [] };
  const value = await object.json();
  if (!value || value.schema !== 1 || !Array.isArray(value.versions) || value.versions.length > 2)
    throw Error("Invalid payload manifest");
  const seen = new Set();
  for (let i = 0; i < value.versions.length; i++) {
    const item = value.versions[i];
    if (!item || !validGameVersion(item.version) || item.key !== payloadKey(item.version) ||
        !isBuildId(item.build) || seen.has(item.version) ||
        (i > 0 && compareGameVersions(value.versions[i - 1].version, item.version) <= 0))
      throw Error("Invalid payload manifest entry");
    seen.add(item.version);
  }
  return value;
}
async function readVersionedPayload(bucket, entry) {
  if (!bucket || !entry) return null;
  const key = entry.key || payloadKey(entry.version);
  if (typeof bucket.head === "function") {
    const head = await bucket.head(key);
    if (!head) return null;
    const m = head.customMetadata || {};
    if (m.format === "DG-ACTIVE-PAYLOAD-2") {
      if (!isBuildId(m.build) || (m.version && m.version !== entry.version) ||
          (entry.build && m.build !== entry.build))
        throw Error("Versioned payload metadata does not match the manifest");
      const ranges = {
        legacy: { offset: 0, length: Number(m.legacy_length) },
        split: { offset: Number(m.split_offset), length: Number(m.split_length) },
      };
      for (const r of Object.values(ranges))
        if (!Number.isSafeInteger(r.offset) || !Number.isSafeInteger(r.length) ||
            r.offset < 0 || r.length <= 0 || r.offset + r.length > 10000000)
          throw Error("Invalid versioned payload range");
      return {
        build: m.build, version: m.version || entry.version, key, ranges, etag: head.etag,
        variants: {
          legacy: { key_b64: m.legacy_key, ct_sha: m.legacy_sha },
          split: { key_b64: m.split_key, ct_sha: m.split_sha },
        },
      };
    }
  }
  const object = await bucket.get(key);
  if (!object) return null;
  const value = await object.json();
  return value ? { ...value, version: entry.version, key } : null;
}
async function readActive(bucket) {
  if (!bucket) return null;
  const manifest = await readPayloadManifest(bucket);
  if (manifest.versions.length) return readVersionedPayload(bucket, manifest.versions[0]);
  // Old installations remain readable until their first versioned upload.
  if (typeof bucket.head === "function") {
    const head = await bucket.head(ACTIVE_PAYLOAD);
    if (!head) return null;
    const m = head.customMetadata || {};
    if (m.format === "DG-ACTIVE-PAYLOAD-2") {
      if (!isBuildId(m.build)) throw Error("Invalid active build metadata");
      const ranges = {
        legacy: { offset: 0, length: Number(m.legacy_length) },
        split: { offset: Number(m.split_offset), length: Number(m.split_length) },
      };
      for (const r of Object.values(ranges))
        if (!Number.isSafeInteger(r.offset) || !Number.isSafeInteger(r.length) ||
            r.offset < 0 || r.length <= 0 || r.offset + r.length > 10000000)
          throw Error("Invalid active payload range");
      return {
        build: m.build, key: ACTIVE_PAYLOAD, ranges, etag: head.etag,
        variants: {
          legacy: { key_b64: m.legacy_key, ct_sha: m.legacy_sha },
          split: { key_b64: m.split_key, ct_sha: m.split_sha },
        },
      };
    }
  }
  const object = await bucket.get(ACTIVE_PAYLOAD);
  return object ? { ...(await object.json()), key: ACTIVE_PAYLOAD } : null;
}
async function readPayloadSlot(bucket, slot) {
  const manifest = await readPayloadManifest(bucket);
  if (manifest.versions.length) {
    const index = slot === "previous" ? 1 : 0;
    return index < manifest.versions.length
      ? readVersionedPayload(bucket, manifest.versions[index])
      : null;
  }
  return slot === "previous" ? null : readActive(bucket);
}
async function readPayloadForBuild(bucket, build) {
  const manifest = await readPayloadManifest(bucket);
  for (const entry of manifest.versions) {
    const item = await readVersionedPayload(bucket, entry);
    if (item && item.build === build) return item;
  }
  const legacy = await readActive(bucket);
  return legacy && legacy.build === build ? legacy : null;
}
async function activeView(bucket, active, name) {
  if (!active.ranges) return active.variants[name];
  const object = await bucket.get(active.key || ACTIVE_PAYLOAD, {
    range: active.ranges[name],
    onlyIf: { etagMatches: active.etag },
  });
  if (!object || !object.body) throw Error("Payload changed during loading; retry");
  const view = await object.json();
  if (view.build !== active.build || view.ct_sha !== active.variants[name].ct_sha)
    throw Error("Payload changed during loading; retry");
  return view;
}
function publicPayload(view) {
  return {
    build: view.build,
    protocol: view.protocol,
    min_client: view.min_client,
    issued: view.issued,
    ct_b64: view.ct_b64,
    iv_b64: view.iv_b64,
    sig_b64: view.sig_b64,
    ct_sha: view.ct_sha,
    meta_sig_b64: view.meta_sig_b64,
  };
}
function validView(view, build, client) {
  return (
    view &&
    view.build === build &&
    view.protocol === 2 &&
    view.min_client === client &&
    Number.isSafeInteger(view.issued) &&
    view.issued > 0 &&
    typeof view.ct_b64 === "string" &&
    view.ct_b64.length >= 24 &&
    view.ct_b64.length <= MAX_PAYLOAD_B64_CHARS &&
    typeof view.ct_sha === "string" &&
    /^[a-f0-9]{64}$/.test(view.ct_sha) &&
    typeof view.iv_b64 === "string" &&
    /^[A-Za-z0-9+/]{16}$/.test(view.iv_b64) &&
    typeof view.key_b64 === "string" &&
    /^[A-Za-z0-9+/]{43}=$/.test(view.key_b64) &&
    typeof view.sig_b64 === "string" &&
    /^[A-Za-z0-9+/]{86}==$/.test(view.sig_b64) &&
    typeof view.meta_sig_b64 === "string" &&
    /^[A-Za-z0-9+/]{86}==$/.test(view.meta_sig_b64)
  );
}
async function cleanupPayloadStorage(bucket, kv) {
  let complete = true,
    removed = 0;
  // These are payload-owned namespaces only. Never delete unrelated bucket data.
  for (const prefix of ["ct:", "key:"]) {
    if (!bucket || typeof bucket.list !== "function" || typeof bucket.delete !== "function") {
      complete = false;
      continue;
    }
    // Bound the work per upload. Very large old archives can use the admin cleanup route again.
    for (let page = 0; page < 2; page++) {
      const result = await bucket.list({ prefix, limit: 1000 });
      const keys = result.objects.map((object) => object.key);
      if (keys.length) {
        await bucket.delete(keys);
        removed += keys.length;
      }
      if (!result.truncated) break;
      if (page === 1) complete = false;
    }
  }
  if (bucket && typeof bucket.delete === "function")
    await bucket.delete(["current_build", "current_build_v4"]);
  else complete = false;
  if (kv && typeof kv.list === "function" && typeof kv.delete === "function") {
    for (const prefix of ["ct:", "key:"]) {
      const result = await kv.list({ prefix, limit: 20 });
      for (const item of result.keys) {
        await kv.delete(item.name);
        removed++;
      }
      if (!result.list_complete) complete = false;
    }
    await kv.delete("current_build");
    await kv.delete("current_build_v4");
  } else if (kv) complete = false;
  return { cleanup_complete: complete, removed };
}

// VIP keys are prefixed "VIP-" or "DGVIP-" (case-insensitive).
function isVipKey(key) {
  return /^(dg)?vip[-_]/i.test(String(key || ""));
}

// A key is "lifetime" when its duration is 0, blank, or explicitly lifetime.
function isLifetimeDuration(mode) {
  const m = String(mode == null ? "" : mode)
    .trim()
    .toLowerCase();
  return (
    m === "" ||
    m === "0" ||
    m === "lifetime" ||
    m === "life" ||
    m === "permanent" ||
    m === "unlimited"
  );
}

// Accepts numbers (interpreted as HOURS, matching the admin panel's
// durationHours) or strings like "24", "24h", "7d", "60m", "lifetime".
function parseDurationToSeconds(mode) {
  if (isLifetimeDuration(mode)) return 0;
  const s = String(mode).trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?)\s*([smhdw]?)$/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case "s":
      return Math.floor(n);
    case "m":
      return Math.floor(n * 60);
    case "d":
      return Math.floor(n * 86400);
    case "w":
      return Math.floor(n * 604800);
    case "h":
      return Math.floor(n * 3600);
    default:
      return Math.floor(n * 3600); // bare number = hours
  }
}

const APPROVED_PUBLIC_HOSTS = new Set([
  "dynamongamer.com",
  "www.dynamongamer.com",
  "dynamongamer.space",
  "www.dynamongamer.space",
  "generator.dynamongamer30.workers.dev",
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
  "t.me",
  "telegram.me",
  "whatsapp.com",
  "www.whatsapp.com",
  "instagram.com",
  "www.instagram.com",
  "mega.nz",
  "www.mega.nz",
]);

function safePublicUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" && APPROVED_PUBLIC_HOSTS.has(url.hostname.toLowerCase())
      ? url.toString()
      : "";
  } catch (error) {
    return "";
  }
}

function text(value, fallback, limit) {
  const result = String(value == null ? fallback : value).trim();
  return result.slice(0, limit || 400);
}
function isBoundedString(value, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}
function isBuildId(value) {
  return isBoundedString(value, 128) && /^[A-Za-z0-9._-]+$/.test(value);
}

// Branding is fetched once on successful launch, not polled during play.
function dexBrandConfig(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const name = text(value.name, "Dynamon Gamer", 80);
  const links = Array.isArray(value.links)
    ? value.links.slice(0, 12).flatMap((link) => {
        if (!link || typeof link !== "object") return [];
        const url = safePublicUrl(link.url);
        return url
          ? [
              {
                title: text(link.title, "Open link", 60),
                url,
                icon: /^[a-z]{1,20}$/.test(link.icon || "") ? link.icon : "globe",
              },
            ]
          : [];
      })
    : [];
  return { name: name || "Dynamon Gamer", edition: text(value.edition, "Royal Void", 60), links };
}

const DEX_THEME_IDS = [
  "royal_black",
  "dark",
  "fire",
  "thunder",
  "water",
  "earth",
  "diamond",
  "gold",
  "spirit",
];
const DEX_THEME_COLORS = [
  "background",
  "panel",
  "card",
  "primary",
  "deep",
  "highlight",
  "text",
  "muted",
  "border",
  "input",
  "success",
  "error",
];
function dexThemeConfig(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value.schema !== 1)
    return null;
  const enabledThemes = Array.isArray(value.enabledThemes)
    ? [...new Set(value.enabledThemes.filter((id) => DEX_THEME_IDS.includes(id)))]
    : [...DEX_THEME_IDS];
  if (!enabledThemes.length) enabledThemes.push("dark");
  const defaultTheme = enabledThemes.includes(value.defaultTheme)
    ? value.defaultTheme
    : enabledThemes[0];
  const palettes = {};
  for (const id of DEX_THEME_IDS) {
    const source = value.palettes && value.palettes[id];
    if (!source || typeof source !== "object" || Array.isArray(source)) continue;
    const colors = {};
    for (const key of DEX_THEME_COLORS)
      if (typeof source[key] === "string" && /^#[0-9a-f]{6}$/i.test(source[key]))
        colors[key] = source[key].toUpperCase();
    if (Object.keys(colors).length) palettes[id] = colors;
  }
  return { schema: 1, defaultTheme, enabledThemes, palettes };
}

function publicAppConfig(config) {
  const cfg = config && typeof config === "object" ? config : {};
  const ui = publicUiConfig(cfg);
  const update = cfg.Update && typeof cfg.Update === "object" ? cfg.Update : {};
  const links = cfg.Links && typeof cfg.Links === "object" ? cfg.Links : {};
  const tutorial = cfg.Tutorial && typeof cfg.Tutorial === "object" ? cfg.Tutorial : {};
  const rawFeatureLocks =
    cfg.FeatureLocks && typeof cfg.FeatureLocks === "object" ? cfg.FeatureLocks : {};
  const featureLocks = {};
  for (const [key, value] of Object.entries(rawFeatureLocks)) {
    if (/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(key) && typeof value === "boolean") {
      featureLocks[key] = value;
    }
  }
  const tutorialId = text(tutorial.videoId, "", 64);
  const tutorialUrl =
    safePublicUrl(cfg.TutorialUrl) ||
    (tutorialId ? safePublicUrl("https://youtu.be/" + encodeURIComponent(tutorialId)) : "");
  const updateUrl = safeLink(update.UpdateUrl);

  return {
    AppVersion: Number.isFinite(Number(cfg.AppVersion)) ? Number(cfg.AppVersion) : 0,
    Maintenance: Boolean(cfg.Maintenance),
    Ui: ui,
    TutorialUrl: tutorialUrl,
    FeatureLocks: featureLocks,
    Update: {
      Enabled: Boolean(update.Enabled) && Boolean(updateUrl),
      Force: update.Force === true,
      VersionCode: Number.isFinite(Number(update.VersionCode)) ? Number(update.VersionCode) : 0,
      VersionName: text(update.VersionName, "", 40),
      Title: text(update.Title, "Update Available", 120),
      Subtitle: text(update.Subtitle, "A new version is available.", 180),
      WhatsNew: text(update.WhatsNew, "Bug fixes and improvements.", 1000),
      BtnText: text(update.BtnText, "UPDATE", 40),
      UpdateUrl: updateUrl,
    },
    Links: {
      GetKey: ui.links.getkey,
      Website: ui.links.website,
      Info: safePublicUrl(links.Info),
      Admin: safePublicUrl(links.Admin),
      Youtube: safePublicUrl(links.Youtube),
      Telegram: safePublicUrl(links.Telegram),
      Whatsapp: safePublicUrl(links.Whatsapp),
      Instagram: safePublicUrl(links.Instagram),
    },
  };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,X-Admin",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });

    const json = (o, s) =>
      new Response(JSON.stringify(o), {
        status: s || 200,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors },
      });
    const body = async () => {
      try {
        return await req.json();
      } catch (e) {
        return {};
      }
    };

    const KV = env.DG;
    const DG_R2 = env.DG_R2;

    // Supabase REST shim (replaces Firebase). Set SUPABASE_URL + SUPABASE_SERVICE_KEY.
    const SB_URL = (env.SUPABASE_URL || "").replace(/\/+$"/, "");
    const SB_MAP = {
      BannedDevices: "banned_devices",
      ActivatedUsers: "activated_users",
      SuspiciousActivity: "suspicious_activity",
      ValidKeys: "valid_keys",
      // Legacy table mapping retained; no presence polling or writes.
      Presence: "device_presence",
      // PhoenixPass XP "once per device per build" flag.
      XpOnce: "device_xp_once",
      // The web Control panel stores each Config child (Maintenance, Update,
      // Links, ...) as its own row in `app_config`. Reading the whole node
      // (no id) returns { Maintenance: <val>, Update: {...}, Links: {...} },
      // which is exactly the merged Config object the Android app expects.
      Config: "app_config",
    };
    const sbParse = (p) => {
      const s = String(p).split("/").filter(Boolean);
      return { t: SB_MAP[s[0]] || s[0].toLowerCase(), id: s.slice(1).join("__") };
    };
    const sbHead = (extra) =>
      Object.assign(
        {
          apikey: env.SUPABASE_SERVICE_KEY,
          Authorization: "Bearer " + env.SUPABASE_SERVICE_KEY,
          "Content-Type": "application/json",
        },
        extra || {},
      );
    // Limit failed shared-admin-key attempts per Cloudflare client IP. Store only
    // a one-way IP digest in KV, and let the short TTL release accidental lockouts.
    const ADMIN_FAIL_LIMIT = 8;
    const ADMIN_FAIL_TTL_SECONDS = 900;
    const isAdmin = async () => {
      const value = req.headers.get("X-Admin");
      if (typeof env.ADMIN_KEY !== "string" || !env.ADMIN_KEY || !value) return false;

      const encoder = new TextEncoder();
      const ip = req.headers.get("CF-Connecting-IP");
      let failKey = "";
      let attempts = 0;
      if (ip && env.DG && typeof env.DG.get === "function") {
        try {
          const ipDigest = await crypto.subtle.digest("SHA-256", encoder.encode(ip));
          const ipToken = Array.from(new Uint8Array(ipDigest), (b) =>
            b.toString(16).padStart(2, "0"),
          ).join("").slice(0, 32);
          failKey = "__security:dg-admin-auth:" + ipToken;
          const stored = Number(await env.DG.get(failKey));
          attempts = Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
        } catch (_) {
          // KV failure must not lock out the owner; the high-entropy secret remains required.
          failKey = "";
          attempts = 0;
        }
      }
      if (attempts >= ADMIN_FAIL_LIMIT) return false;

      let valid = false;
      if (value.length <= 512) {
        const [a, b] = await Promise.all([
          crypto.subtle.digest("SHA-256", encoder.encode(value)),
          crypto.subtle.digest("SHA-256", encoder.encode(env.ADMIN_KEY)),
        ]);
        if (typeof crypto.subtle.timingSafeEqual === "function") {
          valid = crypto.subtle.timingSafeEqual(a, b);
        } else {
          // Node's WebCrypto lacks Cloudflare's timingSafeEqual extension; both
          // SHA-256 digests are fixed at 32 bytes, so compare every byte.
          const left = new Uint8Array(a);
          const right = new Uint8Array(b);
          let mismatch = 0;
          for (let i = 0; i < left.length; i++) mismatch |= left[i] ^ right[i];
          valid = mismatch === 0;
        }
      }

      if (failKey && env.DG) {
        try {
          if (valid) await env.DG.delete(failKey);
          else
            await env.DG.put(failKey, String(attempts + 1), {
              expirationTtl: ADMIN_FAIL_TTL_SECONDS,
            });
        } catch (_) {
          // Preserve existing admin availability if KV is temporarily unavailable.
        }
      }
      return valid;
    };
    const strictConfig = async (policyOnly = false) => {
      const r = await fetch(
        SB_URL +
          "/rest/v1/app_config?select=id,data" +
          (policyOnly ? "&id=in.(Maintenance,Update)" : ""),
        { headers: sbHead(), signal: AbortSignal.timeout(5000) },
      );
      if (!r.ok) throw Error("Configuration unavailable");
      const rows = await r.json();
      if (!Array.isArray(rows)) throw Error("Invalid configuration");
      return Object.fromEntries(rows.map((row) => [row.id, row.data]));
    };

    const fbGet = async (p) => {
      try {
        const q = sbParse(p);
        if (!q.id) {
          const r = await fetch(SB_URL + "/rest/v1/" + q.t + "?select=id,data", {
            headers: sbHead(),
          });
          if (!r.ok) return null;
          const rows = await r.json();
          if (!rows.length) return null;
          const o = {};
          for (const x of rows) o[x.id] = x.data;
          return o;
        }
        const r = await fetch(
          SB_URL + "/rest/v1/" + q.t + "?id=eq." + encodeURIComponent(q.id) + "&select=data",
          { headers: sbHead() },
        );
        if (!r.ok) return null;
        const rows = await r.json();
        return rows.length ? rows[0].data : null;
      } catch (e) {
        return null;
      }
    };
    const dexAppearance = async () => {
      try {
        const response = await fetch(
          SB_URL + "/rest/v1/app_config?id=in.(DexBranding,DexThemes)&select=id,data",
          { headers: sbHead() },
        );
        if (!response.ok) return { brand: null, themes: null };
        const rows = await response.json();
        if (!Array.isArray(rows)) return { brand: null, themes: null };
        const brandRow = rows.find((row) => row.id === "DexBranding");
        const themeRow = rows.find((row) => row.id === "DexThemes");
        return {
          brand: dexBrandConfig(brandRow && brandRow.data),
          themes: dexThemeConfig(themeRow && themeRow.data),
        };
      } catch (_) {
        return { brand: null, themes: null };
      }
    };
    const fbPut = async (p, val) => {
      try {
        const q = sbParse(p);
        const id = q.id || crypto.randomUUID();
        return await fetch(SB_URL + "/rest/v1/" + q.t, {
          method: "POST",
          headers: sbHead({ Prefer: "resolution=merge-duplicates,return=minimal" }),
          body: JSON.stringify({ id: id, data: val }),
        });
      } catch (e) {
        return null;
      }
    };
    const fbDel = async (p) => {
      try {
        const q = sbParse(p);
        return await fetch(SB_URL + "/rest/v1/" + q.t + "?id=eq." + encodeURIComponent(q.id), {
          method: "DELETE",
          headers: sbHead(),
        });
      } catch (e) {
        return null;
      }
    };
    const banDevice = async (fp, reason) => {
      const nowMs = Date.now();
      const nowSec = Math.floor(nowMs / 1000);
      // `time` (unix seconds) matches the web admin Devices tab reader; keep
      // `at`/`reason`/`by` for backward compatibility with older readers.
      await fbPut("BannedDevices/" + fp, {
        reason: reason,
        time: nowSec,
        at: nowMs,
        by: "loader-tripwire",
      });
      await fbPut("SuspiciousActivity/" + fp + "_" + nowMs, {
        device: fp,
        reason: reason,
        time: nowSec,
        at: nowMs,
      });
      BAN_CACHE.delete(fp);
    };
    const isBanned = async (fp) => {
      const hit = BAN_CACHE.get(fp);
      if (hit && Date.now() - hit.t < BAN_CACHE_MS) return hit.v;
      const b = await fbGet("BannedDevices/" + fp);
      const v = b ? (typeof b === "string" ? b : b.reason || "banned") : null;
      if (BAN_CACHE.size > 5000) BAN_CACHE.clear();
      BAN_CACHE.set(fp, { v: v, t: Date.now() });
      return v;
    };

    try {
      // ---------- loader: fetch encrypted payload (public, no secret here) ----------
      if (path === "/payload" && req.method === "GET") {
        const slot = url.searchParams.get("slot") === "previous" ? "previous" : "latest";
        const requestedVersion = url.searchParams.get("version");
        let active = null;
        if (requestedVersion && validGameVersion(requestedVersion)) {
          const manifest = await readPayloadManifest(DG_R2);
          const entry = manifest.versions.find((item) => item.version === requestedVersion);
          if (entry) active = await readVersionedPayload(DG_R2, entry);
        } else {
          active = await readPayloadSlot(DG_R2, slot);
        }
        if (active) {
          const requested = url.searchParams.get("build");
          if (requested && requested !== active.build)
            return json({ error: "stale_build", retry: true }, 409);
          const view = await activeView(
            DG_R2, active, url.searchParams.get("client") === "4" ? "split" : "legacy",
          );
          return json(publicPayload(view));
        }
        const requestedBuild = url.searchParams.get("build");
        if (requestedBuild && !isBuildId(requestedBuild)) return json({ error: "no payload" }, 404);
        if (slot === "previous" || requestedVersion) return json({ error: "no payload" }, 404);
        const pointer = url.searchParams.get("client") === "4" ? "current_build_v4" : "current_build";
        const currentObject = await safeR2Get(DG_R2, pointer);
        const build = requestedBuild || (currentObject ? await currentObject.text() : await KV.get(pointer));
        if (!isBuildId(build)) return json({ error: "no build" }, 404);
        const payloadObject = await safeR2Get(DG_R2, "ct:" + build);
        const ct = payloadObject ? await payloadObject.json() : await KV.get("ct:" + build, "json");
        if (!ct) return json({ error: "no payload" }, 404);
        return json({
          build: build, ct_b64: ct.ct_b64, iv_b64: ct.iv_b64, sig_b64: ct.sig_b64,
          ct_sha: ct.ct_sha, protocol: ct.protocol, issued: ct.issued,
          min_client: ct.min_client, meta_sig_b64: ct.meta_sig_b64,
        });
      }

      // ---------- loader: gated key check + login tripwire ----------
      if (path === "/check" && req.method === "POST") {
        const d = await body();
        const policy = await strictConfig(true);
        if (policy.Maintenance === true) return json({ blocked: true, reason: "maintenance" });
        if (mandatoryUpdate(policy.Update, d.client_version_code))
          return json({ blocked: true, reason: "update_required" });
        const fp = d.fp,
          build = d.build,
          ctsha = d.ctsha;
        if (
          !isBoundedString(fp, 200) ||
          !isBuildId(build) ||
          (ctsha != null && ctsha !== "" && !isBoundedString(ctsha, 128))
        )
          return json({ banned: true, reason: "bad request" });

        const ban = await isBanned(fp);
        if (ban) return json({ banned: true, reason: ban });

        // PhoenixPass is valid only for the explicitly published Dark Eclipse
        // build. The upload route retires this policy when a new build lands.
        const darkEclipsePolicy = await fbGet("Config/DarkEclipsePolicy");
        const phoenixPass = !!(
          darkEclipsePolicy &&
          darkEclipsePolicy.enabled === true &&
          darkEclipsePolicy.build === build
        );
        let xpAvailable = false;
        if (phoenixPass && darkEclipsePolicy.xpOnce === true) {
          const xpId = "XpOnce/" + build + ":" + fp;
          // Supabase first; fall back to the old KV flag so devices that already
          // claimed XP before this change cannot claim it a second time.
          const xpUsed = (await fbGet(xpId)) || (await KV.get("xp:" + build + ":" + fp));
          xpAvailable = !xpUsed;
          if (!xpUsed) await fbPut(xpId, { at: Date.now() });
        }

        // Require a recent successful login; missing markers block without banning.
        const au = await fbGet("ActivatedUsers/" + fp);
        let last = au && au.lastLogin ? Number(au.lastLogin) : 0;
        if (last > 0 && last < 1e12) last = last * 1000; // seconds -> ms
        const fresh =
          last > 0 && last <= Date.now() + 60000 && Date.now() - last <= LOGIN_GRACE * 1000;
        if (!phoenixPass && (!au || !fresh)) {
          // Block the mod but do NOT ban â user just needs to log in properly.
          return json({ blocked: true, reason: "no-login" });
        }

        const maintenanceMode = policy.Maintenance;
        const featureLocks = await fbGet("Config/FeatureLocks");
        if (maintenance(maintenanceMode, featureLocks))
          return json({ blocked: true, reason: "maintenance" });
        if (!phoenixPass) {
          const license = au && (await fbGet("ValidKeys/" + String(au.key || au.Key || "")));
          const reason = licenseReason(au, license, fp, Date.now());
          if (reason) return json({ blocked: true, reason });
        }
        const active = await readPayloadForBuild(DG_R2, build);
        let kf;
        if (active) {
          // Both retained versions remain valid; digest selects the signed client variant.
          const view = Object.values(active.variants).find((v) => v.ct_sha === ctsha);
          if (!view) return json({ blocked: true, reason: "integrity" });
          kf = view;
        } else {
          const keyObject = await safeR2Get(DG_R2, "key:" + build);
          kf = keyObject ? await keyObject.json() : await KV.get("key:" + build, "json");
        }
        if (!kf) return json({ banned: true, reason: "unknown build" });

        if (ctsha && kf.ct_sha && ctsha !== kf.ct_sha) {
          return json({ blocked: true, reason: "integrity" });
        }

        const appearance = await dexAppearance();
        return json({
          key: kf.key_b64,
          phoenixPass: phoenixPass,
          xpAvailable: xpAvailable,
          featureLocks: featureLocks || {},
          ...appearance,
        });
      }

      // ---------- legacy heartbeat: no storage work ----------
      if (path === "/heartbeat" && req.method === "POST")
        return json({ ok: true, stateless: true });

      // ---------- tamper compatibility: never auto-ban an untrusted report ----------
      if (path === "/tamper" && req.method === "POST") {
        const d = await body();
        if (!isBoundedString(d.fp, 200) || (d.kind != null && !isBoundedString(d.kind, 64)))
          return json({ ok: false, error: "bad_request" }, 400);
        return json({ ok: true, recorded: false });
      }

      // ---------- app: read allowlisted public config ----------
      // Configuration storage also contains internal and third-party operational
      // values. Never return the raw Config object to an unauthenticated client.
      if (path === "/config" && req.method === "GET") {
        const cfg = await strictConfig();
        return json(publicAppConfig(cfg));
      }

      // ---------- app: existing verify + activate route ----------
      // The Android gate no longer touches the database directly. It POSTs the
      // key + device fingerprint here; ALL trust decisions happen server-side.
      if (path === "/verify-key" && req.method === "POST") {
        const d = await body();
        const key = String(d.key || "").trim();
        const fp = String(d.fp || "").trim();
        if (!key || !fp) return json({ ok: false, error: "bad_request" }, 400);
        const policy = await strictConfig(true);
        if (policy.Maintenance === true) return json({ ok: false, error: "maintenance" }, 503);
        if (mandatoryUpdate(policy.Update, d.client_version_code))
          return json({ ok: false, error: "update_required" }, 426);

        // Banned device -> hard stop.
        const ban = await isBanned(fp);
        if (ban) return json({ ok: false, error: "banned", reason: ban });

        const kd = await fbGet("ValidKeys/" + key);
        if (!kd || typeof kd !== "object") return json({ ok: false, error: "invalid_key" });

        const status = String(kd.status || "active").toLowerCase();
        if (status !== "active") return json({ ok: false, error: "suspended" });

        const nowSec = Math.floor(Date.now() / 1000);
        const durationMode =
          kd.durationHours != null ? String(kd.durationHours) : String(kd.duration || "24");
        const lifetime = isLifetimeDuration(durationMode);
        const boundDevice = kd.device == null ? "" : String(kd.device);
        const vip = isVipKey(key);

        // First use: bind this device + start the timer.
        if (boundDevice === "" || boundDevice === "null") {
          const durSec = parseDurationToSeconds(durationMode);
          const expiry = lifetime || durSec <= 0 ? 0 : nowSec + durSec;

          const merged = Object.assign({}, kd, {
            device: fp,
            expiry: expiry,
            activated: true,
            activatedAt: nowSec,
          });
          await fbPut("ValidKeys/" + key, merged);

          await fbPut("ActivatedUsers/" + fp, {
            Key: key,
            key: key,
            expiry: expiry,
            lastLogin: Date.now(),
            ExpiryReadable: expiry > 0 ? new Date(expiry * 1000).toISOString() : "Lifetime",
          });

          return json({
            ok: true,
            vip: vip,
            durationMode: durationMode,
            expiry: expiry,
            lifetime: lifetime,
          });
        }

        // Returning device: must match + not be expired.
        if (boundDevice === fp) {
          const expiry = Number(kd.expiry || 0);
          if (lifetime || expiry === 0 || expiry > nowSec) {
            // refresh the tripwire marker
            const au = (await fbGet("ActivatedUsers/" + fp)) || {};
            au.lastLogin = Date.now();
            au.Key = key;
            au.key = key;
            await fbPut("ActivatedUsers/" + fp, au);
            return json({
              ok: true,
              vip: vip,
              durationMode: durationMode,
              expiry: expiry,
              lifetime: lifetime,
            });
          }
          return json({ ok: false, error: "expired" });
        }

        // Bound to a different device.
        return json({ ok: false, error: "device_mismatch" });
      }

      // ---------- admin: upload a versioned encrypted payload ----------
      if (path === "/admin/upload-payload" && req.method === "POST") {
        if (!(await isAdmin())) return json({ error: "forbidden" }, 403);
        const d = await body();
        if (d.format !== "DG-ACTIVE-PAYLOAD-1")
          return json({ error: "use_update_payload_once", message: "Use the unified updater so both DEX formats stay compatible." }, 400);
        if (!validGameVersion(d.game_version))
          return json({ error: "invalid_game_version", message: "Supply a strict X.Y.Z game version." }, 400);
        if (!isBuildId(d.build) || !d.variants ||
            !validView(d.variants.legacy, d.build, 3) ||
            !validView(d.variants.split, d.build, 4))
          return json({ error: "invalid_unified_payload" }, 400);
        const legacy = JSON.stringify(publicPayload(d.variants.legacy));
        const split = JSON.stringify(publicPayload(d.variants.split));
        const bytes = (value) => new TextEncoder().encode(value).byteLength;
        const value = legacy + "\n" + split;
        if (bytes(value) > 10000000) return json({ error: "payload_too_large" }, 413);
        if (!DG_R2) return json({ error: "r2_binding_missing" }, 503);

        const version = d.game_version;
        const targetKey = payloadKey(version);
        const oldManifest = await readPayloadManifest(DG_R2);
        const inventory = await DG_R2.list({ prefix: "payload-", limit: 1000 });
        if (!inventory || inventory.truncated || !Array.isArray(inventory.objects))
          return json({ error: "payload_inventory_incomplete" }, 503);
        const storedKeys = inventory.objects
          .map((item) => item.key)
          .filter((key) => /^payload-(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.(?:0|[1-9]\\d*)\\.json$/.test(key));
        const manifestKeys = oldManifest.versions.map((item) => item.key);
        if (storedKeys.length > 2 ||
            manifestKeys.some((key) => !storedKeys.includes(key)) ||
            storedKeys.some((key) => !manifestKeys.includes(key) && key !== targetKey))
          return json({ error: "payload_inventory_mismatch", message: "R2 payload objects do not match the two-slot manifest." }, 409);
        const previousEntry = oldManifest.versions.find((item) => item.version === version) || null;
        const candidate = oldManifest.versions.filter((item) => item.version !== version)
          .concat([{ version, key: targetKey, build: d.build, updated_at: new Date().toISOString() }])
          .sort((a, b) => compareGameVersions(b.version, a.version));
        const retained = candidate.slice(0, 2);
        const removed = candidate.slice(2);
        if (!retained.some((item) => item.version === version))
          return json({ error: "version_too_old", message: "This version is lower than both retained versions; no payload was changed." }, 409);

        const removedEntry = removed[0] || null;
        const backup = async (key) => {
          if (!key) return null;
          const object = await DG_R2.get(key);
          if (!object) return null;
          return { bytes: await object.arrayBuffer(), customMetadata: object.customMetadata || {}, httpMetadata: object.httpMetadata || {} };
        };
        const restore = async (key, saved) => {
          if (saved) await DG_R2.put(key, saved.bytes, {
            httpMetadata: saved.httpMetadata,
            customMetadata: saved.customMetadata,
          });
        };
        let targetBackup = null, removedBackup = null, legacyBackup = null;
        try {
          targetBackup = await backup(targetKey);
          if (removedEntry && removedEntry.key !== targetKey) {
            removedBackup = await backup(removedEntry.key);
            // Delete the oldest first so a third distinct payload never exists in R2.
            await DG_R2.delete(removedEntry.key);
          }
          legacyBackup = await backup(ACTIVE_PAYLOAD);
          if (legacyBackup) await DG_R2.delete(ACTIVE_PAYLOAD);

          const customMetadata = {
            format: "DG-ACTIVE-PAYLOAD-2", build: d.build, version,
            legacy_length: String(bytes(legacy)),
            split_offset: String(bytes(legacy) + 1),
            split_length: String(bytes(split)),
            legacy_key: d.variants.legacy.key_b64, legacy_sha: d.variants.legacy.ct_sha,
            split_key: d.variants.split.key_b64, split_sha: d.variants.split.ct_sha,
          };
          await DG_R2.put(targetKey, value, {
            httpMetadata: { contentType: "application/octet-stream" }, customMetadata,
          });
          const manifest = { schema: 1, versions: retained };
          await DG_R2.put(PAYLOAD_MANIFEST, JSON.stringify(manifest), {
            httpMetadata: { contentType: "application/json", cacheControl: "no-store" },
          });
        } catch (_) {
          try { await DG_R2.delete(targetKey); } catch (_) {}
          try { await restore(targetKey, targetBackup); } catch (_) {}
          if (removedEntry) {
            try { await restore(removedEntry.key, removedBackup); } catch (_) {}
          }
          if (legacyBackup) {
            try { await restore(ACTIVE_PAYLOAD, legacyBackup); } catch (_) {}
          }
          return json({ error: "payload_storage_failed", rollback_attempted: true }, 503);
        }

        let cleaned = { cleanup_complete: false };
        try { cleaned = await cleanupPayloadStorage(DG_R2, KV); } catch (_) {}
        try {
          const darkEclipsePolicy = await fbGet("Config/DarkEclipsePolicy");
          if (darkEclipsePolicy && darkEclipsePolicy.enabled === true)
            await fbPut("Config/DarkEclipsePolicy", {
              ...darkEclipsePolicy, enabled: false, disabledAt: Date.now(), disabledByBuild: d.build,
            });
        } catch (_) {}
        const latest = retained[0] || null;
        const previous = retained[1] || null;
        return json({
          ok: true, build: d.build, version, overwritten: !!previousEntry,
          latest: latest ? latest.version : null, previous: previous ? previous.version : null,
          versions: retained, removed_version: removedEntry ? removedEntry.version : null,
          clients: [3, 4], ...cleaned,
        });
      }
      if (path === "/admin/cleanup-payload" && req.method === "POST") {
        if (!(await isAdmin())) return json({ error: "forbidden" }, 403);
        const active = await readActive(DG_R2);
        if (!active) return json({ error: "publish_unified_payload_first" }, 409);
        try {
          return json({ ok: true, ...(await cleanupPayloadStorage(DG_R2, KV)) });
        } catch (_) {
          return json({ ok: true, cleanup_complete: false });
        }
      }

      // ---------- admin: ban / unban ----------
      if (path === "/admin/ban" && req.method === "POST") {
        if (!(await isAdmin())) return json({ error: "forbidden" }, 403);
        const d = await body();
        if (!isBoundedString(d.fp, 200)) return json({ error: "need fp" }, 400);
        await banDevice(d.fp, isBoundedString(d.reason, 200) ? d.reason : "admin ban");
        return json({ ok: true, banned: d.fp });
      }
      if (path === "/admin/unban" && req.method === "POST") {
        if (!(await isAdmin())) return json({ error: "forbidden" }, 403);
        const d = await body();
        if (!isBoundedString(d.fp, 200)) return json({ error: "need fp" }, 400);
        await fbDel("BannedDevices/" + d.fp);
        BAN_CACHE.delete(d.fp);
        return json({ ok: true, unbanned: d.fp });
      }

      // ---------- admin: list retained payload versions + current build ----------
      if (path === "/admin/list" && req.method === "GET") {
        if (!(await isAdmin())) return json({ error: "forbidden" }, 403);
        const manifest = await readPayloadManifest(DG_R2);
        if (manifest.versions.length) {
          const latest = manifest.versions[0];
          return json({
            current_build: latest.build, current_version: latest.version,
            versions: manifest.versions, clients: [3, 4],
            storage_mode: "two_versioned_objects", active: [], presence_disabled: true,
          });
        }
        const active = await readActive(DG_R2);
        if (active) return json({
          current_build: active.build, current_version: null, versions: [],
          clients: [3, 4], storage_mode: "legacy_single_object", active: [], presence_disabled: true,
        });
        const currentObject = await safeR2Get(DG_R2, "current_build");
        const current = currentObject ? await currentObject.text() : await KV.get("current_build");
        return json({
          current_build: current, current_version: null, versions: [],
          storage_mode: "two_versioned_objects", active: [], presence_disabled: true,
        });
      }

      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: "server" }, 500);
    }
  },
};
