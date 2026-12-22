/**
 * Muntrume Motorsport · Newsletter module (D1 + HTTP endpoints + Email builder + Discord /newsletter).
 *
 * - 0 extra bindings in muntru-bot.wrangler.jsonc (reuses existing D1 binding & secrets).
 * - Never logs raw email addresses.
 * - All Discord responses use `flags: 64` (EPHEMERAL) so emails are never exposed publicly.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 5;

const ipHits = new Map();

export function isValidEmail(email) {
  const s = String(email ?? "").trim();
  return s.length >= 5 && s.length <= 254 && EMAIL_RE.test(s);
}

export function normalizeEmail(email) {
  return String(email ?? "").trim().toLowerCase();
}

export function generateUnsubscribeToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function checkRateLimit(key, { nowMs = Date.now(), max = RATE_LIMIT_MAX, windowMs = RATE_LIMIT_WINDOW_MS } = {}) {
  const id = String(key || "global");
  const entry = ipHits.get(id);
  if (!entry || nowMs - entry.start > windowMs) {
    ipHits.set(id, { start: nowMs, count: 1 });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count += 1;
  return true;
}

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/**
 * POST /api/newsletter/subscribe
 */
export async function handleNewsletterSubscribe(request, { db, now = () => new Date() } = {}) {
  if (!db) return jsonResponse({ ok: false, error: "storage_unavailable" }, 503);

  const clientKey = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "anon";
  if (!checkRateLimit(clientKey, { nowMs: now().getTime() })) {
    return jsonResponse({ ok: false, error: "rate_limited" }, 429);
  }

  let payload = {};
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "invalid_json" }, 400);
  }

  const email = normalizeEmail(payload?.email);
  if (!isValidEmail(email)) {
    return jsonResponse({ ok: false, error: "invalid_email" }, 400);
  }
  if (payload?.consent === false) {
    return jsonResponse({ ok: false, error: "consent_required" }, 400);
  }

  const source = payload?.source === "discord" ? "discord" : "web";
  const discordUserId = payload?.discord_user_id ? String(payload.discord_user_id).trim() : null;
  const isoNow = now().toISOString();

  const existing = await db
    .prepare("SELECT email, status, unsubscribe_token FROM newsletter_subscribers WHERE email = ?1")
    .bind(email)
    .first();

  if (existing && existing.status === "active") {
    return jsonResponse({ ok: true, status: "already_subscribed" }, 200);
  }

  if (existing) {
    await db
      .prepare(
        "UPDATE newsletter_subscribers SET status = 'active', source = ?2, discord_user_id = COALESCE(?3, discord_user_id), updated_at = ?4 WHERE email = ?1"
      )
      .bind(email, source, discordUserId, isoNow)
      .run();
    return jsonResponse({ ok: true, status: "resubscribed" }, 200);
  }

  const token = generateUnsubscribeToken();
  await db
    .prepare(
      "INSERT INTO newsletter_subscribers (email, status, source, discord_user_id, unsubscribe_token, created_at, updated_at) VALUES (?1, 'active', ?2, ?3, ?4, ?5, ?5)"
    )
    .bind(email, source, discordUserId, token, isoNow)
    .run();

  return jsonResponse({ ok: true, status: "subscribed" }, 201);
}

/**
 * GET /api/newsletter/unsubscribe?token=...
 */
export async function handleNewsletterUnsubscribe(request, { db, now = () => new Date() } = {}) {
  if (!db) return jsonResponse({ ok: false, error: "storage_unavailable" }, 503);
  const url = new URL(request.url);
  const token = String(url.searchParams.get("token") || "").trim();
  if (!token || token.length < 16) {
    return jsonResponse({ ok: false, error: "invalid_token" }, 400);
  }

  const isoNow = now().toISOString();
  const res = await db
    .prepare("UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ?2 WHERE unsubscribe_token = ?1")
    .bind(token, isoNow)
    .run();

  const changed = Number(res?.meta?.changes ?? res?.changes ?? 0);
  if (changed === 0) {
    return jsonResponse({ ok: false, error: "token_not_found" }, 404);
  }
  return jsonResponse({ ok: true, status: "unsubscribed" }, 200);
}

/**
 * Builds HTML + plain-text email payload with List-Unsubscribe header.
 * Reuses the daily digest content without stale dispatches or logged emails.
 */
