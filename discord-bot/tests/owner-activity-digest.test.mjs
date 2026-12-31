import test from "node:test";
import assert from "node:assert/strict";
import {
  recordOnboardedPilot, recordNewLaps, recordBopOrBuildChange, runActivityDigest,
  handleDigestInteraction, hasRealActivity, loadActivity, formatActivityDigest,
} from "../../workers/muntru-bot/owner-activity-digest.mjs";

const OWNER = "1056428300588818432";
function memStore() { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; }
function fakeApi(calls) {
  return async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "dm1", recipients: [{ id: body.recipient_id }] } };
    return { ok: true, status: 200, data: { id: "msg1" } };
  };
}

test("digest sends only when there is real activity and merges into one DM", async () => {
  const store = memStore();
  const calls = [];
  const quiet = await runActivityDigest({ env: { OWNER_USER_ID: OWNER }, store, api: fakeApi(calls), mode: "scheduled", now: () => Date.parse("2026-12-16T20:05:00Z") });
  assert.equal(quiet.reason, "no_activity");
  assert.equal(calls.length, 0);
  await recordOnboardedPilot(store, { displayName: "Lucia", category: "iRacing", language: "ES" });
  await recordNewLaps(store, [{ track: "Spa", car: "BMW" }]);
  await recordBopOrBuildChange(store, { kind: "bop", label: "GT3 Spa" });
  await recordBopOrBuildChange(store, { kind: "build", label: "Porsche Cup pack" });
  assert.equal(hasRealActivity(await loadActivity(store)), true);
  const sent = await runActivityDigest({ env: { OWNER_USER_ID: OWNER }, store, api: fakeApi(calls), mode: "manual", now: () => Date.parse("2026-12-16T20:05:00Z") });
  assert.equal(sent.action, "sent");
  assert.match(sent.content, /Resumen diario/);
  assert.match(sent.content, /Lucia/);
  assert.match(sent.content, /Spa \/ BMW/);
  assert.equal(calls.filter((c) => c.route === "/channels/dm1/messages").length, 1);
});

test("weekly roll-up format and /digest owner-only settings", async () => {
  const text = formatActivityDigest({ pilots: [{ displayName: "A", category: "GT3", language: "EN" }], laps: { "Monza / Ferrari": 2 }, bop: ["GT3"], builds: [] }, { weekly: true });
  assert.match(text, /Resumen semanal/);
  const store = memStore();
  const denied = await handleDigestInteraction({ type: 2, locale: "es", member: { user: { id: "1" } }, data: { name: "digest", options: [{ type: 1, name: "now" }] } }, { env: { OWNER_USER_ID: OWNER }, store });
  assert.match(denied.response.data.content, /owner/i);
  const hour = await handleDigestInteraction({
    type: 2, locale: "es", member: { user: { id: OWNER } },
    data: { name: "digest", options: [{ type: 1, name: "hora", options: [{ name: "hora", value: 20 }] }] },
  }, { env: { OWNER_USER_ID: OWNER }, store });
  assert.match(hour.response.data.content, /20/);
  const off = await handleDigestInteraction({
    type: 2, locale: "en", member: { user: { id: OWNER } },
    data: { name: "digest", options: [{ type: 1, name: "activo", options: [{ name: "estado", value: "off" }] }] },
  }, { env: { OWNER_USER_ID: OWNER }, store });
  assert.match(off.response.data.content, /off/);
});
