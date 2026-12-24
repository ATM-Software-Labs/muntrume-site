import assert from "node:assert/strict";
import test from "node:test";
import { buildSessionReport } from "./ai-coach-core.mjs";

test("buildSessionReport returns explicit empty state when no .ibt laps are loaded", () => {
  const empty = buildSessionReport({ car: "Ferrari 296 GT3", track: "Monza", laps: [] });
  assert.equal(empty.status, "empty");
  assert.equal(empty.lapCount, 0);
  assert.equal(empty.voiceCue, null);
});

test("buildSessionReport summarizes consistency, top loss corner, prompt, and optional voiceCue", () => {
  const report = buildSessionReport({
    car: "Ferrari 296 GT3",
    track: "Monza",
    season: "27S1",
    laps: [106.5, 106.2, 106.8],
    corners: [
      { name: "Ascari", lossSec: 0.14, phase: "exit" },
      { name: "T1 Rettifilo", lossSec: 0.32, phase: "braking" },
    ],
    voiceEnabled: true,
  });

  assert.equal(report.status, "ready");
  assert.equal(report.bestLapSec, 106.2);
  assert.equal(report.topLossCorner.name, "T1 Rettifilo");
  assert.match(report.prompt, /T1 Rettifilo/);
  assert.match(report.voiceCue, /0\.32 segundos/);
});

test("buildSessionReport ignores incomplete, off-track, and yellow-flag laps safely", () => {
  const report = buildSessionReport({
    car: "Ford Mustang GT3",
    track: "Sebring",
    laps: [
      { timeSec: 118.2, isIncomplete: true },
      { timeSec: 125.9, yellowFlag: true },
      { timeSec: 119.4, offTrack: true },
      { timeSec: 119.8, isValid: true },
      { timeSec: 120.2 },
    ],
  });
  assert.equal(report.status, "ready");
  assert.equal(report.lapCount, 2);
  assert.equal(report.ignoredLapCount, 3);
  assert.equal(report.bestLapSec, 119.8);

  const allBad = buildSessionReport({
    car: "Ford Mustang GT3",
    track: "Sebring",
    laps: [{ timeSec: 118.0, yellowFlag: true }, { timeSec: 0 }],
  });
  assert.equal(allBad.status, "empty");
  assert.equal(allBad.ignoredLapCount, 2);
});
