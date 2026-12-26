export const VALID_ZONES = new Set(["hood", "doors", "roof", "rearWing", "sideSkirts"]);
export const VALID_BLEND_MODES = new Set(["normal", "multiply", "screen"]);

export const DEFAULT_PRESETS = ["franjas", "endurance", "retro", "stealth", "winter-stint"];

export const MAX_LOGO_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateManifest(manifest) {
  const errors = [];
  const warnings = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["Manifest must be an object"], warnings };
  }
  if (!manifest.carId || typeof manifest.carId !== "string") {
    errors.push("Missing carId");
  }
  if (!manifest.templateVersion || typeof manifest.templateVersion !== "string") {
    errors.push("Missing templateVersion");
  }
  if (!Array.isArray(manifest.slots)) {
    errors.push("slots must be an array");
    return { valid: errors.length === 0, errors, warnings };
  }
  for (const s of manifest.slots) {
    if (!s.id || typeof s.id !== "string") errors.push("Slot missing id");
    if (!VALID_ZONES.has(s.zone)) errors.push(`Invalid zone: ${s.zone}`);
    if (!VALID_BLEND_MODES.has(s.blendMode)) errors.push(`Invalid blendMode: ${s.blendMode}`);
    for (const k of ["x", "y", "width", "height"]) {
      if (typeof s[k] !== "number" || s[k] < 0 || s[k] > 1) {
        errors.push(`Slot ${s.id} has out-of-range ${k}: ${s[k]}`);
      }
    }
    if (s.safeZone === false) {
      warnings.push(`Slot ${s.id} overlaps official iRacing number zone`);
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function exportPathsForCar(carId, proMode = false) {
  const safeId = String(carId || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const baseDir = `Documents/iRacing/paints/${safeId}`;
  const files = [`${baseDir}/car_${safeId}.tga`, `${baseDir}/car_${safeId}.png`, `${baseDir}/manifest.json`];
  if (proMode) files.push(`${baseDir}/car_spec_${safeId}.tga`);
  return { baseDir, files };
}
