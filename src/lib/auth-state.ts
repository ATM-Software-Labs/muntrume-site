/**
 * Muntrume Centralized Auth State Machine & Redirect Policy.
 *
 * Guarantees:
 * - Maximum ONE (1) automatic recovery redirect per login attempt (`MAX_AUTO_RECOVERY = 1`).
 * - Every transition records `{ initial_state, reason, destination, result, trace_id, ts }`.
 * - Rejects external redirects, self-loops (`/login/`, `/auth/discord/*`), and known dead-end 404 routes (`/paddock/sala/`, `/dashboard/`).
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
  lastTraceId: string;
}

export interface AuthTransition {
  initial_state: AuthState;
  reason: string;
  destination: string;
  result: "redirected" | "blocked_loop" | "completed" | "error_displayed";
  trace_id: string;
  ts: number;
}

export interface RedirectDecision {
  allowed: boolean;
  nextState: AuthState;
  reason: string;
  destination: string;
  trace_id: string;
  record: RedirectGuardRecord;
  transition: AuthTransition;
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
const DEAD_ROUTE_MAP: Array<[RegExp, string]> = [
  [/^\/paddock\/sala\/?$/i, "/paddock/#sala"],
  [/^\/dashboard\/?$/i, "/garage/"],
];

export const DEFAULT_POST_AUTH_PATH = "/garage/";
export const MAX_AUTO_RECOVERY = 1;
export const REDIRECT_WINDOW_MS = 15_000;

export function generateAuthTraceId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function normalizeKnownDeadRoute(pathname: string): string {
  for (const [rx, replacement] of DEAD_ROUTE_MAP) {
    if (rx.test(pathname)) return replacement;
  }
  return pathname;
}

/**
 * Sanitizes a return / `next` URL so external or manipulative redirects are ALWAYS rejected,
 * self-redirect loops fall back to `/garage/`, and legacy nonexistent routes map to live 200 routes.
 */
export function sanitizeReturnUrl(rawNext: string | null | undefined, fallback = DEFAULT_POST_AUTH_PATH): string {
  const raw = String(rawNext || "").trim();
  if (!raw || raw.includes("\\") || /[\r\n\0]/.test(raw)) return fallback;

  if (raw.startsWith("/") && !raw.startsWith("//")) {
    try {
      const u = new URL(raw, "https://muntru.me");
      if (u.origin !== "https://muntru.me") return fallback;
      if (LOOP_PATH_RE.test(u.pathname)) return fallback;
      const mapped = normalizeKnownDeadRoute(u.pathname);
      if (mapped !== u.pathname) return mapped;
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

  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return fallback;
    if (!TRUSTED_ORIGINS.has(u.origin.toLowerCase())) return fallback;
    if (LOOP_PATH_RE.test(u.pathname)) return fallback;
    if (u.origin.toLowerCase() === "https://muntru.me") {
      const mapped = normalizeKnownDeadRoute(u.pathname);
      if (mapped !== u.pathname) return `https://muntru.me${mapped}`;
    }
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

export function buildLoginRedirectUrl(
  targetPath: string,
  reason: string,
  authState: AuthState = "ANONYMOUS",
  traceId?: string
): string {
  const safeNext = sanitizeReturnUrl(targetPath, DEFAULT_POST_AUTH_PATH);
  const sp = new URLSearchParams();
  sp.set("next", safeNext);
  sp.set("reason", String(reason || "auth_required"));
  if (authState === "SESSION_EXPIRED" || authState === "AUTH_ERROR") {
    sp.set("auth_state", authState);
  }
  if (traceId) sp.set("trace_id", traceId);
  return `/login/?${sp.toString()}`;
}

/**
 * Evaluates whether an auth-triggered redirect is allowed within the rolling window.
 * Enforces MAXIMUM ONE (1) automatic recovery redirect per login attempt.
 */
export function evaluateRedirectGuard(
  prev: RedirectGuardRecord | null | undefined,
  reason: string,
  nowMs = Date.now(),
  opts: { initialState?: AuthState; targetPath?: string; traceId?: string } = {}
): RedirectDecision {
  const cleanReason = String(reason || "auth_required").slice(0, 64);
  const traceId = opts.traceId || generateAuthTraceId();
  const initialState: AuthState = opts.initialState || (cleanReason === "session_expired" ? "SESSION_EXPIRED" : "ANONYMOUS");
  const activeWindow = prev && typeof prev.firstAt === "number" && nowMs - prev.firstAt < REDIRECT_WINDOW_MS;
  const count = activeWindow ? Number(prev.count || 0) + 1 : 1;
  const firstAt = activeWindow ? prev.firstAt : nowMs;
  const record: RedirectGuardRecord = { count, firstAt, lastReason: cleanReason, lastTraceId: traceId };

  if (count > MAX_AUTO_RECOVERY) {
    const blockedReason = `redirect_loop_blocked:${cleanReason}`;
    return {
      allowed: false,
      nextState: "AUTH_ERROR",
      reason: blockedReason,
      destination: "stay:error_screen",
      trace_id: traceId,
      record,
      transition: {
        initial_state: initialState,
        reason: blockedReason,
        destination: "stay:error_screen",
        result: "blocked_loop",
        trace_id: traceId,
        ts: nowMs,
      },
    };
  }

  const nextState: AuthState = cleanReason === "session_expired" ? "SESSION_EXPIRED" : "ANONYMOUS";
  const dest = buildLoginRedirectUrl(opts.targetPath || DEFAULT_POST_AUTH_PATH, cleanReason, nextState, traceId);
  return {
    allowed: true,
    nextState,
    reason: cleanReason,
    destination: dest,
    trace_id: traceId,
    record,
    transition: {
      initial_state: initialState,
      reason: cleanReason,
      destination: dest,
      result: "redirected",
      trace_id: traceId,
      ts: nowMs,
    },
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
      return "AUTHENTICATING";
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
