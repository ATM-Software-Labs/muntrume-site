/**
 * MMT Sync · Auto-Reference Resolver by (trackId, carId) (pure ES module, 0 deps).
 * Priority:
 * 1) Manual override saved for (trackId, carId)
 * 2) Exact match (trackId + carId)
 * 3) Same class + same track
 * 4) Explicit missing state
 */

function comboKey(trackId, carId) {
  return `${String(trackId || "").trim().toLowerCase()}::${String(carId || "").trim().toLowerCase()}`;
}

export function resolveReference({
  trackId = "",
  carId = "",
  carClass = "",
  references = [],
  overrides = {},
} = {}) {
  const tId = String(trackId || "").trim().toLowerCase();
  const cId = String(carId || "").trim().toLowerCase();
  const cls = String(carClass || "").trim().toLowerCase();
  const list = Array.isArray(references) ? references : [];

  if (!tId || !cId) {
    return { status: "missing", source: "none", reference: null, key: comboKey(tId, cId) };
  }

  const key = comboKey(tId, cId);
  const overrideId = overrides && typeof overrides === "object" ? overrides[key] : null;
  if (overrideId) {
    const manual = list.find((r) => r && r.id === overrideId);
    if (manual) {
      return { status: "ready", source: "manual_override", reference: manual, key };
    }
  }

  const exact = list.find(
    (r) =>
      r &&
      String(r.trackId || "").trim().toLowerCase() === tId &&
      String(r.carId || "").trim().toLowerCase() === cId,
  );
  if (exact) {
    return { status: "ready", source: "exact", reference: exact, key };
  }

  if (cls) {
    const sameClass = list.find(
      (r) =>
        r &&
        String(r.trackId || "").trim().toLowerCase() === tId &&
        String(r.carClass || "").trim().toLowerCase() === cls,
    );
    if (sameClass) {
      return { status: "ready", source: "same_class", reference: sameClass, key };
    }
  }

  return { status: "missing", source: "none", reference: null, key };
}

export function setManualOverride(overrides = {}, trackId = "", carId = "", referenceId = "") {
  const next = { ...(overrides && typeof overrides === "object" ? overrides : {}) };
  const key = comboKey(trackId, carId);
  if (!referenceId) delete next[key];
  else next[key] = String(referenceId);
  return next;
}

export function formatReferenceOriginBadge(resolved) {
  const src = resolved && typeof resolved === "object" ? resolved.source : "none";
  if (src === "manual_override") return { label: "Manual", tone: "amber" };
  if (src === "exact") return { label: "Exacta", tone: "emerald" };
  if (src === "same_class") return { label: "Clase", tone: "sky" };
  return { label: "Sin referencia", tone: "muted" };
}
