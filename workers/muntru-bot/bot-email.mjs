/**
 * Muntru Bot · Inbound Email Worker (`bot@muntru.me`) with ES/EN/CA auto-reply via Brevo/Resend
 * and automatic `protest@iracing.com` routing to private Discord admin channel (0 Cloudflare D1 reads).
 */
import { detectChatLang } from "./teammate.mjs";
import { parseIracingProtestEmail } from "./iracing-protest.mjs";

const BLOCKED_SENDER_RE =
  /(?:\b(?:no-?reply|donotreply|do-not-reply|mailer-daemon|postmaster|bounce|auto-?reply|notifications?)\b|protest@iracing\.com|@muntru\.me\b)/i;

function getHeader(headers, name) {
  if (!headers) return "";
  if (typeof headers.get === "function") return String(headers.get(name) || "");
  const low = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (String(k).toLowerCase() === low) return String(v || "");
  }
  return "";
}

export function extractEmailAddress(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/<([^>\s]+@[^>\s]+)>/);
  if (m) return m[1].trim().toLowerCase();
  const m2 = s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  return m2 ? m2[0].trim().toLowerCase() : "";
}

/**
 * Strict anti-loop & anti-spam guard for automated email replies.
 */
export function isLoopOrAutomatedEmail({ from = "", headers = null } = {}) {
  const sender = extractEmailAddress(from) || String(from || "").toLowerCase();
  if (!sender || BLOCKED_SENDER_RE.test(sender)) {
    return { blocked: true, reason: "blocked_sender" };
  }

  const autoSubmitted = getHeader(headers, "auto-submitted").trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") {
    return { blocked: true, reason: "auto_submitted_header" };
  }

  const xAutoSuppress = getHeader(headers, "x-auto-response-suppress").trim();
  if (xAutoSuppress) {
    return { blocked: true, reason: "auto_response_suppress_header" };
  }

  const precedence = getHeader(headers, "precedence").trim().toLowerCase();
  if (/\b(bulk|list|junk|auto_reply|autoreply)\b/.test(precedence)) {
    return { blocked: true, reason: "precedence_bulk_or_list" };
  }

  if (getHeader(headers, "list-id").trim() || getHeader(headers, "list-unsubscribe").trim()) {
    return { blocked: true, reason: "mailing_list_header" };
  }

  return { blocked: false, reason: null };
}

/**
 * Extracts readable plain text from a raw RFC-5322 email payload.
 */