export function buildNewsletterMessage({
  subject = "Boletín · Muntrume Motorsport",
  summary = "",
  items = [],
  unsubscribeUrl = "",
  origin = "https://muntru.me",
} = {}) {
  const safeSite = String(origin).replace(/\/+$/, "");
  const cleanItems = (Array.isArray(items) ? items : []).filter((it) => it && (it.title || it.summary));

  const textLines = [subject, ""];
  if (summary) textLines.push(String(summary), "");
  for (const it of cleanItems) {
    textLines.push(`- ${it.title || "Actualización"}${it.url ? ` (${it.url})` : ""}`);
    if (it.summary) textLines.push(`  ${it.summary}`);
  }
  if (unsubscribeUrl) {
    textLines.push("", `Darse de baja en 1 clic: ${unsubscribeUrl}`);
  } else {
    textLines.push("", `Web: ${safeSite}`);
  }

  const htmlItems = cleanItems
    .map((it) => {
      const title = escapeHtml(it.title || "Actualización");
      const link = it.url ? `<a href="${escapeHtml(it.url)}">${title}</a>` : title;
      const body = it.summary ? `<p style="margin:4px 0 0;color:#cbd5e1;">${escapeHtml(it.summary)}</p>` : "";
      return `<li style="margin-bottom:12px;">${link}${body}</li>`;
    })
    .join("");

  const html = [
    `<div style="font-family:Inter,Arial,sans-serif;background:#0b1020;color:#f8fafc;padding:24px;">`,
    `<h2 style="margin:0 0 12px;">${escapeHtml(subject)}</h2>`,
    summary ? `<p style="color:#e2e8f0;">${escapeHtml(summary)}</p>` : "",
    htmlItems ? `<ul style="padding-left:18px;">${htmlItems}</ul>` : "",
    unsubscribeUrl
      ? `<p style="margin-top:24px;font-size:12px;color:#94a3b8;">¿No quieres recibir más correos? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#60a5fa;">Darse de baja en 1 clic</a>.</p>`
      : "",
    `</div>`,
  ].join("");

  const headers = {};
  if (unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${unsubscribeUrl}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }

  return {
    subject: String(subject),
    text: textLines.join("\n"),
    html,
    headers,
  };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Discord slash command definition for `/newsletter`.
 */
export const NEWSLETTER_COMMAND = {
  name: "newsletter",
  description: "Gestiona tu suscripción al boletín de Muntrume Motorsport (privado).",
  options: [
    {
      type: 1,
      name: "subscribe",
      description: "Suscríbete por correo al boletín (respuesta privada).",
      options: [
        {
          type: 3,
          name: "email",
          description: "Tu correo electrónico",
          required: true,
        },
      ],
    },
    {
      type: 1,
      name: "unsubscribe",
      description: "Date de baja del boletín (respuesta privada).",
    },
    {
      type: 1,
      name: "status",
      description: "Comprueba tu estado de suscripción (respuesta privada).",
    },
  ],
};

/**
 * Ephemeral (`flags: 64`) Discord handler for `/newsletter`.
 * Never echoes raw email addresses to public channels or logs.
 */
export async function handleNewsletterInteraction(interaction, { db, now = () => new Date() } = {}) {
  if (!interaction || interaction.type !== 2 || interaction?.data?.name !== "newsletter") {
    return null;
  }

  const ephemeral = (content) => ({
    response: { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } },
  });

  if (!db) {
    return ephemeral("El servicio de newsletter no está disponible ahora mismo.");
  }

  const sub = interaction.data?.options?.[0];
  const subName = sub?.name || "";
  const userId = String(interaction.member?.user?.id || interaction.user?.id || "").trim();
  const isoNow = now().toISOString();

  if (subName === "subscribe") {
    const emailOpt = (sub.options || []).find((o) => o.name === "email");
    const email = normalizeEmail(emailOpt?.value);
    if (!isValidEmail(email)) {
      return ephemeral("Por favor introduce un correo electrónico válido.");
    }

    const existing = await db
      .prepare("SELECT status FROM newsletter_subscribers WHERE email = ?1")
      .bind(email)
      .first();

    if (existing && existing.status === "active") {
      return ephemeral("Ya estabas suscrito al boletín de Muntrume Motorsport.");
    }

    if (existing) {
      await db
        .prepare("UPDATE newsletter_subscribers SET status = 'active', source = 'discord', discord_user_id = ?2, updated_at = ?3 WHERE email = ?1")
        .bind(email, userId || null, isoNow)
        .run();
      return ephemeral("Suscripción reactivada correctamente. Recibirás el próximo boletín.");
    }

    const token = generateUnsubscribeToken();
    await db
      .prepare(
        "INSERT INTO newsletter_subscribers (email, status, source, discord_user_id, unsubscribe_token, created_at, updated_at) VALUES (?1, 'active', 'discord', ?2, ?3, ?4, ?4)"
      )
      .bind(email, userId || null, token, isoNow)
      .run();
    return ephemeral("Suscripción completada. Puedes darte de baja cuando quieras con `/newsletter unsubscribe`.");
  }

  if (subName === "unsubscribe") {
    if (!userId) return ephemeral("No pude identificar tu usuario de Discord.");
    const res = await db
      .prepare("UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ?2 WHERE discord_user_id = ?1 AND status != 'unsubscribed'")
      .bind(userId, isoNow)
      .run();
    const changed = Number(res?.meta?.changes ?? res?.changes ?? 0);
    return ephemeral(
      changed > 0
        ? "Te has dado de baja del boletín de Muntrume Motorsport."
        : "No tienes ninguna suscripción activa vinculada a tu cuenta de Discord."
    );
  }

  if (subName === "status") {
    if (!userId) return ephemeral("No pude identificar tu usuario de Discord.");
    const row = await db
      .prepare("SELECT status FROM newsletter_subscribers WHERE discord_user_id = ?1 ORDER BY updated_at DESC LIMIT 1")
      .bind(userId)
      .first();
    if (!row) return ephemeral("Estado: no suscrito.");
    return ephemeral(`Estado de tu suscripción: **${row.status}**.`);
  }

  return ephemeral("Usa `/newsletter subscribe`, `/newsletter unsubscribe` o `/newsletter status`.");
}

