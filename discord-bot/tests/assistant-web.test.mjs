import test from "node:test";
import assert from "node:assert/strict";
import { createEngine, createSiteData, createAi, createMemoryStore, feedToken, verifyFeedToken, calendarLinks, buildIcs } from "../../scripts/assistant/core.mjs";
import { createHttpApp, allowedOrigin } from "../../scripts/assistant/http.mjs";
import { NOW, mockFetch, KNOWLEDGE } from "./fixtures.mjs";

const SECRET_KEY = "sk-test-super-secret-key-123";
function make({ env = {}, ai = null, down = false, calls = [], store = createMemoryStore(), now = () => NOW } = {}) {
  const fetchImpl = mockFetch({ ai, down, calls });
  const site = createSiteData({ origin: "https://muntru.me", fetchImpl, now });
  const engine = createEngine({ env, site, knowledge: KNOWLEDGE, now, fetchImpl, ai: createAi({ env, fetchImpl, now }) });
  const app = createHttpApp({ env, engine, store, now });
  return { engine, app, store, calls };
}
const req = (path, { method = "GET", body, origin, headers = {} } = {}) => new Request("http://localhost" + path, { method, headers: { ...(origin ? { Origin: origin } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const AIENV = { ASSISTANT_AI_BASE_URL: "https://ai.test/v1", ASSISTANT_AI_API_KEY: SECRET_KEY };

test("core engine: quick commands work offline in ES/EN (week, next race, setup, tip, help)", async () => {
  const { engine } = make();
  const w = await engine.reply({ profile: { name: "Ana", cls: "GT3", lang: "es" }, text: "/semana" });
  assert.equal(w.source, "command");
  assert.match(w.text, /Semana 4/);
  assert.match(w.text, /GT Sprint\*\* · Spa-Francorchamps/);
  assert.doesNotMatch(w.text, /Prototype/);
  const n = await engine.reply({ profile: { lang: "en", tz: "America/Mexico_City" }, text: "next race" });
  assert.match(n.text, /Road Cup/);
  assert.match(n.text, /America\/Mexico_City/);
  const s = await engine.reply({ profile: {}, text: "setup porsche 992 monza" });
  assert.match(s.text, /porsche-911-gt3-r-992\/monza/);
  const t = await engine.reply({ profile: { lang: "en" }, text: "tip rain" });
  assert.match(t.text, /brake earlier/);
  const h = await engine.reply({ profile: {}, text: "" });
  assert.match(h.text, /Puedo darte/);
  const news = await engine.reply({ profile: {}, text: "novedades" });
  assert.match(news.text, /aún no están conectadas/);
});

test("core engine: free question -> local search without AI; site down -> friendly link", async () => {
  const { engine } = make();
  const r = await engine.reply({ profile: {}, text: "¿Cómo cargo un setup?" });
  assert.equal(r.source, "local");
  assert.match(r.text, /carpeta del coche/);
  const down = make({ down: true }).engine;
  const w = await down.reply({ profile: {}, text: "semana" });
  assert.match(w.text, /no puedo leer los datos/);
});

test("AI: only base URL + key needed; model auto-detected from /models; grounded prompt; history capped", async () => {
  const calls = [];
  let seen;
  const { engine } = make({ env: AIENV, calls, ai: (b) => { seen = b; return "Box this lap, Ana."; } });
  const r = await engine.reply({ key: "ip:1", profile: { name: "Ana", cls: "GT3", lang: "en" }, text: "When should I pit?", history: Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "m" + i })) });
  assert.equal(r.source, "ai");
  assert.equal(r.text, "Box this lap, Ana.");
  assert.equal(seen.model, "detected-model");
  assert.equal(seen.messages.length, 1 + 6 + 1);
  assert.match(seen.messages[0].content, /Ana/);
  assert.match(seen.messages[0].content, /class GT3/);
  assert.match(seen.messages[0].content, /Spa-Francorchamps/);
  const chatCall = calls.find((c) => c.url.endsWith("/chat/completions"));
  assert.equal(chatCall.init.headers.Authorization, "Bearer " + SECRET_KEY);
  const fixed = make({ env: { ...AIENV, ASSISTANT_AI_MODEL: "my-model" }, ai: (b) => { seen = b; return "ok"; } }).engine;
  await fixed.reply({ text: "how to save fuel?" });
  assert.equal(seen.model, "my-model");
});

test("AI failure falls back to local search; per-key AI rate limit", async () => {
  const { engine } = make({ env: { ...AIENV, ASSISTANT_AI_RATE_PER_HOUR: "1" }, ai: "fail" });
  const r = await engine.reply({ key: "k", text: "¿Cómo cargo un setup?" });
  assert.equal(r.source, "local");
  const r2 = await engine.reply({ key: "k", text: "otra pregunta" });
  assert.equal(r2.source, "rate");
});

test("web endpoint: health reports mode and never leaks the key", async () => {
  const { app } = make({ env: AIENV, ai: "x" });
  const res = await app.handle(req("/assistant/health", { origin: "https://muntru.me" }));
  const txt = await res.text();
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(txt), { ok: true, name: "Muntrume Assistant", ai: true, mode: "ai" });
  assert.ok(!txt.includes(SECRET_KEY) && !txt.includes("ai.test"));
  assert.equal(res.headers.get("access-control-allow-origin"), "https://muntru.me");
});

