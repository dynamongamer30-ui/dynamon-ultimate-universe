import test from "node:test";
import assert from "node:assert/strict";
import {
  chooseRetainedVersions,
  compareGameVersions,
  payloadKey,
  validGameVersion,
  validatePayloadManifest,
} from "../src/payload-versions.js";

const buildOk = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(value);
const entry = (version) => ({ version, key: payloadKey(version), build: "build_12345678" });

test("strict X.Y.Z version validation", () => {
  for (const value of ["1.13.67", "0.0.0", "12.0.100"]) assert.equal(validGameVersion(value), true);
  for (const value of ["1.13", "1.13.67.1", "01.2.3", "1.-1.3", "v1.2.3", "1.2.3-beta", "1.2.9007199254740992", ""]) {
    assert.equal(validGameVersion(value), false, value);
  }
});

test("version comparison is numeric, not lexical", () => {
  assert.equal(compareGameVersions("1.13.10", "1.13.9"), 1);
  assert.equal(compareGameVersions("1.14.0", "1.13.99"), 1);
  assert.equal(compareGameVersions("1.13.67", "1.13.67"), 0);
});

test("retains the two highest accepted versions in descending order", () => {
  let versions = [];
  for (const version of ["1.13.67", "1.13.68", "1.13.70", "1.13.69"]) {
    const result = chooseRetainedVersions(versions, entry(version));
    assert.equal(result.ok, true);
    versions = result.retained;
  }
  assert.deepEqual(versions.map((item) => item.version), ["1.13.70", "1.13.69"]);
});

test("rejects a version older than both retained versions", () => {
  const current = [entry("1.13.70"), entry("1.13.69")];
  const result = chooseRetainedVersions(current, entry("1.13.68"));
  assert.equal(result.ok, false);
  assert.equal(result.reason, "version_too_old");
  assert.deepEqual(result.retained, current);
});

test("re-uploading a retained version replaces it without adding a slot", () => {
  const current = [entry("1.13.70"), entry("1.13.69")];
  const result = chooseRetainedVersions(current, { ...entry("1.13.69"), build: "build_87654321" });
  assert.equal(result.ok, true);
  assert.equal(result.retained.length, 2);
  assert.equal(result.retained[1].build, "build_87654321");
});

test("manifest rejects duplicate, unsorted, malformed and over-capacity entries", () => {
  const valid = { schema: 1, versions: [entry("1.13.70"), entry("1.13.69")] };
  assert.equal(validatePayloadManifest(valid, buildOk), valid);
  assert.throws(() => validatePayloadManifest({ schema: 1, versions: [entry("1.13.69"), entry("1.13.70")] }, buildOk));
  assert.throws(() => validatePayloadManifest({ schema: 1, versions: [entry("1.13.70"), entry("1.13.70")] }, buildOk));
  assert.throws(() => validatePayloadManifest({ schema: 1, versions: [entry("1.13.70"), entry("1.13.69"), entry("1.13.68")] }, buildOk));
  assert.throws(() => validatePayloadManifest({ schema: 1, versions: [{ ...entry("1.13.70"), sha256: "bad" }] }, buildOk));
});
