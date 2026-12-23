import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeClassSof,
  computeDynamicIRatingTable,
  estimateAllDriversIRatingDeltas,
  isRatedSessionType,
} from "./irating-calc.ts";

describe("dynamic iRating calculator", () => {
  it("detects rated vs non-rated session types", () => {
    assert.equal(isRatedSessionType("Race"), true);
    assert.equal(isRatedSessionType("Qualify"), true);
    assert.equal(isRatedSessionType("Practice"), false);
    assert.equal(isRatedSessionType("Open Practice"), false);
    assert.equal(isRatedSessionType("Offline Test"), false);
    assert.equal(isRatedSessionType("Warmup"), false);
  });

  it("computes class SOF and zero-sum-like Elo deltas per class in Race", () => {
    const table = computeDynamicIRatingTable(
      [
        { carIdx: 1, classKey: "GT3", position: 1, iRating: 2200 },
        { carIdx: 2, classKey: "GT3", position: 2, iRating: 3000 },
        { carIdx: 3, classKey: "GT3", position: 3, iRating: 2000 },
        { carIdx: 10, classKey: "LMP2", position: 1, iRating: 4000 },
        { carIdx: 11, classKey: "LMP2", position: 2, iRating: 3500 },
      ],
      { sessionType: "Race" },
    );

    const p1 = table.get(1);
    const p2 = table.get(2);
    const p3 = table.get(3);
    assert.ok(p1 && p2 && p3);
    assert.ok(p1.sof > 2000 && p1.sof < 3000);
    assert.ok(p1.delta !== null && p1.delta > 0);
    assert.equal(p1.projectedIr, p1.currentIr + p1.delta);
    assert.ok(p3.delta !== null && p3.delta < 0);
    // LMP2 SOF is isolated from GT3
    const lmp1 = table.get(10);
    assert.ok(lmp1 && lmp1.sof > 3500 && lmp1.sof < 4000);
    assert.equal(computeClassSof([4000, 3500]), lmp1.sof);
  });

  it("returns delta null in Practice/Test/Offline sessions", () => {
    const table = computeDynamicIRatingTable(
      [
        { carIdx: 1, classKey: "GT3", position: 1, iRating: 2500 },
        { carIdx: 2, classKey: "GT3", position: 2, iRating: 2500 },
      ],
      { sessionType: "Practice" },
    );
    assert.equal(table.get(1)?.delta, null);
    assert.equal(table.get(2)?.delta, null);
    assert.equal(table.get(1)?.projectedIr, 2500);
  });

  it("handles ties in finishing position fairly (0.5 actual score)", () => {
    const table = computeDynamicIRatingTable(
      [
        { carIdx: 1, classKey: "GT3", position: 1, iRating: 2000 },
        { carIdx: 2, classKey: "GT3", position: 1, iRating: 2000 },
      ],
      { sessionType: "Race" },
    );
    assert.equal(table.get(1)?.delta, 0);
    assert.equal(table.get(2)?.delta, 0);
  });

  it("handles missing iRating, missing SOF (<2 rated cars), and DNF/PIT safely", () => {
    const table = computeDynamicIRatingTable(
      [
        { carIdx: 1, classKey: "GT3", position: 1, iRating: 2400, onPitRoad: true },
        { carIdx: 2, classKey: "GT3", position: 2, iRating: 0, isDnf: true },
        { carIdx: 3, classKey: "GT3", position: 3, iRating: Number.NaN },
      ],
      { sessionType: "Race" },
    );
    assert.equal(table.get(1)?.sof, 0);
    assert.equal(table.get(1)?.delta, null);
    assert.equal(table.get(1)?.onPitRoad, true);
    assert.equal(table.get(2)?.currentIr, 0);
    assert.equal(table.get(2)?.delta, null);
    assert.equal(table.get(2)?.isDnf, true);
    assert.equal(table.get(3)?.currentIr, 0);
    assert.equal(table.get(3)?.delta, null);
  });

  it("returns empty map from estimateAllDriversIRatingDeltas on null or Practice state", () => {
    assert.equal(estimateAllDriversIRatingDeltas(null).size, 0);
    const practiceState = {
      session: { sessionType: "Open Practice", driverInfo: { drivers: {} } },
      leaderboard: [
        { carIdx: 1, carClassShortName: "GT3", classPosition: 1, position: 1 },
        { carIdx: 2, carClassShortName: "GT3", classPosition: 2, position: 2 },
      ],
      frame: { carIdxTrackSurface: [] },
    };
    assert.equal(estimateAllDriversIRatingDeltas(practiceState).size, 0);
  });
});
