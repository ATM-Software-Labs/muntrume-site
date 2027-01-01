import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeReturnUrl,
  evaluateRedirectGuard,
  transitionAuthState,
  buildLoginRedirectUrl,
  DEFAULT_POST_AUTH_PATH,
} from "./auth-state.ts";

test("17. sanitizeReturnUrl rejects external domains, amplifyapp wildcard, protocol-relative URLs and self-loops", () => {
  assert.equal(sanitizeReturnUrl("https://evil.com/phish"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("https://evil.amplifyapp.com/steal"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("//evil.com/pwn"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("javascript:alert(1)"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("http://muntru.me/garage/"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/login/?next=/admin/"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/auth/discord"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/auth/discord/callback?code=x"), DEFAULT_POST_AUTH_PATH);
  assert.equal(sanitizeReturnUrl("/admin/?tab=directory"), "/admin/?tab=directory");
  assert.equal(sanitizeReturnUrl("https://skins.muntru.me/guide/"), "https://skins.muntru.me/guide/");
  assert.equal(sanitizeReturnUrl("https://ai.muntru.me/?auth_state=AUTH_ERROR&trace_id=123#mm_auth=tok"), "https://ai.muntru.me/");
});

test("19. Private route access without session redirects cleanly once and blocks loop after max retries", () => {
  const t0 = 1_700_000_000_000;
  const d1 = evaluateRedirectGuard(null, "admin_required", t0);
  assert.equal(d1.allowed, true);
  assert.equal(d1.record.count, 1);
  assert.equal(d1.nextState, "ANONYMOUS");

  const d2 = evaluateRedirectGuard(d1.record, "session_expired", t0 + 2_000);
  assert.equal(d2.allowed, true);
  assert.equal(d2.record.count, 2);
  assert.equal(d2.nextState, "SESSION_EXPIRED");

  const d3 = evaluateRedirectGuard(d2.record, "session_expired", t0 + 4_000);
  assert.equal(d3.allowed, false);
  assert.equal(d3.nextState, "AUTH_ERROR");
  assert.match(d3.reason, /^redirect_loop_blocked:/);

  // After rolling window expires (> 15s), redirects reset cleanly
  const d4 = evaluateRedirectGuard(d3.record, "admin_required", t0 + 20_000);
  assert.equal(d4.allowed, true);
  assert.equal(d4.record.count, 1);
});

test("20. Auth state machine transitions cleanly across ANONYMOUS -> AUTHENTICATING -> AUTHENTICATED -> SESSION_EXPIRED / LOGOUT", () => {
  let state = "ANONYMOUS";
  state = transitionAuthState(state, "START_OAUTH");
  assert.equal(state, "AUTHENTICATING");
  state = transitionAuthState(state, "SESSION_VALID");
  assert.equal(state, "AUTHENTICATED");

  const loginUrl = buildLoginRedirectUrl("/admin/?tab=users", "admin_required", "ANONYMOUS");
  assert.equal(loginUrl, "/login/?next=%2Fadmin%2F%3Ftab%3Dusers&reason=admin_required");

  const expiredUrl = buildLoginRedirectUrl("/settings/", "session_expired", "SESSION_EXPIRED");
  assert.equal(expiredUrl, "/login/?next=%2Fsettings%2F&reason=session_expired&auth_state=SESSION_EXPIRED");

  state = transitionAuthState(state, "SESSION_INVALID");
  assert.equal(state, "SESSION_EXPIRED");
  state = transitionAuthState(state, "OAUTH_FAILED");
  assert.equal(state, "AUTH_ERROR");
  state = transitionAuthState(state, "LOGOUT");
  assert.equal(state, "ANONYMOUS");
});
