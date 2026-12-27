/**
 * Discord OAuth2 & signed HttpOnly session cookies for Muntru Bot panel (`0` D1 reads, `0` hardcoded secrets).
 *
 * Required env vars / Worker secrets for OAuth2 login:
 * - DISCORD_CLIENT_ID (falls back to DISCORD_APPLICATION_ID)
 * - DISCORD_CLIENT_SECRET (set via `wrangler secret put DISCORD_CLIENT_SECRET`)
 * - DISCORD_REDIRECT_URI (defaults to `${BOT_PUBLIC_URL}/auth/discord/callback`)
 * - SESSION_SECRET (set via `wrangler secret put SESSION_SECRET`)
 * - DISCORD_OWNER_USER_ID / DISCORD_ADMIN_USER_IDS (optional comma-separated allowlist; otherwise checks guild owner / Staff role)
 */

import { safeEqual } from "../../scripts/discord-assistant.mjs";

export const SESSION_COOKIE_NAME = "muntru_session";
export const OAUTH_STATE_COOKIE = "muntru_oauth_state";
const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

function b64UrlEncode(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64UrlDecode(str) {
  const pad = str.length % 4 ? "=".repeat(4 - (str.length % 4)) : "";
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function getSessionSecret(env = {}) {
  const raw = String(env.SESSION_SECRET || env.DISCORD_CLIENT_SECRET || env.DISCORD_BOT_TOKEN || "").trim();
  return raw ? `muntru-panel-v1:${raw}` : "";
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signTokenPayload(payloadObj, secret) {
  if (!secret) throw new Error("missing_session_secret");
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payloadObj));
  const dataB64 = b64UrlEncode(jsonBytes);
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dataB64));
  return `${dataB64}.${b64UrlEncode(sig)}`;
}

export async function verifyTokenPayload(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 2) return null;
  const [dataB64, sigB64] = parts;
  if (!dataB64 || !sigB64) return null;
  try {
    const key = await importHmacKey(secret);
    const expectedSig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(dataB64));
    const expectedB64 = b64UrlEncode(expectedSig);
    if (!safeEqual(sigB64, expectedB64)) return null;
    const obj = JSON.parse(new TextDecoder().decode(b64UrlDecode(dataB64)));
    if (!obj || typeof obj !== "object") return null;
    if (obj.exp && Date.now() > Number(obj.exp)) return null;
    return obj;
  } catch {
    return null;
  }
}

export function parseCookies(request) {
  const out = {};
  const raw = String(request?.headers?.get?.("Cookie") || "");
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildCookieHeader(name, value, { maxAge = SESSION_TTL_SEC, httpOnly = true } = {}) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ];
  if (httpOnly) parts.push("HttpOnly");
  return parts.join("; ");
}

export const SSO_COOKIE_NAME = "mm_sso_tk";
export const AUTH_DB_BINDING = "muntrume_auth";
export const VAULT_DB_BINDING = "muntrume_vault";

export function createTraceId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function readTraceId(request) {
  const header = String(request?.headers?.get?.("X-Trace-Id") || "").trim();
  if (/^[A-Za-z0-9._-]{8,64}$/.test(header)) return header;
  return createTraceId();
}

export function mapUpstreamAuthStatus(status) {
  const code = Number(status) || 0;
  if (code === 401 || code === 400) return 401;
  if (code === 403) return 403;
  if (code === 503 || code === 404 || code === 502 || code >= 500) return 503;
  if (code === 429) return 503;
  return 503;
}

