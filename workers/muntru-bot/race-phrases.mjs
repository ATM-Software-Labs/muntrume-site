/**
 * Muntru Bot · One motivational phrase per race result posted today in RACES (REST only, 0 Cloudflare D1 reads).
 *
 * The race results bot (iRacePlan "Race Admin") posts an embed per finished race in #races. The live Gateway
 * already answers while it is connected; this catch-up covers the hours the Gateway sleeps, so every race of the
 * day gets its own short phrase as a reply:
 * - Only messages from the allow-listed results bot(s), only today's (Europe/Madrid), only real result embeds.
 * - Never replies to itself or to humans, never edits or deletes anything, never posts in #general / RACE FORUM.
 * - Skips results that already have a reply from the bot (live Gateway or a previous catch-up) and ids kept in storage.
 * - Phrases rotate ES -> EN -> CA and never repeat any of the last 8 used. Max 6 replies per run, short timeouts,
 *   stops at the first failure (no retry loop). Storage is written once, only after something was really sent.
 */
import { classifyRaceOutcome } from "./teammate.mjs";
import { raceNoiseReason, raceResultKey, extractDrivers, createMemberResolver, driverMention } from "./races-feed.mjs";
import { parseGarage61, garage61Line } from "./garage61.mjs";

export const RACE_PHRASES_KEY = "race_result_phrases_v1";
export const RACES_CHANNEL_ID = "1374758830977712148";
export const RESULT_BOT_IDS = Object.freeze(["1374759229096722495"]); // Race Admin (results notifications)
export const RECENT_KEEP = 8;
export const DONE_KEEP = 120; // message ids + result keys
export const MAX_PER_RUN = 6;
export const API_TIMEOUT_MS = 6000;
export const LANGS = ["es", "en", "ca"];

export const RESULT_PHRASES = {
  good: {
    es: [
      "Carrerón. Ritmo sólido y cabeza fría cuando tocaba.",
      "Así se suma: limpio, constante y sin regalar nada.",
      "Gran resultado. Ese ritmo mantenido vale oro para el equipo.",
      "Bien rematada. Frenada y tracción en su sitio y el resultado llega solo.",
      "Remontada de las buenas. A guardar esta referencia de setup.",
    ],
    en: [
      "Great race. Solid pace and a cool head when it mattered.",
      "That's how points are scored: clean, consistent, nothing given away.",
      "Strong result. That sustained pace is gold for the team.",
      "Well executed. Braking and exits clicked, the result followed.",
      "Proper climb through the field. Save that setup reference.",
    ],
    ca: [
      "Carreró. Ritme sòlid i cap fred quan tocava.",
      "Així es suma: net, constant i sense regalar res.",
      "Gran resultat. Aquest ritme mantingut val or per a l'equip.",
      "Ben rematada. Frenada i tracció al seu lloc i el resultat arriba sol.",
      "Remuntada de les bones. Guardeu aquesta referència de setup.",
    ],
  },
  bad: {
    es: [
      "Ánimo con esa. Respira, pasa página y a por la siguiente con la mente limpia.",
      "Se torció, pero el ritmo sigue ahí. La próxima sale redonda.",
      "Quédate con lo que funcionó en pista; el iR/SR se recupera sin forzar.",
      "Cabeza arriba, cero tilt y a por el próximo split con calma.",
      "Carrera dura. Un vistazo rápido a la repetición si ayuda y reset total.",
    ],
    en: [
      "Tough one. Breathe, turn the page and go again with a clear head.",
      "It went sideways, but the pace is still there. Next one bounces back.",
      "Keep what worked on track; the iR/SR comes back without forcing it.",
      "Heads up, zero tilt, and into the next split calm.",
      "Hard race. Quick look at the replay if it helps, then a full reset.",
    ],
    ca: [
      "Ànims amb aquesta. Respira, passa pàgina i a per la següent amb el cap net.",
      "S'ha torçat, però el ritme hi és. La pròxima sortirà rodona.",
      "Queda't amb el que ha funcionat a pista; l'iR/SR es recupera sense forçar.",
      "Cap amunt, zero tilt i a pel pròxim split amb calma.",
      "Cursa dura. Una ullada ràpida a la repetició si ajuda i reset total.",
    ],
  },
  neutral: {
    es: [
      "Carrera sumada. Cada vuelta en pista es kilometraje para la siguiente.",
      "Resultado de trabajo: a afinar un par de curvas y a repetir.",
      "Sin dramas y con datos nuevos. Buena base para la próxima.",
      "Ritmo en la zona. Un poco más de limpieza y el puesto sube.",
      "Seguimos. La constancia de hoy es el resultado de mañana.",
    ],
    en: [
      "Race banked. Every lap is mileage for the next one.",
      "Working result: sharpen a couple of corners and go again.",
      "No drama and fresh data. Good base for the next one.",
      "Pace is in the window. A bit cleaner and the position climbs.",
      "Onwards. Today's consistency is tomorrow's result.",
    ],
    ca: [
      "Cursa sumada. Cada volta a pista és quilometratge per a la següent.",
      "Resultat de feina: afinar un parell de revolts i repetir.",
      "Sense dramas i amb dades noves. Bona base per a la pròxima.",
      "Ritme a la zona. Una mica més net i la posició puja.",
      "Seguim. La constància d'avui és el resultat de demà.",
    ],
  },
};

