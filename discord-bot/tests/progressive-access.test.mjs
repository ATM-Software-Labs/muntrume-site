import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyChannelTier,
  mergeProgressiveOverwrites,
  handleSelfRoleInteraction,
  buildRoleSelectorPayload,
  CORE_ROLE_IDS,
} from "../../workers/muntru-bot/progressive-access.mjs";
import { SELF_ROLES, clearRoleCache } from "../../workers/muntru-bot/self-roles.mjs";

test("progressive-access: keeps AUTOMATED, RACES, SETUPS, RACE FORUM & COMMUNITY public and restricts only confidential/staff", () => {
  assert.equal(classifyChannelTier({ id: "1188239583478022167", name: "general" }, "COMMUNITY"), "public");
  assert.equal(classifyChannelTier({ id: "1302272941643272243", name: "⏱️┃laps" }, "AUTOMATED"), "public");
  assert.equal(classifyChannelTier({ id: "999000111222333444", name: "📊┃bop-laps" }, "AUTOMATED"), "public");
  assert.equal(classifyChannelTier({ id: "999000111222333445", name: "📡┃live-timing" }, "AUTOMATED"), "public");
  assert.equal(classifyChannelTier({ id: "1310645684059504640", name: "liveries" }, "COMMUNITY"), "public");
  assert.equal(classifyChannelTier({ id: "1374758830977712148", name: "race-strategies" }, "RACES"), "public");
  assert.equal(classifyChannelTier({ id: "1218987338600939590", name: "setups" }, "SETUPS"), "public");
  assert.equal(classifyChannelTier({ id: "1351882142078079017", name: "race-forum" }, "RACE FORUM"), "public");
  assert.equal(classifyChannelTier({ id: "999000111222333446", name: "Training Room" }), "iracing");
  assert.equal(classifyChannelTier({ id: "999000111222333447", name: "Pit Wall 1" }), "endurance");
  assert.equal(classifyChannelTier({ id: "1581462727489232987", name: "bot-log" }), "staff");
  assert.equal(classifyChannelTier({ id: "999000111222333448", name: "interno-equipo" }, "CONFIDENCIAL"), "staff");

  const lapsMerged = mergeProgressiveOverwrites({
    existingOverwrites: [{ id: "1188239582865661992", type: 0, allow: "0", deny: "1024" }],
    tier: "public",
    guildId: "1188239582865661992",
    roles: { ...CORE_ROLE_IDS, setups: "999000111" },
  });
  assert.equal(lapsMerged.find((ow) => ow.id === "1188239582865661992")?.allow, "1024");
  assert.equal(lapsMerged.find((ow) => ow.id === "1188239582865661992")?.deny, "0");
  assert.equal(lapsMerged.find((ow) => ow.id === CORE_ROLE_IDS.fan)?.allow, "1024");
});

test("progressive-access: preserves other bot overwrites while enforcing tier visibility", () => {
  const roles = { ...CORE_ROLE_IDS, setups: "999000111" };
  const existing = [{ id: "1310644096884412429", type: 0, allow: "1024", deny: "0" }]; // carl-bot
  const merged = mergeProgressiveOverwrites({
    existingOverwrites: existing,
    tier: "setups",
    guildId: "1188239582865661992",
    roles,
  });
  // carl-bot preserved
  assert.ok(merged.some((ow) => ow.id === "1310644096884412429"));
  // @everyone, Fan and iRacing denied VIEW_CHANNEL
  assert.equal(merged.find((ow) => ow.id === "1188239582865661992")?.deny, "1024");
  assert.equal(merged.find((ow) => ow.id === roles.fan)?.deny, "1024");
  assert.equal(merged.find((ow) => ow.id === roles.iracing)?.deny, "1024");
  // Setups, Endurance & Staff allowed VIEW_CHANNEL
  assert.equal(merged.find((ow) => ow.id === roles.setups)?.allow, "1024");
  assert.equal(merged.find((ow) => ow.id === roles.staff)?.allow, "1024");
});

test("progressive-access: role selector and handler come from the shared self-role allowlist", async () => {
  const selector = buildRoleSelectorPayload();
  assert.match(selector.payload.content, /^[A-Za-z0-9]/);
  const ids = selector.payload.components.flatMap((r) => r.components.map((c) => c.custom_id));
  assert.deepEqual(ids, SELF_ROLES.map((r) => "selfrole:" + r.key));
  assert.deepEqual(ids, ["selfrole:iracing", "selfrole:endurance", "selfrole:setups", "selfrole:partners", "selfrole:fan"]);
  clearRoleCache();
  const calls = [];
  const api = async (method, route) => {
    calls.push({ method, route });
    if (method === "GET") return { ok: true, status: 200, data: [{ id: CORE_ROLE_IDS.iracing, name: "Iracing", permissions: "0" }, { id: CORE_ROLE_IDS.endurance, name: "Endurance Team", permissions: "0" }] };
    return { ok: true, status: 204, data: null };
  };
  const blocked = await handleSelfRoleInteraction({ type: 3, guild_id: "1188239582865661992", member: { user: { id: "u1" }, roles: [] }, data: { custom_id: "selfrole:1188244948546506843" } }, { api });
  assert.equal(blocked.response.data.flags, 64);
  assert.ok(!calls.some((c) => c.method !== "GET"));
  const added = await handleSelfRoleInteraction({ type: 3, guild_id: "1188239582865661992", member: { user: { id: "u1" }, roles: [] }, data: { custom_id: "selfrole:iracing" } }, { api });
  const put = calls.find((c) => c.method === "PUT");
  assert.match(put.route, new RegExp(CORE_ROLE_IDS.iracing));
  assert.match(added.response.data.content, /activado/i);
});
