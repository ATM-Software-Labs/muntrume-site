/**
 * Muntrume Motorsport · Telemetry Normalization & Lap Comparison Helper.
 */

export function normalizeTelemetryLap(raw = {}) {
  const num = (v) => (v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
  const lapTimeMs = num(raw.lap_time_ms ?? raw.lapTimeMs);
  const fuelPerLap = num(raw.fuel_per_lap ?? raw.fuelPerLap);
  const trackTemp = num(raw.track_temp ?? raw.trackTemp);
  const sectorDeltas = Array.isArray(raw.sector_deltas ?? raw.sectorDeltas)
    ? (raw.sector_deltas ?? raw.sectorDeltas).map((s) => num(s))
    : [];

  return {
    lap_time_ms: lapTimeMs,
    sector_deltas: sectorDeltas,
    fuel_per_lap: fuelPerLap,
    track_temp: trackTemp,
    car: raw.car ? String(raw.car).trim() : "unassigned",
    driver_key: raw.driver_key ? String(raw.driver_key).trim() : "unassigned",
  };
}

export function compareLaps(referenceLap, currentLap) {
  const ref = normalizeTelemetryLap(referenceLap);
  const cur = normalizeTelemetryLap(currentLap);
  const deltaMs =
    ref.lap_time_ms !== null && cur.lap_time_ms !== null
      ? Math.round(cur.lap_time_ms - ref.lap_time_ms)
      : null;
  const fuelDelta =
    ref.fuel_per_lap !== null && cur.fuel_per_lap !== null
      ? Math.round((cur.fuel_per_lap - ref.fuel_per_lap) * 1000) / 1000
      : null;

  return {
    reference: ref,
    current: cur,
    deltaMs,
    fuelDelta,
    faster: deltaMs !== null ? deltaMs < 0 : null,
  };
}

/**
 * Explicit telemetry UI state machine preventing mixed car/track references
 * or stale metrics when no .ibt session is loaded.
 */
export function resolveTelemetryState({
  irsdkConnected = false,
  hasIbtSession = false,
  hasError = false,
  sessionCar = "",
  sessionTrack = "",
  refCar = "",
  refTrack = "",
} = {}) {
  if (hasError) {
    return { state: "error", compatible: false, showMetrics: false };
  }
  if (!hasIbtSession) {
    return {
      state: irsdkConnected ? "idle" : "waiting_irsdk",
      compatible: false,
      showMetrics: false,
    };
  }
  const norm = (s) => String(s || "").trim().toLowerCase();
  const sCar = norm(sessionCar);
  const sTrack = norm(sessionTrack);
  const rCar = norm(refCar);
  const rTrack = norm(refTrack);
  const carMismatch = Boolean(sCar && rCar && sCar !== rCar);
  const trackMismatch = Boolean(sTrack && rTrack && sTrack !== rTrack);
  if (carMismatch || trackMismatch) {
    return {
      state: "mismatch_ref",
      compatible: false,
      showMetrics: true,
      mismatch: { car: carMismatch, track: trackMismatch },
    };
  }
  return { state: "ibt_loaded", compatible: true, showMetrics: true };
}
