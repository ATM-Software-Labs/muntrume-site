import test from "node:test";
import assert from "node:assert/strict";
import {
  RACE_FORUM_ID,
  TOP_SPECIAL_EVENTS,
  buildSpecialEventThread,
  resolveEventYouTubeId,
  upsertSpecialEventThread,
} from "../../workers/muntru-bot/special-events-forum.mjs";

test("special-events-forum: Daytona 24 - 2027 includes all 4 fixed sections and bare YouTube URL at end", () => {
  const payload = buildSpecialEventThread(TOP_SPECIAL_EVENTS.daytona24_2027, { tagIds: ["1355929058105622699"] });
  assert.ok(payload);
  assert.equal(payload.name, "iRacing Special Event: 24 Hours of Daytona (2027)");
  assert.deepEqual(payload.applied_tags, ["1355929058105622699"]);
  assert.equal(payload.message.embeds, undefined, "no embeds so Discord renders YouTube preview");
  assert.equal(payload.message.flags, undefined);
  const content = payload.message.content;
  assert.ok(content.length <= 1980);
  assert.match(content, /\*\*Cosas a tener en cuenta\*\*/);
  assert.match(content, /\*\*Carreras antiguas \/ referencias\*\*/);
  assert.match(content, /\*\*Cómo prepararse\*\*/);
  assert.match(content, /Garage 61/);
  assert.match(content, /\*\*Hotlap \/ Track Guide en YouTube\*\*/);
  assert.doesNotMatch(content, /hymo/i);
  const lines = content.trim().split("\n");
  assert.equal(lines[lines.length - 1], "https://www.youtube.com/watch?v=bFbPDDgtYhs");
});

test("special-events-forum: generic future special event resolves track video and fills all 4 sections", () => {
  assert.equal(resolveEventYouTubeId({ title: "12 Hours of Sebring 2027" }), "S_Sb4pp3mqs");
  const p = buildSpecialEventThread({ title: "12 Hours of Sebring - 2027", track: "Sebring International Raceway" });
  assert.ok(p);
  assert.match(p.message.content, /Cosas a tener en cuenta/);
  assert.match(p.message.content, /Carreras antiguas \/ referencias/);
  assert.match(p.message.content, /Cómo prepararse/);
  assert.match(p.message.content, /Garage 61/);
  const lastLine = p.message.content.trim().split("\n").pop();
  assert.equal(lastLine, "https://www.youtube.com/watch?v=S_Sb4pp3mqs");
});

test("special-events-forum: upsert creates once, updates existing bot thread without duplicating, never touches user threads", async () => {
  const calls = [];
  const apiCreate = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/channels/" + RACE_FORUM_ID) return { ok: true, status: 200, data: { available_tags: [{ id: "end1", name: "Endurance" }] } };
    if (route.includes("/threads/")) return { ok: true, status: 200, data: { threads: [] } };
    return { ok: true, status: 201, data: { id: "new_d24" } };
  };
  const r1 = await upsertSpecialEventThread({ api: apiCreate, botUserId: "bot1" });
  assert.equal(r1.ok, true);
  assert.equal(r1.action, "created");
  assert.equal(r1.threadId, "new_d24");

  // Existing bot thread -> PATCH, no POST
  const patchCalls = [];
  const apiUpdate = async (method, route, body) => {
    patchCalls.push({ method, route, body });
    if (route === "/channels/" + RACE_FORUM_ID) return { ok: true, status: 200, data: { available_tags: [{ id: "end1", name: "Endurance" }] } };
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "d24_bot", parent_id: RACE_FORUM_ID, owner_id: "bot1", name: "Daytona 24 - 2027" }] } };
    if (route.includes("/archived/")) return { ok: true, status: 200, data: { threads: [] } };
    return { ok: true, status: 200, data: { id: "d24_bot" } };
  };
  const r2 = await upsertSpecialEventThread({ api: apiUpdate, botUserId: "bot1" });
  assert.equal(r2.action, "updated");
  assert.ok(patchCalls.some((c) => c.method === "PATCH" && c.route === "/channels/d24_bot/messages/d24_bot"));
  assert.ok(!patchCalls.some((c) => c.method === "POST"));

  // Existing user thread -> skipped
  const apiUser = async (method, route) => {
    if (route === "/channels/" + RACE_FORUM_ID) return { ok: true, status: 200, data: { available_tags: [] } };
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "d24_usr", parent_id: RACE_FORUM_ID, owner_id: "user99", name: "Daytona 24 - 2027" }] } };
    return { ok: true, status: 200, data: { threads: [] } };
  };
  const r3 = await upsertSpecialEventThread({ api: apiUser, botUserId: "bot1" });
  assert.equal(r3.action, "skipped_user_thread");
});
