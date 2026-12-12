export function validGameVersion(value) {
  return typeof value === "string" &&
    /^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$/.test(value) &&
    value.split(".").every((part) => Number.isSafeInteger(Number(part)));
}

export function compareGameVersions(a, b) {
  if (!validGameVersion(a) || !validGameVersion(b))
    throw new TypeError("Invalid game version");
  const aa = a.split(".").map(Number);
  const bb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (aa[i] !== bb[i]) return aa[i] > bb[i] ? 1 : -1;
  }
  return 0;
}

export function payloadKey(version) {
  if (!validGameVersion(version)) throw new TypeError("Invalid game version");
  return "payload-" + version + ".json";
}

export function validatePayloadManifest(value, isBuildId) {
  if (!value || value.schema !== 1 || !Array.isArray(value.versions) || value.versions.length > 2)
    throw Error("Invalid payload manifest");
  const seen = new Set();
  for (let i = 0; i < value.versions.length; i++) {
    const item = value.versions[i];
    if (!item || !validGameVersion(item.version) || item.key !== payloadKey(item.version) ||
        typeof isBuildId !== "function" || !isBuildId(item.build) || seen.has(item.version) ||
        (i > 0 && compareGameVersions(value.versions[i - 1].version, item.version) <= 0) ||
        (item.sha256 != null && !/^[a-f0-9]{64}$/.test(item.sha256)) ||
        (item.size_bytes != null && (!Number.isSafeInteger(item.size_bytes) || item.size_bytes <= 0)))
      throw Error("Invalid payload manifest entry");
    seen.add(item.version);
  }
  return value;
}

export function chooseRetainedVersions(existing, entry) {
  if (!Array.isArray(existing) || !entry || !validGameVersion(entry.version))
    throw new TypeError("Invalid version selection input");
  const candidates = existing.filter((item) => item.version !== entry.version)
    .concat([entry])
    .sort((a, b) => compareGameVersions(b.version, a.version));
  const retained = candidates.slice(0, 2);
  const removed = candidates.slice(2);
  if (!retained.some((item) => item.version === entry.version))
    return { ok: false, reason: "version_too_old", retained: existing, removed: [] };
  return { ok: true, retained, removed };
}

export async function sha256Hex(value) {
  const bytes = value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
