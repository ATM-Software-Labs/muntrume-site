/**
 * Muntru Bot · Idempotent Setup/Lap Sync Queue & Pack Status Summary.
 *
 * Pure ES module (0 D1 reads, 0 extra bindings in muntru-bot.wrangler.jsonc).
 * Never exposes tokens or local Windows paths in status summaries.
 */

export function createBatchKey({ season = "27S1", car = "ALL", week = "ALL", sha256List = [] } = {}) {
  const sorted = [...new Set((sha256List || []).map((h) => String(h).trim()).filter(Boolean))].sort();
  return `${String(season).toUpperCase()}:${String(car).toUpperCase()}:${String(week).toUpperCase()}:${sorted.length}:${sorted[0]?.slice(0, 12) || "empty"}`;
}

export function shouldAnnounceBatch(state = {}, batchKey = "", sha256List = []) {
  if (!batchKey) return false;
  const seenBatches = new Set(Array.isArray(state.seenBatches) ? state.seenBatches : []);
  if (seenBatches.has(batchKey)) return false;

  const seenHashes = new Set(Array.isArray(state.seenHashes) ? state.seenHashes : []);
  const incoming = (sha256List || []).map((h) => String(h).trim()).filter(Boolean);
  if (incoming.length > 0 && incoming.every((h) => seenHashes.has(h))) {
    return false;
  }
  return true;
}

export function recordBatchResult(
  state = {},
  {
    batchKey = "",
    totalFiles = 0,
    failedFiles = 0,
    activeDrivers = [],
    sha256List = [],
    at = new Date().toISOString(),
  } = {},
) {
  const seenBatches = new Set(Array.isArray(state.seenBatches) ? state.seenBatches : []);
  if (batchKey) seenBatches.add(batchKey);

  const seenHashes = new Set(Array.isArray(state.seenHashes) ? state.seenHashes : []);
  for (const h of sha256List || []) {
    const clean = String(h).trim();
    if (clean) seenHashes.add(clean);
  }

  return {
    lastBatchKey: batchKey || state.lastBatchKey || null,
    lastBatchAt: at,
    totalFiles: Number(totalFiles) || 0,
    failedFiles: Number(failedFiles) || 0,
    activeDrivers: [...new Set((activeDrivers || []).map((d) => String(d).trim()).filter(Boolean))],
    seenBatches: [...seenBatches].slice(-200),
    seenHashes: [...seenHashes].slice(-5000),
  };
}

export function formatPackStatusSummary(state = {}) {
  const lastBatch = state.lastBatchKey || "ninguno";
  const total = Number(state.totalFiles || 0);
  const failed = Number(state.failedFiles || 0);
  const drivers = Array.isArray(state.activeDrivers) ? state.activeDrivers.length : 0;
  return {
    lastBatch,
    lastBatchAt: state.lastBatchAt || null,
    totalFiles: total,
    failedFiles: failed,
    activeDrivers: drivers,
    summary: `Lote: ${lastBatch} · Archivos: ${total} · Pilotos activos: ${drivers} · Fallos: ${failed}`,
  };
}
