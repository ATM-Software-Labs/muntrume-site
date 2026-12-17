import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRaceResultMessage, raceOutcome, pickResultPhrase, buildResultReply, catchUpRacePhrases, fetchTodayResults, nextLang,
  resolveSeriesLogoUrl, isExpiringOrInvalidThumbnail, formatDriverStatsMarkdown, enhanceRaceResultEmbed, patchWebhookRaceEmbed, FALLBACK_SERIES_LOGO,
  RACE_PHRASES_KEY, RACES_CHANNEL_ID, RESULT_BOT_IDS, RECENT_KEEP, RESULT_PHRASES, racesLang,
} from "../../workers/muntru-bot/race-phrases.mjs";

const SELF = "1581452035994292278";
const ENV = { DISCORD_APPLICATION_ID: SELF };
const NOW = Date.parse("2026-12-17T12:30:00Z"); // 13:30 Madrid
function result(id, ts, title, irDelta, inc, start = "P20") {
  return {
    id, timestamp: ts, author: { id: RESULT_BOT_IDS[0], username: "Race Admin", bot: true }, content: "",
    embeds: [{ title: "🏁 Race Results: " + title, fields: [
      { name: "Series", value: "GT Sprint Series" }, { name: "Track", value: "Autodromo Nazionale Monza - Grand Prix" },
      { name: "Car", value: "Acura NSX GT3 EVO 22" }, { name: "Start Position", value: start }, { name: "SOF", value: "3043" },
      { name: "Driver 1: Alberto Trujillo", value: "<@796514179707437089> | SR: 1.56 (" + (irDelta > 0 ? "+0.37" : "-0.20") + ") | iR: 3429 (" + (irDelta > 0 ? "+" : "") + irDelta + ") | Incidents: " + inc + " | Laps: 22" },
    ] }],
  };
}
const MSGS = [
  { id: "900", timestamp: "2026-12-17T11:23:08Z", author: { id: SELF, bot: true }, content: "x", message_reference: { message_id: "old-test" } },
  { id: "899", timestamp: "2026-12-17T11:19:56Z", author: { id: RESULT_BOT_IDS[0], bot: true }, content: "Test notification from iRacePlan.com", embeds: [] },
  result("898", "2026-12-17T11:04:43Z", "🥇 P1/27", 87, 0, "P23"),
  result("897", "2026-12-17T09:03:30Z", "P15/22", -34, 6),
  result("896", "2026-12-16T23:10:58Z", "P9/29", 49, 13), // yesterday (Madrid 00:10 on the 17th!) -> counts as today
  result("895", "2026-12-16T19:19:29Z", "P21/30", -31, 9), // yesterday, already answered
  { id: "894", timestamp: "2026-12-16T19:19:30Z", author: { id: SELF, bot: true }, content: "Ánimo", message_reference: { message_id: "895" } },
  { id: "893", timestamp: "2026-12-17T10:00:00Z", author: { id: "1056428300588818432", username: "human" }, content: "P1 hoy!", embeds: [] },
];
function api(msgs, posts, { failPost = false } = {}) {
  return async (m, r, b) => {
    if (m === "GET") return { ok: true, status: 200, data: msgs };
    posts.push({ r, b });
    return failPost ? { ok: false, status: 500 } : { ok: true, status: 200, data: { id: "r" + posts.length } };
  };
}
function memStore(seed = {}) { const st = new Map(Object.entries(seed)); const writes = []; return { st, writes, get: async (k) => st.get(k), put: async (k, v) => { writes.push(k); st.set(k, v); } }; }

