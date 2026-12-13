#!/usr/bin/env node
/**
 * Muntrume Motorsport · Discord member engagement (recent joins + active members).
 *
 * Non-destructive, 0 D1 reads, strict per-user & per-channel cooldowns:
 *   - onGuildMemberAdd: greets recent server joins naturally in ES/EN via DM,
 *     automatically falling back to a configured channel if DMs are closed (50007/403).
 *   - onMemberMessage: lightweight in-memory tracking of active members in opted-in
 *     channels, posting a brief teammate check-in without spamming.
 *   - Full --dry-run support (no network, nothing posted).
 *
 * Usage
 *   node discord-bot/member-engagement.mjs --dry-run       # offline simulation
 *   node discord-bot/member-engagement.mjs --check-config  # prints set/unset (never values)
 */

import path from "node:path";
import { dict } from "../src/i18n/dict.mjs";
import { detectMessageLang, suppressLinkPreviews } from "./inactivity-watcher.mjs";

const SNOWFLAKE_RE = /^\d{15,22}$/;
const ACTIVITY_WINDOW_MS = 60 * 60_000; // 60 minutes sliding window

export const ENGAGE_ENV_KEYS = [
  "DISCORD_ENGAGE_ENABLED",
  "DISCORD_ENGAGE_WELCOME_DM",
  "DISCORD_ENGAGE_FALLBACK_CHANNEL_ID",
  "DISCORD_ENGAGE_ACTIVE_CHANNELS",
  "DISCORD_ENGAGE_USER_COOLDOWN_MINUTES",
  "DISCORD_ENGAGE_CHANNEL_COOLDOWN_MINUTES",
  "DISCORD_ENGAGE_ACTIVE_MIN_MESSAGES",
  "DISCORD_ENGAGE_LANG",
  "DISCORD_ENGAGE_DRY_RUN",
];

function clampNum(raw, fallback, min) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(min, n);
}

