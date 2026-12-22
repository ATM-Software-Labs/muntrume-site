/**
 * Muntru Bot · Unified Observability & Diagnostics Snapshot (0 D1 reads, 0 extra bindings).
 */

export function sanitizeErrorMessage(err) {
  if (!err) return null;
  const raw = typeof err === "string" ? err : String(err?.message || err);
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/[A-Za-z]:\\Users\\[^\s"'`]+/gi, "[LOCAL_PATH]")
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]{2,}/g, "[EMAIL]")
    .slice(0, 160);
}

export function buildDiagnosticsSnapshot({
  lapsCount = 0,
  lastLapsCursor = null,
  iracePlanSource = "fallback",
  iracePlanAgeMs = null,
  lastBatch27S1 = null,
  lastForumDispatchId = null,
  lastError = null,
  now = new Date(),
} = {}) {
  return {
    ok: true,
    checkedAt: now.toISOString(),
    laps: {
      count: Number(lapsCount) || 0,
      lastCursor: lastLapsCursor ? String(lastLapsCursor) : null,
    },
    iracePlan: {
      source: String(iracePlanSource || "fallback"),
      cacheAgeMs: Number.isFinite(Number(iracePlanAgeMs)) ? Math.max(0, Math.round(Number(iracePlanAgeMs))) : null,
    },
    setups27S1: {
      lastBatch: lastBatch27S1 ? String(lastBatch27S1) : null,
    },
    forumDispatch: {
      lastId: lastForumDispatchId ? String(lastForumDispatchId) : null,
    },
    lastError: sanitizeErrorMessage(lastError),
  };
}
