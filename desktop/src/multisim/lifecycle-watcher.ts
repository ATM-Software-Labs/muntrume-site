/**
 * Zero-Touch Setup Lifecycle Watcher & Telemetry <-> Setup RAG Interface for Muntrume AI.
 * Automatically marks previous setup versions as "legacy" on physics patch or season rollover.
 */
import type { CanonicalSetup, CanonicalTelemetry, SimId } from "./canonical-types";

export interface SetupRolloverPolicy {
  sim: SimId;
  activeSeasonTag: string;
  activePhysicsBuild?: string;
}

export function applySetupLifecyclePolicy(
  setups: readonly CanonicalSetup[],
  policy: SetupRolloverPolicy,
): CanonicalSetup[] {
  return setups.map((s) => {
    if (s.sim !== policy.sim || s.lifecycle === "archived") return s;
    const seasonMismatch = Boolean(policy.activeSeasonTag && s.seasonTag && s.seasonTag !== policy.activeSeasonTag);
    const buildMismatch = Boolean(
      policy.activePhysicsBuild && s.physicsBuild && s.physicsBuild !== policy.activePhysicsBuild,
    );
    if (seasonMismatch || buildMismatch) {
      return { ...s, lifecycle: "legacy" };
    }
    return s;
  });
}

/**
 * Structured anonymized context passed from MMT Sync to Muntrume AI (EU AI Act zero-retention).
 */
export interface TelemetryToSetupRagContext {
  sim: SimId;
  carId: string;
  trackId: string;
  activeSetup: Pick<CanonicalSetup, "id" | "format" | "accessMode" | "tyreColdKpa" | "aero" | "brakes" | "fuelLiters">;
  stintSummary: {
    lapsAnalyzed: number;
    bestLapSec: number | null;
    avgSectorTimesSec: number[];
    peakTyreTempC?: CanonicalTelemetry["tyreTempC"];
    fuelBurnPerLapLiters?: number;
  };
  /** True when Muntrume AI may output a directly patchable file (.svm / .json); false for iRacing .sto. */
  canGeneratePatchFile: boolean;
}
