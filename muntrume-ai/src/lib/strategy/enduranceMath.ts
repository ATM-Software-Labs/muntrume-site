/**
 * Deterministic endurance strategy maths. The LLM never computes numbers: everything it
 * quotes comes from these pure functions.
 *
 * MODEL ASSUMPTIONS (all configurable through StrategyConfig / TyreModelConfig):
 *  - Fuel per lap and lap time are constant over a stint (averages supplied by the driver/telemetry).
 *  - The car starts the race with a full tank (or with startFuelL when provided).
 *  - A safety reserve (reserveL) is never used for racing laps.
 *  - Timed race: laps = ceil((duration - pitStops * pitLoss) / lapTime), iterated until stable
 *    (the leader finishes the lap in progress when the clock hits zero).
 *  - Splash-and-dash: the final stint is shorter than splashThresholdRatio of a full stint.
 *  - Fuel saving cost: lapTimeCost = lapTime * savedFraction * fuelSaveTimeSensitivity
 *    (lift-and-coast: ~0.15 s per 1 % of fuel on a 100 s lap with the default 0.15).
 *  - Tyre degradation: lap-time loss grows linearly with tyre age
 *    (loss(lap n) = degSecPerLap * (n - 1)), scaled by a track-temperature multiplier.
 */

export interface StrategyConfig {
  floorEpsilon: number;
  splashThresholdRatio: number;
  fuelSaveTimeSensitivity: number;
  maxRealisticSavePct: number;
  maxExtraLapsInMatrix: number;
}

export const DEFAULT_STRATEGY_CONFIG: StrategyConfig = {
  floorEpsilon: 1e-9,
  splashThresholdRatio: 0.35,
  fuelSaveTimeSensitivity: 0.15,
  maxRealisticSavePct: 8,
  maxExtraLapsInMatrix: 3,
};

export type RaceFormat = { kind: "timed"; durationMin: number } | { kind: "laps"; laps: number };

export interface StintInput {
  tankCapacityL: number;
  fuelPerLapL: number;
  lapTimeSec: number;
  reserveL?: number;
}

export interface StintResult {
  usableFuelL: number;
  lapsPerStint: number;
  stintMinutes: number;
  fuelUsedPerStintL: number;
  leftoverFuelL: number;
}

function assertPositive(name: string, v: number): void {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(name + " must be a positive finite number");
}

function round(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

function floorTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.floor(v * f + 1e-9) / f;
}

export function safeFloor(v: number, eps = DEFAULT_STRATEGY_CONFIG.floorEpsilon): number {
  return Math.floor(v + eps);
}

export function computeStint(input: StintInput, cfg: StrategyConfig = DEFAULT_STRATEGY_CONFIG): StintResult {
  assertPositive("tankCapacityL", input.tankCapacityL);
  assertPositive("fuelPerLapL", input.fuelPerLapL);
  assertPositive("lapTimeSec", input.lapTimeSec);
  const reserve = Math.max(0, input.reserveL ?? 0);
  const usable = Math.max(0, input.tankCapacityL - reserve);
  const laps = safeFloor(usable / input.fuelPerLapL, cfg.floorEpsilon);
  const used = laps * input.fuelPerLapL;
  return {
    usableFuelL: round(usable, 3),
    lapsPerStint: laps,
    stintMinutes: round((laps * input.lapTimeSec) / 60, 2),
    fuelUsedPerStintL: round(used, 3),
    leftoverFuelL: round(usable - used, 3),
  };
}

export function pitStopsForLaps(totalLaps: number, lapsPerStint: number, firstStintLaps = lapsPerStint): number {
  if (lapsPerStint <= 0) throw new RangeError("lapsPerStint must be > 0 (tank too small for one lap)");
  if (totalLaps <= firstStintLaps) return 0;
  return Math.ceil((totalLaps - firstStintLaps) / lapsPerStint);
}

export interface RacePlanInput extends StintInput {
  race: RaceFormat;
  pitLossSec: number;
  startFuelL?: number;
}

