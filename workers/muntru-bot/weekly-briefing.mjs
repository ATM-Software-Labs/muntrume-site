/**
 * Weekly 2027 Season 1 Briefing (GT Sprint, IMSA & Week 13 NEC) — 0 Cloudflare D1 reads.
 *
 * Rules:
 * - Only road/formula series from 2027 Season 1 (no fixed, no regional-tour / regional tour, no ovals).
 * - Max 2 unique tracks per regular week (Weeks 1–12), Week 13 reserved for NEC.
 * - Lists covered GT3 cars, available setup variants (_Q, _R, _END, _W), and Garage 61 team sync reminder.
 * - Deduplicates automatic posts by storing last published `week_num` in Durable Object / local JSON storage.
 * - Never starts messages with an emoji; wraps bare URLs in <...> to avoid giant Discord previews.
 */

import { resolveInteractionLang } from "./lang.mjs";
import { SERIES_GUIDES } from "./guides-hotlaps.mjs";
import { isAutomatedPostBlocked, CHANNEL_ROUTES } from "./channel-policy.mjs";
import { isExternalBrandText } from "./brand-filter.mjs";

export { isExternalBrandText };

const OVAL_RE = /\b(oval|nascar|dirt|short track|super speedway|superspeedway|speedway\s*-\s*oval|indy oval|legends|draft master|stock car|late model|modified|sprint car|midget|street stock|arca)\b/i;
const EXCLUDED_SERIES_RE = /\b(fixed|regional[\s-]*tour|oval|nascar|dirt)\b/i;
const EXTERNAL_BRAND_RE = { test: (s) => isExternalBrandText(s) };

export const BRIEFING_VARIANTS = ["_Q", "_R", "_END", "_W"];

export const NEC_WEEK_13 = Object.freeze({
  weekNum: 13,
  startDate: "2027-03-09",
  series: "Nürburgring Endurance Championship (NEC)",
  track: "Nürburgring Combined",
  config: "Gesamtstrecke VLN",
  tracks: ["Nürburgring Combined (Gesamtstrecke VLN)"],
});

function isCleanRoadSeries(s) {
  if (!s || typeof s !== "object") return false;
  const id = String(s.id || "");
  const name = String(s.name || "");
  if (EXCLUDED_SERIES_RE.test(id) || EXCLUDED_SERIES_RE.test(name)) return false;
  if (EXTERNAL_BRAND_RE.test(name)) return false;
  return true;
}

function isCleanRoadTrack(trackName, config) {
  const combined = `${trackName || ""} ${config || ""}`.trim();
  if (!combined) return false;
  if (OVAL_RE.test(combined)) return false;
  return true;
}

/**
 * Extracts a compact, build-time / runtime briefing dataset from
 * `public/data/season_schedule_2027_s1.json` and `public/data/garage61-team-audit.json`.
 */
export function extractWeeklyBriefingData(scheduleJson, auditJson = null) {
  const seriesList = Array.isArray(scheduleJson?.series) ? scheduleJson.series.filter(isCleanRoadSeries) : [];
  const imsaSeries =
    seriesList.find((s) => s.id === "imsa-iracing-series-by-go-fast-2027-season-1") ||
    seriesList.find((s) => /\bimsa\s+iracing\s+series\b/i.test(String(s.name || "")));
  const gtSprintSeries =
    seriesList.find((s) => s.id === "gt-sprint-series-by-simucube-2027-season-1") ||
    seriesList.find((s) => /\bgt\s+sprint\s+series\b/i.test(String(s.name || "")));

  const weeks = [];
  for (let w = 1; w <= 12; w++) {
    const imsaW = (imsaSeries?.weeks || []).find((x) => Number(x.week_num) === w) || null;
    const gtW = (gtSprintSeries?.weeks || []).find((x) => Number(x.week_num) === w) || null;

    const imsaTrack = imsaW && isCleanRoadTrack(imsaW.track_name, imsaW.config) ? String(imsaW.track_name).trim() : null;
    const imsaConfig = imsaW?.config ? String(imsaW.config).trim() : "";
    const gtTrack = gtW && isCleanRoadTrack(gtW.track_name, gtW.config) ? String(gtW.track_name).trim() : null;
    const gtConfig = gtW?.config ? String(gtW.config).trim() : "";

    const uniqueTracks = [];
    for (const t of [imsaTrack, gtTrack]) {
      if (t && !uniqueTracks.includes(t)) uniqueTracks.push(t);
    }

    weeks.push({
      weekNum: w,
      startDate: String(imsaW?.start_date || gtW?.start_date || scheduleJson?.season_start || "2026-12-15"),
      imsaTrack,
      imsaConfig,
      gtSprintTrack: gtTrack,
      gtSprintConfig: gtConfig,
      // Strict cap: max 2 unique tracks per regular week
      tracks: uniqueTracks.slice(0, 2),
    });
  }

  // Week 13 is reserved exclusively for NEC
  weeks.push({
    weekNum: 13,
    startDate: NEC_WEEK_13.startDate,
    imsaTrack: null,
    imsaConfig: "",
    gtSprintTrack: null,
    gtSprintConfig: "",
    necTrack: NEC_WEEK_13.track,
    necConfig: NEC_WEEK_13.config,
    tracks: [...NEC_WEEK_13.tracks],
  });

  const gt3Cars = Array.isArray(gtSprintSeries?.cars)
    ? gtSprintSeries.cars.map((c) => String(c).trim()).filter(Boolean)
    : [];

  const localTeam = auditJson?.localTeam2027S1 || {};
  const agent = auditJson?.garage61Agent || {};

  return {
    season: String(scheduleJson?.season || "2027 Season 1"),
    seasonCode: String(scheduleJson?.season_code || "27S1"),
    seasonStart: String(scheduleJson?.season_start || "2026-12-15"),
    weeks,
    gt3Cars,
    guideSchedule: extractGuideSchedule(scheduleJson),
    variants: [...BRIEFING_VARIANTS],
    garage61: {
      teamPackName: "Garage 61 - Muntrume Motorsport",
      carsWithTeam2027: Number(localTeam.carsWithTeam2027 || 0),
      totalRealVariantSto: Number(localTeam.totalRealVariantSto || 0),
      uploaded2027Count: Number(agent.uploaded2027Count || 0),
      lastActivityIso: String(agent.lastActivityIso || ""),
    },
  };
}

