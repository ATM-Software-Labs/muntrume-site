import test from "node:test";
import assert from "node:assert/strict";
import {
  maybeTriggerNewsletter, NEWSLETTER_TRIGGER_KEY, NEWSLETTER_DEFAULT_CHANNEL, formatNewsletterResult, buildNewsletter,
  parseTeamDispatches, sendNewsletterEmail, resolveTestRecipient,
} from "../../workers/muntru-bot/newsletter-trigger.mjs";
import { buildOwnerDigestEmbed } from "../../workers/muntru-bot/owner-digest.mjs";
import { readFileSync } from "node:fs";

function memStore() { const m = new Map(); const writes = []; return { m, writes, get: async (k) => m.get(k), put: async (k, v) => { writes.push(k); m.set(k, structuredClone(v)); } }; }
const MD = "# Despacho A\n**Fecha:** 2026-11-02\nTexto.\n---\n# Despacho B: Valkyrie GTP\n**Fecha:** 2026-11-04\nTexto.";
function fakeFetch(calls, { mdStatus = 200, resend = 200 } = {}) {
  return async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith("https://api.resend.com")) return { ok: resend < 300, status: resend, json: async () => ({ id: "re_1" }) };
    if (String(url).endsWith("/noticias-equipo.md")) return { ok: mdStatus < 300, status: mdStatus, text: async () => MD };
    return { ok: false, status: 404, text: async () => "" };
  };
}
function okApi(posts) { return async (m, r, b) => { posts.push({ m, r, b }); return { ok: true, status: 200, data: { id: "m" + posts.length } }; }; }
const DATA = { seasonStart: "2026-12-15", weeks: [{ weekNum: 1, gtSprintTrack: "Autodromo Nazionale Monza", gtSprintConfig: "Grand Prix", imsaTrack: "Watkins Glen International", imsaConfig: "Classic Boot" }] };
const RACES = [{ finishPos: 15, fieldSize: 22, track: "Autodromo Nazionale Monza - Grand Prix", car: "Audi R8 LMS EVO II GT3", irDelta: -34, incidents: 6 }, { finishPos: 1, fieldSize: 27, track: "Autodromo Nazionale Monza - Grand Prix", car: "Acura NSX GT3 EVO 22", irDelta: 87, incidents: 0 }];
const AT = Date.parse("2026-12-17T12:10:00Z"); // 13:10 Madrid

test("never calls api.muntru.me or D1: only the public muntru.me file, Discord and (optionally) Resend", async () => {
  const calls = []; const posts = []; const store = memStore();
  const r = await maybeTriggerNewsletter({ env: {}, store, api: okApi(posts), fetchFn: fakeFetch(calls), now: () => AT, data: DATA, races: RACES });
  assert.equal(r.action, "sent"); assert.equal(r.ok, true); assert.equal(r.d1Reads, 0);
  assert.ok(calls.every((c) => !c.url.includes("api.muntru.me")), "no api.muntru.me");
  assert.deepEqual(calls.map((c) => c.url), ["https://muntru.me/noticias-equipo.md"], "no email call without RESEND_API_KEY");
  assert.equal(posts.length, 1); assert.equal(posts[0].r, "/channels/" + NEWSLETTER_DEFAULT_CHANNEL + "/messages");
  const c = posts[0].b.content;
  assert.match(c, /Boletín diario/); assert.match(c, /Semana 1/); assert.match(c, /GT3 Sprint — Autodromo Nazionale Monza \(Grand Prix\)/);
  assert.match(c, /Carreras de hoy \(2\)/); assert.match(c, /P1\/27/); assert.match(c, /Despacho B: Valkyrie GTP/);
  assert.ok(c.length <= 1900); assert.deepEqual(posts[0].b.allowed_mentions, { parse: [] });
  assert.equal(r.email.skipped, "missing RESEND_API_KEY");
  assert.deepEqual(store.writes, [NEWSLETTER_TRIGGER_KEY]);
  assert.match(formatNewsletterResult(store.m.get(NEWSLETTER_TRIGGER_KEY)), /OK · .* Discord · 0 lecturas D1 · correo omitido/);
  const again = await maybeTriggerNewsletter({ env: {}, store, api: okApi(posts), fetchFn: fakeFetch(calls), now: () => AT + 3600_000, data: DATA });
  assert.equal(again.reason, "already_done_today"); assert.equal(posts.length, 1);
});

test("before 10:00 Madrid waits unless forced; forced run keeps the once-per-day dedupe; lazy races getter", async () => {
  const early = Date.parse("2026-12-17T08:30:00Z"); // 09:30 Madrid
  const store = memStore(); const posts = []; let reads = 0;
  const races = async () => { reads++; return RACES; };
  assert.equal((await maybeTriggerNewsletter({ env: {}, store, api: okApi(posts), fetchFn: fakeFetch([]), now: () => early, races })).reason, "not_time");
  assert.equal(reads, 0, "#races is not read when not due");
  const f = await maybeTriggerNewsletter({ env: {}, store, api: okApi(posts), fetchFn: fakeFetch([]), now: () => early, races, force: true });
  assert.equal(f.action, "sent"); assert.equal(reads, 1);
  assert.equal((await maybeTriggerNewsletter({ env: {}, store, api: okApi(posts), fetchFn: fakeFetch([]), now: () => early, races, force: true })).reason, "already_done_today");
  assert.equal((await maybeTriggerNewsletter({ env: { NEWSLETTER_TRIGGER_ENABLED: "0" }, store: memStore(), api: okApi(posts), now: () => AT })).reason, "disabled");
});

