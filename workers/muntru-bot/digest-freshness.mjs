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

/**
 * Selects the latest `race-forum` item not emitted within the last `windowMs` (default 24h),
 * deduplicating strictly by `id` or `url`. Returns `null` when nothing fresh is available.
 */
export function selectDailyForumDispatch(
  items = [],
  { emittedIds = [], emittedUrls = [], emittedHistory = [], windowMs = DAY_MS, now = new Date() } = {},
) {
  const list = Array.isArray(items) ? items.filter((item) => item && typeof item === "object") : [];
  if (list.length === 0) return null;

  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const blockedIds = new Set((emittedIds || []).map((v) => String(v).trim()).filter(Boolean));
  const blockedUrls = new Set((emittedUrls || []).map((v) => String(v).trim().toLowerCase()).filter(Boolean));

  for (const h of Array.isArray(emittedHistory) ? emittedHistory : []) {
    if (!h || typeof h !== "object") continue;
    const emittedAt = Date.parse(String(h.emittedAt || h.date || ""));
    if (!Number.isFinite(emittedAt) || nowMs - emittedAt <= windowMs) {
      if (h.id) blockedIds.add(String(h.id).trim());
      if (h.url) blockedUrls.add(String(h.url).trim().toLowerCase());
    }
  }

  const candidates = list.filter((item) => {
    const id = item.id ? String(item.id).trim() : "";
    const url = item.url ? String(item.url).trim().toLowerCase() : "";
    if (!id && !url) return false;
    if (id && blockedIds.has(id)) return false;
    if (url && blockedUrls.has(url)) return false;
    return true;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const ta = Date.parse(String(a.publishedAt || a.date || a.updatedAt || a.createdAt || "")) || 0;
    const tb = Date.parse(String(b.publishedAt || b.date || b.updatedAt || b.createdAt || "")) || 0;
    return tb - ta;
  });

  return candidates[0];
}
