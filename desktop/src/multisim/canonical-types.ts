/**
 * MMT Sync — Multi-Simulator Canonical Schema (Adapter Pattern)
 * Decouples iRacing, Le Mans Ultimate (LMU), Assetto Corsa EVO (AC EVO),
 * Automobilista 2 (AMS2), and rFactor 2 behind a single strict TypeScript contract.
 */

export type SimId = "iracing" | "lmu" | "rf2" | "acevo" | "ams2";
export type SetupFormat = "sto" | "svm" | "json" | "bin";
export type SetupAccessMode = "readonly-metadata" | "read-write";
export type SetupLifecycleState = "active" | "legacy" | "archived";

export interface TyreCornerValues {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

export interface CanonicalSetup {
  id: string;
  sim: SimId;
  format: SetupFormat;
  /** iRacing .sto is strictly "readonly-metadata" (never patch encrypted bytes). */
  accessMode: SetupAccessMode;
  lifecycle: SetupLifecycleState;
  carId: string;
  carName: string;
  trackId: string;
  trackName: string;
  seasonTag: string;
  physicsBuild?: string;
  fileName: string;
  sha256?: string;
  updatedAtIso: string;
  /** Normalized mechanical parameters (populated for open formats .svm / .json or parsed metadata). */
  tyreColdKpa?: Partial<TyreCornerValues>;
  aero?: {
    frontWing?: number;
    rearWing?: number;
    rideHeightFrontMm?: number;
    rideHeightRearMm?: number;
  };
  brakes?: {
    biasPct?: number;
    pressurePct?: number;
  };
  fuelLiters?: number;
  rawText?: string;
}

export interface CanonicalTelemetry {
  sim: SimId;
  timestampMs: number;
  carId: string;
  trackId: string;
  sessionType: "practice" | "qualify" | "race" | "replay" | "unknown";
  lap: number;
  lapDistPct: number;
  speedKmh: number;
  rpm: number;
  gear: number;
  throttle: number;
  brake: number;
  steeringRad: number;
  fuelLiters: number;
  tyreTempC?: Partial<TyreCornerValues>;
  tyrePressureKpa?: Partial<TyreCornerValues>;
  sectorTimesSec: number[];
  bestLapSec: number | null;
  lastLapSec: number | null;
}

export interface SimAdapter {
  readonly sim: SimId;
  readonly supportedFormats: readonly SetupFormat[];
  readonly accessMode: SetupAccessMode;
  /** Parse setup metadata (and parameters for open formats). */
  parseSetup(fileName: string, content: Uint8Array | string, meta?: Partial<CanonicalSetup>): CanonicalSetup;
  /** Serialize back to disk ONLY for open formats (.svm, .json). Throws on readonly-metadata sims. */
  serializeSetup?(setup: CanonicalSetup): string;
  /** Normalize a raw simulator telemetry frame into CanonicalTelemetry. */
  normalizeTelemetry(rawFrame: Record<string, unknown>): CanonicalTelemetry;
}
