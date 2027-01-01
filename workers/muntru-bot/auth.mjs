/**
 * Discord OAuth2 & signed HttpOnly session cookies for Muntru Bot panel & muntru.me web SSO.
 * - Cryptographic 256-bit state nonce with 5-minute TTL and one-time replay protection.
 * - Strict redirect_uri matching, allowlisted return URLs, and loop prevention.
 * - Minimal OAuth scopes (`identify` for panel, `identify email` for web).
 * - ZERO tokens in redirect URLs, logs, or public responses (`mm_sso_tk` is always HttpOnly; Secure; SameSite=Lax; Domain=.muntru.me).
 * - Structured JSON logs with `trace_id` on every OAuth lifecycle stage.
 */

import { safeEqual } from "../../scripts/discord-assistant.mjs";

export const SESSION_COOKIE_NAME = "muntru_session";
export const OAUTH_STATE_COOKIE = "muntru_oauth_state";
export const SSO_COOKIE_NAME = "mm_sso_tk";
export const AUTH_DB_BINDING = "muntrume_auth";
export const VAULT_DB_BINDING = "muntrume_vault";

const SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours (panel)
const STATE_TTL_MS = 5 * 60 * 1000;   // 5 minutes
const FETCH_TIMEOUT_MS = 10_000;
const DISCORD_ID_RE = /^\d{15,22}$/;
const ALLOWED_NEXT_ORIGIN_RE = /^https:\/\/(muntru\.me|(ai|support|skins|eu|forum|docs)\.muntru\.me)(\/|$)/i;
const LOOP_PATH_RE = /^\/(login|auth\/discord|auth\/discord\/callback)(\/|$)/i;
const DEFAULT_WEB_NEXT = "https://muntru.me/garage/";

// Per-isolate replay guard (supplemented by Cloudflare caches.default + D1 oauth_consumed_nonces on api.muntru.me)
const CONSUMED_STATE_NONCES = new Map();

export function resetConsumedNoncesForTest() {
  CONSUMED_STATE_NONCES.clear();
}

function logOAuth(traceId, event, fields = {}) {
  try {
    console.log(JSON.stringify({ ts: new Date().toISOString(), component: "muntru-bot-oauth", trace_id: traceId, event, ...fields }));
  } catch {}
}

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

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value || "")));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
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
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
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

export function createTraceId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function readTraceId(request) {
  const header = String(request?.headers?.get?.("X-Trace-Id") || "").trim();
  if (/^[A-Za-z0-9._-]{8,64}$/.test(header)) return header;
  return createTraceId();
}

export function sanitizeNextUrl(rawNext, defaultUrl = DEFAULT_WEB_NEXT) {
  const raw = String(rawNext || "").trim();
  if (!raw || raw.includes("\\") || /[\r\n\0]/.test(raw)) return defaultUrl;
  let candidate = "";
  if (raw.startsWith("/") && !raw.startsWith("//")) {
    candidate = `https://muntru.me${raw}`;
  } else if (ALLOWED_NEXT_ORIGIN_RE.test(raw)) {
    candidate = raw;
  } else {
    return defaultUrl;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== "https:") return defaultUrl;
    if (!ALLOWED_NEXT_ORIGIN_RE.test(u.origin + "/")) return defaultUrl;
    if (LOOP_PATH_RE.test(u.pathname)) return defaultUrl;
    // Strip any auth-related hash or sensitive query params
    u.hash = "";
    u.searchParams.delete("discord_error");
    u.searchParams.delete("auth_state");
    u.searchParams.delete("auth_reason");
    u.searchParams.delete("trace_id");
    u.searchParams.delete("code");
    u.searchParams.delete("state");
    return u.toString();
  } catch {
    return defaultUrl;
  }
}

