/**
 * Muntrume Motorsport · Real iRacing calendar logic for /setups-semana (0 D1 reads, road-only).
 *
 * - Week 13 awareness: before season_start (Tuesday 00:00 UTC), informs the driver warmly that
 *   it's iRacing Week 13 (all Fixed, no regular-season open setups) and 2027 Season 1 Week 1
 *   starts on Tuesday.
 * - Per-car series filtering: from W1 onward, filters strictly to road/formula series where the
 *   requested car actually races (e.g., Acura NSX GT3 EVO 22 -> IMSA + GT3 tracks only), never
 *   ovals and never 9 unrelated generic tracks. All URLs wrapped in <...>.
 */

import { suppressLinkPreviews } from "./inactivity-watcher.mjs";

const OVAL_RX = /\b(oval|dirt|nascar|indy oval|short track)\b/i;
const REGIONAL_RX = /\b(regional tour|global endurance)\b/i;

function normStr(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function carMatches(seriesCarName, targetCarName) {
  const a = normStr(seriesCarName);
  const b = normStr(targetCarName);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const tokA = a.split(" ").filter((t) => t.length >= 2);
  const tokB = b.split(" ").filter((t) => t.length >= 2);
  const shared = tokB.filter((t) => tokA.includes(t));
  return shared.length >= Math.min(3, tokB.length);
}

function shortSeriesTag(name) {
  const s = String(name || "");
  if (/imsa/i.test(s)) return "IMSA";
  if (/gt\s*sprint|gt\s*endurance|gt3/i.test(s)) return "GT3";
  if (/gt4|falken|michelin/i.test(s)) return "GT4";
  if (/porsche cup/i.test(s)) return "Porsche Cup";
  if (/prototype|lmp/i.test(s)) return "Prototipos";
  if (/formula|f3|f4|super formula/i.test(s)) return "Formula";
  return s.replace(/\s*-\s*20\d{2}\s*Season\s*\d+/i, "").trim().slice(0, 28);
}

/** Detects whether nowMs falls before season_start (Week 13 window). */
export function getSeasonWeekState(schedule, nowMs = Date.now()) {
  const startRaw = schedule && schedule.season_start ? String(schedule.season_start).trim() : "";
  const startMs = startRaw ? Date.parse(startRaw + (startRaw.length === 10 ? "T00:00:00Z" : "")) : NaN;
  const season = (schedule && schedule.season) || "2027 Season 1";
  if (Number.isFinite(startMs) && nowMs < startMs) {
    return { isWeek13: true, weekNum: 13, season, startMs };
  }
  const weekNum = Number.isFinite(startMs)
    ? Math.max(1, Math.min(12, Math.floor((nowMs - startMs) / (7 * 86400_000)) + 1))
    : Math.max(1, Number(schedule && schedule.current_week) || 1);
  return { isWeek13: false, weekNum, season, startMs };
}

/**
 * Returns the exact road-only tracks for a specific car in the active week, grouped by series tag.
 */
export function getWeeklyTracksForCar(schedule, carName, weekNum) {
  const allSeries = Array.isArray(schedule && schedule.series) ? schedule.series : [];
  const roadSeries = allSeries.filter((s) => !OVAL_RX.test(String(s.category || "") + " " + String(s.name || "")));
  const matching = roadSeries.filter((s) => Array.isArray(s.cars) && s.cars.some((c) => carMatches(c, carName)));
  if (!matching.length) return [];

  // Prefer primary official series (e.g. IMSA & GT3 Sprint/Endurance) over regional sub-tours when available.
  const primary = matching.filter((s) => !REGIONAL_RX.test(String(s.name || "")));
  const pool = primary.length ? primary : matching;

  const byTrack = new Map();
  for (const s of pool) {
    const w = (s.weeks || []).find((wk) => Number(wk.week_num) === Number(weekNum)) || (s.weeks || [])[0];
    if (!w || !w.track_name) continue;
    const tName = String(w.track_name).trim();
    const key = normStr(tName);
    const tag = shortSeriesTag(s.name);
    if (!byTrack.has(key)) byTrack.set(key, { trackName: tName, tags: new Set() });
    byTrack.get(key).tags.add(tag);
  }
  return [...byTrack.values()].map((entry) => ({
    trackName: entry.trackName,
    seriesTags: [...entry.tags],
  }));
}

/**
 * Builds the minimalist, no-preview (<url>) reply for /setups-semana.
 */
export function buildWeeklySetupsReply({
  schedule,
  setupItems = [],
  car,
  nowMs = Date.now(),
  lang = "es",
  origin = "https://muntru.me",
  sameTrackFn,
  stale = false,
} = {}) {
  const en = lang === "en";
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const state = getSeasonWeekState(schedule, nowMs);

  if (state.isWeek13) {
    const content = en
      ? [
          `**${car.name} · Week 13**`,
          `It's **iRacing Week 13**: everything runs **Fixed** this week (no regular-season open setups).`,
          `**${state.season} · Week 1** starts on **Tuesday** — your car's exact series tracks will show up right here.`,
          `Meanwhile: <${site}/setups/> · <${site}/calendar/>`,
        ].join("\n")
      : [
          `**${car.name} · Semana 13**`,
          `Estamos en **Semana 13** de iRacing: esta semana se corre todo en modo **Fixed** (sin setups abiertos de temporada regular).`,
          `A partir del **martes** arranca **${state.season} · Semana 1** y aquí verás los circuitos exactos de tu coche.`,
          `Mientras tanto: <${site}/setups/> · <${site}/calendar/>`,
        ].join("\n");
    return { content: suppressLinkPreviews(content), flags: 4, allowed_mentions: { parse: [] } };
  }

  const carTracks = getWeeklyTracksForCar(schedule, car.name, state.weekNum);
  const carSetups = setupItems.filter((i) => i.carSlug === car.slug);
  const matchTrack = sameTrackFn || ((a, b) => normStr(a) === normStr(b) || normStr(a).includes(normStr(b)) || normStr(b).includes(normStr(a)));

  const lines = [
    `**${car.name} · ${state.season} · ${en ? "Week" : "Semana"} ${state.weekNum}**`,
  ];

  if (carTracks.length) {
    for (const ct of carTracks) {
      const hit = carSetups.find((i) => matchTrack(ct.trackName, i.track));
      const tags = ct.seriesTags.join(" / ");
      if (hit) {
        const url = /^https?:/.test(hit.url) ? hit.url : site + hit.url;
        lines.push(`• **${ct.trackName}** (${tags}) — <${url}>`);
      } else {
        lines.push(`• **${ct.trackName}** (${tags}) — <${site}/setups/>`);
      }
    }
  } else {
    lines.push(
      en
        ? `No official road series found for ${car.name} this week. Browse all setups: <${site}/setups/>`
        : `No hay series road oficiales asignadas para ${car.name} esta semana. Catálogo completo: <${site}/setups/>`
    );
  }

  if (stale) {
    lines.push(en ? "_Cached schedule — verify on <" + site + "/calendar/>._" : "_Calendario en caché — compruébalo en <" + site + "/calendar/>._");
  }
  return { content: suppressLinkPreviews(lines.join("\n")), flags: 4, allowed_mentions: { parse: [] } };
}
