import test from "node:test";
import assert from "node:assert/strict";
import { planEmojiSync, SIMRACING_EMOJI_PACK } from "../../scripts/discord-emojis-sync.mjs";
import { evaluateMessageAutomod, classifyGeneralMessage } from "../../workers/muntru-bot/automod.mjs";

const RACES_CH = "1374758830977712148";
const RESULT_BOT_IDS = ["1374759229096722495"];

test("planEmojiSync is idempotent and skips already-existing emojis", () => {
  const plan = planEmojiSync(["mmt_gt3", "MMT_P1", "other_emoji"], SIMRACING_EMOJI_PACK);
  assert.deepEqual(plan.skipped, ["mmt_gt3", "mmt_p1"]);
  assert.equal(plan.toCreate.length, SIMRACING_EMOJI_PACK.length - 2);
  assert.ok(!plan.toCreate.some((e) => e.name === "mmt_gt3"));
});

test("evaluateMessageAutomod exempts #races and iRacePlan RESULT_BOT_IDS", () => {
  const botRes = evaluateMessageAutomod(
    { author: { id: RESULT_BOT_IDS[0] }, channel_id: "1188239583478022167", content: "https://evil.example.com" },
    { racesChannelId: RACES_CH, resultBotIds: RESULT_BOT_IDS },
  );
  assert.equal(botRes.flagged, false);
  assert.equal(botRes.exempt, "result_bot");

  const raceRes = evaluateMessageAutomod(
    { author: { id: "999" }, channel_id: RACES_CH, content: "CHECK THIS OUT https://evil.example.com" },
    { racesChannelId: RACES_CH, resultBotIds: RESULT_BOT_IDS },
  );
  assert.equal(raceRes.flagged, false);
  assert.equal(raceRes.exempt, "races_channel");
});

test("evaluateMessageAutomod allows whitelisted simracing domains", () => {
  const res = evaluateMessageAutomod(
    {
      author: { id: "123" },
      channel_id: "1188239583478022167",
      content: "Setup in https://muntru.me and https://garage61.net plus https://iraceplan.com and https://youtu.be/abc",
    },
    { racesChannelId: RACES_CH, resultBotIds: RESULT_BOT_IDS },
  );
  assert.equal(res.flagged, false);
  assert.equal(res.action, "allow");
});

test("evaluateMessageAutomod flags phishing links, mentions, caps and spam", () => {
  const linkRes = evaluateMessageAutomod(
    { author: { id: "123" }, channel_id: "1188239583478022167", content: "Free nitro https://phish-discord.example" },
    { racesChannelId: RACES_CH, resultBotIds: RESULT_BOT_IDS },
  );
  assert.equal(linkRes.flagged, true);
  assert.ok(linkRes.reasons.includes("untrusted_link"));
  assert.equal(linkRes.action, "delete_and_log");

  const mentionRes = evaluateMessageAutomod(
    { author: { id: "123" }, channel_id: "1188239583478022167", content: "hi", mentions: [1, 2, 3, 4, 5] },
    { racesChannelId: RACES_CH, resultBotIds: RESULT_BOT_IDS },
  );
  assert.equal(mentionRes.flagged, true);
  assert.ok(mentionRes.reasons.includes("excessive_mentions"));

  const capsRes = evaluateMessageAutomod(
    { author: { id: "123" }, channel_id: "1188239583478022167", content: "ESTO ES UN MENSAJE EN MAYUSCULAS" },
    { racesChannelId: RACES_CH, resultBotIds: RESULT_BOT_IDS },
  );
  assert.equal(capsRes.flagged, true);
  assert.ok(capsRes.reasons.includes("excessive_caps"));
});

test("classifyGeneralMessage routes useful messages without deleting", () => {
  assert.equal(classifyGeneralMessage("Alguien tiene setup .sto para Spa?")?.category, "setups");
  assert.equal(classifyGeneralMessage("Subí la telemetría y hotlap a https://youtu.be/xyz")?.category, "telemetry");
  assert.equal(classifyGeneralMessage("Voy a poner protesta por el incidente")?.category, "races");
  assert.equal(classifyGeneralMessage("Se me desconecta el volante y pierdo FFB")?.category, "support");
  assert.equal(classifyGeneralMessage("Buenas tardes a todos"), null);
});
