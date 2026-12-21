/**
 * Muntrume Motorsport · Digest Freshness Filter, Weekly Dispatch Builder & Send Guard.
 *
 * Pure ES module (0 D1 reads, 0 extra bindings in muntru-bot.wrangler.jsonc).
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Filters a static "Último despacho" entry so stale articles (e.g. 2026-11-04 Le Mans)
 * are omitted rather than repeated in the daily briefing.
 *
 * Modes: "off" | "latest-fresh" | "weekly-digest"
 */
export function filterFreshDispatch(
  dispatch,
  { mode = "latest-fresh", maxAgeDays = 7, now = new Date() } = {},
) {
  if (mode === "off") return null;
  if (!dispatch || typeof dispatch !== "object") return null;
  const rawDate = dispatch.date || dispatch.publishedAt || dispatch.updatedAt;
  if (!rawDate) return null;

  const ts = Date.parse(String(rawDate));
  if (!Number.isFinite(ts)) return null;

  const ageDays = (now.getTime() - ts) / DAY_MS;
  if (ageDays > maxAgeDays || ageDays < -1) {
    return null;
  }
  return dispatch;
}

/**
 * Builds a concise Spanish dispatch summary from real recent team results
 * (including Mateo Berbis individual sessions linked to the team).
 * Returns null if there are no recent results.
 */
export function buildWeeklyDispatch(results = [], { now = new Date() } = {}) {
  const list = Array.isArray(results) ? results.filter((r) => r && typeof r === "object") : [];
  if (list.length === 0) return null;

  let totalIrDelta = 0;
  let totalIncidents = 0;
  const drivers = new Set();
  const tracks = new Map();

  for (const r of list) {
    totalIrDelta += Number(r.irDelta || 0) || 0;
    totalIncidents += Number(r.incidents || 0) || 0;
    if (r.driver) drivers.add(String(r.driver));
    if (r.track) tracks.set(String(r.track), (tracks.get(String(r.track)) || 0) + 1);
  }

  let topTrack = "";
  let topCount = 0;
  for (const [track, count] of tracks.entries()) {
    if (count > topCount) {
      topTrack = track;
      topCount = count;
    }
  }

  const deltaSign = totalIrDelta >= 0 ? "+" : "";
  const dateLabel = now.toISOString().slice(0, 10);
  const parts = [
    `Resumen del equipo (${dateLabel}): ${list.length} carrera${list.length === 1 ? "" : "s"}`,
    `iR ${deltaSign}${totalIrDelta}`,
    `${totalIncidents}x inc`,
  ];
  if (topTrack) parts.push(`circuito principal: ${topTrack}`);
  if (drivers.size > 0) parts.push(`pilotos: ${[...drivers].join(", ")}`);

  return {
    title: `Despacho · ${dateLabel}`,
    date: dateLabel,
    summary: parts.join(" · "),
    count: list.length,
    totalIrDelta,
    totalIncidents,
    drivers: [...drivers],
  };
}

/**
 * Decides whether the automatic daily digest should be posted.
 * Suppresses empty/unchanged runs and supports "off" | "weekly" | "delta".
 */
export function shouldSendDailyDigest({
  previousFingerprint = "",
  nextFingerprint = "",
  racesCount = 0,
  frequency = "delta",
  now = new Date(),
} = {}) {
  if (frequency === "off") return false;
  if (!nextFingerprint) return false;
  if (previousFingerprint === nextFingerprint) return false;
  if (frequency === "weekly") {
    return now.getUTCDay() === 1; // Monday only
  }
  return Number(racesCount) > 0;
}
