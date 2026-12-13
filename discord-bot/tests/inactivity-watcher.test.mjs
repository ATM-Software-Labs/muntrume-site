import test from "node:test";
import assert from "node:assert/strict";
import {
  createInactivityWatcher,
  parseChannelSpec,
  pickChannelCategory,
  detectMessageLang,
  formatIdleMessage,
  IDLE_CATEGORIES,
  runOfflineDryRun,
} from "../inactivity-watcher.mjs";

const BOT_ID = "1581452035994292278";

test("parseChannelSpec: parses IDs, optional topics, deduplicates and ignores invalid entries", () => {
  const parsed = parseChannelSpec("100000000000000001:setups, 100000000000000002, bad-id, 100000000000000001:general; 100000000000000003:designs-and-liveries");
  assert.deepEqual(parsed, [
    { channelId: "100000000000000001", category: "setups" },
    { channelId: "100000000000000002", category: null },
    { channelId: "100000000000000003", category: "designs" },
  ]);
});

test("pickChannelCategory: maps real Discord channel names to expected categories", () => {
  assert.equal(pickChannelCategory("car-setup"), "setups");
  assert.equal(pickChannelCategory("designs-and-liveries"), "designs");
  assert.equal(pickChannelCategory("race-strategies"), "races");
  assert.equal(pickChannelCategory("races"), "races");
  assert.equal(pickChannelCategory("help"), "help");
  assert.equal(pickChannelCategory("streams-and-videos"), "clips");
  assert.equal(pickChannelCategory("general-chat"), "general");
});

test("detectMessageLang: detects ES and EN naturally with fallback", () => {
  assert.equal(detectMessageLang("¿Alguien tiene setup para esta semana?", "en"), "es");
  assert.equal(detectMessageLang("Anyone running the endurance race tonight?", "es"), "en");
  assert.equal(detectMessageLang("12345", "en"), "en");
  assert.equal(detectMessageLang("", "es"), "es");
});

