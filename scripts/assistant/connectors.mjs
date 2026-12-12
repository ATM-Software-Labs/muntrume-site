/**
 * Connectors for Muntrume Assistant. Every connector is OFF until its env vars are set. Pure module (fetch + Web Crypto).
 *  - Telegram bot (webhook or long-poll): TELEGRAM_BOT_TOKEN (+ TELEGRAM_WEBHOOK_SECRET for webhook mode)
 *  - Outgoing webhooks (announcements / weekly digest): ASSISTANT_WEBHOOK_URLS (+ optional ASSISTANT_WEBHOOK_SECRET signature)
 *  - Weekly digest (Monday): sent to the webhooks and/or TELEGRAM_DIGEST_CHAT_ID
 */
import { cleanText, CLASSES, isValidTimeZone, formatInTz, hashStr, tr } from "./core.mjs";

const has = (env, k) => typeof env[k] === "string" && env[k].trim() !== "";
const plain = (t) => String(t || "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1");

/** Which connectors are active and which env vars are missing. Never returns values. */
export function connectorStatus(env = {}) {
  const need = (...keys) => keys.filter((k) => !has(env, k));
  const row = (id, label, required, extra = {}) => { const missing = need(...required); return { id, label, active: missing.length === 0, missing, ...extra }; };
  const discordReq = ["DISCORD_BOT_TOKEN", "DISCORD_APPLICATION_ID", "DISCORD_PUBLIC_KEY", "DISCORD_GUILD_ID", "DISCORD_STAFF_CHANNEL_ID", "INVITE_SIGNING_SECRET"];
  const webhooks = has(env, "ASSISTANT_WEBHOOK_URLS"), tgDigest = has(env, "TELEGRAM_BOT_TOKEN") && has(env, "TELEGRAM_DIGEST_CHAT_ID");
  return [
    row("ai", "IA (endpoint chat-completions)", ["ASSISTANT_AI_BASE_URL"], { note: has(env, "ASSISTANT_AI_MODEL") ? "modelo fijado" : "modelo automático (GET /models)", key: has(env, "ASSISTANT_AI_API_KEY") ? "set" : "unset" }),
    row("discord", "Discord (slash commands + /alta)", discordReq),
    row("discord-gateway", "Discord menciones y DMs", [...discordReq, "ASSISTANT_GATEWAY"], { note: "requiere el intent Message Content" }),
    row("discord-events", "Discord eventos del servidor", [...discordReq, "ASSISTANT_GUILD_EVENTS"], { note: "requiere el permiso Manage Events" }),
    row("web", "Web /asistente/ + POST /assistant/chat", [], { note: "siempre disponible con assistant:serve; la página usa PUBLIC_ASSISTANT_ENDPOINT en el build" }),
    row("telegram", "Telegram bot", ["TELEGRAM_BOT_TOKEN"], { note: has(env, "TELEGRAM_WEBHOOK_SECRET") ? "modo webhook (POST /assistant/telegram)" : "modo long-poll" }),
    row("webhooks", "Webhooks salientes (anuncios)", ["ASSISTANT_WEBHOOK_URLS"]),
    row("x", "Novedades de la comunidad (X API v2)", ["X_BEARER_TOKEN"], { note: "fuentes en assistant/config/x-sources.json" }),
    { id: "digest", label: "Resumen semanal (lunes)", active: (webhooks || tgDigest) && env.ASSISTANT_DIGEST !== "0", missing: webhooks || tgDigest ? [] : ["ASSISTANT_WEBHOOK_URLS | TELEGRAM_BOT_TOKEN+TELEGRAM_DIGEST_CHAT_ID"] },
    row("api", "API HTTP entrante (Bearer)", ["ASSISTANT_API_TOKEN"]),
    row("ics", "Feed ICS por usuario", ["ASSISTANT_FEED_SECRET", "ASSISTANT_PUBLIC_URL"]),
    { id: "mcp-http", label: "MCP por HTTP (POST /assistant/mcp)", active: has(env, "ASSISTANT_MCP_TOKEN") || has(env, "ASSISTANT_API_TOKEN"), missing: has(env, "ASSISTANT_MCP_TOKEN") || has(env, "ASSISTANT_API_TOKEN") ? [] : ["ASSISTANT_MCP_TOKEN"] },
    { id: "mcp-stdio", label: "MCP por stdio (npm run assistant:mcp)", active: true, missing: [] },
  ];
}

