#!/usr/bin/env node
/**
 * Muntrume Motorsport · Discord onboarding bot (/alta -> staff approval -> signed invite).
 *
 * Flow
 *   1. A driver runs /alta (piloto, dorsal, licencia_irating, categoria). The bot posts the request
 *      in the staff channel with "Approve as driver", "Approve as community" and "Reject" buttons.
 *   2. A staff member (DISCORD_ROLE_STAFF, or Manage Roles / Administrator) approves.
 *   3. The bot signs an expiring invite (src/lib/invite-token.ts, 0 D1 reads) for
 *      /join/?invite=..., assigns the roles, posts the welcome, and DMs the link to the driver.
 *      If the driver's DMs are closed it alerts the staff channel so the link can be handed over.
 *
 * Config: environment variables only (never in code, logs or output). See printConfigHelp().
 * Texts: ES/EN from src/i18n/dict.mjs (onb.* keys).
 * Requires Node >= 22.18 (runs src/lib/invite-token.ts directly via type stripping).
 *
 * Usage
 *   node scripts/discord-onboarding-bot.mjs --dry-run     # offline simulation, no network, nothing posted
 *   node scripts/discord-onboarding-bot.mjs --register    # register /alta in the guild
 *   node scripts/discord-onboarding-bot.mjs --serve       # HTTP interactions endpoint (PORT, default 8787)
 *   node scripts/discord-onboarding-bot.mjs --check-config
 */

import http from "node:http";
import path from "node:path";
import { createPublicKey, verify as edVerify, randomBytes } from "node:crypto";
import { dict } from "../src/i18n/dict.mjs";
import { signInvite, inviteUrl, parseDorsal, isRole, INVITE_ROLES } from "../src/lib/invite-token.ts";
import { buildServices, nodeHandler, startBackground } from "./assistant/node-http.mjs";
import { createAssistant, createFileStore, createMemoryStore, ASSISTANT_COMMANDS } from "./discord-assistant.mjs";
import { createInactivityWatcher, IDLE_ENV_KEYS, runOfflineDryRun as runIdleDryRun } from "../discord-bot/inactivity-watcher.mjs";
import { createMemberEngagement, ENGAGE_ENV_KEYS, runOfflineDryRun as runEngageDryRun } from "../discord-bot/member-engagement.mjs";
import { CHANNEL_ENV_KEYS } from "../discord-bot/channel-structure.mjs";
import { AI_IRACING_ENV_KEYS } from "../discord-bot/iracing-feed.mjs";
import { INTRO_ENV_KEYS } from "../workers/muntru-bot/voice-and-intro.mjs";

const DISCORD_API = "https://discord.com/api/v10";
const PERM_ADMINISTRATOR = 1n << 3n;
const PERM_MANAGE_ROLES = 1n << 28n;

export const ENV_KEYS = {
  required: ["DISCORD_BOT_TOKEN", "DISCORD_APPLICATION_ID", "DISCORD_PUBLIC_KEY", "DISCORD_GUILD_ID", "DISCORD_STAFF_CHANNEL_ID", "INVITE_SIGNING_SECRET"],
  optional: [
    "DISCORD_WELCOME_CHANNEL_ID", "DISCORD_ROLE_STAFF", "DISCORD_ROLE_PILOT", "DISCORD_ROLE_COMMUNITY",
    "DISCORD_ROLE_GT3", "DISCORD_ROLE_GTP", "DISCORD_ROLE_FORMULA", "DISCORD_ROLE_ENDURANCE", "DISCORD_ROLE_COMUNIDAD",
    "DISCORD_SET_NICKNAME", "PUBLIC_SITE_ORIGIN", "PUBLIC_BOT_ORIGIN", "PUBLIC_ONBOARDING_ENDPOINT", "INVITE_TTL_SECONDS", "ONBOARDING_LANG", "PORT",
    "ASSISTANT_DATA_DIR", "ASSISTANT_CACHE_TTL_SECONDS", "ASSISTANT_MAX_REMINDERS", "ASSISTANT_MAX_AGENDA", "ASSISTANT_GATEWAY", "ASSISTANT_GUILD_EVENTS",
    "ASSISTANT_AI_BASE_URL", "ASSISTANT_AI_API_KEY", "ASSISTANT_AI_MODEL", "ASSISTANT_AI_RATE_PER_HOUR", "ASSISTANT_AI_MAX_QUESTION", "ASSISTANT_AI_TIMEOUT_MS",
    ...IDLE_ENV_KEYS,
    ...ENGAGE_ENV_KEYS,
    ...CHANNEL_ENV_KEYS,
    ...AI_IRACING_ENV_KEYS,
    ...INTRO_ENV_KEYS,
  ],
};
const CATEGORY_ROLE_ENV = { GT3: "DISCORD_ROLE_GT3", GTP: "DISCORD_ROLE_GTP", Formula: "DISCORD_ROLE_FORMULA", Endurance: "DISCORD_ROLE_ENDURANCE", Comunidad: "DISCORD_ROLE_COMUNIDAD" };

