import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  handleDiscordCallback,
  handleDiscordLogin,
  handleLogout,
  mapUpstreamAuthStatus,
  rewriteSsoCookie,
  buildSsoCookieFromToken,
  sanitizeNextUrl,
  signTokenPayload,
  getSessionSecret,
  resetConsumedNoncesForTest,
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE_NAME,
  SSO_COOKIE_NAME,
  AUTH_DB_BINDING,
  VAULT_DB_BINDING,
} from "../../workers/muntru-bot/auth.mjs";

const env = {
  DISCORD_CLIENT_ID: "1581452035994292278",
  DISCORD_CLIENT_SECRET: "test_oauth_secret_only_in_test",
  SESSION_SECRET: "test_session_secret_only_in_test",
  DISCORD_BOT_TOKEN: "test_bot_token_only_in_test",
  BOT_GUEST_SECRET: "test_guest_secret_only_in_test",
  MUNTRU_API_ORIGIN: "https://api.muntru.me",
  BOT_PUBLIC_URL: "https://bot.muntru.me",
};

beforeEach(() => {
  resetConsumedNoncesForTest();
});

async function signedState(mode = "web", { next = "https://muntru.me/garage/", expOffsetMs = 60_000, nonce = `nonce-${Math.random().toString(36).slice(2)}` } = {}) {
  const secret = getSessionSecret(env);
  const token = await signTokenPayload(
    { nonce, mode, next, guest_key: "", trace_id: "trace-test-001", exp: Date.now() + expOffsetMs },
    secret
  );
  return { nonce, token };
}

test("auth bindings stay separated: muntrume_auth vs muntrume_vault", () => {
  assert.equal(AUTH_DB_BINDING, "muntrume_auth");
  assert.equal(VAULT_DB_BINDING, "muntrume_vault");
  assert.notEqual(AUTH_DB_BINDING, VAULT_DB_BINDING);
  assert.equal(SSO_COOKIE_NAME, "mm_sso_tk");
  assert.equal(SESSION_COOKIE_NAME, "muntru_session");
});

test("mapUpstreamAuthStatus preserves 401/403/409/503 and never returns generic 502", () => {
  assert.equal(mapUpstreamAuthStatus(401), 401);
  assert.equal(mapUpstreamAuthStatus(403), 403);
  assert.equal(mapUpstreamAuthStatus(409), 409);
  assert.equal(mapUpstreamAuthStatus(503), 503);
  assert.equal(mapUpstreamAuthStatus(502), 503);
  assert.equal(mapUpstreamAuthStatus(404), 503);
  assert.equal(mapUpstreamAuthStatus(500), 503);
});

test("rewriteSsoCookie and buildSsoCookieFromToken ALWAYS enforce HttpOnly, Secure, SameSite=Lax, Domain=.muntru.me", () => {
  const rewritten = rewriteSsoCookie("mm_sso_tk=abc.def; Path=/");
  assert.match(rewritten, /^mm_sso_tk=abc\.def/);
  assert.match(rewritten, /Domain=\.muntru\.me/);
  assert.match(rewritten, /Secure/);
  assert.match(rewritten, /HttpOnly/);
  assert.match(rewritten, /SameSite=Lax/);
  assert.equal(rewriteSsoCookie("muntru_session=panel; Path=/"), "");

  const built = buildSsoCookieFromToken("tok.123");
  assert.match(built, /HttpOnly/);
  assert.match(built, /Secure/);
  assert.match(built, /SameSite=Lax/);
  assert.match(built, /Domain=\.muntru\.me/);
});

// Test 17: External manipulated redirect URLs and loop paths rejected
test("17. Redirección externa manipulada y rutas bucle (/login, /auth/discord) son bloqueadas", async () => {
  assert.equal(sanitizeNextUrl("https://evil.com/steal"), "https://muntru.me/garage/");
  assert.equal(sanitizeNextUrl("https://attacker.amplifyapp.com/pwn"), "https://muntru.me/garage/");
  assert.equal(sanitizeNextUrl("//evil.com/phish"), "https://muntru.me/garage/");
  assert.equal(sanitizeNextUrl("javascript:alert(1)"), "https://muntru.me/garage/");
  assert.equal(sanitizeNextUrl("https://muntru.me/login/"), "https://muntru.me/garage/");
  assert.equal(sanitizeNextUrl("/auth/discord"), "https://muntru.me/garage/");
  assert.equal(sanitizeNextUrl("/garage/?car=gt3"), "https://muntru.me/garage/?car=gt3");
  assert.equal(sanitizeNextUrl("https://skins.muntru.me/guide/"), "https://skins.muntru.me/guide/");

  const loginRes = await handleDiscordLogin(
    new Request("https://bot.muntru.me/auth/discord?mode=web&next=https%3A%2F%2Fevil.com%2Fphish"),
    env
  );
  assert.equal(loginRes.status, 302);
  const loc = new URL(loginRes.headers.get("Location"));
  assert.equal(loc.origin, "https://discord.com");
  assert.equal(loc.searchParams.get("scope"), "identify email");
  assert.equal(loc.searchParams.get("redirect_uri"), "https://bot.muntru.me/auth/discord/callback");
  assert.ok((loc.searchParams.get("state") || "").length >= 32);
});

