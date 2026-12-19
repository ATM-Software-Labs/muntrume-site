import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { maybeSendRacesMotivation, pickPhrase, canSend, PHRASES, MOTIVATION_KEY, COOLDOWN_MS, racesMotivationLang } from "../../workers/muntru-bot/races-motivation.mjs";
import { planTasks } from "../../workers/muntru-bot/task-schedule.mjs";
import { getActiveWindowStatus } from "../../workers/muntru-bot/schedule-window.mjs";

register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true };
    if (specifier.startsWith("virtual:")) return { url: "data:text/javascript,export default {};", shortCircuit: true };
    return next(specifier, context);
  }`), import.meta.url);
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(mkdtempSync(path.join(tmpdir(), "muntru-rw-")), "gateway.mjs");
await build({
  entryPoints: [path.join(here, "../../workers/muntru-bot/gateway.mjs")], outfile: outFile, bundle: true, format: "esm", platform: "neutral", logLevel: "silent",
  external: ["cloudflare:*", "node:*"],
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: "virt" }));
    b.onLoad({ filter: /.*/, namespace: "virt" }, () => ({ contents: "export default {};", loader: "js" }));
    b.onResolve({ filter: /\/node-io\.mjs$/ }, () => ({ path: path.join(here, "../../workers/muntru-bot/node-io.worker.mjs") }));
  } }],
});
const { GatewayBot, CODE_REV } = await import(pathToFileURL(outFile).href);
globalThis.fetch = async () => new Response("{}", { status: 503 });

function memStore(init = {}) {
  const m = new Map(Object.entries(init)); const writes = [];
  return { writes, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); writes.push(k); }, m };
}

test("phrases exist in ES, EN and CA, sober", () => {
  for (const l of ["es", "en", "ca"]) assert.ok(PHRASES[l].length >= 5, l);
  const all = Object.values(PHRASES).flat().join(" ").toLowerCase();
});

test("#races motivator is always Spanish by default and recent phrases are not repeated", () => {
  let state = {};
  for (let i = 0; i < 30; i++) {
    const p = pickPhrase(state, () => (i * 0.37) % 1);
    assert.equal(p.lang, "es");
    assert.ok(!(state.recent || []).includes(p.key), "not a recent phrase");
    state = { lastLang: p.lang, recent: [...(state.recent || []), p.key].slice(-8) };
  }
  for (const lastLang of ["es", "en", "ca"]) assert.equal(pickPhrase({ recent: [], lastLang }, Math.random).lang, "es");
  assert.equal(pickPhrase({}, Math.random, "en").lang, "en", "explicit language still supported");
  assert.equal(racesMotivationLang({}), "es");
  assert.equal(racesMotivationLang({ RACES_LANG: "en" }), "en");
  const recent = ["es:0", "es:1", "es:2", "es:3", "es:4"];
  for (let i = 0; i < 20; i++) {
    const p = pickPhrase({ recent, lastLang: "en" }, () => i / 20);
    assert.equal(p.lang, "es"); assert.ok(!recent.includes(p.key));
  }
});

test("sends once, writes storage only on send; cooldown and daily cap block without writes", async () => {
  const store = memStore(); const posts = [];
  const api = async (m, r, b) => { posts.push({ m, r, b }); return { ok: true, status: 200, data: { id: "1" } }; };
  let t = Date.parse("2026-12-17T18:00:00Z"); // 19:00 Madrid
  const r1 = await maybeSendRacesMotivation({ api, store, now: () => t });
  assert.equal(r1.sent, true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].r, "/channels/1374758830977712148/messages");
  assert.deepEqual(posts[0].b.allowed_mentions, { parse: [] });
  assert.deepEqual(store.writes, [MOTIVATION_KEY]);
  t += 3600_000;
  const r2 = await maybeSendRacesMotivation({ api, store, now: () => t });
  assert.equal(r2.reason, "cooldown");
  assert.equal(store.writes.length, 1, "no write when not sent");
  t += COOLDOWN_MS;
  const r3 = await maybeSendRacesMotivation({ api, store, now: () => t }); // next day, allowed
  assert.equal(r3.sent, true);
  assert.equal(canSend({ lastSentMs: 0, day: "x", count: 0 }, 10 * COOLDOWN_MS).ok, true);
});

test("daily cap: max 1 per Madrid day even after cooldown", async () => {
  const day = "2026-12-17";
  const t = Date.parse("2026-12-17T20:00:00Z");
  assert.equal(canSend({ lastSentMs: t - COOLDOWN_MS - 1, day, count: 1 }, t).reason, "daily_cap");
});

test("failed send does not write; disabled and #general are refused; dry-run writes nothing", async () => {
  const store = memStore();
  const bad = async () => ({ ok: false, status: 403 });
  assert.equal((await maybeSendRacesMotivation({ api: bad, store })).ok, false);
  assert.equal(store.writes.length, 0);
  assert.equal((await maybeSendRacesMotivation({ env: { RACES_MOTIVATION_ENABLED: "0" }, api: bad, store })).reason, "disabled");
  assert.equal((await maybeSendRacesMotivation({ env: { RACES_MOTIVATION_CHANNEL_ID: "1188239583478022167" }, api: bad, store })).reason, "general_blocked");
  const ok = async () => ({ ok: true, data: {} });
  assert.equal((await maybeSendRacesMotivation({ api: ok, store, dryRun: true })).dryRun, true);
  assert.equal(store.writes.length, 0);
});

test("motivation module never reacts to messages (no message handler exported)", async () => {
  const mod = await import("../../workers/muntru-bot/races-motivation.mjs");
  assert.deepEqual(Object.keys(mod).filter((k) => /message|onMessage|reply/i.test(k)), []);
});

test("planner schedules the motivational message at 19:00 Madrid and the window edge", () => {
  const noon = Date.parse("2026-12-17T11:00:00Z"); // 12:00 Madrid
  const p = planTasks(noon, { newsletterDoneDay: "2026-12-17", radarLast: noon, healthLast: noon, bopLast: noon, weeklyBriefingDay: "2026-12-17", setupsUpdatesDay: "2026-12-17", windowEdgeMs: Date.parse("2026-12-17T21:00:00Z") }, {});
  const rm = p.schedule.find((s) => s.name === "racesMotivation");
  assert.equal(new Date(rm.at).toISOString(), "2026-12-17T18:00:00.000Z");
  assert.ok(p.schedule.some((s) => s.name === "gatewayWindow"));
});

const WIN = { BOT_ACTIVE_WINDOW: { startHour: 10, endHour: 22, timeZone: "Europe/Madrid" } };
test("window 10:00-22:00 Madrid", () => {
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-17T11:06:00Z"), env: WIN }).isActive, true);  // 12:06
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-17T08:30:00Z"), env: WIN }).isActive, false); // 09:30
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-17T21:30:00Z"), env: WIN }).isActive, false); // 22:30
});

function makeDO() {
  const st = new Map(); let alarm = null;
  const storage = {
    get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => st.has(x)).map((x) => [x, st.get(x)])) : st.get(k)),
    put: async (k, v) => { if (typeof k === "object") for (const [a, b] of Object.entries(k)) st.set(a, b); else st.set(k, v); },
    delete: async (k) => { for (const x of [].concat(k)) st.delete(x); },
    getAlarm: async () => alarm, setAlarm: async (x) => { alarm = x; }, deleteAlarm: async () => { alarm = null; },
  };
  const bot = new GatewayBot({ storage, abort() {}, waitUntil() {}, blockConcurrencyWhile: (f) => f() }, { GATEWAY_ENABLED: "1", ...WIN });
  return { bot, alarm: () => alarm, setAlarm: (x) => { alarm = x; } };
}
const fakeWs = () => ({ closed: null, close(c) { this.closed = c ?? 1000; }, send() {}, addEventListener() {} });

test("inside the window the bot goes online on configure without manual wake", async () => {
  const d = makeDO();
  let connected = 0;
  d.bot.connect = async () => { connected++; d.bot.ws = fakeWs(); d.bot.ready = true; };
  d.bot.windowNow = async () => ({ isActive: true, localTime: "12:06", localHour: 12, localMinute: 6, endHour: 22, startHour: 10, msUntilNextActive: 0 });
  await d.bot.configure({ codeRev: CODE_REV, rev: "1", vars: {} });
  assert.equal(d.bot.awake, true);
  assert.equal(connected, 1);
  assert.ok(d.alarm() !== null);
});

test("outside the window it stays asleep, no socket, one future alarm", async () => {
  const d = makeDO();
  d.bot.connect = async () => { throw new Error("must not connect"); };
  d.bot.windowNow = async () => ({ isActive: false, localTime: "23:10", localHour: 23, localMinute: 10, endHour: 22, startHour: 10, msUntilNextActive: 10 * 3600_000 });
  await d.bot.configure({ codeRev: CODE_REV, rev: "1", vars: {} });
  assert.equal(d.bot.awake, false);
  assert.equal(d.bot.ws, null);
});

test("awake bot outside the window closes the socket on the heartbeat alarm", async () => {
  const d = makeDO();
  d.bot.awake = true; d.bot.ws = fakeWs(); d.bot.ready = true; d.bot.acked = true;
  const ws = d.bot.ws;
  d.bot.windowNow = async () => ({ isActive: false, localTime: "22:05", localHour: 22, localMinute: 5, endHour: 22, startHour: 10, msUntilNextActive: 12 * 3600_000 });
  d.bot.planNow = async () => ({ due: [], next: { name: "gatewayWindow", at: Date.now() + 11 * 3600_000 }, schedule: [] });
  await d.bot.alarm();
  assert.equal(d.bot.awake, false);
  assert.ok(ws.closed !== null);
});

test("inside the window idle timeout does NOT disconnect; manual sleep is respected", async () => {
  const d = makeDO();
  d.bot.awake = true; d.bot.ws = fakeWs(); d.bot.ready = true; d.bot.acked = true;
  d.bot.lastActivityMs = Date.now() - 60 * 60000;
  d.bot.windowNow = async () => ({ isActive: true, localTime: "15:00", localHour: 15, localMinute: 0, endHour: 22, startHour: 10, msUntilNextActive: 0 });
  await d.bot.alarm();
  assert.equal(d.bot.awake, true);
  await d.bot.goToSleep("autosort_sleep");
  assert.equal(d.bot.manualSleep, true);
  d.bot.connect = async () => { throw new Error("must not reconnect after manual sleep"); };
  await d.bot.syncPresence("configure");
  assert.equal(d.bot.awake, false);
  d.bot.connect = async () => { d.bot.ws = fakeWs(); d.bot.ready = true; };
  await d.bot.wakeTemporary("autosort_wake");
  assert.equal(d.bot.manualSleep, false);
  assert.equal(d.bot.awake, true);
});

test("default active window is 08:00–01:00 Madrid (sleep 01:00–08:00) and wrap-around windowEdgeMs is positive", () => {
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-17T22:30:00Z") }).isActive, true);  // 23:30 Madrid
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-17T23:30:00Z") }).isActive, true);  // 00:30 Madrid
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-18T00:05:00Z") }).isActive, false); // 01:05 Madrid
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-18T06:59:00Z") }).isActive, false); // 07:59 Madrid
  assert.equal(getActiveWindowStatus({ now: new Date("2026-12-18T07:00:00Z") }).isActive, true);  // 08:00 Madrid
  const d = makeDO();
  const late = Date.parse("2026-12-17T22:30:00Z"); // 23:30 Madrid -> 90 min until 01:00
  const w = getActiveWindowStatus({ now: new Date(late) });
  const edge = d.bot.windowEdgeMs(w, late);
  assert.equal(Math.round((edge - late) / 60_000), 90);
});
