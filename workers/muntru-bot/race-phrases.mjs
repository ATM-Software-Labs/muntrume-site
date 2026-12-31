/**
 * Muntru Bot · One motivational phrase per race result posted in RACES (REST only, 0 Cloudflare D1 reads).
 *
 * The race results webhook (iRacePlan "Race Control" / "Race Admin") posts an embed per finished race in #races.
 * The live Gateway answers while connected; this catch-up covers hours the Gateway sleeps (including late-night
 * races from 22:00–02:00 Madrid), so every recent race gets its own short motivational reply:
 * - Only messages from the allow-listed results bot(s), only today's / recent overnight races (Europe/Madrid).
 * - Never replies to itself or to humans, never deletes anything, never posts in #general / RACE FORUM.
 * - Replaces expiring Backblaze B2 / missing / SVG thumbnails on the webhook embed with a permanent raster
 *   official series logo (JPG/PNG) and formats SR / iR / Incidents in Markdown inline code boxes.
 * - Phrases are always in the #races default language (Spanish, the server's Discord language) unless RACES_LANG
 *   explicitly sets en / ca. The language is never taken from the English Race Control webhook text. Rotation
 *   ES -> EN -> CA was removed. Never repeat any of the last 8 used. Max 6 replies per run, short timeouts,
 *   stops at the first failure (no retry loop). Storage is written once, only after something was really sent.
 */
import { classifyRaceOutcome } from "./teammate.mjs";
import { raceNoiseReason, raceResultKey, extractDrivers, createMemberResolver, driverMention } from "./races-feed.mjs";
import { parseGarage61, garage61Line } from "./garage61.mjs";
import { withRacesTranslateButton } from "./races-translate.mjs";
import { isGarage61RecordEmbed, sanitizeEmbedThumbnail } from "./embed-sanitizer.mjs";
import seriesLogosCatalog from "../../src/data/iracing-series-logos.json" with { type: "json" };

export const RACE_PHRASES_KEY = "race_result_phrases_v1";
export const RACES_CHANNEL_ID = "1374758830977712148";
export const RESULT_BOT_IDS = Object.freeze(["1374759229096722495"]); // Race Control / Race Admin (iRacePlan webhook)
export const RECENT_KEEP = 8;
export const DONE_KEEP = 120; // message ids + result keys
export const MAX_PER_RUN = 6;
export const API_TIMEOUT_MS = 6000;
export const OVERNIGHT_LOOKBACK_MS = 14 * 3600_000;
export const LANGS = ["es", "en", "ca"];
export const DEFAULT_RACES_LANG = "es";

/**
 * Language of Muntru Bot posts in #races: explicit RACES_LANG (es / en / ca) only, otherwise Spanish.
 * Never derived from the webhook embed text (Race Control writes in English).
 */
export function racesLang(env = {}) {
  const raw = String((env && env.RACES_LANG) || "").trim().toLowerCase();
  const base = raw.split(/[-_]/)[0];
  return LANGS.includes(base) ? base : DEFAULT_RACES_LANG;
}
export const FALLBACK_SERIES_LOGO = "https://muntru.me/og/default.png";

const RASTER_URL_RE = /^https:\/\/.+\.(?:jpe?g|png|webp)(?:\?.*)?$/i;
const EXPIRING_THUMB_RE = /X-Amz-Expires=|backblazeb2\.com|\.svg(?:\?|$)/i;
const STOP_WORDS = new Set(["by", "the", "of", "in", "and", "iracing", "series", "fixed", "open", "class", "presented"]);

function normSeriesTokens(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t && !STOP_WORDS.has(t));
}

