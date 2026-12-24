/**
 * MMT Sync · Deterministic Race Strategy Engine (pure ES module, 0 external deps).
 *
 * Evaluates:
 *  - Tire compound & pit decision (dry / inter / wet) with hysteresis to prevent flapping.
 *  - Stint degradation & cliff risk.
 *  - Fuel balance, pit stops required, lift-and-coast / save-per-lap, and short-fill hints.
 *  - Competitor signals (undercut window, opposite strategy, caution/safety car, dense traffic).
 */

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const finiteOrNull = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * @param {object} input
 */
export function evaluateTireStrategy(input = {}) {
  const currentCompound = ["dry", "inter", "wet"].includes(input.currentCompound)
    ? input.currentCompound
    : "dry";
  const trackWetness = finiteOrNull(input.trackWetness);
  const precipTrend = finiteOrNull(input.precipTrend) ?? 0; // -1 drying .. +1 worsening
  const lapsRemaining = Math.max(0, finiteOrNull(input.lapsRemaining) ?? 0);
  const pitLossSec = Math.max(0, finiteOrNull(input.pitLossSec) ?? 28);
  const dryVsWetPaceDeltaSec = finiteOrNull(input.dryVsWetPaceDeltaSec); // + means wet tires are faster
  const pendingConfirmLaps = Math.max(0, Math.floor(finiteOrNull(input.pendingConfirmLaps) ?? 0));
  const confirmLapsRequired = Math.max(1, Math.floor(finiteOrNull(input.confirmLapsRequired) ?? 2));

  if (trackWetness === null) {
    return {
      status: "missing_rain",
      note: "sin datos de lluvia",
      currentCompound,
      recommendedCompound: currentCompound,
      pitNow: false,
      hysteresisState: "unknown",
      projectedGainSec: 0,
    };
  }

  let target = currentCompound;
  if (trackWetness >= 4 || (trackWetness >= 3 && precipTrend > 0.25)) {
    target = "wet";
  } else if (trackWetness >= 2) {
    target = "inter";
  } else if (trackWetness <= 1 && precipTrend <= 0.05) {
    target = "dry";
  }

  if (target === currentCompound) {
    return {
      status: "ready",
      note: `mantener ${currentCompound}`,
      currentCompound,
      recommendedCompound: currentCompound,
      pitNow: false,
      hysteresisState: "stable",
      projectedGainSec: 0,
    };
  }

  // Estimate time gain over remaining laps relative to pit loss.
  const perLapAdvantage =
    dryVsWetPaceDeltaSec !== null
      ? target === "dry"
        ? -dryVsWetPaceDeltaSec
        : dryVsWetPaceDeltaSec
      : target === "wet" && trackWetness >= 4
        ? 4.5
        : target === "dry" && trackWetness <= 1
          ? 2.2
          : 1.5;

  const projectedGainSec = Number((perLapAdvantage * lapsRemaining - pitLossSec).toFixed(2));
  const clearMargin = projectedGainSec > pitLossSec * 0.15;
  const confirmed = pendingConfirmLaps >= confirmLapsRequired;
  const pitNow = lapsRemaining >= 2 && (confirmed || clearMargin) && projectedGainSec > 0;

  return {
    status: "ready",
    note: pitNow
      ? `box para ${target} (ganancia +${projectedGainSec.toFixed(1)}s)`
      : `vigilar cambio a ${target} (${pendingConfirmLaps}/${confirmLapsRequired}v)`,
    currentCompound,
    recommendedCompound: target,
    pitNow,
    hysteresisState: pitNow ? "confirmed" : "pending_confirmation",
    projectedGainSec,
  };
}

/**
 * @param {object} input
 */
export function evaluateStintDegradation(input = {}) {
  const lapsInStint = Math.max(0, Math.floor(finiteOrNull(input.lapsInStint) ?? 0));
  const paceDropPerLap = finiteOrNull(input.paceDropPerLap);
  const tireWearPct = finiteOrNull(input.tireWearPct); // min remaining tread % (0..100)
  const cliffWearPct = clamp(finiteOrNull(input.cliffWearPct) ?? 35, 5, 80);

  if (lapsInStint < 2 || (paceDropPerLap === null && tireWearPct === null)) {
    return {
      status: "incomplete",
      note: "stint incompleto",
      usefulLapsRemaining: null,
      cliffRisk: "unknown",
    };
  }

  let usefulByWear = 99;
  if (tireWearPct !== null) {
    const wearUsed = Math.max(0, 100 - tireWearPct);
    const wearPerLap = Math.max(0.2, wearUsed / Math.max(1, lapsInStint));
    usefulByWear = Math.max(0, (tireWearPct - cliffWearPct) / wearPerLap);
  }

  let usefulByPace = 99;
  if (paceDropPerLap !== null && paceDropPerLap > 0.02) {
    // Assume ~1.5s total acceptable degradation before pit becomes faster.
    usefulByPace = Math.max(0, 1.5 / paceDropPerLap);
  }

  const usefulLapsRemaining = Number(Math.min(usefulByWear, usefulByPace).toFixed(1));
  const cliffRisk =
    (tireWearPct !== null && tireWearPct <= cliffWearPct + 5) || usefulLapsRemaining <= 2
      ? "high"
      : (tireWearPct !== null && tireWearPct <= cliffWearPct + 15) || usefulLapsRemaining <= 5
        ? "medium"
        : "low";

  return {
    status: "ready",
    note:
      cliffRisk === "high"
        ? `riesgo de cliff (${usefulLapsRemaining.toFixed(1)}v útiles)`
        : `stint estable (~${usefulLapsRemaining.toFixed(1)}v útiles)`,
    usefulLapsRemaining,
    cliffRisk,
  };
}

