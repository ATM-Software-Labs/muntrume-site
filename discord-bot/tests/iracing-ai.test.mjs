import test from "node:test";
import assert from "node:assert/strict";
import { parseMuntrumeAiSse, askMuntrumeAi, createIracingFeed } from "../iracing-feed.mjs";
import { createAssistant, createMemoryStore, ASSISTANT_COMMANDS } from "../../scripts/discord-assistant.mjs";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";

test("Muntrume AI SSE parser strips <think>, wraps URLs in <...> and handles offline fallback", async () => {
  const parsed = parseMuntrumeAiSse(
    'data: {"token":"<think>internal reasoning</think>Revisa https://muntru.me/setups/ para GT3."}\n\ndata: {"meta":{"provider":"workers-ai","model":"llama-4"}}\n\n'
  );
  assert.equal(parsed.text, "Revisa https://muntru.me/setups/ para GT3.");
  assert.equal(parsed.provider, "workers-ai");

  const ans = await askMuntrumeAi({
    question: "Base GT3",
    env: { MUNTRUME_AI_ENDPOINT: "https://ai.muntru.me/api/ai" },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => 'data: {"token":"Mira https://muntru.me/setups/ y ajusta presiones."}\n\n',
    }),
  });
  assert.ok(ans);
  assert.match(ans.text, /<https:\/\/muntru\.me\/setups\/>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(ans.text));

  const offline = await askMuntrumeAi({
    question: "Base GT3",
    env: { MUNTRUME_AI_ENDPOINT: "https://ai.muntru.me/api/ai" },
    fetchImpl: async () => { throw new Error("network down"); },
  });
  assert.equal(offline, null);
});

test("iRacing public status & X feed: caches in memory (0 D1), wraps URLs in <...>", async () => {
  let fetches = 0;
  let tNow = Date.parse("2026-12-13T16:00:00Z");
  const feed = createIracingFeed({
    env: { IRACING_FEED_TTL_SECONDS: "300" },
    now: () => tNow,
    fetchImpl: async () => {
      fetches++;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: { indicator: "none", description: "All Systems Operational" },
          incidents: [],
          scheduled_maintenances: [{ name: "Patch 2027S1", scheduled_for: "2026-12-15T13:00:00Z" }],
        }),
      };
    },
  });

  const es1 = await feed.formatSummary({ lang: "es" });
  const es2 = await feed.formatSummary({ lang: "es" });
  assert.equal(fetches, 1, "second call within TTL must hit memory cache");
  assert.match(es1, /All Systems Operational/);
  assert.match(es1, /Patch 2027S1/);
  assert.match(es1, /<https:\/\/status\.iracing\.com>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(es1));
  assert.equal(es1, es2);
});

test("global slash commands /preguntar, /iracing and /setups work in DM & server with flags=4 and <url>", async () => {
  const names = ALL_COMMANDS.map((c) => c.name);
  for (const n of ["consejo", "preguntar", "iracing", "setups", "estado"]) {
    assert.ok(names.includes(n), "missing command " + n);
    const cmd = ASSISTANT_COMMANDS.find((c) => c.name === n);
    assert.equal(cmd.dm_permission, true);
    assert.deepEqual(cmd.contexts, [0, 1, 2]);
  }

  const fakeFetch = async (url) => {
    const u = String(url);
    if (u.includes("ai.muntru.me/api/ai")) {
      return { ok: true, status: 200, text: async () => 'data: {"token":"Usa la base de https://muntru.me/setups/ y controla el lift & coast."}\n\n' };
    }
    if (u.includes("status.iracing.com")) {
      return { ok: true, status: 200, json: async () => ({ status: { indicator: "none", description: "All Systems Operational" }, incidents: [], scheduled_maintenances: [] }) };
    }
    return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
  };

  const asst = createAssistant({
    env: { PUBLIC_SITE_ORIGIN: "https://muntru.me", MUNTRUME_AI_ENDPOINT: "https://ai.muntru.me/api/ai" },
    store: createMemoryStore(),
    fetchImpl: fakeFetch,
  });

  // /preguntar (deferred -> Muntrume AI)
  const askOut = await asst.handle({
    type: 2,
    token: "tok",
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { name: "preguntar", options: [{ name: "consulta", value: "¿Cómo ahorro fuel en Spa?" }] },
  });
  assert.equal(askOut.response.type, 5);
  let patched = null;
  await askOut.after(async (_m, _r, body) => { patched = body; return { ok: true }; });
  assert.equal(patched.flags, 4);
  assert.match(patched.content, /<https:\/\/muntru\.me\/setups\/>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(patched.content));

  // /iracing (deferred -> public status)
  const irOut = await asst.handle({
    type: 2,
    token: "tok",
    locale: "en-US",
    user: { id: "200000000000000011", global_name: "Alex" },
    data: { name: "iracing", options: [] },
  });
  assert.equal(irOut.response.type, 5);
  let irPatch = null;
  await irOut.after(async (_m, _r, body) => { irPatch = body; return { ok: true }; });
  assert.equal(irPatch.flags, 4);
  assert.match(irPatch.content, /All Systems Operational/);
  assert.match(irPatch.content, /<https:\/\/status\.iracing\.com>/);

  // /setups (instant minimalist)
  const stOut = await asst.handle({
    type: 2,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { name: "setups", options: [] },
  });
  assert.equal(stOut.response.data.flags, 4);
  assert.match(stOut.response.data.content, /<https:\/\/muntru\.me\/setups\/>/);
});
