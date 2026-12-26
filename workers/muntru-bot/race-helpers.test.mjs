import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calcStintFuel,
  compareBop,
  checkDriversSnapshotAge,
  validateSetupCompat,
} from "./race-helpers.mjs";

describe("muntru-bot race-helpers", () => {
  it("calculates stint fuel with safety lap reserve", () => {
    const res = calcStintFuel({ laps: 20, fuelPerLap: 3.1, safetyLaps: 1 });
    assert.equal(res.ok, true);
    assert.equal(res.base, 62);
    assert.equal(res.recommendedLitres, 66);
  });

  it("compares BoP deltas and checks driver snapshot age", () => {
    const bop = compareBop({ name: "Mustang GT3", weightKg: 1320, powerPct: 100 }, { name: "Porsche 992", weightKg: 1300, powerPct: 99.5 });
    assert.equal(bop.deltaKg, 20);
    assert.equal(bop.deltaPowerPct, 0.5);

    assert.equal(checkDriversSnapshotAge("2026-12-26T14:00:00Z", new Date("2026-12-28T14:00:00Z")).status, "fresh");
    assert.equal(checkDriversSnapshotAge("2026-12-01T14:00:00Z", new Date("2026-12-28T14:00:00Z")).status, "stale");
  });

  it("validates setup car/condition compatibility", () => {
    assert.equal(validateSetupCompat({ carId: "gt3", condition: "dry", profile: "qual" }, { carId: "gt3", condition: "dry" }).profile, "Quali");
    assert.equal(validateSetupCompat({ carId: "gt3", condition: "wet" }, { carId: "gt3", condition: "dry" }).compatible, false);
    assert.equal(validateSetupCompat({ carId: "gt4" }, { carId: "gt3" }).compatible, false);
  });
});