function wantsJson(request) {
  return String(request?.headers?.get?.("Accept") || "").includes("application/json");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function oauthErrorResponse(request, { status, error, message, traceId }) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Trace-Id": traceId,
    "X-Content-Type-Options": "nosniff",
  };
  if (wantsJson(request)) {
    return new Response(JSON.stringify({ ok: false, error, message, trace_id: traceId }), {
      status,
      headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
    });
  }
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Error de acceso Discord</title></head><body style="font-family:sans-serif;background:#0b0e14;color:#e2e8f0;padding:2rem"><h1>No se pudo completar el acceso con Discord</h1><p>${escapeHtml(message)}</p><p>trace_id: <code>${escapeHtml(traceId)}</code></p><p><a href="https://muntru.me/login/?discord_error=${encodeURIComponent(message)}&amp;trace_id=${encodeURIComponent(traceId)}" style="color:#10b981">Volver al inicio de sesión</a></p></body></html>`;
  return new Response(html, {
    status,
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
  });
}

function collectSetCookies(response) {
  const headers = response?.headers;
  if (!headers) return [];
  if (typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const single = headers.get("Set-Cookie") || headers.get("set-cookie");
  return single ? [single] : [];
}

export function rewriteSsoCookie(rawCookie) {
  const raw = String(rawCookie || "").trim();
  if (!raw) return "";
  const name = raw.split("=")[0].trim();
  if (name !== SSO_COOKIE_NAME && name !== "mm_sso_u") return "";
  let out = raw;
  if (!/;\s*Domain=/i.test(out)) out += "; Domain=.muntru.me";
  else out = out.replace(/Domain=[^;]*/i, "Domain=.muntru.me");
  if (!/;\s*Path=/i.test(out)) out += "; Path=/";
  if (!/;\s*Secure/i.test(out)) out += "; Secure";
  if (!/;\s*SameSite=/i.test(out)) out += "; SameSite=Lax";
  return out;
}

export function buildSsoCookieFromToken(token, { maxAge = 604800 } = {}) {
  const clean = String(token || "").trim();
  if (!clean) return "";
  return `${SSO_COOKIE_NAME}=${encodeURIComponent(clean)}; Domain=.muntru.me; Path=/; Max-Age=${Math.max(0, Math.floor(maxAge))}; SameSite=Lax; Secure`;
}

export function vaultBindingName() {
  return VAULT_DB_BINDING;
}

export function authBindingName() {
  return AUTH_DB_BINDING;
}

export function getOAuthConfig(env = {}, requestUrl = "") {
  const botOrigin = String(env.BOT_PUBLIC_URL || (requestUrl ? new URL(requestUrl).origin : "https://bot.muntru.me")).replace(/\/+$/, "");
  const clientId = String(env.DISCORD_CLIENT_ID || env.DISCORD_APPLICATION_ID || "1581452035994292278").trim();
  const clientSecret = String(env.DISCORD_CLIENT_SECRET || "").trim();
  const redirectUri = String(env.DISCORD_REDIRECT_URI || `${botOrigin}/auth/discord/callback`).trim();
  return { botOrigin, clientId, clientSecret, redirectUri, configured: Boolean(clientId && clientSecret) };
}

export async function isDiscordAdminUser(user, env = {}, fetchImpl = globalThis.fetch) {
  const uid = String(user?.id || "").trim();
  if (!uid) return false;

  const allowRaw = `${env.DISCORD_OWNER_USER_ID || ""},${env.DISCORD_ADMIN_USER_IDS || ""}`;
  const allowIds = allowRaw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  if (allowIds.includes(uid)) return true;

  // Check guild owner or Staff/Admin role in DISCORD_GUILD_ID using bot token
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992").trim();
  const botToken = String(env.DISCORD_BOT_TOKEN || "").trim();
  if (!botToken || !guildId || typeof fetchImpl !== "function") return false;

  try {
    const [gRes, mRes, rRes] = await Promise.all([
      fetchImpl(`https://discord.com/api/v10/guilds/${guildId}`, { headers: { Authorization: `Bot ${botToken}` } }),
      fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/members/${uid}`, { headers: { Authorization: `Bot ${botToken}` } }),
      fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/roles`, { headers: { Authorization: `Bot ${botToken}` } }),
    ]);
    if (gRes?.ok) {
      const g = await gRes.json();
      if (String(g?.owner_id || "") === uid) return true;
    }
    if (!mRes?.ok) return false;
    const member = await mRes.json();
    const memberRoles = new Set(Array.isArray(member?.roles) ? member.roles.map(String) : []);
    if (!rRes?.ok) return false;
    const roles = await rRes.json();
    for (const role of Array.isArray(roles) ? roles : []) {
      if (!memberRoles.has(String(role.id))) continue;
      const perms = BigInt(role.permissions || 0);
      const isAdminPerm = (perms & 8n) === 8n; // ADMINISTRATOR
      const isStaffName = /\b(staff|admin|direcci[oó]n|owner)\b/i.test(String(role.name || ""));
      if (isAdminPerm || isStaffName) return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function getSessionFromRequest(request, env = {}) {
  const secret = getSessionSecret(env);
  if (!secret) return null;
  const cookies = parseCookies(request);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw) return null;
  const payload = await verifyTokenPayload(raw, secret);
  if (!payload || !payload.uid || !payload.isAdmin) return null;
  return payload;
}

/**
 * Checks whether a request is authorized for panel reads/writes:
 * either via signed Discord OAuth2 session cookie (`isAdmin: true`) or server Bearer/X-Bot-Secret.
 */
