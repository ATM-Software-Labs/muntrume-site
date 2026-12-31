import assert from "node:assert/strict";
import test from "node:test";
import { buildWebSessionView, formatLapSafe, uniqueFinite } from "./session-view.mjs";

const emptyCopy = {
  practice: "vacío práctica",
  qualy: "vacío qualy",
  race: "vacío carrera",
};

test("formatLapSafe never returns NaN", () => {
  assert.equal(formatLapSafe(undefined), "--:--.---");
  assert.equal(formatLapSafe(Number.NaN), "--:--.---");
});

test("uniqueFinite drops NaN and duplicates", () => {
  assert.deepEqual(uniqueFinite([1, 1, Number.NaN, 2]), [1, 2]);
});

test("empty practice/qualy/race views stay clean", () => {
  for (const sessionType of ["Practice", "Qualify", "Race"]) {
    const view = buildWebSessionView({ sessionType, bestLap: Number.NaN }, emptyCopy);
    assert.equal(view.empty, true);
    assert.equal(/NaN|undefined|Infinity/.test(JSON.stringify(view)), false);
  }
});

test("filled race view keeps actionable metrics", () => {
  const view = buildWebSessionView(
    {
      sessionType: "Race",
      lapTimes: [120.4, 120.9],
      bestLap: 120.4,
      lastLap: 120.9,
      sectors: [32, 44, 44.9],
      fuelL: 28.4,
      fuelPerLap: 3.1,
      tireWearPct: [80, 78, 77, 76],
      balance: 0.2,
      bopDelta: 0.3,
    },
    emptyCopy,
  );
  assert.equal(view.empty, false);
  assert.equal(view.kind, "race");
  assert.match(view.fuelText, /L/);
});
