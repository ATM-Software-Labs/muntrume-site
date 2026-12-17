// Centralised loop protection for Muntru Bot (pure, in memory: 0 D1 reads, 0 Durable Object writes).
//
// Incident 2026-12-17 (16:2x CET): the DM/mention branch of MESSAGE_CREATE answered every message in a
// DM channel, including the bot's own replies (DM messages have no guild_id and the branch never checked
// the author). Each reply produced a new MESSAGE_CREATE in the same DM, so the bot answered itself in a
// loop (~1 message per second). These guards make that impossible at three layers: inbound filter,
// reply gate (1 reply per event + cooldowns + content dedupe) and a hard DM circuit breaker on sends.

const SEEN_MAX = 2000;
const DEFAULT_RESULTS_BOTS = "1374759229096722495";

/** Discord message types a human can author: DEFAULT (0) and REPLY (19). */
export function isUserMessageType(type) {
  const t = type === undefined || type === null ? 0 : Number(type);
  return t === 0 || t === 19;
}

export function resultsBotIds(env = {}) {
  return new Set(String((env && env.RACE_RESULTS_BOT_IDS) || DEFAULT_RESULTS_BOTS).split(",").map((x) => x.trim()).filter(Boolean));
}

function bounded(map, max) {
  if (map.size <= max) return;
  const drop = map.size - max;
  let i = 0;
  for (const k of map.keys()) { if (i++ >= drop) break; map.delete(k); }
}

/**
 * First-line guard for every MESSAGE_CREATE. Returns a reason string when the event must be dropped,
 * or "" when it may be processed.
 * Dropped: own messages, bots, webhooks, system messages, replies to a bot message, already seen ids.
 * Only exception: the explicit Race Admin results bot(s) (RACE_RESULTS_BOT_IDS) in a guild channel,
 * which feed the bounded RACES flow (1 reply per real race, deduped there).
 */
export function inboundDropReason(msg, { selfId = null, env = {}, seen = null } = {}) {
  if (!msg || typeof msg !== "object") return "invalid";
  const authorId = String(msg.author?.id || "");
  const self = selfId ? String(selfId) : "";
  if (self && authorId === self) return "self";
  const isDm = !msg.guild_id;
  const raceAdmin = !isDm && authorId && resultsBotIds(env).has(authorId) && !msg.webhook_id;
  if (!raceAdmin) {
    if (msg.author?.bot || msg.author?.system) return "bot";
    if (msg.webhook_id) return "webhook";
    if (!isUserMessageType(msg.type)) return "system";
    const ref = msg.referenced_message;
    if (ref && (ref.author?.bot || (self && String(ref.author?.id || "") === self))) return "reply_to_bot";
  }
  if (seen && msg.id) {
    const id = String(msg.id);
    if (seen.has(id)) return "duplicate";
    seen.set(id, Date.now());
    bounded(seen, SEEN_MAX);
  }
  return "";
}

export function shouldIgnoreInboundMessage(msg, opts = {}) {
  return inboundDropReason(msg, opts) !== "";
}

/**
 * Reply gate: at most ONE reply per incoming event, a strict cooldown per channel and per user/DM,
 * and no identical text twice in the same channel within the dedupe window.
 */
export function createReplyGate({ channelCooldownMs = 8000, dmCooldownMs = 20000, userCooldownMs = 8000, dedupeMs = 600000, now = () => Date.now() } = {}) {
  const repliedEvents = new Map(); // inbound message id -> ms
  const lastByChannel = new Map();
  const lastByUser = new Map();
  const recentTexts = new Map(); // channel|text -> ms
  return {
    /** Returns "" when the reply may go out (and records it), or the block reason. */
    allow({ channelId, eventId = null, userId = null, isDm = false, content = "" } = {}) {
      const t = now();
      const ch = String(channelId || "");
      if (eventId && repliedEvents.has(String(eventId))) return "event_already_answered";
      const cd = isDm ? dmCooldownMs : channelCooldownMs;
      if (ch && t - (lastByChannel.get(ch) || -Infinity) < cd) return "channel_cooldown";
      if (userId && t - (lastByUser.get(String(userId)) || -Infinity) < userCooldownMs) return "user_cooldown";
      const key = ch + "|" + String(content || "").trim().slice(0, 300);
      if (content && t - (recentTexts.get(key) || -Infinity) < dedupeMs) return "duplicate_text";
      if (eventId) { repliedEvents.set(String(eventId), t); bounded(repliedEvents, SEEN_MAX); }
      if (ch) { lastByChannel.set(ch, t); bounded(lastByChannel, SEEN_MAX); }
      if (userId) { lastByUser.set(String(userId), t); bounded(lastByUser, SEEN_MAX); }
      if (content) { recentTexts.set(key, t); bounded(recentTexts, SEEN_MAX); }
      return "";
    },
  };
}

/** Channel id of a POST /channels/{id}/messages route, or null. */
export function messagePostChannel(method, route) {
  if (String(method || "").toUpperCase() !== "POST") return null;
  const m = /^\/channels\/(\d+)\/messages(?:\?.*)?$/.exec(String(route || ""));
  return m ? m[1] : null;
}

/**
 * Hard limit for sends into DM channels: at most `perMinute` per 60 s and `perTenMin` per 10 min per
 * DM channel; automated notices (kind) at most once per UTC day per channel. A blocked send is dropped,
 * never retried, and reported once per channel per 10 min.
 */
export function createDmCircuitBreaker({ perMinute = 3, perTenMin = 8, now = () => Date.now() } = {}) {
  const dmChannels = new Set();
  const sends = new Map();
  const tripped = new Map();
  const daily = new Map();
  return {
    noteDmChannel(id) { if (id) dmChannels.add(String(id)); },
    isDmChannel(id) { return dmChannels.has(String(id || "")); },
    check(channelId, { kind = null } = {}) {
      const id = String(channelId || "");
      if (!dmChannels.has(id)) return { allowed: true, trace: false };
      const t = now();
      const day = new Date(t).toISOString().slice(0, 10);
      if (kind && daily.get(id + "|" + kind) === day) return { allowed: false, trace: false, reason: "daily_notice_already_sent" };
      const list = (sends.get(id) || []).filter((x) => t - x < 600000);
      const lastMin = list.filter((x) => t - x < 60000).length;
      if (lastMin >= perMinute || list.length >= perTenMin) {
        sends.set(id, list);
        const trace = t - (tripped.get(id) || -Infinity) >= 600000;
        if (trace) tripped.set(id, t);
        return { allowed: false, trace, reason: lastMin >= perMinute ? "dm_burst_60s" : "dm_burst_10min" };
      }
      list.push(t);
      sends.set(id, list);
      if (kind) daily.set(id + "|" + kind, day);
      return { allowed: true, trace: false };
    },
  };
}
