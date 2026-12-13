import test from "node:test";
import assert from "node:assert/strict";
import { createMemberEngagement, runOfflineDryRun } from "../member-engagement.mjs";
import { createAssistant, createMemoryStore, ASSISTANT_COMMANDS } from "../../scripts/discord-assistant.mjs";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";

const BOT_ID = "1581452035994292278";

test("member engagement: greets new join via DM, falls back to channel on closed DM, respects cooldowns", async () => {
  let tNow = Date.parse("2026-12-13T14:00:00Z");
  const calls = [];
  const fakeApi = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") {
      return { ok: true, status: 200, data: { id: "dm-" + body.recipient_id } };
    }
    if (route === "/channels/dm-200000000000000002/messages") {
      return { ok: false, status: 403, code: 50007 }; // closed DM
    }
    return { ok: true, status: 200, data: { id: "msg-" + calls.length } };
  };

  const eng = createMemberEngagement({
    env: {
      DISCORD_ENGAGE_ENABLED: "1",
      DISCORD_ENGAGE_WELCOME_DM: "1",
      DISCORD_ENGAGE_FALLBACK_CHANNEL_ID: "100000000000000004",
      DISCORD_ENGAGE_USER_COOLDOWN_MINUTES: "1440",
      DISCORD_ENGAGE_CHANNEL_COOLDOWN_MINUTES: "180",
      DISCORD_ENGAGE_LANG: "auto",
      PUBLIC_SITE_ORIGIN: "https://muntru.me",
    },
    api: fakeApi,
    now: () => tNow,
    log: () => {},
  });

  // Bot joins are ignored
  const botJoin = await eng.onGuildMemberAdd({ user: { id: "999999999999999999", bot: true } });
  assert.equal(botJoin.action, "skip");
  assert.equal(botJoin.reason, "bot_or_invalid");

  // Human join -> DM succeeds
  const r1 = await eng.onGuildMemberAdd({ user: { id: "200000000000000001", global_name: "Carlos" } });
  assert.equal(r1.action, "sent");
  assert.equal(r1.delivery, "dm");
  assert.equal(r1.lang, "es");
  assert.match(r1.content, /muntru\.me/);

  // Same user re-joins within cooldown -> skipped
  const r1Dup = await eng.onGuildMemberAdd({ user: { id: "200000000000000001", global_name: "Carlos" } });
  assert.equal(r1Dup.action, "skip");
  assert.equal(r1Dup.reason, "user_cooldown");

  // Human join with closed DM (EN locale) -> falls back to channel
  const r2 = await eng.onGuildMemberAdd({ user: { id: "200000000000000002", global_name: "Alex", locale: "en-US" } });
  assert.equal(r2.action, "sent");
  assert.equal(r2.delivery, "channel_fallback");
  assert.equal(r2.channelId, "100000000000000004");
  assert.equal(r2.lang, "en");

  // Another closed-DM join right after -> skipped by channel cooldown
  const r3 = await eng.onGuildMemberAdd({ user: { id: "200000000000000002", global_name: "Alex" } });
  assert.equal(r3.action, "skip");
  assert.equal(r3.reason, "user_cooldown");

  const r4 = await eng.onGuildMemberAdd({ user: { id: "200000000000000003", global_name: "Luis" } });
  assert.equal(r4.action, "sent");
  assert.equal(r4.delivery, "dm");
});

test("member engagement: tracks active members in opted-in channels with strict cooldowns and dry-run", async () => {
  const tNow = Date.parse("2026-12-13T15:00:00Z");
  const posts = [];
  const fakeApi = async (method, route, body) => {
    if (method === "POST") posts.push({ route, body });
    return { ok: true, status: 200, data: { id: "ok" } };
  };

  const eng = createMemberEngagement({
    env: {
      DISCORD_ENGAGE_ACTIVE_CHANNELS: "100000000000000010",
      DISCORD_ENGAGE_ACTIVE_MIN_MESSAGES: "2",
      DISCORD_ENGAGE_USER_COOLDOWN_MINUTES: "1440",
      DISCORD_ENGAGE_CHANNEL_COOLDOWN_MINUTES: "180",
      DISCORD_ENGAGE_LANG: "auto",
    },
    api: fakeApi,
    now: () => tNow,
    log: () => {},
  });

  // Unlisted channel -> skipped
  const ignored = await eng.onMemberMessage({ id: "m0", guild_id: "g1", channel_id: "100000000000000099", author: { id: "200000000000000005" }, content: "hello" }, BOT_ID);
  assert.equal(ignored.reason, "channel_not_enabled");

  // First message -> tracked only
  const t1 = await eng.onMemberMessage({ id: "m1", guild_id: "g1", channel_id: "100000000000000010", author: { id: "200000000000000005", global_name: "Marta" }, content: "Anyone testing setups tonight?" }, BOT_ID);
  assert.equal(t1.action, "track");
  assert.equal(posts.length, 0);

  // Second message -> triggers EN check-in
  const t2 = await eng.onMemberMessage({ id: "m2", guild_id: "g1", channel_id: "100000000000000010", author: { id: "200000000000000005", global_name: "Marta" }, content: "Need fuel numbers for the race" }, BOT_ID);
  assert.equal(t2.action, "sent");
  assert.equal(t2.kind, "active");
  assert.equal(t2.lang, "en");
  assert.equal(posts.length, 1);

  // Another user in same channel right away -> blocked by channel cooldown
  await eng.onMemberMessage({ id: "m3", guild_id: "g1", channel_id: "100000000000000010", author: { id: "200000000000000006", global_name: "Pau" }, content: "Hola" }, BOT_ID);
  const t4 = await eng.onMemberMessage({ id: "m4", guild_id: "g1", channel_id: "100000000000000010", author: { id: "200000000000000006", global_name: "Pau" }, content: "¿Corremos hoy?" }, BOT_ID);
  assert.equal(t4.action, "skip");
  assert.equal(t4.reason, "channel_cooldown");

  // Offline dry-run never posts
  const demo = await runOfflineDryRun();
  assert.equal(demo.postedCount, 0);
  assert.equal(demo.results.filter((r) => r.action === "dry_run").length, 2);
});

