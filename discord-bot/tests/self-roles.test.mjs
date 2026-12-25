import test from "node:test";
import assert from "node:assert/strict";
import {
  SELF_ROLES, RETIRED_SELF_ROLES, PROTECTED_ROLE_IDS, SELF_ROLE_REASON, handleSelfRoleInteraction, evaluateSelfRole,
  guardSelfRoleWrite, setRoleCache, clearRoleCache, buildRoleSelectorPayload, buildRolesCommand, resolveRolesChannel,
} from "../../workers/muntru-bot/self-roles.mjs";
import { AUTOSORT_COMMANDS } from "../../workers/muntru-bot/commands.mjs";

const G = "1188239582865661992";
const IRACING = SELF_ROLES[0].id;
const FAN = SELF_ROLES.find((r) => r.key === "fan").id;
const SETUPS = SELF_ROLES.find((r) => r.key === "setups").id;
const ENDURANCE = SELF_ROLES.find((r) => r.key === "endurance").id;
const PARTNERS = SELF_ROLES.find((r) => r.key === "partners").id;
const ROLES_CHANNEL = "1218986888275296447";
const WELCOME_CHANNEL = "1310642995489538168";
const MUTED = PROTECTED_ROLE_IDS.muted;
const ADMIN = PROTECTED_ROLE_IDS.teamAdmin;
const FOUNDER = "3000000000000000001", LEVEL1 = "5000000001", BOTROLE = "3000000000000000002", DANGER = "3000000000000000003";
const ENV = { DISCORD_GUILD_ID: G, FOUNDER_ROLE_IDS: FOUNDER, UNLOCK_ROLE_IDS: "1:" + LEVEL1 };
const ROLES = [
  { id: G, name: "@everyone", permissions: "0" },
  { id: IRACING, name: "Iracing", permissions: "0" },
  { id: FAN, name: "Fans", permissions: "0" },
  { id: SETUPS, name: "Setups / Ingeniería", permissions: "0" },
  { id: PARTNERS, name: "Partners", permissions: "0" },
  { id: ENDURANCE, name: "Endurance Team", permissions: String(1n << 44n) },
  { id: MUTED, name: "muted", permissions: "0" },
  { id: ADMIN, name: "Team Admin", permissions: String(1n << 3n) },
  { id: FOUNDER, name: "Fundadores", permissions: "0" },
  { id: LEVEL1, name: "Piloto", permissions: "0" },
  { id: BOTROLE, name: "Some Bot", permissions: "0", managed: true, tags: { bot_id: "42" } },
  { id: DANGER, name: "Helpers", permissions: String(1n << 13n) },
];

/** API double that enforces the central guard exactly like gateway.api() / discordRestApi(). */
function makeApi(roles = ROLES) {
  const calls = [];
  const api = async (method, route, body, reason) => {
    const blocked = guardSelfRoleWrite(method, route, reason, { env: ENV });
    calls.push({ method, route, reason, blocked });
    if (blocked) return { ok: false, status: 403, data: { blocked } };
    if (method === "GET") return { ok: true, status: 200, data: roles };
    return { ok: true, status: 204, data: null };
  };
  return { api, calls, writes: () => calls.filter((c) => c.method !== "GET" && !c.blocked) };
}
const btn = (key, roles = [], channel_id) => ({ type: 3, guild_id: G, channel_id, member: { user: { id: "111111111111111111" }, roles }, data: { custom_id: "selfrole:" + key } });
const cmd = (rol, accion, roles = [], name = "roles") => ({ type: 2, guild_id: G, member: { user: { id: "111111111111111111" }, roles }, data: { name, options: [rol && { name: "rol", value: rol }, accion && { name: "accion", value: accion }].filter(Boolean) } });

test("one shared allowlist feeds /roles and the roles channel", () => {
  const payload = buildRoleSelectorPayload().payload;
  const buttons = payload.components.flatMap((r) => r.components);
  const ids = buttons.map((c) => c.custom_id.slice(9));
  const choices = buildRolesCommand().options[0].choices;
  assert.deepEqual(ids, SELF_ROLES.map((r) => r.key));
  assert.deepEqual(choices.map((c) => c.value), SELF_ROLES.map((r) => r.key));
  assert.deepEqual(SELF_ROLES.map((r) => r.label), ["iRacing", "Endurance Team", "Ingeniería", "Partners", "Fans"]);
  assert.deepEqual(choices.map((c) => c.name), ["iRacing", "Endurance Team", "Ingeniería", "Partners", "Fans"]);
  const partnersBtn = buttons.find((c) => c.custom_id === "selfrole:partners");
  assert.equal(partnersBtn.label, "Partners");
  assert.equal(partnersBtn.style, 3);
  assert.equal(partnersBtn.emoji?.name, "🤝");
  assert.equal(SELF_ROLES.find((r) => r.key === "partners").id, "1586088157340766289");
  assert.match(payload.content, /Los roles de staff y nivel no se eligen aquí · Staff and level roles are not self-assigned\./);
  assert.doesNotMatch(payload.content, /radio/i);
  assert.doesNotMatch(payload.content, /Setups \/ Ingeniería/);
  const reg = AUTOSORT_COMMANDS.find((c) => c.name === "roles");
  assert.ok(reg && !reg.default_member_permissions, "/roles is registered for everyone");
  assert.equal(resolveRolesChannel({ ROLES_CHANNEL_ID: "1188239583478022167" }), null, "never #general");
  assert.equal(resolveRolesChannel({}), null);
  assert.equal(resolveRolesChannel({ ROLES_CHANNEL_ID: "777" }), "777");
});

