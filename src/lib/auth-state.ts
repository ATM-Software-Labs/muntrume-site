/**
 * Muntrume Auth State Machine & Redirect Loop Guard.
 * Pure, testable logic shared across web auth flows (`muntru.me`, `/login/`, `/admin/`, `/garage/`).
 */

export type AuthState =
  | "ANONYMOUS"
  | "AUTHENTICATING"
  | "AUTHENTICATED"
  | "SESSION_EXPIRED"
  | "AUTH_ERROR";

export interface RedirectGuardRecord {
  count: number;
  firstAt: number;
  lastReason: string;
}

export interface RedirectDecision {
  allowed: boolean;
  nextState: AuthState;
  reason: string;
  record: RedirectGuardRecord;
}

const TRUSTED_ORIGINS = new Set([
  "https://muntru.me",
  "https://skins.muntru.me",
  "https://ai.muntru.me",
  "https://support.muntru.me",
  "https://eu.muntru.me",
  "https://forum.muntru.me",
  "https://docs.muntru.me",
]);

const LOOP_PATH_RE = /^\/(login|auth\/discord|auth\/discord\/callback)(\/|$)/i;
export const DEFAULT_POST_AUTH_PATH = "/garage/";
export const MAX_REDIRECTS_PER_WINDOW = 2;
export const REDIRECT_WINDOW_MS = 15_000;

/**
 * Sanitizes a return / `next` URL so external or manipulative redirects are ALWAYS rejected
 * and self-redirect loops (`/login/`, `/auth/discord/*`) fall back to `/garage/`.
 */
export function sanitizeReturnUrl(rawNext: string | null | undefined, fallback = DEFAULT_POST_AUTH_PATH): string {
  const raw = String(rawNext || "").trim();
  if (!raw || raw.includes("\\") || /[\r\n\0]/.test(raw)) return fallback;

  // Relative same-origin path
  if (raw.startsWith("/") && !raw.startsWith("//")) {
    try {
      const u = new URL(raw, "https://muntru.me");
      if (u.origin !== "https://muntru.me") return fallback;
      if (LOOP_PATH_RE.test(u.pathname)) return fallback;
      u.hash = "";
      u.searchParams.delete("discord_error");
      u.searchParams.delete("auth_state");
      u.searchParams.delete("auth_reason");
      u.searchParams.delete("trace_id");
      return u.pathname + u.search;
    } catch {
      return fallback;
    }
  }

  // Absolute URL: allow ONLY exact trusted Muntrume HTTPS origins
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return fallback;
    if (!TRUSTED_ORIGINS.has(u.origin.toLowerCase())) return fallback;
    if (LOOP_PATH_RE.test(u.pathname)) return fallback;
    u.hash = "";
    u.searchParams.delete("discord_error");
    u.searchParams.delete("auth_state");
    u.searchParams.delete("auth_reason");
    u.searchParams.delete("trace_id");
    return u.toString();
  } catch {
    return fallback;
  }
}

/**
 * Evaluates whether an auth-triggered redirect is allowed within the rolling retry window.
 * Caps redirects at MAX_REDIRECTS_PER_WINDOW (2) within REDIRECT_WINDOW_MS (15s) to guarantee
 * zero infinite redirect loops.
 */
export function evaluateRedirectGuard(
  prev: RedirectGuardRecord | null | undefined,
  reason: string,
  nowMs = Date.now()
): RedirectDecision {
  const cleanReason = String(reason || "auth_required").slice(0, 64);
  const activeWindow = prev && typeof prev.firstAt === "number" && nowMs - prev.firstAt < REDIRECT_WINDOW_MS;
  const count = activeWindow ? Number(prev.count || 0) + 1 : 1;
  const firstAt = activeWindow ? prev.firstAt : nowMs;
  const record: RedirectGuardRecord = { count, firstAt, lastReason: cleanReason };

  if (count > MAX_REDIRECTS_PER_WINDOW) {
    return {
      allowed: false,
      nextState: "AUTH_ERROR",
      reason: `redirect_loop_blocked:${cleanReason}`,
      record,
    };
  }
  return {
    allowed: true,
    nextState: cleanReason === "session_expired" ? "SESSION_EXPIRED" : "ANONYMOUS",
    reason: cleanReason,
    record,
  };
}

export function transitionAuthState(
  current: AuthState,
  event:
    | "START_OAUTH"
    | "SESSION_VALID"
    | "SESSION_MISSING"
    | "SESSION_INVALID"
    | "OAUTH_FAILED"
    | "LOGOUT"
    | "RESET_ERROR"
): AuthState {
  switch (event) {
    case "START_OAUTH":
      return current === "AUTHENTICATING" ? "AUTHENTICATING" : "AUTHENTICATING";
    case "SESSION_VALID":
      return "AUTHENTICATED";
    case "SESSION_MISSING":
      return "ANONYMOUS";
    case "SESSION_INVALID":
      return "SESSION_EXPIRED";
    case "OAUTH_FAILED":
      return "AUTH_ERROR";
    case "LOGOUT":
      return "ANONYMOUS";
    case "RESET_ERROR":
      return "ANONYMOUS";
    default:
      return current;
  }
}

export function buildLoginRedirectUrl(targetPath: string, reason: string, authState: AuthState = "ANONYMOUS"): string {
  const safeNext = sanitizeReturnUrl(targetPath, DEFAULT_POST_AUTH_PATH);
  const sp = new URLSearchParams();
  sp.set("next", safeNext);
  sp.set("reason", String(reason || "auth_required"));
  if (authState === "SESSION_EXPIRED" || authState === "AUTH_ERROR") {
    sp.set("auth_state", authState);
  }
  return `/login/?${sp.toString()}`;
}
