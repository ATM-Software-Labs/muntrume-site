import test from "node:test";
import assert from "node:assert/strict";
import {
  raceNoiseReason, raceResultKey, createRaceDedupe, extractDrivers, parseAliasMap, createMemberResolver, driverMention, normName,
} from "../../workers/muntru-bot/races-feed.mjs";

const SELF = "1581452035994292278";
function result({ id = "m1", url = null, driverField = "Driver 1: Alberto Trujillo", value = "<@796514179707437089> | iR: 3429 (+49) | Incidents: 2" } = {}) {
  return { id, author: { id: "999", bot: true }, content: "", embeds: [{ title: "Race Results: GT Sprint Series", url, fields: [{ name: "Track", value: "Monza" }, { name: driverField, value }] }] };
}

test("races-feed: ignores tests, edits, weekly summaries, own and empty messages", () => {
  assert.equal(raceNoiseReason({ content: "Test notification from Race Admin" }), "test");
  assert.equal(raceNoiseReason({ content: "prueba" }), "test");
  assert.equal(raceNoiseReason({ content: "", embeds: [{ title: "Weekly summary", description: "x" }] }), "weekly_summary");
  assert.equal(raceNoiseReason(result(), { isUpdate: true }), "edited");
  assert.equal(raceNoiseReason({ author: { id: SELF }, content: "hola" }, { selfId: SELF }), "self");
  assert.equal(raceNoiseReason({ content: "", embeds: [] }), "empty");
  assert.equal(raceNoiseReason(result()), null);
});

test("races-feed: one message per race (dedupe by URL / fingerprint, in memory, TTL)", () => {
  const d = createRaceDedupe({ ttlMs: 1000 });
  const a = raceResultKey(result({ url: "https://members.iracing.com/r/1" }));
  // key = results URL + the driver(s) listed, so teammates of one subsession are not collapsed into one race
  assert.match(a, /^u:https:\/\/members\.iracing\.com\/r\/1(\|d:[a-z0-9 ,]+)?$/);
  assert.equal(a, raceResultKey(result({ url: "https://members.iracing.com/r/1", id: "other-message-id" }))); // same race + driver reposted
  assert.equal(d.claim(a, 0), true);
  assert.equal(d.claim(a, 500), false);
  assert.equal(d.claim(a, 2000), true); // expired
  const f1 = raceResultKey(result({ id: "x1" }));
  const f2 = raceResultKey(result({ id: "x2" }));
  assert.equal(f1, f2); // same race reposted with another message id
  assert.match(f1, /^f:/);
});

test("races-feed: detects Driver 1 / Drivers and keeps real mention ids", () => {
  const one = extractDrivers(result());
  assert.deepEqual(one, [{ name: "Alberto Trujillo", userId: "796514179707437089" }]);
  const many = extractDrivers(result({ driverField: "Drivers", value: "Ana López | iR 2100\n<@123456789012345678> Pau Vidal | iR 1900\nIncidents: 4" }));
  assert.deepEqual(many.map((x) => x.name), ["Ana López", "Pau Vidal"]);
  assert.equal(many[1].userId, "123456789012345678");
});

test("races-feed: resolves mention via alias / bounded search with clean fallback (0 D1)", async () => {
  assert.equal(parseAliasMap({ DRIVER_DISCORD_MAP: '{"Ana López":"111111111111111111","bad":"x"}' }).get(normName("Ana López")), "111111111111111111");
  let calls = 0;
  const api = async () => { calls++; return { ok: true, status: 200, data: [{ user: { id: "222222222222222222", username: "pau vidal" } }] }; };
  const r = createMemberResolver({ api, guildId: "1", env: {} });
  assert.deepEqual(await r.resolve({ name: "Alberto Trujillo", userId: null }), { userId: "796514179707437089", via: "alias" });
  assert.deepEqual(await r.resolve({ name: "Pau Vidal", userId: null }), { userId: "222222222222222222", via: "search" });
  assert.deepEqual(await r.resolve({ name: "Pau Vidal", userId: null }), { userId: "222222222222222222", via: "cache" });
  assert.equal(calls, 1);
  const slow = createMemberResolver({ api: () => new Promise(() => {}), guildId: "1", timeoutMs: 20 });
  assert.deepEqual(await slow.resolve({ name: "Nadie Conocido" }), { userId: null, via: "none" });
  const ok = driverMention({ name: "Pau" }, { userId: "222222222222222222" });
  assert.equal(ok.prefix, "<@222222222222222222>");
  assert.deepEqual(ok.allowed_mentions.users, ["222222222222222222"]);
  const fb = driverMention({ name: "@everyone <Pau>" }, { userId: null });
  assert.equal(fb.prefix, "**everyone Pau**");
  assert.equal(fb.allowed_mentions.users, undefined);
});