export function madridDayKey(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date(ms));
}

const num = (s) => { const n = Number(String(s ?? "").replace(/[^\d.+-]/g, "")); return Number.isFinite(n) ? n : null; };

/** Parses a results embed ("🏁 Race Results: P1/27" or "DNF" + fields). Returns null when it is not a race result. */
export function parseRaceResultMessage(msg) {
  if (raceNoiseReason(msg) === "test") return null;
  const emb = (Array.isArray(msg && msg.embeds) ? msg.embeds : []).find((e) => /race\s*results?/i.test(String((e && e.title) || "")));
  if (!emb) return null;
  const pm = String(emb.title).match(/P(\d{1,3})\s*\/\s*(\d{1,3})/i);
  const dnf = !pm && /\bDNF\b|\bDSQ\b|\bDNS\b/i.test(String(emb.title));
  if (!pm && !dnf) return null;
  const f = {};
  let driverName = "", driverVal = "";
  for (const x of Array.isArray(emb.fields) ? emb.fields : []) {
    const k = String((x && x.name) || "").trim();
    const v = String((x && x.value) || "").trim();
    if (/^drivers?\s*1?\s*:/i.test(k) && !driverName) { driverName = k.replace(/^drivers?\s*1?\s*:\s*/i, "").trim(); driverVal = v; }
    else if (/^drivers?\s*\d*$/i.test(k) && !driverVal) { driverVal = v; f[k.toLowerCase()] = v; }
    else f[k.toLowerCase()] = v;
  }
  const ir = driverVal.match(/iR:\s*(\d+)\s*\(([+-]?\d+)\)/i);
  const sr = driverVal.match(/SR:\s*([\d.]+)\s*\(([+-]?[\d.]+)\)/i);
  const inc = driverVal.match(/Incidents?:\s*(\d+)/i);
  const laps = driverVal.match(/Laps?:\s*(\d+)/i);
  const best = driverVal.match(/Best\s*lap:\s*(\d{1,2}:[0-5]\d[.,]\d{3})/i);
  const avg = driverVal.match(/Avg\s*lap:\s*(\d{1,2}:[0-5]\d[.,]\d{3})/i);
  const drivers = extractDrivers(msg);
  const g61 = parseGarage61(msg);
  return {
    id: String(msg.id || ""),
    key: raceResultKey(msg),
    at: Date.parse(msg.timestamp || "") || null,
    finishPos: pm ? Number(pm[1]) : null, fieldSize: pm ? Number(pm[2]) : null, dnf,
    startPos: num(f["start position"]),
    series: f.series || "", track: f.track || "", car: f.car || "", sof: num(f.sof),
    driver: driverName || (drivers[0] && drivers[0].name) || "",
    drivers,
    irDelta: ir ? Number(ir[2]) : null, srDelta: sr ? Number(sr[2]) : null,
    incidents: inc ? Number(inc[1]) : null, laps: laps ? Number(laps[1]) : null,
    bestLap: best ? best[1] : null, avgLap: avg ? avg[1] : null,
    garage61: g61 && (g61.url || g61.bestLap) ? g61 : null,
  };
}

