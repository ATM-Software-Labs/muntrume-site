import test from "node:test";
import assert from "node:assert/strict";
import { sendOwnerEmail, resetOwnerMailSkipLog, DEFAULT_OWNER_EMAIL } from "../../workers/muntru-bot/owner-mail.mjs";
import { sendOwnerDmText } from "../../workers/muntru-bot/owner-dm.mjs";

test("email prefers SEND_EMAIL binding, then Resend, else skips without throwing", async () => {
  resetOwnerMailSkipLog();
  const binds = [];
  const binding = { send: async (payload) => { binds.push(payload); return { messageId: "cf1" }; } };
  const viaBind = await sendOwnerEmail({ env: { SEND_EMAIL: binding }, subject: "Alerta", text: "Fallo vueltas" });
  assert.equal(viaBind.ok, true);
  assert.equal(viaBind.via, "send_email");
  assert.equal(binds[0].to, DEFAULT_OWNER_EMAIL);
  assert.equal(binds[0].from, "bot@muntru.me");
  assert.equal(binds[0].replyTo, "alberto@muntru.me");
  assert.match(binds[0].html, /Fallo vueltas/);

  const fetches = [];
  const viaResend = await sendOwnerEmail({
    env: { RESEND_API_KEY: "re_test" },
    subject: "Resumen",
    text: "Altas 1",
    fetchFn: async (url, init) => { fetches.push({ url, init }); return { ok: true, status: 200, json: async () => ({ id: "re1" }) }; },
  });
  assert.equal(viaResend.via, "resend");
  assert.equal(fetches[0].url, "https://api.resend.com/emails");
  const body = JSON.parse(fetches[0].init.body);
  assert.equal(body.reply_to, "alberto@muntru.me");
  assert.deepEqual(body.to, ["alberto@muntru.me"]);

  const logs = [];
  const skip = await sendOwnerEmail({ env: {}, text: "hola", log: (o) => logs.push(o) });
  assert.equal(skip.skipped, true);
  const skip2 = await sendOwnerEmail({ env: {}, text: "otra", log: (o) => logs.push(o) });
  assert.equal(skip2.skipped, true);
  assert.equal(logs.length, 1);
});

test("email failure never breaks owner DM delivery", async () => {
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, data: { id: "dm1", recipients: [{ id: body.recipient_id }] } };
    return { ok: true, data: { id: "msg1" } };
  };
  const store = { m: new Map(), get: async function (k) { return this.m.get(k); }, put: async function (k, v) { this.m.set(k, v); } };
  const dm = await sendOwnerDmText({
    api, store, env: { OWNER_USER_ID: "1056428300588818432", SEND_EMAIL: { send: async () => { throw new Error("smtp down"); } } },
    content: "Alta lista",
  });
  assert.equal(dm.ok, true);
  assert.equal(dm.email.ok, false);
  assert.equal(calls.some((c) => c.route === "/channels/dm1/messages"), true);
});
