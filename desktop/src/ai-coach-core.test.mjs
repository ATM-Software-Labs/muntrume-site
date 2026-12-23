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