export function mapUpstreamAuthStatus(status) {
  const code = Number(status) || 0;
  if (code === 401 || code === 400) return 401;
  if (code === 403) return 403;
  if (code === 409) return 409;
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

export function oauthErrorResponse(request, { status, error, message, traceId, clearStateCookie = false }) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Trace-Id": traceId,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  if (clearStateCookie) {
    headers.append("Set-Cookie", buildCookieHeader(OAUTH_STATE_COOKIE, "", { maxAge: 0, httpOnly: true }));
  }
  if (wantsJson(request)) {
    headers.set("Content-Type", "application/json; charset=utf-8");
    return new Response(JSON.stringify({ ok: false, state: "AUTH_ERROR", error, message, trace_id: traceId }), {
      status,
      headers,
    });
  }
  const loginReturn = `https://muntru.me/login/?auth_state=AUTH_ERROR&auth_reason=${encodeURIComponent(String(error || "oauth_error"))}&discord_error=${encodeURIComponent(message)}&trace_id=${encodeURIComponent(traceId)}`;
  headers.set("Content-Type", "text/html; charset=utf-8");
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Error de acceso Discord · Muntrume Motorsport</title></head><body style="font-family:Inter,system-ui,sans-serif;background:#0A0D0C;color:#F2F5F4;padding:2rem;max-width:560px;margin:3rem auto;border:1px solid #1F2926;border-radius:12px"><p style="font:600 11px/1.2 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:#00E699;margin:0 0 12px">MUNTRUME AUTH · AUTH_ERROR</p><h1 style="margin:0 0 12px;font-size:24px">No se pudo completar el acceso con Discord</h1><p style="color:#A3B0AC;line-height:1.55">${escapeHtml(message)}</p><p style="font:500 12px/1.4 ui-monospace,monospace;color:#A3B0AC">trace_id: <code>${escapeHtml(traceId)}</code></p><p style="margin-top:20px"><a href="${escapeHtml(loginReturn)}" style="display:inline-flex;align-items:center;min-height:44px;padding:0 18px;background:#00E699;color:#04120C;font-weight:700;border-radius:8px;text-decoration:none">Volver al inicio de sesión</a></p></body></html>`;
  return new Response(html, { status, headers });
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
  if (name === SSO_COOKIE_NAME && !/;\s*HttpOnly/i.test(out)) out += "; HttpOnly";
  return out;
}

export function buildSsoCookieFromToken(token, { maxAge = 30 * 24 * 3600 } = {}) {
  const clean = String(token || "").trim();
  if (!clean) return "";
  return `${SSO_COOKIE_NAME}=${encodeURIComponent(clean)}; Domain=.muntru.me; Path=/; Max-Age=${Math.max(0, Math.floor(maxAge))}; SameSite=Lax; Secure; HttpOnly`;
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

async function fetchWithTimeout(fetchImpl, url, init = {}, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timer = null;
  try {
    if (controller) {
      timer = setTimeout(() => controller.abort(new Error("fetch_timeout")), timeoutMs);
    }
    return await fetchImpl(url, controller ? { ...init, signal: controller.signal } : init);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function claimNonceLocally(nonceHash) {
  const now = Date.now();
  // Prune expired entries opportunistically
  if (CONSUMED_STATE_NONCES.size > 500) {
    for (const [k, exp] of CONSUMED_STATE_NONCES.entries()) {
      if (exp <= now) CONSUMED_STATE_NONCES.delete(k);
    }
  }
  const existingExp = CONSUMED_STATE_NONCES.get(nonceHash);
  if (existingExp && existingExp > now) return false;
  CONSUMED_STATE_NONCES.set(nonceHash, now + 10 * 60 * 1000);

  if (typeof caches !== "undefined" && caches?.default) {
    const cacheKey = new Request(`https://bot.muntru.me/_oauth_nonce/${nonceHash}`);
    const hit = await caches.default.match(cacheKey).catch(() => null);
    if (hit) return false;
    await caches.default.put(
      cacheKey,
      new Response("1", { headers: { "Cache-Control": "max-age=600" } })
    ).catch(() => {});
  }
  return true;
}