const INDEXED_SERIES_LOGOS = (Array.isArray(seriesLogosCatalog) ? seriesLogosCatalog : [])
  .filter((item) => item && typeof item.logo === "string" && RASTER_URL_RE.test(item.logo))
  .map((item) => ({
    name: String(item.name || ""),
    slug: String(item.slug || ""),
    logo: item.logo,
    normName: String(item.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
    tokens: new Set([...normSeriesTokens(item.name), ...normSeriesTokens(item.slug)]),
  }));

/** Resolves an iRacing series name to a permanent raster (JPG/PNG/WebP) logo URL. Never returns SVG. */
export function resolveSeriesLogoUrl(seriesName) {
  const raw = String(seriesName || "").trim();
  if (!raw) return FALLBACK_SERIES_LOGO;
  const norm = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  for (const entry of INDEXED_SERIES_LOGOS) {
    if (entry.normName === norm || entry.slug === norm.replace(/\s+/g, "-")) return entry.logo;
  }
  const qTokens = normSeriesTokens(raw);
  if (!qTokens.length) return FALLBACK_SERIES_LOGO;
  let best = null;
  let bestScore = 0;
  for (const entry of INDEXED_SERIES_LOGOS) {
    let hits = 0;
    for (const t of qTokens) if (entry.tokens.has(t)) hits++;
    if (!hits) continue;
    const union = new Set([...qTokens, ...entry.tokens]).size;
    const recall = hits / qTokens.length;
    const jaccard = hits / union;
    const score = recall * 0.65 + jaccard * 0.35;
    if (score > bestScore && (hits >= 2 || recall >= 0.9)) {
      bestScore = score;
      best = entry;
    }
  }
  return best && bestScore >= 0.45 ? best.logo : FALLBACK_SERIES_LOGO;
}

/** True when a thumbnail URL is missing, SVG, or an expiring presigned S3/Backblaze URL. */
export function isExpiringOrInvalidThumbnail(url) {
  const u = String(url || "").trim();
  if (!u || !/^https:\/\//i.test(u)) return true;
  if (EXPIRING_THUMB_RE.test(u)) return true;
  return false;
}

/** Formats SR, iR and Incidents in a driver field value with Markdown inline code boxes (idempotent). */
export function formatDriverStatsMarkdown(value) {
  let out = String(value || "");
  if (!out) return out;
  out = out.replace(/(?<!`)\b(SR:\s*[\d.]+\s*\([+-]?[\d.]+\))(?!`)/gi, "`$1`");
  out = out.replace(/(?<!`)\b(iR:\s*\d+\s*\([+-]?\d+\))(?!`)/gi, "`$1`");
  out = out.replace(/(?<!`)\b(Incidents?:\s*\d+)(?!`)/gi, "`$1`");
  out = out.replace(/(`SR:[^`]+`)\s*\|\s*(`iR:[^`]+`)/gi, "$1 · $2");
  return out;
}

/**
 * Pure helper: upgrades a Race Control / iRacePlan embed with a permanent raster series logo
 * and Markdown inline code boxes for SR / iR / Incidents. Preserves all other fields intact.
 */
export function enhanceRaceResultEmbed(embed) {
  if (!embed || typeof embed !== "object") return { changed: false, embed };
  if (!/race\s*results?/i.test(String(embed.title || ""))) return { changed: false, embed };
  const fields = Array.isArray(embed.fields) ? embed.fields : [];
  const seriesField = fields.find((f) => f && /^series$/i.test(String(f.name || "").trim()));
  const seriesName = seriesField ? String(seriesField.value || "").trim() : "";
  let changed = false;

  const next = {
    ...(embed.title != null ? { title: embed.title } : {}),
    ...(embed.description != null ? { description: embed.description } : {}),
    ...(embed.url != null ? { url: embed.url } : {}),
    ...(embed.timestamp != null ? { timestamp: embed.timestamp } : {}),
    ...(embed.color != null ? { color: embed.color } : {}),
    ...(embed.footer ? { footer: { text: embed.footer.text, ...(embed.footer.icon_url ? { icon_url: embed.footer.icon_url } : {}) } } : {}),
    ...(embed.author ? { author: { name: embed.author.name, ...(embed.author.url ? { url: embed.author.url } : {}), ...(embed.author.icon_url ? { icon_url: embed.author.icon_url } : {}) } } : {}),
  };

  const curThumb = embed.thumbnail && embed.thumbnail.url ? String(embed.thumbnail.url) : "";
  if (isExpiringOrInvalidThumbnail(curThumb)) {
    const fixedLogo = resolveSeriesLogoUrl(seriesName);
    next.thumbnail = { url: fixedLogo };
    if (fixedLogo !== curThumb) changed = true;
  } else {
    next.thumbnail = { url: curThumb };
  }

  next.fields = fields.map((f) => {
    if (!f) return f;
    const name = String(f.name || "");
    const val = String(f.value || "");
    if (/^drivers?\b/i.test(name.trim())) {
      const formatted = formatDriverStatsMarkdown(val);
      if (formatted !== val) changed = true;
      return { name, value: formatted, inline: Boolean(f.inline) };
    }
    return { name, value: val, inline: Boolean(f.inline) };
  });

  return { changed, embed: next };
}

/**
 * Best-effort in-place PATCH of a Race Control webhook embed (permanent raster logo + inline code stats).
 * Never throws, never duplicates messages, 0 D1 reads.
 */
export async function patchWebhookRaceEmbed({ msg, channelId, api, webhookCache = null, timeoutMs = API_TIMEOUT_MS, log = () => {}, probeHead = true } = {}) {
  if (!msg || !msg.webhook_id || !Array.isArray(msg.embeds) || !msg.embeds.length) return { ok: true, skipped: true, reason: "not_webhook" };
  let anyChanged = false;
  const embeds = [];
  for (const e of msg.embeds) {
    if (isGarage61RecordEmbed(e)) {
      // Garage 61 team record embeds: validate thumbnail via HEAD and omit completely if broken/empty
      const san = await sanitizeEmbedThumbnail(e, { probeHead, fallbackUrl: null, timeoutMs: Math.min(timeoutMs, 2500) });
      if (san.changed) anyChanged = true;
      embeds.push(san.embed);
      continue;
    }
    const up = enhanceRaceResultEmbed(e);
    let candidate = up.changed ? up.embed : e;
    if (up.changed) anyChanged = true;
    const san = await sanitizeEmbedThumbnail(candidate, { probeHead, fallbackUrl: null, timeoutMs: Math.min(timeoutMs, 2500) });
    if (san.changed) anyChanged = true;
    embeds.push(san.embed);
  }
  if (!anyChanged) return { ok: true, skipped: true, reason: "already_clean" };
  const whId = String(msg.webhook_id);
  let token = webhookCache && webhookCache.get(whId);
  if (!token) {
    const list = await bounded(() => api("GET", "/channels/" + channelId + "/webhooks"), timeoutMs);
    if (!list || !list.ok || !Array.isArray(list.data)) return { ok: false, reason: "webhooks_unavailable" };
    for (const w of list.data) {
      if (w && w.id && w.token && webhookCache) webhookCache.set(String(w.id), String(w.token));
      if (w && String(w.id) === whId && w.token) token = String(w.token);
    }
  }
  if (!token) return { ok: false, reason: "webhook_token_missing" };
  const res = await bounded(() => api("PATCH", "/webhooks/" + whId + "/" + token + "/messages/" + msg.id, { embeds }), timeoutMs);
  if (!res || !res.ok) { log({ msg: "race_embed_patch_failed", status: res && res.status }); return { ok: false, status: res && res.status }; }
  return { ok: true, patched: true, messageId: String(msg.id) };
}

export const RESULT_PHRASES = {
  good: {
    es: [
      "Carrerón. Ritmo sólido y cabeza fría cuando tocaba.",
      "Así se suma: limpio, constante y sin regalar nada.",
      "Gran resultado. Ese ritmo mantenido vale oro para el equipo.",
      "Bien rematada. Frenada y tracción en su sitio y el resultado llega solo.",
      "Remontada de las buenas. A guardar esta referencia de setup.",
      "Buen trabajo en pista. Ritmo y limpieza que suman para el equipo.",
      "Carrera muy seria. Esa constancia es la que marca la diferencia.",
      "Así da gusto. Buenas decisiones y el resultado acompaña.",
      "Gran carrera. A revisar lo que funcionó y repetirlo la próxima.",
    ],
    en: [
      "Great race. Solid pace and a cool head when it mattered.",
      "That's how points are scored: clean, consistent, nothing given away.",
      "Strong result. That sustained pace is gold for the team.",
      "Well executed. Braking and exits clicked, the result followed.",
      "Proper climb through the field. Save that setup reference.",
      "Good work on track. Pace and clean laps that score for the team.",
      "Very solid race. That consistency is what makes the difference.",
      "Good to see. Right decisions, and the result followed.",
      "Great race. Review what worked and repeat it next time.",
    ],
    ca: [
      "Carreró. Ritme sòlid i cap fred quan tocava.",
      "Així es suma: net, constant i sense regalar res.",
      "Gran resultat. Aquest ritme mantingut val or per a l'equip.",
      "Ben rematada. Frenada i tracció al seu lloc i el resultat arriba sol.",
      "Remuntada de les bones. Guardeu aquesta referència de setup.",
      "Bona feina a pista. Ritme i neteja que sumen per a l'equip.",
      "Cursa molt seriosa. Aquesta constància és la que marca la diferència.",
      "Així fa goig. Bones decisions i el resultat acompanya.",
      "Gran cursa. A revisar el que ha funcionat i repetir-ho la pròxima.",
    ],
  },
  bad: {
    es: [
      "Ánimo con esa. Respira, pasa página y a por la siguiente con la mente limpia.",
      "Se torció, pero el ritmo sigue ahí. La próxima sale redonda.",
      "Quédate con lo que funcionó en pista; el iR/SR se recupera sin forzar.",
      "Cabeza arriba, cero tilt y a por el próximo split con calma.",
      "Carrera dura. Un vistazo rápido a la repetición si ayuda y reset total.",
      "No salió como tocaba, pero de estas también se aprende. A por la siguiente.",
      "Día complicado. Calma, datos y vuelta a empezar con buena base.",
      "Toca pasar página. El ritmo volverá con la cabeza despejada.",
      "Mala suerte en esta. Lo importante es salir limpio en la próxima.",
    ],
    en: [
      "Tough one. Breathe, turn the page and go again with a clear head.",
      "It went sideways, but the pace is still there. Next one bounces back.",
      "Keep what worked on track; the iR/SR comes back without forcing it.",
      "Heads up, zero tilt, and into the next split calm.",
      "Hard race. Quick look at the replay if it helps, then a full reset.",
      "It didn't go as planned, but these races teach too. On to the next one.",
      "Tricky day. Calm, data, and a fresh start from a good base.",
      "Time to turn the page. The pace will come back with a clear head.",
      "Bad luck this time. What matters is a clean run next time.",
    ],
    ca: [
      "Ànims amb aquesta. Respira, passa pàgina i a per la següent amb el cap net.",
      "S'ha torçat, però el ritme hi és. La pròxima sortirà rodona.",
      "Queda't amb el que ha funcionat a pista; l'iR/SR es recupera sense forçar.",
      "Cap amunt, zero tilt i a pel pròxim split amb calma.",
      "Cursa dura. Una ullada ràpida a la repetició si ajuda i reset total.",
      "No ha sortit com tocava, però d'aquestes també se n'aprèn. A per la següent.",
      "Dia complicat. Calma, dades i tornar a començar amb bona base.",
      "Toca passar pàgina. El ritme tornarà amb el cap clar.",
      "Mala sort en aquesta. L'important és sortir net a la pròxima.",
    ],
  },
  neutral: {
    es: [
      "Vuelta a vuelta: stint terminado, datos en el bolsillo y a pulir la siguiente.",
      "Ritmo en la zona. Un poco más de limpieza y el puesto sube.",
      "Buen rodaje. Cada carrera en este split afila la referencia de frenada.",
      "Trabajo hecho. A revisar telemetría dos minutos y a por la próxima.",
      "Constancia primero: el ritmo de carrera ya está, toca afinar detalles.",
      "Carrera correcta. Pequeños ajustes y el siguiente split sale mejor.",
      "Buen trabajo. A quedarse con las vueltas limpias y pulir el resto.",
      "Sesión aprovechada. Cada carrera deja una referencia más clara.",
      "Sin sobresaltos. Mantener este nivel y seguir sumando poco a poco.",
    ],
    en: [
      "Lap by lap: stint banked, data in hand, polish it for the next one.",
      "Pace is right in the window. A touch cleaner and the finish climbs.",
      "Solid seat time. Every race in this split sharpens the braking markers.",
      "Job done. Two minutes on telemetry and onto the next session.",
      "Consistency first: the race pace is there, now it's fine-tuning.",
      "Decent race. Small adjustments and the next split goes better.",
      "Good work. Keep the clean laps and polish the rest.",
      "Useful session. Every race leaves a clearer reference.",
      "No surprises. Keep this level and keep scoring little by little.",
    ],
    ca: [
      "Volta a volta: stint acabat, dades a la butxaca i a polir la següent.",
      "Ritme a la zona. Una mica més de neteja i la posició puja.",
      "Bon rodatge. Cada cursa en aquest split afina la referència de frenada.",
      "Feina feta. Dos minuts de telemetria i cap a la pròxima.",
      "Constància primer: el ritme de cursa hi és, toca afinar detalls.",
      "Cursa correcta. Petits ajustos i el següent split surt millor.",
      "Bona feina. A quedar-se amb les voltes netes i polir la resta.",
      "Sessió aprofitada. Cada cursa deixa una referència més clara.",
      "Sense ensurts. Mantenir aquest nivell i seguir sumant a poc a poc.",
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
    ir: ir ? Number(ir[1]) : null,
    sr: sr ? Number(sr[1]) : null,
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

/** Picks a phrase for one result in the given #races language (default Spanish), outcome pool, never one of the recent keys. */
export function pickResultPhrase(outcome, state = {}, rand = Math.random, lang = DEFAULT_RACES_LANG) {
  lang = LANGS.includes(lang) ? lang : DEFAULT_RACES_LANG;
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

/** Reply text: [driver] + compact result line with Markdown inline code stats + one phrase (one language). */
export function buildResultReply(r, phrase, { mention = "", lang = "es" } = {}) {
  const bits = [r.dnf || r.finishPos == null ? "**DNF**" : "**P" + r.finishPos + "/" + r.fieldSize + "**"];
  if (mention) bits.unshift(mention);
  if (r.track) bits.push(shortTrack(r.track));
  if (r.car) bits.push(r.car);
  const stats = [];
  if (r.sr != null && r.srDelta != null) stats.push("`SR: " + Number(r.sr).toFixed(2) + " (" + signed(r.srDelta, 2) + ")`");
  else if (r.srDelta != null) stats.push("`SR: " + signed(r.srDelta, 2) + "`");
  if (r.ir != null && r.irDelta != null) stats.push("`iR: " + r.ir + " (" + signed(r.irDelta) + ")`");
  else if (r.irDelta != null) stats.push("`iR: " + signed(r.irDelta) + "`");
  if (r.incidents != null) stats.push("`Incidents: " + r.incidents + "`");
  const g = r.garage61 ? garage61Line(r.garage61, lang) : "";
  return (bits.join(" · ") + (stats.length ? " · " + stats.join(" ") : "") + (g ? "\n" + g : "") + "\n" + phrase).slice(0, 600);
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0, data: { error: "timeout" } }), ms); })]);
  } catch (e) { return { ok: false, status: 0, data: { error: String((e && e.message) || e).slice(0, 80) } }; }
  finally { clearTimeout(timer); }
}