// ---------- texts (dict.mjs) ----------
export function t(key, lang = "es", vars = {}) {
  const entry = dict[key];
  const raw = entry ? (lang === "en" ? entry.en : entry.es || entry.en) : key;
  return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
}
const langOf = (locale, env) => (String(locale || env.ONBOARDING_LANG || "es").toLowerCase().startsWith("en") ? "en" : "es");

/** Plain text for embeds/messages: no mentions, no markdown links, bounded length. */
function clean(raw, max = 64) {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, " ")
    .replace(/@(everyone|here)/gi, "[redacted]")
    .replace(/<[@#][!&]?\d+>/g, "[mention]")
    .replace(/[\x60*_~>|\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export const ALTA_SLASH_COMMAND = {
  name: "alta",
  description: "Pedir el alta en Muntrume Motorsport (la aprueba el staff)",
  description_localizations: { "en-US": "Request to join Muntrume Motorsport (staff approves it)", "en-GB": "Request to join Muntrume Motorsport (staff approves it)" },
  type: 1,
  options: [
    { name: "piloto", description: "Nombre o apodo en iRacing", type: 3, required: true, max_length: 48 },
    { name: "dorsal", description: "Dorsal (0-999)", type: 4, required: true, min_value: 0, max_value: 999 },
    { name: "licencia_irating", description: "Licencia e iRating (ej. A 3.8 · 2400 iR)", type: 3, required: true, max_length: 40 },
    { name: "categoria", description: "Categoría principal", type: 3, required: true, choices: INVITE_ROLES.map((r) => ({ name: r, value: r })) },
  ],
};

export const ALL_COMMANDS = [ALTA_SLASH_COMMAND, ...ASSISTANT_COMMANDS];

// ---------- Discord REST ----------
function makeApi(env, fetchImpl = fetch) {
  const headers = { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "Content-Type": "application/json" };
  return async function api(method, route, body, reason) {
    const h = { ...headers };
    if (reason) h["X-Audit-Log-Reason"] = encodeURIComponent(reason);
    let payload = body === undefined ? undefined : JSON.stringify(body);
    if (body && Array.isArray(body.files) && body.files.length) {
      // File attachments (e.g. the .ics agenda export): multipart/form-data with payload_json + files[n].
      const { files, ...rest } = body;
      const form = new FormData();
      form.append("payload_json", JSON.stringify({ ...rest, attachments: files.map((f, i) => ({ id: i, filename: f.name })) }));
      files.forEach((f, i) => form.append("files[" + i + "]", new Blob([f.content], { type: f.type || "application/octet-stream" }), f.name));
      delete h["Content-Type"];
      payload = form;
    }
    const res = await fetchImpl(DISCORD_API + route, { method, headers: h, body: payload });
    let data = null;
    try { data = res.status === 204 ? null : await res.json(); } catch {}
    return { ok: res.ok, status: res.status, code: data && data.code, data };
  };
}

function isStaff(member, env) {
  if (!member) return false;
  if (env.DISCORD_ROLE_STAFF && Array.isArray(member.roles) && member.roles.includes(env.DISCORD_ROLE_STAFF)) return true;
  try {
    const p = BigInt(member.permissions || "0");
    return (p & PERM_ADMINISTRATOR) !== 0n || (p & PERM_MANAGE_ROLES) !== 0n;
  } catch {
    return false;
  }
}

function getOption(interaction, name) {
  const found = (interaction?.data?.options || []).find((o) => o.name === name);
  return found && found.value != null ? found.value : undefined;
}

function requestEmbed(entry, lang) {
  return {
    title: t("onb.bot.request.title", lang, { piloto: entry.piloto }),
    color: 0xf59e0b,
    fields: [
      { name: "Discord", value: "<@" + entry.userId + ">", inline: true },
      { name: t("onb.join.dorsal", lang), value: "#" + entry.dorsal, inline: true },
      { name: t("onb.join.role", lang), value: entry.categoria, inline: true },
      { name: "Licencia / iRating", value: entry.licencia || "-", inline: true },
    ],
    footer: { text: "mmt-onb|" + entry.userId + "|" + entry.dorsal + "|" + entry.categoria + "|" + entry.lang },
    timestamp: new Date().toISOString(),
  };
}
function parseRequestFooter(message) {
  const text = message?.embeds?.[0]?.footer?.text || "";
  const m = text.match(/^mmt-onb\|(\d{17,20})\|(\d{1,3})\|([A-Za-z0-9]+)\|(es|en)$/);
  if (!m || !isRole(m[3])) return null;
  const piloto = clean((message.embeds[0].title || "").split("·").slice(1).join("·"), 48) || "Piloto";
  return { userId: m[1], dorsal: Number(m[2]), categoria: m[3], lang: m[4], piloto };
}

/**
 * Approval: sign invite -> roles -> welcome -> DM (or staff alert when DMs are closed).
 * Returns a summary; never includes the secret or the bot token.
 */
export async function approveOnboarding(entry, perm, approverId, env, api) {
  const lang = entry.lang || "es";
  const origin = (env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  const ttl = Number(env.INVITE_TTL_SECONDS) || undefined;
  const { token, claims } = await signInvite({ discordId: entry.userId, dorsal: entry.dorsal, role: entry.categoria, perm, ttlSeconds: ttl }, env.INVITE_SIGNING_SECRET);
  const url = inviteUrl(origin, token);
  const expires = new Date(claims.exp * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const mention = "<@" + entry.userId + ">";

  const roleIds = [perm === "pilot" ? env.DISCORD_ROLE_PILOT : env.DISCORD_ROLE_COMMUNITY, env[CATEGORY_ROLE_ENV[entry.categoria]]].filter(Boolean);
  const roles = [];
  for (const rid of roleIds) {
    const r = await api("PUT", "/guilds/" + env.DISCORD_GUILD_ID + "/members/" + entry.userId + "/roles/" + rid, undefined, "MMT onboarding approved");
    roles.push(r.ok ? "ok" : "error " + r.status);
  }

  // Optional dorsal in the server nickname (DISCORD_SET_NICKNAME=1, needs the Manage Nicknames permission). Never blocks the approval.
  let nick = "skipped";
  if (env.DISCORD_SET_NICKNAME === "1") {
    const nm = ("#" + entry.dorsal + " " + clean(entry.piloto, 40)).slice(0, 32);
    const nr = await api("PATCH", "/guilds/" + env.DISCORD_GUILD_ID + "/members/" + entry.userId, { nick: nm }, "MMT onboarding dorsal");
    nick = nr.ok ? "ok" : "error " + nr.status;
  }

  let welcome = "skipped";
  if (env.DISCORD_WELCOME_CHANNEL_ID) {
    const w = await api("POST", "/channels/" + env.DISCORD_WELCOME_CHANNEL_ID + "/messages", {
      content: t("onb.bot.welcome", lang, { mention, dorsal: entry.dorsal, role: entry.categoria }),
      allowed_mentions: { users: [entry.userId] },
    });
    welcome = w.ok ? "ok" : "error " + w.status;
  }

  let dm = "error";
  const ch = await api("POST", "/users/@me/channels", { recipient_id: entry.userId });
  if (ch.ok && ch.data && ch.data.id) {
    const msg = await api("POST", "/channels/" + ch.data.id + "/messages", {
      content: t("onb.bot.dm", lang, { dorsal: entry.dorsal, role: entry.categoria, perm: t("onb.perm." + perm, lang), exp: expires, url }),
      allowed_mentions: { parse: [] },
    });
    dm = msg.ok ? "ok" : msg.code === 50007 || msg.status === 403 ? "closed" : "error " + msg.status;
  } else if (ch.code === 50007 || ch.status === 403) {
    dm = "closed";
  }
  if (dm !== "ok") {
    await api("POST", "/channels/" + env.DISCORD_STAFF_CHANNEL_ID + "/messages", {
      content: t("onb.bot.dmClosed", lang, { mention, url }),
      allowed_mentions: { parse: [] },
    });
  }
  return { roles: (roles.join(", ") || "skipped") + (nick !== "skipped" ? " · nick: " + nick : ""), welcome, dm, expires, approver: "<@" + approverId + ">" };
}

/** Handles one verified interaction. "defer" lets the HTTP layer answer within 3 s and finish later. */
let defaultAssistantInstance = null;
/** Assistant used when none is passed: in-memory prefs (the --serve entry point passes a file-backed one). */
function defaultAssistant(env) {
  if (!defaultAssistantInstance) defaultAssistantInstance = createAssistant({ env, store: createMemoryStore() });
  return defaultAssistantInstance;
}
function bindAfter(out, api) {
  if (out && out.after) { const f = out.after; return { ...out, after: () => f(api) }; }
  return out;
}

export async function handleDiscordInteraction(interaction, env = process.env, api = makeApi(env), assistant = defaultAssistant(env)) {
  if (interaction?.type === 1) return { response: { type: 1 } };
  // Muntrume Assistant: personal commands, autocomplete and agenda confirmation buttons.
  if ((interaction?.type === 2 || interaction?.type === 4) && interaction?.data?.name !== "alta" && assistant.handles(interaction?.data?.name)) {
    return bindAfter(await assistant.handle(interaction), api);
  }
  if (interaction?.type === 3 && assistant.handlesComponent(interaction?.data?.custom_id)) {
    return bindAfter(await assistant.handle(interaction), api);
  }
  const lang = langOf(interaction?.locale, env);

  if (interaction?.type === 2 && interaction?.data?.name === "alta") {
    const userId = interaction?.member?.user?.id || interaction?.user?.id || "";
    const dorsal = parseDorsal(getOption(interaction, "dorsal"));
    const categoria = String(getOption(interaction, "categoria") || "");
    if (dorsal === null) return { response: { type: 4, data: { flags: 64, content: t("onb.bot.invalidDorsal", lang) } } };
    if (!isRole(categoria) || !/^\d{17,20}$/.test(userId)) return { response: { type: 4, data: { flags: 64, content: t("onb.bot.invalidRequest", lang) } } };
    const entry = { userId, dorsal, categoria, lang, piloto: clean(getOption(interaction, "piloto"), 48) || "Piloto", licencia: clean(getOption(interaction, "licencia_irating"), 40) };
    const staffChannelId = String(env.DISCORD_STAFF_CHANNEL_ID || "").trim();
    if (!/^\d{15,22}$/.test(staffChannelId)) {
      console.error(JSON.stringify({ msg: "onb_staff_channel_missing", configured: Boolean(staffChannelId) }));
      return { response: { type: 4, data: { flags: 64, content: t("onb.bot.staffUnavailable", lang) } } };
    }
    let staffRes;
    try {
      staffRes = await api("POST", "/channels/" + staffChannelId + "/messages", {
        embeds: [requestEmbed(entry, lang)],
        allowed_mentions: { parse: [] },
        components: [{ type: 1, components: [
          { type: 2, style: 3, label: t("onb.bot.approve.pilot", "es"), custom_id: "onb_ok_pilot:" + userId },
          { type: 2, style: 1, label: t("onb.bot.approve.community", "es"), custom_id: "onb_ok_community:" + userId },
          { type: 2, style: 4, label: t("onb.bot.reject", "es"), custom_id: "onb_no:" + userId },
        ] }],
      });
    } catch (e) {
      console.error(JSON.stringify({ msg: "onb_staff_post_failed", reason: "exception", error: clean(e && e.message, 120) }));
      return { response: { type: 4, data: { flags: 64, content: t("onb.bot.staffUnavailable", lang) } } };
    }
    if (!staffRes || !staffRes.ok) {
      console.error(JSON.stringify({ msg: "onb_staff_post_failed", reason: "discord_api", status: Number(staffRes && staffRes.status) || 0, code: staffRes && staffRes.code !== undefined ? staffRes.code : null }));
      return { response: { type: 4, data: { flags: 64, content: t("onb.bot.staffUnavailable", lang) } } };
    }
    return { response: { type: 4, data: { flags: 64, content: t("onb.bot.request.ack", lang) } } };
  }

  if (interaction?.type === 3) {
    const cid = String(interaction?.data?.custom_id || "");
    if (!cid.startsWith("onb_")) return { response: { type: 4, data: { flags: 64, content: t("onb.bot.actionUnavailable", lang) } } };
    const m = cid.match(/^onb_(ok_pilot|ok_community|no):(\d{17,20})$/);
    if (!m) return { response: { type: 4, data: { flags: 64, content: t("onb.bot.invalidRequest", lang) } } };
    if (!isStaff(interaction.member, env)) return { response: { type: 4, data: { flags: 64, content: t("onb.bot.notStaff", lang) } } };
    const approverId = interaction.member?.user?.id || "";
    const entry = parseRequestFooter(interaction.message);
    if (!entry || entry.userId !== m[2]) return { response: { type: 4, data: { flags: 64, content: t("onb.bot.invalidRequest", lang) } } };
    if (m[1] === "no") {
      return { response: { type: 7, data: { content: t("onb.bot.rejected", "es", { approver: "<@" + approverId + ">" }), components: [], allowed_mentions: { parse: [] } } } };
    }
    const perm = m[1] === "ok_pilot" ? "pilot" : "community";
    return {
      response: { type: 6 }, // deferred update; the result edits the staff message
      after: async () => {
        let content;
        try {
          const r = await approveOnboarding(entry, perm, approverId, env, api);
          content = t("onb.bot.approved", "es", { approver: r.approver, perm: t("onb.perm." + perm, "es"), roles: r.roles, welcome: r.welcome, dm: r.dm, exp: r.expires });
        } catch (e) {
          content = t("onb.bot.failed", "es", { error: clean(e && e.message, 120) });
        }
        await api("PATCH", "/webhooks/" + env.DISCORD_APPLICATION_ID + "/" + interaction.token + "/messages/@original", { content, components: [], allowed_mentions: { parse: [] } });
      },
    };
  }
  return { response: { type: 4, data: { flags: 64, content: t("onb.bot.actionUnavailable", lang) } } };
}

// ---------- HTTP interactions endpoint (Ed25519-verified) ----------
/** Discord signs "timestamp + body"; reject stale timestamps (replay window, seconds). */
export function isFreshTimestamp(ts, nowMs = Date.now(), windowSeconds = 300) {
  const n = Number(ts);
  return Number.isFinite(n) && Math.abs(nowMs / 1000 - n) <= windowSeconds;
}
export function verifyDiscordSignature(publicKeyHex, signatureHex, timestamp, body) {
  try {
    const raw = Buffer.from(publicKeyHex, "hex");
    if (raw.length !== 32) return false;
    const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]), format: "der", type: "spki" });
    return edVerify(null, Buffer.from(timestamp + body), key, Buffer.from(signatureHex, "hex"));
  } catch {
    return false;
  }
}

function serve(env) {
  const port = Number(env.PORT) || 8787;
  const dataDir = env.ASSISTANT_DATA_DIR || path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1")), "..", "discord-bot", "data");
  const api = makeApi(env);
  const assistant = createAssistant({ env: { ...env, ASSISTANT_DATA_DIR: dataDir }, store: createFileStore(dataDir) });
  setInterval(() => { assistant.runDueReminders(api).catch(() => {}); }, 60000).unref?.();
  if (env.DISCORD_IDLE_ENABLED === "1" && env.DISCORD_IDLE_CHANNELS) {
    const idleWatcher = createInactivityWatcher({ env, api });
    idleWatcher.start();
    console.log("[idle-watcher] active (" + idleWatcher.channels.length + " channels, dryRun=" + idleWatcher.defaultDryRun + ")");
  }
  const engagement = env.DISCORD_ENGAGE_ENABLED === "1" ? createMemberEngagement({ env, api }) : null;
  if (env.ASSISTANT_GATEWAY === "1" || engagement) runGateway(env, assistant, api, globalThis.WebSocket, engagement);
  // Same process also serves the web/Telegram/API/MCP endpoints under /assistant/* (all off until their env vars are set)
  const svc = buildServices({ ...env, ASSISTANT_DATA_DIR: dataDir }, { store: assistant.store, site: assistant.site, news: assistant.news || undefined });
  const assistantHttp = nodeHandler(svc.app, env);
  startBackground(svc, env);
  const server = http.createServer(async (req, res) => {
    if (String(req.url || "").startsWith("/assistant")) { try { if (await assistantHttp(req, res)) return; } catch { if (!res.headersSent) res.writeHead(500).end(); return; } }
    if (req.method !== "POST") { res.writeHead(405).end(); return; }
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (c) => { body += c; if (body.length > 64 * 1024) req.destroy(); });
    req.on("end", async () => {
      const sig = String(req.headers["x-signature-ed25519"] || "");
      const ts = String(req.headers["x-signature-timestamp"] || "");
      if (!sig || !ts || !isFreshTimestamp(ts) || !verifyDiscordSignature(env.DISCORD_PUBLIC_KEY, sig, ts, body)) { res.writeHead(401).end("bad signature"); return; }
      let interaction;
      try { interaction = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
      try {
        const out = await handleDiscordInteraction(interaction, env, api, assistant);
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(out.response));
        if (out.after) out.after().catch((e) => console.error("[onboarding-bot] follow-up failed:", clean(e && e.message, 120)));
      } catch (e) {
        console.error("[onboarding-bot] handler error:", clean(e && e.message, 120));
        if (!res.headersSent) res.writeHead(500).end();
      }
    });
  });
  server.listen(port, () => console.log("[onboarding-bot] listening on :" + port + " (POST, Ed25519-verified)"));
}

// ---------- Gateway (@mentions, DMs, and optional member engagement) ----------
const GATEWAY_INTENTS = (1 << 9) | (1 << 12) | (1 << 15); // GUILD_MESSAGES | DIRECT_MESSAGES | MESSAGE_CONTENT
const GATEWAY_INTENT_GUILD_MEMBERS = 1 << 1; // privileged Server Members intent, requested only when DISCORD_ENGAGE_ENABLED=1
export function runGateway(env, assistant, api, WS = globalThis.WebSocket, engagement = null) {
  if (typeof WS !== "function") { console.error("[assistant] WebSocket not available: mentions/DMs disabled"); return null; }
  const intents = engagement ? (GATEWAY_INTENTS | GATEWAY_INTENT_GUILD_MEMBERS) : GATEWAY_INTENTS;
  let seq = null, botId = null, hb = null, ws = null, stopped = false;
  const connect = () => {
    ws = new WS("wss://gateway.discord.gg/?v=10&encoding=json");
    ws.onmessage = async (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.s) seq = m.s;
      if (m.op === 10) {
        clearInterval(hb);
        hb = setInterval(() => ws.send(JSON.stringify({ op: 1, d: seq })), m.d.heartbeat_interval);
        ws.send(JSON.stringify({ op: 2, d: { token: env.DISCORD_BOT_TOKEN, intents, properties: { os: "linux", browser: "muntrume-assistant", device: "muntrume-assistant" } } }));
      } else if (m.op === 0 && m.t === "READY") {
        botId = m.d.user.id;
        console.log("[assistant] gateway ready (mentions + DMs" + (engagement ? " + member engagement" : "") + ")");
      } else if (m.op === 0 && m.t === "GUILD_MEMBER_ADD" && engagement) {
        try {
          await engagement.onGuildMemberAdd(m.d);
        } catch (e) { console.error("[member-engage] join handler failed:", clean(e && e.message, 120)); }
      } else if (m.op === 0 && m.t === "MESSAGE_CREATE" && botId) {
        try {
          const out = await assistant.handleMessage(m.d, botId);
          if (out) await api("POST", "/channels/" + m.d.channel_id + "/messages", out);
          else if (engagement) await engagement.onMemberMessage(m.d, botId);
        } catch (e) { console.error("[assistant] message failed:", clean(e && e.message, 120)); }
      } else if (m.op === 7 || m.op === 9) { try { ws.close(); } catch {} }
    };
    ws.onclose = () => { clearInterval(hb); if (!stopped) setTimeout(connect, 5000); };
  };
  connect();
  return { stop: () => { stopped = true; clearInterval(hb); try { ws.close(); } catch {} } };
}

