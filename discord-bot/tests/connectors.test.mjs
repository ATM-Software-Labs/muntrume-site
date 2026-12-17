import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createEngine, createSiteData, createAi, createMemoryStore } from "../../scripts/assistant/core.mjs";
import { createHttpApp } from "../../scripts/assistant/http.mjs";
import { createTelegram, createWebhooks, createDigest, dispatchReminders, connectorStatus, isoWeekKey } from "../../scripts/assistant/connectors.mjs";
import { createMcp, MCP_TOOLS } from "../../scripts/assistant/mcp.mjs";
import { createXFeed, buildQueries, classifyType, flattenSources } from "../../scripts/assistant/x.mjs";
import { fileDisk, loadXSources } from "../../scripts/assistant/node-io.mjs";
import { checkReport, runMcpStdio } from "../../scripts/assistant-server.mjs";
import { createAssistant } from "../../scripts/discord-assistant.mjs";
import { NOW, mockFetch, KNOWLEDGE } from "./fixtures.mjs";

const X_TOKEN = "x-bearer-secret-token-abc";
const CFG = { categories: { sims: [{ handle: "SimOne", sims: ["simone"] }], creators: [{ handle: "CreatorTwo", sims: [] }], leaks: [] }, sims: { simone: { label: "SimOne", keywords: ["simone"] }, simtwo: { label: "SimTwo", keywords: ["simtwo"] } } };
function xApi(log, { status = 200, tweets } = {}) {
  return async (url, init) => {
    log.push({ url, auth: init.headers.Authorization });
    if (status !== 200) return { ok: false, status, headers: new Headers({ "x-rate-limit-reset": String(Math.floor(NOW / 1000) + 900) }), json: async () => ({}) };
    return { ok: true, status: 200, headers: new Headers(), json: async () => ({
      data: tweets || [
        { id: "2", author_id: "u1", text: "Season 2 patch notes are live https://t.co/abc", created_at: "2027-01-05T10:00:00Z" },
        { id: "1", author_id: "u2", text: "New onboard video: SimTwo at Spa", created_at: "2027-01-04T10:00:00Z", entities: { urls: [{ expanded_url: "https://youtu.be/x" }] } },
        { id: "3", author_id: "u2", text: "Rumour: new car leaked in SimOne build files", created_at: "2027-01-03T10:00:00Z" },
      ],
      includes: { users: [{ id: "u1", username: "SimOne" }, { id: "u2", username: "CreatorTwo" }] },
    }) };
  };
}
function svc({ env = {}, x = null, calls = [], store = createMemoryStore(), now = () => NOW } = {}) {
  const fetchImpl = mockFetch({ calls, x });
  const site = createSiteData({ origin: "https://muntru.me", fetchImpl, now });
  const news = createXFeed({ env, config: CFG, fetchImpl, now });
  const engine = createEngine({ env, site, knowledge: KNOWLEDGE, now, fetchImpl, ai: createAi({ env, fetchImpl, now }), news });
  return { fetchImpl, site, news, engine, store, calls };
}

test("connector status: everything off by default, active by env, never prints values", () => {
  const off = connectorStatus({});
  assert.ok(off.filter((r) => r.active).every((r) => ["web", "mcp-stdio"].includes(r.id)));
  const env = { ASSISTANT_AI_BASE_URL: "https://ai.example/v1", ASSISTANT_AI_API_KEY: "secret-ai-key", TELEGRAM_BOT_TOKEN: "123:tg-secret", X_BEARER_TOKEN: X_TOKEN, ASSISTANT_API_TOKEN: "api-secret", ASSISTANT_WEBHOOK_URLS: "https://hooks.example/x" };
  const on = Object.fromEntries(connectorStatus(env).map((r) => [r.id, r.active]));
  for (const id of ["ai", "telegram", "x", "api", "mcp-http", "webhooks", "digest"]) assert.equal(on[id], true, id);
  const report = checkReport(env);
  for (const v of Object.values(env)) assert.ok(!report.includes(v), "leaked value");
  assert.match(report, /ACTIVE IA/);
});

