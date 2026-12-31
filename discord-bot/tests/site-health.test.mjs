import test from "node:test";
import assert from "node:assert/strict";
import { runSiteHealthWatch, SITE_HEALTH_URLS, formatHealthAlert, probeUrl } from "../../workers/muntru-bot/site-health.mjs";

const OWNER = "1056428300588818432";
function memStore() { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; }
function fakeApi(calls) {
  return async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "dm1", recipients: [{ id: body.recipient_id }] } };
    return { ok: true, status: 200, data: { id: "msg1" } };
  };
}

test("health watcher probes the five public URLs with no-cache and expects 200", async () => {
  assert.equal(SITE_HEALTH_URLS.length, 5);
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, headers: init.headers });
    return { status: url.includes("robots") ? 503 : 200 };
  };
  const probe = await probeUrl("https://muntru.me/robots.txt", fetchImpl);
  assert.equal(probe.up, false);
  assert.equal(seen[0].headers["Cache-Control"], "no-cache");
});

test("DM only on state change, 30 min cooldown per URL, first sample is silent", async () => {
  const store = memStore();
  const calls = [];
  let robots = 200;
  const fetchImpl = async (url) => ({ status: String(url).includes("robots") ? robots : 200 });
  const env = { OWNER_USER_ID: OWNER };
  const first = await runSiteHealthWatch({ store, api: fakeApi(calls), env, fetchImpl, now: () => 1_000 });
  assert.equal(first.alerts.length, 0);
  robots = 503;
  const down = await runSiteHealthWatch({ store, api: fakeApi(calls), env, fetchImpl, now: () => 2_000 });
  assert.equal(down.alerts.length, 1);
  assert.match(calls.find((c) => c.body && c.body.content).body.content, /caido/);
  const again = await runSiteHealthWatch({ store, api: fakeApi(calls), env, fetchImpl, now: () => 3_000 });
  assert.equal(again.alerts.length, 0);
  robots = 200;
  const up = await runSiteHealthWatch({ store, api: fakeApi(calls), env, fetchImpl, now: () => 2_000 + 31 * 60_000 });
  assert.equal(up.alerts.length, 1);
  assert.match(formatHealthAlert({ url: "https://muntru.me/", up: true, status: 200 }), /recuperado/);
});
