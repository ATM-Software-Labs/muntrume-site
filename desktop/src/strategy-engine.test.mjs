import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateCompetitorSignals,
  evaluateFuelStrategy,
  evaluateRaceStrategy,
  evaluateStintDegradation,
  evaluateTireStrategy,
} from "./strategy-engine.mjs";

describe("strategy-engine", () => {
  it("reports missing rain data explicitly without inventing a tire switch", () => {
    const res = evaluateTireStrategy({ currentCompound: "dry", trackWetness: null, lapsRemaining: 10 });
    assert.equal(res.status, "missing_rain");
    assert.equal(res.note, "sin datos de lluvia");
    assert.equal(res.pitNow, false);
  });

  it("applies hysteresis to avoid flapping on damp/wet transitions", () => {
    const pending = evaluateTireStrategy({
      currentCompound: "dry",
      trackWetness: 3,
      precipTrend: 0.3,
      lapsRemaining: 5,
      pitLossSec: 30,
      dryVsWetPaceDeltaSec: 5,
      pendingConfirmLaps: 1,
      confirmLapsRequired: 2,
    });
    assert.equal(pending.recommendedCompound, "wet");
    assert.equal(pending.pitNow, false);
    assert.equal(pending.hysteresisState, "pending_confirmation");

    const confirmed = evaluateTireStrategy({
      currentCompound: "dry",
      trackWetness: 4,
      lapsRemaining: 15,
      pitLossSec: 28,
      dryVsWetPaceDeltaSec: 4,
      pendingConfirmLaps: 2,
      confirmLapsRequired: 2,
    });
    assert.equal(confirmed.pitNow, true);
    assert.equal(confirmed.hysteresisState, "confirmed");
  });

  it("detects incomplete stint and high cliff risk accurately", () => {
    const inc = evaluateStintDegradation({ lapsInStint: 1, tireWearPct: 90 });
    assert.equal(inc.status, "incomplete");
    assert.equal(inc.note, "stint incompleto");

    const cliff = evaluateStintDegradation({ lapsInStint: 12, tireWearPct: 36, paceDropPerLap: 0.25, cliffWearPct: 35 });
    assert.equal(cliff.status, "ready");
    assert.equal(cliff.cliffRisk, "high");
  });

  it("calculates fuel deficit, lift-and-coast save target, and short-fill hints", () => {
    const save = evaluateFuelStrategy({
      currentFuelLiters: 28,
      burnPerLap: 3.0,
      lapsRemaining: 10,
      safetyMarginL: 0,
      tankCapacityLiters: 60,
    });
    assert.equal(save.pitStopsRequired, 1);
    assert.equal(save.fuelDeltaLiters, 2);
    assert.equal(save.fuelBadge, "+2.0L");
    assert.ok(save.savePerLap > 0);
    assert.ok(save.liftAndCoastPct > 0 && save.liftAndCoastPct <= 12);

    const shortFill = evaluateFuelStrategy({
      currentFuelLiters: 15,
      burnPerLap: 3.0,
      lapsRemaining: 10,
      safetyMarginL: 0,
      tankCapacityLiters: 60,
    });
    assert.equal(shortFill.recommendShortFill, true);
  });

  it("applies +0.4L default / +0.2L tight safety margin, draft-loss reserve, and signed negative delta", () => {
    const base = evaluateFuelStrategy({
      currentFuelLiters: 30,
      burnPerLap: 3.0,
      lapsRemaining: 10,
    });
    assert.equal(base.safetyMarginL, 0.4);
    assert.equal(base.fuelNeededLiters, 30.4);
    assert.equal(base.fuelDeltaLiters, 0.4);
    assert.equal(base.fuelBadge, "+0.4L");

    const tight = evaluateFuelStrategy({
      currentFuelLiters: 30.8,
      burnPerLap: 3.0,
      lapsRemaining: 10,
      tightMode: true,
    });
    assert.equal(tight.safetyMarginL, 0.2);
    assert.equal(tight.fuelNeededLiters, 30.2);
    assert.equal(tight.fuelDeltaLiters, -0.6);
    assert.equal(tight.fuelBadge, "-0.6L OK");

    const draft = evaluateFuelStrategy({
      currentFuelLiters: 31.0,
      burnPerLap: 2.8,
      baseNoDraftBurnPerLap: 3.1,
      draftLossReserveLaps: 2,
      lapsRemaining: 10,
    });
    assert.equal(draft.draftLossReserveL, 0.6);
    assert.equal(draft.fuelNeededLiters, 29.0);
    assert.equal(draft.fuelDeltaLiters, -2.0);
    assert.equal(draft.fuelBadge, "PUSH");
  });

  it("detects undercut threats, opposite strategy, caution, and dense traffic", () => {
    const sig = evaluateCompetitorSignals({
      pitLossSec: 28,
      caution: true,
      rivals: [
        { gapSec: -10, pitted: true },
        { gapSec: 5, pitted: false, oppositeStrategy: true },
        { gapSec: 18, pitted: false },
      ],
    });
    assert.equal(sig.caution, true);
    assert.equal(sig.undercutThreat, true);
    assert.equal(sig.oppositeStrategy, true);
    assert.equal(sig.denseTraffic, true);
  });

  it("combines signals cleanly into an actionable race strategy decision", () => {
    const res = evaluateRaceStrategy({
      currentCompound: "dry",
      trackWetness: 4,
      lapsRemaining: 12,
      pitLossSec: 25,
      pendingConfirmLaps: 2,
      currentFuelLiters: 20,
      burnPerLap: 3.0,
      lapsInStint: 8,
      tireWearPct: 60,
      rivals: [{ gapSec: -8, pitted: true }],
    });
    assert.equal(res.action, "BOX_WET");
    assert.equal(res.badge, "BOX WET");
    assert.ok(res.warnings.length >= 1);
  });

  it("handles safety car / caution and dense pit-window traffic explicitly", () => {
    const res = evaluateRaceStrategy({
      currentCompound: "dry",
      trackWetness: 1,
      lapsRemaining: 10,
      pitLossSec: 26,
      currentFuelLiters: 26,
      burnPerLap: 3.0,
      lapsInStint: 8,
      tireWearPct: 45,
      caution: true,
      rivals: [
        { gapSec: -6, pitted: false },
        { gapSec: 4, pitted: false },
        { gapSec: 12, pitted: false },
      ],
    });
    assert.equal(res.rivals.caution, true);
    assert.equal(res.rivals.denseTraffic, true);
    assert.equal(res.fuel.pitStopsRequired, 1);
    assert.ok(res.fuel.fuelDeltaLiters > 0);
  });

  it("falls back cleanly when iRSDK telemetry is disconnected", () => {
    const res = evaluateRaceStrategy({});
    assert.equal(res.tires.status, "missing_rain");
    assert.equal(res.stint.status, "incomplete");
    assert.equal(res.action, "WAIT_DATA");
    assert.ok(typeof res.badge === "string" && res.badge.length > 0);
  });
});
