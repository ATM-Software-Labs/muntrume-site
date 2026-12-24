export interface TireStrategyResult {
  status: "ready" | "missing_rain";
  note: string;
  currentCompound: "dry" | "inter" | "wet";
  recommendedCompound: "dry" | "inter" | "wet";
  pitNow: boolean;
  hysteresisState: "unknown" | "stable" | "pending_confirmation" | "confirmed";
  projectedGainSec: number;
}

export interface StintDegradationResult {
  status: "ready" | "incomplete";
  note: string;
  usefulLapsRemaining: number | null;
  cliffRisk: "unknown" | "low" | "medium" | "high";
}

export interface FuelStrategyResult {
  status: "ready" | "incomplete";
  note: string;
  targetLapsRemaining: number;
  safetyMarginL: number;
  draftLossReserveL: number;
  fuelNeededLiters: number;
  fuelDeltaLiters: number;
  fuelBadge: string;
  pitStopsRequired: number;
  savePerLap: number;
  liftAndCoastPct: number;
  recommendShortFill: boolean;
}

export interface CompetitorSignalsResult {
  caution: boolean;
  undercutThreat: boolean;
  oppositeStrategy: boolean;
  pitWindowTraffic: number;
  denseTraffic: boolean;
}

export interface RaceStrategyResult {
  action: string;
  badge: string;
  summary: string;
  warnings: string[];
  missingData: string[];
  tires: TireStrategyResult;
  stint: StintDegradationResult;
  fuel: FuelStrategyResult;
  rivals: CompetitorSignalsResult;
}

export function evaluateTireStrategy(input?: Record<string, unknown>): TireStrategyResult;
export function evaluateStintDegradation(input?: Record<string, unknown>): StintDegradationResult;
export function evaluateFuelStrategy(input?: Record<string, unknown>): FuelStrategyResult;
export function evaluateCompetitorSignals(input?: Record<string, unknown>): CompetitorSignalsResult;
export function evaluateRaceStrategy(input?: Record<string, unknown>): RaceStrategyResult;
