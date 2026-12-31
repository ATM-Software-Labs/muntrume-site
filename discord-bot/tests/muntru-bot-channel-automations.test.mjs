import { test } from "node:test";
import assert from "node:assert/strict";
import {
  planAutomations, buildAutomationPost, resolveAutomationChannel, runChannelAutomation, withTimeout, channelRecentlyPosted,
  AUTOMATION_SLOTS, CHANNELS, STATE_KEY, CHANNEL_MIN_GAP_MS, weekKey, slotThisWeek, langForWeek,
} from "../../workers/muntru-bot/channel-automations.mjs";
import * as automations from "../../workers/muntru-bot/channel-automations.mjs";
import { maybeSendRacesMotivation } from "../../workers/muntru-bot/races-motivation.mjs";

const DATA = {
  seasonStart: "2026-12-15", variants: ["_Q", "_R", "_END", "_W"], garage61: { totalRealVariantSto: 96 },
  weeks: [
    { weekNum: 1, gtSprintTrack: "Autodromo Nazionale Monza", gtSprintConfig: "Grand Prix", imsaTrack: "Watkins Glen International", imsaConfig: "Classic Boot" },
    { weekNum: 2, gtSprintTrack: "Road America", gtSprintConfig: "Full Course", imsaTrack: "Circuit Paul Ricard", imsaConfig: "Grand Prix" },
    { weekNum: 3, gtSprintTrack: "Circuit Paul Ricard", gtSprintConfig: "Grand Prix", imsaTrack: null },
  ],
};
// Thursday 2026-12-17 18:31 Madrid (17:31Z), season week 1
const THU = Date.parse("2026-12-17T17:31:00Z");
const MON_W2 = Date.parse("2026-12-21T18:05:00Z");

function memStore(seed = {}) {
  const st = new Map(Object.entries(seed)); const writes = [];
  return { st, writes, get: async (k) => st.get(k), put: async (k, v) => { writes.push(k); st.set(k, v); } };
}
function okApi(calls = []) { return async (m, r, b) => { calls.push({ m, r, b }); return { ok: true, status: 200, data: { id: "1" } }; }; }

test("slots are weekly and in Madrid time; week key is the Madrid Monday", () => {
  assert.equal(weekKey(THU), "2026-12-14");
  assert.equal(new Date(slotThisWeek(THU, AUTOMATION_SLOTS.raceSession)).toISOString(), "2026-12-17T17:30:00.000Z");
  assert.equal(new Date(slotThisWeek(THU, AUTOMATION_SLOTS.automatedStatus)).toISOString(), "2026-12-14T09:30:00.000Z");
});

test("planner: due only inside the catch-up grace, never twice a week, no late burst after a deploy", () => {
  const p = planAutomations(THU, {}, {});
  assert.deepEqual(p.due, ["raceSession"]);
  const later = planAutomations(THU, { raceSession: "2026-12-14" }, {});
  assert.deepEqual(later.due, []);
  const nextRace = later.sched.find((s) => s.name === "raceSession");
  assert.equal(new Date(nextRace.at).toISOString(), "2026-12-24T17:30:00.000Z");
  // Monday's slots missed by days are moved to next Monday, not posted on Thursday
  assert.ok(later.sched.find((s) => s.name === "automatedStatus").at > THU);
  assert.deepEqual(planAutomations(THU, {}, { CHANNEL_AUTOMATIONS_ENABLED: "0" }).due, []);
});

