import test from "node:test";
import assert from "node:assert/strict";
import {
  LEVELS, MILESTONES, P, BOT_ALLOW, MUNTRU_BOT_ROLE_ID, computeLevel, emptyProgress, createUnlockTracker, collectBotIds,
  sanitizeOverwritesForBots, guardBotDenyWrite, buildUnlockPlan, validatePlan, applyUnlockPlan, grantLevelRole,
  checkBotRequirements, formatMemberLevel, parseLevelRoleIds,
} from "../../workers/muntru-bot/channel-unlocks.mjs";
import { createChannelMeta, guardDiscordWrite } from "../../workers/muntru-bot/channel-roles.mjs";

const GUILD = "1188239583478022164";
const GENERAL = "1188239583478022167";
const memStore = () => { const m = new Map(); return { m, get: async (k) => m.get(k), put: async (k, v) => { m.set(k, structuredClone(v)); } }; };
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 10, 10, 0, 0);

function guildMeta() {
  const meta = createChannelMeta();
  meta.ingestGuild({ channels: [
    { id: "900", name: "COMMUNITY", type: 4 }, { id: "901", name: "off-topic", type: 0, parent_id: "900" }, { id: "902", name: "clips", type: 0, parent_id: "900" },
    { id: "910", name: "RACE FORUM", type: 4 }, { id: "1351882142078079017", name: "race-forum", type: 15, parent_id: "910" },
    { id: "920", name: "SETUPS", type: 4 }, { id: "1218987338600939590", name: "setups", type: 0, parent_id: "920" },
    { id: "930", name: "RACES", type: 4 }, { id: "1374758830977712148", name: "series", type: 0, parent_id: "930" },
    { id: "940", name: "AUTOMATED", type: 4 }, { id: "1581819115767599194", name: "bop-laps", type: 0, parent_id: "940" },
    { id: GENERAL, name: "general", type: 0 },
    { id: "950", name: "PIT WALL", type: 4 }, { id: "951", name: "estrategia", type: 0, parent_id: "950" },
  ] });
  return meta;
}
const ENV = { DISCORD_GUILD_ID: GUILD, UNLOCK_ROLE_IDS: "1:5000000001,2:5000000002,3:5000000003", UNLOCK_GATED_CATEGORY_IDS: "950", DISCORD_APPLICATION_ID: "1581452035994292278" };
const msg = (over) => ({ id: String(Math.random()), guild_id: GUILD, author: { id: "u1" }, content: "buenas a todos", attachments: [], member: { roles: [] }, ...over });

test("phases start at COMMUNITY (level 0) and are cumulative", () => {
  assert.equal(LEVELS[0].level, 0);
  assert.match(LEVELS[0].unlock, /COMMUNITY/);
  assert.equal(computeLevel(emptyProgress()), 0);
  assert.equal(computeLevel({ ...emptyProgress(), f: 99, s: 9 }), 0, "no skipping phases");
  assert.equal(computeLevel({ ...emptyProgress(), c: 10, d: ["a", "b"] }), 1);
  assert.equal(computeLevel({ ...emptyProgress(), c: 10, d: ["a"] }), 0, "needs 2 distinct days");
  assert.equal(computeLevel({ ...emptyProgress(), lk: true }), 1, "linked account role = level 1");
  assert.equal(computeLevel({ ...emptyProgress(), lk: true, f: 5 }), 2);
  assert.equal(computeLevel({ ...emptyProgress(), lk: true, r: 1 }), 2, "race result mention");
  assert.equal(computeLevel({ ...emptyProgress(), lk: true, f: 5, s: 1 }), 3);
  assert.equal(computeLevel({ ...emptyProgress(), l: 2 }), 2, "levels are never lost");
});

test("tracker: progressive unlocks per milestone from real gateway messages (DO storage, throttled)", async () => {
  const store = memStore();
  const tr = createUnlockTracker({ store });
  let now = T0, last;
  for (let i = 0; i < 5; i++) { last = await tr.observe(msg({}), { role: "community", nowMs: now }); now += 61_000; }
  const spam = await tr.observe(msg({}), { role: "community", nowMs: now - 30_000 });
  assert.equal(spam.changed, false, "anti-spam throttle");
  now = T0 + DAY;
  for (let i = 0; i < 5; i++) { last = await tr.observe(msg({}), { role: "community", nowMs: now }); now += 61_000; }
  assert.equal(last.level, 1); assert.equal(last.levelUp, true);
  for (let i = 0; i < 5; i++) { last = await tr.observe(msg({}), { role: "raceForum", nowMs: now }); now += 61_000; }
  assert.equal(last.level, 2);
  last = await tr.observe(msg({ content: "", attachments: [{ filename: "gt3_spa.sto" }] }), { role: "setups", nowMs: now });
  assert.equal(last.level, 3);
  assert.ok(store.m.has("unlock_u:u1"));
  assert.equal(store.m.get("unlock_u:u1").l, 3);
  const g = await tr.observe(msg({ author: { id: "u2" } }), { role: "general", nowMs: now });
  assert.equal(g.skipped, "general");
  const b = await tr.observe(msg({ author: { id: "b1", bot: true } }), { role: "community", nowMs: now });
  assert.equal(b.skipped, "bot_or_dm");
});

