import test from "node:test";
import assert from "node:assert/strict";
import { resolveOwnerId, sendOwnerDmText, setOwnerMute, OWNER_DM_STATE_KEY } from "../../workers/muntru-bot/owner-dm.mjs";
import {
  buildOnboardingCompleteAlert, buildOnboardingStaleAlert, buildLapsFailAlert, buildTeamRecordAlert,
  alertOnboardingComplete, sweepStaleOnboarding, alertLapsFailure, listNewTeamRecords,
  handleAlertsInteraction, notePendingOnboarding, formatAlertLines,
} from "../../workers/muntru-bot/owner-alerts.mjs";
import { LANGUAGE_ROLES } from "../../workers/muntru-bot/welcome-guide.mjs";
import { SELF_ROLES } from "../../workers/muntru-bot/self-roles.mjs";

const OWNER = "1056428300588818432";
function memStore() { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; }
function fakeApi(calls) {
  return async (method, route, body) => {
    calls.push({ method, route, body });
    if (String(route).includes("/members/search")) {
      return { ok: true, status: 200, data: [{ nick: "Alberto Trujillo II", user: { id: OWNER, username: "jostrume_16", global_name: "Alberto Trujillo II" } }] };
    }
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "dm1", recipients: [{ id: body.recipient_id }] } };
    return { ok: true, status: 200, data: { id: "msg1" } };
  };
}

test("owner id resolves from OWNER_USER_ID, then daily digest search for Alberto Trujillo II", async () => {
  const store = memStore();
  const calls = [];
  assert.equal(await resolveOwnerId({ env: { OWNER_USER_ID: OWNER }, store }), OWNER);
  const found = await resolveOwnerId({ env: { DISCORD_OWNER_QUERY: "Alberto Trujillo II", DISCORD_GUILD_ID: "1188239582865661992" }, api: fakeApi(calls), store });
  assert.equal(found, OWNER);
  assert.equal(store.m.get("dailyOwnerId"), OWNER);
});

test("alerts stay compact: no emoji, max 4 lines, padded labels", () => {
  const a = buildOnboardingCompleteAlert({ displayName: "Lucia", iracingId: "-", category: "iRacing", language: "ES" });
  const lines = a.split("\n");
  assert.equal(lines.length, 4);
  assert.doesNotMatch(a, /[\u{1F300}-\u{1FAFF}]/u);
  assert.match(lines[1], /^Piloto/);
  assert.equal(buildOnboardingStaleAlert({ displayName: "Lucia", missing: "rol" }).split("\n").length <= 4, true);
  assert.equal(buildLapsFailAlert({ source: "bop-laps", detail: "HTTP 403" }).split("\n").length <= 4, true);
  assert.equal(buildTeamRecordAlert({ track: "Spa", car: "BMW", lap: "2:16.100" }).split("\n").length <= 4, true);
  assert.match(formatAlertLines("X", [["A", "1"]]), /A {9}1/);
});

test("onboarding complete alerts once with listed fields only", async () => {
  const store = memStore();
  const calls = [];
  const member = { nick: "Lucia", roles: [LANGUAGE_ROLES.es.id, SELF_ROLES[0].id], user: { id: "111111111111111111", global_name: "Lucia" } };
  const env = { OWNER_USER_ID: OWNER };
  const first = await alertOnboardingComplete({ api: fakeApi(calls), env, store, member, user: member.user });
  assert.equal(first.ok, true);
  const dm = calls.find((c) => c.route === "/channels/dm1/messages");
  const emb = dm.body.embeds && dm.body.embeds[0];
  const serialized = JSON.stringify(emb || dm.body.content || "");
  assert.match(serialized, /Alta (lista|completada)/);
  assert.match(serialized, /Lucia/);
  assert.doesNotMatch(serialized, /111111111111111111/);
  const second = await alertOnboardingComplete({ api: fakeApi(calls), env, store, member, user: member.user });
  assert.equal(second.skipped, true);
});

test("unfinished onboarding after 24h alerts the owner", async () => {
  const store = memStore();
  const calls = [];
  await notePendingOnboarding({ store, userId: "222", displayName: "Nico", roles: [], nowMs: 1_000 });
  const r = await sweepStaleOnboarding({ api: fakeApi(calls), env: { OWNER_USER_ID: OWNER }, store, nowMs: 1_000 + 25 * 3600_000 });
  assert.equal(r.sent, 1);
  const staleMsg = calls.find((c) => c.route === "/channels/dm1/messages");
  assert.match(JSON.stringify(staleMsg.body), /Onboarding (24h|pendiente \(24h\))/);
});

test("laps failure and mute/status commands", async () => {
  const store = memStore();
  const calls = [];
  const fail = await alertLapsFailure({ api: fakeApi(calls), env: { OWNER_USER_ID: OWNER }, store, source: "bop-laps", detail: "post_failed" });
  assert.equal(fail.ok, true);
  const denied = await handleAlertsInteraction({ type: 2, locale: "es-ES", member: { user: { id: "9" }, roles: [], permissions: "0" }, data: { name: "alerts", options: [{ type: 1, name: "status" }] } }, { env: { OWNER_USER_ID: OWNER }, store });
  assert.match(denied.response.data.content, /Team Admin/);
  const muted = await handleAlertsInteraction({
    type: 2, locale: "es-ES",
    member: { user: { id: OWNER }, roles: [], permissions: "0" },
    data: { name: "alerts", options: [{ type: 1, name: "mute", options: [{ name: "minutos", value: 30 }] }] },
  }, { env: { OWNER_USER_ID: OWNER }, store, now: () => 5_000 });
  assert.match(muted.response.data.content, /30 min/);
  const skipped = await sendOwnerDmText({ api: fakeApi(calls), env: { OWNER_USER_ID: OWNER }, store, content: "x", now: () => 6_000 });
  assert.equal(skipped.reason, "muted");
  await setOwnerMute({ store, minutes: 0, now: () => 6_000 });
  const status = await handleAlertsInteraction({
    type: 2, locale: "en-US",
    member: { user: { id: OWNER }, roles: ["1188244948546506843"], permissions: "0" },
    data: { name: "alerts", options: [{ type: 1, name: "status" }] },
  }, { env: { OWNER_USER_ID: OWNER }, store });
  assert.match(status.response.data.content, /Alerts status/);
  assert.ok(store.m.get(OWNER_DM_STATE_KEY));
});

test("new team records are detected from weekly snapshots", () => {
  const recs = listNewTeamRecords({ "GT3:Spa": { BMW: 140000 } }, { "GT3:Spa": { BMW: 139500, Ferrari: 140200 } });
  assert.equal(recs.length, 2);
  assert.equal(recs[0].track, "Spa");
});