export interface RacePlan {
  totalLaps: number;
  lapsPerStint: number;
  stintMinutes: number;
  firstStintLaps: number;
  pitStops: number;
  stints: number[];
  finalStintLaps: number;
  splashAndDash: boolean;
  lastStopFuelL: number;
  totalFuelL: number;
  totalPitLossSec: number;
}

export function estimateTimedRaceLaps(durationMin: number, lapTimeSec: number, pitLossSec: number, lapsPerStint: number, firstStintLaps: number): number {
  const duration = durationMin * 60;
  let laps = Math.ceil(duration / lapTimeSec - 1e-9);
  for (let i = 0; i < 25; i++) {
    const stops = pitStopsForLaps(laps, lapsPerStint, firstStintLaps);
    const next = Math.max(1, Math.ceil((duration - stops * pitLossSec) / lapTimeSec - 1e-9));
    if (next === laps) return laps;
    // Oscillation guard: when stops flip between two values keep the larger lap count.
    if (i > 20) return Math.max(next, laps);
    laps = next;
  }
  return laps;
}

export function planRace(input: RacePlanInput, cfg: StrategyConfig = DEFAULT_STRATEGY_CONFIG): RacePlan {
  assertPositive("pitLossSec", input.pitLossSec + 1e-12);
  const stint = computeStint(input, cfg);
  if (stint.lapsPerStint < 1) throw new RangeError("tank capacity is below one lap of fuel");
  const reserve = Math.max(0, input.reserveL ?? 0);
  const startFuel = Math.min(input.tankCapacityL, Math.max(0, input.startFuelL ?? input.tankCapacityL));
  const firstStintLaps = Math.min(stint.lapsPerStint, safeFloor(Math.max(0, startFuel - reserve) / input.fuelPerLapL, cfg.floorEpsilon));

  const totalLaps = input.race.kind === "laps"
    ? Math.max(1, Math.floor(input.race.laps))
    : estimateTimedRaceLaps(input.race.durationMin, input.lapTimeSec, input.pitLossSec, stint.lapsPerStint, Math.max(1, firstStintLaps));

  const pitStops = pitStopsForLaps(totalLaps, stint.lapsPerStint, firstStintLaps);
  const stints: number[] = [];
  let remaining = totalLaps;
  const first = Math.min(remaining, firstStintLaps);
  stints.push(first);
  remaining -= first;
  while (remaining > 0) {
    const s = Math.min(remaining, stint.lapsPerStint);
    stints.push(s);
    remaining -= s;
  }
  const finalStintLaps = stints[stints.length - 1] ?? 0;
  const splashAndDash = pitStops > 0 && finalStintLaps < stint.lapsPerStint * cfg.splashThresholdRatio;
  const lastStopFuelL = pitStops > 0 ? Math.min(input.tankCapacityL, finalStintLaps * input.fuelPerLapL + reserve) : 0;
  return {
    totalLaps,
    lapsPerStint: stint.lapsPerStint,
    stintMinutes: stint.stintMinutes,
    firstStintLaps: first,
    pitStops,
    stints,
    finalStintLaps,
    splashAndDash,
    lastStopFuelL: round(lastStopFuelL, 2),
    totalFuelL: round(totalLaps * input.fuelPerLapL, 2),
    totalPitLossSec: round(pitStops * input.pitLossSec, 1),
  };
}

export interface FuelSaveRow {
  extraLaps: number;
  targetLapsPerStint: number;
  requiredFuelPerLapL: number;
  saveLPerLap: number;
  savePct: number;
  lapTimeCostSec: number;
  pitStops: number;
  stopsSaved: number;
  netRaceTimeGainSec: number;
  feasible: boolean;
}

export interface FuelSavingMatrix {
  baseline: RacePlan;
  rows: FuelSaveRow[];
  /** Saving needed to remove one stop (kills the final splash-and-dash when there is one). */
  removeOneStop: (FuelSaveRow & { relevantForSplash: boolean }) | null;
}