test("RACES session notice: ordered list, short, ES / EN / CA", () => {
  for (const lang of ["es", "en", "ca"]) {
    const p = buildAutomationPost("raceSession", { data: DATA, nowMs: THU, lang });
    const lines = p.content.split("\n");
    assert.match(lines[1], /^1\. GT3 Sprint — Autodromo Nazionale Monza \(Grand Prix\)$/);
    assert.match(lines[2], /^2\. Multicla/);
    assert.ok(p.content.length < 400);
  }
  assert.match(buildAutomationPost("raceSession", { data: DATA, nowMs: THU, lang: "es" }).content, /Sesiones de la semana/);
  assert.match(buildAutomationPost("raceSession", { data: DATA, nowMs: THU, lang: "en" }).content, /This week's sessions/);
  assert.match(buildAutomationPost("raceSession", { data: DATA, nowMs: THU, lang: "ca" }).content, /Sessions de la setmana/);
  assert.equal(buildAutomationPost("raceSession", { data: { weeks: [] }, nowMs: THU }), null, "nothing to announce -> no post");
});

test("SETUPS / AUTOMATED / COMMUNITY posts are brief, structured, trilingual, no FAQ menus", () => {
  const all = [];
  for (const name of ["setupsStatus", "automatedStatus", "communityDigest"]) {
    for (const lang of ["es", "en", "ca"]) {
      const p = buildAutomationPost(name, { data: DATA, nowMs: THU, lang });
      assert.ok(p && p.content.length > 40 && p.content.length < 700, name + lang);
      assert.match(p.content, /^\*\*/, "starts with a bold title, no emoji");
      assert.ok(!/faq|preguntas frecuentes|support ticket|¿en qué puedo ayudarte|how can i help/i.test(p.content));
      assert.ok(!/https?:\/\/(?!(?:[a-z0-9-]+\.)?muntru\.me)/.test(p.content), "links only to muntru.me");
      assert.ok(!/<https:\/\/(?:[a-z0-9-]+\.)?muntru\.me\/[^>]*>/.test(p.content) || /<https:\/\/(?:muntru\.me\/(guides|tracks|setups|calendar|bop|recursos|noticias|overlay)|skins\.muntru\.me)\//.test(p.content));
      all.push(p.content);
    }
  }
  assert.equal(new Set(all).size, all.length, "each language/channel has its own text");
  assert.ok(new Set(["es", "en", "ca"].map((_, i) => langForWeek(i + 1))).size === 3, "languages rotate week by week");
});

test("Guides & Hotlaps: base guide, official muntru.me pages, weekly hotlap; never RACE FORUM or #general", () => {
  const p = buildAutomationPost("guidesHotlaps", { data: DATA, nowMs: THU, lang: "es" });
  assert.match(p.content, /<https:\/\/muntru\.me\/guides\/>/);
  assert.match(p.content, /<https:\/\/muntru\.me\/tracks\/>/);
  assert.match(p.content, /Hotlap de la semana: Autodromo Nazionale Monza/);
  assert.match(p.content, new RegExp("<#" + CHANNELS.clips + ">"));
  // dedicated channel by name wins, fallback is #laps
  const meta = { map: new Map([[CHANNELS.raceForum, { name: "race-forum", type: 15 }], ["999", { name: "📚┃guides-and-hotlaps", type: 0 }]]) };
  assert.equal(resolveAutomationChannel("guidesHotlaps", { meta }), "999");
  assert.equal(resolveAutomationChannel("guidesHotlaps", {}), CHANNELS.guidesHotlaps);
  // even a misconfigured env or a forum named "guides" never routes to RACE FORUM / #general
  assert.equal(resolveAutomationChannel("guidesHotlaps", { env: { GUIDES_HOTLAPS_CHANNEL_ID: CHANNELS.raceForum } }), null);
  assert.equal(resolveAutomationChannel("guidesHotlaps", { env: { GUIDES_HOTLAPS_CHANNEL_ID: CHANNELS.general } }), null);
  const trap = { map: new Map([[CHANNELS.raceForum, { name: "guides", type: 15 }]]) };
  assert.equal(resolveAutomationChannel("guidesHotlaps", { meta: trap }), CHANNELS.guidesHotlaps);
  for (const n of Object.keys(AUTOMATION_SLOTS)) {
    const ch = resolveAutomationChannel(n, {});
    assert.ok(ch && ch !== CHANNELS.raceForum && ch !== CHANNELS.general, n);
  }
});

test("send: one write only after a real send; week dedupe and channel gap skip with 0 writes", async () => {
  const store = memStore(); const calls = [];
  const r = await runChannelAutomation("raceSession", { api: okApi(calls), store, data: DATA, now: THU });
  assert.equal(r.action, "sent"); assert.equal(r.writes, 2); assert.deepEqual(store.writes, [STATE_KEY, "races_motivation_v1"]); // + the per-session phrase keys
  assert.equal(calls[0].r, "/channels/" + CHANNELS.races + "/messages");
  assert.deepEqual(calls[0].b.allowed_mentions, { parse: [] });
  const again = await runChannelAutomation("raceSession", { api: okApi(calls), store, data: DATA, now: THU + 60_000 });
  assert.equal(again.reason, "already_posted"); assert.equal(store.writes.length, 2); assert.equal(calls.length, 1);
  // next week, but another automated post in the same channel less than the gap ago
  const s2 = memStore({ [STATE_KEY]: { lastByChannel: { [CHANNELS.races]: MON_W2 + 3 * 86400_000 - 60_000 } } });
  const g = await runChannelAutomation("raceSession", { api: okApi(), store: s2, data: DATA, now: MON_W2 + 3 * 86400_000 });
  assert.equal(g.reason, "channel_gap"); assert.equal(s2.writes.length, 0);
  assert.equal(await channelRecentlyPosted(store, CHANNELS.races, THU + 60_000), true);
  assert.equal(await channelRecentlyPosted(store, CHANNELS.races, THU + CHANNEL_MIN_GAP_MS + 1), false);
});

test("timeouts, errors and fallback: never hangs, never retries, never writes", async () => {
  const store = memStore();
  const t0 = Date.now();
  const hang = await runChannelAutomation("setupsStatus", { api: () => new Promise(() => {}), store, data: DATA, now: THU, timeoutMs: 50 });
  assert.equal(hang.ok, false); assert.equal(hang.reason, "timeout"); assert.ok(Date.now() - t0 < 2000);
  let n = 0;
  const thrown = await runChannelAutomation("setupsStatus", { api: async () => { n++; throw new Error("boom"); }, store, data: DATA, now: THU });
  assert.equal(thrown.ok, false); assert.equal(n, 1, "one attempt only");
  const http = await runChannelAutomation("setupsStatus", { api: async () => ({ ok: false, status: 403 }), store, data: DATA, now: THU });
  assert.equal(http.ok, false); assert.equal(http.status, 403);
  assert.equal(store.writes.length, 0);
  assert.deepEqual(await withTimeout(() => new Promise(() => {}), 10), { ok: false, status: 0, data: { error: "timeout" } });
  // deterministic: same inputs -> same text
  assert.equal(buildAutomationPost("communityDigest", { data: DATA, nowMs: THU }).content, buildAutomationPost("communityDigest", { data: DATA, nowMs: THU }).content);
  // dry-run and disabled write nothing
  assert.equal((await runChannelAutomation("raceSession", { api: okApi(), store, data: DATA, now: THU, dryRun: true })).writes, 0);
  assert.equal((await runChannelAutomation("raceSession", { env: { CHANNEL_AUTOMATIONS_ENABLED: "0" }, api: okApi(), store, data: DATA, now: THU })).reason, "disabled");
  assert.equal(store.writes.length, 0);
});

test("anti-loop and 0 D1: scheduler-only module, no message handler, no D1 access", async () => {
  const names = Object.keys(automations);
  assert.ok(!names.some((k) => /message|onMessage|handle/i.test(k)), names.join(","));
  const env = { DB: { prepare() { throw new Error("D1 must not be read"); } } };
  const store = memStore();
  const r = await runChannelAutomation("communityDigest", { env, api: okApi(), store, data: DATA, now: THU });
  assert.equal(r.action, "sent");
});

test("#races motivation: skips (0 writes) right after a session notice, and is bounded by a timeout", async () => {
  const store = memStore();
  const busy = await maybeSendRacesMotivation({ api: okApi(), store, now: () => THU, channelBusy: async () => true });
  assert.equal(busy.reason, "channel_gap"); assert.equal(store.writes.length, 0);
  const t0 = Date.now();
  const slow = await maybeSendRacesMotivation({ api: () => new Promise(() => {}), store, now: () => THU, timeoutMs: 50 });
  assert.equal(slow.ok, false); assert.equal(store.writes.length, 0); assert.ok(Date.now() - t0 < 2000);
  const ok = await maybeSendRacesMotivation({ api: okApi(), store, now: () => THU, channelBusy: async () => false });
  assert.equal(ok.sent, true); assert.equal(store.writes.length, 1);
  const cd = await maybeSendRacesMotivation({ api: okApi(), store, now: () => THU + 3600_000 });
  assert.equal(cd.skipped, true); assert.equal(store.writes.length, 1);
});

test("RACES: each session of the day gets its own distinct phrase, never one of the last 8, in the post language", async () => {
  const { PHRASES, MOTIVATION_KEY, RECENT_KEEP } = await import("../../workers/muntru-bot/races-motivation.mjs");
  const lang = automations.automationLang("raceSession", DATA, THU);
  const recent = PHRASES[lang].slice(0, RECENT_KEEP).map((_, i) => lang + ":" + i);
  const store = memStore({ [MOTIVATION_KEY]: { recent, day: "2026-12-16", count: 1 } });
  const calls = [];
  const r = await runChannelAutomation("raceSession", { api: okApi(calls), store, data: DATA, now: THU, rand: () => 0 });
  assert.equal(r.action, "sent"); assert.equal(r.phrases, 2);
  const lines = calls[0].b.content.split("\n").filter((l) => /^\s+_.+_$/.test(l)).map((l) => l.trim().slice(1, -1));
  assert.equal(lines.length, 2, "one phrase under each of the 2 sessions");
  assert.notEqual(lines[0], lines[1]);
  for (const l of lines) { assert.ok(PHRASES[lang].includes(l)); assert.ok(!recent.map((k) => PHRASES[lang][Number(k.split(":")[1])]).includes(l), "not a recent phrase"); }
  const mot = store.st.get(MOTIVATION_KEY);
  assert.equal(mot.recent.length, RECENT_KEEP); assert.equal(mot.count, 1, "daily motivator count untouched");
});

test("explicit immediate run skips only the channel gap; the motivator can follow the sessions post", async () => {
  const s2 = memStore({ [STATE_KEY]: { lastByChannel: { [CHANNELS.races]: THU - 60_000 } } });
  const g = await runChannelAutomation("raceSession", { api: okApi(), store: s2, data: DATA, now: THU });
  assert.equal(g.reason, "channel_gap");
  const e = await runChannelAutomation("raceSession", { api: okApi(), store: s2, data: DATA, now: THU, explicit: true });
  assert.equal(e.action, "sent");
  const again = await runChannelAutomation("raceSession", { api: okApi(), store: s2, data: DATA, now: THU + 1000, explicit: true });
  assert.equal(again.reason, "already_posted", "weekly dedupe still applies");
  const busy = async () => true;
  const m1 = await maybeSendRacesMotivation({ api: okApi(), store: s2, now: () => THU, channelBusy: busy });
  assert.equal(m1.reason, "channel_gap");
  const m2 = await maybeSendRacesMotivation({ api: okApi(), store: s2, now: () => THU, channelBusy: busy, explicit: true, rand: () => 0.5 });
  assert.equal(m2.sent, true);
  const m3 = await maybeSendRacesMotivation({ api: okApi(), store: s2, now: () => THU + 1000, channelBusy: busy, explicit: true });
  assert.equal(m3.reason, "cooldown", "cooldown / daily cap still apply to explicit runs");
});

test("the #races motivator never repeats a session phrase translated into another language", async () => {
  const { pickPhrase } = await import("../../workers/muntru-bot/races-motivation.mjs");
  for (let i = 0; i < 20; i++) {
    const p = pickPhrase({ recent: ["es:6", "es:3"], lastLang: "es" }, Math.random);
    assert.ok(!["6", "3"].includes(p.key.split(":")[1]));
  }
});
