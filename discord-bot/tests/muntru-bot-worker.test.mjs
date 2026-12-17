import { test } from "node:test";
import assert from "node:assert/strict";
import { verifySignature } from "../../workers/muntru-bot/verify.mjs";
import { renderBotLandingHtml, renderBotPanelHtml } from "../../workers/muntru-bot/landing.mjs";
import {
  signTokenPayload,
  verifyTokenPayload,
  getSessionSecret,
  requirePanelAuth,
  handleDiscordLogin,
  handleLogout,
  SESSION_COOKIE_NAME,
} from "../../workers/muntru-bot/auth.mjs";
import { getActiveWindowStatus } from "../../workers/muntru-bot/schedule-window.mjs";

const hex = (u8) => Array.from(new Uint8Array(u8), (b) => b.toString(16).padStart(2, "0")).join("");

test("muntru-bot worker: Ed25519 signature verification (valid, tampered, stale)", async () => {
  const kp = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const pub = hex(await crypto.subtle.exportKey("raw", kp.publicKey));
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ type: 1 });
  const sig = hex(await crypto.subtle.sign({ name: "Ed25519" }, kp.privateKey, new TextEncoder().encode(ts + body)));
  assert.equal(await verifySignature(pub, sig, ts, body), true);
  assert.equal(await verifySignature(pub, sig, ts, body + " "), false);
  assert.equal(await verifySignature(pub, sig, String(Number(ts) - 3600), body), false);
  assert.equal(await verifySignature(pub, "zz", ts, body), false);
  assert.equal(await verifySignature(pub, null, ts, body), false);
});

test("muntru-bot landing & panel: renders Comenzar -> /panel, SEO tags, 0 secrets and 0 D1 reads", () => {
  const landing = renderBotLandingHtml({});
  assert.match(landing, /href="\/panel"/);
  assert.match(landing, /Comenzar/);
  assert.match(landing, /property="og:title"/);
  assert.match(landing, /name="twitter:card"/);
  assert.match(landing, /rel="canonical"/);
  assert.match(landing, /0xE1251B/);
  assert.match(landing, /0x0057B8/);
  assert.doesNotMatch(landing, /\bhymo\b/i);

  const panel = renderBotPanelHtml({});
  assert.match(panel, /Panel de administración/);
  assert.match(panel, /href="\/auth\/discord"/);
  assert.match(panel, /href="\/auth\/logout"/);
  assert.match(panel, /\/api\/panel\/radar-config/);
  assert.match(panel, /\/api\/panel\/bop-sync/);
  assert.doesNotMatch(panel, /DISCORD_BOT_TOKEN|DISCORD_CLIENT_SECRET/);
});

test("muntru-bot auth: enforces signed HttpOnly Discord OAuth2 session and rejects unauthenticated panel calls", async () => {
  const env = {
    DISCORD_CLIENT_ID: "1581452035994292278",
    DISCORD_CLIENT_SECRET: "test_oauth_secret_only_in_test",
    SESSION_SECRET: "test_session_secret_only_in_test",
  };
  // Unauthenticated request -> 401
  const unauth = await requirePanelAuth(new Request("https://bot.muntru.me/api/panel/state"), env);
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 401);

  // Login redirect -> 302 to Discord OAuth2 with HttpOnly state cookie
  const loginRes = await handleDiscordLogin(new Request("https://bot.muntru.me/auth/discord"), env);
  assert.equal(loginRes.status, 302);
  assert.match(loginRes.headers.get("Location") || "", /discord\.com\/oauth2\/authorize/);
  assert.match(loginRes.headers.get("Set-Cookie") || "", /HttpOnly/i);
  assert.match(loginRes.headers.get("Set-Cookie") || "", /SameSite=Lax/i);

  // Signed admin session cookie -> authorized
  const secret = getSessionSecret(env);
  const tok = await signTokenPayload({ uid: "12345", username: "alberto", isAdmin: true, exp: Date.now() + 60_000 }, secret);
  assert.equal((await verifyTokenPayload(tok, secret))?.uid, "12345");
  const authed = await requirePanelAuth(
    new Request("https://bot.muntru.me/api/panel/state", { headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(tok)}` } }),
    env
  );
  assert.equal(authed.ok, true);
  assert.equal(authed.mode, "session");

  // Non-admin session cookie -> rejected
  const nonAdminTok = await signTokenPayload({ uid: "99999", username: "guest", isAdmin: false, exp: Date.now() + 60_000 }, secret);
  const denied = await requirePanelAuth(
    new Request("https://bot.muntru.me/api/panel/state", { headers: { Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(nonAdminTok)}` } }),
    env
  );
  assert.equal(denied.ok, false);

  // Logout -> clears cookie
  const logoutRes = handleLogout(new Request("https://bot.muntru.me/auth/logout"), env);
  assert.equal(logoutRes.status, 302);
  assert.match(logoutRes.headers.get("Set-Cookie") || "", /Max-Age=0/i);
});

test("muntru-bot schedule-window: active 08:00-01:00 Europe/Madrid and sleep 01:00-08:00", () => {
  // Winter CET (UTC+1): 07:30 UTC -> 08:30 Madrid (active)
  const wActive = getActiveWindowStatus({ now: new Date("2026-12-14T07:30:00Z") });
  assert.equal(wActive.isActive, true);
  assert.equal(wActive.mode, "active");
  assert.equal(wActive.timeZone, "Europe/Madrid");

  // Winter CET (UTC+1): 23:30 UTC -> 00:30 Madrid (still active before 01:00)
  const wLateActive = getActiveWindowStatus({ now: new Date("2026-12-14T23:30:00Z") });
  assert.equal(wLateActive.isActive, true);
  assert.equal(wLateActive.mode, "active");

  // Winter CET (UTC+1): 00:15 UTC -> 01:15 Madrid (sleep until 08:00)
  const wSleepNight = getActiveWindowStatus({ now: new Date("2026-12-15T00:15:00Z") });
  assert.equal(wSleepNight.isActive, false);
  assert.equal(wSleepNight.mode, "sleep");
  assert.ok(wSleepNight.msUntilNextActive > 6 * 3600 * 1000);

  // Winter CET (UTC+1): 06:30 UTC -> 07:30 Madrid (sleep ~30 min until 08:00)
  const wSleepMorning = getActiveWindowStatus({ now: new Date("2026-12-15T06:30:00Z") });
  assert.equal(wSleepMorning.isActive, false);
  assert.equal(wSleepMorning.msUntilNextActive, 30 * 60_000);
});