/** Compact weeks (number, start date, track) of the series that have a thread in guides-and-hotlaps. */
export function extractGuideSchedule(scheduleJson) {
  const all = Array.isArray(scheduleJson?.series) ? scheduleJson.series : [];
  const out = [];
  for (const cfg of Object.values(SERIES_GUIDES)) {
    const s = all.find((x) => String(x.id || "") === cfg.scheduleId) || all.find((x) => cfg.scheduleRe.test(String(x.name || "")) && !/fixed/i.test(String(x.name || "")));
    if (!s) continue;
    out.push({ id: cfg.scheduleId, name: String(s.name || ""), weeks: (Array.isArray(s.weeks) ? s.weeks : []).map((w) => ({ week_num: Number(w.week_num), start_date: String(w.start_date || ""), track_name: String(w.track_name || "") })) });
  }
  return { series: out };
}

/**
 * Resolves the active week_num (1–12 for regular season, 13 for NEC).
 * Before seasonStart (e.g. Week 13 launch weekend), returns 1 so drivers get the upcoming W1 briefing.
 */
export function resolveActiveWeekNum(data, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const startIso = String(data?.seasonStart || "2026-12-15");
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  if (!Number.isFinite(startMs) || nowMs < startMs) return 1;
  const diffWeeks = Math.floor((nowMs - startMs) / (7 * 24 * 60 * 60 * 1000));
  const weekNum = diffWeeks + 1;
  if (weekNum <= 12) return Math.max(1, weekNum);
  return 13;
}

/**
 * Builds a clean, minimalist Discord embed payload for the requested or active week.
 * Never starts content or title with an emoji.
 */
