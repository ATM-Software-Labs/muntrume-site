/**
 * Muntru Bot · Scheduled channel automations (REST only, 0 Cloudflare D1 reads).
 *
 * One short, structured post per slot, in ES / EN / CA (rotating by season week), sober race-team tone:
 * - raceSession      -> RACES            ordered list of the week's race sessions (Thursday 18:30 Madrid)
 * - setupsStatus     -> SETUPS           setups status for the week (Wednesday 18:00 Madrid)
 * - automatedStatus  -> AUTOMATED        feeds status: week, tracks, BoP / calendar (Monday 10:30 Madrid)
 * - communityDigest  -> COMMUNITY        resources of the week (Saturday 12:00 Madrid)
 * - guidesHotlaps    -> Guides & Hotlaps base guides, official muntru.me pages, weekly hotlap / video (Monday 19:00 Madrid)
 *
 * Guarantees:
 * - Scheduler-only: there is no message handler, so it can never answer messages (no loops with bots/webhooks).
 * - Never posts to #general or RACE FORUM (RACE FORUM is only for important races). Never creates channels,
 *   never edits or deletes messages.
 * - Dedupe per task and week; a per-channel minimum gap avoids stacking automated posts.
 * - Every Discord call is bounded by a short timeout; any error or timeout ends the attempt (no retry loop).
 * - Storage is written only after a message is really sent (one put); skips write nothing.
 */

import { runGuidesHotlaps, seriesWeek, GUIDE_SERIES_ORDER } from "./guides-hotlaps.mjs";
import { MOTIVATION_KEY, pickSessionPhrases, recordPhraseKeys, racesMotivationLang } from "./races-motivation.mjs";
import { withRacesTranslateButton } from "./races-translate.mjs";

export const STATE_KEY = "channel_automations_v1";
export const API_TIMEOUT_MS = 6000;
export const CHANNEL_MIN_GAP_MS = 2 * 3600_000;
export const LANGS = ["es", "en", "ca"];
export const CATCHUP_GRACE_MS = 6 * 3600_000;

export const CHANNELS = Object.freeze({
  races: "1374758830977712148",
  setups: "1218987338600939590",
  automated: "1581819115767599194", // #bop-laps (AUTOMATED)
  community: "1581462692743356499", // #help (COMMUNITY)
  clips: "1310645521664311328", // #clips-and-streams (COMMUNITY): weekly hotlap videos
  guidesHotlaps: "1583135237268050011", // 📚┃guides-and-hotlaps (RACING, forum)
  hotlapsFallback: "1302272941643272243", // #laps (AUTOMATED): only used if the forum id is overridden to empty
  raceForum: "1351882142078079017",
  general: "1188239583478022167",
});

/** Weekly slots (Madrid time). weekday: 0 = Sunday ... 6 = Saturday. */
export const AUTOMATION_SLOTS = Object.freeze({
  automatedStatus: { weekday: 1, hour: 10, minute: 30, label: "Estado de feeds en AUTOMATED (lunes 10:30)" },
  guidesHotlaps: { weekday: 1, hour: 19, minute: 0, label: "Guías y hotlap semanal (lunes 19:00)" },
  setupsStatus: { weekday: 3, hour: 18, minute: 0, label: "Estado de setups en SETUPS (miércoles 18:00)" },
  raceSession: { weekday: 4, hour: 18, minute: 30, label: "Sesiones de carrera en RACES (jueves 18:30)" },
  communityDigest: { weekday: 6, hour: 12, minute: 0, label: "Recursos en COMMUNITY (sábado 12:00)" },
});

export const SITE_PAGES = Object.freeze({ guides: "/guides/", tracks: "/tracks/", setups: "/setups/", calendar: "/calendar/", bop: "/bop/", resources: "/recursos/" });

const BANNED_RE = /\bfaq\b/i;

/** True when channelId is the Guides & Hotlaps forum (posts there are threads, never plain messages). */
export function isGuidesForum(channelId, env = {}) {
  const id = env.GUIDES_HOTLAPS_CHANNEL_ID === "" ? null : String(env.GUIDES_HOTLAPS_CHANNEL_ID || CHANNELS.guidesHotlaps);
  return !!id && String(channelId) === id;
}

