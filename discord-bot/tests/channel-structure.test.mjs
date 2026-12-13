import test from "node:test";
import assert from "node:assert/strict";
import { CHANNEL_STRUCTURE, CHANNEL_ENV_KEYS, formatChannelGuide } from "../channel-structure.mjs";
import { createAssistant, createMemoryStore, ASSISTANT_COMMANDS } from "../../scripts/discord-assistant.mjs";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";

test("channel structure: 9 clean sections in ES/EN with no bare URLs and configurable IDs", () => {
  assert.equal(CHANNEL_STRUCTURE.length, 9);
  assert.equal(CHANNEL_ENV_KEYS.length, 9);

  const esGuide = formatChannelGuide({
    env: { DISCORD_CH_PADDOCK_GENERAL: "1188239583478022167", DISCORD_CH_FIXED_SETUPS: "1218987338600939590" },
    lang: "es",
    origin: "https://muntru.me",
    botUrl: "https://bot.muntru.me",
  });
  assert.match(esGuide, /<#1188239583478022167>/);
  assert.match(esGuide, /<#1218987338600939590>/);
  assert.match(esGuide, /<https:\/\/skins\.muntru\.me>/);
  assert.match(esGuide, /<https:\/\/bot\.muntru\.me>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(esGuide), "no bare URLs allowed in ES guide");
  assert.ok(!/hymo/i.test(esGuide), "must not mention external brands");

  const enGuide = formatChannelGuide({ env: {}, lang: "en" });
  assert.match(enGuide, /Pit Entry/);
  assert.match(enGuide, /Endurance & Stints/);
  assert.match(enGuide, /Bot & Support/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(enGuide), "no bare URLs allowed in EN guide");
});

test("slash command /canales (/channels) and DM trigger work minimalist with flags=4 and <url>", async () => {
  assert.ok(ALL_COMMANDS.some((c) => c.name === "canales"));
  const cmd = ASSISTANT_COMMANDS.find((c) => c.name === "canales");
  assert.equal(cmd.dm_permission, true);
  assert.deepEqual(cmd.contexts, [0, 1, 2]);
  assert.equal(cmd.name_localizations["en-US"], "channels");

  const asst = createAssistant({
    env: {
      PUBLIC_SITE_ORIGIN: "https://muntru.me",
      PUBLIC_BOT_ORIGIN: "https://bot.muntru.me",
      DISCORD_CH_BOT_SUPPORT: "1581462692743356499",
    },
    store: createMemoryStore(),
    fetchImpl: async () => ({ ok: false, status: 404 }),
  });

  const esOut = await asst.handle({
    type: 2,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { name: "canales", options: [] },
  });
  assert.equal(esOut.response.data.flags, 4);
  assert.match(esOut.response.data.content, /<#1581462692743356499>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(esOut.response.data.content));

  const dmEn = await asst.handleMessage(
    { id: "dm-ch-1", author: { id: "200000000000000011", global_name: "Alex", bot: false }, content: "channels" },
    "1581452035994292278",
  );
  assert.equal(dmEn.flags, 4);
  assert.match(dmEn.content, /Server Channels/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(dmEn.content));
});
