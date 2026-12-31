/**
 * Muntru Bot · Team reposter: routes important messages from other channels to the right
 * destination with clean data, deduplicated in memory + the EXISTING Gateway Durable Object
 * (key "team_repost_seen_v1"). 0 Cloudflare D1 reads. Never targets #general.
 *
 * Kinds handled here (the existing chat-reposter keeps .sto/setup notes, BoP laps and session alerts):
 * - race_result     -> RACES: ordered race summary with position, iR/SR deltas, car, track, day/season.
 * - setup_issue     -> SETUPS: "setup va mal" reports posted elsewhere, with the diagnosis attached.
 * - useful_contrib  -> RACE FORUM: guides, onboards, telemetry tips shared in COMMUNITY.
 */

import { cleanTechnicalNoise, classifyAndFormatRepost, isRealisticRepostLap, COLOR_GT_SPRINT, COLOR_IMSA } from "./chat-reposter.mjs";
import { isAutomatedPostBlocked, isGeneralChannel, CHANNEL_ROUTES } from "./channel-policy.mjs";
import { ROLES, resolveChannelRole } from "./channel-roles.mjs";
import { buildSetupDiagnosis, detectSetupIssues } from "./setup-doctor.mjs";
import { detectTeamLang, normalizeLang } from "./team-voice.mjs";
import { sanitizeEmbedThumbnailSync } from "./embed-sanitizer.mjs";

export const TEAM_REPOST_KEY = "team_repost_seen_v1";

/** Port of src/lib/bop-scoring.ts cleanLapDisplay: strips "(_R)"-style suffixes and renders from lapMs when the text disagrees. */
export function cleanLapDisplay(raw, lapMs) {
  const ms = Number(lapMs);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const mins = Math.floor(ms / 60000);
  const secs = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  const fromMs = mins + ":" + secs;
  const txt = String(raw || "").replace(/\s*\([^)]*\)\s*/g, "").replace(/_[a-z0-9]+$/i, "").trim();
  const m = txt.match(/^(\d{1,2}):(\d{2})\.(\d{3})$/);
  if (!m) return fromMs;
  const parsed = Number(m[1]) * 60000 + Number(m[2]) * 1000 + Number(m[3]);
  return parsed === Math.round(ms) ? txt : fromMs;
}

export function parseLapMs(text) {
  const m = String(text || "").match(/\b(\d{1,2}):([0-5]\d)[.,](\d{3})\b/);
  if (!m) return null;
  return Number(m[1]) * 60000 + Number(m[2]) * 1000 + Number(m[3]);
}

function lapCategory(text) {
  if (/\b(gtp|lmdh|hypercar)\b/i.test(text)) return "GTP";
  if (/\bgt4\b/i.test(text)) return "GT4";
  return "GT3";
}

const TRACK_RE = /\b(spa(?:-francorchamps)?|monza|n[üu]rburgring(?: nordschleife)?|nordschleife|le mans|watkins glen|suzuka|paul ricard|road atlanta|road america|sebring|daytona|imola|barcelona|silverstone|fuji|mugello|red bull ring|interlagos|laguna seca|zandvoort|hockenheim|oulton park|brands hatch|virginia international)\b/i;
const CAR_RE = /\b(porsche 911 gt3 r(?: \(992\))?|bmw m4 gt3|ferrari 296 gt3|mercedes-amg gt3|audi r8 lms(?: evo ii)?|lamborghini hurac[aá]n gt3(?: evo)?|mclaren 720s gt3(?: evo)?|ford mustang gt3|aston martin vantage gt3|corvette z06 gt3\.r|acura nsx gt3(?: evo 22)?|cadillac v-series\.r|bmw m hybrid v8|porsche 963|acura arx-06|ferrari 499p|bmw m4 g82 gt4|porsche 718 cayman gt4|mercedes-amg gt4|aston martin vantage gt4|mclaren 570s gt4)\b/i;

/**
 * Extracts race-result facts from a free-text message. Only figures that are literally present are
 * returned (nothing is estimated). Returns null when it does not look like a race result.
 */