// ---- time helpers (Europe/Madrid) ----
function madridParts(ms) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(new Date(ms));
  const g = (t) => p.find((x) => x.type === t)?.value;
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  return { y: +g("year"), mo: +g("month"), d: +g("day"), h: +g("hour") % 24, mi: +g("minute"), wd };
}
function madridOffsetMs(ms) {
  const p = madridParts(ms);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / 60000) * 60000;
}
/** UTC ms of this week's slot (week = Monday..Sunday in Madrid). */
export function slotThisWeek(nowMs, slot) {
  const p = madridParts(nowMs);
  const mondayDelta = (p.wd + 6) % 7; // days since Monday
  const slotDelta = (slot.weekday + 6) % 7;
  const localMs = Date.UTC(p.y, p.mo - 1, p.d - mondayDelta + slotDelta, slot.hour, slot.minute || 0);
  return localMs - madridOffsetMs(localMs);
}
/** Monday date key (YYYY-MM-DD, Madrid) of the week containing nowMs. */
export function weekKey(nowMs) {
  const p = madridParts(nowMs);
  const mondayDelta = (p.wd + 6) % 7;
  return new Date(Date.UTC(p.y, p.mo - 1, p.d - mondayDelta)).toISOString().slice(0, 10);
}

/** Planner hook: due automation names and their next slot times. marks[name] holds the last handled weekKey. */
export function planAutomations(nowMs, marks = {}, env = {}) {
  const due = []; const sched = [];
  if (String(env.CHANNEL_AUTOMATIONS_ENABLED ?? "1") === "0") return { due, sched };
  const wk = weekKey(nowMs);
  for (const [name, slot] of Object.entries(AUTOMATION_SLOTS)) {
    const at = slotThisWeek(nowMs, slot);
    if (nowMs >= at && nowMs < at + CATCHUP_GRACE_MS && marks[name] !== wk) { due.push(name); sched.push({ name, at: nowMs }); }
    else sched.push({ name, at: nowMs < at ? at : slotThisWeek(nowMs + 7 * 86400_000, slot) }); // a slot missed by more than the grace waits for next week (no late burst after a deploy)
  }
  return { due, sched };
}

// ---- content ----
export function seasonWeek(data, nowMs) {
  const weeks = Array.isArray(data?.weeks) ? data.weeks : [];
  const startMs = Date.parse(String(data?.seasonStart || "2026-12-15") + "T00:00:00Z");
  let n = Number.isFinite(startMs) && nowMs >= startMs ? Math.floor((nowMs - startMs) / (7 * 86400_000)) + 1 : 1;
  n = Math.min(13, Math.max(1, n));
  return weeks.find((w) => Number(w.weekNum) === n) || { weekNum: n, tracks: [] };
}
function clean(s) { return String(s || "").replace(BANNED_RE, "").replace(/\s{2,}/g, " ").trim(); }
function trackLine(name, config) { return clean(config ? name + " (" + config + ")" : name); }
export function langForWeek(weekNum, offset = 0) { return LANGS[(Math.max(1, Number(weekNum) || 1) - 1 + offset) % LANGS.length]; }