/**
 * Deterministic lightweight ETag (FNV-1a) for aggregate JSON reads.
 */
export function computeEtag(body) {
  const str = typeof body === "string" ? body : JSON.stringify(body ?? {});
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `"${(h >>> 0).toString(16).padStart(8, "0")}-${str.length}"`;
}

/**
 * Returns 304 Not Modified when If-None-Match matches the payload ETag.
 */
export function jsonWithEtag(request, payload, { maxAge = 60, swr = 300 } = {}) {
  const body = JSON.stringify(payload);
  const etag = computeEtag(body);
  const cacheControl = `public, s-maxage=${Math.max(0, Number(maxAge) || 0)}, stale-while-revalidate=${Math.max(0, Number(swr) || 0)}`;
  const ifNoneMatch = request?.headers?.get?.("if-none-match") || "";
  if (ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": cacheControl },
    });
  }
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ETag: etag,
      "Cache-Control": cacheControl,
    },
  });
}

/**
 * Sends a newsletter message in bounded batches with 429/5xx retry.
 * Never returns or logs raw email addresses.
 */
export async function sendNewsletterBatch(
  subscribers = [],
  message = {},
  { sendFn, batchSize = 25, maxRetries = 2, dryRun = false } = {},
) {
  const active = (Array.isArray(subscribers) ? subscribers : [])
    .filter((s) => s && s.status === "active" && isValidEmail(s.email))
    .slice(0, Math.max(1, Number(batchSize) || 25));

  if (dryRun) {
    return { dryRun: true, targeted: active.length, sent: 0, failed: 0, lastError: null };
  }
  if (typeof sendFn !== "function") {
    throw new Error("sendFn is required when dryRun is false");
  }

  let sent = 0;
  let failed = 0;
  let lastError = null;

  for (const sub of active) {
    let ok = false;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const res = await sendFn(sub, message);
      const status = Number(res?.status ?? (res?.ok ? 200 : 500));
      if (res?.ok || (status >= 200 && status < 300)) {
        ok = true;
        break;
      }
      if (status !== 429 && status < 500) {
        lastError = `http_${status}`;
        break;
      }
      lastError = `http_${status}`;
    }
    if (ok) sent += 1;
    else failed += 1;
  }

  return { dryRun: false, targeted: active.length, sent, failed, lastError };
}