test("slash commands /probar, /estado, /rapido, /salud and /ayuda work minimalist without link previews in DM and server (ES/EN)", async () => {
  const names = ALL_COMMANDS.map((c) => c.name);
  assert.ok(names.includes("probar") && names.includes("estado") && names.includes("rapido") && names.includes("salud") && names.includes("ayuda"));
  for (const name of ["probar", "estado", "rapido", "salud", "ayuda"]) {
    const cmd = ASSISTANT_COMMANDS.find((c) => c.name === name);
    assert.equal(cmd.dm_permission, true);
    assert.deepEqual(cmd.contexts, [0, 1, 2]);
  }

  const asst = createAssistant({
    env: { PUBLIC_SITE_ORIGIN: "https://muntru.me", PUBLIC_BOT_ORIGIN: "https://bot.muntru.me" },
    store: createMemoryStore(),
    fetchImpl: async () => ({ ok: false, status: 404 }),
  });

  // /probar in DM (ES) — minimalist plain text, <url>, SUPPRESS_EMBEDS
  const dmTest = await asst.handle({
    type: 2,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { name: "probar", options: [{ name: "mensaje", value: "hola boxes" }] },
  });
  assert.equal(dmTest.response.data.flags, 4);
  assert.match(dmTest.response.data.content, /DM/);
  assert.match(dmTest.response.data.content, /hola boxes/);
  assert.match(dmTest.response.data.content, /<https:\/\/bot\.muntru\.me>/);

  // /estado in server channel (EN)
  const guildStatus = await asst.handle({
    type: 2,
    guild_id: "1188239582865661992",
    locale: "en-US",
    member: { user: { id: "200000000000000011", global_name: "Alex" } },
    data: { name: "estado", options: [] },
  });
  assert.equal(guildStatus.response.data.flags, 4);
  assert.match(guildStatus.response.data.content, /server/);
  assert.match(guildStatus.response.data.content, /0 D1/);
  assert.match(guildStatus.response.data.content, /<https:\/\/bot\.muntru\.me>/);

  // /rapido (all + single target) — zero bare URLs
  const quickAll = await asst.handle({
    type: 2,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { name: "rapido", options: [] },
  });
  assert.equal(quickAll.response.data.flags, 4);
  assert.match(quickAll.response.data.content, /<https:\/\/muntru\.me\/setups\/>/);
  assert.match(quickAll.response.data.content, /<https:\/\/skins\.muntru\.me>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(quickAll.response.data.content));

  const quickBot = await asst.handle({
    type: 2,
    locale: "en-US",
    user: { id: "200000000000000011", global_name: "Alex" },
    data: { name: "rapido", options: [{ name: "destino", value: "bot" }] },
  });
  assert.match(quickBot.response.data.content, /<https:\/\/bot\.muntru\.me>/);

  // /salud in EN
  const health = await asst.handle({
    type: 2,
    locale: "en-US",
    user: { id: "200000000000000011", global_name: "Alex" },
    data: { name: "salud", options: [] },
  });
  assert.equal(health.response.data.flags, 4);
  assert.match(health.response.data.content, /<https:\/\/bot\.muntru\.me\/health>/);

  // Direct DM "test", "quick", "health" and guild @mention "estado"
  const dmMsg = await asst.handleMessage({ id: "dm1", author: { id: "200000000000000011", global_name: "Alex", bot: false }, content: "test" }, BOT_ID);
  assert.equal(dmMsg.flags, 4);
  assert.match(dmMsg.content, /DM/);

  const dmQuick = await asst.handleMessage({ id: "dm2", author: { id: "200000000000000011", global_name: "Alex", bot: false }, content: "quick" }, BOT_ID);
  assert.equal(dmQuick.flags, 4);
  assert.match(dmQuick.content, /<https:\/\/muntru\.me\/calendar\/>/);

  const mentionMsg = await asst.handleMessage({ id: "gmsg1", guild_id: "1188239582865661992", author: { id: "200000000000000010", global_name: "Alberto", bot: false }, mentions: [{ id: BOT_ID }], content: "<@" + BOT_ID + "> estado" }, BOT_ID);
  assert.equal(mentionMsg.flags, 4);
  assert.match(mentionMsg.content, /servidor/);
});
