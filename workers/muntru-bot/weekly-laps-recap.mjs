/**
 * Weekly bilingual (ES/EN) recap of team laps from the existing BoP/laps cache.
 * 0 D1 reads, 0 extra bindings. Posts at most once per season week.
 * Anonymous: brand + lap time only. Never driver names.
 */
import { resolveActiveWeekNum } from "./weekly-briefing.mjs";
import { isAutomatedPostBlocked, CHANNEL_ROUTES } from "./channel-policy.mjs";
import { trackKey } from "./guides-hotlaps.mjs";

export const WEEKLY_LAPS_RECAP_KEY = "weekly_laps_recap_last_week";

function weekTracks(weeklyData, weekNum) {
  const w = (weeklyData?.weeks || []).find((x) => Number(x.weekNum) === Number(weekNum));
  return Array.isArray(w?.tracks) ? w.tracks : [];
}

function lapMatchesWeek(lap, tracks) {
  if (!tracks.length) return false;
  const lapKey = trackKey(lap.track) || String(lap.track || "").toLowerCase();
  return tracks.some((t) => {
    const k = trackKey(t);
    if (k && lapKey === k) return true;
    return String(lap.track || "").toLowerCase().includes(String(t).toLowerCase())
      || String(t).toLowerCase().includes(String(lap.track || "").toLowerCase());
  });
}

/** Best lap per category+brand for the week's tracks. */
export function summarizeWeekLaps(parsedLaps = [], tracks = []) {
  const best = new Map();
  for (const lap of Array.isArray(parsedLaps) ? parsedLaps : []) {
    if (!lap || !Number.isFinite(Number(lap.lapMs)) || Number(lap.lapMs) <= 0) continue;
    if (!lapMatchesWeek(lap, tracks)) continue;
    const cat = String(lap.category || "GT3");
    const brand = String(lap.brand || "").trim();
    if (!brand) continue;
    const key = cat + "::" + brand;
    const prev = best.get(key);
    if (!prev || Number(lap.lapMs) < Number(prev.lapMs)) {
      best.set(key, {
        category: cat,
        brand,
        lapMs: Number(lap.lapMs),
        lapFormatted: String(lap.lapFormatted || ""),
        track: String(lap.track || tracks[0] || ""),
      });
    }
  }
  return [...best.values()].sort((a, b) => a.category.localeCompare(b.category) || a.brand.localeCompare(b.brand, "en"));
}

export function buildWeeklyLapsRecapPayload({ weeklyData, parsedLaps = [], weekNum = null, origin = "https://muntru.me", now = new Date() } = {}) {
  const activeWeek = Number.isInteger(weekNum) && weekNum >= 1 && weekNum <= 13
    ? weekNum
    : resolveActiveWeekNum(weeklyData, now);
  const tracks = weekTracks(weeklyData, activeWeek);
  const rows = summarizeWeekLaps(parsedLaps, tracks);
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const trackLine = tracks.length ? tracks.join(" · ") : "—";

  const esRows = rows.length
    ? rows.map((r) => `• ${r.category} · ${r.brand} · ${r.lapFormatted || r.lapMs}`).join("\n")
    : "Sin vueltas del equipo en la caché de esta semana.";
  const enRows = rows.length
    ? rows.map((r) => `• ${r.category} · ${r.brand} · ${r.lapFormatted || r.lapMs}`).join("\n")
    : "No team laps in this week's cache.";

  const content = [
    `**Vueltas del equipo · Semana ${activeWeek}**`,
    trackLine,
    esRows,
    "",
    `**Team laps · Week ${activeWeek}**`,
    trackLine,
    enRows,
    "",
    `<${site}/bop/> · \`/bop-laps\``,
  ].join("\n").slice(0, 1900);

  return {
    weekNum: activeWeek,
    lapCount: rows.length,
    payload: { content, flags: 4, allowed_mentions: { parse: [] } },
  };
}

export async function maybeSendWeeklyLapsRecap({
  env = {},
  api,
  store,
  weeklyData,
  parsedLaps = [],
  now = new Date(),
  weekNum = null,
  force = false,
  dryRun = false,
} = {}) {
  const built = buildWeeklyLapsRecapPayload({ weeklyData, parsedLaps, weekNum, origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", now });
  const prev = store ? await store.get(WEEKLY_LAPS_RECAP_KEY) : null;
  if (!force && prev && Number(prev.weekNum) === built.weekNum) {
    return { ok: true, skipped: true, reason: "already_published", weekNum: built.weekNum, last: prev };
  }

  const channelId = String(
    env.WEEKLY_BRIEFING_CHANNEL_ID ||
    env.DISCORD_CH_ENDURANCE_STINTS ||
    CHANNEL_ROUTES.series
  ).trim();
  if (isAutomatedPostBlocked(channelId, env)) {
    return { ok: true, skipped: true, reason: "blocked_in_general", weekNum: built.weekNum, channelId };
  }
  if (dryRun || !channelId || typeof api !== "function") {
    return { ok: true, dryRun: true, weekNum: built.weekNum, channelId, payload: built.payload, lapCount: built.lapCount };
  }

  const res = await api("POST", `/channels/${channelId}/messages`, built.payload);
  const record = {
    weekNum: built.weekNum,
    sentAt: (now instanceof Date ? now : new Date()).toISOString(),
    channelId,
    status: res?.status || 0,
    messageId: res?.data?.id || null,
    lapCount: built.lapCount,
  };
  if (res?.ok && store) await store.put(WEEKLY_LAPS_RECAP_KEY, record);
  return { ok: Boolean(res?.ok), skipped: false, ...record };
}