export function raceOutcome(r) {
  if (r && r.dnf) return "bad";
  const ir = Number(r && r.irDelta) || 0;
  const gained = r && r.startPos != null && r.finishPos != null ? r.startPos - r.finishPos : 0;
  if (ir > 0 && Number(r.incidents) >= 10) return "neutral"; // points gained but a messy race: no "clean race" praise
  if (ir > 0 && (Number(r.finishPos) <= 3 || ir >= 25 || gained >= 3)) return "good";
  return classifyRaceOutcome("", r) || "neutral";
}

/** Next language in the fixed ES -> EN -> CA cycle. */
export function nextLang(lastLang) {
  const i = LANGS.indexOf(lastLang);
  return LANGS[(i + 1) % LANGS.length];
}

/** Picks a phrase for one result: rotated language, outcome pool, never one of the recent keys. */
export function pickResultPhrase(outcome, state = {}, rand = Math.random) {
  const lang = nextLang(state.lastLang);
  const pool = (RESULT_PHRASES[outcome] || RESULT_PHRASES.neutral)[lang];
  const recent = Array.isArray(state.recent) ? state.recent : [];
  const keys = pool.map((_, i) => outcome + ":" + lang + ":" + i);
  const fresh = keys.filter((k) => !recent.includes(k));
  const list = fresh.length ? fresh : keys;
  const key = list[Math.floor(rand() * list.length)];
  return { key, lang, text: pool[Number(key.split(":")[2])] };
}

const shortTrack = (t) => String(t || "").replace(/^autodromo nazionale\s+/i, "").replace(/\s*-\s*grand prix$/i, " GP").trim();
const signed = (n, d = 0) => (n > 0 ? "+" : "") + (d ? Number(n).toFixed(d) : String(n));

/** Reply text: [driver] + compact result line + one phrase (one language). Optional Garage 61 line. */
export function buildResultReply(r, phrase, { mention = "", lang = "es" } = {}) {
  const bits = [r.dnf || r.finishPos == null ? "**DNF**" : "**P" + r.finishPos + "/" + r.fieldSize + "**"];
  if (mention) bits.unshift(mention);
  if (r.track) bits.push(shortTrack(r.track));
  if (r.car) bits.push(r.car);
  const stats = [];
  if (r.irDelta != null) stats.push("iR " + signed(r.irDelta));
  if (r.srDelta != null) stats.push("SR " + signed(r.srDelta, 2));
  if (r.incidents != null) stats.push(r.incidents + "x");
  const g = r.garage61 ? garage61Line(r.garage61, lang) : "";
  return (bits.join(" · ") + (stats.length ? " · " + stats.join(" · ") : "") + (g ? "\n" + g : "") + "\n" + phrase).slice(0, 600);
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0, data: { error: "timeout" } }), ms); })]);
  } catch (e) { return { ok: false, status: 0, data: { error: String((e && e.message) || e).slice(0, 80) } }; }
  finally { clearTimeout(timer); }
}

/** Today's race results in #races (REST read, newest 50 messages). Used by the catch-up and the daily newsletter. */
export async function fetchTodayResults({ env = {}, api, now = Date.now(), timeoutMs = API_TIMEOUT_MS } = {}) {
  const channelId = String(env.RACES_RESULTS_CHANNEL_ID || RACES_CHANNEL_ID);
  const res = await bounded(() => api("GET", "/channels/" + channelId + "/messages?limit=50"), timeoutMs);
  if (!res || !res.ok || !Array.isArray(res.data)) return { ok: false, channelId, status: res && res.status, messages: [], results: [] };
  const bots = new Set(String(env.RACE_RESULTS_BOT_IDS || RESULT_BOT_IDS.join(",")).split(",").map((s) => s.trim()).filter(Boolean));
  const today = madridDayKey(now);
  const results = [];
  for (const m of res.data) {
    if (!m || !m.author || !bots.has(String(m.author.id))) continue;
    const ts = Date.parse(m.timestamp || "");
    if (!Number.isFinite(ts) || madridDayKey(ts) !== today) continue;
    if (raceNoiseReason(m) === "test") continue;
    const r = parseRaceResultMessage(m);
    if (r && !results.some((x) => x.key === r.key)) results.push(r);
  }
  results.sort((a, b) => (a.at || 0) - (b.at || 0));
  return { ok: true, channelId, messages: res.data, results };
}

