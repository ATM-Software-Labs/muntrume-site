import assert from "node:assert/strict";
import test from "node:test";
import { compareLapTraces, resampleByLapDist } from "./vrs-lap-compare.mjs";

test("resampleByLapDist produces uniform 0..1 grid", () => {
  const grid = resampleByLapDist(
    [
      { lapDistPct: 0, speedKph: 100, throttle: 1, brake: 0, gear: 3, timeSec: 0 },
      { lapDistPct: 1, speedKph: 200, throttle: 1, brake: 0, gear: 5, timeSec: 10 },
    ],
    5
  );
  assert.equal(grid.length, 5);
  assert.equal(grid[2].lapDistPct, 0.5);
  assert.equal(grid[2].speedKph, 150);
  assert.equal(grid[2].timeSec, 5);
});

test("compareLapTraces handles empty state and calculates delta + topLosses", () => {
  assert.equal(compareLapTraces([], []).status, "empty");

  const user = [
    { lapDistPct: 0, speedKph: 180, throttle: 1, brake: 0, gear: 4, timeSec: 0 },
    { lapDistPct: 0.5, speedKph: 120, throttle: 0, brake: 0.8, gear: 2, timeSec: 5.2 },
    { lapDistPct: 1, speedKph: 210, throttle: 1, brake: 0, gear: 5, timeSec: 10.4 },
  ];
  const ref = [
    { lapDistPct: 0, speedKph: 180, throttle: 1, brake: 0, gear: 4, timeSec: 0 },
    { lapDistPct: 0.5, speedKph: 135, throttle: 0.2, brake: 0.6, gear: 2, timeSec: 5.0 },
    { lapDistPct: 1, speedKph: 215, throttle: 1, brake: 0, gear: 5, timeSec: 10.0 },
  ];

  const cmp = compareLapTraces(user, ref, { numPoints: 5 });
  assert.equal(cmp.status, "ready");
  assert.equal(cmp.totalDeltaSec, 0.4);
  assert.ok(cmp.topLosses.length > 0);
  assert.ok(cmp.points[2].speedDiffKph < 0);
});

test("compareLapTraces handles lapDistPct wrap-around (0.99 -> 0.01) without delta spikes", () => {
  const userWithLeadIn = [
    { lapDistPct: 0.99, speedKph: 205, throttle: 1, brake: 0, gear: 5, timeSec: -0.5 },
    { lapDistPct: 0.01, speedKph: 210, throttle: 1, brake: 0, gear: 5, timeSec: 0.2 },
    { lapDistPct: 0.5, speedKph: 140, throttle: 0.5, brake: 0.3, gear: 3, timeSec: 5.1 },
    { lapDistPct: 0.98, speedKph: 208, throttle: 1, brake: 0, gear: 5, timeSec: 10.1 },
  ];
  const ref = [
    { lapDistPct: 0.01, speedKph: 210, throttle: 1, brake: 0, gear: 5, timeSec: 0.2 },
    { lapDistPct: 0.5, speedKph: 145, throttle: 0.6, brake: 0.2, gear: 3, timeSec: 5.0 },
    { lapDistPct: 0.98, speedKph: 210, throttle: 1, brake: 0, gear: 5, timeSec: 10.0 },
  ];
  const cmp = compareLapTraces(userWithLeadIn, ref, { numPoints: 10 });
  assert.equal(cmp.status, "ready");
  assert.ok(cmp.totalDeltaSec >= 0 && cmp.totalDeltaSec <= 0.2, `Expected clean delta ~0.1s, got ${cmp.totalDeltaSec}`);
});