test("web endpoint: CORS allowlist (muntru.me, eu.muntru.me, localhost) and preflight", async () => {
  for (const o of ["https://muntru.me", "https://eu.muntru.me", "http://localhost:4321", "http://127.0.0.1:8080"]) assert.equal(allowedOrigin(o, {}), o);
  for (const o of ["https://evil.example", "https://muntru.me.evil.example", "null"]) assert.equal(allowedOrigin(o, {}), null);
  assert.equal(allowedOrigin("https://ai.muntru.me", { ASSISTANT_CORS_ORIGINS: "https://ai.muntru.me" }), "https://ai.muntru.me");
  const { app } = make();
  const pre = await app.handle(req("/assistant/chat", { method: "OPTIONS", origin: "https://eu.muntru.me" }));
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get("access-control-allow-methods"), /POST/);
  const bad = await app.handle(req("/assistant/chat", { method: "POST", origin: "https://evil.example", body: { message: "hola" } }));
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get("access-control-allow-origin"), null);
});

test("web endpoint: chat answers, validates input, caps size, rate limits per IP", async () => {
  const { app } = make({ env: { ASSISTANT_WEB_RATE_PER_HOUR: "2" } });
  const ok = await app.handle(req("/assistant/chat", { method: "POST", origin: "https://muntru.me", body: { message: "semana", profile: { cls: "GTP", name: "<b>Leo</b>" } } }), { ip: "1.1.1.1" });
  const j = await ok.json();
  assert.equal(ok.status, 200);
  assert.match(j.reply, /Prototype Challenge/);
  assert.equal(j.source, "command");
  assert.equal((await app.handle(req("/assistant/chat", { method: "POST", body: "not json" }), { ip: "1.1.1.1" })).status, 400);
  assert.equal((await app.handle(req("/assistant/chat", { method: "POST", body: { message: "x".repeat(20000) } }), { ip: "2.2.2.2" })).status, 413);
  const limited = await app.handle(req("/assistant/chat", { method: "POST", body: { message: "hola" } }), { ip: "1.1.1.1" });
  assert.equal(limited.status, 429);
  assert.equal((await app.handle(req("/assistant/chat", { method: "POST", body: { message: "hola" } }), { ip: "3.3.3.3" })).status, 200);
});

test("web endpoint: AI answer through /assistant/chat keeps the key server-side", async () => {
  const { app } = make({ env: AIENV, ai: "Lift and coast into T1." });
  const res = await app.handle(req("/assistant/chat", { method: "POST", origin: "https://muntru.me", body: { message: "how do I save fuel at Spa?", profile: { lang: "en" } } }), { ip: "9.9.9.9" });
  const raw = await res.text();
  assert.equal(JSON.parse(raw).reply, "Lift and coast into T1.");
  assert.ok(!raw.includes(SECRET_KEY));
  for (const [, v] of res.headers) assert.ok(!v.includes(SECRET_KEY));
});

