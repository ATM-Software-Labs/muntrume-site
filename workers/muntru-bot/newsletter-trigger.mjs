/**
 * Muntrume Motorsport · Daily 10:00 Europe/Madrid newsletter trigger (0 D1 reads).
 *
 * Called from the Gateway Durable Object alarm (same mechanism as the 21:00 owner digest). At 10:00 Madrid it POSTs
 * https://api.muntru.me/v1/internal/newsletter-daily with X-Internal-Secret: env.NEWSLETTER_CRON_SECRET, at most once
 * per Madrid day (dedupe key "newsletter_trigger_v1" in DO storage). Failures are logged and the last result is kept
 * for the owner digest. Kill switch: NEWSLETTER_TRIGGER_ENABLED (runs unless "0").
 */
import { madridHour, madridDate } from "./owner-digest.mjs";

export const NEWSLETTER_TRIGGER_KEY = "newsletter_trigger_v1";
export const NEWSLETTER_URL = "https://api.muntru.me/v1/internal/newsletter-daily";
export const NEWSLETTER_HOUR_MADRID = 10;
export const NEWSLETTER_MAX_ATTEMPTS = 3;
const RETRY_GAP_MS = 5 * 60_000;

export async function maybeTriggerNewsletter({ env = {}, store, fetchFn = (...a) => fetch(...a), now = () => Date.now(), log = () => {} } = {}) {
  if (env.NEWSLETTER_TRIGGER_ENABLED === "0") return { action: "skip", reason: "disabled" };
  const t = now();
  if (madridHour(t) < NEWSLETTER_HOUR_MADRID) return { action: "skip", reason: "not_time" }; // at/after 10:00 Madrid, allows same-day catch-up (dedupe by day)
  const day = madridDate(t);
  const prev = (store && (await store.get(NEWSLETTER_TRIGGER_KEY).catch(() => null))) || null;
  const same = prev && prev.day === day ? prev : null;
  if (same && same.ok) return { action: "skip", reason: "already_done_today" };
  if (same && (same.attempts || 0) >= NEWSLETTER_MAX_ATTEMPTS) return { action: "skip", reason: "max_attempts" };
  if (same && same.lastAttemptAt && t - same.lastAttemptAt < RETRY_GAP_MS) return { action: "skip", reason: "retry_gap" };
  const attempts = ((same && same.attempts) || 0) + 1;
  const secret = String(env.NEWSLETTER_CRON_SECRET || "");
  let ok = false, status = 0, error = null;
  if (!secret) {
    error = "missing_secret";
  } else {
    try {
      const res = await fetchFn(NEWSLETTER_URL, {
        method: "POST",
        headers: { "X-Internal-Secret": secret, "Content-Type": "application/json" },
        body: JSON.stringify({ source: "muntru-bot", day }),
      });
      status = res.status;
      ok = res.ok;
      if (!ok) error = "http_" + status;
    } catch (e) {
      error = "fetch_failed:" + String((e && e.message) || e).slice(0, 80);
    }
  }
  const rec = { day, ok, status, error, attempts: secret ? attempts : 0, lastAttemptAt: t, at: new Date(t).toISOString() };
  if (!secret) rec.attempts = NEWSLETTER_MAX_ATTEMPTS; // don't hammer: retry next day once the secret exists
  if (store) await store.put(NEWSLETTER_TRIGGER_KEY, rec).catch(() => {});
  log(ok ? { msg: "newsletter_trigger_ok", day, status } : { msg: "newsletter_trigger_failed", day, status, error, attempts: rec.attempts });
  return { action: ok ? "triggered" : "failed", ...rec };
}

export async function newsletterTriggerStatus(store) {
  return (store && (await store.get(NEWSLETTER_TRIGGER_KEY).catch(() => null))) || null;
}

export function formatNewsletterResult(rec) {
  if (!rec) return "sin ejecuciones todavía";
  const when = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(rec.at));
  return rec.ok
    ? "OK · " + when + " (Madrid) · HTTP " + rec.status
    : "falló · " + when + " (Madrid) · " + (rec.error || "error") + (rec.attempts ? " · intentos " + rec.attempts : "");
}
