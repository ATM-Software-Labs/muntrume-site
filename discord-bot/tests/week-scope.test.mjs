import test from "node:test";
import assert from "node:assert/strict";
import { currentWeekTracks, formatWeekScopeLine, trackIsInPlay, UNKNOWN_WEEK_ES } from "../../workers/muntru-bot/week-scope.mjs";
import { buildSetupsSnapshot, buildSetupsUpdatePayload } from "../../workers/muntru-bot/setup-updates.mjs";
import { buildWeeklyLapsRecapPayload } from "../../workers/muntru-bot/weekly-laps-recap.mjs";
import { AUTOSORT_COMMANDS, buildDeduplicatedCommandSets, ESSENTIAL_COMMAND_NAMES } from "../../workers/muntru-bot/commands.mjs";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEEK3 = {
  seasonStart: "2026-12-15",
  weeks: [
    { weekNum: 1, tracks: ["Watkins Glen International", "Autodromo Nazionale Monza"], imsaTrack: "Watkins Glen International", gtSprintTrack: "Autodromo Nazionale Monza" },
    { weekNum: 3, tracks: ["Spa-Francorchamps"], imsaTrack: "Spa-Francorchamps", gtSprintTrack: "Spa-Francorchamps" },
  ],
};
const NOW = new Date("2026-12-31T12:00:00Z");

test("week scope lists only this week's tracks and says so when unknown", () => {
  assert.deepEqual(currentWeekTracks(WEEK3, NOW), ["Spa-Francorchamps"]);
  assert.equal(trackIsInPlay("Watkins Glen International", WEEK3, NOW), false);
  assert.equal(trackIsInPlay("Spa-Francorchamps", WEEK3, NOW), true);
  assert.equal(formatWeekScopeLine({ weeks: [] }, "es", NOW), UNKNOWN_WEEK_ES);
  assert.doesNotMatch(formatWeekScopeLine(WEEK3, "es", NOW), /Watkins|Monza/);
});

test("setup snapshot and recap do not fill unknown weeks with Week 1 tracks", () => {
  const snap = buildSetupsSnapshot({ auditJson: {}, improveLogJson: {}, scheduleJson: { series: [] } });
  assert.deepEqual(snap.activeTracks, []);
  const payload = buildSetupsUpdatePayload({ snapshot: snap, lang: "es" });
  const text = JSON.stringify(payload);
  assert.doesNotMatch(text, /Watkins Glen/);
  assert.match(text, /calendario de la semana desconocido/);
  const recap = buildWeeklyLapsRecapPayload({
    weeklyData: { seasonStart: "2026-12-15", weeks: [] },
    parsedLaps: [{ category: "GT3", brand: "BMW", lapMs: 140000, lapFormatted: "2:20.000", track: "Monza" }],
    now: NOW,
  });
  assert.doesNotMatch(recap.content || recap.payload?.content || JSON.stringify(recap), /2:20.000/);
});

test("register list includes /alerts and /digest and upserts rather than bulk PUT", () => {
  assert.ok(ESSENTIAL_COMMAND_NAMES.has("alerts"));
  assert.ok(ESSENTIAL_COMMAND_NAMES.has("digest"));
  assert.ok(AUTOSORT_COMMANDS.some((c) => c.name === "alerts"));
  assert.ok(AUTOSORT_COMMANDS.some((c) => c.name === "digest"));
  const { guildPayload } = buildDeduplicatedCommandSets(ALL_COMMANDS, AUTOSORT_COMMANDS);
  assert.ok(guildPayload.some((c) => c.name === "alerts"));
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../workers/muntru-bot/register.mjs"), "utf8");
  assert.match(src, /upsertCommands/);
  assert.doesNotMatch(src, /method: "PUT"/);
});