export function parseRaceResult(text) {
  const t = cleanTechnicalNoise(text);
  const pos = t.match(/\b(?:P|pos(?:ici[oó]n)?\.?\s*|posici[oó]\s*)(\d{1,2})\b/i) || t.match(/\b(\d{1,2})(?:º|°|st|nd|rd|th)\b/i);
  const irDelta = t.match(/([+-]\s?\d{1,4})\s*i?R\b/) || t.match(/\biR\s*([+-]\s?\d{1,4})\b/i);
  const irArrow = t.match(/\biR\s*(\d{3,5})\s*(?:→|->|a|to)\s*(\d{3,5})/i);
  const srDelta = t.match(/([+-]\s?\d(?:[.,]\d{1,2})?)\s*SR\b/) || t.match(/\bSR\s*([+-]\s?\d(?:[.,]\d{1,2})?)\b/i);
  const srArrow = t.match(/\bSR\s*(\d(?:[.,]\d{1,2}))\s*(?:→|->|a|to)\s*(\d(?:[.,]\d{1,2}))/i);
  const hasResultWord = /\b(carrera|race|cursa|result|resultado|resultat|podio|podium|p[oò]dium|victoria|win|guanyat|ganado|terminado|finished|acabat)\b/i.test(t);
  if (!(pos || irDelta || irArrow || srDelta || srArrow) || !(hasResultWord || irDelta || irArrow)) return null;
  const num = (s) => Number(String(s).replace(/\s/g, "").replace(",", "."));
  const lapMs = parseLapMs(t);
  const track = (t.match(TRACK_RE) || [])[1] || null;
  const car = (t.match(CAR_RE) || [])[1] || null;
  const category = lapCategory(t);
  let bestLap = null;
  if (lapMs && isRealisticRepostLap(category, t, lapMs)) bestLap = cleanLapDisplay((t.match(/\b\d{1,2}:[0-5]\d[.,]\d{3}\b/) || [""])[0].replace(",", "."), lapMs);
  const day = (t.match(/\b(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2})\b/) || [])[1] || null;
  const season = (t.match(/\b(20\d{2})\s*(?:S|season\s*|temporada\s*|temp\.?\s*)(\d)\b/i) || []);
  return {
    position: pos ? Number(pos[1]) : null,
    irDelta: irArrow ? num(irArrow[2]) - num(irArrow[1]) : irDelta ? num(irDelta[1]) : null,
    irAfter: irArrow ? num(irArrow[2]) : null,
    srDelta: srArrow ? Math.round((num(srArrow[2]) - num(srArrow[1])) * 100) / 100 : srDelta ? num(srDelta[1]) : null,
    srAfter: srArrow ? num(srArrow[2]) : null,
    bestLap,
    track,
    car,
    category,
    day,
    season: season.length ? season[1] + " S" + season[2] : null,
  };
}

const LABELS = {
  es: { pos: "Posición", ir: "iR", sr: "SR", car: "Coche", track: "Circuito", lap: "Mejor vuelta", day: "Día", season: "Temporada", title: "Resumen de carrera" },
  en: { pos: "Position", ir: "iR", sr: "SR", car: "Car", track: "Track", lap: "Best lap", day: "Day", season: "Season", title: "Race summary" },
  ca: { pos: "Posició", ir: "iR", sr: "SR", car: "Cotxe", track: "Circuit", lap: "Millor volta", day: "Dia", season: "Temporada", title: "Resum de cursa" },
};

function signed(n, digits = 0) {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  const v = digits ? n.toFixed(digits) : String(Math.round(n));
  return (n > 0 ? "+" : "") + v;
}

/** Ordered summary lines for one race (only fields that exist). */
export function formatRaceSummaryLines(result, lang = "es") {
  const L = LABELS[normalizeLang(lang)];
  const out = [];
  if (result.position) out.push("**" + L.pos + ":** P" + result.position);
  if (result.irDelta !== null && result.irDelta !== undefined) out.push("**" + L.ir + ":** " + signed(result.irDelta) + (result.irAfter ? " (" + result.irAfter + ")" : ""));
  if (result.srDelta !== null && result.srDelta !== undefined) out.push("**" + L.sr + ":** " + signed(result.srDelta, 2) + (result.srAfter ? " (" + result.srAfter.toFixed(2) + ")" : ""));
  if (result.car) out.push("**" + L.car + ":** " + result.car);
  if (result.track) out.push("**" + L.track + ":** " + result.track);
  if (result.bestLap) out.push("**" + L.lap + ":** " + result.bestLap);
  if (result.day) out.push("**" + L.day + ":** " + result.day);
  if (result.season) out.push("**" + L.season + ":** " + result.season);
  return out;
}

/** Multi-race digest ordered by season, day, then position (best first). */
export function formatRaceDigest(results = [], lang = "es") {
  const sorted = [...results].sort((a, b) =>
    String(a.season || "").localeCompare(String(b.season || "")) ||
    String(a.day || "").localeCompare(String(b.day || "")) ||
    (a.position || 99) - (b.position || 99));
  return sorted.map((r, i) => (i + 1) + ". " + formatRaceSummaryLines(r, lang).map((l) => l.replace(/\*\*/g, "")).join(" · ")).join("\n");
}

const USEFUL_RE = /\b(gu[ií]a|guide|tutorial|onboard|telemetr|consejo|tip|truco|trick|how to|c[oó]mo hacer|com fer|explicaci[oó]n|breakdown|an[aá]lisis|analysis|replay)\b/i;
const LINK_RE = /https?:\/\/\S+/i;

