import test from "node:test";
import assert from "node:assert/strict";
import {
  commandsUnchanged,
  discordJson,
  retryDelayMs,
  upsertCommands,
} from "../../workers/muntru-bot/register.mjs";

test("retryDelayMs prefers JSON retry_after and falls back to Retry-After", () => {
  assert.equal(retryDelayMs({ get: () => "9" }, { retry_after: 1.25 }), 1250);
  assert.equal(retryDelayMs({ get: () => "2" }, {}), 2000);
  assert.equal(retryDelayMs({ get: () => null }, null), 1000);
});

test("discordJson backs off on HTTP 429 using retry_after then succeeds", async () => {
  const waits = [];
  let calls = 0;
  const fetchFn = async () => {
    calls += 1;
    if (calls === 1) {
      return {
        ok: false,
        status: 429,
        headers: { get: () => "8" },
        json: async () => ({ message: "rate limited", retry_after: 0.05 }),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => ([{ id: "1", name: "ping" }]),
    };
  };
  const result = await discordJson("GET", "https://discord.com/api/v10/applications/1/commands", undefined, {
    token: "test-token",
    fetchFn,
    sleepFn: async (ms) => { waits.push(ms); },
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [50]);
});

test("commandsUnchanged ignores Discord metadata and default fields", () => {
  const desired = {
    name: "alerts",
    description: "Owner alerts",
    options: [{ type: 1, name: "status", description: "Ver estado" }],
  };
  const existing = {
    id: "99",
    application_id: "1",
    version: "2",
    type: 1,
    nsfw: false,
    name: "alerts",
    name_localized: "alerts",
    description: "Owner alerts",
    description_localized: "Owner alerts",
    options: [{ type: 1, name: "status", description: "Ver estado", description_localized: "Ver estado" }],
  };
  assert.equal(commandsUnchanged(existing, desired), true);
  assert.equal(commandsUnchanged(existing, { ...desired, description: "Changed" }), false);
});

test("upsertCommands skips PATCH when a command is unchanged", async () => {
  const calls = [];
  const payload = [
    { name: "alerts", description: "Owner alerts" },
    { name: "digest", description: "Owner digest" },
  ];
  const request = async (method, url, body) => {
    calls.push({ method, url, body });
    if (method === "GET") {
      return {
        ok: true,
        status: 200,
        data: [
          { id: "10", type: 1, nsfw: false, name: "alerts", description: "Owner alerts" },
          { id: "11", type: 1, nsfw: false, name: "digest", description: "Old digest" },
        ],
      };
    }
    return { ok: true, status: 200, data: body };
  };
  const result = await upsertCommands("guild test", "https://example.test/commands", payload, {
    discordJson: request,
    log: () => {},
  });
  assert.equal(result.ok, true);
  assert.equal(result.skipped, 1);
  assert.equal(result.updated, 1);
  assert.equal(result.created, 0);
  assert.equal(calls.filter((c) => c.method === "PATCH").length, 1);
  assert.equal(calls.find((c) => c.method === "PATCH").url, "https://example.test/commands/11");
});
