import test from "node:test";
import assert from "node:assert/strict";
import {
  commandsUnchanged,
  discordJson,
  retryDelayMs,
  upsertCommands,
} from "../../workers/muntru-bot/register.mjs";
import { syncRegisteredCommands } from "../../workers/muntru-bot/command-sync.mjs";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { AUTOSORT_COMMANDS, buildDeduplicatedCommandSets } from "../../workers/muntru-bot/commands.mjs";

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

test("registered guild set includes every ALL_COMMANDS entry, including the new live commands", () => {
  const { guildPayload, globalPayload } = buildDeduplicatedCommandSets(ALL_COMMANDS, AUTOSORT_COMMANDS);
  const registered = new Set(guildPayload.map((c) => c.name));
  for (const cmd of ALL_COMMANDS) {
    assert.ok(registered.has(cmd.name), "ALL_COMMANDS missing from registered set: " + cmd.name);
  }
  for (const name of ["laps", "tracks", "cars", "guia", "onboarding"]) {
    assert.ok(registered.has(name), "live command not registered: " + name);
  }
  assert.deepEqual(globalPayload, []);
});

test("upsert keeps leftover guild and global commands unless prune=true", async () => {
  const calls = [];
  const request = async (method, url, body) => {
    calls.push({ method, url, body });
    if (method === "GET" && url.endsWith("/guild")) {
      return { ok: true, status: 200, data: [
        { id: "g1", type: 1, name: "laps", description: "Laps" },
        { id: "g2", type: 1, name: "legacy-guild", description: "Keep me" },
      ] };
    }
    if (method === "GET" && url.endsWith("/global")) {
      return { ok: true, status: 200, data: [
        { id: "c1", type: 1, name: "global-keep", description: "Global" },
      ] };
    }
    return { ok: true, status: method === "DELETE" ? 204 : 200, data: body || null };
  };
  const kept = await syncRegisteredCommands({
    guildUrl: "https://example.test/guild",
    globalUrl: "https://example.test/global",
    guildPayload: [{ name: "laps", description: "Laps" }],
    globalPayload: [],
    prune: false,
    request,
    log: () => {},
  });
  assert.equal(kept.ok, true);
  assert.equal(kept.global.skippedScope, true);
  assert.equal(calls.some((c) => c.method === "PUT"), false);
  assert.equal(calls.some((c) => c.method === "DELETE"), false);
  assert.equal(calls.some((c) => c.method === "GET" && c.url.endsWith("/global")), false);

  const pruned = await syncRegisteredCommands({
    guildUrl: "https://example.test/guild",
    globalUrl: "https://example.test/global",
    guildPayload: [{ name: "laps", description: "Laps" }],
    globalPayload: [],
    prune: true,
    request,
    log: () => {},
  });
  assert.equal(pruned.ok, true);
  assert.equal(pruned.guild.deleted, 1);
  assert.equal(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/g2")), true);
  assert.equal(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/c1")), false);
});