test("X feed: batched from: queries, bearer only to the X API, classification, dedupe, cache", async () => {
  const log = [];
  const { news } = svc({ env: { X_BEARER_TOKEN: X_TOKEN }, x: xApi(log) });
  assert.deepEqual(buildQueries(flattenSources(CFG)), ["(from:SimOne OR from:CreatorTwo) -is:retweet -is:reply"]);
  const many = buildQueries(Array.from({ length: 60 }, (_, i) => ({ handle: "handle_" + i })));
  assert.ok(many.length > 1 && many.every((q) => q.length <= 512));
  const items = await news.latest({ limit: 10 });
  assert.equal(log.length, 1);
  assert.match(log[0].url, /^https:\/\/api\.x\.com\/2\/tweets\/search\/recent\?query=/);
  assert.equal(log[0].auth, "Bearer " + X_TOKEN);
  assert.deepEqual(items.map((i) => [i.id, i.type]), [["2", "update"], ["1", "video"], ["3", "leak"]]);
  assert.deepEqual(items[0].sims, ["simone"]);
  assert.deepEqual(items[1].sims, ["simtwo"]);
  assert.equal(items[0].url, "https://x.com/SimOne/status/2");
  assert.ok(!items[0].text.includes("t.co"));
  await news.latest({});
  assert.equal(log.length, 1, "served from cache within TTL");
  assert.deepEqual((await news.latest({ sim: "simtwo" })).map((i) => i.id), ["1"]);
  assert.deepEqual((await news.latest({ type: "leak" })).map((i) => i.id), ["3"]);
  assert.ok(!JSON.stringify(news.status()).includes(X_TOKEN));
  assert.equal(classifyType("Registration open for round 3"), "event");
});

test("X feed: off without token, 429 backs off, disk last-good copy survives restarts", async () => {
  const log = [];
  assert.equal(svc({ x: xApi(log) }).news.enabled, false);
  assert.deepEqual(await svc({ x: xApi(log) }).news.latest({}), []);
  assert.equal(log.length, 0);
  const dir = mkdtempSync(path.join(tmpdir(), "mmt-x-"));
  try {
    const a = createXFeed({ env: { X_BEARER_TOKEN: X_TOKEN }, config: CFG, fetchImpl: mockFetch({ x: xApi(log) }), now: () => NOW, disk: fileDisk(dir) });
    assert.equal((await a.latest({})).length, 3);
    const log2 = [];
    let t = NOW;
    const b = createXFeed({ env: { X_BEARER_TOKEN: X_TOKEN }, config: CFG, fetchImpl: mockFetch({ x: xApi(log2, { status: 429 }) }), now: () => t, disk: fileDisk(dir) });
    assert.equal((await b.latest({})).length, 3, "last-good copy from disk");
    assert.ok(b.status().rateLimitedUntil > NOW);
    t += 60000;
    await b.refresh();
    assert.equal(log2.length, 1, "no new request while rate limited");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("X news reaches chat, AI grounding, digest, MCP, inbound API and the public web feed", async () => {
  const xlog = [];
  let sys = "";
  const calls = [];
  const fetchImpl = mockFetch({ calls, x: xApi(xlog), ai: (b) => { sys = b.messages[0].content; return "ok"; } });
  const env = { X_BEARER_TOKEN: X_TOKEN, ASSISTANT_AI_BASE_URL: "https://ai.test/v1", ASSISTANT_API_TOKEN: "api-tok" };
  const site = createSiteData({ origin: "https://muntru.me", fetchImpl, now: () => NOW });
  const news = createXFeed({ env, config: CFG, fetchImpl, now: () => NOW });
  const engine = createEngine({ env, site, knowledge: KNOWLEDGE, now: () => NOW, fetchImpl, news });
  const n = await engine.reply({ text: "novedades simtwo" });
  assert.match(n.text, /SimTwo at Spa/);
  assert.doesNotMatch(n.text, /patch notes/);
  await engine.reply({ text: "what changed in the last patch?" });
  assert.match(sys, /Latest community news/);
  assert.match(sys, /x\.com\/SimOne\/status\/2/);
  const d = await engine.digest({});
  assert.match(d.text, /Novedades de la comunidad/);
  const mcp = createMcp({ engine });
  const r = await mcp.call("community_news", { type: "video" });
  assert.equal(r.structuredContent.items[0].id, "1");
  const app = createHttpApp({ env, engine });
  const pub = await app.handle(new Request("http://l/assistant/news?sim=simone", { headers: { Origin: "https://muntru.me" } }), { ip: "5.5.5.5" });
  const pj = await pub.json();
  assert.equal(pj.enabled, true);
  assert.deepEqual(pj.items.map((i) => i.id), ["2", "3"]);
  assert.ok(!JSON.stringify(pj).includes(X_TOKEN));
  const api = await app.handle(new Request("http://l/assistant/api/news?type=leak", { headers: { Authorization: "Bearer api-tok" } }));
  assert.equal((await api.json()).items[0].id, "3");
});

test("Telegram: private chat replies with the answer (no greeting), profile command, groups need a command", async () => {
  const sent = [];
  const store = createMemoryStore();
  const { engine } = svc();
  const fetchImpl = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ ok: true, result: [] }) }; };
  const tg = createTelegram({ env: { TELEGRAM_BOT_TOKEN: "123:abc" }, engine, store, fetchImpl, now: () => NOW });
  await tg.handleUpdate({ message: { text: "/perfil clase GTP", chat: { id: 77, type: "private" }, from: { id: 5, first_name: "Leo" } } });
  assert.equal(store.getUser("tg:5").cls, "GTP");
  const out = await tg.handleUpdate({ message: { text: "/semana", chat: { id: 77, type: "private" }, from: { id: 5, first_name: "Leo", language_code: "es" } } });
  assert.doesNotMatch(out, /Hola|Leo/);
  assert.match(out, /Prototype Challenge/);
  assert.equal(sent.at(-1).url, "https://api.telegram.org/bot123:abc/sendMessage");
  assert.equal(sent.at(-1).body.chat_id, 77);
  assert.doesNotMatch(sent.at(-1).body.text, /\*\*/);
  assert.equal(await tg.handleUpdate({ message: { text: "hola grupo", chat: { id: -1, type: "group" }, from: { id: 6 } } }), null);
  assert.equal(await tg.handleUpdate({ message: { text: "x", chat: { id: 1, type: "private" }, from: { id: 9, is_bot: true } } }), null);
  assert.equal(createTelegram({ env: {}, engine, store }).enabled, false);
});