test("parses the results embed and classifies the outcome", () => {
  const r = parseRaceResultMessage(MSGS[2]);
  assert.deepEqual([r.finishPos, r.fieldSize, r.startPos, r.irDelta, r.srDelta, r.incidents, r.laps], [1, 27, 23, 87, 0.37, 0, 22]);
  assert.equal(r.driver, "Alberto Trujillo");
  assert.equal(raceOutcome(r), "good");
  assert.equal(raceOutcome(parseRaceResultMessage(MSGS[3])), "bad");
  assert.equal(parseRaceResultMessage(MSGS[1]), null, "test notification is not a race");
  assert.equal(raceOutcome(parseRaceResultMessage(MSGS[4])), "neutral", "iR up but 13x: no clean-race praise");
  assert.equal(raceOutcome({ finishPos: 9, fieldSize: 29, startPos: 17, irDelta: 49, incidents: 2 }), "good");
  assert.match(buildResultReply(r, "Frase."), /^\*\*P1\/27\*\* · Monza GP · Acura NSX GT3 EVO 22 · `SR: 1\.56 \(\+0\.37\)` `iR: 3429 \(\+87\)` `Incidents: 0`\nFrase\.$/);
});

test("phrases are always Spanish by default (no ES -> EN -> CA rotation) and never repeat any of the last 8", () => {
  let st = { recent: [], lastLang: null };
  for (const outcome of ["good", "bad", "neutral"]) {
    st = { recent: [], lastLang: null };
    for (let i = 0; i < 30; i++) {
      const p = pickResultPhrase(outcome, st, Math.random);
      assert.equal(p.lang, "es");
      assert.ok(RESULT_PHRASES[outcome].es.includes(p.text));
      assert.ok(!st.recent.includes(p.key), "not among the last 8");
      st = { recent: [...st.recent, p.key].slice(-RECENT_KEEP), lastLang: p.lang };
    }
  }
  // stored lastLang from the old rotation (en / ca) no longer changes the language
  for (const last of ["es", "en", "ca", null]) assert.equal(pickResultPhrase("neutral", { recent: [], lastLang: last }).lang, "es");
  for (const o of Object.keys(RESULT_PHRASES)) { assert.ok(RESULT_PHRASES[o].es.length > RECENT_KEEP); for (const l of ["en", "ca"]) assert.ok(RESULT_PHRASES[o][l].length >= 5); }
});

test("#races language: Spanish unless RACES_LANG is set explicitly; never from the English webhook text", () => {
  assert.equal(racesLang({}), "es");
  assert.equal(racesLang({ RACES_LANG: "" }), "es");
  assert.equal(racesLang({ RACES_LANG: "fr" }), "es");
  assert.equal(racesLang({ RACES_LANG: "EN-us" }), "en");
  assert.equal(racesLang({ RACES_LANG: "ca" }), "ca");
  assert.equal(pickResultPhrase("good", {}, Math.random, "en").lang, "en");
});

test("catch-up replies in Spanish even when the Race Control embed is in English and the last reply was English", async () => {
  const posts = []; const store = memStore({ [RACE_PHRASES_KEY]: { done: [], recent: ["neutral:en:0"], lastLang: "en" } });
  const r = await catchUpRacePhrases({ env: ENV, api: api(MSGS, posts), store, now: NOW, rand: () => 0 });
  assert.equal(r.sent, 3);
  const esAll = Object.values(RESULT_PHRASES).flatMap((o) => o.es);
  for (const p of posts) {
    const phrase = p.b.content.split("\n").pop();
    assert.ok(esAll.includes(phrase), "Spanish phrase: " + phrase);
  }
  assert.deepEqual(r.replies.map((x) => x.lang), ["es", "es", "es"]);
  const postsEn = []; const storeEn = memStore();
  const e = await catchUpRacePhrases({ env: { ...ENV, RACES_LANG: "en" }, api: api(MSGS, postsEn), store: storeEn, now: NOW, rand: () => 0 });
  assert.deepEqual(e.replies.map((x) => x.lang), ["en", "en", "en"], "explicit RACES_LANG is honoured");
});