test("deterministic fallback: sources down still sends a bulletin; Discord failure keeps attempts bounded, no hang", async () => {
  const store = memStore(); const posts = [];
  const ok = await maybeTriggerNewsletter({ env: {}, store, api: okApi(posts), fetchFn: async () => { throw new Error("down"); }, now: () => AT, data: {}, races: [] });
  assert.equal(ok.action, "sent"); assert.match(posts[0].b.content, /Semana 1/);
  const s2 = memStore();
  const hang = () => new Promise(() => {});
  const t0 = Date.now();
  const r1 = await maybeTriggerNewsletter({ env: {}, store: s2, api: hang, fetchFn: hang, now: () => AT, timeoutMs: 30 });
  assert.equal(r1.action, "failed"); assert.ok(Date.now() - t0 < 2000);
  let t = AT;
  await maybeTriggerNewsletter({ env: {}, store: s2, api: async () => ({ ok: false, status: 500 }), fetchFn: fakeFetch([]), now: () => (t += 6 * 60_000) });
  await maybeTriggerNewsletter({ env: {}, store: s2, api: async () => ({ ok: false, status: 500 }), fetchFn: fakeFetch([]), now: () => (t += 6 * 60_000) });
  assert.equal((await maybeTriggerNewsletter({ env: {}, store: s2, api: okApi(posts), fetchFn: fakeFetch([]), now: () => (t += 6 * 60_000) })).reason, "max_attempts");
  assert.match(formatNewsletterResult(s2.m.get(NEWSLETTER_TRIGGER_KEY)), /falló .* intentos 3/);
});

test("email via Resend only to the allowed test address; audience broadcast needs an explicit flag; never #general", async () => {
  assert.equal(resolveTestRecipient({ NEWSLETTER_TEST_TO: "someone@example.com" }).error, "recipient_not_allowed");
  const mail = buildNewsletter({ nowMs: AT, data: DATA });
  const c1 = [];
  const a = await sendNewsletterEmail({ env: { RESEND_API_KEY: "k", NEWSLETTER_TEST_TO: "someone@example.com" }, mail, fetchFn: fakeFetch(c1) });
  assert.equal(a.sent, false); assert.equal(a.skipped, "recipient_not_allowed"); assert.equal(c1.length, 0);
  const c2 = [];
  const b = await sendNewsletterEmail({ env: { RESEND_API_KEY: "k", NEWSLETTER_TEST_TO: "atrumin16@gmail.com", RESEND_AUDIENCE_ID: "aud" }, mail, fetchFn: fakeFetch(c2) });
  assert.equal(b.sent, true); assert.equal(b.id, "re_1"); assert.deepEqual(c2.map((c) => c.url), ["https://api.resend.com/emails"], "no broadcast without NEWSLETTER_AUDIENCE_SEND=1");
  assert.deepEqual(JSON.parse(c2[0].init.body).to, ["atrumin16@gmail.com"]);
  const c3 = [];
  const c = await sendNewsletterEmail({ env: { RESEND_API_KEY: "k", RESEND_AUDIENCE_ID: "aud", NEWSLETTER_AUDIENCE_SEND: "1" }, mail, fetchFn: fakeFetch(c3) });
  assert.equal(c.audience.sent, true); assert.match(JSON.parse(c3[0].init.body).html, /RESEND_UNSUBSCRIBE_URL/);
  const posts = [];
  await maybeTriggerNewsletter({ env: { NEWSLETTER_DISCORD_CHANNEL_ID: "1188239583478022167" }, store: memStore(), api: okApi(posts), fetchFn: fakeFetch([]), now: () => AT });
  assert.equal(posts[0].r, "/channels/" + NEWSLETTER_DEFAULT_CHANNEL + "/messages", "#general is never used");
});

test("module source has no D1 binding, no SQL and no api.muntru.me fetch; dispatches parsed newest first; owner digest shows it", () => {
  const src = readFileSync(new URL("../../workers/muntru-bot/newsletter-trigger.mjs", import.meta.url), "utf8");
  assert.ok(!/muntrume_vault|\.prepare\(|SELECT\s/i.test(src));
  assert.ok(!/fetch[^\n]*api\.muntru\.me/.test(src));
  const d = parseTeamDispatches(MD);
  assert.equal(d[0].title, "Despacho B: Valkyrie GTP"); assert.equal(d[0].url, "https://muntru.me/noticias/despacho-b-valkyrie-gtp/");
  const rec = { day: "2026-12-17", ok: true, discord: { ok: true }, email: { sent: false, skipped: "missing RESEND_API_KEY" }, at: new Date(AT).toISOString() };
  const embed = buildOwnerDigestEmbed(null, { newsletter: rec });
  assert.ok(JSON.stringify(embed).includes("0 lecturas D1"));
});