// ---------- CLI ----------
export function missingEnv(env) {
  return ENV_KEYS.required.filter((k) => !env[k]);
}
function printConfigHelp(env) {
  const miss = missingEnv(env);
  console.log("[onboarding-bot] required: " + ENV_KEYS.required.map((k) => k + (env[k] ? "=set" : "=MISSING")).join(", "));
  console.log("[onboarding-bot] optional: " + ENV_KEYS.optional.map((k) => k + (env[k] ? "=set" : "=unset")).join(", "));
  if (env.INVITE_SIGNING_SECRET && env.INVITE_SIGNING_SECRET.length < 32) console.log("[onboarding-bot] INVITE_SIGNING_SECRET is shorter than 32 characters");
  return miss.length === 0;
}

/** Registers /alta in the guild. Returns { ok, missing?, status? }; never throws and never prints secrets. */
export async function registerSlashCommand(env, api = makeApi(env)) {
  const missing = ["DISCORD_BOT_TOKEN", "DISCORD_APPLICATION_ID", "DISCORD_GUILD_ID"].filter((k) => !env[k]);
  if (missing.length) return { ok: false, missing };
  try {
    // Bulk overwrite of the guild's commands: /alta + every Muntrume Assistant command (idempotent).
    const r = await api("PUT", "/applications/" + env.DISCORD_APPLICATION_ID + "/guilds/" + env.DISCORD_GUILD_ID + "/commands", ALL_COMMANDS);
    return r.ok ? { ok: true } : { ok: false, status: r.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** Registers DM-capable commands globally so users can run /probar, /ayuda and /estado inside DMs. */
export async function registerGlobalCommands(env, api = makeApi(env)) {
  const missing = ["DISCORD_BOT_TOKEN", "DISCORD_APPLICATION_ID"].filter((k) => !env[k]);
  if (missing.length) return { ok: false, missing };
  const dmCommands = ASSISTANT_COMMANDS.filter((c) => c.dm_permission === true);
  try {
    const r = await api("PUT", "/applications/" + env.DISCORD_APPLICATION_ID + "/commands", dmCommands);
    return r.ok ? { ok: true, count: dmCommands.length } : { ok: false, status: r.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

/** Offline end-to-end simulation with fake IDs, a throwaway secret and a recording API (no network). */
async function dryRun() {
  const calls = [];
  const fakeApi = async (method, route, body) => {
    calls.push(method + " " + route.replace(/\/webhooks\/\d+\/[^/]+/, "/webhooks/<app>/<token>"));
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "900000000000000001" } };
    if (/\/channels\/900000000000000001\/messages$/.test(route)) return { ok: false, status: 403, code: 50007 }; // simulate closed DMs
    return { ok: true, status: 200, data: {} };
  };
  const env = {
    DISCORD_APPLICATION_ID: "100000000000000001", DISCORD_GUILD_ID: "100000000000000002", DISCORD_STAFF_CHANNEL_ID: "100000000000000003",
    DISCORD_WELCOME_CHANNEL_ID: "100000000000000004", DISCORD_ROLE_STAFF: "100000000000000005", DISCORD_ROLE_PILOT: "100000000000000006",
    DISCORD_ROLE_GT3: "100000000000000007", INVITE_SIGNING_SECRET: randomBytes(32).toString("base64url"), PUBLIC_SITE_ORIGIN: "https://muntru.me",
  };
  const user = "123456789012345678";
  const req = await handleDiscordInteraction({ type: 2, locale: "es-ES", member: { user: { id: user } }, data: { name: "alta", options: [
    { name: "piloto", value: "Piloto Demo" }, { name: "dorsal", value: 16 }, { name: "licencia_irating", value: "A 3.8 · 2400 iR" }, { name: "categoria", value: "GT3" } ] } }, env, fakeApi);
  if (req.after) await req.after();
  const staffMsg = { embeds: [requestEmbed({ userId: user, dorsal: 16, categoria: "GT3", lang: "es", piloto: "Piloto Demo", licencia: "A" }, "es")] };
  const denied = await handleDiscordInteraction({ type: 3, token: "tok", member: { user: { id: "222222222222222222" }, roles: [], permissions: "0" }, message: staffMsg, data: { custom_id: "onb_ok_pilot:" + user } }, env, fakeApi);
  const ok = await handleDiscordInteraction({ type: 3, token: "tok", member: { user: { id: "333333333333333333" }, roles: [env.DISCORD_ROLE_STAFF], permissions: "0" }, message: staffMsg, data: { custom_id: "onb_ok_pilot:" + user } }, env, fakeApi);
  await ok.after();
  const bad = await handleDiscordInteraction({ type: 2, member: { user: { id: user } }, data: { name: "alta", options: [{ name: "dorsal", value: "abc" }] } }, env, fakeApi);
  console.log("[onboarding-bot] dry-run (no network):");
  console.log("  /alta -> " + (req.response.type === 4 ? "ephemeral ack" : "?") + "; non-staff approve -> " + (denied.response.data && denied.response.data.flags === 64 ? "refused" : "?") + "; bad dorsal -> " + (bad.response.data ? "refused" : "?"));
  console.log("  staff approve -> deferred (type " + ok.response.type + "), API calls: " + calls.length);
  for (const c of calls) console.log("    " + c);
  // Muntrume Assistant demo with a fake site (no network)
  const fakeSite = async (url) => {
    const u = String(url);
    const body = u.endsWith("/api/calendar/index.json") ? { seasons: [{ id: "demo", role: "active", season: "Demo Season", file: "/data/demo.json" }], specialEvents: { items: [{ id: "demo-12h", year: 2099, title: "Demo 12 Hours", dateLabel: "Demo", startUtc: "2099-01-10T18:00:00Z", endUtc: "2099-01-11T06:00:00Z", type: "TEAM EVENT", discipline: "Endurance", url: "/calendar/special-events/" }] } }
      : u.endsWith("/data/demo.json") ? { season: "Demo Season", season_start: "2099-01-01", series: [{ name: "GT3 Demo Cup", category: "SPORTS CAR", cars: ["Demo GT3"], weeks: Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, track_name: "Demo Ring", config: "GP", duration: "40 mins" })) }] }
      : u.endsWith("/api/setups/index.json") ? { items: [{ car: "Demo GT3", carSlug: "demo-gt3", carClass: "GT3", track: "Demo Ring", trackSlug: "demo-ring", url: "/setups/demo-gt3/demo-ring/" }] }
      : null;
    return body ? { ok: true, status: 200, json: async () => body, text: async () => "" } : { ok: false, status: 404 };
  };
  const asst = createAssistant({ env, store: createMemoryStore(), fetchImpl: fakeSite, now: () => Date.parse("2098-12-20T10:00:00Z") });
  const member = { user: { id: user, username: "demo", global_name: "Piloto Demo" }, roles: [], permissions: "0" };
  const run = async (name, opts) => { const o = await handleDiscordInteraction({ type: 2, token: "tok", locale: "es-ES", member, data: { name, options: opts || [] } }, env, fakeApi, asst); if (o.after) await o.after(); return o; };
  await run("perfil", [{ type: 1, name: "set", options: [{ name: "clase", value: "GT3" }, { name: "zona_horaria", value: "Europe/Madrid" }, { name: "coche", value: "demo-gt3" }] }]);
  for (const n of ["semana", "proxima-carrera", "endurance", "ayuda"]) await run(n);
  await run("setup", [{ name: "coche", value: "demo-gt3" }, { name: "circuito", value: "demo-ring" }]);
  await run("agenda", [{ type: 1, name: "add", options: [{ name: "carrera", value: "ev:demo-12h:2099" }, { name: "minutos", value: 30 }] }]);
  console.log("  assistant: " + ALL_COMMANDS.length + " commands; profile, week, next race, endurance, help, setup and agenda answered offline; agenda entries: " + asst.store.listAgenda(user).length + ", reminders: " + asst.store.allReminders().length);
  console.log("  DM closed was simulated -> staff alert posted: " + calls.filter((c) => c.endsWith("/channels/100000000000000003/messages")).length + " staff message(s)");
  const idleDemo = await runIdleDryRun();
  console.log("  inactivity watcher dry-run -> " + idleDemo.results.filter((r) => r.action === "dry_run").length + " nudge(s) queued, " + idleDemo.results.filter((r) => r.action === "skip").length + " skipped (anti-loop/active), posted=" + idleDemo.postedCount);
  const engageDemo = await runEngageDryRun();
  console.log("  member engagement dry-run -> " + engageDemo.results.filter((r) => r.action === "dry_run").length + " greeting(s) queued, " + engageDemo.results.filter((r) => r.action === "skip").length + " skipped (cooldown), posted=" + engageDemo.postedCount);
  const quickOut = await run("rapido");
  const healthOut = await run("salud");
  const channelsOut = await run("canales");
  console.log("  quick/health/channels dry-run -> rapido flags=" + quickOut.response.data.flags + ", salud flags=" + healthOut.response.data.flags + ", canales flags=" + channelsOut.response.data.flags + " (bot.muntru.me, <url> no-preview)");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  const env = process.env;
  if (process.argv.includes("--dry-run")) await dryRun();
  else if (process.argv.includes("--check-config")) process.exit(printConfigHelp(env) ? 0 : 1);
  else if (process.argv.includes("--register")) {
    const r = await registerSlashCommand(env);
    if (r.ok) console.log("[onboarding-bot] /alta registered");
    else if (r.missing) console.log("[onboarding-bot] nothing registered, missing env: " + r.missing.join(", "));
    else console.log("[onboarding-bot] /alta registration failed: HTTP " + r.status);
    process.exit(r.ok || r.missing ? 0 : 1);
  }
  else if (process.argv.includes("--serve")) {
    if (!printConfigHelp(env)) { console.error("[onboarding-bot] missing required env: " + missingEnv(env).join(", ")); process.exit(1); }
    serve(env);
  } else {
    console.log("Usage: node scripts/discord-onboarding-bot.mjs --dry-run | --check-config | --register | --serve");
  }
}
