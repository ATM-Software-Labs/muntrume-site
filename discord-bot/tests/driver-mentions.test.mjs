import test from "node:test";
import assert from "node:assert/strict";
import {
  findDriverEntry,
  resolveDriverMention,
  formatRaceMentions,
  shouldPostFeedsStatus,
} from "../../workers/muntru-bot/driver-mentions.mjs";

const TEST_MAP = [
  {
    iracingName: "Alberto Trujillo",
    aliases: ["Alberto Trujillo II", "jostrume_16"],
    displayName: "Alberto Trujillo",
    discordUserId: "1056428300588818432",
  },
  {
    iracingName: "Mateo Berbis",
    aliases: ["materbis", "materbis '-'"],
    displayName: "Mateo Berbis",
    discordUserId: "123456789012345678",
  },
];

test("findDriverEntry matches iRacing names and aliases including materbis", () => {
  assert.equal(findDriverEntry("Mateo Berbis", TEST_MAP)?.displayName, "Mateo Berbis");
  assert.equal(findDriverEntry("materbis '-'", TEST_MAP)?.displayName, "Mateo Berbis");
  assert.equal(findDriverEntry("jostrume_16", TEST_MAP)?.displayName, "Alberto Trujillo");
  assert.equal(findDriverEntry("Unknown Driver", TEST_MAP), null);
});

test("resolveDriverMention emits <@id> when configured and plain name when empty", () => {
  assert.equal(resolveDriverMention("Mateo Berbis", TEST_MAP), "<@123456789012345678>");
  const noIdMap = [{ iracingName: "Mateo Berbis", aliases: [], displayName: "Mateo Berbis", discordUserId: "" }];
  assert.equal(resolveDriverMention("Mateo Berbis", noIdMap), "Mateo Berbis");
});

test("formatRaceMentions replaces aliases and sets allowed_mentions.users safely", () => {
  const out = formatRaceMentions("Gran stint de Mateo Berbis y Alberto Trujillo en Spa!", TEST_MAP);
  assert.equal(out.content, "Gran stint de <@123456789012345678> y <@1056428300588818432> en Spa!");
  assert.deepEqual(out.allowed_mentions.parse, []);
  assert.deepEqual(out.allowed_mentions.users.sort(), ["1056428300588818432", "123456789012345678"]);
});

test("shouldPostFeedsStatus suppresses unchanged snapshots", () => {
  assert.equal(shouldPostFeedsStatus("wk1:abc", "wk1:abc"), false);
  assert.equal(shouldPostFeedsStatus("wk1:abc", "wk1:def"), true);
  assert.equal(shouldPostFeedsStatus("", "wk1:abc"), true);
  assert.equal(shouldPostFeedsStatus("wk1:abc", ""), false);
});