export function extractPlainEmailBody(rawEmail) {
  const raw = String(rawEmail || "");
  const splitIdx = raw.search(/\r?\n\r?\n/);
  const body = splitIdx >= 0 ? raw.slice(splitIdx).trim() : raw.trim();
  // If multipart, prefer text/plain part if present
  const plainPart = body.match(/Content-Type:\s*text\/plain[^\r\n]*[\s\S]*?\r?\n\r?\n([\s\S]*?)(?:\r?\n--|$)/i);
  const picked = (plainPart ? plainPart[1] : body)
    .replace(/=\r?\n/g, "")
    .replace(/=3D/gi, "=")
    .replace(/=20/g, " ");
  return picked
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/**
 * Generates a concise, plain-text, high-deliverability reply in ES, EN, or CA.
 */
export function buildBotEmailReply({ subject = "", text = "", origin = "https://muntru.me" } = {}) {
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const combined = `${subject} ${text}`.trim();
  const lang = detectChatLang(combined, "es");
  const cleanSubject = String(subject || "").replace(/^re:\s*/i, "").trim();
  const replySubject = cleanSubject ? `Re: ${cleanSubject}` : "Muntrume Motorsport";

  const isSetup = /\b(setup|setups|\.sto|garage\s*61|g61)\b/i.test(combined);
  const isBop = /\b(bop|tiempos?|temps|lap\s*times?|gt3|gtp|gt4)\b/i.test(combined);

  let body;
  if (lang === "en") {
    if (isSetup) {
      body = `Thanks for reaching out to Muntrume Motorsport.\n\nYou can browse our 2027 Season 1 road setups and Garage 61 sync guide at ${base}/setups/.\n\nIf you need a specific car or track, reply here or ping us in Discord.\n\nMuntru Bot · Muntrume Motorsport`;
    } else if (isBop) {
      body = `Thanks for writing to Muntrume Motorsport.\n\nOur live 2027 Season 1 multiclass BoP tables (GT3, GTP, GT4) are updated at ${base}/bop/.\n\nLet us know if you need anything else.\n\nMuntru Bot · Muntrume Motorsport`;
    } else {
      body = `Thanks for contacting Muntrume Motorsport.\n\nWe received your message at bot@muntru.me. For setups, live BoP, or the 2027 Season 1 calendar, visit ${base}/ or reply with any details and the team will follow up.\n\nMuntru Bot · Muntrume Motorsport`;
    }
  } else if (lang === "ca") {
    if (isSetup) {
      body = `Gràcies per escriure a Muntrume Motorsport.\n\nPots consultar els setups de 2027 Season 1 i la sincronització amb Garage 61 a ${base}/setups/.\n\nSi necessites un cotxe o circuit concret, respon aquest correu o escriu-nos a Discord.\n\nMuntru Bot · Muntrume Motorsport`;
    } else if (isBop) {
      body = `Gràcies per contactar amb Muntrume Motorsport.\n\nTens les taules de BoP actualitzades de 2027 Season 1 (GT3, GTP, GT4) a ${base}/bop/.\n\nSi necessites res més, respon-nos aquí.\n\nMuntru Bot · Muntrume Motorsport`;
    } else {
      body = `Gràcies per contactar amb Muntrume Motorsport.\n\nHem rebut el teu missatge a bot@muntru.me. Pots revisar setups, BoP i calendari 2027 Season 1 a ${base}/ o respondre amb més detalls per a l'equip.\n\nMuntru Bot · Muntrume Motorsport`;
    }
  } else {
    if (isSetup) {
      body = `Gracias por escribir a Muntrume Motorsport.\n\nPuedes consultar los setups de 2027 Season 1 y la guía de sincronización con Garage 61 en ${base}/setups/.\n\nSi buscas un coche o circuito concreto, responde a este correo o escríbenos en Discord.\n\nMuntru Bot · Muntrume Motorsport`;
    } else if (isBop) {
      body = `Gracias por contactar con Muntrume Motorsport.\n\nTienes las tablas actualizadas del BoP de 2027 Season 1 (GT3, GTP, GT4) en ${base}/bop/.\n\nSi necesitas algo más, responde por aquí.\n\nMuntru Bot · Muntrume Motorsport`;
    } else {
      body = `Gracias por contactar con Muntrume Motorsport.\n\nHemos recibido tu mensaje en bot@muntru.me. Puedes revisar setups, BoP y calendario de 2027 Season 1 en ${base}/ o responder con más detalle para que el equipo te atienda.\n\nMuntru Bot · Muntrume Motorsport`;
    }
  }

  return { lang, subject: replySubject, text: body };
}

function parseFromIdentity(rawFrom) {
  const s = String(rawFrom || "Muntru Bot <bot@muntru.me>").trim();
  const m = s.match(/^([^<]+)<([^>\s]+@[^>\s]+)>$/);
  if (m) return { name: m[1].trim(), email: m[2].trim() };
  return { name: "Muntru Bot", email: extractEmailAddress(s) || "bot@muntru.me" };
}

/**
 * Sends a plain-text email via Resend or Brevo using Worker secrets only (0 D1 reads).
 */
export async function sendOutboundEmail({
  to,
  subject,
  text,
  inReplyTo = "",
  env = {},
  fetchImpl = fetch,
}) {
  const fromRaw = String(env.BOT_EMAIL_FROM || "Muntru Bot <bot@muntru.me>").trim();
  const preferred = String(env.BOT_EMAIL_PROVIDER || "").trim().toLowerCase();
  const resendKey = String(env.RESEND_API_KEY || "").trim();
  const brevoKey = String(env.BREVO_API_KEY || "").trim();

  const provider =
    preferred === "resend" && resendKey ? "resend"
      : preferred === "brevo" && brevoKey ? "brevo"
      : resendKey ? "resend"
      : brevoKey ? "brevo"
      : null;

  if (!provider) {
    return { ok: false, skipped: true, reason: "email_provider_not_configured", d1Reads: 0 };
  }

  if (provider === "resend") {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromRaw,
        to: [to],
        subject,
        text,
        headers: {
          "Auto-Submitted": "auto-replied",
          ...(inReplyTo ? { "In-Reply-To": inReplyTo, References: inReplyTo } : {}),
        },
      }),
    });
    return { ok: Boolean(res?.ok), provider: "resend", status: res?.status || 0, d1Reads: 0 };
  }

  // Brevo transactional API
  const sender = parseFromIdentity(fromRaw);
  const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": brevoKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      textContent: text,
      headers: {
        "Auto-Submitted": "auto-replied",
        ...(inReplyTo ? { "In-Reply-To": inReplyTo, References: inReplyTo } : {}),
      },
    }),
  });
  return { ok: Boolean(res?.ok), provider: "brevo", status: res?.status || 0, d1Reads: 0 };
}

