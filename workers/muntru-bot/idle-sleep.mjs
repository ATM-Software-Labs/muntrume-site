/**
 * Idle sleep policy for the Gateway Durable Object (pure helpers, unit-tested).
 * Active window is 08:00–01:00 Europe/Madrid (sleep 01:00–08:00). Outside the window, if recent activity
 * is detected (human message in source/#races channels or a new Race Control result embed), the bot stays
 * awake for the idle grace period and hibernates cleanly once activity stops (no 24/7 loop, 0 D1 reads).
 */
export const DEFAULT_IDLE_MINUTES = 15;

export function idleMs(env = {}) {
  const n = Number(env.GATEWAY_IDLE_MINUTES);
  return (Number.isFinite(n) && n >= 1 ? Math.min(n, 240) : DEFAULT_IDLE_MINUTES) * 60_000;
}

/**
 * Activity = a human message in one of the AutoSort source channels (or #races), OR a real Race Results
 * embed from the allow-listed results webhook/bot in #races.
 */
export function isActivityMessage(msg, sources = [], { racesChannelId = "", resultsBotIds = [] } = {}) {
  if (!msg) return false;
  const ch = String(msg.channel_id || "");
  if (racesChannelId && ch === String(racesChannelId)) {
    const isBotOrHook = Boolean(msg.author?.bot || msg.webhook_id);
    if (!isBotOrHook) return true;
    const bots = new Set((Array.isArray(resultsBotIds) ? resultsBotIds : []).map(String));
    if (msg.author?.id && bots.has(String(msg.author.id))) {
      const embeds = Array.isArray(msg.embeds) ? msg.embeds : [];
      if (embeds.some((e) => e && /race\s*results?/i.test(String(e.title || "")))) return true;
    }
    return false;
  }
  if (msg.author?.bot || msg.webhook_id) return false;
  return sources.map(String).includes(ch);
}

export function hasRecentActivity({ lastActivityMs, nowMs, idle }) {
  const t = Number(lastActivityMs) || 0;
  return t > 0 && nowMs - t < idle;
}

export function shouldSleep({ awake, lastActivityMs, nowMs, idle }) {
  return Boolean(awake) && nowMs - lastActivityMs >= idle;
}

export function sleepsInMs({ awake, lastActivityMs, nowMs, idle }) {
  if (!awake) return 0;
  return Math.max(0, idle - (nowMs - lastActivityMs));
}
