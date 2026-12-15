import test from "node:test";
import assert from "node:assert/strict";
import {
  createOwnerCounters, buildOwnerDigestEmbed, sendOwnerDm, runOwnerDigest, classifySelfRoleReply,
  listDisabledFeatures, madridHour, OWNER_DIGEST_COUNTERS_KEY, OWNER_DIGEST_LAST_KEY, emptyCounters,
} from "../../workers/muntru-bot/owner-digest.mjs";
import { AUTOSORT_COMMANDS, handleAutosortInteraction } from "../../workers/muntru-bot/commands.mjs";

const OWNER = "1056428300588818432";
function memStore() { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; }
function fakeApi(calls) {
  return async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "dm1", recipients: [{ id: body.recipient_id }] } };
    return { ok: true, status: 200, data: { id: "msg1" } };
  };
}

test("recipient guard: only OWNER_USER_ID gets the DM", async () => {
  const calls = [];
  const env = { OWNER_USER_ID: OWNER };
  const refused = await sendOwnerDm({ api: fakeApi(calls), env, recipientId: "796514179707437089", embed: {} });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, "recipient_refused");
  assert.equal(calls.length, 0);
  const noOwner = await sendOwnerDm({ api: fakeApi(calls), env: {}, embed: {} });
  assert.equal(noOwner.reason, "owner_not_configured");
  assert.equal(calls.length, 0);
  const ok = await sendOwnerDm({ api: fakeApi(calls), env, embed: { title: "x" } });
  assert.equal(ok.ok, true);
  assert.deepEqual(calls[0].body, { recipient_id: OWNER });
});

