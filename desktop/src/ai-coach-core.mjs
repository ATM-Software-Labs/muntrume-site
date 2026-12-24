/**
 * MMT Sync · Post-Session AI Coach Core (pure ES module, 0 external deps).
 *
 * Summarizes .ibt laps & corners into a structured SessionReport JSON +
 * concise technical chat prompt + optional voice cue (disabled by default).
 */

function extractValidLapSec(lap) {
  if (typeof lap === "number" || typeof lap === "string") {
    const n = Number(lap);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  if (lap && typeof lap === "object") {
    if (lap.isValid === false || lap.isIncomplete === true || lap.yellowFlag === true || lap.offTrack === true) {
      return null;
    }
    const n = Number(lap.timeSec ?? lap.lapTimeSec ?? lap.sec);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

export function buildSessionReport({
  car = "",
  track = "",
  season = "27S1",
  laps = [],
  corners = [],
  voiceEnabled = false,
  strategy = null,
} = {}) {
  const rawLaps = Array.isArray(laps) ? laps : [];
  const validLaps = rawLaps.map(extractValidLapSec).filter((n) => n !== null);
  const ignoredLapCount = rawLaps.length - validLaps.length;
  const strategySummary =
    strategy && typeof strategy === "object"
      ? `${strategy.badge || "KEEP"}: ${strategy.summary || ""}`.trim()
      : null;
  if (validLaps.length === 0) {
    return {
      status: "empty",
      car: String(car || ""),
      track: String(track || ""),
      season: String(season || "27S1"),
      lapCount: 0,
      ignoredLapCount,
      bestLapSec: null,
      avgLapSec: null,
      consistencyPct: null,
      topLossCorner: null,
      corners: [],
      strategySummary,
      prompt: "",
      voiceCue: null,
    };
  }

  const bestLapSec = Math.min(...validLaps);
  const avgLapSec = validLaps.reduce((a, b) => a + b, 0) / validLaps.length;
  const spread = avgLapSec - bestLapSec;
  const consistencyPct = Math.max(0, Math.min(100, Math.round((1 - spread / Math.max(1, bestLapSec)) * 1000) / 10));

  const sortedCorners = (Array.isArray(corners) ? corners : [])
    .filter((c) => c && typeof c === "object")
    .map((c) => ({
      name: String(c.name || "Corner"),
      lossSec: Number(c.lossSec || 0) || 0,
      phase: ["braking", "apex", "exit"].includes(c.phase) ? c.phase : "braking",
      note: String(c.note || "").trim(),
    }))
    .sort((a, b) => b.lossSec - a.lossSec);

  const topLossCorner = sortedCorners[0] || null;
  const prompt = [
    `Sesión ${car || "GT3"} en ${track || "circuito"} (${season}).`,
    `Vueltas: ${validLaps.length} · Mejor: ${bestLapSec.toFixed(3)}s · Consistencia: ${consistencyPct}%.`,
    topLossCorner
      ? `Mayor pérdida en ${topLossCorner.name} (+${topLossCorner.lossSec.toFixed(3)}s, fase: ${topLossCorner.phase}).`
      : "Sin desglose de curvas disponible.",
    "Dame 2 ajustes concretos de pilotaje o setup.",
  ].join(" ");

  const voiceCue =
    voiceEnabled && topLossCorner
      ? `${topLossCorner.name}: pierdes ${topLossCorner.lossSec.toFixed(2)} segundos en ${topLossCorner.phase}.`
      : null;

  return {
    status: "ready",
    car: String(car || ""),
    track: String(track || ""),
    season: String(season || "27S1"),
    lapCount: validLaps.length,
    ignoredLapCount,
    bestLapSec: Number(bestLapSec.toFixed(3)),
    avgLapSec: Number(avgLapSec.toFixed(3)),
    consistencyPct,
    topLossCorner,
    corners: sortedCorners,
    strategySummary,
    prompt,
    voiceCue,
  };
}