// ---------------------------------------------------------------- outgoing webhooks
async function hmacHex(secret, body) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function createWebhooks({ env = {}, fetchImpl = globalThis.fetch } = {}) {
  const urls = String(env.ASSISTANT_WEBHOOK_URLS || "").split(/[\s,]+/).map((u) => u.trim()).filter((u) => /^https:\/\//i.test(u));
  /** Discord channel webhooks get {content}; anything else gets {text, content, kind}. */
  async function send(text, kind = "announcement") {
    const results = [];
    for (const url of urls) {
      const discord = /\/api\/webhooks\/\d+\//.test(url);
      const payload = discord ? { content: String(text).slice(0, 1990), username: "Muntrume Assistant", allowed_mentions: { parse: [] } } : { kind, text: plain(text), content: String(text), source: "muntrume-assistant" };
      const body = JSON.stringify(payload);
      const headers = { "Content-Type": "application/json" };
      if (!discord && has(env, "ASSISTANT_WEBHOOK_SECRET")) headers["X-Muntrume-Signature"] = "sha256=" + (await hmacHex(env.ASSISTANT_WEBHOOK_SECRET, body));
      try { const r = await fetchImpl(url, { method: "POST", headers, body }); results.push({ ok: !!(r && r.ok), status: r && r.status }); } catch { results.push({ ok: false, status: 0 }); }
    }
    return results;
  }
  return { enabled: urls.length > 0, count: urls.length, send };
}

// ---------------------------------------------------------------- Telegram
export function createTelegram({ env = {}, engine, store, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const enabled = has(env, "TELEGRAM_BOT_TOKEN");
  const base = "https://api.telegram.org/bot" + (env.TELEGRAM_BOT_TOKEN || "");
  async function api(method, body) {
    if (!enabled) return { ok: false };
    try { const r = await fetchImpl(base + "/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { ok: !!(r.ok && j.ok !== false), data: j.result }; } catch { return { ok: false }; }
  }
  const send = (chatId, text) => api("sendMessage", { chat_id: chatId, text: plain(text).slice(0, 4000), disable_web_page_preview: true });
  /** /perfil clase GT3 · /perfil zona Europe/Madrid · /perfil idioma en · /perfil coche <car> · /perfil borrar */
  function profileCmd(userKey, args, lang) {
    const [field, ...rest] = args.split(/\s+/);
    const value = rest.join(" ").trim();
    const en = lang === "en";
    if (/^(borrar|delete)$/i.test(field || "")) { store.deleteUser(userKey); return en ? "Profile deleted." : "Perfil borrado."; }
    const patch = {};
    if (/^(clase|class)$/i.test(field || "")) { const c = CLASSES.find((x) => x.toLowerCase() === value.toLowerCase()); if (!c) return "GT3 · GTP · LMP2 · GT4 · Formula"; patch.cls = c; }
    else if (/^(zona|tz|timezone)$/i.test(field || "")) { if (!isValidTimeZone(value)) return en ? "Unknown timezone (e.g. Europe/Madrid)." : "Zona horaria desconocida (p. ej. Europe/Madrid)."; patch.tz = value; }
    else if (/^(idioma|lang|language)$/i.test(field || "")) patch.lang = /^en/i.test(value) ? "en" : "es";
    else if (/^(coche|car)$/i.test(field || "")) patch.car = cleanText(value, 80);
    else { const p = store.getUser(userKey) || {}; return (en ? "Your profile: " : "Tu perfil: ") + ["cls", "car", "tz", "lang"].map((k) => k + "=" + (p[k] || "-")).join(" · ") + "\n" + (en ? "Change: /profile class GT3 · /profile tz Europe/Madrid · /profile lang en · /profile car <car> · /profile delete" : "Cambiar: /perfil clase GT3 · /perfil zona Europe/Madrid · /perfil idioma en · /perfil coche <coche> · /perfil borrar"); }
    store.setUser(userKey, patch);
    return en ? "Profile updated." : "Perfil actualizado.";
  }
  async function handleUpdate(update) {
    const msg = update && (update.message || update.edited_message);
    if (!msg || typeof msg.text !== "string" || !msg.chat || (msg.from && msg.from.is_bot)) return null;
    const from = msg.from || {};
    const userKey = "tg:" + from.id;
    const prefs = (store && store.getUser(userKey)) || {};
    const lang = prefs.lang || (/^en/i.test(from.language_code || "") ? "en" : "es");
    const name = cleanText([from.first_name, from.last_name].filter(Boolean).join(" ") || from.username, 40) || (lang === "en" ? "driver" : "piloto");
    let text = msg.text.trim().replace(/^\/(\w+)@\w+/, "/$1");
    if (msg.chat.type !== "private" && !/^\//.test(text) && !(env.TELEGRAM_BOT_USERNAME && text.includes("@" + env.TELEGRAM_BOT_USERNAME))) return null;
    if (env.TELEGRAM_BOT_USERNAME) text = text.replace("@" + env.TELEGRAM_BOT_USERNAME, "").trim();
    let out;
    const pm = text.match(/^\/(perfil|profile)\b\s*(.*)$/i);
    if (pm && store) out = profileCmd(userKey, pm[2] || "", lang);
    else {
      if (/^\/start\b/.test(text)) text = "/ayuda";
      if (/^\/proxima\b/i.test(text)) text = "/proxima carrera";
      const r = await engine.reply({ key: userKey, profile: { ...prefs, name, lang }, text });
      out = tr(lang, "hello", { name, __pick: hashStr(userKey + ":" + Math.floor(now() / 86400000)) }) + "\n" + r.text;
    }
    await send(msg.chat.id, out);
    return out;
  }
  /** Long-poll loop (when no webhook secret is set). */
  async function poll({ once = false, signal } = {}) {
    let offset = 0;
    await api("deleteWebhook", { drop_pending_updates: false });
    do {
      const r = await api("getUpdates", { offset, timeout: once ? 0 : 25, allowed_updates: ["message"] });
      for (const u of (r.ok && Array.isArray(r.data) ? r.data : [])) { offset = u.update_id + 1; try { await handleUpdate(u); } catch {} }
      if (!r.ok && !once) await new Promise((res) => setTimeout(res, 5000));
    } while (!once && !(signal && signal.aborted));
    return offset;
  }
  return { enabled, api, send, handleUpdate, poll, webhookMode: has(env, "TELEGRAM_WEBHOOK_SECRET") };
}

// ---------------------------------------------------------------- reminders for non-Discord users + weekly digest
/** Sends due reminders that belong to Telegram users ("tg:<id>"). Discord reminders are left to the Discord adapter. */
export async function dispatchReminders({ store, telegram, now = () => Date.now() }) {
  let sent = 0;
  for (const r of store.allReminders()) {
    if (!String(r.userId).startsWith("tg:") || r.atMs - r.leadMin * 60000 > now()) continue;
    store.removeReminder(r.userId, r.id);
    if (!telegram || !telegram.enabled || r.atMs < now() - 30 * 60000) continue;
    const prefs = store.getUser(r.userId) || {};
    const lang = prefs.lang || r.lang || "es";
    const tz = isValidTimeZone(prefs.tz) ? prefs.tz : "Europe/Madrid";
    const res = await telegram.send(String(r.userId).slice(3), (lang === "en" ? "Reminder: " : "Recordatorio: ") + (r.title || "") + " · " + formatInTz(r.atMs, tz, lang) + " (" + tz + ")");
    if (res.ok) sent++;
  }
  return { sent };
}
/** ISO week key in Europe/Madrid, e.g. 2027-W02 */
export function isoWeekKey(ms) {
  const d = new Date(new Date(ms).toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const wk = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + "-W" + String(wk).padStart(2, "0");
}
export function createDigest({ env = {}, engine, store, webhooks, telegram, now = () => Date.now() }) {
  const hour = Number(env.ASSISTANT_DIGEST_HOUR) || 9;
  const enabled = env.ASSISTANT_DIGEST !== "0" && ((webhooks && webhooks.enabled) || (telegram && telegram.enabled && has(env, "TELEGRAM_DIGEST_CHAT_ID")));
  function due() {
    const local = new Date(new Date(now()).toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
    return local.getDay() === 1 && local.getHours() >= hour && (store.getMeta ? store.getMeta("digestWeek") : null) !== isoWeekKey(now());
  }
  async function run({ send = true, lang = env.ONBOARDING_LANG === "en" ? "en" : "es" } = {}) {
    const d = await engine.digest({ lang });
    if (!d) return { ok: false, reason: "site_down" };
    const out = { ok: true, text: d.text, webhooks: [], telegram: null };
    if (!send) return out;
    if (webhooks && webhooks.enabled) out.webhooks = await webhooks.send(d.text, "weekly_digest");
    if (telegram && telegram.enabled && has(env, "TELEGRAM_DIGEST_CHAT_ID")) out.telegram = await telegram.send(env.TELEGRAM_DIGEST_CHAT_ID, d.text);
    if (store && store.setMeta) store.setMeta("digestWeek", isoWeekKey(now()));
    return out;
  }
  async function tick() { if (enabled && due()) return run(); return null; }
  return { enabled, due, run, tick };
}
