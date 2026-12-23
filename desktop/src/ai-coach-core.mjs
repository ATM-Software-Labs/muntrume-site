/**
 * MMT Sync · Post-Session AI Coach Core (pure ES module, 0 external deps).
 *
 * Summarizes .ibt laps & corners into a structured SessionReport JSON +
 * concise technical chat prompt + optional voice cue (disabled by default).
 */

export function buildSessionReport({
  car = "",
  track = "",
  season = "27S1",
  laps = [],
  corners = [],
  voiceEnabled = false,
} = {}) {
  const validLaps = (Array.isArray(laps) ? laps : []).filter((l) => Number.isFinite(Number(l)) && Number(l) > 0).map(Number);
  if (validLaps.length === 0) {
    return {
      status: "empty",
      car: String(car || ""),
      track: String(track || ""),
      season: String(season || "27S1"),
      lapCount: 0,
      bestLapSec: null,
      avgLapSec: null,
      consistencyPct: null,
      topLossCorner: null,
      corners: [],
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
    bestLapSec: Number(bestLapSec.toFixed(3)),
    avgLapSec: Number(avgLapSec.toFixed(3)),
    consistencyPct,
    topLossCorner,
    corners: sortedCorners,
    prompt,
    voiceCue,
  };
}
