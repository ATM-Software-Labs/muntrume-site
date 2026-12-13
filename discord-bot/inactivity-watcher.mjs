#!/usr/bin/env node
/**
 * Muntrume Motorsport · Discord channel inactivity watcher (anti-loop, 0 D1 reads).
 *
 * Checks configured channels periodically; if nobody replied after a configurable
 * quiet window and the last message is NOT from the bot (or another bot/webhook),
 * posts a short, natural ES/EN teammate message pointing to team resources, while
 * respecting a per-channel cooldown to prevent spam.
 *
 * Usage
 *   node discord-bot/inactivity-watcher.mjs --dry-run          # offline simulation (no network)
 *   node discord-bot/inactivity-watcher.mjs --once --dry-run   # live read-only pass (never posts)
 *   node discord-bot/inactivity-watcher.mjs --once             # one real pass
 *   node discord-bot/inactivity-watcher.mjs --check-config     # prints set/unset (never values)
 */

import path from "node:path";
import { dict } from "../src/i18n/dict.mjs";

const DISCORD_API = "https://discord.com/api/v10";
const SNOWFLAKE_RE = /^\d{15,22}$/;
const VARIANTS_PER_CATEGORY = 3;

export const IDLE_CATEGORIES = ["general", "setups", "races", "designs", "help", "clips"];

export const IDLE_ENV_KEYS = [
  "DISCORD_IDLE_ENABLED",
  "DISCORD_IDLE_CHANNELS",
  "DISCORD_IDLE_AFTER_MINUTES",
  "DISCORD_IDLE_COOLDOWN_MINUTES",
  "DISCORD_IDLE_POLL_MINUTES",
  "DISCORD_IDLE_LANG",
  "DISCORD_IDLE_DRY_RUN",
];

const DEFAULT_IDLE_AFTER_MIN = 180;
const MIN_IDLE_AFTER_MIN = 15;
const DEFAULT_COOLDOWN_MIN = 720;
const MIN_COOLDOWN_MIN = 30;
const DEFAULT_POLL_MIN = 15;
const MIN_POLL_MIN = 5;

function clampMinutes(raw, fallback, min) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(min, n);
}

/**
 * Parses DISCORD_IDLE_CHANNELS entries: "123456789012345678" or "123456789012345678:setups".
 * Invalid IDs are ignored safely.
 */
export function parseChannelSpec(raw) {
  if (!raw) return [];
  const seen = new Set();
  const out = [];
  for (const token of String(raw).split(/[\s,;]+/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const [idPart, topicPart] = trimmed.split(":");
    if (!SNOWFLAKE_RE.test(idPart) || seen.has(idPart)) continue;
    seen.add(idPart);
    out.push({
      channelId: idPart,
      category: topicPart ? pickChannelCategory(topicPart) : null,
    });
  }
  return out;
}

/** Maps a Discord channel name or explicit topic hint to a supported category. */
export function pickChannelCategory(nameOrTopic) {
  const s = String(nameOrTopic || "").toLowerCase();
  if (/(setup|telemetr|garage|ajuste)/.test(s)) return "setups";
  if (/(race|carrera|endurance|resistencia|strateg|estrateg|lap|vuelta|event)/.test(s)) return "races";
  if (/(design|liver|skin|paint|diseñ|pintura)/.test(s)) return "designs";
  if (/(help|ayuda|support|soporte|duda)/.test(s)) return "help";
  if (/(clip|stream|video|media|highlight|onboard)/.test(s)) return "clips";
  return "general";
}

const EN_HINTS = /\b(the|and|with|for|anyone|help|thanks|track|race|setup|stint|fuel|livery|week|today|tonight|looking|need|how|what|when|does|can|please|test|status|hello|hi|hey|quick|health|links|channels)\b/gi;
const ES_HINTS = /\b(el|la|los|las|que|con|para|alguien|ayuda|gracias|circuito|carrera|combustible|semana|hoy|esta|busco|necesito|como|cómo|cuando|cuándo|puede|porfa|probar|estado|hola|rapido|rápido|salud|enlaces|canales)\b/gi;

/** Removes any leading emoji / pictographic symbol so no bot message ever starts with an emoji. */
export function stripLeadingEmoji(text) {
  return String(text || "")
    .replace(/^(?:[\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u2705\u26A0\u2713\u2714\u2717][\uFE0E\uFE0F\u200D]*\s*)+/gu, "")
    .trimStart();
}

/** Wraps bare https:// URLs and markdown [label](https://...) links in <...> and strips any leading emoji. */
export function suppressLinkPreviews(text) {
  return stripLeadingEmoji(
    String(text || "")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s<>)]+)\)/g, "[$1](<$2>)")
      .replace(/(^|[\s(])(https?:\/\/[^\s<>)]+?)(?=[.,;:!?)]*(?:\s|$))/g, "$1<$2>")
  );
}