test("catch-up: one reply per race of today without a bot reply, oldest first, one storage write", async () => {
  const posts = []; const store = memStore();
  const r = await catchUpRacePhrases({ env: ENV, api: api(MSGS, posts), store, now: NOW, rand: () => 0 });
  assert.equal(r.action, "sent"); assert.equal(r.sent, 3); assert.equal(r.writes, 1);
  assert.deepEqual(posts.map((p) => p.b.message_reference.message_id), ["896", "897", "898"]);
  for (const p of posts) {
    assert.equal(p.r, "/channels/" + RACES_CHANNEL_ID + "/messages");
    assert.deepEqual(p.b.allowed_mentions.parse, [], "never @everyone / @here / roles");
    assert.equal(p.b.allowed_mentions.replied_user, false);
    assert.ok(!p.b.allowed_mentions.users || p.b.allowed_mentions.users.length === 1, "only the resolved driver can be pinged");
    assert.equal(p.b.message_reference.fail_if_not_exists, false);
  }
  assert.equal(new Set(posts.map((p) => p.b.content.split("\n")[1])).size, 3, "a different phrase for each race");
  assert.deepEqual(store.writes, [RACE_PHRASES_KEY]);
  const again = await catchUpRacePhrases({ env: ENV, api: api(MSGS, posts), store, now: NOW + 60_000 });
  assert.equal(again.reason, "no_new_items"); assert.equal(posts.length, 3); assert.equal(store.writes.length, 1);
});

test("never answers humans, itself, other days, #general or RACE FORUM; failures stop with no write; dry-run writes nothing", async () => {
  const posts = [];
  const dry = await catchUpRacePhrases({ env: ENV, api: api(MSGS, posts), store: memStore(), now: NOW, dryRun: true });
  assert.equal(dry.dryRun, true); assert.equal(dry.previews.length, 3); assert.equal(posts.length, 0);
  const store = memStore();
  const f = await catchUpRacePhrases({ env: ENV, api: api(MSGS, posts, { failPost: true }), store, now: NOW });
  assert.equal(f.ok, false); assert.equal(posts.length, 1, "stops at the first failure"); assert.equal(store.writes.length, 0);
  assert.equal((await catchUpRacePhrases({ env: { ...ENV, RACES_RESULTS_CHANNEL_ID: "1188239583478022167" }, api: api(MSGS, []), store, now: NOW })).reason, "channel_blocked");
  assert.equal((await catchUpRacePhrases({ env: { ...ENV, RACES_RESULTS_CHANNEL_ID: "1351882142078079017" }, api: api(MSGS, []), store, now: NOW })).reason, "channel_blocked");
  assert.equal((await catchUpRacePhrases({ env: { ...ENV, RACE_PHRASES_ENABLED: "0" }, api: api(MSGS, []), store, now: NOW })).reason, "disabled");
  const t0 = Date.now();
  const hang = await catchUpRacePhrases({ env: ENV, api: () => new Promise(() => {}), store, now: NOW, timeoutMs: 30 });
  assert.equal(hang.ok, false); assert.ok(Date.now() - t0 < 2000);
  const today = await fetchTodayResults({ env: ENV, api: api(MSGS, []), now: NOW });
  assert.deepEqual(today.results.map((x) => x.id), ["896", "897", "898"]);
});

test("series logo resolver returns permanent raster JPG/PNG (never SVG) and fallback", () => {
  const gt3 = resolveSeriesLogoUrl("GT3 Challenge Fixed by Fanatec");
  assert.match(gt3, /^https:\/\/.+fanatec-gt3-challenge.+\.jpg$/i);
  const gts = resolveSeriesLogoUrl("GT Sprint Series by Simucube");
  assert.match(gts, /^https:\/\/.+gt-sprint.+\.jpg$/i);
  const unknown = resolveSeriesLogoUrl("Completely Unknown Fictional Series 9999");
  assert.equal(unknown, FALLBACK_SERIES_LOGO);
  assert.doesNotMatch(gt3, /\.svg(\?|$)/i);
  assert.doesNotMatch(gts, /\.svg(\?|$)/i);
  assert.equal(isExpiringOrInvalidThumbnail("https://iraceplan.s3.eu-central-003.backblazeb2.com/abc?X-Amz-Expires=300"), true);
  assert.equal(isExpiringOrInvalidThumbnail("https://muntru.me/logo.svg"), true);
  assert.equal(isExpiringOrInvalidThumbnail(""), true);
  assert.equal(isExpiringOrInvalidThumbnail(gt3), false);
});

