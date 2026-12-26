/**
 * Pure pace & simulated Elo estimator for Practice / Test Drive / Hosted sessions.
 * Zero dependencies.
 */

export function computeCleanPace(laps) {
  const clean = (Array.isArray(laps) ? laps : [])
    .filter((l) => l && !l.inPit && !l.incident && !l.invalid && Number.isFinite(l.lapTimeSec) && l.lapTimeSec > 0)
    .map((l) => l.lapTimeSec)
    .sort((a, b) => a - b);

  if (clean.length === 0) return { count: 0, bestSec: null, medianSec: null, meanSec: null };
  const mid = Math.floor(clean.length / 2);
  const medianSec = clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  const meanSec = clean.reduce((acc, v) => acc + v, 0) / clean.length;
  return {
    count: clean.length,
    bestSec: Number(clean[0].toFixed(3)),
    medianSec: Number(medianSec.toFixed(3)),
    meanSec: Number(meanSec.toFixed(3)),
  };
}

export function projectPositionByPace(playerPaceSec, rivalPaceSecs) {
  if (!Number.isFinite(playerPaceSec) || playerPaceSec <= 0) return null;
  const rivals = (Array.isArray(rivalPaceSecs) ? rivalPaceSecs : []).filter((t) => Number.isFinite(t) && t > 0);
  const fasterCount = rivals.filter((t) => t < playerPaceSec).length;
  return fasterCount + 1;
}

export function smoothEmaDelta(prevEma, nextDelta, alpha = 0.25) {
  const a = Math.max(0.01, Math.min(1, Number(alpha) || 0.25));
  if (!Number.isFinite(nextDelta)) return Number.isFinite(prevEma) ? prevEma : 0;
  if (!Number.isFinite(prevEma)) return Number(nextDelta.toFixed(2));
  return Number((prevEma + a * (nextDelta - prevEma)).toFixed(2));
}

export function buildShadowRaceMetrics({ sessionBaseIr, theoreticalDelta, playerPaceSec, classRefPaceSec, validLaps = 0 } = {}) {
  const laps = Math.max(0, Math.floor(Number(validLaps) || 0));
  const confidence = laps >= 5 ? "high" : laps >= 2 ? "medium" : "low";
  const classPaceDeltaSec =
    Number.isFinite(playerPaceSec) && Number.isFinite(classRefPaceSec) && playerPaceSec > 0 && classRefPaceSec > 0
      ? Number((playerPaceSec - classRefPaceSec).toFixed(3))
      : null;

  return {
    irRatingDisplay: Number.isFinite(sessionBaseIr) ? Math.round(sessionBaseIr) : 0,
    visibleDelta: 0,
    shadowIrDelta: Number.isFinite(theoreticalDelta) ? Math.round(theoreticalDelta) : 0,
    classPaceDeltaSec,
    confidence,
    validLaps: laps,
  };
}
