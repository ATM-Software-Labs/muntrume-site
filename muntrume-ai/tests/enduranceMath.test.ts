import { describe, expect, it } from "vitest";
import {
  computeStint,
  computeStrategy,
  DEFAULT_TYRE_MODEL,
  estimateTyreDegradation,
  fuelSavingMatrix,
  pitStopsForLaps,
  planRace,
  recommendTyreStrategy,
  safeFloor,
} from "../src/lib/strategy/enduranceMath";

const base = { tankCapacityL: 100, fuelPerLapL: 3.2, lapTimeSec: 105, pitLossSec: 60 };

describe("stints and pit stops", () => {
  it("laps per stint = floor(tank / fuelPerLap) and stint minutes", () => {
    const s = computeStint(base);
    expect(s.lapsPerStint).toBe(31);
    expect(s.stintMinutes).toBe(54.25);
    expect(s.fuelUsedPerStintL).toBe(99.2);
    expect(s.leftoverFuelL).toBe(0.8);
    expect(computeStint({ ...base, reserveL: 1 }).lapsPerStint).toBe(30);
  });

  it("floor is robust to binary float error", () => {
    expect(safeFloor(0.3 / 0.1)).toBe(3);
    expect(computeStint({ tankCapacityL: 0.3, fuelPerLapL: 0.1, lapTimeSec: 90 }).lapsPerStint).toBe(3);
  });

  it("pit stops for lap counts", () => {
    expect(pitStopsForLaps(31, 31)).toBe(0);
    expect(pitStopsForLaps(32, 31)).toBe(1);
    expect(pitStopsForLaps(100, 31)).toBe(3);
  });

  it("6h timed race converges including pit loss", () => {
    const p = planRace({ ...base, race: { kind: "timed", durationMin: 360 } });
    expect(p.totalLaps).toBe(203);
    expect(p.pitStops).toBe(6);
    expect(p.stints).toEqual([31, 31, 31, 31, 31, 31, 17]);
    expect(p.splashAndDash).toBe(false);
    expect(p.lastStopFuelL).toBe(54.4);
  });

  it("24h race scales", () => {
    const p = planRace({ ...base, race: { kind: "timed", durationMin: 1440 } });
    expect(p.stints.reduce((a, b) => a + b, 0)).toBe(p.totalLaps);
    expect(p.pitStops).toBe(p.stints.length - 1);
  });

  it("lap race with short final stint flags splash-and-dash", () => {
    const p = planRace({ ...base, race: { kind: "laps", laps: 100 } });
    expect(p.stints).toEqual([31, 31, 31, 7]);
    expect(p.pitStops).toBe(3);
    expect(p.splashAndDash).toBe(true);
  });

  it("partial start fuel shortens the first stint", () => {
    const p = planRace({ ...base, startFuelL: 50, race: { kind: "laps", laps: 60 } });
    expect(p.firstStintLaps).toBe(15);
    expect(p.pitStops).toBe(2);
  });

  it("rejects impossible inputs", () => {
    expect(() => computeStint({ ...base, fuelPerLapL: 0 })).toThrow(RangeError);
    expect(() => planRace({ ...base, tankCapacityL: 2, fuelPerLapL: 3, race: { kind: "laps", laps: 10 } })).toThrow(RangeError);
  });
});

describe("fuel saving matrix", () => {
  const m = fuelSavingMatrix({ ...base, race: { kind: "laps", laps: 100 } });

  it("+1 lap per stint target", () => {
    const r = m.rows[0];
    expect(r?.targetLapsPerStint).toBe(32);
    expect(r?.requiredFuelPerLapL).toBe(3.125);
    expect(r?.saveLPerLap).toBe(0.075);
    expect(r?.savePct).toBe(2.34);
    expect(r?.lapTimeCostSec).toBeCloseTo(105 * 0.0234375 * 0.15, 3);
    expect(Math.floor(100 / (r?.requiredFuelPerLapL ?? 1))).toBe(32);
  });

  it("saving needed to remove a stop / kill the splash", () => {
    const r = m.removeOneStop;
    expect(r).not.toBeNull();
    expect(r?.targetLapsPerStint).toBe(34);
    expect(r?.requiredFuelPerLapL).toBe(2.941);
    expect(r?.stopsSaved).toBe(1);
    expect(r?.relevantForSplash).toBe(true);
    expect(r?.feasible).toBe(false);
  });
});

describe("tyres", () => {
  it("degradation scales with track temperature", () => {
    const cool = estimateTyreDegradation({ trackTempC: 30, lapsPerStint: 31 });
    const hot = estimateTyreDegradation({ trackTempC: 45, lapsPerStint: 31 });
    expect(cool.thermalWindow).toBe("optimal");
    expect(hot.thermalWindow).toBe("hot");
    expect(cool.doubleStintExtraLossSec).toBe(28.83);
    expect(hot.degMultiplier).toBe(1.6);
    expect(estimateTyreDegradation({ trackTempC: 15, lapsPerStint: 31 }).thermalWindow).toBe("cold");
  });

  it("double stint vs tyre change", () => {
    expect(recommendTyreStrategy({ trackTempC: 30, lapsPerStint: 31, tyreChangeTimeSec: 25, fuelingTimeSec: 38 }).decision).toBe("change_tyres");
    expect(recommendTyreStrategy({ trackTempC: 30, lapsPerStint: 31, tyreChangeTimeSec: 35, fuelingTimeSec: 38 }).decision).toBe("double_stint");
    const hot = recommendTyreStrategy({ trackTempC: 45, lapsPerStint: 31, tyreChangeTimeSec: 60, fuelingTimeSec: 38 });
    expect(hot.decision).toBe("change_tyres");
    expect(hot.reasons).toEqual(expect.arrayContaining(["WEAR_LIMIT_EXCEEDED", "HOT_TRACK_HIGH_DEG"]));
    const parallel = recommendTyreStrategy({ trackTempC: 30, lapsPerStint: 31, tyreChangeTimeSec: 25, fuelingTimeSec: 38 }, { ...DEFAULT_TYRE_MODEL, tyresInParallelWithFuel: true });
    expect(parallel.tyreChangeTimeCostSec).toBe(0);
    expect(parallel.decision).toBe("change_tyres");
  });

  it("full strategy report is deterministic", () => {
    const input = { ...base, race: { kind: "timed" as const, durationMin: 360 }, trackTempC: 32, tyreChangeTimeSec: 25, fuelRateLps: 2.6 };
    const a = computeStrategy(input);
    expect(a).toEqual(computeStrategy(input));
    expect(a.fuelingTimeSec).toBe(38.2);
  });
});
