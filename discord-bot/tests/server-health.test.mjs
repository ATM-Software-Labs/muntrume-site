import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPinnedIndexPayload,
  detectDuplicateThreads,
  syncPinnedIndex,
  runServerHealthAudit,
} from "../../workers/muntru-bot/server-health.mjs";

test("server-health: pinned index has no leading emoji, wraps URLs in <...>, includes Garage 61 & active commands", () => {
  const { hash, payload } = buildPinnedIndexPayload({});
  assert.ok(hash.length === 8);
  assert.match(payload.content, /^[A-Za-zÁÉÍÓÚáéíóú0-9]/);
  assert.match(payload.content, /<https:\/\/muntru\.me>/);
  assert.match(payload.content, /Settings -> Setup Sync -> Muntrume Motorsport/);
  assert.match(payload.content, /\/semana/);
  assert.match(payload.content, /\/novedades-setups/);
  assert.match(payload.content, /\/radar/);
  assert.doesNotMatch(payload.content, /\bhymo\b/i);
});

test("server-health: syncPinnedIndex creates & pins once, skips unchanged, and PATCHes in-place on update", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "POST") return { ok: true, status: 200, data: { id: "idx_100" } };
    if (method === "PUT") return { ok: true, status: 204, data: null };
    if (method === "PATCH") return { ok: true, status: 200, data: { id: "idx_100" } };
    return { ok: true, status: 200, data: {} };
  };

  const r1 = await syncPinnedIndex({ env: {}, api, store });
  assert.equal(r1.action, "created_and_pinned");
  assert.equal(r1.messageId, "idx_100");
  assert.equal(r1.pinStatus, 204);

  const r2 = await syncPinnedIndex({ env: {}, api, store });
  assert.equal(r2.action, "unchanged");
  assert.equal(calls.length, 2); // only initial POST + PUT pin

  // Simulate content change by altering stored hash
  const saved = mem.get("server_index_message");
  mem.set("server_index_message", { ...saved, hash: "oldhash0" });

  const r3 = await syncPinnedIndex({ env: {}, api, store });
  assert.equal(r3.action, "updated");
  assert.ok(calls.some((c) => c.method === "PATCH" && c.route.endsWith("/messages/idx_100")));
});

test("server-health: detects duplicate threads & inactive channels, reports to #bot-log without deleting anything", async () => {
  const dups = detectDuplicateThreads([
    { id: "1", parent_id: "1351882142078079017", name: "2027 Season 1 · Guía Road W1" },
    { id: "2", parent_id: "1351882142078079017", name: "2027 Season 1 - Guia Road W1!" },
    { id: "3", parent_id: "1351882142078079017", name: "Otro tema distinto" },
  ]);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].count, 2);

  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.endsWith("/channels")) {
      return { ok: true, status: 200, data: [{ id: "c1", type: 0, name: "off-topic", last_message_id: null }] };
    }
    if (method === "GET" && route.endsWith("/threads/active")) {
      return {
        ok: true,
        status: 200,
        data: {
          threads: [
            { id: "t1", parent_id: "1351882142078079017", name: "Radar · BoP 2027" },
            { id: "t2", parent_id: "1351882142078079017", name: "Radar - BoP 2027" },
          ],
        },
      };
    }
    if (method === "PUT") return { ok: true, status: 204, data: null };
    return { ok: true, status: 200, data: { id: "m_" + calls.length } };
  };

  const res = await runServerHealthAudit({ env: {}, api, store, now: new Date("2026-12-13T21:30:00Z") });
  assert.equal(res.ok, true);
  assert.equal(res.skipped, false);
  assert.equal(res.duplicateThreads.length, 1);
  assert.equal(res.botLogStatus, 200);
  // Zero DELETE calls ever!
  assert.equal(calls.filter((c) => c.method === "DELETE").length, 0);

  // Cooldown prevents repeat within 24h
  const res2 = await runServerHealthAudit({ env: {}, api, store, now: new Date("2026-12-13T22:30:00Z") });
  assert.equal(res2.skipped, true);
  assert.equal(res2.reason, "cooldown");
});
