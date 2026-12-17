/**
 * Idle sleep policy for the Gateway Durable Object (pure helpers, unit-tested).
 * While awake, the outbound Discord WebSocket keeps the DO active (billed duration). After IDLE minutes without
 * activity the DO closes the socket and deletes its alarm, so it can hibernate (no loop, no alarm, ~0 GB-s).
 * It only wakes again on demand (/autosort wake|on, /wake) — never by itself.
 */
export const DEFAULT_IDLE_MINUTES = 15;

export function idleMs(env = {}) {
  const n = Number(env.GATEWAY_IDLE_MINUTES);
  return (Number.isFinite(n) && n >= 1 ? Math.min(n, 240) : DEFAULT_IDLE_MINUTES) * 60_000;
}

/** Activity = a human message in one of the AutoSort source channels (#general by default). */
export function isActivityMessage(msg, sources = []) {
  if (!msg || msg.author?.bot || msg.webhook_id) return false;
  return sources.map(String).includes(String(msg.channel_id));
}

export function shouldSleep({ awake, lastActivityMs, nowMs, idle }) {
  return Boolean(awake) && nowMs - lastActivityMs >= idle;
}

export function sleepsInMs({ awake, lastActivityMs, nowMs, idle }) {
  if (!awake) return 0;
  return Math.max(0, idle - (nowMs - lastActivityMs));
}
