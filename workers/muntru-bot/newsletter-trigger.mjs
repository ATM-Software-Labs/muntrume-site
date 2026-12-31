/**
 * Muntrume Motorsport · Daily newsletter, 100 % outside Cloudflare D1 (0 D1 reads, no api.muntru.me).
 *
 * Before: at 10:00 Madrid the bot POSTed https://api.muntru.me/v1/internal/newsletter-daily, which read
 * api.muntru.me/api/news and the email quota in D1; when D1 hit its daily cap the call failed (HTTP 400) and
 * nothing went out.
 *
 * Now the bot builds and delivers the bulletin itself, once per Madrid day from 10:00:
 * - Content (deterministic, every source optional with a short timeout):
 *   · the season week and its race sessions (data embedded in the bot at build time),
 *   · today's race results from #races (Discord REST, passed in by the caller),
 *   · the setups pack snapshot and the latest curated news items (embedded JSON, same files muntru.me serves),
 *   · the latest team dispatch from https://muntru.me/noticias-equipo.md (public static file, never api.muntru.me).
 * - Delivery:
 *   · Discord: one short Markdown post in AUTOMATED (#bop-laps) or NEWSLETTER_DISCORD_CHANNEL_ID (never #general / RACE FORUM).
 *   · Email (optional): Resend REST with secret RESEND_API_KEY, only to NEWSLETTER_TEST_TO when it is exactly the
 *     allowed test address (atrumin16@gmail.com). Sending to a Resend Audience (RESEND_AUDIENCE_ID) also needs
 *     NEWSLETTER_AUDIENCE_SEND = "1" (off by default). Without the key the email step is skipped cleanly.
 * - Dedupe per Madrid day in DO storage (key newsletter_offd1_v1), max 3 attempts 5 min apart, written once per attempt.
 *   Kill switch: NEWSLETTER_TRIGGER_ENABLED = "0".
 */
import { madridHour, madridDate } from "./owner-digest.mjs";
import { emailOwnerSafe } from "./owner-mail.mjs";

export const NEWSLETTER_TRIGGER_KEY = "newsletter_offd1_v1";
export const NEWSLETTER_HOUR_MADRID = 10;
export const NEWSLETTER_MAX_ATTEMPTS = 3;
export const NEWSLETTER_DEFAULT_CHANNEL = "1581819115767599194"; // #bop-laps (AUTOMATED)
export const ALLOWED_TEST_TO = "atrumin16@gmail.com";
export const TEAM_MD_PATH = "/noticias-equipo.md";
export const FETCH_TIMEOUT_MS = 5000;
const RETRY_GAP_MS = 5 * 60_000;
const FORBIDDEN_CHANNELS = ["1188239583478022167", "1351882142078079017"]; // #general, RACE FORUM
const RESEND_API = "https://api.resend.com";