/** Lightweight ES/EN language detection for auto mode based on the last unanswered message. */
export function detectMessageLang(text, fallback = "es") {
  const sample = String(text || "").trim();
  if (!sample) return fallback === "en" ? "en" : "es";
  const enScore = (sample.match(EN_HINTS) || []).length;
  const esScore = (sample.match(ES_HINTS) || []).length + (/[áéíóúñ¿¡]/i.test(sample) ? 2 : 0);
  if (enScore === 0 && esScore === 0) return fallback === "en" ? "en" : "es";
  if (enScore > esScore) return "en";
  if (esScore > enScore) return "es";
  return fallback === "en" ? "en" : "es";
}

/** Reads an idle.<category>.<1..3> message from src/i18n/dict.mjs and interpolates {site}. */
export function formatIdleMessage(category, lang = "es", variantIndex = 0, origin = "https://muntru.me") {
  const cat = IDLE_CATEGORIES.includes(category) ? category : "general";
  const idx = ((Number(variantIndex) % VARIANTS_PER_CATEGORY) + VARIANTS_PER_CATEGORY) % VARIANTS_PER_CATEGORY;
  const key = `idle.${cat}.${idx + 1}`;
  const entry = dict[key] || dict["idle.general.1"];
  const raw = lang === "en" ? entry.en : entry.es || entry.en;
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  return suppressLinkPreviews(String(raw).replace(/\{site\}/g, site));
}