/**
 * @param {object} input
 */
export function evaluateFuelStrategy(input = {}) {
  const currentFuelLiters = Math.max(0, finiteOrNull(input.currentFuelLiters) ?? 0);
  const burnPerLap = Math.max(0, finiteOrNull(input.burnPerLap) ?? 0);
  const lapsRemaining = Math.max(0, finiteOrNull(input.lapsRemaining) ?? 0);
  const tankCapacityLiters = Math.max(1, finiteOrNull(input.tankCapacityLiters) ?? 60);
  const extraLap = input.extraLap === true ? 1 : 0;
  const tightMode = input.tightMode === true || input.cleanAir === true;
  const defaultSafetyL = tightMode ? 0.2 : 0.4;
  const safetyMarginL = Math.max(0, finiteOrNull(input.safetyMarginL) ?? defaultSafetyL);
  const baseNoDraftBurnPerLap = finiteOrNull(input.baseNoDraftBurnPerLap);
  const draftLossReserveLaps = Math.max(0, finiteOrNull(input.draftLossReserveLaps) ?? 1);

  if (burnPerLap <= 0 || lapsRemaining <= 0) {
    return {
      status: "incomplete",
      note: "stint incompleto",
      targetLapsRemaining: Number(lapsRemaining.toFixed(2)),
      safetyMarginL: Number(safetyMarginL.toFixed(2)),
      draftLossReserveL: 0,
      fuelNeededLiters: 0,
      fuelDeltaLiters: 0,
      fuelBadge: "--",
      pitStopsRequired: 0,
      savePerLap: 0,
      liftAndCoastPct: 0,
      recommendShortFill: false,
    };
  }

  const targetLapsRemaining = lapsRemaining + extraLap;
  const draftGapPerLap =
    baseNoDraftBurnPerLap !== null && baseNoDraftBurnPerLap > burnPerLap + 0.01
      ? baseNoDraftBurnPerLap - burnPerLap
      : 0;
  const draftLossReserveL =
    draftGapPerLap > 0
      ? Number((draftGapPerLap * Math.min(targetLapsRemaining, draftLossReserveLaps)).toFixed(2))
      : 0;

  const fuelNeededLiters = burnPerLap * targetLapsRemaining + safetyMarginL + draftLossReserveL;
  // Signed delta (NO clamp to 0): negative = surplus (OK/PUSH), positive = deficit.
  const fuelDeltaLiters = fuelNeededLiters - currentFuelLiters;
  const deficit = Math.max(0, fuelDeltaLiters);
  const pitStopsRequired = deficit > 0.05 ? Math.ceil(deficit / tankCapacityLiters) : 0;

  // Check if realistic lift-and-coast (<= 12% burn reduction) avoids a splash-and-dash.
  const savePerLapRaw = deficit > 0 && targetLapsRemaining > 0 ? deficit / targetLapsRemaining : 0;
  const liftPctRaw = burnPerLap > 0 ? (savePerLapRaw / burnPerLap) * 100 : 0;
  const canSaveToFinish = deficit > 0 && liftPctRaw <= 12;

  const fuelBadge =
    fuelDeltaLiters <= -1.0
      ? "PUSH"
      : fuelDeltaLiters <= 0
        ? `${fuelDeltaLiters.toFixed(1)}L OK`
        : `+${fuelDeltaLiters.toFixed(1)}L`;

  return {
    status: "ready",
    note:
      fuelDeltaLiters <= 0
        ? `superávit ${fuelBadge}${draftLossReserveL > 0 ? ` (res. rebufo +${draftLossReserveL.toFixed(2)}L)` : ""}`
        : canSaveToFinish
          ? `ahorrar ${savePerLapRaw.toFixed(2)} L/v (${liftPctRaw.toFixed(1)}% L&C)`
          : `${pitStopsRequired} parada(s) · faltan ${deficit.toFixed(2)} L`,
    targetLapsRemaining: Number(targetLapsRemaining.toFixed(2)),
    safetyMarginL: Number(safetyMarginL.toFixed(2)),
    draftLossReserveL,
    fuelNeededLiters: Number(fuelNeededLiters.toFixed(2)),
    fuelDeltaLiters: Number(fuelDeltaLiters.toFixed(2)),
    fuelBadge,
    pitStopsRequired,
    savePerLap: Number(savePerLapRaw.toFixed(3)),
    liftAndCoastPct: Number(clamp(liftPctRaw, 0, 100).toFixed(1)),
    recommendShortFill: deficit > 0 && deficit < tankCapacityLiters * 0.45 && !canSaveToFinish,
  };
}