export async function isDiscordAdminUser(user, env = {}, fetchImpl = globalThis.fetch) {
  const uid = String(user?.id || "").trim();
  if (!uid) return false;

  const allowRaw = `${env.DISCORD_OWNER_USER_ID || ""},${env.DISCORD_ADMIN_USER_IDS || ""}`;
  const allowIds = allowRaw.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
  if (allowIds.includes(uid)) return true;

  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992").trim();
  const botToken = String(env.DISCORD_BOT_TOKEN || "").trim();
  if (!botToken || !guildId || typeof fetchImpl !== "function") return false;

  try {
    const [gRes, mRes, rRes] = await Promise.all([
      fetchWithTimeout(fetchImpl, `https://discord.com/api/v10/guilds/${guildId}`, { headers: { Authorization: `Bot ${botToken}` } }),
      fetchWithTimeout(fetchImpl, `https://discord.com/api/v10/guilds/${guildId}/members/${uid}`, { headers: { Authorization: `Bot ${botToken}` } }),
      fetchWithTimeout(fetchImpl, `https://discord.com/api/v10/guilds/${guildId}/roles`, { headers: { Authorization: `Bot ${botToken}` } }),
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
    logOAuth(traceId, "oauth_config_missing");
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
  const safeNext = sanitizeNextUrl(url.searchParams.get("next"), DEFAULT_WEB_NEXT);
  const rawGuestKey = String(url.searchParams.get("guest_key") || "").trim();
  const guestKey = /^mmg_[A-Za-z0-9_-]{16,128}$/.test(rawGuestKey) ? rawGuestKey : "";
  const nonce = b64UrlEncode(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  const stateToken = await signTokenPayload(
    { nonce, mode, next: safeNext, guest_key: guestKey, trace_id: traceId, iat: now, exp: now + STATE_TTL_MS },
    secret
  );
  const authUrl = new URL("https://discord.com/oauth2/authorize");
  authUrl.searchParams.set("client_id", cfg.clientId);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", mode === "web" ? "identify email" : "identify");
  authUrl.searchParams.set("redirect_uri", cfg.redirectUri);
  authUrl.searchParams.set("state", nonce);

  logOAuth(traceId, "oauth_start", { mode, next_origin: new URL(safeNext).origin, next_path: new URL(safeNext).pathname, has_guest_key: Boolean(guestKey) });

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
  let traceId = readTraceId(request);
  const cfg = getOAuthConfig(env, request.url);
  if (!cfg.configured) {
    return oauthErrorResponse(request, {
      status: 503,
      error: "discord_oauth_not_configured",
      message: "Discord OAuth2 no está configurado en el Worker.",
      traceId,
      clearStateCookie: true,
    });
  }

  const url = new URL(request.url);
  const oauthErr = String(url.searchParams.get("error") || "").trim();
  const code = String(url.searchParams.get("code") || "").trim();
  const state = String(url.searchParams.get("state") || "").trim();
  logOAuth(traceId, "oauth_callback_received", { has_code: Boolean(code), has_state: Boolean(state), has_error: Boolean(oauthErr) });

  // 1. Handle explicit Discord provider errors (e.g., user clicked Cancel -> access_denied)
  if (oauthErr) {
    logOAuth(traceId, "oauth_provider_error", { provider_error: oauthErr.slice(0, 64) });
    const denied = oauthErr === "access_denied";
    return oauthErrorResponse(request, {
      status: denied ? 401 : 400,
      error: denied ? "discord_access_denied" : "discord_oauth_error",
      message: denied
        ? "Has cancelado la autorización en Discord. Puedes intentarlo de nuevo o usar otro método de acceso."
        : "Discord devolvió un error durante la autorización. Vuelve a intentarlo.",
      traceId,
      clearStateCookie: true,
    });
  }

  // 2. Validate cryptographic state cookie & constant-time nonce match
  const secret = getSessionSecret(env);
  const cookies = parseCookies(request);
  const statePayload = await verifyTokenPayload(cookies[OAUTH_STATE_COOKIE], secret);
  if (statePayload?.trace_id && /^[A-Za-z0-9._-]{8,64}$/.test(String(statePayload.trace_id))) {
    traceId = String(statePayload.trace_id);
  }

  if (!code || !state || !statePayload || !safeEqual(state, String(statePayload.nonce || ""))) {
    logOAuth(traceId, "oauth_state_rejected", {
      reason: !statePayload ? "missing_or_expired_cookie" : (!code ? "missing_code" : "nonce_mismatch"),
    });
    return oauthErrorResponse(request, {
      status: 401,
      error: "invalid_oauth_state",
      message: "El estado OAuth2 de Discord no es válido o ha caducado. Inicia sesión de nuevo.",
      traceId,
      clearStateCookie: true,
    });
  }

  // 3. One-time consumption replay protection
  const nonceHash = await sha256Hex(state);
  const claimed = await claimNonceLocally(nonceHash);
  if (!claimed) {
    logOAuth(traceId, "oauth_state_rejected", { reason: "replayed_callback" });
    return oauthErrorResponse(request, {
      status: 409,
      error: "oauth_state_replayed",
      message: "Esta autorización de Discord ya fue utilizada. Vuelve a iniciar sesión.",
      traceId,
      clearStateCookie: true,
    });
  }
  logOAuth(traceId, "oauth_state_validated", { mode: statePayload.mode });

  // 4. Exchange authorization code for access_token (never persisted or logged)
  let tokenRes;
  try {
    tokenRes = await fetchWithTimeout(fetchImpl, "https://discord.com/api/oauth2/token", {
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
  } catch (err) {
    logOAuth(traceId, "discord_token_exchange_error", { reason: String(err?.message || "network_error").slice(0, 80) });
    return oauthErrorResponse(request, {
      status: 503,
      error: "discord_unavailable",
      message: "Discord no responde en este momento. Inténtalo de nuevo en unos segundos.",
      traceId,
      clearStateCookie: true,
    });
  }
  if (!tokenRes?.ok) {
    const upstreamStatus = Number(tokenRes?.status) || 503;
    const isDiscordDown = upstreamStatus >= 500 || upstreamStatus === 429;
    logOAuth(traceId, "discord_token_exchange_failed", { upstream_status: upstreamStatus });
    return oauthErrorResponse(request, {
      status: isDiscordDown ? 503 : 401,
      error: isDiscordDown ? "discord_unavailable" : "discord_token_exchange_failed",
      message: isDiscordDown
        ? "La API de Discord está temporalmente no disponible. Inténtalo de nuevo en unos minutos."
        : "Discord rechazó el código de autorización (inválido o ya usado).",
      traceId,
      clearStateCookie: true,
    });
  }
  const tokenData = await tokenRes.json().catch(() => null);
  const accessToken = String(tokenData?.access_token || "");
  if (!accessToken) {
    logOAuth(traceId, "discord_token_missing");
    return oauthErrorResponse(request, {
      status: 401,
      error: "missing_access_token",
      message: "Discord no devolvió credenciales de acceso válidas.",
      traceId,
      clearStateCookie: true,
    });
  }

  // 5. Fetch Discord user profile via /users/@me and strictly validate Discord snowflake ID
  let meRes;
  try {
    meRes = await fetchWithTimeout(fetchImpl, "https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bearer ${accessToken}`, "X-Trace-Id": traceId },
    });
  } catch (err) {
    logOAuth(traceId, "discord_profile_error", { reason: String(err?.message || "network_error").slice(0, 80) });
    return oauthErrorResponse(request, {
      status: 503,
      error: "discord_unavailable",
      message: "No se pudo contactar con Discord para leer tu perfil. Reintenta en unos segundos.",
      traceId,
      clearStateCookie: true,
    });
  }
  if (!meRes?.ok) {
    const upstreamStatus = Number(meRes?.status) || 503;
    logOAuth(traceId, "discord_profile_failed", { upstream_status: upstreamStatus });
    return oauthErrorResponse(request, {
      status: upstreamStatus >= 500 || upstreamStatus === 429 ? 503 : 401,
      error: "discord_user_fetch_failed",
      message: "No se pudo verificar el perfil de Discord.",
      traceId,
      clearStateCookie: true,
    });
  }
  const user = await meRes.json().catch(() => null);
  const discordId = String(user?.id || "").trim();
  if (!DISCORD_ID_RE.test(discordId)) {
    logOAuth(traceId, "discord_profile_invalid_id");
    return oauthErrorResponse(request, {
      status: 401,
      error: "invalid_discord_profile",
      message: "Discord devolvió un identificador de usuario no válido.",
      traceId,
      clearStateCookie: true,
    });
  }
  const discordIdHash = (await sha256Hex(discordId)).slice(0, 12);
  logOAuth(traceId, "discord_profile_fetched", { discord_id_hash: discordIdHash, email_verified: Boolean(user.verified) });

  // 6. Web SSO flow -> Provision/retrieve idempotent user via api.muntru.me
  if (statePayload.mode === "web") {
    const apiOrigin = String(env.MUNTRU_API_ORIGIN || "https://api.muntru.me").replace(/\/+$/, "");
    const botSecret = String(env.BOT_GUEST_SECRET || env.SEED_SECRET || env.DISCORD_BOT_TOKEN || "").trim();
    if (!botSecret) {
      logOAuth(traceId, "provisioning_error", { code: "missing_bot_guest_secret" });
      return oauthErrorResponse(request, {
        status: 503,
        error: "missing_bot_guest_secret",
        message: "Falta BOT_GUEST_SECRET para crear la sesión web.",
        traceId,
        clearStateCookie: true,
      });
    }
    const avatarUrl = user.avatar
      ? `https://cdn.discordapp.com/avatars/${discordId}/${user.avatar}.png?size=128`
      : null;

    let bridgeRes;
    try {
      bridgeRes = await fetchWithTimeout(fetchImpl, `${apiOrigin}/api/bot/discord-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Bot-Secret": botSecret,
          "X-Trace-Id": traceId,
        },
        body: JSON.stringify({
          discord_user_id: discordId,
          username: String(user.username || ""),
          global_name: String(user.global_name || user.username || ""),
          email: user.verified ? String(user.email || "") : "",
          email_verified: Boolean(user.verified),
          avatar_url: avatarUrl,
          guest_key: String(statePayload.guest_key || ""),
          oauth_nonce_hash: nonceHash,
          trace_id: traceId,
        }),
      });
    } catch (err) {
      const isTimeout = /timeout|abort/i.test(String(err?.message || err));
      logOAuth(traceId, "provisioning_error", { code: isTimeout ? "provisioning_timeout" : "vault_session_unavailable" });
      return oauthErrorResponse(request, {
        status: 503,
        error: isTimeout ? "provisioning_timeout" : "vault_session_unavailable",
        message: isTimeout
          ? "Tiempo de espera agotado al preparar tu cuenta. Inténtalo de nuevo en unos segundos."
          : "El servicio de cuentas de Muntrume no está disponible temporalmente.",
        traceId,
        clearStateCookie: true,
      });
    }

    const bridgeData = await bridgeRes?.json?.().catch(() => null);
    const upstreamTrace = String(bridgeData?.trace_id || bridgeRes?.headers?.get?.("X-Trace-Id") || traceId).trim() || traceId;
    if (!bridgeRes?.ok || !bridgeData?.token) {
      const status = mapUpstreamAuthStatus(bridgeRes?.status);
      const errCode = String(bridgeData?.error_code || bridgeData?.code || bridgeData?.error || "discord_session_failed");
      const message = String(bridgeData?.error || bridgeData?.message || `El API de sesión respondió ${bridgeRes?.status || 503}.`);
      logOAuth(upstreamTrace, "provisioning_error", { status, error_code: errCode });
      return oauthErrorResponse(request, {
        status,
        error: errCode,
        message,
        traceId: upstreamTrace,
        clearStateCookie: true,
      });
    }

    // Redirect cleanly WITHOUT placing any session token or PII in the URL!
    const safeNext = sanitizeNextUrl(statePayload.next, DEFAULT_WEB_NEXT);
    const targetUrl = new URL(safeNext);
    targetUrl.searchParams.set("auth_ok", "1");
    if (bridgeData.merged_guest) targetUrl.searchParams.set("guest_merged", "1");

    const headers = new Headers({
      Location: targetUrl.toString(),
      "Cache-Control": "no-store",
      "X-Trace-Id": upstreamTrace,
      "Referrer-Policy": "no-referrer",
    });
    headers.append("Set-Cookie", buildCookieHeader(OAUTH_STATE_COOKIE, "", { maxAge: 0, httpOnly: true }));

    const forwarded = collectSetCookies(bridgeRes).map(rewriteSsoCookie).filter(Boolean);
    const hasPrimaryCookie = forwarded.some((c) => c.startsWith(`${SSO_COOKIE_NAME}=`));
    for (const cookie of forwarded) headers.append("Set-Cookie", cookie);
    if (!hasPrimaryCookie) {
      headers.append("Set-Cookie", buildSsoCookieFromToken(bridgeData.token));
    }

    logOAuth(upstreamTrace, "session_issued", { mode: "web", provisioning: bridgeData.provisioning || "ok" });
    logOAuth(upstreamTrace, "oauth_redirect_final", { target_origin: targetUrl.origin, target_path: targetUrl.pathname });
    return new Response(null, { status: 302, headers });
  }

  // 7. Panel admin flow
  const isAdmin = await isDiscordAdminUser(user, env, fetchImpl);
  if (!isAdmin) {
    logOAuth(traceId, "panel_auth_denied", { discord_id_hash: discordIdHash });
    return oauthErrorResponse(request, {
      status: 403,
      error: "discord_admin_required",
      message: "Tu cuenta de Discord no tiene permisos de administración en Muntrume Motorsport.",
      traceId,
      clearStateCookie: true,
    });
  }

  const avatarUrl = user.avatar
    ? `https://cdn.discordapp.com/avatars/${discordId}/${user.avatar}.png?size=64`
    : null;
  const sessionToken = await signTokenPayload(
    {
      uid: discordId,
      username: String(user.username || ""),
      globalName: String(user.global_name || user.username || ""),
      avatarUrl,
      isAdmin: true,
      iat: Date.now(),
      exp: Date.now() + SESSION_TTL_SEC * 1000,
    },
    secret
  );

  const headers = new Headers({
    Location: `${cfg.botOrigin}/panel`,
    "Cache-Control": "no-store",
    "X-Trace-Id": traceId,
    "Referrer-Policy": "no-referrer",
  });
  headers.append("Set-Cookie", buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, { maxAge: SESSION_TTL_SEC, httpOnly: true }));
  headers.append("Set-Cookie", buildCookieHeader(OAUTH_STATE_COOKIE, "", { maxAge: 0, httpOnly: true }));

  logOAuth(traceId, "session_issued", { mode: "panel" });
  logOAuth(traceId, "oauth_redirect_final", { target_origin: cfg.botOrigin, target_path: "/panel" });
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
