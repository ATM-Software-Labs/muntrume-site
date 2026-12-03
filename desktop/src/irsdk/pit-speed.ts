/**
 * Pit-lane speed limit from iRacing SessionInfo YAML.
 *
 * The only numeric limit in the SDK session string is
 * `WeekendInfo.TrackPitSpeedLimit` (for example "72.00 kph" or "45.00 mph").
 * DriverInfo has `DriverPitTrkPct` (stall position on the track, 0–1), not a speed.
 * Telemetry `PitSpeedLimiter` / `EngineWarnings` bit 0x10 and `dcPitSpeedLimiterToggle`
 * are booleans (limiter engaged / driver toggle), not a car-specific limit.
 * No car-specific numeric pit-limit field is parsed because the SDK does not publish one.
 *
 * Values are normalised to m/s. Display uses the user's saved unit, then iRacing
 * `DisplayUnits` (0 English / mph, 1 Metric / km/h), then the unit written in the YAML.
 */

export type SpeedUnit = "kmh" | "mph";

export const SPEED_UNIT_STORAGE_KEY = "mmt-speed-unit";

const MPS_PER_KMH = 1 / 3.6;
const MPS_PER_MPH = 0.44704;
const KMH_PER_MPS = 3.6;
const MPH_PER_MPS = 2.2369362920544;

export interface ParsedPitSpeedLimit {
  /** Limit in metres per second. */
  metersPerSecond: number;
  /** Unit as published by iRacing in the YAML string. */
  sourceUnit: SpeedUnit;
  /** Original numeric value before conversion. */
  sourceValue: number;
}

export function parseTrackPitSpeedLimit(raw: string | null | undefined): ParsedPitSpeedLimit | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  s = s.toLowerCase().replace(/,/g, ".");
  const match = s.match(/(-?\d+(?:\.\d+)?)\s*(kph|km\/h|kmh|mph|mps|m\/s)?/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0 || value > 250) return null;
  const token = (match[2] || "kph").toLowerCase();
  if (token === "mph") {
    return { metersPerSecond: value * MPS_PER_MPH, sourceUnit: "mph", sourceValue: value };
  }
  if (token === "mps" || token === "m/s") {
    return { metersPerSecond: value, sourceUnit: "kmh", sourceValue: value * KMH_PER_MPS };
  }
  return { metersPerSecond: value * MPS_PER_KMH, sourceUnit: "kmh", sourceValue: value };
}

export function readUserSpeedUnit(): SpeedUnit | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const v = localStorage.getItem(SPEED_UNIT_STORAGE_KEY);
    if (v === "mph" || v === "kmh") return v;
  } catch {
    // private mode
  }
  return null;
}

export function writeUserSpeedUnit(unit: SpeedUnit): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SPEED_UNIT_STORAGE_KEY, unit);
  } catch {
    // ignore
  }
}

/**
 * iRacing `DisplayUnits`: 0 = English (mph), 1 = Metric (km/h). Missing/other → ignore.
 */
export function resolveDisplayUnit(
  userUnit: SpeedUnit | null | undefined,
  displayUnits: number | null | undefined,
  sourceUnit: SpeedUnit | null | undefined,
): SpeedUnit {
  if (userUnit === "mph" || userUnit === "kmh") return userUnit;
  if (displayUnits === 0) return "mph";
  if (displayUnits === 1) return "kmh";
  if (sourceUnit === "mph" || sourceUnit === "kmh") return sourceUnit;
  return "kmh";
}

export function unitSuffix(unit: SpeedUnit): string {
  return unit === "mph" ? "mph" : "km/h";
}

export function mpsToUnit(mps: number, unit: SpeedUnit): number {
  return unit === "mph" ? mps * MPH_PER_MPS : mps * KMH_PER_MPS;
}

export function formatSpeedNumber(mps: number | null | undefined, unit: SpeedUnit): string {
  if (mps == null || !Number.isFinite(mps) || mps <= 0) return "—";
  return String(Math.round(mpsToUnit(mps, unit)));
}

/** Headroom below the limit before the amber brake cue. Scales with the real limit. */
export function brakingMarginMps(limitMps: number): number {
  if (!Number.isFinite(limitMps) || limitMps <= 0) return 0;
  return Math.max(1.2, limitMps * 0.06);
}
