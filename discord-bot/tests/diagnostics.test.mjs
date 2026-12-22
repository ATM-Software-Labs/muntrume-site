import assert from "node:assert/strict";
import test from "node:test";
import { buildDiagnosticsSnapshot, sanitizeErrorMessage } from "../../workers/muntru-bot/diagnostics.mjs";
import { createCircuitBreaker, retryBackoffWithJitterMs } from "../../workers/pilotos-proxy/normalizer.mjs";
import { addMaskLayer, createLayerHistory, migrateLegacySkin, removeLayer } from "../../src/lib/skins/layer-stack.mjs";

test("circuit breaker opens after threshold and recovers after cooldown", () => {
  const cb = createCircuitBreaker({ failureThreshold: 2, cooldownMs: 1000 });
  assert.equal(cb.canRequest(0), true);
  cb.recordFailure(0);
  assert.equal(cb.canRequest(100), true);
  cb.recordFailure(100);
  assert.equal(cb.canRequest(500), false);
  assert.equal(cb.canRequest(1200), true);
  cb.recordSuccess();
  assert.equal(cb.state(1200).failures, 0);
  assert.ok(retryBackoffWithJitterMs(2, { rand: () => 0.5 }) >= 1000);
});

test("createLayerHistory blocks silent legacy-base removal and supports undo/redo", () => {
  const base = migrateLegacySkin({ id: "old" });
  const hist = createLayerHistory(base);
  const withMask = addMaskLayer(hist.current(), { id: "m1" });
  hist.commit(withMask);
  assert.equal(hist.current().length, 2);
  assert.throws(() => hist.commit(removeLayer(hist.current(), "old")));
  hist.undo();
  assert.equal(hist.current().length, 1);
  hist.redo();
  assert.equal(hist.current().length, 2);
});

test("diagnostics snapshot sanitizes tokens, paths, and emails", () => {
  const clean = sanitizeErrorMessage("Bearer secret123 failed at C:\\Users\\Alberto\\x.sto for a@b.com");
  assert.doesNotMatch(clean, /secret123|Alberto|a@b\.com/);
  const snap = buildDiagnosticsSnapshot({
    lapsCount: 42,
    lastLapsCursor: "cur_99",
    iracePlanSource: "live",
    iracePlanAgeMs: 1200,
    lastBatch27S1: "27S1:FE296:W01:10",
    lastForumDispatchId: "f2",
    lastError: "Bearer tok123",
  });
  assert.equal(snap.ok, true);
  assert.equal(snap.laps.count, 42);
  assert.equal(snap.iracePlan.source, "live");
  assert.doesNotMatch(snap.lastError, /tok123/);
});
