import test from "node:test";
import assert from "node:assert/strict";
import { MUNTRUME_CHANNELS, planChannelSync } from "../../scripts/discord-channels-sync.mjs";

test("planChannelSync is idempotent and skips existing channels/forums", () => {
  const existing = [{ name: "setups" }, { name: "STAFF-LOGS" }, { name: "general" }];
  const plan = planChannelSync(existing, MUNTRUME_CHANNELS);
  assert.deepEqual(plan.skipped, ["setups", "staff-logs"]);
  assert.equal(plan.toCreate.length, MUNTRUME_CHANNELS.length - 2);
  assert.ok(!plan.toCreate.some((c) => c.name === "setups"));
  assert.ok(!plan.toCreate.some((c) => c.name === "staff-logs"));
});

test("planChannelSync plans all 6 channels when guild is empty", () => {
  const plan = planChannelSync([], MUNTRUME_CHANNELS);
  assert.equal(plan.skipped.length, 0);
  assert.equal(plan.toCreate.length, 6);
});