/**
 * Replies once to every race result of today that has no reply from the bot yet.
 * selfId: the bot's user id (= application id).
 */
export async function catchUpRacePhrases({ env = {}, api, store, now = Date.now(), dryRun = false, rand = Math.random, timeoutMs = API_TIMEOUT_MS, maxPerRun = MAX_PER_RUN, log = () => {}, fetched = null, resolver = null, dedupe = null } = {}) {
  if (env.RACE_PHRASES_ENABLED === "0") return { ok: true, skipped: true, reason: "disabled", writes: 0 };
  const channelId = String(env.RACES_RESULTS_CHANNEL_ID || RACES_CHANNEL_ID);
  const forbidden = [String(env.GENERAL_CHANNEL_ID || "1188239583478022167"), "1351882142078079017"];
  if (forbidden.includes(channelId)) return { ok: false, skipped: true, reason: "channel_blocked", writes: 0 };
  const got = fetched || (await fetchTodayResults({ env, api, now, timeoutMs }));
  if (!got.ok) return { ok: false, action: "failed", reason: "read_failed", status: got.status, writes: 0 };
  const selfId = String(env.DISCORD_APPLICATION_ID || "");
  const replied = new Set();
  for (const m of got.messages) {
    if (m && m.author && String(m.author.id) === selfId && m.message_reference && m.message_reference.message_id) replied.add(String(m.message_reference.message_id));
  }
  const state = (store && (await store.get(RACE_PHRASES_KEY))) || {};
  const done = new Set(Array.isArray(state.done) ? state.done : []);
  const pending = got.results.filter((r) => r.id && !replied.has(r.id) && !done.has(r.id) && !done.has(r.key) && !(dedupe && dedupe.has(r.key, now)));
  const who = resolver || createMemberResolver({ api, guildId: String(env.DISCORD_GUILD_ID || "1188239582865661992"), env, timeoutMs: Math.min(timeoutMs, 6000) });
  if (!pending.length) return { ok: true, skipped: true, reason: "no_new_items", races: got.results.length, writes: 0 };
  let cur = { recent: Array.isArray(state.recent) ? state.recent.slice() : [], lastLang: state.lastLang || null };
  const sent = [];
  const previews = [];
  for (const r of pending.slice(0, maxPerRun)) {
    const pick = pickResultPhrase(raceOutcome(r), cur, rand);
    const drv = (r.drivers && r.drivers[0]) || (r.driver ? { name: r.driver, userId: null } : null);
    const men = driverMention(drv, drv ? await who.resolve(drv) : null);
    const content = buildResultReply(r, pick.text, { mention: men.prefix, lang: pick.lang });
    cur = { recent: [...cur.recent, pick.key].slice(-RECENT_KEEP), lastLang: pick.lang };
    if (dryRun) { previews.push({ replyTo: r.id, lang: pick.lang, content, allowed_mentions: men.allowed_mentions }); continue; }
    if (dedupe && !dedupe.claim(r.key, now)) continue; // the live Gateway already answered this race
    const res = await bounded(() => api("POST", "/channels/" + channelId + "/messages", {
      content, allowed_mentions: men.allowed_mentions,
      message_reference: { message_id: r.id, channel_id: channelId, fail_if_not_exists: false },
    }), timeoutMs);
    if (!res || !res.ok) { log({ msg: "race_phrase_failed", status: res && res.status }); break; }
    sent.push({ replyTo: r.id, messageId: (res.data && res.data.id) || null, lang: pick.lang });
    done.add(r.id);
    if (r.key) done.add(r.key);
  }
  if (dryRun) return { ok: true, dryRun: true, pending: pending.length, previews, writes: 0 };
  if (!sent.length) return { ok: false, action: "failed", reason: "send_failed", writes: 0 };
  if (store) await store.put(RACE_PHRASES_KEY, { done: [...done].slice(-DONE_KEEP), recent: cur.recent, lastLang: cur.lastLang, lastAt: now });
  log({ msg: "race_phrases_sent", count: sent.length });
  return { ok: true, action: "sent", sent: sent.length, channelId, replies: sent, races: got.results.length, writes: 1 };
}