// Test 20: Successful web callback emits HttpOnly cookie, ZERO token in redirect URL, and cleans state cookie
test("20. Callback web válido emite HttpOnly mm_sso_tk, NO filtra token en Location y redirige a destino permitido", async () => {
  const { nonce, token } = await signedState("web", { next: "https://muntru.me/garage/" });
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.includes("/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "discord-access-secret" }) };
    }
    if (href.includes("/users/@me")) {
      return { ok: true, json: async () => ({ id: "123456789012345678", username: "pilot", global_name: "Pilot", verified: true, email: "p@muntru.me" }) };
    }
    if (href.includes("/api/bot/discord-session")) {
      return {
        ok: true,
        status: 200,
        headers: {
          getSetCookie: () => ["mm_sso_tk=vault-session-token; Path=/; HttpOnly; Secure; SameSite=Lax"],
          get: (name) => (String(name).toLowerCase() === "x-trace-id" ? "trace-from-api" : null),
        },
        json: async () => ({ token: "vault-session-token", user: { name: "Pilot" }, trace_id: "trace-from-api" }),
      };
    }
    throw new Error("unexpected fetch " + href);
  };
  const res = await handleDiscordCallback(
    new Request(`https://bot.muntru.me/auth/discord/callback?code=ok&state=${nonce}`, {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(token)}`, Accept: "text/html" },
    }),
    env,
    fetchImpl
  );
  assert.equal(res.status, 302);
  const location = res.headers.get("Location") || "";
  assert.match(location, /^https:\/\/muntru\.me\/garage\/\?auth_ok=1$/);
  assert.doesNotMatch(location, /vault-session-token|mm_auth|discord-access/i, "No token may ever appear in redirect URL");

  const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("Set-Cookie")];
  const joined = cookies.join("\n");
  assert.match(joined, /mm_sso_tk=vault-session-token/);
  assert.match(joined, /HttpOnly/);
  assert.match(joined, /Domain=\.muntru\.me/);
  assert.match(joined, /muntru_oauth_state=.*Max-Age=0/);
  assert.doesNotMatch(joined, /muntru_session=/);
  assert.equal(res.headers.get("X-Trace-Id"), "trace-from-api");
});

// Test 5: Repeated callback with same state rejected with 409 (replay protection)
test("5. Callback repetido con el mismo state es rechazado con 409 oauth_state_replayed", async () => {
  const { nonce, token } = await signedState("web");
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.includes("/oauth2/token")) return { ok: true, json: async () => ({ access_token: "acc" }) };
    if (href.includes("/users/@me")) return { ok: true, json: async () => ({ id: "123456789012345678", username: "pilot" }) };
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ token: "tk1", user: { name: "Pilot" } }) };
  };
  const makeReq = () =>
    new Request(`https://bot.muntru.me/auth/discord/callback?code=ok&state=${nonce}`, {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(token)}`, Accept: "application/json" },
    });
  const first = await handleDiscordCallback(makeReq(), env, fetchImpl);
  assert.equal(first.status, 302);
  const replay = await handleDiscordCallback(makeReq(), env, fetchImpl);
  assert.equal(replay.status, 409);
  const body = await replay.json();
  assert.equal(body.error, "oauth_state_replayed");
  assert.equal(body.state, "AUTH_ERROR");
});

// Test 6 & 7: Incorrect state and expired state
test("6 y 7. State incorrecto o expirado devuelve 401 invalid_oauth_state y limpia la cookie de state", async () => {
  const { token } = await signedState("web", { nonce: "expected-nonce" });
  const badStateRes = await handleDiscordCallback(
    new Request("https://bot.muntru.me/auth/discord/callback?code=abc&state=wrong-nonce", {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(token)}`, Accept: "application/json" },
    }),
    env
  );
  assert.equal(badStateRes.status, 401);
  assert.equal((await badStateRes.json()).error, "invalid_oauth_state");
  assert.match(badStateRes.headers.get("Set-Cookie") || "", /muntru_oauth_state=.*Max-Age=0/);

  const expired = await signedState("web", { expOffsetMs: -5_000 });
  const expRes = await handleDiscordCallback(
    new Request(`https://bot.muntru.me/auth/discord/callback?code=abc&state=${expired.nonce}`, {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(expired.token)}`, Accept: "application/json" },
    }),
    env
  );
  assert.equal(expRes.status, 401);
  assert.equal((await expRes.json()).error, "invalid_oauth_state");
});

