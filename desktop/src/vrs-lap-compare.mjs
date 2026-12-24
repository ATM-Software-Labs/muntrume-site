/**
 * MMT Sync · VRS-style Lap Comparator (pure ES module, 0 external deps).
 *
 * Resamples user and reference (pro) laps onto a uniform `lapDistPct` (0..1) grid,
 * computes speed/throttle/brake/gear deltas and cumulative time loss segments.
 */

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Handles S/F line wrap-around (e.g. 0.99 -> 0.01 at lap start) by keeping
 * the longest monotonic lap segment and dropping pre-start lead-in samples.
 */
export function unwrapLapSamples(samples = []) {
  const cleaned = (Array.isArray(samples) ? samples : [])
    .filter((s) => s && Number.isFinite(Number(s.lapDistPct)))
    .map((s) => ({
      lapDistPct: Math.max(0, Math.min(1, Number(s.lapDistPct))),
      speedKph: Number(s.speedKph ?? s.speed ?? 0) || 0,
      throttle: Number(s.throttle ?? 0) || 0,
      brake: Number(s.brake ?? 0) || 0,
      gear: Math.round(Number(s.gear ?? 0) || 0),
      timeSec: Number(s.timeSec ?? 0) || 0,
    }));

  if (cleaned.length < 2) return cleaned;

  const segments = [[]];
  for (const sample of cleaned) {
    const curSeg = segments[segments.length - 1];
    if (curSeg.length > 0) {
      const prev = curSeg[curSeg.length - 1];
      if (prev.lapDistPct > 0.85 && sample.lapDistPct < 0.15) {
        segments.push([]);
      }
    }
    segments[segments.length - 1].push(sample);
  }

  let best = segments[0];
  for (const seg of segments) {
    if (seg.length > best.length) best = seg;
  }
  return best.sort((a, b) => a.lapDistPct - b.lapDistPct);
}

export function resampleByLapDist(samples = [], numPoints = 100) {
  const valid = unwrapLapSamples(samples);

  if (valid.length === 0) return [];
  const n = Math.max(2, Number(numPoints) || 100);
  const out = [];

  for (let i = 0; i < n; i += 1) {
    const target = i / (n - 1);
    let idx = valid.findIndex((s) => s.lapDistPct >= target);
    if (idx === -1) idx = valid.length - 1;
    if (idx === 0) {
      out.push({ ...valid[0], lapDistPct: target });
      continue;
    }
    const lo = valid[idx - 1];
    const hi = valid[idx];
    const span = Math.max(1e-6, hi.lapDistPct - lo.lapDistPct);
    const t = Math.max(0, Math.min(1, (target - lo.lapDistPct) / span));
    out.push({
      lapDistPct: target,
      speedKph: Number(lerp(lo.speedKph, hi.speedKph, t).toFixed(2)),
      throttle: Number(lerp(lo.throttle, hi.throttle, t).toFixed(3)),
      brake: Number(lerp(lo.brake, hi.brake, t).toFixed(3)),
      gear: t < 0.5 ? lo.gear : hi.gear,
      timeSec: Number(lerp(lo.timeSec, hi.timeSec, t).toFixed(4)),
    });
  }
  return out;
}

export function compareLapTraces(userSamples = [], refSamples = [], { numPoints = 100 } = {}) {
  const user = resampleByLapDist(userSamples, numPoints);
  const ref = resampleByLapDist(refSamples, numPoints);

  if (user.length === 0 || ref.length === 0) {
    return { status: "empty", points: [], totalDeltaSec: null, topLosses: [] };
  }

  const points = user.map((u, i) => {
    const r = ref[i];
    const deltaSec = Number((u.timeSec - r.timeSec).toFixed(4));
    return {
      lapDistPct: u.lapDistPct,
      deltaSec,
      speedDiffKph: Number((u.speedKph - r.speedKph).toFixed(2)),
      throttleDiff: Number((u.throttle - r.throttle).toFixed(3)),
      brakeDiff: Number((u.brake - r.brake).toFixed(3)),
      gearDiff: u.gear - r.gear,
    };
  });

  const topLosses = points
    .map((p, i) => ({
      lapDistPct: p.lapDistPct,
      lossSec: i === 0 ? p.deltaSec : Number((p.deltaSec - points[i - 1].deltaSec).toFixed(4)),
      speedDiffKph: p.speedDiffKph,
    }))
    .filter((p) => p.lossSec > 0)
    .sort((a, b) => b.lossSec - a.lossSec)
    .slice(0, 5);

  return {
    status: "ready",
    points,
    totalDeltaSec: points[points.length - 1].deltaSec,
    topLosses,
  };
}