/**
 * Live path (Gateway MESSAGE_CREATE in RACES): exactly one reply per real race result.
 * Ignores tests, edits (isUpdate), weekly summaries, humans, other bots, duplicates (memory dedupe + stored ids).
 * One bounded POST, no retry loop; storage written once, only after a real send.
 */
export async function replyToLiveRaceResult({ msg, env = {}, api, store = null, resolver = null, dedupe = null, now = Date.now(), rand = Math.random, selfId = null, isUpdate = false, timeoutMs = API_TIMEOUT_MS, log = () => {} } = {}) {
  if (env.RACE_PHRASES_ENABLED === "0") return { ok: true, skipped: true, reason: "disabled" };
  const channelId = String(env.RACES_RESULTS_CHANNEL_ID || RACES_CHANNEL_ID);
  if (!msg || String(msg.channel_id || "") !== channelId) return { ok: true, skipped: true, reason: "other_channel" };
  const noise = raceNoiseReason(msg, { selfId, isUpdate });
  if (noise) return { ok: true, skipped: true, reason: noise };
  const bots = new Set(String(env.RACE_RESULTS_BOT_IDS || RESULT_BOT_IDS.join(",")).split(",").map((x) => x.trim()).filter(Boolean));
  if (!msg.author || !bots.has(String(msg.author.id))) return { ok: true, skipped: true, reason: "not_results_bot" };
  const r = parseRaceResultMessage(msg);
  if (!r) return { ok: true, skipped: true, reason: "not_a_race" };
  if (dedupe && dedupe.has(r.key, now)) return { ok: true, skipped: true, reason: "duplicate" };
  const state = (store && (await store.get(RACE_PHRASES_KEY))) || {};
  const done = new Set(Array.isArray(state.done) ? state.done : []);
  if (done.has(r.id) || done.has(r.key)) return { ok: true, skipped: true, reason: "duplicate" };
  if (dedupe && !dedupe.claim(r.key, now)) return { ok: true, skipped: true, reason: "duplicate" };
  const pick = pickResultPhrase(raceOutcome(r), { recent: state.recent, lastLang: state.lastLang }, rand);
  const drv = (r.drivers && r.drivers[0]) || (r.driver ? { name: r.driver, userId: null } : null);
  const who = resolver || createMemberResolver({ api, guildId: String(env.DISCORD_GUILD_ID || "1188239582865661992"), env });
  const men = driverMention(drv, drv ? await who.resolve(drv) : null);
  const content = buildResultReply(r, pick.text, { mention: men.prefix, lang: pick.lang });
  const res = await bounded(() => api("POST", "/channels/" + channelId + "/messages", {
    content, allowed_mentions: men.allowed_mentions,
    message_reference: { message_id: r.id, channel_id: channelId, fail_if_not_exists: false },
  }), timeoutMs);
  if (!res || !res.ok) { log({ msg: "race_live_reply_failed", status: res && res.status }); return { ok: false, action: "failed", status: res && res.status }; }
  done.add(r.id); if (r.key) done.add(r.key);
  const recent = [...(Array.isArray(state.recent) ? state.recent : []), pick.key].slice(-RECENT_KEEP);
  if (store) await store.put(RACE_PHRASES_KEY, { done: [...done].slice(-DONE_KEEP), recent, lastLang: pick.lang, lastAt: now });
  return { ok: true, action: "sent", messageId: (res.data && res.data.id) || null, lang: pick.lang, mentioned: (men.allowed_mentions.users || [])[0] || null };
}
