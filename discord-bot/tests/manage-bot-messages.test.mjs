import test from "node:test";
import assert from "node:assert/strict";
import { editOwnMessage, cleanOwnPreviews, pruneOwnMessages } from "../manage-bot-messages.mjs";

const BOT_ID = "1581452035994292278";
const HUMAN_ID = "200000000000000001";
const CH_ID = "1188239583478022167";

test("manage-bot-messages: edits only bot's own messages, wraps <url> and strips embeds; refuses human messages", async () => {
  const calls = [];
  const fakeApi = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.endsWith("/100000000000000001")) {
      return { ok: true, status: 200, data: { id: "100000000000000001", author: { id: BOT_ID }, content: "Old" } };
    }
    if (method === "GET" && route.endsWith("/100000000000000002")) {
      return { ok: true, status: 200, data: { id: "100000000000000002", author: { id: HUMAN_ID }, content: "Human" } };
    }
    return { ok: true, status: 200, data: {} };
  };

  const ok = await editOwnMessage({ api: fakeApi, botId: BOT_ID, channelId: CH_ID, messageId: "100000000000000001", text: "Nuevo enlace https://muntru.me/setups/" });
  assert.equal(ok.ok, true);
  assert.equal(ok.action, "edited");
  assert.match(ok.content, /<https:\/\/muntru\.me\/setups\/>/);
  const patch = calls.find((c) => c.method === "PATCH");
  assert.equal(patch.body.flags, 4);
  assert.deepEqual(patch.body.embeds, []);

  const refused = await editOwnMessage({ api: fakeApi, botId: BOT_ID, channelId: CH_ID, messageId: "100000000000000002", text: "Nope" });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, "not_bot_message");
});

test("manage-bot-messages: cleanOwnPreviews & pruneOwnMessages never touch human messages and require --confirm to delete", async () => {
  const calls = [];
  const messages = [
    { id: "100000000000000010", author: { id: BOT_ID }, content: "Check https://muntru.me/calendar/", embeds: [{ title: "Preview" }] },
    { id: "100000000000000011", author: { id: HUMAN_ID }, content: "My message https://muntru.me", embeds: [] },
  ];
  const fakeApi = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET") return { ok: true, status: 200, data: messages };
    return { ok: true, status: 200, data: {} };
  };

  const cleaned = await cleanOwnPreviews({ api: fakeApi, botId: BOT_ID, channelId: CH_ID });
  assert.equal(cleaned.ok, true);
  assert.equal(cleaned.cleaned.length, 1);
  assert.equal(cleaned.cleaned[0].messageId, "100000000000000010");
  assert.equal(calls.filter((c) => c.method === "PATCH").length, 1);

  // Prune without confirm -> dry_run_delete, zero DELETE calls
  const noConfirm = await pruneOwnMessages({ api: fakeApi, botId: BOT_ID, channelId: CH_ID, confirm: false });
  assert.equal(noConfirm.confirmed, false);
  assert.equal(calls.filter((c) => c.method === "DELETE").length, 0);

  // Prune with confirm -> deletes ONLY bot message, never human
  const withConfirm = await pruneOwnMessages({ api: fakeApi, botId: BOT_ID, channelId: CH_ID, confirm: true });
  assert.equal(withConfirm.confirmed, true);
  assert.equal(calls.filter((c) => c.method === "DELETE").length, 1);
  assert.match(calls.find((c) => c.method === "DELETE").route, /100000000000000010$/);
});