test("enhanceRaceResultEmbed fixes expiring Backblaze thumbnail and formats SR/iR/Incidents in Markdown inline code idempotently", () => {
  const emb = {
    title: "🏁 Race Results: P8/20",
    url: "https://iraceplan.com/plannings/33465813",
    color: 5763719,
    thumbnail: { url: "https://iraceplan.s3.eu-central-003.backblazeb2.com/wwbl32?X-Amz-Expires=300" },
    fields: [
      { name: "Series", value: "GT3 Challenge Fixed by Fanatec", inline: true },
      { name: "Track", value: "Autodromo Nazionale Monza - Grand Prix", inline: true },
      { name: "Driver 1: Alberto Trujillo", value: "<@1056428300588818432>\nSR: 1.58 (-0.13) | iR: 3571 (+22)\nIncidents: 7 | Laps: 12 | Best lap: 1:46.811", inline: false },
    ],
  };
  const up = enhanceRaceResultEmbed(emb);
  assert.equal(up.changed, true);
  assert.match(up.embed.thumbnail.url, /fanatec-gt3-challenge.+\.jpg$/i);
  const drv = up.embed.fields[2].value;
  assert.ok(drv.includes("`SR: 1.58 (-0.13)` · `iR: 3571 (+22)`"));
  assert.ok(drv.includes("`Incidents: 7` | Laps: 12 | Best lap: 1:46.811"));
  assert.ok(drv.includes("<@1056428300588818432>"));
  // Idempotent on second pass
  const up2 = enhanceRaceResultEmbed(up.embed);
  assert.equal(up2.changed, false);
  // Parser still reads values wrapped in inline code
  const parsed = parseRaceResultMessage({ id: "1", timestamp: "2026-12-17T22:04:21Z", author: { id: RESULT_BOT_IDS[0], bot: true }, embeds: [up.embed] });
  assert.deepEqual([parsed.sr, parsed.srDelta, parsed.ir, parsed.irDelta, parsed.incidents], [1.58, -0.13, 3571, 22, 7]);
});

test("catch-up includes late-night overnight races (e.g. 23:04 yesterday) and patches webhook embed", async () => {
  const lateMsg = {
    ...result("950", "2026-12-17T22:04:21Z", "P8/20", 22, 7, "P7"), // 23:04 Madrid on Dec 17
    webhook_id: RESULT_BOT_IDS[0],
  };
  lateMsg.embeds[0].fields[0].value = "GT3 Challenge Fixed by Fanatec";
  lateMsg.embeds[0].thumbnail = { url: "https://iraceplan.s3.eu-central-003.backblazeb2.com/x?X-Amz-Expires=300" };
  const calls = [];
  const whApi = async (m, r, b) => {
    calls.push({ m, r, b });
    if (m === "GET" && r.includes("/messages")) return { ok: true, status: 200, data: [lateMsg] };
    if (m === "GET" && r.includes("/webhooks")) return { ok: true, status: 200, data: [{ id: RESULT_BOT_IDS[0], token: "tok123" }] };
    return { ok: true, status: 200, data: { id: "rep1" } };
  };
  const morning = Date.parse("2026-12-18T08:05:00Z"); // 09:05 Madrid next day
  const res = await catchUpRacePhrases({ env: ENV, api: whApi, store: memStore(), now: morning, rand: () => 0 });
  assert.equal(res.action, "sent");
  assert.equal(res.sent, 1);
  const patchCall = calls.find((c) => c.m === "PATCH");
  assert.ok(patchCall, "patched webhook embed in place");
  assert.equal(patchCall.r, "/webhooks/" + RESULT_BOT_IDS[0] + "/tok123/messages/950");
  assert.match(patchCall.b.embeds[0].thumbnail.url, /fanatec-gt3-challenge.+\.jpg$/i);
  const postCall = calls.find((c) => c.m === "POST");
  assert.ok(postCall.b.content.includes("`SR: 1.56 (+0.37)` `iR: 3429 (+22)` `Incidents: 7`"));
});
