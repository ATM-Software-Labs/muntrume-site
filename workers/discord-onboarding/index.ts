/**
 * Muntrume Motorsport · Hardened Cloudflare Worker for Discord Onboarding Webhook
 *
 * Security controls:
 *  - Reads webhook URL strictly from env.DISCORD_WEBHOOK_URL (Cloudflare Secret)
 *  - Validates webhook URL against official Discord webhook domain & path pattern
 *  - Strict CORS Origin allowlist (muntru.me, eu.muntru.me, local dev) & POST/OPTIONS only
 *  - Max body size 4 KB + strict JSON Content-Type + honeypot check
 *  - In-memory IP cooldown (20s, 0 D1 reads) with bounded map pruning
 *  - Strict allowlists for category & channel + anti-mention/markdown sanitization
 *  - Discord payload locks `allowed_mentions: { parse: [] }` (zero @everyone/@here injection)
 *  - Non-privileged expiring invite tokens (mmt1.<exp>.<nonce>[.<hmac>]) via Web Crypto HMAC-SHA256
 */

export interface Env {
  DISCORD_WEBHOOK_URL?: string;
  INVITE_SIGNING_SECRET?: string;
  PUBLIC_SITE_ORIGIN?: string;
  INVITE_TTL_SECONDS?: string;
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_ALLOWED_ORIGINS = new Set([
  "https://muntru.me",
  "https://eu.muntru.me",
  "http://localhost:4321",
  "http://127.0.0.1:4321",
]);

const ALLOWED_CATEGORIES = new Set(["GT3", "GTP", "Formula", "Endurance", "Comunidad"]);
const ALLOWED_CHANNELS = new Set([
  "-welcome",
  "rules",
  "roles",
  "announcements-and-news",
  "general-chat",
  "streams-and-videos",
  "-designs-and-liveries",
  "free-games",
  "race-strategies",
  "car-setup",
  "races",
  "laps",
  "General Voice",
  "Training Room",
  "Afk",
]);

const DISCORD_WEBHOOK_RX =
  /^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d{15,22}\/[A-Za-z0-9_-]{30,120}$/;

const MAX_BODY_BYTES = 4096;
const COOLDOWN_MS = 20_000;
const ipCooldowns = new Map<string, number>();

function pruneCooldowns(now: number) {
  if (ipCooldowns.size <= 500) return;
  for (const [ip, ts] of ipCooldowns.entries()) {
    if (now - ts > COOLDOWN_MS * 3) ipCooldowns.delete(ip);
  }
}

function getAllowedOrigins(env: Env): Set<string> {
  if (!env.ALLOWED_ORIGINS) return DEFAULT_ALLOWED_ORIGINS;
  const set = new Set(DEFAULT_ALLOWED_ORIGINS);
  for (const raw of env.ALLOWED_ORIGINS.split(",")) {
    const clean = raw.trim();
    if (clean) set.add(clean);
  }
  return set;
}

function baseHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    Vary: "Origin",
  };
  if (origin) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "600";
  }
  return h;
}

function jsonRes(body: unknown, status: number, origin: string | null, extra?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...baseHeaders(origin), ...(extra || {}) },
  });
}

