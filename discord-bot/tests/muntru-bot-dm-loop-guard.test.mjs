import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { inboundDropReason, shouldIgnoreInboundMessage, createReplyGate, createDmCircuitBreaker, messagePostChannel } from "../../workers/muntru-bot/dm-guard.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const workerDir = join(here, "..", "..", "workers", "muntru-bot");
const BOT = "1581452035994292278";
const OWNER = "1056428300588818432";
const DM = "1581492238138081503";

test("root cause 2026-12-17: the bot's own reply in a DM (type 19, no guild_id) is dropped", () => {
  const incident = { id: "1583144509590478979", channel_id: DM, type: 19, author: { id: BOT, bot: true }, content: "Aquí en el muro de boxes—dime coche, circuito o qué estás probando y lo vemos al momento.", referenced_message: { id: "1", author: { id: BOT, bot: true } } };
  assert.equal(inboundDropReason(incident, { selfId: BOT }), "self");
  // even without a known selfId the bot flag alone stops it
  assert.equal(inboundDropReason(incident, { selfId: null }), "bot");
});

test("gateway: MESSAGE_CREATE starts with the central guard and the DM/mention branch checks the author", () => {
  const src = readFileSync(join(workerDir, "gateway.mjs"), "utf8");
  const i = src.indexOf('m.t === "MESSAGE_CREATE"');
  assert.ok(i > 0);
  const head = src.slice(i, i + 900);
  assert.match(head, /inboundDropReason\(/);
  assert.match(src, /\(isDm \|\| isMention\) && selfId && !inGeneral && !isBotOrHook && String\(m\.d\.author\?\.id \|\| ""\) !== String\(selfId\)/);
  assert.match(src, /getReplyGate\(\)\.allow\(/);
  assert.match(src, /dm_circuit_breaker/);
});

test("own, bot, webhook, system and reply-to-bot messages are blocked (DM and guild)", () => {
  const human = { id: "10", channel_id: DM, type: 0, author: { id: OWNER }, content: "hola" };
  assert.equal(inboundDropReason(human, { selfId: BOT }), "");
  assert.equal(inboundDropReason({ ...human, id: "11", author: { id: BOT } }, { selfId: BOT }), "self");
  assert.equal(inboundDropReason({ ...human, id: "12", author: { id: "9", bot: true } }, { selfId: BOT }), "bot");
  assert.equal(inboundDropReason({ ...human, id: "13", webhook_id: "77" }, { selfId: BOT }), "webhook");
  assert.equal(inboundDropReason({ ...human, id: "14", type: 7 }, { selfId: BOT }), "system");
  assert.equal(inboundDropReason({ ...human, id: "15", type: 19, referenced_message: { author: { id: BOT } } }, { selfId: BOT }), "reply_to_bot");
  assert.equal(inboundDropReason({ ...human, id: "16", guild_id: "1", author: { id: "9", bot: true } }, { selfId: BOT }), "bot");
  assert.equal(inboundDropReason({ ...human, id: "17", guild_id: "1", referenced_message: { author: { id: "5", bot: true } } }, { selfId: BOT }), "reply_to_bot");
});

test("only the explicit Race Admin results bot passes, and only in a guild", () => {
  const race = { id: "20", guild_id: "1", channel_id: "1374758830977712148", type: 0, author: { id: "1374759229096722495", bot: true }, content: "Race result" };
  assert.equal(inboundDropReason(race, { selfId: BOT }), "");
  assert.equal(inboundDropReason({ ...race, id: "21", guild_id: undefined }, { selfId: BOT }), "bot");
  assert.equal(inboundDropReason({ ...race, id: "22", author: { id: "999", bot: true } }, { selfId: BOT, env: { RACE_RESULTS_BOT_IDS: "1374759229096722495" } }), "bot");
});

test("duplicate message ids are processed only once", () => {
  const seen = new Map();
  const msg = { id: "30", channel_id: DM, type: 0, author: { id: OWNER }, content: "x" };
  assert.equal(shouldIgnoreInboundMessage(msg, { selfId: BOT, seen }), false);
  assert.equal(inboundDropReason(msg, { selfId: BOT, seen }), "duplicate");
});

test("reply gate: max 1 reply per inbound event, cooldown per channel/DM and per user, text dedupe", () => {
  let t = 1_000_000;
  const gate = createReplyGate({ now: () => t });
  assert.equal(gate.allow({ channelId: DM, eventId: "e1", userId: OWNER, isDm: true, content: "a" }), "");
  assert.equal(gate.allow({ channelId: DM, eventId: "e1", userId: OWNER, isDm: true, content: "b" }), "event_already_answered");
  t += 5000;
  assert.equal(gate.allow({ channelId: DM, eventId: "e2", userId: OWNER, isDm: true, content: "c" }), "channel_cooldown");
  t += 20000;
  assert.equal(gate.allow({ channelId: DM, eventId: "e3", userId: OWNER, isDm: true, content: "a" }), "duplicate_text");
  assert.equal(gate.allow({ channelId: DM, eventId: "e4", userId: OWNER, isDm: true, content: "d" }), "");
  assert.equal(gate.allow({ channelId: "222", eventId: "e5", userId: OWNER, content: "e" }), "user_cooldown");
  t += 9000;
  assert.equal(gate.allow({ channelId: "222", eventId: "e6", userId: OWNER, content: "e" }), "");
});

test("DM circuit breaker cuts any burst (3/60 s, 8/10 min), traces once, never touches guild channels", () => {
  let t = 1_000_000;
  const br = createDmCircuitBreaker({ now: () => t });
  br.noteDmChannel(DM);
  const r = [];
  for (let i = 0; i < 100; i++) r.push(br.check(DM));
  assert.equal(r.filter((x) => x.allowed).length, 3);
  assert.equal(r.filter((x) => x.trace).length, 1);
  let total = 3;
  for (let k = 0; k < 9; k++) { t += 61000; for (let i = 0; i < 5; i++) if (br.check(DM).allowed) total++; }
  assert.ok(total <= 8 + 3, "bounded by the 10-min window");
  for (let i = 0; i < 20; i++) assert.equal(br.check("1374758830977712148").allowed, true);
});

test("automated DM notices: at most once per day per kind", () => {
  let t = Date.UTC(2026, 11, 17, 10);
  const br = createDmCircuitBreaker({ now: () => t });
  br.noteDmChannel(DM);
  assert.equal(br.check(DM, { kind: "owner_digest" }).allowed, true);
  t += 3600000;
  assert.equal(br.check(DM, { kind: "owner_digest" }).allowed, false);
  t += 86400000;
  assert.equal(br.check(DM, { kind: "owner_digest" }).allowed, true);
});

test("message route parsing and 0 D1 / 0 storage in the guard module", () => {
  assert.equal(messagePostChannel("POST", "/channels/123/messages"), "123");
  assert.equal(messagePostChannel("PATCH", "/channels/123/messages/4"), null);
  const src = readFileSync(join(workerDir, "dm-guard.mjs"), "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(src, /\.prepare\(|env\.DB|D1Database|storage\.(put|get)|fetch\(/);
});