function saveRow(input: RacePlanInput, baseline: RacePlan, targetLaps: number, cfg: StrategyConfig): FuelSaveRow {
  const usable = Math.max(0, input.tankCapacityL - Math.max(0, input.reserveL ?? 0));
  const requiredFpl = floorTo(usable / targetLaps, 3);
  const saveL = Math.max(0, input.fuelPerLapL - requiredFpl);
  const savePct = (saveL / input.fuelPerLapL) * 100;
  const lapCost = input.lapTimeSec * (savePct / 100) * cfg.fuelSaveTimeSensitivity;
  const plan = planRace({ ...input, fuelPerLapL: requiredFpl, lapTimeSec: input.lapTimeSec + lapCost }, cfg);
  const stopsSaved = baseline.pitStops - plan.pitStops;
  const net = stopsSaved * input.pitLossSec - plan.totalLaps * lapCost;
  return {
    extraLaps: targetLaps - baseline.lapsPerStint,
    targetLapsPerStint: targetLaps,
    requiredFuelPerLapL: requiredFpl,
    saveLPerLap: round(saveL, 3),
    savePct: round(savePct, 2),
    lapTimeCostSec: round(lapCost, 3),
    pitStops: plan.pitStops,
    stopsSaved,
    netRaceTimeGainSec: round(net, 1),
    feasible: savePct <= cfg.maxRealisticSavePct,
  };
}

export function fuelSavingMatrix(input: RacePlanInput, cfg: StrategyConfig = DEFAULT_STRATEGY_CONFIG): FuelSavingMatrix {
  const baseline = planRace(input, cfg);
  const rows: FuelSaveRow[] = [];
  for (let k = 1; k <= cfg.maxExtraLapsInMatrix; k++) rows.push(saveRow(input, baseline, baseline.lapsPerStint + k, cfg));
  let removeOneStop: FuelSavingMatrix["removeOneStop"] = null;
  if (baseline.pitStops > 0) {
    // With S stops there are S+1 stints; with S-1 stops every stint must cover ceil(total / S) laps.
    const target = Math.ceil(baseline.totalLaps / baseline.pitStops);
    if (target > baseline.lapsPerStint) {
      removeOneStop = { ...saveRow(input, baseline, target, cfg), relevantForSplash: baseline.splashAndDash };
    }
  }
  return { baseline, rows, removeOneStop };
}

export interface TyreModelConfig {
  baseDegSecPerLap: number;
  optimalTrackTempC: number;
  hotSensitivityPerC: number;
  coldSensitivityPerC: number;
  baseWearPctPerLap: number;
  wearHotSensitivityPerC: number;
  maxWearPct: number;
  coldWindowBelowC: number;
  hotWindowAboveC: number;
  tyresInParallelWithFuel: boolean;
}

export const DEFAULT_TYRE_MODEL: TyreModelConfig = {
  baseDegSecPerLap: 0.03,
  optimalTrackTempC: 30,
  hotSensitivityPerC: 0.04,
  coldSensitivityPerC: 0.015,
  baseWearPctPerLap: 1.0,
  wearHotSensitivityPerC: 0.02,
  maxWearPct: 70,
  coldWindowBelowC: 8,
  hotWindowAboveC: 8,
  tyresInParallelWithFuel: false,
};

export type ThermalWindow = "cold" | "optimal" | "hot";

export interface TyreDegradation {
  thermalWindow: ThermalWindow;
  degMultiplier: number;
  degSecPerLap: number;
  wearPctPerLap: number;
  singleStintLossSec: number;
  doubleStintExtraLossSec: number;
  wearAfterSingleStintPct: number;
  wearAfterDoubleStintPct: number;
}