/** Mentions every driver listed in the result (max 4, one message per race); only those resolved users can be pinged. */
async function mentionAllDrivers(r, who) {
  const list = (r.drivers && r.drivers.length ? r.drivers : (r.driver ? [{ name: r.driver, userId: null }] : [])).slice(0, 4);
  if (!list.length) return driverMention(null, null);
  const parts = [];
  const users = [];
  for (const d of list) {
    const m = driverMention(d, await who.resolve(d));
    if (m.prefix) parts.push(m.prefix);
    for (const u of m.allowed_mentions.users || []) if (!users.includes(u)) users.push(u);
  }
  return { prefix: parts.join(" + "), allowed_mentions: { parse: [], ...(users.length ? { users } : {}), replied_user: false } };
}

/** Today's (or recent overnight) race results in #races (REST read, newest 50 messages). */
export async function fetchTodayResults({ env = {}, api, now = Date.now(), timeoutMs = API_TIMEOUT_MS, includeOvernight = false } = {}) {
  const channelId = String(env.RACES_RESULTS_CHANNEL_ID || RACES_CHANNEL_ID);
  const res = await bounded(() => api("GET", "/channels/" + channelId + "/messages?limit=50"), timeoutMs);
  if (!res || !res.ok || !Array.isArray(res.data)) return { ok: false, channelId, status: res && res.status, messages: [], results: [] };
  const bots = new Set(String(env.RACE_RESULTS_BOT_IDS || RESULT_BOT_IDS.join(",")).split(",").map((s) => s.trim()).filter(Boolean));
  const today = madridDayKey(now);
  const results = [];
  for (const m of res.data) {
    if (!m || !m.author || !bots.has(String(m.author.id))) continue;
    const ts = Date.parse(m.timestamp || "");
    if (!Number.isFinite(ts)) continue;
    const isToday = madridDayKey(ts) === today;
    const isRecentOvernight = includeOvernight && now >= ts && now - ts <= OVERNIGHT_LOOKBACK_MS;
    if (!isToday && !isRecentOvernight) continue;
    if (raceNoiseReason(m) === "test") continue;
    const r = parseRaceResultMessage(m);
    if (r && !results.some((x) => x.key === r.key)) results.push(r);
  }
  results.sort((a, b) => (a.at || 0) - (b.at || 0));
  return { ok: true, channelId, messages: res.data, results };
}