const slugify = (e) => String(e || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oneLine = (s, n = 140) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

/** Latest dispatches from noticias-equipo.md (title / date / url), newest first. */
export function parseTeamDispatches(md, origin = "https://muntru.me") {
  const out = [];
  for (const block of String(md || "").split(/^---\s*$/m)) {
    const lines = block.trim().split(/\r?\n/);
    const titleLine = lines.find((l) => /^#\s+/.test(l));
    if (!titleLine) continue;
    const title = titleLine.replace(/^#\s+/, "").trim();
    const dm = block.match(/^\*\*(?:Fecha|Date):\*\*\s*(\d{4}-\d{2}-\d{2})/mi);
    out.push({ title, date: dm ? dm[1] : "", url: String(origin).replace(/\/+$/, "") + "/noticias/" + slugify(title) + "/" });
  }
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function seasonWeek(data, nowMs) {
  const weeks = Array.isArray(data && data.weeks) ? data.weeks : [];
  const startMs = Date.parse(String((data && data.seasonStart) || "2026-12-15") + "T00:00:00Z");
  let n = Number.isFinite(startMs) && nowMs >= startMs ? Math.floor((nowMs - startMs) / (7 * 86400_000)) + 1 : 1;
  n = Math.min(13, Math.max(1, n));
  return weeks.find((w) => Number(w.weekNum) === n) || { weekNum: n };
}
const trk = (name, cfg) => (cfg ? name + " (" + cfg + ")" : name);

/**
 * Builds the bulletin (pure, no I/O). Returns { subject, markdown, html, text, sections }.
 * races: parsed results of today ({ finishPos, fieldSize, track, car, irDelta, incidents }).
 */
export function buildNewsletter({ nowMs = Date.now(), data = {}, setups = null, feed = null, dispatches = [], races = [], origin = "https://muntru.me" } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const day = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long" }).format(new Date(nowMs));
  const w = seasonWeek(data, nowMs);
  const sessions = [];
  if (w.necTrack) sessions.push("Resistencia (NEC) — " + trk(w.necTrack, w.necConfig));
  if (w.gtSprintTrack) sessions.push("GT3 Sprint — " + trk(w.gtSprintTrack, w.gtSprintConfig));
  if (w.imsaTrack) sessions.push("Multiclase — " + trk(w.imsaTrack, w.imsaConfig));
  const raceLines = (Array.isArray(races) ? races : []).slice(-8).map((r) => {
    const st = [r.irDelta != null ? "iR " + (r.irDelta > 0 ? "+" : "") + r.irDelta : "", r.incidents != null ? r.incidents + "x" : ""].filter(Boolean).join(" · ");
    return "P" + r.finishPos + "/" + r.fieldSize + " · " + oneLine(String(r.track || "").replace(/^autodromo nazionale\s+/i, "").replace(/\s*-\s*grand prix$/i, " GP"), 50) + (r.car ? " · " + oneLine(r.car, 40) : "") + (st ? " · " + st : "");
  });
  const setupLine = setups && Number(setups.totalRealVariantSto) > 0
    ? Number(setups.totalRealVariantSto) + " archivos de setup en el pack" + (setups.season ? " · " + oneLine(setups.season, 30) : "")
    : "";
  const items = (Array.isArray(feed && feed.items) ? feed.items : []).filter((i) => i && i.title && /^https?:\/\//.test(String(i.url || "")))
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""))).slice(0, 3)
    .map((i) => ({ title: oneLine(i.title, 110), url: String(i.url) }));
  const dispatch = Array.isArray(dispatches) && dispatches[0] ? dispatches[0] : null;

  const subject = "Boletín Muntrume · " + day;
  const md = ["### Boletín diario · " + day];
  md.push("**Semana " + w.weekNum + "**" + (sessions.length ? "" : " · " + site + "/calendar/"));
  sessions.forEach((s, i) => md.push((i + 1) + ". " + s));
  if (raceLines.length) { md.push("**Carreras de hoy (" + raceLines.length + ")**"); raceLines.forEach((l) => md.push("- " + l)); }
  if (setupLine) md.push("**Setups:** " + setupLine + " · <" + site + "/setups/>");
  if (items.length) { md.push("**Novedades**"); items.forEach((i) => md.push("- [" + i.title.replace(/[[\]]/g, "") + "](<" + i.url + ">)")); }
  if (dispatch) md.push("**Último despacho:** [" + oneLine(dispatch.title, 100).replace(/[[\]]/g, "") + "](<" + dispatch.url + ">)" + (dispatch.date ? " · " + dispatch.date : ""));
  md.push("<" + site + "/noticias/>");
  const markdown = md.join("\n").slice(0, 1900);

  const li = (arr) => arr.map((x) => "<li>" + x + "</li>").join("");
  const html = '<!doctype html><html lang="es"><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:0 auto;padding:16px">'
    + "<h2 style=\"margin:0 0 4px\">Boletín diario</h2><p style=\"margin:0 0 16px;color:#52525b\">" + esc(day) + "</p>"
    + "<h3>Semana " + esc(w.weekNum) + "</h3>" + (sessions.length ? "<ol>" + li(sessions.map(esc)) + "</ol>" : "")
    + (raceLines.length ? "<h3>Carreras de hoy</h3><ul>" + li(raceLines.map(esc)) + "</ul>" : "")
    + (setupLine ? "<p><strong>Setups:</strong> " + esc(setupLine) + ' · <a href="' + esc(site + "/setups/") + '">muntru.me/setups</a></p>' : "")
    + (items.length ? "<h3>Novedades</h3><ul>" + li(items.map((i) => '<a href="' + esc(i.url) + '">' + esc(i.title) + "</a>")) + "</ul>" : "")
    + (dispatch ? '<p><strong>Último despacho:</strong> <a href="' + esc(dispatch.url) + '">' + esc(dispatch.title) + "</a></p>" : "")
    + '<p><a href="' + esc(site + "/noticias/") + '">Portal de noticias</a></p>'
    + '<p style="color:#71717a;font-size:12px">Muntrume Motorsport · ' + esc(site) + "</p></body></html>";
  const text = markdown.replace(/\*\*/g, "").replace(/^### /m, "").replace(/\[([^\]]+)\]\(<([^>]+)>\)/g, "$1 $2").replace(/<(https?:[^>]+)>/g, "$1");
  return { subject, markdown, html, text, sections: { sessions: sessions.length, races: raceLines.length, news: items.length, dispatch: !!dispatch, setups: !!setupLine } };
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r(null), ms); })]);
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Reads the public team dispatches from muntru.me (static file). Only the public site origin is accepted. */
export async function loadDispatches({ env = {}, fetchFn = (...a) => fetch(...a), timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  let origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  try { const h = new URL(origin).hostname; if (h !== "muntru.me" && h !== "www.muntru.me") origin = "https://muntru.me"; } catch { origin = "https://muntru.me"; }
  const res = await bounded(() => fetchFn(origin + TEAM_MD_PATH, { headers: { "User-Agent": "muntru-bot-newsletter" } }), timeoutMs);
  if (!res || !res.ok) return { ok: false, dispatches: [] };
  const txt = await bounded(() => res.text(), timeoutMs);
  return { ok: typeof txt === "string", dispatches: parseTeamDispatches(txt || "", origin).slice(0, 3) };
}

/** Email recipient guard: only the allowed test address. */
export function resolveTestRecipient(env = {}) {
  const to = String(env.NEWSLETTER_TEST_TO || "").trim().toLowerCase();
  if (!to) return { error: "NEWSLETTER_TEST_TO not set" };
  if (to !== ALLOWED_TEST_TO) return { error: "recipient_not_allowed" };
  return { to };
}

/** Optional email via Resend. Never throws; returns { sent, id?, skipped?, error? }. */
export async function sendNewsletterEmail({ env = {}, mail, fetchFn = (...a) => fetch(...a), timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  const key = String(env.RESEND_API_KEY || "").trim();
  if (!key) return { sent: false, skipped: "missing RESEND_API_KEY" };
  const from = String(env.NEWSLETTER_FROM || "Muntrume Motorsport <admin@mail.muntru.me>");
  const headers = { Authorization: "Bearer " + key, "Content-Type": "application/json" };
  const out = { sent: false };
  const rcpt = resolveTestRecipient(env);
  if (!rcpt.error) {
    const r = await bounded(() => fetchFn(RESEND_API + "/emails", { method: "POST", headers, body: JSON.stringify({ from, to: [rcpt.to], subject: mail.subject, html: mail.html, text: mail.text }) }), timeoutMs);
    if (r && r.ok) { const j = await bounded(() => r.json(), timeoutMs); out.sent = true; out.id = (j && j.id) || null; }
    else out.error = "resend_" + ((r && r.status) || "timeout");
  } else out.skipped = rcpt.error;
  const audience = String(env.RESEND_AUDIENCE_ID || "").trim();
  if (audience && env.NEWSLETTER_AUDIENCE_SEND === "1") {
    const html = mail.html.replace("</body>", '<p style="font-size:12px"><a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Darse de baja</a></p></body>');
    const b = await bounded(() => fetchFn(RESEND_API + "/broadcasts", { method: "POST", headers, body: JSON.stringify({ audience_id: audience, from, subject: mail.subject, html, text: mail.text, name: mail.subject }) }), timeoutMs);
    const bj = b && b.ok ? await bounded(() => b.json(), timeoutMs) : null;
    if (bj && bj.id) {
      const s = await bounded(() => fetchFn(RESEND_API + "/broadcasts/" + bj.id + "/send", { method: "POST", headers, body: "{}" }), timeoutMs);
      out.audience = s && s.ok ? { sent: true, id: bj.id } : { sent: false, error: "broadcast_send_" + ((s && s.status) || "timeout") };
    } else out.audience = { sent: false, error: "broadcast_create_" + ((b && b.status) || "timeout") };
  }
  return out;
}

/**
 * Runs the daily bulletin when due. deps: api (Discord REST), races (today's results or a lazy async getter), data / setups / feed (embedded).
 *
 * Pruebas en entorno seguro (no afectan app-updates ni DAILY_DIGEST_DRY_RUN):
 *   - dryRun: true  -> devuelve { action: "dry_run", ... } con el markdown/subject y 0 escrituras.
 *                     No publica en Discord, no envía correo, no escribe store.
 *   - force: true   -> salta la puerta de las 10:00 Madrid pero respeta el dedupe una vez al día.
 *   - dryRun + force -> previsualiza el boletín de hoy sin publicar nada.
 *
 * Estos flags son independientes de DAILY_DIGEST_DRY_RUN (dueño, 21:00) y de app-updates (09:00, #app-updates).
 * Cada uno tiene su propia clave de store y su propio horario.
 */
export async function maybeTriggerNewsletter({ env = {}, store, api = null, fetchFn = (...a) => fetch(...a), now = () => Date.now(), log = () => {}, data = {}, setups = null, feed = null, races = [], force = false, dryRun = false, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  if (env.NEWSLETTER_TRIGGER_ENABLED === "0") return { action: "skip", skipped: true, reason: "disabled" };
  const t = now();
  if (!force && madridHour(t) < NEWSLETTER_HOUR_MADRID) return { action: "skip", skipped: true, reason: "not_time" };
  const day = madridDate(t);
  const prev = (store && (await store.get(NEWSLETTER_TRIGGER_KEY).catch(() => null))) || null;
  // same es el registro del día (sea exitoso o fallido); si no hay prev o el día no coincide, lo tratamos como nuevo
  const same = prev && prev.day === day ? prev : null;
  if (same && same.ok) return { action: "skip", skipped: true, reason: "already_done_today" };
  if (same && (same.attempts || 0) >= NEWSLETTER_MAX_ATTEMPTS) return { action: "skip", skipped: true, reason: "max_attempts" };
  if (!force && same && same.lastAttemptAt && t - same.lastAttemptAt < RETRY_GAP_MS) return { action: "skip", skipped: true, reason: "retry_gap" };
  const { dispatches } = await loadDispatches({ env, fetchFn, timeoutMs });
  let raceList = races;
  if (typeof races === "function") { try { raceList = await races(); } catch { raceList = []; } } // lazy: only read #races once the bulletin is really due
  const mail = buildNewsletter({ nowMs: t, data, setups, feed, dispatches, races: Array.isArray(raceList) ? raceList : [], origin: env.PUBLIC_SITE_ORIGIN });
  if (dryRun) return { action: "dry_run", dryRun: true, ok: true, day, subject: mail.subject, markdown: mail.markdown, sections: mail.sections, d1Reads: 0 };
  let channelId = String(env.NEWSLETTER_DISCORD_CHANNEL_ID || NEWSLETTER_DEFAULT_CHANNEL);
  if (FORBIDDEN_CHANNELS.includes(channelId) || channelId === String(env.GENERAL_CHANNEL_ID || "")) channelId = NEWSLETTER_DEFAULT_CHANNEL;
  const discord = { ok: false, channelId, messageId: null };
  if (typeof api === "function") {
    const res = await bounded(() => api("POST", "/channels/" + channelId + "/messages", { content: mail.markdown, flags: 4, allowed_mentions: { parse: [] } }), timeoutMs);
    discord.ok = !!(res && res.ok);
    discord.messageId = (res && res.ok && res.data && res.data.id) || null;
    if (!discord.ok) discord.status = (res && res.status) || 0;
  }
  const email = await sendNewsletterEmail({ env, mail, fetchFn, timeoutMs });
  const ownerMail = await emailOwnerSafe({ env, subject: mail.subject, text: mail.text, html: mail.html, fetchFn });
  if (ownerMail && ownerMail.ok) email.owner = { sent: true, via: ownerMail.via, id: ownerMail.id || null };
  else email.owner = { sent: false, reason: ownerMail && ownerMail.reason ? ownerMail.reason : "skipped" };
  const ok = discord.ok || !!email.sent;
  const attempts = ((same && same.attempts) || 0) + 1;
  const error = ok ? null : (typeof api === "function" ? "discord_" + (discord.status || 0) : "no_channel") + (email.error ? "," + email.error : "");
  const rec = { day, ok, mode: "offd1", d1Reads: 0, discord, email: { sent: !!email.sent, id: email.id || null, skipped: email.skipped || null, error: email.error || null, audience: email.audience || null }, sections: mail.sections, error, attempts, lastAttemptAt: t, at: new Date(t).toISOString() };
  if (store) await store.put(NEWSLETTER_TRIGGER_KEY, rec).catch(() => {});
  log(ok ? { msg: "newsletter_offd1_ok", day, discord: discord.ok, email: !!email.sent } : { msg: "newsletter_offd1_failed", day, error, attempts });
  return { action: ok ? "sent" : "failed", ...rec, channelId: discord.ok ? channelId : undefined, messageId: discord.messageId };
}

export async function newsletterTriggerStatus(store) {
  return (store && (await store.get(NEWSLETTER_TRIGGER_KEY).catch(() => null))) || null;
}

export function formatNewsletterResult(rec) {
  if (!rec) return "sin ejecuciones todavía";
  const when = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(rec.at));
  if (!rec.ok) return "falló · " + when + " (Madrid) · " + (rec.error || "error") + (rec.attempts ? " · intentos " + rec.attempts : "");
  const via = [rec.discord && rec.discord.ok ? "Discord" : "", rec.email && rec.email.sent ? "correo" : ""].filter(Boolean).join(" + ") || "OK";
  return "OK · " + when + " (Madrid) · " + via + " · 0 lecturas D1" + (rec.email && rec.email.skipped ? " · correo omitido (" + rec.email.skipped + ")" : "");
}
