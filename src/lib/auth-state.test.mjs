import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeReturnUrl,
  evaluateRedirectGuard,
  transitionAuthState,
  buildLoginRedirectUrl,
  DEFAULT_POST_AUTH_PATH,
  MAX_AUTO_RECOVERY,
} from "./auth-state.ts";

test("17. sanitizeReturnUrl rejects external domains, amplifyapp wildcard, self-loops and maps dead 404 routes", () => {
  assert.equal(sanitizeReturnUrl("https://evil.com/phish"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("https://evil.amplifyapp.com/steal"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("//evil.com/pwn"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("javascript:alert(1)"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("http://muntru.me/garage/"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/login/?next=/admin/"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/auth/discord"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/auth/discord/callback?code=x"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/paddock/sala/"), "/paddock/#sala");
  assert.equal(sanitizeReturnUrl("/dashboard/"), "/garage/");
  assert.equal(sanitizeReturnUrl("https://muntru.me/paddock/sala/"), "https://muntru.me/paddock/#sala");
  assert.equal(sanitizeReturnUrl("/admin/?tab=directory"), "/admin/?tab=directory");
  assert.equal(sanitizeReturnUrl("https://skins.muntru.me/guide/"), "https://skins.muntru.me/guide/");
  assert.equal(sanitizeReturnUrl("https://ai.muntru.me/?auth_state=AUTH_ERROR&trace_id=123#mm_auth=tok"), "https://ai.muntru.me/");
});

test("19. Centralized redirect policy enforces MAX 1 automatic recovery per attempt and emits structured transition + trace_id", () => {
  assert.equal(MAX_AUTO_RECOVERY, 1);
  const t0 = 1_700_000_000_000;
  const d1 = evaluateRedirectGuard(null, "admin_required", t0, { initialState: "ANONYMOUS", targetPath: "/admin/", traceId: "tr-001" });
  assert.equal(d1.allowed, true);
  assert.equal(d1.record.count, 1);
  assert.equal(d1.transition.initial_state, "ANONYMOUS");
  assert.equal(d1.transition.reason, "admin_required");
  assert.equal(d1.transition.result, "redirected");
  assert.equal(d1.transition.trace_id, "tr-001");
  assert.match(d1.destination, /^\/login\/\?next=%2Fadmin%2F&reason=admin_required&trace_id=tr-001$/);

  // 2nd consecutive bounce within 15s MUST be blocked immediately (max 1 automatic recovery)
  const d2 = evaluateRedirectGuard(d1.record, "session_expired", t0 + 2_000, { initialState: "SESSION_EXPIRED", targetPath: "/admin/", traceId: "tr-002" });
  assert.equal(d2.allowed, false);
  assert.equal(d2.nextState, "AUTH_ERROR");
  assert.equal(d2.transition.result, "blocked_loop");
  assert.equal(d2.transition.trace_id, "tr-002");
  assert.match(d2.reason, /^redirect_loop_blocked:/);

  // After rolling window expires (> 15s), redirects reset cleanly
  const d3 = evaluateRedirectGuard(d2.record, "admin_required", t0 + 20_000, { targetPath: "/admin/" });
  assert.equal(d3.allowed, true);
  assert.equal(d3.record.count, 1);
});

test("20. Auth state machine transitions cleanly across ANONYMOUS -> AUTHENTICATING -> AUTHENTICATED -> SESSION_EXPIRED / LOGOUT", () => {
  let state = "ANONYMOUS";
  state = transitionAuthState(state, "START_OAUTH");
  assert.equal(state, "AUTHENTICATING");
  state = transitionAuthState(state, "SESSION_VALID");
  assert.equal(state, "AUTHENTICATED");

  const loginUrl = buildLoginRedirectUrl("/admin/?tab=users", "admin_required", "ANONYMOUS", "tid-99");
  assert.equal(loginUrl, "/login/?next=%2Fadmin%2F%3Ftab%3Dusers&reason=admin_required&trace_id=tid-99");

  const expiredUrl = buildLoginRedirectUrl("/settings/", "session_expired", "SESSION_EXPIRED");
  assert.equal(expiredUrl, "/login/?next=%2Fsettings%2F&reason=session_expired&auth_state=SESSION_EXPIRED");

  state = transitionAuthState(state, "SESSION_INVALID");
  assert.equal(state, "SESSION_EXPIRED");
  state = transitionAuthState(state, "OAUTH_FAILED");
  assert.equal(state, "AUTH_ERROR");
  state = transitionAuthState(state, "LOGOUT");
  assert.equal(state, "ANONYMOUS");
});