test("tracker: linked role and race-result feed mentions", async () => {
  const tr = createUnlockTracker({ store: memStore() });
  const r = await tr.observe(msg({ author: { id: "u3" }, member: { roles: ["777"] } }), { role: "community", linkedRoleIds: ["777"], nowMs: T0 });
  assert.equal(r.level, 1);
  const ups = await tr.observeFeed({ guild_id: GUILD, author: { id: "feed", bot: true }, mentions: [{ id: "u3" }, { id: "x", bot: true }] }, { role: "races" });
  assert.equal(ups.length, 1); assert.equal(ups[0].level, 2);
  assert.deepEqual(await tr.observeFeed({ author: { id: "u9" }, mentions: [{ id: "u3" }] }, { role: "races" }), [], "only bot/webhook feeds count");
});

test("plan: protected channels are never hidden; only posting is gated; #general and bot-fed untouched", () => {
  const meta = guildMeta();
  const plan = buildUnlockPlan({ meta, env: ENV, guildId: GUILD });
  assert.deepEqual(plan.errors, []);
  for (const op of plan.ops.filter((o) => o.role !== "gated")) {
    const ev = op.overwrites.find((o) => o.everyone);
    assert.equal(BigInt(ev.deny) & P.VIEW, 0n, op.channelId + " never hidden");
    assert.notEqual(BigInt(ev.allow) & P.VIEW, 0n);
  }
  const comm = plan.ops.filter((o) => o.role === "community");
  assert.equal(comm.length, 2);
  for (const op of comm) assert.notEqual(BigInt(op.overwrites.find((o) => o.everyone).allow) & P.SEND, 0n, "level 0 posts in COMMUNITY");
  const forum = plan.ops.find((o) => o.role === "raceForum");
  assert.equal(forum.level, 1);
  assert.notEqual(BigInt(forum.overwrites.find((o) => o.everyone).deny) & P.SEND, 0n);
  assert.equal(forum.overwrites.find((o) => o.level === 1).id, "5000000001");
  const setups = plan.ops.find((o) => o.role === "setups");
  assert.equal(setups.level, 2);
  assert.notEqual(BigInt(setups.overwrites.find((o) => o.level === 2).allow) & P.ATTACH, 0n, ".sto sharing at level 2");
  assert.ok(!plan.ops.some((o) => o.channelId === GENERAL));
  assert.ok(plan.skipped.some((s) => s.channelId === GENERAL && s.reason === "general_untouched"));
  assert.ok(!plan.ops.some((o) => o.channelId === "1374758830977712148" || o.channelId === "1581819115767599194"));
  const gated = plan.ops.find((o) => o.role === "gated");
  assert.equal(gated.channelId, "950"); assert.equal(gated.level, 3);
});

test("plan: configured gating of a protected section or #general is rejected", () => {
  const meta = guildMeta();
  const plan = buildUnlockPlan({ meta, env: { ...ENV, UNLOCK_GATED_CATEGORY_IDS: "900,920,930,940,910," + GENERAL }, guildId: GUILD });
  assert.equal(plan.ops.filter((o) => o.role === "gated").length, 0);
  assert.equal(plan.rejected.length, 6);
  const bad = { guildId: GUILD, ops: [{ channelId: "901", overwrites: [{ id: GUILD, deny: String(P.VIEW) }] }, { channelId: GENERAL, overwrites: [] }] };
  const errs = validatePlan(bad, { env: ENV, meta }).map((e) => e.error);
  assert.ok(errs.includes("protected_hidden")); assert.ok(errs.includes("general_touched"));
});

