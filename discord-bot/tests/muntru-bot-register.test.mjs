import test from "node:test";
import assert from "node:assert/strict";
import {
  commandsUnchanged,
  discordJson,
  main as registerMain,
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

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => data,
  };
}

test("upsertCommands builds the Discord request from token when no requester is injected", async () => {
  const calls = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, auth: init.headers.Authorization, body: init.body });
    if (init.method === "GET") return jsonResponse(200, []);
    return jsonResponse(200, { id: "created-1" });
  };
  try {
    const result = await upsertCommands(
      "guild test",
      "https://discord.com/api/v10/applications/1/guilds/2/commands",
      [{ name: "laps", description: "Laps" }],
      { token: "only-token", log: () => {} },
    );
    assert.equal(result.ok, true);
    assert.equal(result.created, 1);
    assert.equal(calls[0].method, "GET");
    assert.equal(calls[1].method, "POST");
    assert.equal(calls.every((c) => c.auth === "Bot only-token"), true);
    assert.equal(calls.some((c) => c.method === "PUT"), false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("register.mjs main upserts guild commands with the bot token and mocked fetch", async () => {
  const calls = [];
  const previousFetch = globalThis.fetch;
  const previous = {
    token: process.env.DISCORD_BOT_TOKEN,
    app: process.env.DISCORD_APPLICATION_ID,
    guild: process.env.DISCORD_GUILD_ID,
    exitCode: process.exitCode,
  };
  process.env.DISCORD_BOT_TOKEN = "main-token";
  process.env.DISCORD_APPLICATION_ID = "app-main";
  process.env.DISCORD_GUILD_ID = "guild-main";
  process.exitCode = 0;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, auth: init.headers.Authorization });
    if (init.method === "GET") return jsonResponse(200, []);
    return jsonResponse(200, { id: "created" });
  };
  try {
    await registerMain();
    assert.equal(process.exitCode || 0, 0);
    assert.ok(calls.some((c) => c.method === "GET" && c.url.includes("/applications/app-main/guilds/guild-main/commands")));
    assert.ok(calls.some((c) => c.method === "POST" && c.url.includes("/guilds/guild-main/commands")));
    assert.equal(calls.every((c) => c.auth === "Bot main-token"), true);
    assert.equal(calls.some((c) => c.method === "PUT"), false);
    assert.equal(calls.some((c) => c.url.endsWith("/applications/app-main/commands")), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previous.token === undefined) delete process.env.DISCORD_BOT_TOKEN;
    else process.env.DISCORD_BOT_TOKEN = previous.token;
    if (previous.app === undefined) delete process.env.DISCORD_APPLICATION_ID;
    else process.env.DISCORD_APPLICATION_ID = previous.app;
    if (previous.guild === undefined) delete process.env.DISCORD_GUILD_ID;
    else process.env.DISCORD_GUILD_ID = previous.guild;
    process.exitCode = previous.exitCode;
  }
});