/**
 * @param {object} input
 */
export function evaluateCompetitorSignals(input = {}) {
  const pitLossSec = Math.max(0, finiteOrNull(input.pitLossSec) ?? 28);
  const rivals = Array.isArray(input.rivals) ? input.rivals : [];
  const caution = input.caution === true || input.safetyCar === true;

  let undercutThreat = false;
  let oppositeStrategyCount = 0;
  let pitWindowTraffic = 0;

  for (const r of rivals) {
    if (!r || typeof r !== "object") continue;
    const gap = finiteOrNull(r.gapSec);
    if (gap !== null && Math.abs(gap) <= pitLossSec) {
      pitWindowTraffic += 1;
      if (r.pitted === true) {
        undercutThreat = true;
      }
    }
    if (r.oppositeStrategy === true) {
      oppositeStrategyCount += 1;
    }
  }

  return {
    caution,
    undercutThreat,
    oppositeStrategy: oppositeStrategyCount > 0,
    pitWindowTraffic,
    denseTraffic: pitWindowTraffic >= 3,
  };
}

/**
 * Combined deterministic race strategy recommendation.
 * @param {object} input
 */
export function evaluateRaceStrategy(input = {}) {
  const tires = evaluateTireStrategy(input);
  const stint = evaluateStintDegradation(input);
  const fuel = evaluateFuelStrategy(input);
  const rivals = evaluateCompetitorSignals(input);

  const missingData = [];
  if (tires.status === "missing_rain") missingData.push("sin datos de lluvia");
  if (stint.status === "incomplete" || fuel.status === "incomplete") missingData.push("stint incompleto");

  const warnings = [];
  if (rivals.caution) warnings.push("SC/CAUTION: ventana barata de boxes");
  if (rivals.undercutThreat) warnings.push("Rival en ventana ya paró: riesgo de undercut");
  if (rivals.denseTraffic) warnings.push("Tráfico denso en ventana de salida");
  if (stint.cliffRisk === "high") warnings.push("Riesgo alto de cliff de neumáticos");

  let action = "STAY_OUT";
  let badge = "KEEP";
  let summary = "Mantener en pista";

  if (tires.pitNow) {
    action = `BOX_${tires.recommendedCompound.toUpperCase()}`;
    badge = `BOX ${tires.recommendedCompound.toUpperCase()}`;
    summary = tires.note;
  } else if (rivals.caution && (fuel.pitStopsRequired > 0 || stint.cliffRisk !== "low")) {
    action = "BOX_CAUTION";
    badge = "BOX SC";
    summary = "Aprovechar caution para parar";
  } else if (stint.cliffRisk === "high") {
    action = "BOX_DEGRADATION";
    badge = "BOX TIRES";
    summary = stint.note;
  } else if (fuel.pitStopsRequired > 0 && fuel.liftAndCoastPct > 0 && fuel.liftAndCoastPct <= 12) {
    action = "SAVE_FUEL";
    badge = `SAVE ${fuel.liftAndCoastPct.toFixed(0)}%`;
    summary = fuel.note;
  } else if (fuel.pitStopsRequired > 0) {
    action = fuel.recommendShortFill ? "SHORT_FILL" : "PLAN_PIT";
    badge = fuel.recommendShortFill ? "SHORT-FILL" : `PIT ×${fuel.pitStopsRequired}`;
    summary = fuel.note;
  } else if (rivals.undercutThreat) {
    action = "COVER_UNDERCUT";
    badge = "UNDERCUT";
    summary = "Evaluar cubrir parada del rival";
  } else if (missingData.length > 0) {
    action = "WAIT_DATA";
    badge = "SIN DATOS";
    summary = missingData.join(" · ");
  } else {
    summary = `${tires.note} · ${fuel.note}`;
  }

  return {
    action,
    badge,
    summary,
    warnings,
    missingData,
    tires,
    stint,
    fuel,
    rivals,
  };
}