test("bots: always full allow, never denied (plan, sanitizer, REST guard, role grants)", async () => {
  const meta = guildMeta();
  const guild = { roles: [{ id: MUNTRU_BOT_ROLE_ID, tags: { bot_id: "1581452035994292278" } }, { id: "8888", tags: { bot_id: "4444" } }, { id: "5000000001" }], members: [{ user: { id: "5555", bot: true } }] };
  const bots = collectBotIds({ guild, env: ENV });
  assert.ok(bots.roleIds.has("8888") && bots.userIds.has("4444") && bots.userIds.has("5555"));
  const plan = buildUnlockPlan({ meta, env: ENV, guildId: GUILD, botIds: bots });
  for (const op of plan.ops) {
    for (const id of ["8888", MUNTRU_BOT_ROLE_ID, "5555"]) {
      const ow = op.overwrites.find((o) => o.id === id);
      assert.ok(ow, "bot overwrite in " + op.channelId);
      assert.equal(ow.deny, "0"); assert.equal(BigInt(ow.allow) & BOT_ALLOW, BOT_ALLOW);
    }
  }
  const s = sanitizeOverwritesForBots([{ id: "8888", allow: "0", deny: String(P.SEND) }], bots);
  assert.equal(s[0].deny, "0");
  assert.equal(guardBotDenyWrite("PUT", "/channels/901/permissions/8888", { deny: String(P.VIEW) }, bots), "bot_deny_blocked");
  assert.equal(guardBotDenyWrite("PATCH", "/channels/901", { permission_overwrites: [{ id: "5555", deny: "2048" }] }, bots), "bot_deny_blocked");
  assert.equal(guardBotDenyWrite("PUT", "/channels/901/permissions/8888", { allow: "1024", deny: "0" }, bots), null);
  assert.equal(guardBotDenyWrite("PUT", "/channels/901/permissions/5000000001", { deny: "2048" }, bots), null);
  const errs = validatePlan({ guildId: GUILD, ops: [{ channelId: "901", overwrites: [{ id: "8888", deny: "1" }] }] }, { env: ENV, meta, botIds: bots });
  assert.equal(errs[0].error, "bot_denied");
  const g = await grantLevelRole({ api: async () => ({ ok: true }), env: { ...ENV, UNLOCKS_ENABLED: "1", UNLOCKS_APPLY: "1" }, guildId: GUILD, userId: "5555", level: 1, botIds: bots });
  assert.equal(g.reason, "bot_never_gated");
  assert.match(formatMemberLevel({}, { isBot: true }), /acceso completo/);
});

test("apply: dry-run by default; live merges, keeps VIEW for @everyone on protected and passes guards", async () => {
  const meta = guildMeta();
  const bots = collectBotIds({ env: ENV });
  const plan = buildUnlockPlan({ meta, env: ENV, guildId: GUILD, botIds: bots });
  const calls = [];
  const api = async (m, r, b) => { calls.push([m, r, b]); if (m === "GET") return { ok: true, data: { permission_overwrites: [{ id: GUILD, type: 0, allow: "0", deny: String(P.VIEW) }] } }; return { ok: true }; };
  assert.equal((await applyUnlockPlan({ plan, api, env: ENV, meta, botIds: bots, dryRun: false })).dryRun, true, "flags off");
  assert.equal((await applyUnlockPlan({ plan, api, env: { ...ENV, UNLOCKS_ENABLED: "1" }, meta, botIds: bots, dryRun: false })).dryRun, true, "APPLY off");
  assert.equal(calls.length, 0);
  const env = { ...ENV, UNLOCKS_ENABLED: "1", UNLOCKS_APPLY: "1" };
  const res = await applyUnlockPlan({ plan, api, env, meta, botIds: bots, dryRun: false });
  assert.ok(res.applied > 0);
  for (const [m, r, b] of calls.filter((c) => c[0] === "PUT")) {
    assert.ok(!r.startsWith("/channels/" + GENERAL));
    const ch = r.split("/")[2], target = r.split("/")[4];
    assert.equal(guardDiscordWrite(m, r, b, { env, meta }), null, "privacy guard accepts " + r);
    assert.equal(guardBotDenyWrite(m, r, b, bots), null);
    if (target === GUILD && ch !== "950") assert.equal(BigInt(b.deny) & P.VIEW, 0n, "existing hide on protected is removed, never added");
  }
  assert.equal(guardDiscordWrite("PUT", "/channels/1351882142078079017/permissions/" + GUILD, { deny: String(P.VIEW) }, { env, meta }), "protected_channel_privatize_blocked");
});

test("requirements: Manage Roles and role hierarchy are checked", () => {
  const roles = [{ id: GUILD, position: 0, permissions: "0" }, { id: MUNTRU_BOT_ROLE_ID, position: 10, permissions: String(P.MANAGE_ROLES | BOT_ALLOW) }, { id: "5000000001", position: 3 }, { id: "5000000002", position: 4 }, { id: "5000000003", position: 12 }];
  const r = checkBotRequirements({ roles, env: ENV });
  assert.equal(r.manageRoles, true);
  assert.equal(r.ok, false, "level 3 role above the bot");
  assert.equal(r.hierarchy.find((h) => h.level === 3).below, false);
  const r2 = checkBotRequirements({ roles: roles.map((x) => x.id === "5000000003" ? { ...x, position: 5 } : x), env: ENV });
  assert.equal(r2.ok, true);
  const r3 = checkBotRequirements({ roles: [{ id: MUNTRU_BOT_ROLE_ID, position: 10, permissions: "0" }], env: ENV });
  assert.equal(r3.manageRoles, false);
  assert.deepEqual(parseLevelRoleIds({ UNLOCK_ROLE_IDS: '{"1":"5000000001"}' }), { 1: "5000000001" });
  assert.equal(MILESTONES.communityMsgs, 10);
});
