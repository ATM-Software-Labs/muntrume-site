import test from "node:test";
import assert from "node:assert/strict";
import { buildAppUpdatePost, alreadyAnnounced, runAppUpdates, releaseTitle, APP_RELEASES, APP_UPDATES_KEY, APP_UPDATES_CHANNEL_ID } from "../../workers/muntru-bot/app-updates.mjs";

test("app-updates: release post format (title, sections, real image, no mentions, Discord limits)", () => {
  const latest = APP_RELEASES[0];
  assert.match(latest.version, /^\d+\.\d+\.\d+$/);
  const p = buildAppUpdatePost(latest);
  assert.match(p.content, /^📲 \*\*MMT Sync v0\.8\.4\*\*/);
  const e = p.embeds[0];
  assert.equal(e.title, "MMT Sync v" + latest.version);
  assert.match(e.image.url, /^https:\/\/muntru\.me\/.+\.png$/);
  assert.equal(e.fields.length, 2);
  assert.match(e.fields[0].name, /instalador v0\.8\.4/);
  assert.ok(e.fields.every((f) => f.value.length <= 1024 && f.value.startsWith("• ")));
  assert.ok(e.fields[1].value.includes("Standings V2") && e.fields[1].value.includes("Relatives"));
  assert.ok(p.content.length <= 2000);
  assert.deepEqual(p.allowed_mentions, { parse: [] });
  assert.doesNotMatch(JSON.stringify(p), new RegExp("hy" + "mo", "i"));
  assert.equal(buildAppUpdatePost({ ...latest, version: "next" }), null);
  assert.equal(buildAppUpdatePost({ ...latest, image: "" }), null);
  assert.match(buildAppUpdatePost(latest, { lang: "en" }).embeds[0].fields[1].name, /next build/);
  assert.equal(releaseTitle("v1.2.3"), "MMT Sync v1.2.3");
});

test("app-updates: detects an existing announcement of the same version only", () => {
  const msgs = [{ author: { id: "bot" }, content: "", embeds: [{ title: "MMT Sync v0.8.4" }] }];
  assert.equal(alreadyAnnounced(msgs, "0.8.4", "bot"), true);
  assert.equal(alreadyAnnounced(msgs, "0.8.4", "other"), false);
  assert.equal(alreadyAnnounced(msgs, "0.8.41"), false);
  assert.equal(alreadyAnnounced([{ content: "📲 **MMT Sync v0.8.40**" }], "0.8.4"), false);
});

test("app-updates: posts the newest release once, adopts a manual post, never #general", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  let existing = [];
  const api = async (method, route, body) => { calls.push({ method, route, body }); return method === "GET" ? { ok: true, status: 200, data: existing } : { ok: true, status: 200, data: { id: "m1" } }; };
  const r1 = await runAppUpdates({ env: {}, api, store });
  assert.equal(r1.action, "sent");
  assert.equal(calls.filter((c) => c.method === "POST").length, 1);
  assert.equal(calls.find((c) => c.method === "POST").route, "/channels/" + APP_UPDATES_CHANNEL_ID + "/messages");
  assert.deepEqual(mem.get(APP_UPDATES_KEY).versions, [APP_RELEASES[0].version]);
  const n = calls.length;
  const r2 = await runAppUpdates({ env: {}, api, store });
  assert.equal(r2.reason, "already_posted");
  assert.equal(calls.length, n, "0 Discord calls once posted");
  // fresh state but the channel already has the post -> adopt, no duplicate
  mem.clear(); existing = [{ author: { id: "app" }, embeds: [{ title: "MMT Sync v" + APP_RELEASES[0].version }] }];
  const r3 = await runAppUpdates({ env: { DISCORD_APPLICATION_ID: "app" }, api, store });
  assert.equal(r3.action, "adopted");
  assert.equal(calls.filter((c) => c.method === "POST").length, 1);
  assert.equal((await runAppUpdates({ env: { APP_UPDATES_CHANNEL_ID: "1188239583478022167" }, api, store })).reason, "no_channel");
});
