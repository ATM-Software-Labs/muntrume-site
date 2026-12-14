/**
 * Active-window scheduler for Muntru Bot (`09:00–23:00 Europe/Madrid` active, `23:00–09:00` sleep).
 * Saves Durable Object WebSocket & alarm quota overnight while keeping HTTP `/interactions` and `/panel`
 * responsive on demand at all hours (0 D1 reads).
 */

export const DEFAULT_ACTIVE_START_HOUR = 9;
export const DEFAULT_ACTIVE_END_HOUR = 23;
export const DEFAULT_ACTIVE_TZ = "Europe/Madrid";

function parseHour(val, fallback) {
  const n = Number(val);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

export function resolveActiveWindowConfig(env = {}, override = null) {
  const ov = override && typeof override === "object" ? override : {};
  const ew = env.BOT_ACTIVE_WINDOW && typeof env.BOT_ACTIVE_WINDOW === "object" ? env.BOT_ACTIVE_WINDOW : {};
  return {
    startHour: parseHour(ov.startHour ?? ew.startHour ?? env.BOT_ACTIVE_START_HOUR, DEFAULT_ACTIVE_START_HOUR),
    endHour: parseHour(ov.endHour ?? ew.endHour ?? env.BOT_ACTIVE_END_HOUR, DEFAULT_ACTIVE_END_HOUR),
    timeZone: String(ov.timeZone || ew.timeZone || env.BOT_ACTIVE_TZ || DEFAULT_ACTIVE_TZ).trim() || DEFAULT_ACTIVE_TZ,
  };
}

export function getLocalHourMinute(now = new Date(), timeZone = DEFAULT_ACTIVE_TZ) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    return { hour: h, minute: m };
  } catch {
    const d = now instanceof Date ? now : new Date(now);
    return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }
}

/**
 * Evaluates whether `now` is inside the active window (default `09:00–23:00 Europe/Madrid`),
 * and calculates `msUntilNextActive` for the DO alarm when sleeping (`23:00–09:00`).
 */
export function getActiveWindowStatus({ now = new Date(), env = {}, override = null } = {}) {
  const cfg = resolveActiveWindowConfig(env, override);
  const { hour, minute } = getLocalHourMinute(now, cfg.timeZone);
  const isActive = cfg.startHour < cfg.endHour
    ? (hour >= cfg.startHour && hour < cfg.endHour)
    : (hour >= cfg.startHour || hour < cfg.endHour);

  let msUntilNextActive = 0;
  if (!isActive) {
    let minsUntil = (cfg.startHour - hour) * 60 - minute;
    if (minsUntil <= 0) minsUntil += 24 * 60;
    msUntilNextActive = Math.max(60_000, minsUntil * 60_000);
  }

  return {
    ...cfg,
    localHour: hour,
    localMinute: minute,
    localTime: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    isActive,
    mode: isActive ? "active" : "sleep",
    msUntilNextActive,
  };
}