test("inbound API: off without token, 401 with a wrong one, data + agenda with the right one", async () => {
  assert.equal((await make().app.handle(req("/assistant/api/week"))).status, 404);
  const { app, store } = make({ env: { ASSISTANT_API_TOKEN: "tok-123" } });
  assert.equal((await app.handle(req("/assistant/api/week", { headers: { Authorization: "Bearer nope" } }))).status, 401);
  const auth = { Authorization: "Bearer tok-123" };
  const w = await (await app.handle(req("/assistant/api/week?class=Formula&lang=en", { headers: auth }))).json();
  assert.equal(w.data.rows[0].series, "Formula Cup");
  const add = await app.handle(req("/assistant/api/agenda", { method: "POST", headers: auth, body: { user: "u1", title: "League race", start: "2027-01-10 21:00", timezone: "Europe/Madrid", minutes: 15 } }));
  assert.equal(add.status, 201);
  assert.equal((await add.json()).startUtc, "2027-01-10T20:00:00.000Z");
  assert.equal(store.allReminders()[0].leadMin, 15);
  const list = await (await app.handle(req("/assistant/api/agenda?user=u1", { headers: auth }))).json();
  assert.equal(list.entries.length, 1);
  const past = await app.handle(req("/assistant/api/agenda", { method: "POST", headers: auth, body: { user: "u1", title: "x", start: "2026-01-01T10:00:00Z" } }));
  assert.equal(past.status, 400);
  const del = await (await app.handle(req("/assistant/api/agenda?user=u1&id=" + list.entries[0].id, { method: "DELETE", headers: auth }))).json();
  assert.equal(del.removed, true);
  const ask = await (await app.handle(req("/assistant/api/ask", { method: "POST", headers: auth, body: { user: "u1", message: "endurance" } }))).json();
  assert.match(ask.reply, /Demo 12 Hours/);
});

test("ICS feed: signed per-user token, wrong token 404, off without secret", async () => {
  const store = createMemoryStore();
  store.addAgenda({ userId: "123456789012345678", title: "Road Cup", startMs: Date.parse("2027-01-08T19:00:00Z"), endMs: Date.parse("2027-01-08T21:00:00Z") });
  const env = { ASSISTANT_FEED_SECRET: "feed-secret-xyz" };
  const { app } = make({ env, store });
  const token = await feedToken(env.ASSISTANT_FEED_SECRET, "123456789012345678");
  assert.equal(await verifyFeedToken(env.ASSISTANT_FEED_SECRET, token), "123456789012345678");
  const res = await app.handle(req("/assistant/ics/" + token + ".ics"));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/calendar/);
  assert.match(await res.text(), /SUMMARY:Road Cup/);
  assert.equal((await app.handle(req("/assistant/ics/123456789012345678.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.ics"))).status, 404);
  assert.equal((await make({ store }).app.handle(req("/assistant/ics/" + token + ".ics"))).status, 404);
});

test("calendar links for Google/Outlook and ICS are well formed", () => {
  const l = calendarLinks({ title: "Road Cup", startMs: Date.parse("2027-01-08T19:00:00Z"), endMs: Date.parse("2027-01-08T21:00:00Z"), url: "https://muntru.me/x/" });
  assert.match(l.google, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=Road\+Cup&dates=20270108T190000Z%2F20270108T210000Z/);
  assert.match(l.outlook, /^https:\/\/outlook\.live\.com\/calendar\/0\/deeplink\/compose\?.*subject=Road\+Cup/);
  assert.match(buildIcs([{ id: 1, userId: "web", title: "A", startMs: NOW + 1e6, leadMin: 10 }], NOW), /TRIGGER:-PT10M/);
});

test("unknown paths: not handled outside /assistant/, 404 inside", async () => {
  const { app } = make();
  assert.equal(await app.handle(req("/other")), null);
  assert.equal((await app.handle(req("/assistant/nope"))).status, 404);
});