const T = {
  es: {
    week: "Semana", sessions: "Sesiones de la semana", gt: "GT3 Sprint", multi: "Multiclase", nec: "Resistencia (NEC)",
    sessionsFoot: "Revisad setup y combustible antes de entrar. Nos vemos en pista.",
    setups: "Setups · estado", variants: "Variantes disponibles", pack: "Pack del equipo", cars: "coches", files: "archivos",
    setupsFoot: "Si algo no encaja, dejad la vuelta y el circuito en este canal.",
    feeds: "Feeds · estado", feedsFoot: "Tiempos, BoP y calendario se actualizan aquí de forma automática.",
    res: "Recursos de la semana", resFoot: "Todo en la web, sin registro.",
    guides: "Guías y hotlap · semana", base: "Guía base", official: "Fichas oficiales", hotlap: "Hotlap de la semana",
    hotlapAsk: "{track}. Vuelta o vídeo en {clips}.",
  },
  en: {
    week: "Week", sessions: "This week's sessions", gt: "GT3 Sprint", multi: "Multiclass", nec: "Endurance (NEC)",
    sessionsFoot: "Check setup and fuel before joining. See you on track.",
    setups: "Setups · status", variants: "Available variants", pack: "Team pack", cars: "cars", files: "files",
    setupsFoot: "If something feels off, drop the lap and track here.",
    feeds: "Feeds · status", feedsFoot: "Lap times, BoP and calendar update here automatically.",
    res: "Resources this week", resFoot: "All on the site, no sign-up.",
    guides: "Guides & hotlap · week", base: "Base guide", official: "Official pages", hotlap: "Hotlap of the week",
    hotlapAsk: "{track}. Lap or video in {clips}.",
  },
  ca: {
    week: "Setmana", sessions: "Sessions de la setmana", gt: "GT3 Sprint", multi: "Multiclasse", nec: "Resistència (NEC)",
    sessionsFoot: "Reviseu setup i combustible abans d'entrar. Ens veiem a pista.",
    setups: "Setups · estat", variants: "Variants disponibles", pack: "Pack de l'equip", cars: "cotxes", files: "fitxers",
    setupsFoot: "Si alguna cosa no encaixa, deixeu la volta i el circuit en aquest canal.",
    feeds: "Feeds · estat", feedsFoot: "Temps, BoP i calendari s'actualitzen aquí automàticament.",
    res: "Recursos de la setmana", resFoot: "Tot al web, sense registre.",
    guides: "Guies i hotlap · setmana", base: "Guia base", official: "Fitxes oficials", hotlap: "Hotlap de la setmana",
    hotlapAsk: "{track}. Volta o vídeo a {clips}.",
  },
};

function sessionLines(w, t, phrases = null) {
  const out = [];
  if (w.necTrack) out.push(t.nec + " — " + trackLine(w.necTrack, w.necConfig));
  if (w.gtSprintTrack) out.push(t.gt + " — " + trackLine(w.gtSprintTrack, w.gtSprintConfig));
  if (w.imsaTrack) out.push(t.multi + " — " + trackLine(w.imsaTrack, w.imsaConfig));
  return out.map((l, i) => (i + 1) + ". " + l + (phrases && phrases[i] ? "\n   _" + clean(phrases[i]) + "_" : ""));
}
/** Number of race sessions in this week's data (used to pick one phrase per session). */
export function sessionCount(data = {}, nowMs = Date.now()) {
  const w = seasonWeek(data, nowMs);
  return [w.necTrack, w.gtSprintTrack, w.imsaTrack].filter(Boolean).length;
}
/** Post language for an automation in the current week (same rule as buildAutomationPost). */
export function automationLang(name, data = {}, nowMs = Date.now()) {
  const w = seasonWeek(data, nowMs);
  return langForWeek(w.weekNum, Math.max(0, Object.keys(AUTOMATION_SLOTS).indexOf(name)));
}

/** Builds the post for one automation. Pure and deterministic (no I/O). Returns null when there is nothing to say. */
export function buildAutomationPost(name, { data = {}, nowMs = Date.now(), origin = "https://muntru.me", lang = null, phrases = null } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const link = (p) => "<" + site + SITE_PAGES[p] + ">";
  const w = seasonWeek(data, nowMs);
  const offset = Object.keys(AUTOMATION_SLOTS).indexOf(name);
  const l = lang && T[lang] ? lang : langForWeek(w.weekNum, Math.max(0, offset));
  const t = T[l];
  const head = (title) => "**" + title + " " + w.weekNum + "**";
  const sessions = sessionLines(w, t);
  const firstTrack = w.gtSprintTrack || w.necTrack || w.imsaTrack || "";
  let lines;
  if (name === "raceSession") {
    if (!sessions.length) return null;
    lines = ["**" + t.sessions + " · " + t.week + " " + w.weekNum + "**", ...sessionLines(w, t, phrases), t.sessionsFoot];
  } else if (name === "setupsStatus") {
    const g = data.garage61 || {};
    const variants = (Array.isArray(data.variants) && data.variants.length ? data.variants : ["_Q", "_R", "_END", "_W"]).join(" · ");
    lines = [head(t.setups + " · " + t.week), ...sessions, t.variants + ": " + variants];
    if (Number(g.totalRealVariantSto) > 0) lines.push(t.pack + ": " + Number(g.totalRealVariantSto) + " " + t.files);
    lines.push(link("setups"), t.setupsFoot);
  } else if (name === "automatedStatus") {
    lines = [head(t.feeds + " · " + t.week), ...sessions, "BoP: " + link("bop") + " · " + link("calendar"), t.feedsFoot];
  } else if (name === "communityDigest") {
    lines = ["**" + t.res + " · " + t.week + " " + w.weekNum + "**", "• " + t.base + ": " + link("guides"), "• " + t.official + ": " + link("tracks"), "• Setups: " + link("setups"), "• " + link("calendar"), "• News: <" + site + "/noticias/>", "• Skins: <" + site + "/skins/>", "• Overlay: <" + site + "/overlay/>", t.resFoot];
  } else if (name === "guidesHotlaps") {
    lines = [head(t.guides), "• " + t.base + ": " + link("guides"), "• " + t.official + ": " + link("tracks")];
    if (firstTrack) lines.push("• " + t.hotlap + ": " + t.hotlapAsk.replace("{track}", clean(firstTrack)).replace("{clips}", "<#" + CHANNELS.clips + ">"));
  } else return null;
  const content = lines.filter(Boolean).join("\n").slice(0, 1900);
  return { lang: l, content, weekNum: w.weekNum };
}

