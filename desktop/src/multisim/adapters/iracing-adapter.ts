/**
 * iRacing Adapter — STRICTLY READ-ONLY METADATA for encrypted .sto binaries + .ibt telemetry normalization.
 * NEVER patches or mutates internal bytes of .sto files.
 */
import type { CanonicalSetup, CanonicalTelemetry, SimAdapter } from "../canonical-types";

export const iracingAdapter: SimAdapter = {
  sim: "iracing",
  supportedFormats: ["sto"],
  accessMode: "readonly-metadata",

  parseSetup(fileName, _content, meta = {}): CanonicalSetup {
    const clean = fileName.replace(/\.sto$/i, "");
    const parts = clean.split("_");
    return {
      id: meta.id || `iracing:${clean.toLowerCase()}`,
      sim: "iracing",
      format: "sto",
      accessMode: "readonly-metadata",
      lifecycle: meta.lifecycle || "active",
      carId: meta.carId || parts[1]?.toLowerCase() || "unknown",
      carName: meta.carName || parts[1] || "iRacing Car",
      trackId: meta.trackId || parts[2]?.toLowerCase() || "unknown",
      trackName: meta.trackName || parts[2] || "Unknown Track",
      seasonTag: meta.seasonTag || "2026 S4",
      physicsBuild: meta.physicsBuild,
      fileName,
      sha256: meta.sha256,
      updatedAtIso: meta.updatedAtIso || new Date().toISOString(),
    };
  },

  normalizeTelemetry(raw): CanonicalTelemetry {
    return {
      sim: "iracing",
      timestampMs: Number(raw.timestampMs || Date.now()),
      carId: String(raw.carId || "unknown"),
      trackId: String(raw.trackId || "unknown"),
      sessionType: (raw.sessionType as CanonicalTelemetry["sessionType"]) || "unknown",
      lap: Number(raw.lap || 0),
      lapDistPct: Number(raw.lapDistPct || 0),
      speedKmh: Number(raw.speedKmh || 0),
      rpm: Number(raw.rpm || 0),
      gear: Number(raw.gear || 0),
      throttle: Number(raw.throttle || 0),
      brake: Number(raw.brake || 0),
      steeringRad: Number(raw.steeringRad || 0),
      fuelLiters: Number(raw.fuelLiters || 0),
      sectorTimesSec: Array.isArray(raw.sectorTimesSec) ? raw.sectorTimesSec.map(Number) : [],
      bestLapSec: typeof raw.bestLapSec === "number" ? raw.bestLapSec : null,
      lastLapSec: typeof raw.lastLapSec === "number" ? raw.lastLapSec : null,
    };
  },
};