/**
 * Main entrypoint for Cloudflare Email Worker (`bot@muntru.me`).
 * 1) Routes `protest@iracing.com` to private Discord channel without replying to iRacing.
 * 2) Enforces strict anti-loop & anti-spam rules.
 * 3) Sends natural ES/EN/CA plain-text reply via Resend/Brevo.
 */
export async function handleIncomingBotEmail({
  from = "",
  to = "",
  subject = "",
  rawText = "",
  headers = null,
  env = {},
  publishProtest = null,
  fetchImpl = fetch,
  dryRun = false,
} = {}) {
  const body = extractPlainEmailBody(rawText);

  // 1) iRacing protest emails (direct from protest@iracing.com OR manually forwarded from personal Gmail)
  //    -> route ONLY to private Discord channel and NEVER send an email auto-reply
  const protestCheck = parseIracingProtestEmail({ from, subject, text: body, rawText });
  if (protestCheck.valid) {
    const protestResult = publishProtest
      ? await publishProtest({ from, subject, text: body, rawText, dryRun })
      : { ok: false, skipped: true, reason: "no_protest_handler" };
    return {
      ok: Boolean(protestResult?.ok),
      routed: "iracing_protest",
      forwarded: Boolean(protestCheck.forwarded),
      replied: false,
      protestResult,
      d1Reads: 0,
    };
  }

  // 2) Anti-loop & anti-spam guard
  const guard = isLoopOrAutomatedEmail({ from, headers });
  if (guard.blocked) {
    return { ok: true, skipped: true, replied: false, reason: guard.reason, d1Reads: 0 };
  }

  // 3) Multilingual ES / EN / CA reply from bot@muntru.me
  const recipient = extractEmailAddress(from);
  const reply = buildBotEmailReply({
    subject,
    text: body,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
  });

  if (dryRun) {
    return { ok: true, dryRun: true, to: recipient, reply, d1Reads: 0 };
  }

  const inReplyTo = getHeader(headers, "message-id").trim();
  const sent = await sendOutboundEmail({
    to: recipient,
    subject: reply.subject,
    text: reply.text,
    inReplyTo,
    env,
    fetchImpl,
  });

  return {
    ok: sent.ok,
    replied: sent.ok,
    to: recipient,
    lang: reply.lang,
    provider: sent.provider || null,
    status: sent.status || 0,
    reason: sent.reason || null,
    d1Reads: 0,
  };
}
