/**
 * Pure reference guard & compact offline lap package exporter for Hotlap Studio / Coach AI.
 * Prevents false corner deltas (e.g. Monza lap vs Fuji Speedway reference) and filters lap 0 / out-laps / in-laps.
 */

function norm(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

export function validateReferenceMatch(session = {}, reference = null) {
  if (!reference || (!reference.trackId && !reference.trackName)) {
    return { ok: false, status: "missing_reference", label: "Sin referencia", allowDeltas: false };
  }
  const sTrack = norm(session.trackId || session.trackName);
  const rTrack = norm(reference.trackId || reference.trackName);
  if (!sTrack || !rTrack || sTrack !== rTrack) {
    return { ok: false, status: "track_mismatch", label: "Circuito distinto", allowDeltas: false };
  }
  const sCar = norm(session.carId || session.carPath);
  const rCar = norm(reference.carId || reference.carPath);
  if (sCar && rCar && sCar !== rCar) {
    return { ok: true, status: "same_track_diff_car", label: "Mismo circuito · otro coche", allowDeltas: true };
  }
  return { ok: true, status: "exact", label: "Exacta", allowDeltas: true };
}

export function filterCleanLapSamples(laps = []) {
  return (Array.isArray(laps) ? laps : []).filter((l) => {
    if (!l) return false;
    const lapNum = Number(l.lapNumber ?? l.lap ?? 0);
    if (!Number.isFinite(lapNum) || lapNum <= 0) return false; // filter lap 0
    if (l.outLap || l.inLap || l.invalid || l.inPit) return false;
    const t = Number(l.lapTimeSec ?? l.timeSec ?? 0);
    return Number.isFinite(t) && t > 0;
  });
}

export function exportCompactLapPackage(lap = {}, meta = {}) {
  const samples = Array.isArray(lap.samples) ? lap.samples : [];
  const compact = samples
    .filter((s) => s && Number.isFinite(Number(s.lapDistPct)))
    .map((s) => ({
      d: Math.max(0, Math.min(1, Number(Number(s.lapDistPct).toFixed(4)))),
      v: Number.isFinite(Number(s.speedKph)) ? Number(Number(s.speedKph).toFixed(1)) : 0,
      b: Number.isFinite(Number(s.brake)) ? Number(Number(s.brake).toFixed(3)) : 0,
      t: Number.isFinite(Number(s.throttle)) ? Number(Number(s.throttle).toFixed(3)) : 0,
      g: Number.isFinite(Number(s.gear)) ? Math.round(Number(s.gear)) : 0,
      dt: Number.isFinite(Number(s.deltaSec)) ? Number(Number(s.deltaSec).toFixed(3)) : 0,
    }))
    .sort((a, b) => a.d - b.d);

  return {
    version: 1,
    trackId: String(meta.trackId || ""),
    carId: String(meta.carId || ""),
    lapNumber: Number(lap.lapNumber ?? lap.lap ?? 0),
    lapTimeSec: Number.isFinite(Number(lap.lapTimeSec)) ? Number(Number(lap.lapTimeSec).toFixed(3)) : null,
    sampleCount: compact.length,
    samples: compact,
  };
}
