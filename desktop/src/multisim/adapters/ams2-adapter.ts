/**
 * Automobilista 2 (AMS2) Adapter — Project CARS 2 Shared Memory API telemetry + read-only setup metadata.
 */
import type { CanonicalSetup, CanonicalTelemetry, SimAdapter } from "../canonical-types";

export const ams2Adapter: SimAdapter = {
  sim: "ams2",
  supportedFormats: ["bin"],
  accessMode: "readonly-metadata",

  parseSetup(fileName, _content, meta = {}): CanonicalSetup {
    return {
      id: meta.id || `ams2:${fileName.toLowerCase()}`,
      sim: "ams2",
      format: "bin",
      accessMode: "readonly-metadata",
      lifecycle: meta.lifecycle || "active",
      carId: meta.carId || "unknown",
      carName: meta.carName || "AMS2 Car",
      trackId: meta.trackId || "unknown",
      trackName: meta.trackName || "Unknown Track",
      seasonTag: meta.seasonTag || "2026",
      fileName,
      updatedAtIso: meta.updatedAtIso || new Date().toISOString(),
    };
  },

  normalizeTelemetry(raw): CanonicalTelemetry {
    return {
      sim: "ams2",
      timestampMs: Number(raw.timestampMs || Date.now()),
      carId: String(raw.mCarName || raw.carId || "unknown"),
      trackId: String(raw.mTrackLocation || raw.trackId || "unknown"),
      sessionType: "unknown",
      lap: Number(raw.mLapsCompleted || raw.lap || 0),
      lapDistPct: Number(raw.lapDistPct || 0),
      speedKmh: Number(raw.mSpeed ? Number(raw.mSpeed) * 3.6 : raw.speedKmh || 0),
      rpm: Number(raw.mRpm || raw.rpm || 0),
      gear: Number(raw.mGear || raw.gear || 0),
      throttle: Number(raw.mThrottle || raw.throttle || 0),
      brake: Number(raw.mBrake || raw.brake || 0),
      steeringRad: Number(raw.mSteering || raw.steeringRad || 0),
      fuelLiters: Number(raw.mFuelLevel || raw.fuelLiters || 0),
      sectorTimesSec: Array.isArray(raw.sectorTimesSec) ? raw.sectorTimesSec.map(Number) : [],
      bestLapSec: typeof raw.bestLapSec === "number" ? raw.bestLapSec : null,
      lastLapSec: typeof raw.lastLapSec === "number" ? raw.lastLapSec : null,
    };
  },
};