test("free selection: add and remove via the roles-channel button and via /roles", async () => {
  clearRoleCache();
  const { api, writes } = makeApi();
  let r = await handleSelfRoleInteraction(btn("iracing"), { env: ENV, api });
  assert.match(r.response.data.content, /activado/);
  r = await handleSelfRoleInteraction(btn("iracing", [IRACING]), { env: ENV, api });
  assert.match(r.response.data.content, /retirado/);
  r = await handleSelfRoleInteraction(cmd("iracing", "poner"), { env: ENV, api });
  assert.match(r.response.data.content, /activado/);
  r = await handleSelfRoleInteraction(cmd("iracing", "quitar", [IRACING]), { env: ENV, api });
  assert.match(r.response.data.content, /retirado/);
  r = await handleSelfRoleInteraction(cmd("iracing", "alternar", [], "rol"), { env: ENV, api });
  assert.match(r.response.data.content, /activado/, "legacy /rol still works");
  const w = writes();
  assert.deepEqual(w.map((c) => c.method), ["PUT", "DELETE", "PUT", "DELETE", "PUT"]);
  assert.ok(w.every((c) => c.reason === SELF_ROLE_REASON && c.route.endsWith("/members/111111111111111111/roles/" + IRACING)));
  const list = await handleSelfRoleInteraction(cmd(null, null, [IRACING]), { env: ENV, api });
  assert.match(list.response.data.content, /iRacing\*\* \(activo\)/);
  assert.equal(list.response.data.flags, 64);
});

test("iRacing, Endurance Team, Ingeniería, Partners and Fans are freely selectable on both paths; no retired roles left", async () => {
  clearRoleCache();
  assert.deepEqual(SELF_ROLES.map((r) => r.key), ["iracing", "endurance", "setups", "partners", "fan"]);
  assert.equal(RETIRED_SELF_ROLES.length, 0);
  const { api, writes } = makeApi();
  for (const [key, id] of [["endurance", ENDURANCE], ["fan", FAN], ["setups", SETUPS], ["partners", PARTNERS]]) {
    let r = await handleSelfRoleInteraction(btn(key), { env: ENV, api });
    assert.match(r.response.data.content, /activado/, key + " button add");
    r = await handleSelfRoleInteraction(btn(key, [id]), { env: ENV, api });
    assert.match(r.response.data.content, /retirado/, key + " button remove");
    r = await handleSelfRoleInteraction(cmd(key, "poner"), { env: ENV, api });
    assert.match(r.response.data.content, /activado/, key + " /roles add");
    r = await handleSelfRoleInteraction(cmd(key, "quitar", [id]), { env: ENV, api });
    assert.match(r.response.data.content, /retirado/, key + " /roles remove");
  }
  assert.equal(writes().length, 16);
  assert.ok(!SELF_ROLES.some((s) => s.id === PROTECTED_ROLE_IDS.teamAdmin || s.id === MUTED));
  assert.equal(evaluateSelfRole(ENDURANCE, { env: ENV, roleMeta: { id: ENDURANCE, name: "Endurance Team", permissions: String(1n << 3n) } }).reason, "dangerous_permissions", "Endurance blocked again if it ever regains admin perms");
  assert.equal(evaluateSelfRole(SETUPS, { env: ENV, roleMeta: { id: SETUPS, name: "Setups / Ingeniería", permissions: "0" } }).ok, true, "name guard does not block Ingeniería");
  assert.equal(evaluateSelfRole(SETUPS, { env: { ...ENV, UNLOCK_ROLE_IDS: "2:" + SETUPS }, roleMeta: { id: SETUPS, name: "Setups / Ingeniería", permissions: "0" } }).ok, false, "if ever configured as a level role it is blocked");
  assert.equal(evaluateSelfRole(PARTNERS, { env: ENV, roleMeta: { id: PARTNERS, name: "Partners", permissions: "0" } }).ok, true, "Partners is self-assignable");
});

