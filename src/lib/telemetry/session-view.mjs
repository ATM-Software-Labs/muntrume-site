/**
 * Vista web de telemetría por sesión (Practice / Qualy / Race).
 * Nunca devuelve NaN, undefined ni métricas duplicadas.
 */

export function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function classifySessionKind(sessionType) {
  const t = String(sessionType || "").toLowerCase();
  if (t.includes("qualif")) return "qualy";
  if (t.includes("race")) return "race";
  return "practice";
}

export function formatLapSafe(seconds) {
  const n = finiteNumber(seconds);
  if (n === null || n <= 0) return "--:--.---";
  const mins = Math.floor(n / 60);
  const secs = n % 60;
  const text = `${mins}:${secs.toFixed(3).padStart(6, "0")}`;
  if (/nan|undefined|infinity/i.test(text)) return "--:--.---";
  return text;
}

export function formatDeltaSafe(seconds) {
  const n = finiteNumber(seconds);
  if (n === null) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(3)}s`;
}

export function uniqueFinite(values) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(values) ? values : []) {
    const n = finiteNumber(raw);
    if (n === null) continue;
    const key = n.toFixed(4);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

export function buildWebSessionView(input = {}, emptyCopy = {}) {
  const kind = classifySessionKind(input.sessionType);
  const laps = uniqueFinite(input.lapTimes).filter((t) => t > 0);
  const best = finiteNumber(input.bestLap);
  const last = finiteNumber(input.lastLap);
  const bestOk = best !== null && best > 0 ? best : (laps.length ? Math.min(...laps) : null);
  const lastOk = last !== null && last > 0 ? last : (laps.length ? laps[laps.length - 1] : null);
  const sectors = [0, 1, 2].map((i) => {
    const cur = finiteNumber(Array.isArray(input.sectors) ? input.sectors[i] : null);
    const ref = finiteNumber(Array.isArray(input.bestSectors) ? input.bestSectors[i] : null);
    if (cur === null || cur <= 0) return "—";
    if (ref !== null && ref > 0) return `${cur.toFixed(3)} (${formatDeltaSafe(cur - ref)})`;
    return cur.toFixed(3);
  });
  const fuel = finiteNumber(input.fuelL);
  const burn = finiteNumber(input.fuelPerLap);
  let fuelText = "—";
  if (fuel !== null && fuel >= 0) {
    fuelText = `${fuel.toFixed(1)} L`;
    if (burn !== null && burn > 0) fuelText += ` · ${burn.toFixed(2)} L/v`;
  }
  const wear = uniqueFinite(input.tireWearPct).filter((w) => w >= 0 && w <= 100);
  const wearAvg = wear.length ? wear.reduce((a, b) => a + b, 0) / wear.length : null;
  const bop = finiteNumber(input.bopDelta);
  const balance = finiteNumber(input.balance);
  const empty = laps.length === 0 && bestOk === null;
  const view = {
    kind,
    empty,
    emptyReason: empty ? String(emptyCopy[kind] || emptyCopy.practice || "") : "",
    bestLapText: formatLapSafe(bestOk),
    lastLapText: formatLapSafe(lastOk),
    deltaBestText: lastOk !== null && bestOk !== null ? formatDeltaSafe(lastOk - bestOk) : "—",
    deltaBopText: bop !== null ? formatDeltaSafe(bop) : "—",
    sectorsText: sectors,
    fuelText,
    degradationText: wearAvg === null || !Number.isFinite(wearAvg) ? "—" : `${Math.round(wearAvg)}%`,
    balanceText: balance === null ? "—" : balance.toFixed(2),
    lapCount: laps.length,
  };
  const blob = JSON.stringify(view);
  if (/NaN|undefined|Infinity/.test(blob)) {
    throw new Error("session view leaked invalid numeric text");
  }
  return view;
}