export function buildWeeklyBriefingPayload({ data, weekNum = null, now = new Date(), lang = "es", origin = "https://muntru.me" }) {
  const activeWeek = Number.isInteger(weekNum) && weekNum >= 1 && weekNum <= 13
    ? weekNum
    : resolveActiveWeekNum(data, now);
  const w = (data?.weeks || []).find((x) => Number(x.weekNum) === activeWeek) || (data?.weeks || [])[0];
  const isEn = String(lang || "es").toLowerCase().startsWith("en");
  const isCa = String(lang || "").toLowerCase() === "ca";
  const isNec = activeWeek === 13;
  const baseOrigin = String(origin || "https://muntru.me").replace(/\/+$/, "");

  const tracksFieldValue = isNec
    ? (isEn
      ? `• **NEC (Week 13):** ${w?.necTrack || NEC_WEEK_13.track} (${w?.necConfig || NEC_WEEK_13.config})`
      : (isCa ? `• **NEC (Setmana 13):** ${w?.necTrack || NEC_WEEK_13.track} (${w?.necConfig || NEC_WEEK_13.config})` : `• **NEC (Semana 13):** ${w?.necTrack || NEC_WEEK_13.track} (${w?.necConfig || NEC_WEEK_13.config})`))
    : [
      w?.imsaTrack ? `• **IMSA:** ${w.imsaTrack}${w.imsaConfig ? ` (${w.imsaConfig})` : ""}` : null,
      w?.gtSprintTrack ? `• **GT Sprint (GT3):** ${w.gtSprintTrack}${w.gtSprintConfig ? ` (${w.gtSprintConfig})` : ""}` : null,
    ].filter(Boolean).join("\n");

  const gt3Cars = Array.isArray(data?.gt3Cars) ? data.gt3Cars : [];
  const carsList = gt3Cars.length ? gt3Cars.join(" · ") : "GT3 2027 S1";
  const variantsLabel = (data?.variants || BRIEFING_VARIANTS).map((v) => `\`${v}\``).join("  ");

  const g61 = data?.garage61 || {};
  const g61Stats = g61.totalRealVariantSto
    ? (isEn
      ? `${g61.totalRealVariantSto} verified setups across ${g61.carsWithTeam2027 || gt3Cars.length} cars`
      : (isCa ? `${g61.totalRealVariantSto} setups verificats en ${g61.carsWithTeam2027 || gt3Cars.length} cotxes` : `${g61.totalRealVariantSto} setups verificados en ${g61.carsWithTeam2027 || gt3Cars.length} coches`))
    : (isEn ? "2027 S1 team pack ready" : (isCa ? "Pack d'equip 2027 S1 a punt" : "Pack de equipo 2027 S1 listo"));

  const g61Reminder = isEn
    ? `Open **Garage 61 Telemetry Agent**, enable the **Muntrume Motorsport** team pack and keep the agent running so \`${g61.teamPackName || "Garage 61 - Muntrume Motorsport"}\` stays synced (${g61Stats}).`
    : (isCa ? `Obre **Garage 61 Telemetry Agent**, activa el pack de l'equip **Muntrume Motorsport** i deixa'l en segon pla per rebre \`${g61.teamPackName || "Garage 61 - Muntrume Motorsport"}\` (${g61Stats}).` : `Abre **Garage 61 Telemetry Agent**, activa el pack del equipo **Muntrume Motorsport** y déjalo en segundo plano para recibir \`${g61.teamPackName || "Garage 61 - Muntrume Motorsport"}\` (${g61Stats}).`);

  const title = isNec
    ? (isEn ? `${data?.season || "2027 Season 1"} · Week 13 Briefing (NEC)` : (isCa ? `${data?.season || "2027 Season 1"} · Briefing Setmana 13 (NEC)` : `${data?.season || "2027 Season 1"} · Briefing Semana 13 (NEC)`))
    : (isEn ? `${data?.season || "2027 Season 1"} · Week ${activeWeek} Briefing` : (isCa ? `${data?.season || "2027 Season 1"} · Briefing Setmana ${activeWeek}` : `${data?.season || "2027 Season 1"} · Briefing Semana ${activeWeek}`));

  const description = isEn
    ? `Active road schedule from **${w?.startDate || data?.seasonStart}** (road/formula only, no fixed, no regional tours, no ovals).`
    : (isCa ? `Calendari road actiu des de **${w?.startDate || data?.seasonStart}** (només road/formula, sense fixed, sense regionals i sense ovals).` : `Calendario road activo desde **${w?.startDate || data?.seasonStart}** (solo road/formula, sin fixed, sin regionales y sin óvalos).`);

  const embed = {
    title,
    description,
    color: 0x10B981,
    fields: [
      {
        name: isEn ? "Active Tracks (max 2 / regular week)" : (isCa ? "Circuits actius (màx. 2 / setmana regular)" : "Circuitos activos (máx. 2 / semana regular)"),
        value: tracksFieldValue || (isEn ? "Pending schedule update" : (isCa ? "Pendent de calendari" : "Pendiente de calendario")),
        inline: false,
      },
      {
        name: isEn ? `GT3 Cars Covered (${gt3Cars.length}) & Variants` : (isCa ? `Cotxes GT3 coberts (${gt3Cars.length}) i variants` : `Coches GT3 cubiertos (${gt3Cars.length}) y variantes`),
        value: `${carsList}\n${isEn ? "Variants:" : (isCa ? "Variants:" : "Variantes:")} ${variantsLabel} (${isEn ? "Qualy · Race · Endurance · Wet" : (isCa ? "Qualy · Cursa · Endurance · Moll" : "Qualy · Carrera · Endurance · Mojado")})`,
        inline: false,
      },
      {
        name: isEn ? "Garage 61 Sync (Muntrume Motorsport)" : (isCa ? "Sincronització Garage 61 (Muntrume Motorsport)" : "Sincronización Garage 61 (Muntrume Motorsport)"),
        value: g61Reminder,
        inline: false,
      },
      {
        name: isEn ? "Quick Links" : (isCa ? "Enllaços ràpids" : "Enlaces rápidos"),
        value: `<${baseOrigin}/setups/> · <${baseOrigin}/calendar/> · <${baseOrigin}/bop/>`,
        inline: false,
      },
    ],
    footer: {
      text: isEn
        ? `Muntru Bot · ${data?.season || "2027 Season 1"} · Week ${activeWeek}`
        : (isCa ? `Muntru Bot · ${data?.season || "2027 Season 1"} · Setmana ${activeWeek}` : `Muntru Bot · ${data?.season || "2027 Season 1"} · Semana ${activeWeek}`),
    },
    timestamp: (now instanceof Date ? now : new Date()).toISOString(),
  };

  return {
    weekNum: activeWeek,
    payload: {
      content: isEn
        ? `Weekly briefing for ${data?.season || "2027 Season 1"} — Week ${activeWeek}.`
        : (isCa ? `Briefing setmanal de ${data?.season || "2027 Season 1"} — Setmana ${activeWeek}.` : `Briefing semanal de ${data?.season || "2027 Season 1"} — Semana ${activeWeek}.`),
      embeds: [embed],
      flags: 4,
      allowed_mentions: { parse: [] },
    },
  };
}