/** Channel for each automation. Guides & Hotlaps: env id, then a cached channel named guides/hotlaps, then #laps. Never RACE FORUM or #general. */
export function resolveAutomationChannel(name, { env = {}, meta = null } = {}) {
  const forbidden = new Set([String(env.GENERAL_CHANNEL_ID || CHANNELS.general), String(env.DISCORD_CH_RACE_FORUM || CHANNELS.raceForum), CHANNELS.general, CHANNELS.raceForum]);
  let id = null;
  if (name === "raceSession") id = env.RACES_SESSION_CHANNEL_ID || CHANNELS.races;
  else if (name === "setupsStatus") id = env.SETUPS_STATUS_CHANNEL_ID || CHANNELS.setups;
  else if (name === "automatedStatus") id = env.AUTOMATED_STATUS_CHANNEL_ID || CHANNELS.automated;
  else if (name === "communityDigest") id = env.COMMUNITY_DIGEST_CHANNEL_ID || CHANNELS.community;
  else if (name === "guidesHotlaps") {
    id = env.GUIDES_HOTLAPS_CHANNEL_ID === "" ? null : (env.GUIDES_HOTLAPS_CHANNEL_ID || null);
    if (!id && meta && meta.map instanceof Map) {
      for (const [cid, c] of meta.map) {
        if (c && (c.type === 0 || c.type === 15) && /guides?|gu[ií]as?|hotlaps?/i.test(String(c.name || "")) && !forbidden.has(String(cid))) { id = cid; break; }
      }
    }
    if (!id) id = CHANNELS.guidesHotlaps || CHANNELS.hotlapsFallback;
  }
  id = id ? String(id).trim() : null;
  if (!id || forbidden.has(id)) return null;
  return id;
}

/** Runs a promise with a hard timeout; resolves to { ok:false, status:0 } instead of hanging or throwing. */
export async function withTimeout(promiseFactory, ms = API_TIMEOUT_MS) {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(promiseFactory),
      new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, status: 0, data: { error: "timeout" } }), ms); }),
    ]);
  } catch (e) {
    return { ok: false, status: 0, data: { error: String(e && e.message || e).slice(0, 80) } };
  } finally { clearTimeout(timer); }
}

/**
 * Posts one automation if it is due-safe: not posted this week, channel gap respected, content available.
 * Writes storage once, only after a successful send.
 */
