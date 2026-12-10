/**
 * Signed, expiring onboarding invites for /join/?invite=...
 *
 * Format: mmt2.<base64url(JSON claims)>.<base64url(HMAC-SHA256(secret, "mmt2." + claims))>
 * Claims: { v: 2, d: Discord user ID, n: dorsal (car number), r: role, p: approved permission, iat, exp, j: nonce }
 *
 * - Pure Web Crypto: runs unchanged in browsers (decode only), Cloudflare Workers and Node >= 22.18 (type stripping).
 * - 0 D1 reads: everything needed to verify is inside the token plus the shared secret.
 * - The secret is always passed in by the caller (env var INVITE_SIGNING_SECRET); it is never read, logged or stored here.
 * - Keep this file free of imports and non-erasable TS syntax so Node can run it directly.
 */

export const INVITE_PREFIX = "mmt2";
export const JOIN_PATH = "/join/"; // same as ROUTES.join in site-links.ts
export const INVITE_ROLES = ["GT3", "GTP", "Formula", "Endurance", "Comunidad"] as const;
export const INVITE_PERMISSIONS = ["community", "pilot", "reserve", "staff"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];
export type InvitePermission = (typeof INVITE_PERMISSIONS)[number];

export const INVITE_TTL_DEFAULT_SECONDS = 72 * 3600;
export const INVITE_TTL_MIN_SECONDS = 15 * 60;
export const INVITE_TTL_MAX_SECONDS = 7 * 24 * 3600;
const MIN_SECRET_LENGTH = 32;

export interface InviteClaims {
  discordId: string;
  dorsal: number;
  role: InviteRole;
  perm: InvitePermission;
  iat: number; // unix seconds
  exp: number; // unix seconds
  nonce: string;
}

export type InviteCheck =
  | { valid: true; claims: InviteClaims }
  | { valid: false; reason: "invalid_format" | "invalid_claims" | "invalid_signature" | "expired" | "not_yet_valid" | "no_secret"; claims?: InviteClaims };

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isDiscordId(v: unknown): v is string {
  return typeof v === "string" && /^\d{17,20}$/.test(v);
}
export function isDorsal(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 999;
}
export function isRole(v: unknown): v is InviteRole {
  return typeof v === "string" && (INVITE_ROLES as readonly string[]).includes(v);
}
export function isPermission(v: unknown): v is InvitePermission {
  return typeof v === "string" && (INVITE_PERMISSIONS as readonly string[]).includes(v);
}
/** "#16", "16", " 16 " -> 16; anything else -> null. */
export function parseDorsal(raw: unknown): number | null {
  const m = String(raw ?? "").trim().match(/^#?(\d{1,3})$/);
  return m ? Number(m[1]) : null;
}

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function toWire(c: InviteClaims) {
  return { v: 2, d: c.discordId, n: c.dorsal, r: c.role, p: c.perm, iat: c.iat, exp: c.exp, j: c.nonce };
}
function fromWire(w: any): InviteClaims | null {
  if (!w || w.v !== 2) return null;
  const c: InviteClaims = { discordId: w.d, dorsal: w.n, role: w.r, perm: w.p, iat: w.iat, exp: w.exp, nonce: w.j };
  if (!isDiscordId(c.discordId) || !isDorsal(c.dorsal) || !isRole(c.role) || !isPermission(c.perm)) return null;
  if (!Number.isInteger(c.iat) || !Number.isInteger(c.exp) || c.exp <= c.iat) return null;
  if (typeof c.nonce !== "string" || !/^[A-Za-z0-9_-]{8,32}$/.test(c.nonce)) return null;
  return c;
}

/** Creates a signed invite. Throws on bad input or a missing/short secret. */
export async function signInvite(
  input: { discordId: string; dorsal: number; role: InviteRole; perm: InvitePermission; ttlSeconds?: number },
  secret: string,
  nowMs: number = Date.now(),
): Promise<{ token: string; claims: InviteClaims }> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error("INVITE_SIGNING_SECRET missing or shorter than 32 characters");
  const ttl = Math.min(INVITE_TTL_MAX_SECONDS, Math.max(INVITE_TTL_MIN_SECONDS, Math.floor(input.ttlSeconds ?? INVITE_TTL_DEFAULT_SECONDS)));
  const iat = Math.floor(nowMs / 1000);
  const nonceBytes = new Uint8Array(12);
  crypto.getRandomValues(nonceBytes);
  const claims: InviteClaims = { discordId: input.discordId, dorsal: input.dorsal, role: input.role, perm: input.perm, iat, exp: iat + ttl, nonce: b64url(nonceBytes) };
  if (!fromWire(toWire(claims))) throw new Error("invalid invite claims");
  const body = b64url(enc.encode(JSON.stringify(toWire(claims))));
  const sig = b64url(await hmac(secret, INVITE_PREFIX + "." + body));
  return { token: INVITE_PREFIX + "." + body + "." + sig, claims };
}

/** Reads the claims WITHOUT checking the signature (UI display only; never trust it for access). */
export function decodeInviteUnverified(token: string): InviteClaims | null {
  const m = String(token || "").trim().match(/^mmt2\.([A-Za-z0-9_-]{20,600})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return null;
  try {
    return fromWire(JSON.parse(new TextDecoder().decode(fromB64url(m[1]))));
  } catch {
    return null;
  }
}

/** Full check: format, claims, signature (constant-time) and expiry. */
export async function verifyInvite(token: string, secret: string, nowMs: number = Date.now(), skewSeconds = 120): Promise<InviteCheck> {
  if (!secret) return { valid: false, reason: "no_secret" };
  const m = String(token || "").trim().match(/^mmt2\.([A-Za-z0-9_-]{20,600})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return { valid: false, reason: "invalid_format" };
  const claims = decodeInviteUnverified(token);
  if (!claims) return { valid: false, reason: "invalid_claims" };
  const expected = await hmac(secret, INVITE_PREFIX + "." + m[1]);
  let given: Uint8Array;
  try {
    given = fromB64url(m[2]);
  } catch {
    return { valid: false, reason: "invalid_format" };
  }
  if (!sameBytes(expected, given)) return { valid: false, reason: "invalid_signature" };
  const now = Math.floor(nowMs / 1000);
  if (claims.iat > now + skewSeconds) return { valid: false, reason: "not_yet_valid", claims };
  if (claims.exp <= now) return { valid: false, reason: "expired", claims };
  return { valid: true, claims };
}

/** Absolute invite link, e.g. https://muntru.me/join/?invite=mmt2... */
export function inviteUrl(origin: string, token: string): string {
  return origin.replace(/\/+$/, "") + JOIN_PATH + "?invite=" + encodeURIComponent(token);
}
