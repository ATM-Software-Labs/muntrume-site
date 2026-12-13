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
 *  - Never mints invites for public form posts: signed invites (mmt2, see src/lib/invite-token.ts) are
 *    created only by the Discord bot after staff approval (scripts/discord-onboarding-bot.mjs).
 *  - POST /validate-invite verifies an mmt2 token (signature + expiry) with INVITE_SIGNING_SECRET (0 D1 reads).
 */

import { verifyInvite } from "../../src/lib/invite-token";

export interface Env {
  DISCORD_WEBHOOK_URL?: string;
  INVITE_SIGNING_SECRET?: string;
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
  // Current names (English, same as src/data/discord-channels.json)
  "welcome",
  "rules",
  "roles",
  "announcements",
  "general",
  "off-topic",
  "help",
  "clips-and-streams",
  "designs-and-liveries",
  "setups",
  "races",
  "laps",
  "free-games",
  "commands",
  "archive-strategies",
  "archive-general",
  "General",
  "Training",
  "AFK",
  // Legacy names kept so older site builds still resolve
  "-welcome",
  "announcements-and-news",
  "general-chat",
  "streams-and-videos",
  "-designs-and-liveries",
  "race-strategies",
  "car-setup",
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
      const check = await verifyInvite(String(payload.invite || ""), env.INVITE_SIGNING_SECRET || "");
      if (!check.valid) {
        const status = check.reason === "no_secret" ? 503 : 400;
        return jsonRes({ ok: false, reason: check.reason }, status, origin);
      }
      const c = check.claims;
      return jsonRes(
        { ok: true, claims: { discordId: c.discordId, dorsal: c.dorsal, role: c.role, perm: c.perm, expiresAt: new Date(c.exp * 1000).toISOString() } },
        200,
        origin
      );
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
    const canalRaw = sanitizeField(payload.canal_objetivo || "welcome", 32);

    if (piloto.length < 2) {
      return jsonRes({ ok: false, error: "invalid_pilot_name" }, 400, origin);
    }

    const categoria = ALLOWED_CATEGORIES.has(categoriaRaw) ? categoriaRaw : "Comunidad";
    const canalObjetivo = ALLOWED_CHANNELS.has(canalRaw) ? canalRaw : "welcome";

    if (!isValidWebhookUrl(env.DISCORD_WEBHOOK_URL)) {
      return jsonRes(
        { ok: false, error: "webhook_not_configured" },
        503,
        origin
      );
    }

    ipCooldowns.set(clientIp, now);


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
            { name: "Siguiente paso", value: "Aprobar con /alta en Discord (staff)", inline: false },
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
        queued: true,
        categoria,
        canal_objetivo: canalObjetivo,
      },
      200,
      origin
    );
  },
};