/**
 * Publishes the weekly briefing at most once per `week_num`, persisting the last sent week in DO/local JSON storage (0 D1).
 */
export async function maybeSendWeeklyBriefing({
  env = {},
  api,
  store,
  data,
  now = new Date(),
  weekNum = null,
  force = false,
  dryRun = false,
}) {
  const targetWeek = Number.isInteger(weekNum) && weekNum >= 1 && weekNum <= 13
    ? weekNum
    : resolveActiveWeekNum(data, now);

  const storageKey = "weekly_briefing_last_week";
  const prev = store ? await store.get(storageKey) : null;
  if (!force && prev && Number(prev.weekNum) === targetWeek) {
    return { ok: true, skipped: true, reason: "already_published", weekNum: targetWeek, last: prev };
  }

  const channelId = String(
    env.WEEKLY_BRIEFING_CHANNEL_ID ||
    env.DISCORD_CH_ENDURANCE_STINTS ||
    CHANNEL_ROUTES.series
  ).trim();
  if (isAutomatedPostBlocked(channelId, env)) {
    return { ok: true, skipped: true, reason: "blocked_in_general", weekNum: targetWeek, channelId };
  }

  const built = buildWeeklyBriefingPayload({
    data,
    weekNum: targetWeek,
    now,
    lang: env.WEEKLY_BRIEFING_LANG || "es",
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
  });

  if (dryRun || !channelId) {
    return { ok: true, dryRun: true, weekNum: targetWeek, channelId, payload: built.payload };
  }

  const res = await api("POST", `/channels/${channelId}/messages`, built.payload);
  const record = {
    weekNum: targetWeek,
    sentAt: (now instanceof Date ? now : new Date()).toISOString(),
    channelId,
    status: res?.status || 0,
    messageId: res?.data?.id || null,
  };
  if (res?.ok && store) {
    await store.put(storageKey, record);
  }
  return { ok: Boolean(res?.ok), skipped: false, ...record };
}

/**
 * Fast-path handler for `/semana` (0 D1, < 5 ms).
 * Returns `{ response: { type: 4, data: payload } }` for the 2027 S1 GT Sprint / IMSA / NEC briefing
 * unless the user explicitly requested a non-GT3 class filter (e.g. Formula, GTP, LMP2, GT4, TCR).
 */
export function handleSemanaBriefingInteraction(interaction, data, env = {}) {
  if (!interaction || interaction.type !== 2 || interaction?.data?.name !== "semana") return null;
  const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
  const claseOpt = opts.find((o) => o.name === "clase" || o.name === "class");
  const cls = claseOpt ? String(claseOpt.value || "").trim() : "";
  if (cls && !/^(gt3|imsa|nec|gt\s*sprint)$/i.test(cls)) return null;

  const weekOpt = opts.find((o) => o.name === "semana" || o.name === "week");
  const requestedWeek = weekOpt ? Number(weekOpt.value) : null;
  const lang = resolveInteractionLang(interaction);

  const built = buildWeeklyBriefingPayload({
    data,
    weekNum: Number.isInteger(requestedWeek) && requestedWeek >= 1 && requestedWeek <= 13 ? requestedWeek : null,
    now: new Date(),
    lang,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
  });
  return { response: { type: 4, data: built.payload } };
}