export async function requirePanelAuth(request, env = {}) {
  const session = await getSessionFromRequest(request, env);
  if (session) return { ok: true, mode: "session", session };

  const expected = String(env.SEED_SECRET || env.DISCORD_BOT_TOKEN || "").trim();
  if (expected) {
    const auth = String(request.headers.get("Authorization") || "");
    const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    const header = String(request.headers.get("X-Bot-Secret") || "").trim();
    const provided = bearer || header;
    if (provided && safeEqual(provided, expected)) {
      return { ok: true, mode: "secret", session: { uid: "admin-token", username: "Admin Token", isAdmin: true } };
    }
  }
  return { ok: false, status: 401, error: "unauthorized" };
}

export async function handleDiscordLogin(request, env = {}) {
  const traceId = readTraceId(request);
  const cfg = getOAuthConfig(env, request.url);
  if (!cfg.configured) {
    return oauthErrorResponse(request, {
      status: 503,
      error: "discord_oauth_not_configured",
      message: "Configura DISCORD_CLIENT_SECRET y SESSION_SECRET en Cloudflare Worker secrets para activar el login con Discord.",
      traceId,
    });
  }
  const secret = getSessionSecret(env);
  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "web" ? "web" : "panel";
  const rawNext = String(url.searchParams.get("next") || "").trim();
  const safeNext = /^https:\/\/([a-z0-9-]+\.)?muntru\.me(\/|$)/i.test(rawNext)
    ? rawNext
    : (rawNext.startsWith("/") && !rawNext.startsWith("//") ? `https://muntru.me${rawNext}` : "https://muntru.me/login/");
  const rawGuestKey = String(url.searchParams.get("guest_key") || "").trim();
  const guestKey = /^mmg_[A-Za-z0-9_-]{16,128}$/.test(rawGuestKey) ? rawGuestKey : "";
  const nonce = b64UrlEncode(crypto.getRandomValues(new Uint8Array(18)));
  const stateToken = await signTokenPayload({ nonce, mode, next: safeNext, guest_key: guestKey, exp: Date.now() + 5 * 60_000 }, secret);
  const authUrl = new URL("https://discord.com/oauth2/authorize");
  authUrl.searchParams.set("client_id", cfg.clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", mode === "web" ? "identify email" : "identify");
  authUrl.searchParams.set("redirect_uri", cfg.redirectUri);
  authUrl.searchParams.set("state", nonce);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authUrl.toString(),
      "Set-Cookie": buildCookieHeader(OAUTH_STATE_COOKIE, stateToken, { maxAge: 300, httpOnly: true }),
      "Cache-Control": "no-store",
      "X-Trace-Id": traceId,
    },
  });
}

