import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { planTasks, madridHourToday, nextMadridHour, madridDateKey } from "../../workers/muntru-bot/task-schedule.mjs";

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
const outFile = path.join(mkdtempSync(path.join(tmpdir(), "muntru-tasks-")), "gateway.mjs");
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

// 2026-12-17 10:17 Madrid = 09:17 UTC
const NOW = Date.parse("2026-12-17T09:17:00Z");

test("madrid hour helpers (winter, UTC+1)", () => {
  assert.equal(new Date(madridHourToday(NOW, 10)).toISOString(), "2026-12-17T09:00:00.000Z");
  assert.equal(new Date(nextMadridHour(NOW, 21)).toISOString(), "2026-12-17T20:00:00.000Z");
  assert.equal(new Date(nextMadridHour(NOW, 9)).toISOString(), "2026-12-18T08:00:00.000Z");
  assert.equal(madridDateKey(NOW), "2026-12-17");
});

test("plan: overdue tasks are due, next alarm is the next real task (19:00 Madrid)", () => {
  const p = planTasks(NOW, { newsletterDoneDay: null, radarLast: 0, healthLast: 0, bopLast: 0 }, { DAILY_DIGEST_ENABLED: "1", CHANNEL_AUTOMATIONS_ENABLED: "0", RACE_PHRASES_ENABLED: "0" });
  assert.deepEqual(p.due.sort(), ["appUpdates", "bopLaps", "iracingNews", "newsletter", "onboardSweep", "radar", "serverHealth", "setupsUpdates", "siteHealth", "weeklyBriefing"].sort());
  assert.equal(p.next.name, "racesMotivation"); // 19:00 Madrid, before the 21:00 owner digest
  assert.equal(new Date(p.next.at).toISOString(), "2026-12-17T18:00:00.000Z");
});

test("plan: nothing due -> next is the earliest future task; done tasks are not due again (no duplicates)", () => {
  const p = planTasks(NOW, { newsletterDoneDay: "2026-12-17", radarLast: NOW - 3600_000, healthLast: NOW - 3600_000, bopLast: NOW - 3600_000, weeklyBriefingDay: "2026-12-17", setupsUpdatesDay: "2026-12-17", appUpdatesDay: "2026-12-17", iracingNewsLast: NOW - 3600_000, siteHealthLast: NOW - 60_000, onboardSweepLast: NOW - 60_000, ownerDoneDay: "2026-12-17", digestHour: 21, digestEnabled: true }, { CHANNEL_AUTOMATIONS_ENABLED: "0", RACE_PHRASES_ENABLED: "0" });
  assert.deepEqual(p.due, []);
  assert.equal(p.next.name, "siteHealth");
  assert.equal(p.next.at, NOW - 60_000 + 15 * 60_000);
});


// The daytime window (10:00–22:00 Madrid) keeps the bot online; these legacy cases describe the night behaviour,
// so pin the window to an hour that is never "now".
function nightWindowEnv() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hour12: false }).format(new Date())) % 24;
  const s = (h + 2) % 24;
  return { BOT_ACTIVE_WINDOW: { startHour: s, endHour: (s + 1) % 24 } };
}
function makeDO(seed = {}) {
  const st = new Map(Object.entries(seed)); let alarm = null; const writes = [];
  const storage = {
    get: async (k) => (Array.isArray(k) ? new Map(k.filter((x) => st.has(x)).map((x) => [x, st.get(x)])) : st.get(k)),
    put: async (k, v) => { if (typeof k === "object") { for (const [a, b] of Object.entries(k)) { st.set(a, b); writes.push(a); } } else { st.set(k, v); writes.push(k); } },
    delete: async (k) => { for (const x of [].concat(k)) st.delete(x); },
    getAlarm: async () => alarm, setAlarm: async (t) => { alarm = t; }, deleteAlarm: async () => { alarm = null; },
  };
  const bot = new GatewayBot({ storage, abort() {}, waitUntil() {}, blockConcurrencyWhile: (f) => f() }, { DISCORD_APPLICATION_ID: "1", GATEWAY_ENABLED: "1" });
  return { bot, st, writes, alarm: () => alarm };
}

