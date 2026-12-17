import test from "node:test";
import assert from "node:assert/strict";
import { maybeTriggerNewsletter, NEWSLETTER_TRIGGER_KEY, NEWSLETTER_URL, formatNewsletterResult } from "../../workers/muntru-bot/newsletter-trigger.mjs";
import { buildOwnerDigestEmbed } from "../../workers/muntru-bot/owner-digest.mjs";

function memStore() { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; }
function fakeFetch(calls, status = 200) {
  return async (url, init) => { calls.push({ url, init }); return { ok: status >= 200 && status < 300, status }; };
}
const ENV = { NEWSLETTER_TRIGGER_ENABLED: "1", NEWSLETTER_CRON_SECRET: "test-secret" };

test("triggers once per Madrid day at 10:00 with the internal secret header", async () => {
  const store = memStore(); const calls = [];
  let t = Date.parse("2026-12-16T09:05:00Z"); // 10:05 Madrid winter
  const now = () => t;
  assert.equal((await maybeTriggerNewsletter({ env: ENV, store, fetchFn: fakeFetch(calls), now })).action, "triggered");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, NEWSLETTER_URL);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers["X-Internal-Secret"], "test-secret");
  t += 60_000;
  assert.equal((await maybeTriggerNewsletter({ env: ENV, store, fetchFn: fakeFetch(calls), now })).reason, "already_done_today");
  assert.equal(calls.length, 1);
  t = Date.parse("2026-12-17T09:10:00Z");
  assert.equal((await maybeTriggerNewsletter({ env: ENV, store, fetchFn: fakeFetch(calls), now })).action, "triggered");
  assert.equal(calls.length, 2);
});

test("does nothing outside 10:00 Madrid (summer included) or when disabled", async () => {
  const store = memStore(); const calls = [];
  assert.equal((await maybeTriggerNewsletter({ env: ENV, store, fetchFn: fakeFetch(calls), now: () => Date.parse("2026-12-16T08:05:00Z") })).reason, "not_time"); // 09:05 Madrid
  assert.equal((await maybeTriggerNewsletter({ env: ENV, store, fetchFn: fakeFetch(calls), now: () => Date.parse("2026-12-16T10:05:00Z") })).action, "triggered"); // 11:05 Madrid: same-day catch-up
  assert.equal((await maybeTriggerNewsletter({ env: ENV, store, fetchFn: fakeFetch(calls), now: () => Date.parse("2027-07-01T08:05:00Z") })).action, "triggered");
  assert.equal((await maybeTriggerNewsletter({ env: { ...ENV, NEWSLETTER_TRIGGER_ENABLED: "0" }, store, fetchFn: fakeFetch(calls), now: () => Date.parse("2027-07-02T08:05:00Z") })).reason, "disabled");
  assert.equal(calls.length, 2);
});

test("failures are logged, retried at most 3 times, missing secret never calls", async () => {
  const store = memStore(); const calls = []; const logs = [];
  let t = Date.parse("2026-12-16T09:01:00Z");
  const now = () => t;
  const run = (env = ENV, status = 500) => maybeTriggerNewsletter({ env, store, fetchFn: fakeFetch(calls, status), now, log: (o) => logs.push(o) });
  assert.equal((await run()).action, "failed");
  assert.equal((await run()).reason, "retry_gap");
  t += 6 * 60_000; assert.equal((await run()).action, "failed");
  t += 6 * 60_000; assert.equal((await run()).action, "failed");
  t += 6 * 60_000; assert.equal((await run()).reason, "max_attempts");
  assert.equal(calls.length, 3);
  assert.equal(logs.filter((l) => l.msg === "newsletter_trigger_failed").length, 3);
  const s2 = memStore(); const c2 = [];
  const r = await maybeTriggerNewsletter({ env: { NEWSLETTER_TRIGGER_ENABLED: "1" }, store: s2, fetchFn: fakeFetch(c2), now });
  assert.equal(r.error, "missing_secret");
  assert.equal(c2.length, 0);
  assert.equal(s2.m.get(NEWSLETTER_TRIGGER_KEY).ok, false);
});

test("owner digest shows the newsletter result line", () => {
  const e = buildOwnerDigestEmbed(null, { newsletter: { ok: true, status: 200, at: "2026-12-16T09:01:00Z" } });
  const f = e.fields.find((x) => x.name === "Newsletter diaria (10:00)");
  assert.match(f.value, /^OK/);
  assert.match(formatNewsletterResult(null), /sin ejecuciones/);
  assert.match(formatNewsletterResult({ ok: false, error: "http_500", at: "2026-12-16T09:01:00Z", attempts: 2 }), /falló.*http_500/);
});
