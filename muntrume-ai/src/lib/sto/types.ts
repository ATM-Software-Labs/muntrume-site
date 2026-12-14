export type Corner = "fl" | "fr" | "rl" | "rr";
export type Axle = "front" | "rear";
export type CarClass = "GT3" | "GTP" | "LMP2" | "GT4" | "Formula" | "unknown";

/** Canonical, physically normalised value: numbers are already in canonical units (kPa, mm, deg, N/mm, L, Nm, %). */
export type ParamValue = number | string;
/** Flat canonical parameter map, e.g. "corner.fl.coldPressureKpa" -> 165.5. This is what the hash is computed from. */
export type SetupParams = Record<string, ParamValue>;

export const CORNERS: readonly Corner[] = ["fl", "fr", "rl", "rr"];
export const AXLES: readonly Axle[] = ["front", "rear"];

export function axleOf(corner: Corner): Axle {
  return corner === "fl" || corner === "fr" ? "front" : "rear";
}

export interface CornerSetup {
  coldPressureKpa: number | null;
  coldPressurePsi: number | null;
  camberDeg: number | null;
  casterDeg: number | null;
  toeMm: number | null;
  toeDeg: number | null;
  rideHeightMm: number | null;
  springPerchOffsetMm: number | null;
  springRateNmm: number | null;
}

export interface AeroSetup {
  frontRideHeightMm: number | null;
  rearRideHeightMm: number | null;
  rakeMm: number | null;
  rearWingDeg: number | null;
  frontWingDeg: number | null;
}

export interface ChassisSetup {
  frontArb: ParamValue | null;
  rearArb: ParamValue | null;
  frontArbBlades: ParamValue | null;
  rearArbBlades: ParamValue | null;
  frontHeaveSpringNmm: number | null;
  rearHeaveSpringNmm: number | null;
  brakeBiasPct: number | null;
}

export interface DrivetrainSetup {
  diffPreloadNm: number | null;
  clutchPlates: number | null;
  tc1: number | null;
  tc2: number | null;
  abs: number | null;
  engineMap: ParamValue | null;
  fuelL: number | null;
  hybridDeployMode: ParamValue | null;
}

export type BlockStatus = "ok" | "partial" | "failed";

export interface BlockReport {
  offset: number;
  header: string;
  status: BlockStatus;
  compressedBytes: number;
  inflatedBytes: number;
  textual: boolean;
  error?: string;
}

export interface SetupMeta {
  carClass: CarClass;
  carName: string | null;
  trackName: string | null;
  source: "sto" | "text" | "params";
  blocks: BlockReport[];
  warnings: string[];
  unknownParams: string[];
  notes?: string;
}

export interface ParsedSetup {
  canonicalVersion: string;
  setupHash: string;
  tyres: Record<Corner, CornerSetup>;
  aero: AeroSetup;
  chassis: ChassisSetup;
  drivetrain: DrivetrainSetup;
  params: SetupParams;
  meta: SetupMeta;
}