test("formatIdleMessage: returns ES/EN variants for all categories pointing to Muntrume resources", () => {
  for (const cat of IDLE_CATEGORIES) {
    for (const lang of ["es", "en"]) {
      const m1 = formatIdleMessage(cat, lang, 0, "https://muntru.me");
      const m2 = formatIdleMessage(cat, lang, 1, "https://muntru.me");
      const m3 = formatIdleMessage(cat, lang, 2, "https://muntru.me");
      assert.ok(m1.length > 20 && m2.length > 20 && m3.length > 20);
      assert.notEqual(m1, m2);
      assert.notEqual(m2, m3);
      assert.ok(!/hymo/i.test(m1 + m2 + m3), "must never mention external brands");
      assert.ok(/<https:\/\/[^>\s]+>/.test(m1) && /<https:\/\/[^>\s]+>/.test(m2) && /<https:\/\/[^>\s]+>/.test(m3), "URLs must be wrapped in <...> to suppress Discord previews");
      assert.ok(!/(^|[\s(])https?:\/\//.test(m1 + "\n" + m2 + "\n" + m3), "no bare URLs allowed");
    }
  }
});

test("inactivity watcher: replies when stale, blocks anti-loop (bot/webhook), enforces cooldown and rotates variants", async () => {
  let currentNow = Date.parse("2026-12-13T12:00:00Z");
  const posts = [];
  let history = [
    { id: "1", author: { id: "200000000000000001", bot: false }, content: "¿Alguien tiene setup para Spa?", timestamp: "2026-12-13T08:00:00Z" },
  ];
  const fakeApi = async (method, route, body) => {
    if (method === "POST") {
      posts.push({ route, body });
      return { ok: true, status: 200, data: { id: "bot-msg-" + posts.length } };
    }
    if (route.includes("/messages")) return { ok: true, status: 200, data: history };
    if (route.startsWith("/channels/")) return { ok: true, status: 200, data: { id: "100000000000000010", name: "car-setup" } };
    return { ok: true, status: 200, data: { id: BOT_ID } };
  };

  const watcher = createInactivityWatcher({
    env: {
      DISCORD_IDLE_CHANNELS: "100000000000000010",
      DISCORD_IDLE_AFTER_MINUTES: "120",
      DISCORD_IDLE_COOLDOWN_MINUTES: "360",
      DISCORD_IDLE_LANG: "auto",
    },
    api: fakeApi,
    botId: BOT_ID,
    now: () => currentNow,
    log: () => {},
  });

  // 1. Stale human message -> sends variant 1 in ES with allowed_mentions disabled
  const r1 = await watcher.tick();
  assert.equal(r1[0].action, "sent");
  assert.equal(r1[0].category, "setups");
  assert.equal(r1[0].lang, "es");
  assert.equal(r1[0].variant, 1);
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].body.allowed_mentions, { parse: [] });

  // 2. Immediate re-check -> skipped by cooldown
  const r2 = await watcher.tick();
  assert.equal(r2[0].action, "skip");
  assert.equal(r2[0].reason, "cooldown");
  assert.equal(posts.length, 1);

  // 3. Advance past cooldown, but last message is now the bot itself -> anti-loop skip
  currentNow += 400 * 60_000;
  history = [
    { id: "2", author: { id: BOT_ID, bot: true }, content: posts[0].body.content, timestamp: "2026-12-13T12:00:00Z" },
    ...history,
  ];
  const r3 = await watcher.tick();
  assert.equal(r3[0].action, "skip");
  assert.equal(r3[0].reason, "last_is_bot");
  assert.equal(posts.length, 1);

  // 4. New human message in EN, still fresh -> skipped as active
  history = [
    { id: "3", author: { id: "200000000000000002", bot: false }, content: "Anyone testing tire pressures for tonight?", timestamp: new Date(currentNow - 20 * 60_000).toISOString() },
    ...history,
  ];
  const r4 = await watcher.tick();
  assert.equal(r4[0].action, "skip");
  assert.equal(r4[0].reason, "active");

  // 5. Advance 3 hours -> sends variant 2 in EN
  currentNow += 180 * 60_000;
  const r5 = await watcher.tick();
  assert.equal(r5[0].action, "sent");
  assert.equal(r5[0].lang, "en");
  assert.equal(r5[0].variant, 2);
  assert.equal(posts.length, 2);
  assert.notEqual(posts[0].body.content, posts[1].body.content);
});

test("inactivity watcher: restart-safe cooldown detects recent bot message in history and dry-run never posts", async () => {
  const tNow = Date.parse("2026-12-13T12:00:00Z");
  const posts = [];
  const fakeApi = async (method, route) => {
    if (method === "POST") { posts.push(route); return { ok: true, status: 200, data: {} }; }
    return {
      ok: true,
      status: 200,
      data: [
        { id: "h1", author: { id: "200000000000000005", bot: false }, content: "Hola equipo", timestamp: "2026-12-13T08:00:00Z" },
        { id: "b1", author: { id: BOT_ID, bot: true }, content: "Previous bot nudge", timestamp: "2026-12-13T07:00:00Z" },
      ],
    };
  };

  const watcher = createInactivityWatcher({
    env: {
      DISCORD_IDLE_CHANNELS: "100000000000000020:general",
      DISCORD_IDLE_AFTER_MINUTES: "120",
      DISCORD_IDLE_COOLDOWN_MINUTES: "720",
    },
    api: fakeApi,
    botId: BOT_ID,
    now: () => tNow,
    log: () => {},
  });
  const res = await watcher.tick();
  assert.equal(res[0].action, "skip");
  assert.equal(res[0].reason, "recent_bot_message");
  assert.equal(posts.length, 0);

  const demo = await runOfflineDryRun();
  assert.equal(demo.postedCount, 0);
  assert.equal(demo.results.filter((r) => r.action === "dry_run").length, 2);
  assert.equal(demo.results.filter((r) => r.reason === "last_is_bot").length, 1);
  assert.equal(demo.results.filter((r) => r.reason === "active").length, 1);
});