test("zero/empty sections are omitted and nothing is invented", () => {
  const e = buildOwnerDigestEmbed(emptyCounters(Date.now() - 3600_000), { g61: { total: 0, pending: 0 }, disabled: ["niveles progresivos (UNLOCKS_ENABLED)"] });
  const names = e.fields.map((f) => f.name);
  assert.deepEqual(names, ["Funciones apagadas"]);
  assert.match(e.description, /Sin actividad registrada/);
  assert.equal(e.color, 0xe1251b);
  const c = { ...emptyCounters(), reposts: { "111": 2, "222": 0 }, rolesAdded: { iRacing: 1 }, errors: 0 };
  const e2 = buildOwnerDigestEmbed(c, {});
  const n2 = e2.fields.map((f) => f.name);
  assert.deepEqual(n2, ["Reposts por canal", "Roles autoasignados"]);
  assert.match(e2.fields[0].value, /<#111> 2/);
  assert.doesNotMatch(e2.fields[0].value, /222/);
});

test("counters persist in store and reset after a successful send; last digest kept", async () => {
  const store = memStore();
  const counters = createOwnerCounters({ store });
  await Promise.all([counters.repost("111"), counters.repost("111"), counters.role("Fans", true), counters.role("Fans", false), counters.invite(), counters.optOut(), counters.promo(), counters.diagnosis(), counters.guardBlock()]);
  let c = await counters.load();
  assert.equal(c.reposts["111"], 2);
  assert.equal(c.rolesAdded.Fans, 1);
  assert.equal(c.rolesRemoved.Fans, 1);
  const calls = [];
  const now = () => Date.parse("2026-12-16T20:05:00Z"); // 21:05 Madrid (winter)
  assert.equal(madridHour(now()), 21);
  const r = await runOwnerDigest({ env: { OWNER_USER_ID: OWNER, OWNER_DIGEST_ENABLED: "1" }, store, api: fakeApi(calls), counters, mode: "scheduled", now });
  assert.equal(r.action, "sent");
  assert.deepEqual(calls[0].body, { recipient_id: OWNER });
  c = await counters.load();
  assert.deepEqual(c.reposts, {});
  assert.equal(c.invitesSent, 0);
  const last = store.m.get(OWNER_DIGEST_LAST_KEY);
  assert.equal(last.counters.reposts["111"], 2);
  assert.equal(last.scheduledDate, "2026-12-16");
  const again = await runOwnerDigest({ env: { OWNER_USER_ID: OWNER }, store, api: fakeApi(calls), counters, mode: "scheduled", now });
  assert.equal(again.reason, "already_sent_today");
  assert.equal(calls.length, 2);
});

test("scheduled mode only sends at 21:00 Madrid (summer too) and failed sends keep counters", async () => {
  const store = memStore();
  const counters = createOwnerCounters({ store });
  await counters.promo();
  const calls = [];
  const summer20utc = () => Date.parse("2027-07-01T19:10:00Z"); // 21:10 Madrid in summer
  const winter19utc = () => Date.parse("2026-12-16T19:10:00Z"); // 20:10 Madrid
  let r = await runOwnerDigest({ env: { OWNER_USER_ID: OWNER }, store, api: fakeApi(calls), counters, mode: "scheduled", now: winter19utc });
  assert.equal(r.reason, "not_time");
  const failing = async () => ({ ok: false, status: 500, data: null });
  r = await runOwnerDigest({ env: { OWNER_USER_ID: OWNER }, store, api: failing, counters, mode: "scheduled", now: summer20utc });
  assert.equal(r.ok, false);
  assert.equal((await counters.load()).promosSent, 1);
  r = await runOwnerDigest({ env: { OWNER_USER_ID: OWNER }, store, api: fakeApi(calls), counters, mode: "scheduled", now: summer20utc });
  assert.equal(r.action, "sent");
  r = await runOwnerDigest({ env: { OWNER_USER_ID: OWNER, OWNER_DIGEST_ENABLED: "0" }, store, api: fakeApi(calls), counters, mode: "manual" });
  assert.equal(r.reason, "disabled");
  assert.ok(store.m.get(OWNER_DIGEST_COUNTERS_KEY));
});

test("self-role replies are classified", () => {
  assert.deepEqual(classifySelfRoleReply({ response: { data: { content: "Rol **Fans** activado." } } }), { label: "Fans", added: true });
  assert.deepEqual(classifySelfRoleReply({ response: { data: { content: "Role **iRacing** removed." } } }), { label: "iRacing", added: false });
  assert.deepEqual(classifySelfRoleReply({ response: { data: { content: "Ese rol no se puede elegir: protegido." } } }), { blocked: true });
  assert.equal(classifySelfRoleReply({ response: { data: { content: "Ya tienes **Fans**." } } }), null);
});

test("disabled features are listed from vars only", () => {
  const off = listDisabledFeatures({ DISCORD_ENGAGE_ENABLED: "0", DISCORD_IDLE_ENABLED: "0", DAILY_DIGEST_DRY_RUN: "1", RADAR_X_ENABLED: "0" }, { intents: 37377 });
  assert.ok(off.some((s) => s.includes("niveles progresivos")));
  assert.ok(off.some((s) => s.includes("intent de miembros")));
  assert.ok(!listDisabledFeatures({}, { intents: 37379 }).some((s) => s.includes("intent de miembros")));
});

test("/niveles accion:resumen is admin-only and triggers the manual digest", async () => {
  const cmd = AUTOSORT_COMMANDS.find((c) => c.name === "niveles");
  assert.ok(cmd.options.find((o) => o.name === "accion").choices.some((c) => c.value === "resumen"));
  const base = { type: 2, data: { name: "niveles", options: [{ name: "accion", value: "resumen" }] } };
  const denied = handleAutosortInteraction({ ...base, member: { permissions: "0" } }, { stub: {}, env: {} });
  assert.match(denied.response.data.content, /administradores/);
  let mode = null;
  const out = handleAutosortInteraction({ ...base, member: { permissions: "8" } }, { stub: { runOwnerDigestNow: async (o) => { mode = o.mode; return { action: "sent" }; } }, env: {} });
  assert.equal(out.response.type, 5);
});
