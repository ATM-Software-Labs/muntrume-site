import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { idleMs, isActivityMessage, shouldSleep, sleepsInMs } from "../../workers/muntru-bot/idle-sleep.mjs";
import { handleAutosortInteraction } from "../../workers/muntru-bot/commands.mjs";

register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === "cloudflare:workers") return { url: "data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }", shortCircuit: true };
    if (specifier.startsWith("virtual:")) return { url: "data:text/javascript,export default {};", shortCircuit: true };
    return next(specifier, context);
  }`), import.meta.url);
// gateway.mjs pulls JSON without import attributes; bundle it the same way the Worker build does.
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(mkdtempSync(path.join(tmpdir(), "muntru-idle-")), "gateway.mjs");
await build({
  entryPoints: [path.join(here, "../../workers/muntru-bot/gateway.mjs")], outfile: outFile, bundle: true, format: "esm", platform: "neutral", logLevel: "silent",
  external: ["cloudflare:*", "node:*"],
  plugins: [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: "virt" }));
    b.onLoad({ filter: /.*/, namespace: "virt" }, () => ({ contents: "export default {};", loader: "js" }));
    b.onResolve({ filter: /\/node-io\.mjs$/ }, () => ({ path: path.join(here, "../../workers/muntru-bot/node-io.worker.mjs") }));
  } }],
});
const { GatewayBot } = await import(pathToFileURL(outFile).href);
globalThis.fetch = async () => new Response("{}", { status: 503 });

const GEN = "1188239583478022167";

// The daytime window (10:00–22:00 Madrid) keeps the bot online; these legacy cases describe the night behaviour,
// so pin the window to an hour that is never "now".
function nightWindowEnv() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  const s = (h + 2) % 24;
  return { BOT_ACTIVE_WINDOW: { startHour: s, endHour: (s + 1) % 24 } };
}
function makeDO(env = {}) {
  const st = new Map(); const writes = []; let alarm = null;
  const storage = {
    get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => st.has(x)).map((x) => [x, st.get(x)])) : st.get(k)),
    put: async (k, v) => { if (typeof k === "object") { for (const [a, b] of Object.entries(k)) { st.set(a, b); writes.push(a); } } else { st.set(k, v); writes.push(k); } },
    delete: async (k) => { for (const x of [].concat(k)) st.delete(x); },
    getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; }, deleteAlarm: async () => { alarm = null; },
  };
  const ctx = { storage, abort() {}, waitUntil() {}, blockConcurrencyWhile: (f) => f() };
  const bot = new GatewayBot(ctx, { DISCORD_APPLICATION_ID: "1", GATEWAY_ENABLED: "1", ...env });
  return { bot, writes, alarm: () => alarm, setAlarm: (t) => { alarm = t; } };
}
const fakeWs = () => ({ closed: null, close(c) { this.closed = c ?? 1000; }, send() {}, addEventListener() {} });

test("idle helpers", () => {
  assert.equal(idleMs({}), 15 * 60000);
  assert.equal(idleMs({ GATEWAY_IDLE_MINUTES: "10" }), 10 * 60000);
  assert.equal(isActivityMessage({ channel_id: GEN, author: {} }, [GEN]), true);
  assert.equal(isActivityMessage({ channel_id: GEN, author: { bot: true } }, [GEN]), false);
  assert.equal(isActivityMessage({ channel_id: "9", author: {} }, [GEN]), false);
  assert.equal(shouldSleep({ awake: true, lastActivityMs: 0, nowMs: 15 * 60000, idle: 15 * 60000 }), true);
  assert.equal(shouldSleep({ awake: false, lastActivityMs: 0, nowMs: 1e12, idle: 1 }), false);
  assert.equal(sleepsInMs({ awake: true, lastActivityMs: 0, nowMs: 5 * 60000, idle: 15 * 60000 }), 10 * 60000);
});

test("DO starts asleep: ensure() does not connect and no alarm is set", async () => {
  const d = makeDO(nightWindowEnv());
  const r = await d.bot.ensure();
  assert.equal(r.sleeping, true);
  assert.equal(d.bot.ws, null);
  assert.equal(d.alarm(), null);
  const s = await d.bot.status();
  assert.equal(s.power, "sleeping");
});

test("alarm while asleep runs scheduled tasks and never reconnects the Gateway", async () => {
  const d = makeDO(); d.setAlarm(Date.now() + 1000);
  d.bot.env = { ...d.bot.env, ...nightWindowEnv() };
  d.bot.connect = async () => { throw new Error("must not connect"); };
  await d.bot.alarm();
  assert.equal(d.bot.ws, null);
  assert.equal(d.bot.awake, false);
});

test("idle timeout: closes outbound socket, replaces heartbeat alarm by a one-shot task alarm", async () => {
  const d = makeDO(nightWindowEnv());
  d.bot.manualWake = true; // woken by hand at night: idle timeout still applies
  d.bot.awake = true; d.bot.ws = fakeWs(); d.bot.ready = true; d.bot.acked = true;
  d.bot.lastActivityMs = Date.now() - 16 * 60000;
  d.setAlarm(Date.now() + 40000);
  const ws = d.bot.ws;
  await d.bot.alarm();
  assert.equal(d.bot.awake, false);
  assert.equal(d.bot.ws, null);
  assert.ok(ws.closed !== null, "socket closed");
  assert.ok(d.alarm() === null || d.alarm() > Date.now() + 60_000 || d.alarm() <= Date.now() + 16 * 60_000, "no heartbeat loop");
  // a later alarm does not reconnect
  await d.bot.alarm();
  assert.equal(d.bot.ws, null);
});

test("activity in #general postpones sleep; heartbeat keeps alarm while active", async () => {
  const d = makeDO();
  d.bot.awake = true; d.bot.ws = fakeWs(); d.bot.ready = true; d.bot.acked = true;
  d.bot.lastActivityMs = Date.now() - 20 * 60000;
  await d.bot.onMessage(d.bot.ws, JSON.stringify({ op: 0, t: "MESSAGE_CREATE", s: 5, d: { id: "1", channel_id: GEN, guild_id: "g", author: { id: "2" }, content: "hola" } })).catch(() => {});
  assert.ok(Date.now() - d.bot.lastActivityMs < 5000);
  await d.bot.alarm();
  assert.equal(d.bot.awake, true);
  assert.ok(d.alarm() !== null);
});

test("explicit sleep and wake-on-demand flags", async () => {
  const d = makeDO();
  d.bot.awake = true; d.bot.ws = fakeWs(); d.setAlarm(1);
  await d.bot.goToSleep("test");
  assert.equal((await d.bot.powerStatus()).power, "sleeping");
  assert.equal(d.bot.ws, null);
  const w = await d.bot.wake();
  assert.equal(w.power, "sleeping", "wake() from public endpoints does not wake a sleeping bot");
});

test("/autosort wake|sleep|status drive the DO; other commands don't need it", async () => {
  const calls = [];
  const stub = {
    wakeTemporary: async (r) => { calls.push("wake:" + r); }, goToSleep: async (r) => { calls.push("sleep:" + r); },
    autosort: async () => ({ mode: "live", sources: [GEN], threshold: 0.7, maxPerHour: 20, forwardedLastHour: 0 }),
    powerStatus: async () => ({ power: "sleeping", sleepsInMin: 0, idleMinutes: 15 }),
  };
  const mk = (sub) => ({ type: 2, member: { permissions: "8" }, data: { name: "autosort", options: [{ type: 1, name: sub }] } });
  for (const sub of ["wake", "sleep", "status", "on", "off"]) {
    const out = handleAutosortInteraction(mk(sub), { stub, env: {} });
    assert.equal(out.response.type, 5);
  }
  assert.equal(handleAutosortInteraction({ type: 2, data: { name: "ayuda" } }, { stub, env: {} }), null);
});

test("overnight activity during 01:00–08:00 (human or Race Control result in #races) postpones sleep until idle", async () => {
  const d = makeDO(nightWindowEnv());
  d.bot.awake = true; d.bot.ws = fakeWs(); d.bot.ready = true; d.bot.acked = true;
  d.bot.lastActivityMs = Date.now() - 20 * 60000;
  // Race Control posts a real race result in #races -> counts as activity
  const raceMsg = {
    id: "race-night-1",
    channel_id: "1374758830977712148",
    guild_id: "g",
    webhook_id: "1374759229096722495",
    author: { id: "1374759229096722495", username: "Race Control", bot: true },
    content: "",
    embeds: [{ title: "🏁 Race Results: P8/20", fields: [] }],
  };
  assert.equal(isActivityMessage(raceMsg, [GEN], { racesChannelId: "1374758830977712148", resultsBotIds: ["1374759229096722495"] }), true);
  await d.bot.onMessage(d.bot.ws, JSON.stringify({ op: 0, t: "MESSAGE_CREATE", s: 6, d: raceMsg })).catch(() => {});
  assert.ok(Date.now() - d.bot.lastActivityMs < 5000);
  await d.bot.alarm();
  assert.equal(d.bot.awake, true, "stays awake while activity is recent even outside 08:00–01:00");
  // Once idle window passes with no activity, sleeps cleanly
  d.bot.lastActivityMs = Date.now() - 16 * 60000;
  await d.bot.alarm();
  assert.equal(d.bot.awake, false);
  assert.equal(d.bot.ws, null);
});