function makeDiscordApi(env, fetchImpl = fetch) {
  const headers = { Authorization: "Bot " + env.DISCORD_BOT_TOKEN, "Content-Type": "application/json" };
  return async function api(method, route, body) {
    const res = await fetchImpl(DISCORD_API + route, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try { data = res.status === 204 ? null : await res.json(); } catch {}
    return { ok: res.ok, status: res.status, data };
  };
}

/**
 * Creates an inactivity watcher with anti-loop and per-channel cooldown controls.
 * Zero D1 reads: uses only Discord channel message history and in-memory cooldown state.
 */
export function createInactivityWatcher({
  env = {},
  api,
  botId = null,
  now = () => Date.now(),
  log = (entry) => console.log("[idle-watcher]", JSON.stringify(entry)),
} = {}) {
  const channels = parseChannelSpec(env.DISCORD_IDLE_CHANNELS);
  const idleAfterMs = clampMinutes(env.DISCORD_IDLE_AFTER_MINUTES, DEFAULT_IDLE_AFTER_MIN, MIN_IDLE_AFTER_MIN) * 60_000;
  const cooldownMs = clampMinutes(env.DISCORD_IDLE_COOLDOWN_MINUTES, DEFAULT_COOLDOWN_MIN, MIN_COOLDOWN_MIN) * 60_000;
  const pollMs = clampMinutes(env.DISCORD_IDLE_POLL_MINUTES, DEFAULT_POLL_MIN, MIN_POLL_MIN) * 60_000;
  const langMode = String(env.DISCORD_IDLE_LANG || "auto").trim().toLowerCase();
  const fallbackLang = String(env.ONBOARDING_LANG || "es").toLowerCase().startsWith("en") ? "en" : "es";
  const defaultDryRun = env.DISCORD_IDLE_DRY_RUN === "1";
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");

  const lastSentAt = new Map();
  const variantCursor = new Map();
  const categoryCache = new Map();
  let resolvedBotId = botId || env.DISCORD_APPLICATION_ID || null;

  async function ensureBotId() {
    if (resolvedBotId) return resolvedBotId;
    if (!api) return null;
    const me = await api("GET", "/users/@me");
    if (me && me.ok && me.data && me.data.id) {
      resolvedBotId = String(me.data.id);
    }
    return resolvedBotId;
  }

  async function resolveCategory(entry) {
    if (entry.category) return entry.category;
    if (categoryCache.has(entry.channelId)) return categoryCache.get(entry.channelId);
    if (api) {
      const ch = await api("GET", "/channels/" + entry.channelId);
      if (ch && ch.ok && ch.data && ch.data.name) {
        const cat = pickChannelCategory(ch.data.name);
        categoryCache.set(entry.channelId, cat);
        return cat;
      }
    }
    return "general";
  }

  async function checkChannel(entry, opts = {}) {
    const dryRun = opts.dryRun !== undefined ? Boolean(opts.dryRun) : defaultDryRun;
    const tNow = now();
    const channelId = entry.channelId;

    const prevSent = lastSentAt.get(channelId);
    if (prevSent !== undefined && tNow - prevSent < cooldownMs) {
      return { channelId, action: "skip", reason: "cooldown" };
    }

    const selfId = await ensureBotId();
    const res = await api("GET", "/channels/" + channelId + "/messages?limit=5");
    if (!res || !res.ok || !Array.isArray(res.data)) {
      return { channelId, action: "error", reason: "fetch_failed", status: res ? res.status : 0 };
    }
    if (res.data.length === 0) {
      return { channelId, action: "skip", reason: "empty_channel" };
    }

    const last = res.data[0];
    // Anti-loop guard: never reply if the latest message is from our bot, any bot, or a webhook.
    if (!last || !last.author || (selfId && String(last.author.id) === String(selfId)) || last.author.bot === true || Boolean(last.webhook_id)) {
      return { channelId, action: "skip", reason: "last_is_bot" };
    }

    const lastTs = Date.parse(last.timestamp || "");
    if (!Number.isFinite(lastTs) || tNow - lastTs < idleAfterMs) {
      return { channelId, action: "skip", reason: "active" };
    }

    // Restart-safe cooldown guard: check recent history for our own recent message.
    for (const msg of res.data) {
      if (!msg || !msg.author) continue;
      const isSelf = (selfId && String(msg.author.id) === String(selfId)) || msg.author.bot === true;
      if (!isSelf) continue;
      const msgTs = Date.parse(msg.timestamp || "");
      if (Number.isFinite(msgTs) && tNow - msgTs < cooldownMs) {
        return { channelId, action: "skip", reason: "recent_bot_message" };
      }
    }

    const category = await resolveCategory(entry);
    const lang = langMode === "en" ? "en" : langMode === "es" ? "es" : detectMessageLang(last.content, fallbackLang);
    const nextVariant = ((variantCursor.get(channelId) ?? -1) + 1) % VARIANTS_PER_CATEGORY;
    const content = formatIdleMessage(category, lang, nextVariant, origin);

    if (dryRun) {
      const result = { channelId, action: "dry_run", category, lang, variant: nextVariant + 1, content };
      log(result);
      return result;
    }

    const posted = await api("POST", "/channels/" + channelId + "/messages", {
      content,
      flags: 4, // SUPPRESS_EMBEDS: prevents giant link previews
      allowed_mentions: { parse: [] },
    });
    if (!posted || !posted.ok) {
      return { channelId, action: "error", reason: "post_failed", status: posted ? posted.status : 0 };
    }

    lastSentAt.set(channelId, tNow);
    variantCursor.set(channelId, nextVariant);
    const result = { channelId, action: "sent", category, lang, variant: nextVariant + 1, content };
    log(result);
    return result;
  }

  async function tick(opts = {}) {
    const results = [];
    for (const entry of channels) {
      try {
        results.push(await checkChannel(entry, opts));
      } catch (e) {
        results.push({ channelId: entry.channelId, action: "error", reason: String((e && e.message) || e).slice(0, 120) });
      }
    }
    return results;
  }

  function start() {
    if (!channels.length) return { stop: () => {} };
    const timer = setInterval(() => { tick().catch(() => {}); }, pollMs);
    timer.unref?.();
    return { stop: () => clearInterval(timer) };
  }

  return {
    channels,
    idleAfterMs,
    cooldownMs,
    pollMs,
    langMode,
    defaultDryRun,
    checkChannel,
    tick,
    start,
  };
}

/** Offline simulation with fake channels and messages (no network, nothing posted). */
export async function runOfflineDryRun() {
  const t0 = Date.parse("2026-12-13T12:00:00Z");
  const botId = "1581452035994292278";
  const posted = [];
  const fakeHistory = {
    "100000000000000010": [
      { id: "m1", author: { id: "200000000000000001", bot: false }, content: "¿Alguien tiene setup base para Spa GT3?", timestamp: "2026-12-13T08:00:00Z" },
    ],
    "100000000000000011": [
      { id: "m2", author: { id: "200000000000000002", bot: false }, content: "Anyone running the endurance race tonight?", timestamp: "2026-12-13T07:30:00Z" },
    ],
    "100000000000000012": [
      { id: "m3", author: { id: botId, bot: true }, content: "Already replied earlier", timestamp: "2026-12-13T07:00:00Z" },
    ],
    "100000000000000013": [
      { id: "m4", author: { id: "200000000000000003", bot: false }, content: "Acabo de entrar a entrenar", timestamp: "2026-12-13T11:45:00Z" },
    ],
  };
  const fakeApi = async (method, route, body) => {
    if (method === "POST") {
      posted.push({ route, body });
      return { ok: true, status: 200, data: { id: "posted-1" } };
    }
    const m = route.match(/^\/channels\/(\d+)\/messages/);
    if (m) return { ok: true, status: 200, data: fakeHistory[m[1]] || [] };
    return { ok: true, status: 200, data: { id: botId, name: "general-chat" } };
  };

  const watcher = createInactivityWatcher({
    env: {
      DISCORD_IDLE_CHANNELS: "100000000000000010:setups,100000000000000011:races,100000000000000012:designs,100000000000000013:general",
      DISCORD_IDLE_AFTER_MINUTES: "180",
      DISCORD_IDLE_COOLDOWN_MINUTES: "720",
      DISCORD_IDLE_LANG: "auto",
      PUBLIC_SITE_ORIGIN: "https://muntru.me",
    },
    api: fakeApi,
    botId,
    now: () => t0,
    log: () => {},
  });

  const results = await watcher.tick({ dryRun: true });
  return { results, postedCount: posted.length };
}

function printConfig(env) {
  console.log("[idle-watcher] config: " + IDLE_ENV_KEYS.map((k) => k + (env[k] ? "=set" : "=unset")).join(", "));
  const channels = parseChannelSpec(env.DISCORD_IDLE_CHANNELS);
  console.log("[idle-watcher] parsed channels: " + channels.length);
  return true;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  const env = process.env;
  const dry = process.argv.includes("--dry-run");
  const once = process.argv.includes("--once");
  if (process.argv.includes("--check-config")) {
    printConfig(env);
    process.exit(0);
  } else if (dry && !once) {
    const { results, postedCount } = await runOfflineDryRun();
    console.log("[idle-watcher] offline dry-run (no network, posted=" + postedCount + "):");
    for (const r of results) {
      console.log("  " + r.channelId + " -> " + r.action + (r.reason ? " (" + r.reason + ")" : " [" + r.category + "/" + r.lang + "] " + r.content));
    }
  } else if (once) {
    if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_IDLE_CHANNELS) {
      console.error("[idle-watcher] missing DISCORD_BOT_TOKEN or DISCORD_IDLE_CHANNELS");
      process.exit(1);
    }
    const watcher = createInactivityWatcher({ env, api: makeDiscordApi(env) });
    const results = await watcher.tick({ dryRun: dry || env.DISCORD_IDLE_DRY_RUN === "1" });
    console.log("[idle-watcher] pass complete (" + results.length + " channels)");
  } else {
    console.log("Usage: node discord-bot/inactivity-watcher.mjs --dry-run | --once [--dry-run] | --check-config");
  }
}