test("Telegram webhook route checks the secret header; long-poll reads updates once", async () => {
  const { engine } = svc();
  const seen = [];
  const tg = { enabled: true, handleUpdate: async (u) => seen.push(u) };
  const app = createHttpApp({ env: { TELEGRAM_BOT_TOKEN: "1:a", TELEGRAM_WEBHOOK_SECRET: "hook-secret" }, engine, telegram: tg });
  const bad = await app.handle(new Request("http://l/assistant/telegram", { method: "POST", body: "{}", headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong" } }));
  assert.equal(bad.status, 401);
  const ok = await app.handle(new Request("http://l/assistant/telegram", { method: "POST", body: JSON.stringify({ update_id: 1 }), headers: { "X-Telegram-Bot-Api-Secret-Token": "hook-secret" } }));
  assert.equal(ok.status, 200);
  assert.equal(seen.length, 1);
  const methods = [];
  const poller = createTelegram({ env: { TELEGRAM_BOT_TOKEN: "1:a" }, engine, store: createMemoryStore(), fetchImpl: async (url, init) => { methods.push(url.split("/").pop()); return { ok: true, json: async () => ({ ok: true, result: url.endsWith("getUpdates") ? [{ update_id: 41, message: { text: "/ayuda", chat: { id: 1, type: "private" }, from: { id: 2 } } }] : {} }) }; } });
  assert.equal(await poller.poll({ once: true }), 42);
  assert.deepEqual(methods, ["deleteWebhook", "getUpdates", "sendMessage"]);
});

test("outgoing webhooks: Discord format vs generic JSON with HMAC signature", async () => {
  const posts = [];
  const fetchImpl = async (url, init) => { posts.push({ url, init, body: JSON.parse(init.body) }); return { ok: true, status: 204 }; };
  const wh = createWebhooks({ env: { ASSISTANT_WEBHOOK_URLS: "https://discord.com/api/webhooks/123/abc, https://hooks.example/in, http://insecure.example/x", ASSISTANT_WEBHOOK_SECRET: "sig-secret" }, fetchImpl });
  assert.equal(wh.count, 2, "only https URLs");
  await wh.send("**Semana 4**", "weekly_digest");
  assert.equal(posts[0].body.content, "**Semana 4**");
  assert.deepEqual(posts[0].body.allowed_mentions, { parse: [] });
  assert.equal(posts[0].init.headers["X-Muntrume-Signature"], undefined);
  assert.equal(posts[1].body.text, "Semana 4");
  assert.equal(posts[1].body.kind, "weekly_digest");
  assert.match(posts[1].init.headers["X-Muntrume-Signature"], /^sha256=[0-9a-f]{64}$/);
});

test("weekly digest: Mondays after the hour, once per week, to webhooks and Telegram", async () => {
  const store = createMemoryStore();
  let t = Date.parse("2027-01-11T09:30:00Z"); // Monday 10:30 Madrid
  const { engine } = svc({ now: () => t });
  const sentW = [], sentT = [];
  const webhooks = { enabled: true, send: async (text, kind) => { sentW.push([text, kind]); return [{ ok: true }]; } };
  const telegram = { enabled: true, send: async (chat, text) => { sentT.push([chat, text]); return { ok: true }; } };
  const dg = createDigest({ env: { TELEGRAM_DIGEST_CHAT_ID: "-100" }, engine, store, webhooks, telegram, now: () => t });
  assert.equal(dg.enabled, true);
  assert.equal(dg.due(), true);
  const r = await dg.tick();
  assert.match(sentW[0][0], /Semana 4/);
  assert.match(sentW[0][0], /GT3[\s\S]*GT Sprint/);
  assert.equal(sentW[0][1], "weekly_digest");
  assert.equal(sentT[0][0], "-100");
  assert.equal(store.getMeta("digestWeek"), isoWeekKey(t));
  assert.equal(await dg.tick(), null, "not twice in the same week");
  t = Date.parse("2027-01-12T09:30:00Z");
  assert.equal(dg.due(), false, "not on Tuesday");
  assert.equal(createDigest({ env: {}, engine, store, webhooks: { enabled: false }, telegram: { enabled: false } }).enabled, false);
});

test("Telegram reminders are dispatched by the connector; Discord ones are left alone", async () => {
  const store = createMemoryStore();
  store.addReminder({ userId: "tg:5", atMs: NOW + 10 * 60000, leadMin: 30, title: "Road Cup" });
  store.addReminder({ userId: "123456789012345678", atMs: NOW + 10 * 60000, leadMin: 30, title: "Discord one" });
  const sent = [];
  const r = await dispatchReminders({ store, telegram: { enabled: true, send: async (chat, text) => { sent.push([chat, text]); return { ok: true }; } }, now: () => NOW });
  assert.equal(r.sent, 1);
  assert.equal(sent[0][0], "5");
  assert.match(sent[0][1], /Road Cup/);
  assert.deepEqual(store.allReminders().map((x) => x.userId), ["123456789012345678"]);
});

test("MCP: initialize, tools/list, tools/call, agenda tools, errors and notifications", async () => {
  const { engine } = svc();
  const store = createMemoryStore();
  const mcp = createMcp({ engine, store, now: () => NOW });
  const init = await mcp.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(init.result.serverInfo.name, "muntrume-assistant");
  assert.ok(init.result.capabilities.tools);
  assert.equal(await mcp.handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  const list = await mcp.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const names = list.result.tools.map((t) => t.name);
  for (const n of ["get_week", "next_race", "endurance_events", "find_setup", "get_tip", "search_team_docs", "ask_engineer", "community_news", "agenda_list", "agenda_add", "agenda_remove", "agenda_ics"]) assert.ok(names.includes(n), n);
  for (const t of MCP_TOOLS) assert.equal(t.inputSchema.type, "object");
  const wk = await mcp.handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_week", arguments: { class: "GT3", lang: "en" } } });
  assert.match(wk.result.content[0].text, /Week 4/);
  assert.equal(wk.result.structuredContent.week, 4);
  const add = await mcp.call("agenda_add", { user: "claude-desk", title: "Team race", start: "2027-01-10T20:00:00Z", hours: 2 });
  assert.equal(add.isError, false);
  assert.equal(store.listAgenda("mcp:claude-desk").length, 1);
  assert.match((await mcp.call("agenda_ics", { user: "claude-desk" })).content[0].text, /DTEND:20270110T220000Z/);
  const bad = await mcp.handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "rm_rf" } });
  assert.equal(bad.error.code, -32602);
  assert.equal((await mcp.handle({ jsonrpc: "2.0", id: 5, method: "nope" })).error.code, -32601);
});

test("MCP over HTTP needs its bearer token", async () => {
  const { engine } = svc();
  const app = createHttpApp({ env: { ASSISTANT_MCP_TOKEN: "mcp-tok" }, engine, store: createMemoryStore() });
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal((await app.handle(new Request("http://l/assistant/mcp", { method: "POST", body }))).status, 401);
  const ok = await app.handle(new Request("http://l/assistant/mcp", { method: "POST", body, headers: { Authorization: "Bearer mcp-tok" } }));
  assert.ok((await ok.json()).result.tools.length >= 12);
  assert.equal((await createHttpApp({ env: {}, engine }).handle(new Request("http://l/assistant/mcp", { method: "POST", body }))).status, 404);
});

test("MCP over stdio: line-delimited JSON-RPC", async () => {
  const input = new PassThrough(), output = new PassThrough();
  let data = "";
  output.on("data", (c) => { data += c; });
  const done = runMcpStdio({ PUBLIC_SITE_ORIGIN: "https://muntru.me", ASSISTANT_DATA_DIR: mkdtempSync(path.join(tmpdir(), "mmt-mcp-")) }, input, output);
  input.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }) + "\n");
  input.write("not json\n");
  input.end(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n");
  await done;
  const lines = data.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines[0].result.serverInfo.name, "muntrume-assistant");
  assert.equal(lines[1].error.code, -32700);
  assert.ok(lines[2].result.tools.some((t) => t.name === "find_setup"));
});

