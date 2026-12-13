import test from "node:test";
import assert from "node:assert/strict";
import { VOICE_CHANNELS, VOICE_CHANNEL_NAMES, INTRO_ENV_KEYS, buildIntroMessage, sendControlledIntro } from "../../workers/muntru-bot/voice-and-intro.mjs";

test("VOICE_CHANNELS: exact 6 canonical voice rooms in ES/EN", () => {
  assert.deepEqual(VOICE_CHANNEL_NAMES, [
    "Paddock Lounge",
    "Training Room",
    "Race Room",
    "Pit Wall 1",
    "Pit Wall 2",
    "Pit Lane AFK",
  ]);
  assert.equal(VOICE_CHANNELS.length, 6);
  assert.equal(INTRO_ENV_KEYS.length, 2);
});

test("controlled intro: dry-run by default, restricted to explicit channel IDs, minimalist <url> & flags=4", async () => {
  const posts = [];
  const fakeApi = async (method, route, body) => {
    posts.push({ method, route, body });
    return { ok: true, status: 200 };
  };

  // No configured channels -> does nothing
  const empty = await sendControlledIntro({ env: {}, api: fakeApi });
  assert.equal(empty.reason, "no_channels_configured");
  assert.equal(posts.length, 0);

  // Configured channel, default dry-run -> never posts
  const dry = await sendControlledIntro({ env: { DISCORD_INTRO_CHANNEL_IDS: "1188239583478022167" }, api: fakeApi });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.results[0].action, "dry_run");
  assert.equal(posts.length, 0);
  assert.match(dry.content, /Paddock Lounge/);
  assert.match(dry.content, /Pit Lane AFK/);
  assert.match(dry.content, /<https:\/\/bot\.muntru\.me>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(dry.content), "no bare URLs allowed");

  // Explicit live mode (DISCORD_INTRO_DRY_RUN="0") -> posts with flags: 4 and allowed_mentions: { parse: [] }
  const live = await sendControlledIntro({
    env: { DISCORD_INTRO_CHANNEL_IDS: "1188239583478022167, bad-id", DISCORD_INTRO_DRY_RUN: "0" },
    api: fakeApi,
    lang: "en",
  });
  assert.equal(live.dryRun, false);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.flags, 4);
  assert.deepEqual(posts[0].body.allowed_mentions, { parse: [] });
  assert.match(buildIntroMessage({ lang: "en" }), /Training Room/);
});
