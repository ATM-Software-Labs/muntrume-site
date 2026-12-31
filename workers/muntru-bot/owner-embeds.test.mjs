import test from "node:test";
import assert from "node:assert/strict";
import { alertNewTeamRecords, buildTeamRecordEmbed } from "./owner-alerts.mjs";
import { runActivityDigest, recordNewLaps } from "./owner-activity-digest.mjs";
import { OWNER_EMBED_ACCENT } from "./owner-dm.mjs";

function makeMemStore() {
  const m = new Map();
  return {
    get: async (k) => m.get(k),
    put: async (k, v) => { m.set(k, v); },
  };
}

test("team record alert sends minimalist aligned Discord embed with inline-code time and count", async () => {
  const store = makeMemStore();
  let postedBody = null;
  const api = async (_method, route, body) => {
    if (route === "/users/@me/channels") return { ok: true, data: { id: "dm-1" } };
    postedBody = body;
    return { ok: true, data: { id: "msg-1" } };
  };
  const nowMs = Date.UTC(2026, 11, 31, 20, 30);
  const res = await alertNewTeamRecords({
    api,
    env: { OWNER_USER_ID: "1056428300588818432" },
    store,
    prevSnapshot: {},
    currSnapshot: { "GT4:Homestead-Miami Speedway": { Porsche: 123644 } },
    now: () => nowMs,
  });
  assert.equal(res.ok, true);
  assert.equal(res.sent.length, 1);
  assert.ok(Array.isArray(postedBody.embeds) && postedBody.embeds.length === 1);
  assert.equal(postedBody.content, undefined);

  const emb = postedBody.embeds[0];
  assert.equal(emb.color, OWNER_EMBED_ACCENT);
  assert.equal(emb.fields.find((f) => f.name === "Pista").value, "Homestead-Miami Speedway");
  assert.equal(emb.fields.find((f) => f.name === "Coche").value, "Porsche");
  assert.equal(emb.fields.find((f) => f.name === "Tiempo").value, "`2:03.644`");
  assert.equal(emb.fields.find((f) => f.name === "Vueltas").value, "`1`");
  assert.equal(emb.fields.find((f) => f.name === "Gateway").value, "`ONLINE`");
  assert.match(emb.footer.text, /UTC.*CET/);
  assert.ok(emb.fields.length <= 5);
});

test("/digest now sends minimalist aligned embed with inline-code counters and UTC/CET footer", async () => {
  const store = makeMemStore();
  await recordNewLaps(store, [{ track: "Spa-Francorchamps", car: "Ford Mustang GT3" }]);
  let postedBody = null;
  const api = async (_method, route, body) => {
    if (route === "/users/@me/channels") return { ok: true, data: { id: "dm-2" } };
    postedBody = body;
    return { ok: true, data: { id: "msg-2" } };
  };
  const nowMs = Date.UTC(2026, 11, 31, 20, 30);
  const out = await runActivityDigest({
    env: { OWNER_USER_ID: "1056428300588818432" },
    store,
    api,
    snapshots: async () => ({ gateway: { connected: true } }),
    mode: "manual",
    now: () => nowMs,
  });
  assert.equal(out.ok, true);
  assert.equal(out.action, "sent");
  assert.ok(Array.isArray(postedBody.embeds) && postedBody.embeds.length === 1);
  const emb = postedBody.embeds[0];
  assert.equal(emb.fields.find((f) => f.name === "Pista").value, "Spa-Francorchamps");
  assert.equal(emb.fields.find((f) => f.name === "Coche").value, "Ford Mustang GT3");
  assert.equal(emb.fields.find((f) => f.name === "Vueltas").value, "`1`");
  assert.equal(emb.fields.find((f) => f.name === "Gateway").value, "`ONLINE`");
  assert.match(emb.footer.text, /UTC.*CET/);

  const direct = buildTeamRecordEmbed({ track: "Monza", car: "Ferrari 296 GT3", lap: "1:46.840", lapsCount: 3, gateway: "ONLINE", nowMs });
  assert.equal(direct.fields.find((f) => f.name === "Tiempo").value, "`1:46.840`");
  assert.equal(direct.fields.find((f) => f.name === "Vueltas").value, "`3`");
});