export async function runChannelAutomation(name, { env = {}, api, store, data = {}, meta = null, now = Date.now(), dryRun = false, timeoutMs = API_TIMEOUT_MS, log = () => {}, explicit = false, rand = Math.random } = {}) {
  if (String(env.CHANNEL_AUTOMATIONS_ENABLED ?? "1") === "0") return { ok: true, skipped: true, reason: "disabled", writes: 0 };
  if (!AUTOMATION_SLOTS[name]) return { ok: false, skipped: true, reason: "unknown", writes: 0 };
  const channelId = resolveAutomationChannel(name, { env, meta });
  if (!channelId) return { ok: true, skipped: true, reason: "channel_blocked", writes: 0 };
  const state = (await store.get(STATE_KEY)) || {};
  const wk = weekKey(now);
  if (state[name] && state[name].week === wk) return { ok: true, skipped: true, reason: "already_posted", writes: 0 };
  const lastInChannel = Number((state.lastByChannel || {})[channelId] || 0);
  if (!explicit && lastInChannel && now - lastInChannel < CHANNEL_MIN_GAP_MS) return { ok: true, skipped: true, reason: "channel_gap", writes: 0 };
  // Guides & Hotlaps forum: one thread per series (base guide + cover) and one weekly hotlap / video update inside it.
  if (name === "guidesHotlaps" && isGuidesForum(channelId, env)) {
    const w = seasonWeek(data, now);
    const weekly = {};
    if (w.imsaTrack) weekly.imsa = { weekNum: w.weekNum, track: w.imsaTrack };
    if (w.gtSprintTrack) weekly.gtSprint = { weekNum: w.weekNum, track: w.gtSprintTrack };
    if (data && data.guideSchedule) for (const key of GUIDE_SERIES_ORDER) { // every guide series: its own week / track (bundled schedule, 0 D1)
      if (weekly[key]) continue;
      const sw = seriesWeek(data.guideSchedule, key, now);
      if (sw && sw.track) weekly[key] = sw;
    }
    const g = await runGuidesHotlaps({ env: { ...env, GUIDES_HOTLAPS_CHANNEL_ID: channelId }, api, store, weekly, now, dryRun, timeoutMs, log });
    let extra = 0;
    if (!dryRun && g.action === "sent") {
      await store.put(STATE_KEY, { ...state, [name]: { week: wk, at: now, lang: env.GUIDES_LANG || "es" }, lastByChannel: { ...(state.lastByChannel || {}), [channelId]: now } });
      extra = 1;
    }
    return { ...g, name, channelId, writes: (g.writes || 0) + extra };
  }
  // RACES: one distinct motivational phrase per race session, never one of the last 8 used in #races.
  let picked = [];
  if (name === "raceSession") {
    const mot = (await store.get(MOTIVATION_KEY)) || {};
    picked = pickSessionPhrases(racesMotivationLang(env), sessionCount(data, now), Array.isArray(mot.recent) ? mot.recent : [], rand);
  }
  const post = buildAutomationPost(name, { data, nowMs: now, origin: env.PUBLIC_SITE_ORIGIN, lang: name === "raceSession" ? racesMotivationLang(env) : null, phrases: picked.length ? picked.map((p) => p.text) : null });
  if (!post) return { ok: true, skipped: true, reason: "no_content", writes: 0 };
  if (dryRun) return { ok: true, dryRun: true, channelId, ...post, writes: 0 };
  const res = await withTimeout(() => api("POST", "/channels/" + channelId + "/messages", { content: post.content, allowed_mentions: { parse: [] }, flags: 4, ...(name === "raceSession" ? { components: withRacesTranslateButton([]) } : {}) }), timeoutMs);
  if (!res || !res.ok) {
    log({ msg: "channel_automation_failed", name, status: res && res.status });
    return { ok: false, action: "failed", reason: (res && res.data && res.data.error) || "send_failed", status: res && res.status, writes: 0 };
  }
  const next = { ...state, [name]: { week: wk, at: now, lang: post.lang }, lastByChannel: { ...(state.lastByChannel || {}), [channelId]: now } };
  await store.put(STATE_KEY, next);
  const extra = picked.length ? await recordPhraseKeys(store, picked.map((p) => p.key)) : 0;
  log({ msg: "channel_automation_sent", name, channelId, lang: post.lang });
  return { ok: true, action: "sent", channelId, lang: post.lang, messageId: (res.data && res.data.id) || null, phrases: picked.length, writes: 1 + extra };
}

/** True when an automated post went to channelId less than CHANNEL_MIN_GAP_MS ago (used by the #races motivation). */
export async function channelRecentlyPosted(store, channelId, now = Date.now()) {
  const state = (await store.get(STATE_KEY)) || {};
  const last = Number((state.lastByChannel || {})[String(channelId)] || 0);
  return !!last && now - last < CHANNEL_MIN_GAP_MS;
}
