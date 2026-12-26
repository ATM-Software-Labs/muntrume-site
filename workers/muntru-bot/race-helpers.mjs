export function calcStintFuel({ laps, fuelPerLap, safetyLaps = 1 }) {
  if (!Number.isFinite(laps) || laps <= 0 || !Number.isFinite(fuelPerLap) || fuelPerLap <= 0) {
    return { ok: false, error: "Invalid laps or fuelPerLap" };
  }
  const base = laps * fuelPerLap;
  const reserve = Math.max(0, safetyLaps) * fuelPerLap;
  return {
    ok: true,
    base: Number(base.toFixed(2)),
    reserve: Number(reserve.toFixed(2)),
    total: Number((base + reserve).toFixed(2)),
    recommendedLitres: Math.ceil(base + reserve),
  };
}

export function compareBop(a, b) {
  if (!a || !b) return { ok: false, error: "Missing car entries" };
  return {
    ok: true,
    deltaKg: Number(((a.weightKg ?? 0) - (b.weightKg ?? 0)).toFixed(1)),
    deltaPowerPct: Number(((a.powerPct ?? 100) - (b.powerPct ?? 100)).toFixed(2)),
    summary: `${a.name} vs ${b.name}: ${((a.weightKg ?? 0) - (b.weightKg ?? 0)).toFixed(1)} kg`,
  };
}

export function checkDriversSnapshotAge(updatedAt, now = new Date(), maxDays = 7) {
  const ts = Date.parse(updatedAt);
  if (!Number.isFinite(ts)) return { status: "stale", ageDays: Infinity };
  const ageDays = Math.floor((now.getTime() - ts) / 86_400_000);
  return {
    status: ageDays <= maxDays ? "fresh" : "stale",
    ageDays: Math.max(0, ageDays),
  };
}

export function validateSetupCompat(setup, target) {
  if (!setup?.carId || !target?.carId) return { compatible: false, reason: "missing_car" };
  if (setup.carId.toLowerCase() !== target.carId.toLowerCase()) {
    return { compatible: false, reason: "car_mismatch" };
  }
  if (target.condition && setup.condition && setup.condition !== target.condition) {
    return { compatible: false, reason: "condition_mismatch" };
  }
  const label = setup.profile === "qual" ? "Quali" : setup.profile === "wet" ? "Stint/Lluvia" : "Base";
  return { compatible: true, profile: label };
}
