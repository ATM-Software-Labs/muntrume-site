import test from "node:test";
import assert from "node:assert/strict";
import { classifyRole, auditGuildRoles, consolidateGuildRoles, ROLE_COLOR_PALETTE, syncGuildRoleColors } from "../../workers/muntru-bot/roles-manager.mjs";

test("roles-manager: classifies non-iRacing sims (ACC, AC, rFactor2, LMU), managed bots & core iRacing roles", () => {
  assert.equal(classifyRole({ name: "ACC", managed: false }).category, "other_sim");
  assert.equal(classifyRole({ name: "AC", managed: false }).category, "other_sim");
  assert.equal(classifyRole({ name: "rFactor2", managed: false }).category, "other_sim");
  assert.equal(classifyRole({ name: "LMU", managed: false }).category, "other_sim");
  assert.equal(classifyRole({ name: "Iracing", managed: false }).category, "core_driver");
  assert.equal(classifyRole({ name: "Team Admin", managed: false }).category, "core_admin");
  assert.equal(classifyRole({ name: "carl-bot", managed: true }).category, "system_managed");
  assert.equal(classifyRole({ name: "@everyone", managed: false }).category, "system_managed");
});

test("roles-manager: backs up roles before consolidation, reassigns members & never deletes managed/above-bot roles", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.endsWith("/roles")) {
      return {
        ok: true,
        status: 200,
        data: [
          { id: "r_admin", name: "Team Admin", position: 19, managed: false },
          { id: "r_bot", name: "Muntru Bot", position: 18, managed: true },
          { id: "r_ir", name: "Iracing", position: 17, managed: false },
          { id: "r_acc", name: "ACC", position: 16, managed: false },
          { id: "r_lmu", name: "LMU", position: 2, managed: false },
          { id: "r_carl", name: "carl-bot", position: 12, managed: true },
          { id: "1188239582865661992", name: "@everyone", position: 0, managed: false },
        ],
      };
    }
    if (method === "GET" && route.includes("/members")) {
      return {
        ok: true,
        status: 200,
        data: [
          { user: { id: "u1" }, roles: ["r_acc"] }, // only ACC -> must be reassigned to Iracing!
          { user: { id: "u2" }, roles: ["r_ir", "r_lmu"] }, // already has Iracing -> no reassignment needed
          { user: { id: "bot1" }, roles: ["r_bot"] },
        ],
      };
    }
    if (method === "DELETE" || method === "PUT") return { ok: true, status: 204, data: null };
    return { ok: true, status: 200, data: { id: "log_1" } };
  };

  const audit = await auditGuildRoles({ env: {}, api, store });
  assert.equal(audit.totalRoles, 7);
  assert.ok(mem.get("roles_backup_initial"));

  const res = await consolidateGuildRoles({
    env: {},
    api,
    store,
    botUserId: "bot1",
    fallbackRoleId: "r_ir",
    dryRun: false,
  });
  assert.equal(res.ok, true);
  assert.equal(res.reassignments.length, 1);
  assert.equal(res.reassignments[0].userId, "u1");
  assert.equal(res.reassignments[0].toRoleId, "r_ir");
  assert.equal(res.deletions.length, 2); // ACC and LMU deleted
  assert.equal(calls.some((c) => c.method === "DELETE" && c.route.includes("r_carl")), false);
  assert.equal(calls.some((c) => c.method === "DELETE" && c.route.includes("r_admin")), false);
});

test("roles-manager: syncGuildRoleColors applies HEX palette on-demand with 0 D1 reads and reports hierarchy/everyone failures", async () => {
  assert.equal(ROLE_COLOR_PALETTE.length, 17);
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const patches = [];
  const api = async (method, route, body) => {
    if (method === "GET" && route.endsWith("/roles")) {
      return {
        ok: true,
        status: 200,
        data: [
          { id: "r_admin", name: "Team Admin", position: 19, color: 0, managed: false },
          { id: "r_bot", name: "Muntru Bot", position: 18, color: 0, managed: true },
          { id: "r_ir", name: "Iracing", position: 10, color: 0, managed: false },
          { id: "r_fans", name: "Fans", position: 5, color: 0x38BDF8, managed: false },
          { id: "1188239582865661992", name: "@everyone", position: 0, color: 0, managed: false },
        ],
      };
    }
    if (method === "GET" && route.includes("/members/bot1")) {
      return { ok: true, status: 200, data: { roles: ["r_bot"] } };
    }
    if (method === "PATCH") {
      patches.push({ route, body });
      return { ok: true, status: 200, data: { id: "r_ir", color: body.color } };
    }
    return { ok: true, status: 200, data: {} };
  };

  const res = await syncGuildRoleColors({ env: {}, api, store, botUserId: "bot1", dryRun: false });
  assert.equal(res.ok, true);
  assert.equal(res.d1Reads, 0);
  assert.equal(res.updated.some((r) => r.name === "Iracing" && r.hex === "#DA291C"), true);
  assert.equal(res.unchanged.some((r) => r.name === "Fans"), true);
  assert.equal(res.failed.some((r) => r.name === "Team Admin" && r.reason === "role_hierarchy_above_or_equal_bot"), true);
  assert.equal(res.failed.some((r) => r.name === "@everyone"), true);
  assert.equal(patches.length, 1);
  assert.equal(patches[0].body.color, 0xDA291C);
  assert.ok(mem.get("roles_colors_last_sync"));
});