/** Decides whether (and where) a message should be reposted by the team reposter. */
export function classifyTeamRepost(msg, { env = {}, meta = null, origin = "https://muntru.me", picker = null } = {}) {
  if (!msg || msg.author?.bot) return null;
  const src = String(msg.channel_id || "");
  const role = resolveChannelRole(src, { env, meta });
  if (role === ROLES.GENERAL || role === ROLES.AUTOMATED) return null; // never source from #general, never echo bot feeds
  const raw = String(msg.content || "").trim();
  if (!raw) return null;
  if (classifyAndFormatRepost(msg, { env, origin })) return null; // the existing chat-reposter owns that kind
  const clean = cleanTechnicalNoise(raw);
  const lang = detectTeamLang(clean);
  const racesCh = String(env.DISCORD_CH_RACES || CHANNEL_ROUTES.series).trim();
  const setupsCh = String(env.DISCORD_CH_SETUPS || CHANNEL_ROUTES.setups).trim();
  const forumCh = String(env.DISCORD_CH_RACE_FORUM || CHANNEL_ROUTES.raceForum).trim();
  const safe = (target) => target && target !== src && !isGeneralChannel(target, env) && !isAutomatedPostBlocked(target, env);

  const result = role !== ROLES.RACES ? parseRaceResult(clean) : null;
  if (result && safe(racesCh)) {
    const color = result.category === "GTP" ? COLOR_IMSA : COLOR_GT_SPRINT;
    const title = picker ? picker.pickSync("raceRepostTitle", lang, "races") : LABELS[lang].title;
    return {
      kind: "race_result",
      targetChannelId: racesCh,
      dedupeKey: "race_result:" + (msg.id || clean.slice(0, 80)),
      payload: { embeds: [{ title, description: formatRaceSummaryLines(result, lang).join("\n"), color, footer: { text: "Muntrume Motorsport" } }], allowed_mentions: { parse: [] } },
    };
  }

  if (role !== ROLES.SETUPS && detectSetupIssues(clean).actionable && /setup|reglaje|subvira|sobrevira|understeer|oversteer|garage\s*61|g61/i.test(clean) && safe(setupsCh)) {
    const diag = buildSetupDiagnosis(clean, { lang, picker, scope: "repost" });
    if (diag) {
      return {
        kind: "setup_issue",
        targetChannelId: setupsCh,
        dedupeKey: "setup_issue:" + (msg.id || clean.slice(0, 80)),
        payload: { content: ("> " + clean.slice(0, 300) + "\n" + diag.content).slice(0, 1900), allowed_mentions: { parse: [] } },
      };
    }
  }

  if (role === ROLES.COMMUNITY && USEFUL_RE.test(clean) && (LINK_RE.test(clean) || clean.length >= 140) && safe(forumCh)) {
    const link = (clean.match(LINK_RE) || [""])[0];
    return {
      kind: "useful_contrib",
      targetChannelId: forumCh,
      dedupeKey: "useful:" + (link || msg.id || clean.slice(0, 80)),
      payload: { content: ((picker ? picker.pickSync("forumQuick", lang, "forum") : "") + "\n" + clean.slice(0, 600)).trim(), allowed_mentions: { parse: [] } },
    };
  }
  return null;
}

/** Stateful reposter with memory + DO dedup. `api` is the Gateway REST wrapper (guarded). */
export function createTeamReposter({ maxSeen = 400 } = {}) {
  const memSeen = new Set();
  async function processMessage(msg, { env = {}, meta = null, api = null, store = null, origin = "https://muntru.me", picker = null, dryRun = false } = {}) {
    const item = classifyTeamRepost(msg, { env, meta, origin, picker });
    if (!item) return { ok: true, skipped: true, reason: "not_actionable", d1Reads: 0 };
    if (memSeen.has(item.dedupeKey)) return { ok: true, skipped: true, reason: "duplicate_memory", d1Reads: 0 };
    let persisted = [];
    if (store) {
      const saved = await store.get(TEAM_REPOST_KEY).catch(() => null);
      if (Array.isArray(saved)) persisted = saved;
      if (persisted.includes(item.dedupeKey)) { memSeen.add(item.dedupeKey); return { ok: true, skipped: true, reason: "duplicate_store", d1Reads: 0 }; }
    }
    if (dryRun) return { ok: true, dryRun: true, kind: item.kind, targetChannelId: item.targetChannelId, payload: item.payload, d1Reads: 0 };
    if (!api) return { ok: false, error: "discord_api_unavailable", d1Reads: 0 };
    const safePayload = item.payload && Array.isArray(item.payload.embeds)
      ? { ...item.payload, embeds: item.payload.embeds.map((e) => sanitizeEmbedThumbnailSync(e).embed) }
      : item.payload;
    const res = await api("POST", "/channels/" + item.targetChannelId + "/messages", safePayload);
    if (!res?.ok) return { ok: false, error: "discord_post_failed", status: res?.status || 0, d1Reads: 0 };
    memSeen.add(item.dedupeKey);
    if (memSeen.size > maxSeen * 2) memSeen.clear();
    if (store) await store.put(TEAM_REPOST_KEY, [item.dedupeKey, ...persisted.filter((k) => k !== item.dedupeKey)].slice(0, maxSeen)).catch(() => {});
    return { ok: true, reposted: true, kind: item.kind, targetChannelId: item.targetChannelId, d1Reads: 0 };
  }
  return { processMessage, memSeen };
}