test("Partners can be toggled from the roles channel, the welcome guide, and /roles", async () => {
  clearRoleCache();
  const { api, writes } = makeApi();
  let r = await handleSelfRoleInteraction(btn("partners", [], ROLES_CHANNEL), { env: ENV, api });
  assert.match(r.response.data.content, /Partners\*\* activado/);
  r = await handleSelfRoleInteraction(btn("partners", [PARTNERS], WELCOME_CHANNEL), { env: ENV, api });
  assert.match(r.response.data.content, /Partners\*\* retirado/);
  r = await handleSelfRoleInteraction(cmd("partners", "poner"), { env: ENV, api });
  assert.match(r.response.data.content, /Partners\*\* activado/);
  r = await handleSelfRoleInteraction(cmd("partners", "quitar", [PARTNERS]), { env: ENV, api });
  assert.match(r.response.data.content, /Partners\*\* retirado/);
  const w = writes();
  assert.deepEqual(w.map((c) => c.method), ["PUT", "DELETE", "PUT", "DELETE"]);
  assert.ok(w.every((c) => c.reason === SELF_ROLE_REASON && c.route.endsWith("/members/111111111111111111/roles/" + PARTNERS)));
});

test("admin, founders, level, bot and dangerous-permission roles are blocked on both paths", async () => {
  clearRoleCache();
  for (const id of [ADMIN, FOUNDER, LEVEL1, BOTROLE, DANGER, MUTED, PROTECTED_ROLE_IDS.muntruBot]) {
    const { api, writes } = makeApi();
    const a = await handleSelfRoleInteraction(btn(id), { env: ENV, api });
    const b = await handleSelfRoleInteraction(cmd(id, "poner"), { env: ENV, api });
    const c = await handleSelfRoleInteraction(cmd(id, "quitar", [id]), { env: ENV, api });
    for (const x of [a, b, c]) assert.match(x.response.data.content, /no se puede elegir/, id);
    assert.equal(writes().length, 0, "no role write for " + id);
  }
  const bot = await handleSelfRoleInteraction({ ...btn("iracing"), member: { user: { id: "b", bot: true }, roles: [] } }, { env: ENV, api: makeApi().api });
  assert.match(bot.response.data.content, /bots/i);
});

test("server-side guard at assignment time: crafted writes and dangerous allowlisted roles are refused", () => {
  clearRoleCache();
  const route = (rid) => "/guilds/" + G + "/members/111111111111111111/roles/" + rid;
  assert.equal(guardSelfRoleWrite("PUT", route(IRACING), SELF_ROLE_REASON, { env: ENV }), "self_role_blocked:role_unverified", "fail-closed without metadata");
  setRoleCache(G, ROLES);
  assert.equal(guardSelfRoleWrite("PUT", route(IRACING), SELF_ROLE_REASON, { env: ENV }), null);
  assert.equal(guardSelfRoleWrite("PUT", route(ADMIN), SELF_ROLE_REASON, { env: ENV }), "self_role_blocked:protected_role");
  assert.equal(guardSelfRoleWrite("PUT", route(FOUNDER), SELF_ROLE_REASON, { env: ENV }), "self_role_blocked:protected_role");
  assert.equal(guardSelfRoleWrite("PUT", route(LEVEL1), SELF_ROLE_REASON, { env: ENV }), "self_role_blocked:protected_role");
  assert.equal(guardSelfRoleWrite("PUT", route(DANGER), SELF_ROLE_REASON, { env: ENV }), "self_role_blocked:not_self_assignable");
  assert.equal(guardSelfRoleWrite("PATCH", "/guilds/" + G + "/members/111111111111111111", SELF_ROLE_REASON, { env: ENV }), "self_role_route_invalid");
  assert.equal(guardSelfRoleWrite("PUT", route(LEVEL1), "Muntru unlocks: nivel 1", { env: ENV }), null, "non-self writes (level grants) are not affected");
  for (const [perm, name] of [[1n << 3n, "x"], [1n << 5n, "x"], [1n << 28n, "x"], [1n << 4n, "x"], [1n << 2n, "x"], [1n << 1n, "x"], [1n << 13n, "x"], [1n << 17n, "x"], [0n, "Admin iRacing"], [0n, "Founder"]]) {
    const ev = evaluateSelfRole(IRACING, { env: ENV, roleMeta: { id: IRACING, name, permissions: String(perm) } });
    assert.equal(ev.ok, false, "blocked when the allowlisted role gains " + perm + " / " + name);
  }
  assert.equal(evaluateSelfRole(IRACING, { env: ENV, roleMeta: { id: IRACING, name: "Iracing", permissions: "0", managed: true } }).reason, "bot_role");
  clearRoleCache();
});
