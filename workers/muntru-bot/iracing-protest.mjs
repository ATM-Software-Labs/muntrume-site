/**
 * Muntru Bot · iRacing Protest Resolution Parser & Secure Private Discord Publisher (0 Cloudflare D1 reads).
 *
 * Accepts emails from `protest@iracing.com` via:
 *   1) Authenticated webhook `POST /api/webhooks/iracing-protest` (Gmail Apps Script / filter)
 *   2) Cloudflare Email Worker `email(message, env)` handler (Email Routing)
 *
 * Strictly posts ONLY to a configured private/admin channel (`PROTEST_CHANNEL_ID`, or private `#bot-log` fallback),
 * NEVER to `#general` or public community/automated channels, and strips all private URLs/emails/tokens.
 */
import { isGeneralChannel, CHANNEL_ROUTES, sanitizeBotText } from "./channel-policy.mjs";

const PUBLIC_OR_BLOCKED_CHANNELS = new Set([
  CHANNEL_ROUTES.general,
  CHANNEL_ROUTES.setups,
  CHANNEL_ROUTES.series,
  CHANNEL_ROUTES.raceForum,
  "1188239583478022167", // #general
  "1302272941643272243", // #laps
  "1581819115767599194", // #bop-laps
  "1581819526381834424", // #live-timing
  "1218987338600939590", // #setups
]);

const PRIVATE_FALLBACK_CHANNEL = CHANNEL_ROUTES.logs || "1581462727489232987";