test("Discord /novedades: not connected note, then filtered list with sim autocomplete", async () => {
  const off = createAssistant({ env: {}, fetchImpl: mockFetch(), now: () => NOW, news: null });
  const i = { type: 2, token: "t", locale: "es-ES", member: { user: { id: "123456789012345678", global_name: "Alberto" } }, data: { name: "novedades", options: [] } };
  const out = await off.handle(i);
  const calls = [];
  await out.after(async (m, r, b) => { calls.push(b); return { ok: true }; });
  assert.match(calls[0].content || calls[0].embeds[0].description, /X_BEARER_TOKEN/);
  const news = createXFeed({ env: { X_BEARER_TOKEN: X_TOKEN }, config: CFG, fetchImpl: mockFetch({ x: xApi([]) }), now: () => NOW });
  const on = createAssistant({ env: {}, fetchImpl: mockFetch(), now: () => NOW, news });
  const ac = await on.handle({ type: 4, member: i.member, data: { name: "novedades", options: [{ name: "sim", value: "two", focused: true }] } });
  assert.deepEqual(ac.response.data.choices, [{ name: "SimTwo", value: "simtwo" }]);
  const o2 = await on.handle({ ...i, data: { name: "novedades", options: [{ name: "tipo", value: "leak" }] } });
  const c2 = [];
  await o2.after(async (m, r, b) => { c2.push(b); return { ok: true }; });
  const d2 = c2[0].content || c2[0].embeds[0].description;
  assert.doesNotMatch(d2, /Alberto|Hola/);
  assert.match(d2, /x\.com\/CreatorTwo\/status\/3/);
  assert.doesNotMatch(d2, /status\/2/);
});

test("sources file: valid handles, categories, sims; no token stored", () => {
  const cfg = loadXSources();
  for (const k of ["sims", "leaks", "creators", "leagues"]) assert.ok(Array.isArray(cfg.categories[k]), k);
  const all = flattenSources(cfg);
  assert.ok(all.length >= 8);
  for (const s of all) assert.match(s.handle, /^[A-Za-z0-9_]{1,15}$/);
  assert.ok(!/bearer|token/i.test(JSON.stringify(cfg.categories)));
});