// Test 8: Invalid authorization code & Discord access_denied
test("8. Authorization code inválido (400 Discord) y cancelación (access_denied) devuelven error recuperable 401 sin reiniciar OAuth", async () => {
  const denied = await handleDiscordCallback(
    new Request("https://bot.muntru.me/auth/discord/callback?error=access_denied", {
      headers: { Accept: "application/json" },
    }),
    env
  );
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).error, "discord_access_denied");

  const { nonce, token } = await signedState("web");
  const badCode = await handleDiscordCallback(
    new Request(`https://bot.muntru.me/auth/discord/callback?code=bad&state=${nonce}`, {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(token)}`, Accept: "application/json" },
    }),
    env,
    async () => ({ ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) })
  );
  assert.equal(badCode.status, 401);
  assert.equal((await badCode.json()).error, "discord_token_exchange_failed");
});

// Test 9 & 10: Discord API unavailable + timeout during provisioning
test("9 y 10. Discord API no disponible y timeout durante provisioning devuelven 503 recuperable con trace_id", async () => {
  const s1 = await signedState("web");
  const discordDown = await handleDiscordCallback(
    new Request(`https://bot.muntru.me/auth/discord/callback?code=ok&state=${s1.nonce}`, {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(s1.token)}`, Accept: "application/json" },
    }),
    env,
    async () => { throw new Error("network_down"); }
  );
  assert.equal(discordDown.status, 503);
  assert.equal((await discordDown.json()).error, "discord_unavailable");

  const s2 = await signedState("web");
  const provTimeout = await handleDiscordCallback(
    new Request(`https://bot.muntru.me/auth/discord/callback?code=ok&state=${s2.nonce}`, {
      headers: { Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(s2.token)}`, Accept: "application/json" },
    }),
    env,
    async (url) => {
      const href = String(url);
      if (href.includes("/oauth2/token")) return { ok: true, json: async () => ({ access_token: "acc" }) };
      if (href.includes("/users/@me")) return { ok: true, json: async () => ({ id: "123456789012345678", username: "pilot" }) };
      throw new Error("fetch_timeout");
    }
  );
  assert.equal(provTimeout.status, 503);
  const ptBody = await provTimeout.json();
  assert.equal(ptBody.error, "provisioning_timeout");
  assert.ok(ptBody.trace_id);
});

test("web Discord callback maps vault 401/403/409/503 and includes trace_id", async () => {
  for (const [upstream, expected] of [[401, 401], [403, 403], [409, 409], [503, 503], [502, 503], [404, 503]]) {
    const { nonce, token } = await signedState("web");
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes("/oauth2/token")) return { ok: true, json: async () => ({ access_token: "discord-access" }) };
      if (href.includes("/users/@me")) return { ok: true, json: async () => ({ id: "123456789012345678", username: "pilot" }) };
      return {
        ok: false,
        status: upstream,
        headers: { get: () => null },
        json: async () => ({ error_code: `vault_${upstream}`, error: `vault_${upstream}`, trace_id: `tid-${upstream}` }),
      };
    };
    const res = await handleDiscordCallback(
      new Request(`https://bot.muntru.me/auth/discord/callback?code=ok&state=${nonce}`, {
        headers: {
          Cookie: `${OAUTH_STATE_COOKIE}=${encodeURIComponent(token)}`,
          Accept: "application/json",
        },
      }),
      env,
      fetchImpl
    );
    assert.equal(res.status, expected, `upstream ${upstream}`);
    const body = await res.json();
    assert.equal(body.trace_id, `tid-${upstream}`);
    assert.match(String(body.message), new RegExp(`vault_${upstream}`));
    assert.notEqual(res.status, 502);
  }
});

test("Discord login 503 includes trace_id when OAuth is not configured & logout clears session cookie", async () => {
  const res = await handleDiscordLogin(
    new Request("https://bot.muntru.me/auth/discord?mode=web", { headers: { Accept: "application/json", "X-Trace-Id": "login-trace-01" } }),
    { DISCORD_CLIENT_ID: "x" }
  );
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.trace_id, "login-trace-01");
  assert.equal(res.headers.get("X-Trace-Id"), "login-trace-01");

  const lo = handleLogout(new Request("https://bot.muntru.me/auth/logout", { headers: { Accept: "application/json" } }), env);
  assert.equal(lo.status, 200);
  assert.match(lo.headers.get("Set-Cookie") || "", /muntru_session=;.*Max-Age=0/);
});
