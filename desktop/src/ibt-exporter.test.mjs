import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isValidComparisonLap,
  evaluateTrackCarMatch,
  normalizeTelemetryByDistance,
} from "./hotlap-studio.ts";
import { exportIbtLap, resetIbtExportCache } from "./ibt-exporter.ts";

describe("hotlap-studio guards & ibt-exporter", () => {
  it("filters lap 0, out-laps and in-laps", () => {
    assert.equal(isValidComparisonLap({ lapNumber: 0 }), false);
    assert.equal(isValidComparisonLap({ lapNumber: 1, isOutLap: true }), false);
    assert.equal(isValidComparisonLap({ lapNumber: 2, isInLap: true }), false);
    assert.equal(isValidComparisonLap({ lapNumber: 3 }), true);
  });

  it("blocks Exacta badge when trackId or carId do not match", () => {
    const mismatch = evaluateTrackCarMatch(
      { trackId: "spa", carId: "porsche992gt3r" },
      { trackId: "monza", carId: "porsche992gt3r" }
    );
    assert.equal(mismatch.allowed, false);
    assert.equal(mismatch.badge, "Circuito distinto");

    const missing = evaluateTrackCarMatch({ trackId: "spa" }, { trackId: "spa", carId: "porsche" });
    assert.equal(missing.allowed, false);
    assert.equal(missing.badge, "Sin comparar");

    const exact = evaluateTrackCarMatch(
      { trackId: "spa", carId: "porsche992gt3r" },
      { trackId: "spa", carId: "porsche992gt3r" }
    );
    assert.equal(exact.allowed, true);
    assert.equal(exact.badge, "Exacta");
  });

  it("normalizes telemetry by distance 0..1 and deduplicates exportIbtLap", () => {
    resetIbtExportCache();
    const samples = [
      { lapDistPct: 0.0, speed: 120, throttle: 1, brake: 0, lapNumber: 2 },
      { lapDistPct: 0.5, speed: 240, throttle: 1, brake: 0, lapNumber: 2 },
      { lapDistPct: 1.0, speed: 125, throttle: 0.9, brake: 0, lapNumber: 2 },
    ];
    const norm = normalizeTelemetryByDistance(samples, { format: "json", steps: 3 });
    assert.equal(norm.ok, true);
    const parsed = JSON.parse(norm.data);
    assert.equal(parsed[0].distPct, 0);
    assert.equal(parsed[1].distPct, 0.5);
    assert.equal(parsed[2].distPct, 1);

    const first = exportIbtLap({ lapNumber: 2, samples, format: "ndjson", trackId: "spa", carId: "gt3" });
    assert.equal(first.ok, true);
    assert.equal(first.deduplicated, undefined);

    const second = exportIbtLap({ lapNumber: 2, samples, format: "ndjson", trackId: "spa", carId: "gt3" });
    assert.equal(second.ok, true);
    assert.equal(second.deduplicated, true);

    const fallback = exportIbtLap({ lapNumber: 0, samples: [] });
    assert.equal(fallback.ok, false);
    assert.equal(fallback.fallback, "Ver en iRacing Replay");
  });
});
