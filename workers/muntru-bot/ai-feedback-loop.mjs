/**
 * Muntrume Motorsport · Anti-loop continuous feedback bridge: muntru-bot <-> ai.muntru.me (0 D1 reads).
 *
 * - Captures relevant human messages, unresolved questions, and iRacing/X updates into an in-memory queue.
 * - Strictly ignores bot messages/webhooks, deduplicates repeated items (30-min window), and rate-limits
 *   outbound syncs (default 60s cooldown, max 8 events/batch, strict 4s timeout).
 * - Pulls live ai.muntru.me summary (top topics + unresolved questions) for the owner's daily DM digest.
 */

import { suppressLinkPreviews } from "../../discord-bot/inactivity-watcher.mjs";
import { extractTopics } from "./daily-digest.mjs";

const DEFAULT_CONTEXT_URL = "https://ai.muntru.me/api/ai/context";
const MAX_QUEUE = 20;
const MAX_BATCH = 8;
const DEDUPE_MS = 30 * 60_000;
const FETCH_TIMEOUT_MS = 4000;

function sanitizeSnippet(raw, max = 140) {
  return suppressLinkPreviews(
    String(raw || "")
      .replace(/[\u0000-\u001F\u007F]/g, " ")
      .replace(/<[@#][!&]?\d+>/g, "")
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
      .replace(/@(everyone|here)/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
  );
}

/**
 * Creates the bidirectional feedback bridge (0 D1 reads, anti-loop, short timeouts).
 */
export function createAiFeedbackLoop({
  env = {},
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  log = (o) => console.log(JSON.stringify(o)),
} = {}) {
  const rawUrl = String(env.MUNTRUME_AI_CONTEXT_URL || DEFAULT_CONTEXT_URL).trim();
  const enabled = env.AI_FEEDBACK_ENABLED !== "0" && Boolean(rawUrl) && rawUrl !== "0";
  const cooldownMs = Math.max(15_000, Number(env.AI_SYNC_COOLDOWN_MS) || 60_000);
  const syncSecret = String(env.AI_CONTEXT_SECRET || "").trim();

  const queue = [];
  const seen = new Map();
  let lastFlushAt = 0;
  let lastPullSummary = null;

  function enqueue({ kind = "question", text = "", topics = [], source = "bot", fromBot = false } = {}) {
    if (!enabled || fromBot === true || source === "ai_echo") return false;
    const clean = sanitizeSnippet(text);
    if (clean.length < 6) return false;
    const detected = topics.length ? topics : extractTopics(clean);
    // Keep only racing-relevant messages, explicit questions, unresolved items, or iRacing updates.
    if (kind === "topic" && !detected.length && !clean.includes("?")) return false;

    const tNow = now();
    for (const [k, at] of seen) {
      if (tNow - at > DEDUPE_MS) seen.delete(k);
    }
    const key = clean.toLowerCase().slice(0, 72);
    if (seen.has(key)) return false;
    seen.set(key, tNow);

    queue.push({ kind, text: clean, topics: detected, source, fromBot: false, ts: tNow });
    if (queue.length > MAX_QUEUE) queue.shift();
    return true;
  }

  function recordDiscordMessage(msg) {
    if (!msg || !msg.author || msg.author.bot === true || msg.webhook_id) return false;
    if (!msg.guild_id) return false; // never ingest private DMs into shared community context
    return enqueue({ kind: "topic", text: msg.content, source: "discord_guild", fromBot: false });
  }

  async function flush({ force = false } = {}) {
    if (!enabled || !queue.length) return { ok: true, action: "skip", reason: "empty" };
    const tNow = now();
    if (!force && tNow - lastFlushAt < cooldownMs) {
      return { ok: true, action: "skip", reason: "cooldown" };
    }
    const batch = queue.splice(0, MAX_BATCH);
    lastFlushAt = tNow;
    const headers = { "Content-Type": "application/json", Accept: "application/json" };
    if (syncSecret) headers["X-Sync-Secret"] = syncSecret;

    try {
      const res = await fetchImpl(rawUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ events: batch }),
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined,
      });
      if (!res || !res.ok) {
        log({ msg: "ai_feedback_push_failed", status: res ? res.status : 0 });
        return { ok: false, action: "error", status: res ? res.status : 0 };
      }
      const data = await res.json().catch(() => null);
      if (data && data.summary) lastPullSummary = data.summary;
      return { ok: true, action: "flushed", count: batch.length, summary: lastPullSummary };
    } catch (e) {
      log({ msg: "ai_feedback_push_error", error: String((e && e.message) || e).slice(0, 80) });
      return { ok: false, action: "error", reason: "network" };
    }
  }

  async function pullAiSummary() {
    if (!enabled) return null;
    try {
      const res = await fetchImpl(rawUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(FETCH_TIMEOUT_MS) : undefined,
      });
      if (!res || !res.ok) return lastPullSummary;
      const data = await res.json().catch(() => null);
      if (data && data.ok) lastPullSummary = data;
      return lastPullSummary;
    } catch {
      return lastPullSummary;
    }
  }

  function status() {
    return {
      enabled,
      queued: queue.length,
      cooldownMs,
      hasAiSummary: Boolean(lastPullSummary),
    };
  }

  return { enqueue, recordDiscordMessage, flush, pullAiSummary, status };
}