test("asleep DO: alarm runs due tasks over REST without opening the WebSocket, then sets ONE future alarm", async () => {
  const d = makeDO();
  d.bot.env = { ...d.bot.env, ...nightWindowEnv() };
  const calls = [];
  d.bot.runRadar = async () => { calls.push("radar"); d.st.set("radar_last_run_ms", Date.now()); return { ok: true }; };
  d.bot.runServerHealth = async () => { calls.push("health"); d.st.set("server_health_last_run_ms", Date.now()); return { ok: true }; };
  d.bot.syncBopLaps = async () => { calls.push("bop"); return { ok: true, skipped: true }; };
  d.bot.sendWeeklyBriefing = async () => { calls.push("weekly"); return { ok: true, skipped: true }; };
  d.bot.checkSetupsUpdates = async () => { calls.push("setups"); return { ok: true, skipped: true }; };
  d.bot.runAppUpdates = async () => { calls.push("app"); return { ok: true, skipped: true }; };
  d.bot.runIracingNews = async () => { calls.push("news"); return { ok: true, skipped: true }; };
  d.bot.runSiteHealthWatch = async () => { calls.push("site"); d.st.set("site_health_last_run_ms", Date.now()); return { ok: true }; };
  d.bot.sweepOnboardingPending = async () => { calls.push("sweep"); d.st.set("onboard_sweep_last_run_ms", Date.now()); return { ok: true }; };
  d.bot.runMergedOwnerDigest = async () => ({ ok: true, action: "skip" });
  d.bot.connect = async () => { throw new Error("must not connect"); };
  await d.bot.alarm();
  assert.equal(d.bot.ws, null);
  assert.equal(d.bot.awake, false);
  assert.ok(calls.includes("radar") && calls.includes("health"));
  assert.ok(d.alarm() > Date.now() + 60_000, "next alarm is in the future, not a short loop");
  const n = calls.length;
  // second alarm right away: nothing is due any more -> no repeats
  await d.bot.alarm();
  assert.equal(calls.length, n, "no duplicate runs");
  assert.ok(d.alarm() > Date.now() + 60_000);
});

test("configure while asleep schedules the catch-up alarm instead of deleting it; status reports tasks", async () => {
  const d = makeDO();
  d.bot.env = { ...d.bot.env, ...nightWindowEnv() };
  await d.bot.configure({ codeRev: "58", rev: "x", vars: {} });
  assert.ok(d.alarm() !== null);
  assert.ok(d.alarm() <= Date.now() + 10_000, "overdue tasks are caught up shortly after deploy");
  const s = await d.bot.status();
  assert.equal(s.power, "sleeping");
  assert.ok(s.tasks && "nextAlarm" in s.tasks);
});

test("going to sleep keeps a one-shot task alarm", async () => {
  const d = makeDO({ radar_last_run_ms: Date.now(), server_health_last_run_ms: Date.now(), newsletter_offd1_v1: { day: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date()), ok: true }, sched_marks_v1: { weeklyBriefingDay: "x", setupsUpdatesDay: "x" } });
  d.bot.awake = true;
  await d.bot.goToSleep("idle");
  assert.equal(d.bot.awake, false);
  assert.ok(d.alarm() === null || d.alarm() > Date.now());
});

test("plan: race phrases every 90 min only inside 08:00–01:00 Madrid (sleep 01:00–08:00, no 24/7 loop)", () => {
  const env = { CHANNEL_AUTOMATIONS_ENABLED: "0" };
  const noon = Date.parse("2026-12-17T11:00:00Z"); // 12:00 Madrid
  assert.ok(planTasks(noon, { racePhrasesLast: 0 }, env).due.includes("racePhrases"));
  const recent = planTasks(noon, { racePhrasesLast: noon - 30 * 60_000 }, env);
  assert.ok(!recent.due.includes("racePhrases"));
  assert.equal(recent.schedule.find((s) => s.name === "racePhrases").at, noon + 60 * 60_000);
  const lateEvening = Date.parse("2026-12-17T23:30:00Z"); // 00:30 Madrid (active late-night simracing slot)
  assert.ok(planTasks(lateEvening, { racePhrasesLast: 0 }, env).due.includes("racePhrases"));
  const deepNight = Date.parse("2026-12-18T00:30:00Z"); // 01:30 Madrid (sleep window 01:00–08:00)
  const n = planTasks(deepNight, { racePhrasesLast: 0 }, env);
  assert.ok(!n.due.includes("racePhrases"));
  assert.equal(new Date(n.schedule.find((s) => s.name === "racePhrases").at).toISOString(), "2026-12-18T07:00:00.000Z");
  assert.ok(!planTasks(noon, {}, { ...env, RACE_PHRASES_ENABLED: "0" }).schedule.some((s) => s.name === "racePhrases"));
});