function stripHtml(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function scrubSensitive(text) {
  return String(text || "")
    .replace(/https?:\/\/[^\s)>\]]+/gi, "")
    .replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function constantTimeEqual(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (!sa || !sb || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyProtestWebhookAuth(request, env = {}) {
  const secret = String(env.PROTEST_WEBHOOK_SECRET || "").trim();
  if (!secret) return { ok: false, status: 503, error: "protest_webhook_not_configured" };
  const headerSecret = request.headers.get("X-Protest-Secret") || "";
  const authHeader = request.headers.get("Authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const provided = headerSecret.trim() || bearer;
  if (!provided || !constantTimeEqual(provided, secret)) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  return { ok: true, status: 200 };
}

export function resolvePrivateProtestChannel(env = {}, explicitChannelId = "") {
  const candidate = String(explicitChannelId || env.PROTEST_CHANNEL_ID || env.DISCORD_PROTEST_CHANNEL_ID || PRIVATE_FALLBACK_CHANNEL).trim();
  if (!candidate) return { ok: false, error: "missing_channel_id" };
  if (isGeneralChannel(candidate, env) || PUBLIC_OR_BLOCKED_CHANNELS.has(candidate)) {
    return { ok: false, error: "public_channel_blocked", channelId: candidate };
  }
  return { ok: true, channelId: candidate };
}

function matchField(body, patterns) {
  for (const re of patterns) {
    const m = body.match(re);
    if (m && m[1]) {
      const cleaned = scrubSensitive(m[1]).replace(/^[\s:\-–]+|[\s.,;]+$/g, "");
      if (cleaned) return cleaned;
    }
  }
  return "";
}

function detectResolution(body) {
  const low = String(body || "").toLowerCase();
  if (/member under protest has been notified of the outcome|we have reviewed your protest and notified|action has been taken|has been notified of the outcome/i.test(low)) {
    return "Protesta aceptada · Piloto notificado de la resolución";
  }
  if (/not find sufficient evidence|does not appear to be intentional|racing incident|no further action|insufficient evidence/i.test(low)) {
    return "Sin sanción · Incidente de carrera / evidencia insuficiente";
  }
  if (/under review|received your protest|being reviewed/i.test(low)) {
    return "En revisión por iRacing Stewards";
  }
  const explicit = matchField(body, [
    /(?:resolution|outcome|decision|resoluci[oó]n)\s*:\s*([^\n\r]+)/i,
  ]);
  return explicit ? explicit.slice(0, 180) : "Resolución recibida de iRacing Stewards";
}

export function parseIracingProtestEmail({ from = "", subject = "", text = "", html = "", rawText = "" } = {}) {
  const rawBody = String(text || "").trim() || stripHtml(html);
  const full = `${subject}\n${rawBody}\n${String(rawText || "")}`;
  const hasTicketAndSession =
    /\b(?:ticket\s*(?:number|#|id)|protest\s*(?:number|#|id))\s*[:#]?\s*[A-Z0-9-]{4,32}/i.test(full) &&
    /\b(?:subsession\s*id|session\s*id)\s*[:#]?\s*\d{5,15}/i.test(full);
  const isFromIracing =
    /protest@iracing\.com/i.test(String(from || "")) ||
    /protest@iracing\.com/i.test(full) ||
    hasTicketAndSession ||
    (/\biracing\b/i.test(full) && /\b(protest|sporting\s+code|ticket\s*(?:number|#)|subsession|session\s*id)\b/i.test(full));

  if (!isFromIracing) {
    return { valid: false, reason: "not_iracing_protest_email" };
  }

  const forwarded = !/protest@iracing\.com/i.test(String(from || ""));

  const ticketNumber =
    matchField(full, [
      /(?:ticket\s*(?:number|#|id)|protest\s*(?:number|#|id)|case\s*(?:number|#))\s*[:#]?\s*([A-Z0-9-]{4,32})/i,
      /\[#?(\d{5,12})\]/,
    ]) || "Sin especificar";

  const sessionId =
    matchField(full, [
      /(?:subsession\s*id|session\s*id)\s*[:#]?\s*(\d{5,15})/i,
    ]) || "Sin especificar";

  const sessionDate =
    matchField(full, [
      /(?:session\s*date|event\s*date|race\s*date|fecha\s*(?:de\s*)?sesi[oó]n)\s*:\s*([^\n\r]+)/i,
      /\b(\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2}(?::\d{2})?(?:\s*UTC)?)?)\b/,
    ]) || "Sin especificar";

  const reportedDriver =
    matchField(full, [
      /(?:driver\s*protested|reported\s*driver|member\s*protested|protested\s*driver|piloto\s*reportado|against)\s*:\s*([^\n\r]+)/i,
    ]) || "Sin especificar";

  const sportingCodeSection =
    matchField(full, [
      /(?:sporting\s*code\s*section|violation|section|art[ií]culo)\s*:\s*([^\n\r]+)/i,
      /\b((?:2|6|7|8)\.\d+(?:\.\d+)*\s*[-–]\s*[^\n\r]{3,80})/i,
    ]) || "Sin especificar";

  const resolution = detectResolution(rawBody);
  const dedupeKey =
    ticketNumber !== "Sin especificar"
      ? `ticket:${ticketNumber}`
      : `session:${sessionId}:${reportedDriver.toLowerCase()}`;

  return {
    valid: true,
    forwarded,
    ticketNumber,
    sessionId,
    sessionDate,
    reportedDriver,
    sportingCodeSection,
    resolution,
    dedupeKey,
  };
}

export function formatProtestDiscordMarkdown(parsed) {
  const lines = [
    "**Resolución de Protesta iRacing**",
    `• **Ticket:** \`${parsed.ticketNumber}\``,
    `• **Session ID:** \`${parsed.sessionId}\``,
    `• **Fecha de sesión:** ${parsed.sessionDate}`,
    `• **Piloto reportado:** ${parsed.reportedDriver}`,
    `• **Sporting Code:** ${parsed.sportingCodeSection}`,
    `• **Resolución:** ${parsed.resolution}`,
  ];
  return sanitizeBotText(lines.join("\n"));
}

export async function processIracingProtest({ payload = {}, env = {}, api, store = null, dryRun = false } = {}) {
  const parsed = parseIracingProtestEmail(payload);
  if (!parsed.valid) {
    return { ok: false, skipped: true, reason: parsed.reason || "invalid_email", d1Reads: 0 };
  }

  const ch = resolvePrivateProtestChannel(env, payload.channelId || "");
  if (!ch.ok) {
    return { ok: false, skipped: true, reason: ch.error, channelId: ch.channelId || null, d1Reads: 0 };
  }

  if (store) {
    const seen = (await store.get("protest_seen_keys").catch(() => null)) || [];
    if (Array.isArray(seen) && seen.includes(parsed.dedupeKey)) {
      return { ok: true, skipped: true, reason: "duplicate_ticket", dedupeKey: parsed.dedupeKey, channelId: ch.channelId, d1Reads: 0 };
    }
  }

  const content = formatProtestDiscordMarkdown(parsed);
  if (dryRun) {
    return { ok: true, dryRun: true, channelId: ch.channelId, parsed, content, d1Reads: 0 };
  }

  if (!api) {
    return { ok: false, error: "discord_api_unavailable", d1Reads: 0 };
  }

  const res = await api("POST", `/channels/${ch.channelId}/messages`, {
    content,
    flags: 4, // SUPPRESS_EMBEDS so no accidental link previews
    allowed_mentions: { parse: [] },
  });

  if (!res?.ok) {
    return { ok: false, error: "discord_post_failed", status: res?.status || 0, channelId: ch.channelId, d1Reads: 0 };
  }

  if (store) {
    const prev = (await store.get("protest_seen_keys").catch(() => null)) || [];
    const next = [parsed.dedupeKey, ...(Array.isArray(prev) ? prev.filter((k) => k !== parsed.dedupeKey) : [])].slice(0, 200);
    await store.put("protest_seen_keys", next).catch(() => {});
  }

  return {
    ok: true,
    published: true,
    channelId: ch.channelId,
    messageId: res.data?.id || null,
    parsed,
    d1Reads: 0,
  };
}