export async function handleDiscordCallback(request, env = {}, fetchImpl = globalThis.fetch) {
  const traceId = readTraceId(request);
  const cfg = getOAuthConfig(env, request.url);
  if (!cfg.configured) {
    return oauthErrorResponse(request, {
      status: 503,
      error: "discord_oauth_not_configured",
      message: "Discord OAuth2 no está configurado en el Worker.",
      traceId,
    });
  }
  const url = new URL(request.url);
  const code = String(url.searchParams.get("code") || "").trim();
  const state = String(url.searchParams.get("state") || "").trim();
  const secret = getSessionSecret(env);
  const cookies = parseCookies(request);
  const statePayload = await verifyTokenPayload(cookies[OAUTH_STATE_COOKIE], secret);

  if (!code || !state || !statePayload || !safeEqual(state, String(statePayload.nonce || ""))) {
    return oauthErrorResponse(request, {
      status: 401,
      error: "invalid_oauth_state",
      message: "El estado OAuth2 de Discord no es válido o ha caducado.",
      traceId,
    });
  }

  const tokenRes = await fetchImpl("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Trace-Id": traceId },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
    }).toString(),
  });
  if (!tokenRes?.ok) {
    return oauthErrorResponse(request, {
      status: 401,
      error: "discord_token_exchange_failed",
      message: "Discord rechazó el intercambio del código OAuth2.",
      traceId,
    });
  }
  const tokenData = await tokenRes.json();
  const accessToken = String(tokenData?.access_token || "");
  if (!accessToken) {
    return oauthErrorResponse(request, {
      status: 401,
      error: "missing_access_token",
      message: "Discord no devolvió access_token.",
      traceId,
    });
  }

  const meRes = await fetchImpl("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: `Bearer ${accessToken}`, "X-Trace-Id": traceId },
  });
  if (!meRes?.ok) {
    return oauthErrorResponse(request, {
      status: 401,
      error: "discord_user_fetch_failed",
      message: "No se pudo leer el usuario de Discord.",
      traceId,
    });
  }
  const user = await meRes.json();
  if (statePayload.mode === "web") {
    const apiOrigin = String(env.MUNTRU_API_ORIGIN || "https://api.muntru.me").replace(/\/+$/, "");
    const botSecret = String(env.BOT_GUEST_SECRET || env.SEED_SECRET || env.DISCORD_BOT_TOKEN || "").trim();
    if (!botSecret) {
      return oauthErrorResponse(request, {
        status: 503,
        error: "missing_bot_guest_secret",
        message: "Falta BOT_GUEST_SECRET para crear la sesión web.",
        traceId,
      });
    }
    const avatarUrl = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128`
      : null;
    let bridgeRes;
    try {
      bridgeRes = await fetchImpl(`${apiOrigin}/api/bot/discord-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Bot-Secret": botSecret,
          "X-Trace-Id": traceId,
        },
        body: JSON.stringify({
          discord_user_id: String(user.id),
          username: String(user.username || ""),
          global_name: String(user.global_name || user.username || ""),
          email: user.verified ? String(user.email || "") : "",
          avatar_url: avatarUrl,
          guest_key: String(statePayload.guest_key || ""),
          trace_id: traceId,
        }),
      });
    } catch {
      return oauthErrorResponse(request, {
        status: 503,
        error: "vault_session_unavailable",
        message: "El API de sesión Muntrume no está disponible.",
        traceId,
      });
    }
    const bridgeData = await bridgeRes?.json?.().catch(() => null);
    const upstreamTrace = String(bridgeData?.trace_id || bridgeRes?.headers?.get?.("X-Trace-Id") || traceId).trim() || traceId;
    if (!bridgeRes?.ok || !bridgeData?.token) {
      const status = mapUpstreamAuthStatus(bridgeRes?.status);
      const message = String(bridgeData?.error || bridgeData?.message || `El API de sesión respondió ${bridgeRes?.status || 503}.`);
      return oauthErrorResponse(request, {
        status,
        error: String(bridgeData?.code || bridgeData?.error || "discord_session_failed"),
        message,
        traceId: upstreamTrace,
      });
    }
    const safeNext = String(statePayload.next || "https://muntru.me/login/");
    let uEnc = "";
    try {
      uEnc = `&mm_user=${encodeURIComponent(b64UrlEncode(new TextEncoder().encode(JSON.stringify(bridgeData.user || {}))))}`;
    } catch {}
    const mergedFlag = bridgeData.merged_guest ? "&mm_guest_merged=1" : "";
    const target = `${safeNext.split("#")[0]}#mm_auth=${encodeURIComponent(bridgeData.token)}${uEnc}${mergedFlag}`;
    const headers = new Headers({
      Location: target,
      "Cache-Control": "no-store",
      "X-Trace-Id": upstreamTrace,
    });
    headers.append("Set-Cookie", buildCookieHeader(OAUTH_STATE_COOKIE, "", { maxAge: 0, httpOnly: true }));
    const forwarded = collectSetCookies(bridgeRes).map(rewriteSsoCookie).filter(Boolean);
    if (forwarded.length) {
      for (const cookie of forwarded) headers.append("Set-Cookie", cookie);
    } else {
      headers.append("Set-Cookie", buildSsoCookieFromToken(bridgeData.token));
    }
    return new Response(null, { status: 302, headers });
  }
  const isAdmin = await isDiscordAdminUser(user, env, fetchImpl);
  if (!isAdmin) {
    return oauthErrorResponse(request, {
      status: 403,
      error: "discord_admin_required",
      message: "Tu cuenta de Discord no tiene permisos de administración en Muntrume Motorsport.",
      traceId,
    });
  }

  const avatarUrl = user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`
    : null;
  const sessionToken = await signTokenPayload(
    {
      uid: String(user.id),
      username: String(user.username || ""),
      globalName: String(user.global_name || user.username || ""),
      avatarUrl,
      isAdmin: true,
      exp: Date.now() + SESSION_TTL_SEC * 1000,
    },
    secret
  );

  const headers = new Headers({
    Location: `${cfg.botOrigin}/panel`,
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, { maxAge: SESSION_TTL_SEC, httpOnly: true }));
  headers.append("Set-Cookie", buildCookieHeader(OAUTH_STATE_COOKIE, "", { maxAge: 0, httpOnly: true }));
  headers.set("X-Trace-Id", traceId);
  return new Response(null, { status: 302, headers });
}

export function handleLogout(request, env = {}) {
  const cfg = getOAuthConfig(env, request.url);
  const accept = String(request.headers.get("Accept") || "");
  const clearCookie = buildCookieHeader(SESSION_COOKIE_NAME, "", { maxAge: 0, httpOnly: true });
  if (accept.includes("application/json")) {
    return new Response(JSON.stringify({ ok: true, loggedOut: true }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Set-Cookie": clearCookie,
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${cfg.botOrigin}/`,
      "Set-Cookie": clearCookie,
      "Cache-Control": "no-store",
    },
  });
}