function sanitizeField(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, " ")
    .replace(/@(everyone|here)/gi, "[redacted]")
    .replace(/<[@#][!&]?\d+>/g, "[mention]")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, "$1")
    .replace(/[`*_~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function isValidWebhookUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!DISCORD_WEBHOOK_RX.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" && (u.hostname === "discord.com" || u.hostname === "discordapp.com");
  } catch {
    return false;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmacSign(message: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toBase64Url(new Uint8Array(sig)).slice(0, 32);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createInviteToken(env: Env): Promise<{ token: string; expiresAt: string }> {
  const ttlSec = Math.min(604_800, Math.max(300, Number(env.INVITE_TTL_SECONDS) || 86_400));
  const expUnix = Math.floor(Date.now() / 1000) + ttlSec;
  const nonceBytes = new Uint8Array(9);
  crypto.getRandomValues(nonceBytes);
  const nonce = toBase64Url(nonceBytes);
  const base = `mmt1.${expUnix}.${nonce}`;
  const sig = env.INVITE_SIGNING_SECRET ? `.${await hmacSign(base, env.INVITE_SIGNING_SECRET)}` : "";
  return {
    token: `${base}${sig}`,
    expiresAt: new Date(expUnix * 1000).toISOString(),
  };
}

async function verifyInviteToken(token: string, env: Env): Promise<{ valid: boolean; reason?: string; expiresAt?: string }> {
  const m = String(token || "")
    .trim()
    .match(/^(mmt1\.(\d{10,13})\.([A-Za-z0-9_-]{8,32}))(?:\.([A-Za-z0-9_-]{16,64}))?$/);
  if (!m) return { valid: false, reason: "invalid_format" };
  const base = m[1];
  const expUnix = Number(m[2]);
  const sig = m[4] || "";
  if (!Number.isFinite(expUnix) || expUnix * 1000 <= Date.now()) {
    return { valid: false, reason: "expired" };
  }
  if (env.INVITE_SIGNING_SECRET) {
    const expected = await hmacSign(base, env.INVITE_SIGNING_SECRET);
    if (!sig || !timingSafeEqual(sig, expected)) {
      return { valid: false, reason: "invalid_signature" };
    }
  }
  return { valid: true, expiresAt: new Date(expUnix * 1000).toISOString() };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowedOrigins = getAllowedOrigins(env);

    if (origin && !allowedOrigins.has(origin)) {
      return jsonRes({ ok: false, error: "origin_not_allowed" }, 403, null);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: baseHeaders(origin) });
    }

    if (request.method !== "POST") {
      return jsonRes({ ok: false, error: "method_not_allowed" }, 405, origin);
    }

    const ct = (request.headers.get("Content-Type") || "").toLowerCase();
    if (!ct.includes("application/json")) {
      return jsonRes({ ok: false, error: "unsupported_media_type" }, 415, origin);
    }

    const cl = Number(request.headers.get("Content-Length") || "0");
    if (Number.isFinite(cl) && cl > MAX_BODY_BYTES) {
      return jsonRes({ ok: false, error: "payload_too_large" }, 413, origin);
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return jsonRes({ ok: false, error: "payload_too_large" }, 413, origin);
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonRes({ ok: false, error: "invalid_json" }, 400, origin);
    }

    const url = new URL(request.url);

    // Optional invite verification endpoint (0 D1 reads)
    if (url.pathname.endsWith("/validate-invite")) {
      const check = await verifyInviteToken(String(payload.invite || ""), env);
      return jsonRes({ ok: check.valid, ...check }, check.valid ? 200 : 400, origin);
    }

    // Bot honeypot check
    if (typeof payload.website === "string" && payload.website.trim().length > 0) {
      return jsonRes({ ok: true, accepted: true }, 202, origin);
    }

    // In-memory IP cooldown (0 D1 reads)
    const now = Date.now();
    pruneCooldowns(now);
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const lastTs = ipCooldowns.get(clientIp) || 0;
    if (now - lastTs < COOLDOWN_MS) {
      const retrySec = Math.ceil((COOLDOWN_MS - (now - lastTs)) / 1000);
      return jsonRes(
        { ok: false, error: "rate_limited", retry_after_seconds: retrySec },
        429,
        origin,
        { "Retry-After": String(retrySec) }
      );
    }

    const piloto = sanitizeField(payload.piloto, 48);
    const dorsal = sanitizeField(payload.dorsal || "#00", 10);
    const licenciaIrating = sanitizeField(payload.licencia_irating || "Pendiente", 40);
    const categoriaRaw = sanitizeField(payload.categoria || "Comunidad", 20);
    const canalRaw = sanitizeField(payload.canal_objetivo || "-welcome", 32);

    if (piloto.length < 2) {
      return jsonRes({ ok: false, error: "invalid_pilot_name" }, 400, origin);
    }

    const categoria = ALLOWED_CATEGORIES.has(categoriaRaw) ? categoriaRaw : "Comunidad";
    const canalObjetivo = ALLOWED_CHANNELS.has(canalRaw) ? canalRaw : "-welcome";

    if (!isValidWebhookUrl(env.DISCORD_WEBHOOK_URL)) {
      return jsonRes(
        { ok: false, error: "webhook_not_configured" },
        503,
        origin
      );
    }

    ipCooldowns.set(clientIp, now);

    const { token, expiresAt } = await createInviteToken(env);
    const siteOrigin = (env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/$/, "");
    const inviteUrl = `${siteOrigin}/discord/?invite=${encodeURIComponent(token)}`;

    const discordBody = {
      username: "Muntrume Onboarding",
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: `Solicitud de alta · ${piloto}`,
          color: 0x10b981,
          fields: [
            { name: "Piloto", value: piloto, inline: true },
            { name: "Dorsal", value: dorsal, inline: true },
            { name: "Licencia / iRating", value: licenciaIrating, inline: true },
            { name: "Categoría / Rol", value: categoria, inline: true },
            { name: "Canal objetivo", value: canalObjetivo, inline: true },
            { name: "Enlace de alta (24h)", value: inviteUrl, inline: false },
          ],
          footer: { text: "Muntrume Motorsport · Webhook seguro (0 D1)" },
          timestamp: new Date(now).toISOString(),
        },
      ],
    };

    const hookRes = await fetch(env.DISCORD_WEBHOOK_URL!.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(discordBody),
    });

    if (!hookRes.ok) {
      return jsonRes({ ok: false, error: "discord_delivery_failed" }, 502, origin);
    }

    return jsonRes(
      {
        ok: true,
        invite_url: inviteUrl,
        expires_at: expiresAt,
        categoria,
        canal_objetivo: canalObjetivo,
      },
      200,
      origin
    );
  },
};
