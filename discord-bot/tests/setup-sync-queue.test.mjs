import assert from "node:assert/strict";
import test from "node:test";
import {
  createBatchKey,
  formatPackStatusSummary,
  recordBatchResult,
  shouldAnnounceBatch,
} from "../../workers/muntru-bot/setup-sync-queue.mjs";

test("setup-sync-queue deduplicates batches by batchKey and sha256", () => {
  const hashes = ["aaa111", "bbb222"];
  const key = createBatchKey({ season: "27S1", car: "FE296", week: "W01", sha256List: hashes });
  assert.equal(shouldAnnounceBatch({}, key, hashes), true);

  const next = recordBatchResult({}, {
    batchKey: key,
    totalFiles: 2,
    failedFiles: 0,
    activeDrivers: ["#16", "#1", "#22"],
    sha256List: hashes,
    at: "2026-12-22T12:00:00.000Z",
  });

  assert.equal(shouldAnnounceBatch(next, key, hashes), false);
  assert.equal(shouldAnnounceBatch(next, "OTHER_KEY", hashes), false);
  assert.equal(shouldAnnounceBatch(next, "NEW_KEY", ["ccc333"]), true);

  const summary = formatPackStatusSummary(next);
  assert.equal(summary.totalFiles, 2);
  assert.equal(summary.activeDrivers, 3);
  assert.equal(summary.failedFiles, 0);
  assert.match(summary.summary, /Pilotos activos: 3/);
});