export function estimateTyreDegradation(input: { trackTempC: number; lapsPerStint: number }, cfg: TyreModelConfig = DEFAULT_TYRE_MODEL): TyreDegradation {
  const delta = input.trackTempC - cfg.optimalTrackTempC;
  const mult = delta >= 0 ? 1 + delta * cfg.hotSensitivityPerC : 1 + -delta * cfg.coldSensitivityPerC;
  const wearMult = Math.max(0.5, 1 + delta * cfg.wearHotSensitivityPerC);
  const deg = cfg.baseDegSecPerLap * mult;
  const L = Math.max(0, Math.floor(input.lapsPerStint));
  const wear = cfg.baseWearPctPerLap * wearMult;
  const window: ThermalWindow = delta < -cfg.coldWindowBelowC ? "cold" : delta > cfg.hotWindowAboveC ? "hot" : "optimal";
  return {
    thermalWindow: window,
    degMultiplier: round(mult, 3),
    degSecPerLap: round(deg, 4),
    wearPctPerLap: round(wear, 3),
    // sum_{n=1..L} deg*(n-1)
    singleStintLossSec: round((deg * L * (L - 1)) / 2, 2),
    // second stint on used tyres vs fresh tyres: deg * L^2 extra
    doubleStintExtraLossSec: round(deg * L * L, 2),
    wearAfterSingleStintPct: round(wear * L, 1),
    wearAfterDoubleStintPct: round(wear * 2 * L, 1),
  };
}

export interface TyreDecisionInput {
  trackTempC: number;
  lapsPerStint: number;
  tyreChangeTimeSec: number;
  fuelingTimeSec: number;
}

export interface TyreDecision {
  decision: "double_stint" | "change_tyres";
  degradation: TyreDegradation;
  tyreChangeTimeCostSec: number;
  doubleStintTimeLossSec: number;
  netGainOfDoubleStintSec: number;
  reasons: string[];
}

export function recommendTyreStrategy(input: TyreDecisionInput, cfg: TyreModelConfig = DEFAULT_TYRE_MODEL): TyreDecision {
  const degradation = estimateTyreDegradation(input, cfg);
  const changeCost = cfg.tyresInParallelWithFuel ? Math.max(0, input.tyreChangeTimeSec - input.fuelingTimeSec) : Math.max(0, input.tyreChangeTimeSec);
  const loss = degradation.doubleStintExtraLossSec;
  const reasons: string[] = [];
  const wearOk = degradation.wearAfterDoubleStintPct <= cfg.maxWearPct;
  if (!wearOk) reasons.push("WEAR_LIMIT_EXCEEDED");
  if (degradation.thermalWindow === "hot") reasons.push("HOT_TRACK_HIGH_DEG");
  if (degradation.thermalWindow === "cold") reasons.push("COLD_TRACK_GRAINING_RISK");
  const timeOk = loss < changeCost;
  reasons.push(timeOk ? "DOUBLE_STINT_LOSS_BELOW_TYRE_CHANGE_TIME" : "TYRE_CHANGE_CHEAPER_THAN_DEGRADATION");
  return {
    decision: wearOk && timeOk ? "double_stint" : "change_tyres",
    degradation,
    tyreChangeTimeCostSec: round(changeCost, 2),
    doubleStintTimeLossSec: loss,
    netGainOfDoubleStintSec: round(changeCost - loss, 2),
    reasons,
  };
}

export interface StrategyInput extends RacePlanInput {
  trackTempC: number;
  tyreChangeTimeSec: number;
  fuelRateLps: number;
}

export interface StrategyReport {
  stint: StintResult;
  plan: RacePlan;
  fuelSaving: FuelSavingMatrix;
  tyres: TyreDecision;
  fuelingTimeSec: number;
  assumptions: { strategy: StrategyConfig; tyreModel: TyreModelConfig };
}

export function computeStrategy(input: StrategyInput, cfg: StrategyConfig = DEFAULT_STRATEGY_CONFIG, tyreCfg: TyreModelConfig = DEFAULT_TYRE_MODEL): StrategyReport {
  assertPositive("fuelRateLps", input.fuelRateLps);
  const stint = computeStint(input, cfg);
  const plan = planRace(input, cfg);
  const fuelSaving = fuelSavingMatrix(input, cfg);
  const fuelingTimeSec = round(stint.fuelUsedPerStintL / input.fuelRateLps, 1);
  const tyres = recommendTyreStrategy({ trackTempC: input.trackTempC, lapsPerStint: stint.lapsPerStint, tyreChangeTimeSec: input.tyreChangeTimeSec, fuelingTimeSec }, tyreCfg);
  return { stint, plan, fuelSaving, tyres, fuelingTimeSec, assumptions: { strategy: cfg, tyreModel: tyreCfg } };
}
