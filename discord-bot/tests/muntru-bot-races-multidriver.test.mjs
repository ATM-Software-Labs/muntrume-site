import test from "node:test";
import assert from "node:assert/strict";
import { raceResultKey, extractDrivers, createRaceDedupe } from "../../workers/muntru-bot/races-feed.mjs";
import { replyToLiveRaceResult, catchUpRacePhrases, RACES_CHANNEL_ID, RESULT_BOT_IDS } from "../../workers/muntru-bot/race-phrases.mjs";

const URL1 = "https://members-ng.iracing.com/racing/results-stats/results?subsessionid=70123456";
const bot = RESULT_BOT_IDS[0];
const mk = (id, driver, { url = URL1, extra = [] } = {}) => ({
  id,
  channel_id: RACES_CHANNEL_ID,
  timestamp: new Date().toISOString(),
  author: { id: bot, bot: true },
  webhook_id: undefined,
  embeds: [{
    title: "🏁 Race Results: P3/27",
    url,
    fields: [
      { name: "Series", value: "IMSA iRacing Series" },
      { name: "Track", value: "Watkins Glen International" },
      { name: "Car", value: "BMW M4 GT3 EVO" },
      { name: "Start Position", value: "5" },
      { name: "Driver 1: " + driver, value: "SR: 3.50 (+0.10) | iR: 2500 (+20) | Incidents: 2" },
      ...extra,
    ],
  }],
});

test("races-feed: same subsessionId, different teammates -> different keys; same teammate -> same key (dedupe kept)", () => {
  const a = mk("1", "Alberto Trujillo");
  const b = mk("2", "Mateo Ruiz");
  const a2 = mk("3", "Alberto Trujillo"); // repost / catch-up of the same driver result
  assert.notEqual(raceResultKey(a), raceResultKey(b));
  assert.equal(raceResultKey(a), raceResultKey(a2));
  assert.match(raceResultKey(a), /^u:.*subsessionid=70123456\|d:alberto trujillo$/);
  // multi-driver detection in title/description/content (not only the first match)
  const multi = { id: "9", content: "Driver 1: Ana Gil\nDriver 2: Luis Paz", embeds: [{ title: "Race Results: P1/10", description: "Driver 1: Ana Gil\nDriver 2: Luis Paz" }] };
  assert.deepEqual(extractDrivers(multi).map((d) => d.name), ["Ana Gil", "Luis Paz"]);
});

test("races-feed: dedupe.release lets a failed reply be answered later", () => {
  const d = createRaceDedupe();
  assert.equal(d.claim("k"), true);
  assert.equal(d.claim("k"), false);
  d.release("k");
  assert.equal(d.claim("k"), true);
});

test("live reply: every teammate of one subsession gets exactly one reply; failed send is retried by catch-up without duplicates", async () => {
  const posts = [];
  let failNext = false;
  const api = async (method, route, body) => {
    if (method === "POST") {
      if (failNext) { failNext = false; return { ok: false, status: 500, data: {} }; }
      posts.push(body);
      return { ok: true, status: 200, data: { id: "r" + posts.length } };
    }
    return { ok: true, status: 200, data: [] };
  };
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const dedupe = createRaceDedupe();
  const resolver = { resolve: async () => ({ userId: null, via: "none" }) };
  const env = { RACES_RESULTS_CHANNEL_ID: RACES_CHANNEL_ID };
  const run = (msg) => replyToLiveRaceResult({ msg, env, api, store, resolver, dedupe, selfId: "bot-self" });

  const r1 = await run(mk("1", "Alberto Trujillo"));
  const r2 = await run(mk("2", "Mateo Ruiz"));
  assert.equal(r1.action, "sent");
  assert.equal(r2.action, "sent", "2nd teammate of the same subsession must not be a duplicate");
  const dup = await run(mk("3", "Alberto Trujillo"));
  assert.equal(dup.reason, "duplicate");
  assert.equal(posts.length, 2);

  // failed send releases the claim, so the next attempt (live retry / catch-up) can answer it
  failNext = true;
  const bad = await run(mk("4", "Lucia Marin"));
  assert.equal(bad.ok, false);
  const retry = await run(mk("4", "Lucia Marin"));
  assert.equal(retry.action, "sent");
  assert.equal(posts.length, 3);
});

test("live reply: all drivers of one message are mentioned only when resolved; no @everyone/roles", async () => {
  const posts = [];
  const api = async (method, route, body) => { if (method === "POST") { posts.push(body); return { ok: true, status: 200, data: { id: "x" } }; } return { ok: true, status: 200, data: [] }; };
  const resolver = { resolve: async (d) => (d.name === "Ana Gil" ? { userId: "123456789012345678", via: "alias" } : { userId: null, via: "none" }) };
  const msg = mk("7", "Ana Gil", { url: URL1 + "1", extra: [{ name: "Driver 2: Luis Paz", value: "SR: 3.1 (+0.0) | iR: 2000 (+5) | Incidents: 4" }] });
  const out = await replyToLiveRaceResult({ msg, env: {}, api, resolver, dedupe: createRaceDedupe(), selfId: "bot-self" });
  assert.equal(out.action, "sent");
  assert.match(posts[0].content, /<@123456789012345678> \+ \*\*Luis Paz\*\*/);
  assert.deepEqual(posts[0].allowed_mentions, { parse: [], users: ["123456789012345678"], replied_user: false });
});

test("catch-up: teammates sharing a subsession are all answered once; Gateway-answered keys are skipped", async () => {
  const posts = [];
  const msgs = [mk("11", "Alberto Trujillo"), mk("12", "Mateo Ruiz")];
  const api = async (method, route, body) => {
    if (method === "GET") return { ok: true, status: 200, data: msgs };
    posts.push(body);
    return { ok: true, status: 200, data: { id: "p" + posts.length } };
  };
  const dedupe = createRaceDedupe();
  dedupe.claim(raceResultKey(msgs[0])); // live Gateway already answered the first teammate
  const resolver = { resolve: async () => ({ userId: null, via: "none" }) };
  const out = await catchUpRacePhrases({ env: { RACES_RESULTS_CHANNEL_ID: RACES_CHANNEL_ID, DISCORD_APPLICATION_ID: "bot-self" }, api, store: null, resolver, dedupe });
  assert.equal(out.action, "sent");
  assert.equal(posts.length, 1);
  assert.equal(posts[0].message_reference.message_id, "12");
  assert.doesNotMatch(JSON.stringify(posts), /hymo/i);
});
