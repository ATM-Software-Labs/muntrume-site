import assert from "node:assert/strict";
import test from "node:test";
import {
  SYNC_PACKAGES,
  createSyncStatusTracker,
  encodeSetupApiPath,
  planBatchSync,
  selectSyncPackage,
  shouldRetryStatus,
  validateApiBaseUrl,
  verifyTeamMembership,
} from "./mmt-sync-guard.mjs";

const NOW = Date.parse("2026-12-22T12:00:00.000Z");

test("verifyTeamMembership allows active non-expired members and blocks invalid/revoked/expired", () => {
  const ok = verifyTeamMembership(
    { memberId: "16", role: "driver", status: "active", expiresAt: "2027-01-01T00:00:00.000Z" },
    { nowMs: NOW }
  );
  assert.equal(ok.allowed, true);

  assert.equal(verifyTeamMembership(null, { nowMs: NOW }).reason, "missing_claim");
  assert.equal(
    verifyTeamMembership(
      { memberId: "22", status: "active", expiresAt: "2027-01-01T00:00:00.000Z" },
      { nowMs: NOW, revokedIds: ["22"] }
    ).reason,
    "revoked"
  );
  assert.equal(
    verifyTeamMembership(
      { memberId: "1", status: "active", expiresAt: "2026-12-01T00:00:00.000Z" },
      { nowMs: NOW }
    ).reason,
    "expired"
  );
  assert.equal(
    verifyTeamMembership(
      { memberId: "1", status: "pending", expiresAt: "2027-01-01T00:00:00.000Z" },
      { nowMs: NOW }
    ).reason,
    "inactive"
  );
});

test("planBatchSync skips existing sha256 hashes and chunks into bounded batches", () => {
  const files = [
    { name: "a.sto", sha256: "h1" },
    { name: "b.sto", sha256: "h2" },
    { name: "c.sto", sha256: "h3" },
    { name: "d.sto", sha256: "h4" },
  ];
  const plan = planBatchSync(files, ["h2"], { batchSize: 2 });
  assert.equal(plan.total, 4);
  assert.equal(plan.skippedCount, 1);
  assert.equal(plan.toSyncCount, 3);
  assert.equal(plan.batchCount, 2);
  assert.equal(plan.batches[0].length, 2);
  assert.equal(plan.batches[1].length, 1);
});

test("shouldRetryStatus and createSyncStatusTracker track bounded retries and failure reasons", () => {
  assert.equal(shouldRetryStatus(429, 0, 3), true);
  assert.equal(shouldRetryStatus(503, 1, 3), true);
  assert.equal(shouldRetryStatus(400, 0, 3), false);
  assert.equal(shouldRetryStatus(503, 3, 3), false);

  const tracker = createSyncStatusTracker();
  tracker.start(3, "2026-12-22T12:00:00.000Z");
  tracker.markSynced("sha_1");
  tracker.markSkipped();
  tracker.markFailed("http_503");
  tracker.finish();
  const snap = tracker.snapshot();
  assert.equal(snap.status, "partial_error");
  assert.equal(snap.done, 2);
  assert.equal(snap.skipped, 1);
  assert.equal(snap.failed, 1);
  assert.equal(snap.lastSha256, "sha_1");
  assert.equal(snap.lastError, "http_503");
});

test("encodeSetupApiPath safely encodes spaces/subfolders and rejects traversal", () => {
  assert.equal(validateApiBaseUrl("https://api.muntru.me").valid, true);
  assert.equal(validateApiBaseUrl("ftp://bad.host").valid, false);

  const ok = encodeSetupApiPath(
    "https://api.muntru.me/setups/",
    "v8supercars holden2019/MMT by Muntrume/26S4/WEEK 12/Knockhill Racing/MMT_V8SUPE_KNC_R_W.sto"
  );
  assert.equal(ok.ok, true);
  assert.equal(
    ok.endpoint,
    "https://api.muntru.me/setups/v8supercars%20holden2019/MMT%20by%20Muntrume/26S4/WEEK%2012/Knockhill%20Racing/MMT_V8SUPE_KNC_R_W.sto"
  );

  const bad = encodeSetupApiPath("https://api.muntru.me", "../secret");
  assert.equal(bad.ok, false);
  assert.equal(bad.recoverable, true);
});

test("selectSyncPackage gates 27S1-Active, MMT_Vault_Archive, and Full-Team by active membership", () => {
  assert.deepEqual(SYNC_PACKAGES, ["27S1-Active", "MMT_Vault_Archive", "Full-Team"]);
  const activeClaim = { memberId: "16", status: "active", expiresAt: "2027-01-01T00:00:00.000Z" };
  const nowMs = Date.parse("2026-12-22T12:00:00.000Z");

  const full = selectSyncPackage("Full-Team", activeClaim, { nowMs });
  assert.equal(full.allowed, true);
  assert.deepEqual(full.roots, ["27S1", "MMT_Vault_Archive"]);

  const archive = selectSyncPackage("MMT_Vault_Archive", activeClaim, { nowMs });
  assert.deepEqual(archive.roots, ["MMT_Vault_Archive"]);

  const denied = selectSyncPackage("27S1-Active", activeClaim, { nowMs, revokedIds: ["16"] });
  assert.equal(denied.allowed, false);
  assert.equal(denied.reason, "revoked");
});