/**
 * Replies once to every recent race result (today + overnight lookback) that has no reply from the bot yet,
 * and upgrades expiring webhook thumbnails + inline-code stats in place.
 */
export async function catchUpRacePhrases({ env = {}, api, store, now = Date.now(), dryRun = false, rand = Math.random, timeoutMs = API_TIMEOUT_MS, maxPerRun = MAX_PER_RUN, log = () => {}, fetched = null, resolver = null, dedupe = null } = {}) {
  if (env.RACE_PHRASES_ENABLED === "0") return { ok: true, skipped: true, reason: "disabled", writes: 0 };
  const channelId = String(env.RACES_RESULTS_CHANNEL_ID || RACES_CHANNEL_ID);
  const forbidden = [String(env.GENERAL_CHANNEL_ID || "1188239583478022167"), "1351882142078079017"];
  if (forbidden.includes(channelId)) return { ok: false, skipped: true, reason: "channel_blocked", writes: 0 };
  const got = fetched || (await fetchTodayResults({ env, api, now, timeoutMs, includeOvernight: true }));
  if (!got.ok) return { ok: false, action: "failed", reason: "read_failed", status: got.status, writes: 0 };
  const selfId = String(env.DISCORD_APPLICATION_ID || "");
  const replied = new Set();
  const msgById = new Map();
  for (const m of got.messages) {
    if (m && m.id) msgById.set(String(m.id), m);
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
  const webhookCache = new Map();
  for (const r of pending.slice(0, maxPerRun)) {
    const pick = pickResultPhrase(raceOutcome(r), cur, rand, racesLang(env));
    const men = await mentionAllDrivers(r, who);
    const content = buildResultReply(r, pick.text, { mention: men.prefix, lang: pick.lang });
    cur = { recent: [...cur.recent, pick.key].slice(-RECENT_KEEP), lastLang: pick.lang };
    if (dryRun) { previews.push({ replyTo: r.id, lang: pick.lang, content, allowed_mentions: men.allowed_mentions }); continue; }
    if (dedupe && !dedupe.claim(r.key, now)) continue; // the live Gateway already answered this race
    const rawMsg = msgById.get(r.id);
    if (rawMsg && rawMsg.webhook_id) {
      await patchWebhookRaceEmbed({ msg: rawMsg, channelId, api, webhookCache, timeoutMs, log });
    }
    const res = await bounded(() => api("POST", "/channels/" + channelId + "/messages", {
      content, allowed_mentions: men.allowed_mentions,
      components: withRacesTranslateButton([]), // discreet EN/CA button: ephemeral translation for the reader
      message_reference: { message_id: r.id, channel_id: channelId, fail_if_not_exists: false },
    }), timeoutMs);
    if (!res || !res.ok) { if (dedupe) dedupe.release(r.key); log({ msg: "race_phrase_failed", status: res && res.status }); break; }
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
 * Also upgrades expiring webhook thumbnails + inline-code stats in place.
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
  if (msg.webhook_id) {
    await patchWebhookRaceEmbed({ msg, channelId, api, webhookCache: new Map(), timeoutMs, log });
  }
  const pick = pickResultPhrase(raceOutcome(r), { recent: state.recent, lastLang: state.lastLang }, rand, racesLang(env));
  const who = resolver || createMemberResolver({ api, guildId: String(env.DISCORD_GUILD_ID || "1188239582865661992"), env });
  const men = await mentionAllDrivers(r, who);
  const content = buildResultReply(r, pick.text, { mention: men.prefix, lang: pick.lang });
  const res = await bounded(() => api("POST", "/channels/" + channelId + "/messages", {
    content, allowed_mentions: men.allowed_mentions,
    components: withRacesTranslateButton([]),
    message_reference: { message_id: r.id, channel_id: channelId, fail_if_not_exists: false },
  }), timeoutMs);
  if (!res || !res.ok) { if (dedupe) dedupe.release(r.key); log({ msg: "race_live_reply_failed", status: res && res.status }); return { ok: false, action: "failed", status: res && res.status }; }
  done.add(r.id); if (r.key) done.add(r.key);
  const recent = [...(Array.isArray(state.recent) ? state.recent : []), pick.key].slice(-RECENT_KEEP);
  if (store) await store.put(RACE_PHRASES_KEY, { done: [...done].slice(-DONE_KEEP), recent, lastLang: pick.lang, lastAt: now });
  return { ok: true, action: "sent", messageId: (res.data && res.data.id) || null, lang: pick.lang, mentioned: (men.allowed_mentions.users || [])[0] || null };
}
