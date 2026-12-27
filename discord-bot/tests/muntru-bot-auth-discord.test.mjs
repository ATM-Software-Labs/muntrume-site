import { test } from "node:test";
import assert from "node:assert/strict";
import {
  handleDiscordCallback,
  handleDiscordLogin,
  mapUpstreamAuthStatus,
  rewriteSsoCookie,
  signTokenPayload,
  getSessionSecret,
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

async function signedState(mode = "web") {
  const secret = getSessionSecret(env);
  const nonce = "nonce-test-123456";
  const token = await signTokenPayload(
    { nonce, mode, next: "https://muntru.me/login/", guest_key: "", exp: Date.now() + 60_000 },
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

test("mapUpstreamAuthStatus keeps 401/403/503 and never returns generic 502", () => {
  assert.equal(mapUpstreamAuthStatus(401), 401);
  assert.equal(mapUpstreamAuthStatus(403), 403);
  assert.equal(mapUpstreamAuthStatus(503), 503);
  assert.equal(mapUpstreamAuthStatus(502), 503);
  assert.equal(mapUpstreamAuthStatus(404), 503);
  assert.equal(mapUpstreamAuthStatus(500), 503);
});

test("rewriteSsoCookie forwards mm_sso_tk onto Domain=.muntru.me", () => {
  const rewritten = rewriteSsoCookie("mm_sso_tk=abc.def; Path=/; HttpOnly");
  assert.match(rewritten, /^mm_sso_tk=abc\.def/);
  assert.match(rewritten, /Domain=\.muntru\.me/);
  assert.match(rewritten, /Secure/);
  assert.equal(rewriteSsoCookie("muntru_session=panel; Path=/"), "");
});

test("web Discord callback forwards Set-Cookie mm_sso_tk and does not set panel cookie", async () => {
  const { nonce, token } = await signedState("web");
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.includes("/oauth2/token")) {
      return { ok: true, json: async () => ({ access_token: "discord-access" }) };
    }
    if (href.includes("/users/@me")) {
      return { ok: true, json: async () => ({ id: "42", username: "pilot", global_name: "Pilot", verified: true, email: "p@muntru.me" }) };
    }
    if (href.includes("/api/bot/discord-session")) {
      return {
        ok: true,
        status: 200,
        headers: {
          getSetCookie: () => ["mm_sso_tk=vault-session-token; Path=/; Secure; SameSite=Lax"],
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
  const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("Set-Cookie")];
  const joined = cookies.join("\n");
  assert.match(joined, /mm_sso_tk=vault-session-token/);
  assert.match(joined, /Domain=\.muntru\.me/);
  assert.doesNotMatch(joined, /muntru_session=/);
  assert.equal(res.headers.get("X-Trace-Id"), "trace-from-api");
});

test("web Discord callback maps vault 401/403/503 and includes trace_id", async () => {
  for (const [upstream, expected] of [[401, 401], [403, 403], [503, 503], [502, 503], [404, 503]]) {
    const { nonce, token } = await signedState("web");
    const fetchImpl = async (url) => {
      const href = String(url);
      if (href.includes("/oauth2/token")) return { ok: true, json: async () => ({ access_token: "discord-access" }) };
      if (href.includes("/users/@me")) return { ok: true, json: async () => ({ id: "42", username: "pilot" }) };
      return {
        ok: false,
        status: upstream,
        headers: { get: () => null },
        json: async () => ({ error: `vault_${upstream}`, trace_id: `tid-${upstream}` }),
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

test("Discord login 503 includes trace_id when OAuth is not configured", async () => {
  const res = await handleDiscordLogin(
    new Request("https://bot.muntru.me/auth/discord?mode=web", { headers: { Accept: "application/json", "X-Trace-Id": "login-trace-01" } }),
    { DISCORD_CLIENT_ID: "x" }
  );
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.trace_id, "login-trace-01");
  assert.equal(res.headers.get("X-Trace-Id"), "login-trace-01");
});
