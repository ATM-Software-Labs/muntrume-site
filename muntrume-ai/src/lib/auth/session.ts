import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * HS256 session tokens (JWT compact form) signed with MMT_SESSION_SECRET.
 * The role is ONLY taken from a token whose signature, expiry and (optional) iss/aud verify.
 * Anything else, including any client-supplied role header, is treated as guest.
 */
export type Role = "guest" | "mmt_pilot" | "mmt_engineer";

export interface Session {
  role: Role;
  userId: string | null;
  verified: boolean;
}

export const GUEST: Session = { role: "guest", userId: null, verified: false };

export interface VerifyOptions {
  secret: string | null;
  issuer?: string | null;
  audience?: string | null;
  nowSec?: number;
  clockSkewSec?: number;
}

function b64urlToBuffer(s: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  return Buffer.from(s, "base64url");
}

function b64urlJson(s: string): Record<string, unknown> | null {
  const buf = b64urlToBuffer(s);
  if (buf === null) return null;
  try {
    const v: unknown = JSON.parse(buf.toString("utf8"));
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function verifySessionToken(token: string | null, opts: VerifyOptions): Session {
  if (!token || !opts.secret || opts.secret.length < 32 || token.length > 4096) return GUEST;
  const parts = token.split(".");
  if (parts.length !== 3) return GUEST;
  const [h, p, sig] = parts as [string, string, string];
  const header = b64urlJson(h);
  if (header === null || header.alg !== "HS256") return GUEST;
  const expected = createHmac("sha256", opts.secret).update(h + "." + p).digest();
  const given = b64urlToBuffer(sig);
  if (given === null || given.length !== expected.length || !timingSafeEqual(given, expected)) return GUEST;
  const claims = b64urlJson(p);
  if (claims === null) return GUEST;
  const now = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const skew = opts.clockSkewSec ?? 30;
  if (typeof claims.exp !== "number" || claims.exp + skew < now) return GUEST;
  if (typeof claims.nbf === "number" && claims.nbf - skew > now) return GUEST;
  if (opts.issuer && claims.iss !== opts.issuer) return GUEST;
  if (opts.audience) {
    const aud = claims.aud;
    const ok = typeof aud === "string" ? aud === opts.audience : Array.isArray(aud) && aud.includes(opts.audience);
    if (!ok) return GUEST;
  }
  if (typeof claims.sub !== "string" || claims.sub.length === 0 || claims.sub.length > 128) return GUEST;
  if (claims.role !== "mmt_pilot" && claims.role !== "mmt_engineer") return GUEST;
  return { role: claims.role, userId: claims.sub, verified: true };
}

/** Issues a token (used by the auth service and tests). Never call from client code. */
export function signSessionToken(claims: { sub: string; role: Exclude<Role, "guest">; exp: number; iss?: string; aud?: string }, secret: string): string {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const s = createHmac("sha256", secret).update(h + "." + p).digest("base64url");
  return h + "." + p + "." + s;
}

export function extractSessionToken(headers: Headers): string | null {
  const auth = headers.get("authorization");
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  const cookie = headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === "mmt_session") return decodeURIComponent(rest.join("="));
  }
  return null;
}
