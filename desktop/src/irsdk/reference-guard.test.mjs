import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { exportCompactLapPackage, filterCleanLapSamples, validateReferenceMatch } from "./reference-guard.mjs";

describe("reference-guard", () => {
  it("blocks corner deltas when session track differs from reference (Monza vs Fuji)", () => {
    const mismatch = validateReferenceMatch(
      { trackId: "monza", carId: "chevyvettez06rgt3" },
      { trackId: "fuji", carId: "chevyvettez06rgt3" }
    );
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.status, "track_mismatch");
    assert.equal(mismatch.label, "Circuito distinto");
    assert.equal(mismatch.allowDeltas, false);

    const exact = validateReferenceMatch(
      { trackId: "monza", carId: "chevyvettez06rgt3" },
      { trackId: "monza", carId: "chevyvettez06rgt3" }
    );
    assert.equal(exact.ok, true);
    assert.equal(exact.status, "exact");
    assert.equal(exact.allowDeltas, true);
  });

  it("filters lap 0, out-laps, and in-laps cleanly", () => {
    const clean = filterCleanLapSamples([
      { lapNumber: 0, lapTimeSec: 110 },
      { lapNumber: 1, outLap: true, lapTimeSec: 115 },
      { lapNumber: 2, inLap: true, lapTimeSec: 112 },
      { lapNumber: 3, lapTimeSec: 106.273 },
    ]);
    assert.equal(clean.length, 1);
    assert.equal(clean[0].lapNumber, 3);
  });

  it("exports a compact 0..1 distance-normalized lap package", () => {
    const pkg = exportCompactLapPackage(
      {
        lapNumber: 3,
        lapTimeSec: 106.273,
        samples: [
          { lapDistPct: 0.5, speedKph: 210.4, brake: 0, throttle: 1, gear: 4, deltaSec: -0.12 },
          { lapDistPct: 0.1, speedKph: 145.2, brake: 0.85, throttle: 0, gear: 2, deltaSec: 0.04 },
        ],
      },
      { trackId: "monza", carId: "chevyvettez06rgt3" }
    );
    assert.equal(pkg.version, 1);
    assert.equal(pkg.sampleCount, 2);
    assert.equal(pkg.samples[0].d, 0.1);
    assert.equal(pkg.samples[1].d, 0.5);
  });
});
