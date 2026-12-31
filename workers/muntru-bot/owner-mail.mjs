/**
 * Owner email helper. Prefer a runtime send_email binding named SEND_EMAIL
 * (OWNER_MAIL is accepted as an alias). Fallback: Resend HTTP API only when
 * RESEND_API_KEY exists. Otherwise skip silently and log once.
 * Failures never throw to callers. Email bodies are not stored.
 *
 * Destination default: alberto@muntru.me (must be a verified Email Routing destination).
 * The wrangler file is shielded, so the binding is not declared in-repo; if Alberto
 * later adds it in the dashboard only, the next wrangler deploy drops it.
 */
export const DEFAULT_OWNER_EMAIL = "alberto@muntru.me";
export const DEFAULT_FROM_EMAIL = "bot@muntru.me";
export const DEFAULT_REPLY_TO = "alberto@muntru.me";

let skippedLogged = false;

export function ownerMailTo(env = {}) {
  const raw = String(env.OWNER_EMAIL_TO || DEFAULT_OWNER_EMAIL).trim().toLowerCase();
  return raw.includes("@") ? raw : DEFAULT_OWNER_EMAIL;
}

export function ownerMailFrom(env = {}) {
  return String(env.OWNER_EMAIL_FROM || DEFAULT_FROM_EMAIL).trim() || DEFAULT_FROM_EMAIL;
}

export function resolveSendEmailBinding(env = {}) {
  if (env.SEND_EMAIL && typeof env.SEND_EMAIL.send === "function") return env.SEND_EMAIL;
  if (env.OWNER_MAIL && typeof env.OWNER_MAIL.send === "function") return env.OWNER_MAIL;
  return null;
}

function simpleHtml(text) {
  const esc = String(text || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  return "<pre style=\"font-family:ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap\">" + esc + "</pre>";
}

async function sendViaBinding(binding, payload) {
  const res = await binding.send(payload);
  return { ok: true, via: "send_email", id: res && (res.messageId || res.id) || null };
}

async function sendViaResend({ env, payload, fetchFn }) {
  const key = String(env.RESEND_API_KEY || "").trim();
  if (!key) return { ok: false, reason: "no_resend" };
  const res = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: payload.from,
      to: [payload.to],
      reply_to: payload.replyTo,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    }),
  });
  if (!res || !res.ok) return { ok: false, reason: "resend_failed", status: res ? res.status : 0 };
  let id = null;
  try { const j = await res.json(); id = j && j.id ? j.id : null; } catch {}
  return { ok: true, via: "resend", id };
}

function logSkipOnce(log) {
  if (skippedLogged) return;
  skippedLogged = true;
  const line = { msg: "owner_email_skipped", reason: "no SEND_EMAIL binding and no RESEND_API_KEY" };
  if (typeof log === "function") log(line);
  else console.log(JSON.stringify(line));
}

export function resetOwnerMailSkipLog() {
  skippedLogged = false;
}

export async function sendOwnerEmail({
  env = {},
  subject,
  text,
  html = null,
  fetchFn = globalThis.fetch,
  log = null,
} = {}) {
  const body = String(text || "").trim();
  if (!body) return { ok: false, reason: "empty" };
  const payload = {
    to: ownerMailTo(env),
    from: ownerMailFrom(env),
    replyTo: DEFAULT_REPLY_TO,
    subject: String(subject || "Muntru Bot").slice(0, 120),
    text: body.slice(0, 4000),
    html: html || simpleHtml(body),
  };
  try {
    const binding = resolveSendEmailBinding(env);
    if (binding) {
      const viaBind = await sendViaBinding(binding, payload);
      if (viaBind.ok) return viaBind;
    }
    if (String(env.RESEND_API_KEY || "").trim()) {
      return await sendViaResend({ env, payload, fetchFn });
    }
    logSkipOnce(log);
    return { ok: false, reason: "no_mailer", skipped: true };
  } catch (e) {
    return { ok: false, reason: "mail_error", error: String(e && e.message ? e.message : e).slice(0, 120) };
  }
}

/** Fire-and-forget companion to a DM. Never throws. */
export async function emailOwnerSafe(opts) {
  try { return await sendOwnerEmail(opts); } catch { return { ok: false, reason: "mail_error" }; }
}
