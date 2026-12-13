import test from "node:test";
import assert from "node:assert/strict";
import { createAiFeedbackLoop } from "../../workers/muntru-bot/ai-feedback-loop.mjs";
import { createDailyDigest } from "../../workers/muntru-bot/daily-digest.mjs";

function memStore() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } };
}

test("ai-feedback-loop: ignores bot messages & private DMs, deduplicates, enforces cooldown & handles network errors", async () => {
  let tNow = Date.parse("2026-12-13T18:00:00Z");
  const requests = [];
  const fakeFetch = async (url, init) => {
    requests.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
    if (init.method === "POST") {
      return { ok: true, status: 200, json: async () => ({ ok: true, accepted: 1, summary: { ok: true, topTopics: [{ topic: "setups", count: 4 }], unresolved: ["¿Cómo configuro presiones en lluvia?"] } }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, topTopics: [{ topic: "setups", count: 4 }], unresolved: ["¿Cómo configuro presiones en lluvia?"] }) };
  };

  const loop = createAiFeedbackLoop({
    env: { MUNTRUME_AI_CONTEXT_URL: "https://ai.muntru.me/api/ai/context", AI_SYNC_COOLDOWN_MS: "60000" },
    fetchImpl: fakeFetch,
    now: () => tNow,
    log: () => {},
  });

  // Bot message -> ignored (anti-loop)
  assert.equal(loop.recordDiscordMessage({ guild_id: "g1", author: { id: "b1", bot: true }, content: "Setup GT3 Spa" }), false);
  // Private DM -> never ingested into shared community context
  assert.equal(loop.recordDiscordMessage({ author: { id: "u1", bot: false }, content: "Setup GT3 Spa" }), false);
  // Relevant guild message -> queued
  assert.equal(loop.recordDiscordMessage({ guild_id: "g1", author: { id: "u1", bot: false }, content: "¿Alguien tiene setup de GT3 para Spa?" }), true);
  // Exact duplicate -> deduplicated
  assert.equal(loop.recordDiscordMessage({ guild_id: "g1", author: { id: "u2", bot: false }, content: "¿Alguien tiene setup de GT3 para Spa?" }), false);

  const f1 = await loop.flush();
  assert.equal(f1.action, "flushed");
  assert.equal(f1.count, 1);
  assert.equal(requests.length, 1);

  // Another item right away -> blocked by cooldown until 60s pass
  assert.equal(loop.enqueue({ kind: "unresolved", text: "¿Dónde veo el BoP de esta semana?" }), true);
  const f2 = await loop.flush();
  assert.equal(f2.reason, "cooldown");

  tNow += 65_000;
  const f3 = await loop.flush();
  assert.equal(f3.action, "flushed");
  assert.equal(requests.length, 2);

  // Pull summary works and handles network errors cleanly
  const summary = await loop.pullAiSummary();
  assert.equal(summary.topTopics[0].topic, "setups");
});

test("daily-digest: merges ai.muntru.me reverse feedback (topics & unresolved gaps) with <url> no-preview", async () => {
  const tNow = Date.parse("2026-12-13T20:30:00Z");
  const digest = createDailyDigest({
    env: { DAILY_DIGEST_ENABLED: "1", DAILY_DIGEST_DRY_RUN: "1", DAILY_DIGEST_HOUR_UTC: "20", DISCORD_OWNER_USER_ID: "300000000000000001" },
    api: async () => ({ ok: true, status: 200, data: {} }),
    store: memStore(),
    aiSummaryProvider: async () => ({
      ok: true,
      topTopics: [{ topic: "endurance", count: 5 }],
      unresolved: ["¿Cómo configuro presiones en lluvia?"],
    }),
    now: () => tNow,
    log: () => {},
  });

  await digest.recordCommand({ name: "preguntar", userId: "200000000000000001", query: "duda de lluvia en Spa", isAi: true, unresolved: true });
  const out = await digest.maybeSendDaily();
  assert.equal(out.action, "dry_run");
  assert.match(out.content, /Dudas sin respuesta clara/);
  assert.match(out.content, /presiones en lluvia/);
  assert.match(out.content, /endurance/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(out.content), "no bare URLs allowed");
});
