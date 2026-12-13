import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyEra,
  cleanupBotMessagesInGeneral,
  runEraArchiveIndex,
  runFullGeneralMaintenance,
} from "../../workers/muntru-bot/general-cleanup-and-archive.mjs";

test("general-cleanup-and-archive: classifies messages into correct historical eras", () => {
  assert.equal(classifyEra("2025-08-10T12:00:00Z", "Carrera en Spa"), "pre_2026");
  assert.equal(classifyEra("2026-05-01T12:00:00Z", "GT3 Sprint Monza"), "s1_s3_2026");
  assert.equal(classifyEra("2026-11-10T12:00:00Z", "IMSA Road Atlanta"), "s4_2026");
  assert.equal(classifyEra("2026-12-16T12:00:00Z", "Semana 1 Watkins Glen"), "s1_2027");
  assert.equal(classifyEra("2026-10-01T12:00:00Z", "Plan de stints para las 24h de Spa Endurance"), "endurance_special");
});

test("general-cleanup-and-archive: deletes ONLY unpinned Muntru Bot messages in #general (0 human messages touched)", async () => {
  const botId = "1581452035994292278";
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.includes("/messages")) {
      return {
        ok: true,
        status: 200,
        data: [
          { id: "m_human", author: { id: "human_1" }, pinned: false, timestamp: "2026-12-13T10:00:00Z" },
          { id: "m_pin", author: { id: botId }, pinned: true, timestamp: "2026-12-13T11:00:00Z" },
          { id: "m_bot1", author: { id: botId }, pinned: false, timestamp: "2026-12-13T12:00:00Z" },
          { id: "m_bot2", author: { id: botId }, pinned: false, timestamp: "2026-12-12T12:00:00Z" },
          { id: "m_bot_old", author: { id: botId }, pinned: false, timestamp: "2026-11-01T12:00:00Z" },
        ],
      };
    }
    return { ok: true, status: 204, data: null };
  };

  const res = await cleanupBotMessagesInGeneral({
    env: {},
    api,
    botUserId: botId,
    dryRun: false,
    now: new Date("2026-12-13T22:00:00Z"),
  });

  assert.equal(res.deletedCount, 3); // m_bot1 + m_bot2 (bulk) + m_bot_old (single)
  assert.equal(res.bulkCalls, 1);
  assert.equal(res.singleCalls, 1);
  const bulk = calls.find((c) => c.route.endsWith("/bulk-delete"));
  assert.deepEqual(bulk.body.messages, ["m_bot1", "m_bot2"]);
  assert.equal(calls.some((c) => c.route.includes("m_human")), false);
  assert.equal(calls.some((c) => c.route.includes("m_pin")), false);
});

test("general-cleanup-and-archive: indexes eras with jumpUrl, keeps originals & deduplicates in DO JSON (0 D1)", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.endsWith("/channels")) {
      return {
        ok: true,
        status: 200,
        data: [
          { id: "arch_gen", type: 0, name: "archive-general", last_message_id: "1" },
          { id: "arch_str", type: 0, name: "archive-strategies", last_message_id: "1" },
          { id: "empty_ch", type: 0, name: "old-empty", last_message_id: null },
        ],
      };
    }
    if (method === "GET" && route.includes("/messages")) {
      return {
        ok: true,
        status: 200,
        data: [
          { id: "h1", author: { id: "u1", username: "Alberto", bot: false }, timestamp: "2026-11-20T12:00:00Z", content: "Resumen de carrera GT3 en Spa para 2026 Season 4" },
          { id: "h2", author: { id: "u2", username: "Piloto2", bot: false }, timestamp: "2026-12-10T12:00:00Z", content: "Estrategia de stints y combustible para NEC 24h Endurance" },
        ],
      };
    }
    return { ok: true, status: 200, data: { id: "ok_" + calls.length } };
  };

  const first = await runEraArchiveIndex({ env: {}, api, store, botUserId: "bot1", dryRun: false });
  assert.equal(first.embedsPosted, 2);
  assert.equal(calls.filter((c) => c.method === "DELETE").length, 0);

  // Second run skips already indexed IDs
  const second = await runEraArchiveIndex({ env: {}, api, store, botUserId: "bot1", dryRun: false });
  assert.equal(second.embedsPosted, 0);

  const full = await runFullGeneralMaintenance({ env: {}, api, store, botUserId: "bot1", dryRun: false });
  assert.equal(full.ok, true);
  assert.equal(full.botLogStatus, 200);
  assert.ok(full.emptyChannels.includes("old-empty"));
});
