/**
 * MMT Sync · Bidirectional Video <-> Telemetry Sync Helper (pure ES module, 0 deps).
 * Maps video playback time to `lapDistPct` (0..1) and back with a manual start offset.
 */

export function videoTimeToLapDist({
  videoTimeSec = 0,
  lapDurationSec = 0,
  offsetSec = 0,
  loop = false,
} = {}) {
  const dur = Number(lapDurationSec);
  if (!Number.isFinite(dur) || dur <= 0) return null;
  const raw = (Number(videoTimeSec) || 0) - (Number(offsetSec) || 0);
  if (loop) {
    const wrapped = ((raw % dur) + dur) % dur;
    return Number((wrapped / dur).toFixed(5));
  }
  return Number(Math.max(0, Math.min(1, raw / dur)).toFixed(5));
}

export function lapDistToVideoTime({
  lapDistPct = 0,
  lapDurationSec = 0,
  offsetSec = 0,
} = {}) {
  const dur = Number(lapDurationSec);
  if (!Number.isFinite(dur) || dur <= 0) return null;
  const pct = Math.max(0, Math.min(1, Number(lapDistPct) || 0));
  return Number((pct * dur + (Number(offsetSec) || 0)).toFixed(3));
}
