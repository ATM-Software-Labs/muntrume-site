import test from "node:test";
import assert from "node:assert/strict";
import { compareSemver, evaluateReleaseManifest, verifySha256Hex } from "./auto-updater.mjs";

const VALID_SHA = "a".repeat(64);

test("compareSemver orders major.minor.patch accurately", () => {
  assert.equal(compareSemver("0.9.1", "0.9.0"), 1);
  assert.equal(compareSemver("0.9.0", "0.9.0"), 0);
  assert.equal(compareSemver("0.8.9", "0.9.0"), -1);
  assert.equal(compareSemver("v1.0.0", "0.9.9"), 1);
  assert.equal(compareSemver("bad", "0.9.0"), null);
});

test("evaluateReleaseManifest defers install while iRacingSim64DX11.exe is running", () => {
  const manifest = {
    version: "0.10.0",
    download_url: "https://muntru.me/downloads/mmt-sync-0.10.0.exe",
    sha256: VALID_SHA,
    notes: "Mejoras de estabilidad.",
  };
  const onTrack = evaluateReleaseManifest(manifest, "0.9.0", { simRunning: true });
  assert.equal(onTrack.updateAvailable, true);
  assert.equal(onTrack.canInstallNow, false);
  assert.equal(onTrack.reason, "sim_running");
  assert.equal(onTrack.preserveLocalSetups, true);

  const idle = evaluateReleaseManifest(manifest, "0.9.0", { simRunning: false });
  assert.equal(idle.canInstallNow, true);
  assert.equal(idle.reason, "ready");
});

test("evaluateReleaseManifest rejects insecure URLs and bad checksums", () => {
  assert.equal(
    evaluateReleaseManifest({ version: "1.0.0", download_url: "http://evil.example/a.exe", sha256: VALID_SHA }, "0.9.0").reason,
    "insecure_download_url"
  );
  assert.equal(
    evaluateReleaseManifest({ version: "1.0.0", download_url: "https://muntru.me/a.exe", sha256: "short" }, "0.9.0").reason,
    "invalid_sha256"
  );
});

test("verifySha256Hex validates exact digest", async () => {
  const data = new TextEncoder().encode("mmt-sync-test");
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  assert.equal(await verifySha256Hex(data, hex), true);
  assert.equal(await verifySha256Hex(data, "0".repeat(64)), false);
});