function cleanName(raw, max = 36) {
  const s = String(raw || "")
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, " ")
    .replace(/@(everyone|here)/gi, "")
    .replace(/<[@#][!&]?\d+>/g, "")
    .replace(/[`*_~>|\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  return s || "piloto";
}

export function parseIdList(raw) {
  if (!raw) return [];
  const seen = new Set();
  const out = [];
  for (const tok of String(raw).split(/[\s,;]+/)) {
    const id = tok.trim();
    if (SNOWFLAKE_RE.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function formatEngageText(key, lang = "es", vars = {}) {
  const entry = dict[key];
  const raw = entry ? (lang === "en" ? entry.en : entry.es || entry.en) : key;
  return suppressLinkPreviews(String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : "")));
}

/**
 * Creates a lightweight member-engagement controller (0 D1 reads, strict cooldowns).
 */
export function createMemberEngagement({
  env = {},
  api,
  now = () => Date.now(),
  log = (entry) => console.log("[member-engage]", JSON.stringify(entry)),
} = {}) {
  const wantDm = env.DISCORD_ENGAGE_WELCOME_DM !== "0";
  const fallbackChannelId = String(env.DISCORD_ENGAGE_FALLBACK_CHANNEL_ID || env.DISCORD_WELCOME_CHANNEL_ID || "").trim();
  const activeChannels = new Set(parseIdList(env.DISCORD_ENGAGE_ACTIVE_CHANNELS));
  const userCooldownMs = clampNum(env.DISCORD_ENGAGE_USER_COOLDOWN_MINUTES, 1440, 60) * 60_000;
  const channelCooldownMs = clampNum(env.DISCORD_ENGAGE_CHANNEL_COOLDOWN_MINUTES, 180, 15) * 60_000;
  const activeMinMessages = clampNum(env.DISCORD_ENGAGE_ACTIVE_MIN_MESSAGES, 3, 2);
  const langMode = String(env.DISCORD_ENGAGE_LANG || "auto").trim().toLowerCase();
  const fallbackLang = String(env.ONBOARDING_LANG || "es").toLowerCase().startsWith("en") ? "en" : "es";
  const defaultDryRun = env.DISCORD_ENGAGE_DRY_RUN === "1";
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");

  const userLastContact = new Map();
  const channelLastContact = new Map();
  const recentActivity = new Map();
  const variantCursor = new Map();

  function nextIdx(key, mod) {
    const n = ((variantCursor.get(key) ?? -1) + 1) % mod;
    variantCursor.set(key, n);
    return n;
  }

  function isUserCooling(userId, tNow) {
    const prev = userLastContact.get(userId);
    return prev !== undefined && tNow - prev < userCooldownMs;
  }

  function isChannelCooling(channelId, tNow) {
    const prev = channelLastContact.get(channelId);
    return prev !== undefined && tNow - prev < channelCooldownMs;
  }

  function resolveLangFor(text, locale) {
    if (langMode === "en") return "en";
    if (langMode === "es") return "es";
    if (locale && String(locale).toLowerCase().startsWith("en")) return "en";
    if (locale && String(locale).toLowerCase().startsWith("es")) return "es";
    return detectMessageLang(text, fallbackLang);
  }

  /**
   * Handles GUILD_MEMBER_ADD: greets a newly joined human member via DM,
   * falling back to fallbackChannelId when DMs are closed (403 / 50007).
   */
  async function onGuildMemberAdd(member, opts = {}) {
    const user = member && (member.user || member);
    if (!user || !user.id || user.bot === true) {
      return { action: "skip", reason: "bot_or_invalid" };
    }
    const userId = String(user.id);
    const tNow = now();
    if (isUserCooling(userId, tNow)) {
      return { action: "skip", reason: "user_cooldown", userId };
    }

    const dryRun = opts.dryRun !== undefined ? Boolean(opts.dryRun) : defaultDryRun;
    const lang = resolveLangFor("", member.locale || user.locale);
    const name = cleanName(member.nick || user.global_name || user.username);
    const dmKey = "engage.join.dm." + (nextIdx("join.dm", 2) + 1);
    const chKey = "engage.join.channel." + (nextIdx("join.ch", 2) + 1);
    const dmContent = formatEngageText(dmKey, lang, { name, site: origin });
    const chContent = formatEngageText(chKey, lang, { name, mention: "<@" + userId + ">", site: origin });

    if (wantDm) {
      if (dryRun) {
        userLastContact.set(userId, tNow);
        const res = { action: "dry_run", kind: "join", delivery: "dm", userId, lang, content: dmContent };
        log(res);
        return res;
      }
      const dmCh = await api("POST", "/users/@me/channels", { recipient_id: userId });
      const dmRes = dmCh && dmCh.ok && dmCh.data && dmCh.data.id
        ? await api("POST", "/channels/" + dmCh.data.id + "/messages", { content: dmContent, flags: 4, allowed_mentions: { parse: [] } })
        : dmCh;
      if (dmRes && dmRes.ok) {
        userLastContact.set(userId, tNow);
        const res = { action: "sent", kind: "join", delivery: "dm", userId, lang, content: dmContent };
        log(res);
        return res;
      }
      // DM closed or failed -> fall back to channel if configured and not cooling down
      if (!SNOWFLAKE_RE.test(fallbackChannelId)) {
        return { action: "skip", reason: "dm_closed_no_fallback", userId };
      }
      if (isChannelCooling(fallbackChannelId, tNow)) {
        return { action: "skip", reason: "channel_cooldown", userId, channelId: fallbackChannelId };
      }
      const fb = await api("POST", "/channels/" + fallbackChannelId + "/messages", {
        content: chContent,
        flags: 4,
        allowed_mentions: { users: [userId] },
      });
      if (!fb || !fb.ok) {
        return { action: "error", reason: "fallback_post_failed", userId, status: fb ? fb.status : 0 };
      }
      userLastContact.set(userId, tNow);
      channelLastContact.set(fallbackChannelId, tNow);
      const res = { action: "sent", kind: "join", delivery: "channel_fallback", channelId: fallbackChannelId, userId, lang, content: chContent };
      log(res);
      return res;
    }

    if (!SNOWFLAKE_RE.test(fallbackChannelId)) {
      return { action: "skip", reason: "no_fallback_channel", userId };
    }
    if (isChannelCooling(fallbackChannelId, tNow)) {
      return { action: "skip", reason: "channel_cooldown", userId, channelId: fallbackChannelId };
    }
    if (dryRun) {
      userLastContact.set(userId, tNow);
      channelLastContact.set(fallbackChannelId, tNow);
      const res = { action: "dry_run", kind: "join", delivery: "channel", channelId: fallbackChannelId, userId, lang, content: chContent };
      log(res);
      return res;
    }
    const posted = await api("POST", "/channels/" + fallbackChannelId + "/messages", {
      content: chContent,
      flags: 4,
      allowed_mentions: { users: [userId] },
    });
    if (!posted || !posted.ok) {
      return { action: "error", reason: "channel_post_failed", userId, status: posted ? posted.status : 0 };
    }
    userLastContact.set(userId, tNow);
    channelLastContact.set(fallbackChannelId, tNow);
    const res = { action: "sent", kind: "join", delivery: "channel", channelId: fallbackChannelId, userId, lang, content: chContent };
    log(res);
    return res;
  }

  /**
   * Lightweight tracking of active members in opted-in guild channels.
   * Sends a friendly, non-intrusive teammate nudge once a user reaches activeMinMessages
   * inside the 60-min window, obeying strict per-user and per-channel cooldowns.
   */
  async function onMemberMessage(message, botUserId, opts = {}) {
    if (!message || !message.author || message.author.bot === true || message.webhook_id) {
      return { action: "skip", reason: "bot_or_webhook" };
    }
    if (!message.guild_id) {
      return { action: "skip", reason: "is_dm" };
    }
    const channelId = String(message.channel_id || "");
    if (!activeChannels.has(channelId)) {
      return { action: "skip", reason: "channel_not_enabled", channelId };
    }
    if (botUserId && (message.mentions || []).some((u) => String(u.id) === String(botUserId))) {
      return { action: "skip", reason: "direct_mention" };
    }

    const userId = String(message.author.id);
    const tNow = now();
    let rec = recentActivity.get(userId);
    if (!rec || tNow - rec.firstTs > ACTIVITY_WINDOW_MS || rec.lastChannelId !== channelId) {
      rec = { count: 0, lastChannelId: channelId, firstTs: tNow, lastTs: tNow };
    }
    rec.count += 1;
    rec.lastTs = tNow;
    recentActivity.set(userId, rec);

    if (rec.count < activeMinMessages) {
      return { action: "track", userId, channelId, count: rec.count, needed: activeMinMessages };
    }
    if (isUserCooling(userId, tNow)) {
      return { action: "skip", reason: "user_cooldown", userId, channelId };
    }
    if (isChannelCooling(channelId, tNow)) {
      return { action: "skip", reason: "channel_cooldown", userId, channelId };
    }

    const dryRun = opts.dryRun !== undefined ? Boolean(opts.dryRun) : defaultDryRun;
    const lang = resolveLangFor(message.content, null);
    const name = cleanName((message.member && message.member.nick) || message.author.global_name || message.author.username);
    const key = "engage.active." + (nextIdx("active." + channelId, 3) + 1);
    const content = formatEngageText(key, lang, { name, site: origin });

    rec.count = 0;
    if (dryRun) {
      userLastContact.set(userId, tNow);
      channelLastContact.set(channelId, tNow);
      const res = { action: "dry_run", kind: "active", channelId, userId, lang, content };
      log(res);
      return res;
    }

    const payload = {
      content,
      flags: 4,
      allowed_mentions: { parse: [] },
    };
    if (message.id) payload.message_reference = { message_id: message.id };
    const posted = await api("POST", "/channels/" + channelId + "/messages", payload);
    if (!posted || !posted.ok) {
      return { action: "error", reason: "post_failed", channelId, userId, status: posted ? posted.status : 0 };
    }
    userLastContact.set(userId, tNow);
    channelLastContact.set(channelId, tNow);
    const res = { action: "sent", kind: "active", channelId, userId, lang, content };
    log(res);
    return res;
  }

  function getSnapshot() {
    return {
      trackedUsers: recentActivity.size,
      contactedUsers: userLastContact.size,
      contactedChannels: channelLastContact.size,
      activeChannels: activeChannels.size,
    };
  }

  return {
    wantDm,
    fallbackChannelId,
    activeChannels,
    userCooldownMs,
    channelCooldownMs,
    activeMinMessages,
    defaultDryRun,
    onGuildMemberAdd,
    onMemberMessage,
    getSnapshot,
  };
}

/** Offline simulation of join + closed-DM fallback + active member nudge + cooldowns (no network). */
export async function runOfflineDryRun() {
  const t0 = Date.parse("2026-12-13T13:00:00Z");
  const posted = [];
  const fakeApi = async (method, route, body) => {
    if (route === "/users/@me/channels" && body && body.recipient_id === "200000000000000002") {
      return { ok: true, status: 200, data: { id: "900000000000000002" } };
    }
    if (route === "/channels/900000000000000002/messages") {
      return { ok: false, status: 403, code: 50007 }; // closed DM
    }
    posted.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "sim-1" } };
  };

  const eng = createMemberEngagement({
    env: {
      DISCORD_ENGAGE_ENABLED: "1",
      DISCORD_ENGAGE_WELCOME_DM: "1",
      DISCORD_ENGAGE_FALLBACK_CHANNEL_ID: "100000000000000004",
      DISCORD_ENGAGE_ACTIVE_CHANNELS: "100000000000000010",
      DISCORD_ENGAGE_ACTIVE_MIN_MESSAGES: "2",
      DISCORD_ENGAGE_LANG: "auto",
      PUBLIC_SITE_ORIGIN: "https://muntru.me",
    },
    api: fakeApi,
    now: () => t0,
    log: () => {},
  });

  const rJoinDry = await eng.onGuildMemberAdd({ user: { id: "200000000000000001", global_name: "Carlos" } }, { dryRun: true });
  const rJoinRepeat = await eng.onGuildMemberAdd({ user: { id: "200000000000000001", global_name: "Carlos" } }, { dryRun: true });
  const m1 = await eng.onMemberMessage({ id: "m1", guild_id: "g1", channel_id: "100000000000000010", author: { id: "200000000000000003", global_name: "Elena" }, content: "Testing GT3 laps tonight!" }, "1581452035994292278", { dryRun: true });
  const m2 = await eng.onMemberMessage({ id: "m2", guild_id: "g1", channel_id: "100000000000000010", author: { id: "200000000000000003", global_name: "Elena" }, content: "Anyone joining the race?" }, "1581452035994292278", { dryRun: true });
  return { results: [rJoinDry, rJoinRepeat, m1, m2], postedCount: posted.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  const env = process.env;
  if (process.argv.includes("--check-config")) {
    console.log("[member-engage] config: " + ENGAGE_ENV_KEYS.map((k) => k + (env[k] ? "=set" : "=unset")).join(", "));
    process.exit(0);
  } else if (process.argv.includes("--dry-run")) {
    const { results, postedCount } = await runOfflineDryRun();
    console.log("[member-engage] offline dry-run (no network, posted=" + postedCount + "):");
    for (const r of results) {
      console.log("  " + (r.userId || "-") + " -> " + r.action + (r.reason ? " (" + r.reason + ")" : r.kind ? " [" + r.kind + "/" + r.lang + "] " + r.content : " (count=" + r.count + "/" + r.needed + ")"));
    }
  } else {
    console.log("Usage: node discord-bot/member-engagement.mjs --dry-run | --check-config");
  }
}
