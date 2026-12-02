/**
 * Assetto Corsa EVO (AC EVO) Adapter — Direct JSON setup read/generate/modify + telemetry.
 */
import type { CanonicalSetup, CanonicalTelemetry, SimAdapter } from "../canonical-types";

export const acevoAdapter: SimAdapter = {
  sim: "acevo",
  supportedFormats: ["json"],
  accessMode: "read-write",

  parseSetup(fileName, content, meta = {}): CanonicalSetup {
    const text = typeof content === "string" ? content : new TextDecoder("utf-8").decode(content);
    let parsed: Record<string, any> = {};
    try {
      parsed = JSON.parse(text);
    } catch {}
    return {
      id: meta.id || `acevo:${fileName.toLowerCase()}`,
      sim: "acevo",
      format: "json",
      accessMode: "read-write",
      lifecycle: meta.lifecycle || "active",
      carId: meta.carId || String(parsed.carName || "unknown"),
      carName: meta.carName || String(parsed.carName || "AC EVO Car"),
      trackId: meta.trackId || String(parsed.trackName || "unknown"),
      trackName: meta.trackName || String(parsed.trackName || "Unknown Track"),
      seasonTag: meta.seasonTag || "2026",
      fileName,
      updatedAtIso: meta.updatedAtIso || new Date().toISOString(),
      tyreColdKpa: parsed.tyres?.coldPressureKpa,
      aero: parsed.aero,
      brakes: parsed.brakes,
      fuelLiters: typeof parsed.fuelLiters === "number" ? parsed.fuelLiters : undefined,
      rawText: text,
    };
  },

  serializeSetup(setup): string {
    let base: Record<string, any> = {};
    if (setup.rawText) {
      try {
        base = JSON.parse(setup.rawText);
      } catch {}
    }
    const merged = {
      ...base,
      carName: setup.carName,
      trackName: setup.trackName,
      tyres: { ...(base.tyres || {}), ...(setup.tyreColdKpa ? { coldPressureKpa: setup.tyreColdKpa } : {}) },
      aero: { ...(base.aero || {}), ...(setup.aero || {}) },
      brakes: { ...(base.brakes || {}), ...(setup.brakes || {}) },
      ...(typeof setup.fuelLiters === "number" ? { fuelLiters: setup.fuelLiters } : {}),
    };
    return JSON.stringify(merged, null, 2);
  },

  normalizeTelemetry(raw): CanonicalTelemetry {
    return {
      sim: "acevo",
      timestampMs: Number(raw.timestampMs || Date.now()),
      carId: String(raw.carId || "unknown"),
      trackId: String(raw.trackId || "unknown"),
      sessionType: "unknown",
      lap: Number(raw.lap || 0),
      lapDistPct: Number(raw.normalizedCarPosition || raw.lapDistPct || 0),
      speedKmh: Number(raw.speedKmh || 0),
      rpm: Number(raw.rpms || raw.rpm || 0),
      gear: Number(raw.gear || 0),
      throttle: Number(raw.gas || raw.throttle || 0),
      brake: Number(raw.brake || 0),
      steeringRad: Number(raw.steerAngle || raw.steeringRad || 0),
      fuelLiters: Number(raw.fuel || raw.fuelLiters || 0),
      sectorTimesSec: Array.isArray(raw.sectorTimesSec) ? raw.sectorTimesSec.map(Number) : [],
      bestLapSec: typeof raw.bestLapSec === "number" ? raw.bestLapSec : null,
      lastLapSec: typeof raw.lastLapSec === "number" ? raw.lastLapSec : null,
    };
  },
};
