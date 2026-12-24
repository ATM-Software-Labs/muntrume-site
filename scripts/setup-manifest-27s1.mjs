/**
 * Pure, read-only validator and manifest builder for Muntrume Motorsport 27S1 setups.
 * Never modifies or deletes any .sto file on disk.
 *
 * Expected path format:
 *   <SEASON>/WEEK <NN>/<Track>/MMT_<CAR>_<TRACK>_<SESSION>[_<W>][_SAFE][_<EXTRA>].sto
 * Example:
 *   27S1/WEEK 01/Monza/MMT_AM_GT3_MNZ_Q_W_SAFE.sto
 */

export const EXPECTED_SEASON_DEFAULT = "27S1";

export const MMT_ROSTER = Object.freeze([
  Object.freeze({ dorsal: "#16", driver: "Alberto Trujillo", car: "Ford Mustang GT3", carCodes: Object.freeze(["FM", "MST", "MUSTANG", "FRD"]) }),
  Object.freeze({ dorsal: "#1", driver: "Mateo Berbis", car: "Porsche 911 GT3 R", carCodes: Object.freeze(["P992", "POR", "PORSCHE", "992"]) }),
  Object.freeze({ dorsal: "#22", driver: "Eduardo", car: "McLaren 720S GT3", carCodes: Object.freeze(["MCL", "720S", "MCLAREN"]) }),
]);

/**
 * 10 base variants + extra Track Titan variants with local strategy-engine defaults.
 */
export const SETUP_VARIANT_MATRIX = Object.freeze({
  Q: Object.freeze({ kind: "base", session: "Q", wet: false, safe: false, extra: null, safetyMarginL: 0.2, draftLossReserveLaps: 0, tireHysteresisConfirmLaps: 2 }),
  Q_SAFE: Object.freeze({ kind: "base", session: "Q", wet: false, safe: true, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 1, tireHysteresisConfirmLaps: 2 }),
  Q_W: Object.freeze({ kind: "base", session: "Q", wet: true, safe: false, extra: null, safetyMarginL: 0.2, draftLossReserveLaps: 0, tireHysteresisConfirmLaps: 2 }),
  Q_W_SAFE: Object.freeze({ kind: "base", session: "Q", wet: true, safe: true, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 1, tireHysteresisConfirmLaps: 2 }),
  R: Object.freeze({ kind: "base", session: "R", wet: false, safe: false, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 2 }),
  R_SAFE: Object.freeze({ kind: "base", session: "R", wet: false, safe: true, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 3 }),
  R_W: Object.freeze({ kind: "base", session: "R", wet: true, safe: false, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 1, tireHysteresisConfirmLaps: 2 }),
  R_W_SAFE: Object.freeze({ kind: "base", session: "R", wet: true, safe: true, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 3 }),
  END: Object.freeze({ kind: "base", session: "END", wet: false, safe: false, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 3 }),
  END_W: Object.freeze({ kind: "base", session: "END", wet: true, safe: false, extra: null, safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 3 }),
  // Track Titan extras
  R_FUEL: Object.freeze({ kind: "extra", session: "R", wet: false, safe: false, extra: "FUEL", safetyMarginL: 0.2, draftLossReserveLaps: 1, tireHysteresisConfirmLaps: 2 }),
  R_LOWDRAG: Object.freeze({ kind: "extra", session: "R", wet: false, safe: false, extra: "LOWDRAG", safetyMarginL: 0.4, draftLossReserveLaps: 3, tireHysteresisConfirmLaps: 2 }),
  END_HOT: Object.freeze({ kind: "extra", session: "END", wet: false, safe: false, extra: "HOT", safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 3 }),
  MIX: Object.freeze({ kind: "extra", session: "MIX", wet: true, safe: true, extra: "MIX", safetyMarginL: 0.4, draftLossReserveLaps: 2, tireHysteresisConfirmLaps: 2 }),
});

export const BASE_VARIANT_KEYS = Object.freeze(
  Object.entries(SETUP_VARIANT_MATRIX)
    .filter(([, v]) => v.kind === "base")
    .map(([k]) => k)
);

const PATH_RE = /^(?<season>\d{2}S[1-4])\/WEEK (?<week>\d{2})\/(?<trackFolder>[^/]+)\/(?<file>MMT_[A-Z0-9_]+\.sto)$/i;
const FILE_RE = /^MMT_(?<car>[A-Z0-9]+(?:_GT3|_GTP|_LMP2)?)_(?<track>[A-Z0-9]+)_(?<session>Q|R|END|MIX)(?<rest>(?:_[A-Z0-9]+)*)\.sto$/i;

export function parseSetupPath(rawPath) {
  const normalized = String(rawPath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const pathMatch = normalized.match(PATH_RE);
  if (!pathMatch || !pathMatch.groups) {
    return { ok: false, path: normalized, reason: "invalid_path_format" };
  }

  const { season, week, trackFolder, file } = pathMatch.groups;
  const fileMatch = file.match(FILE_RE);
  if (!fileMatch || !fileMatch.groups) {
    return { ok: false, path: normalized, season: season.toUpperCase(), week, trackFolder, file, reason: "invalid_filename_format" };
  }

  const carCode = fileMatch.groups.car.toUpperCase();
  const trackCode = fileMatch.groups.track.toUpperCase();
  const session = fileMatch.groups.session.toUpperCase();
  const tokens = fileMatch.groups.rest ? fileMatch.groups.rest.slice(1).toUpperCase().split("_").filter(Boolean) : [];

  const wet = tokens.includes("W");
  const safe = tokens.includes("SAFE");
  const extraTokens = tokens.filter((t) => t !== "W" && t !== "SAFE");
  const extra = extraTokens.length > 0 ? extraTokens.join("_") : null;

  let variantKey = session;
  if (session === "MIX") {
    variantKey = "MIX";
  } else {
    if (wet) variantKey += "_W";
    if (safe) variantKey += "_SAFE";
    if (extra) variantKey += `_${extra}`;
  }

  const strategy =
    SETUP_VARIANT_MATRIX[variantKey] ||
    SETUP_VARIANT_MATRIX[`${session}_${extra}`] || {
      kind: extra ? "extra" : "base",
      session,
      wet,
      safe,
      extra,
      safetyMarginL: safe ? 0.4 : 0.2,
      draftLossReserveLaps: session === "Q" ? 0 : 2,
      tireHysteresisConfirmLaps: session === "END" ? 3 : 2,
    };

  return {
    ok: true,
    path: normalized,
    season: season.toUpperCase(),
    week,
    trackFolder,
    file,
    carCode,
    trackCode,
    session,
    wet,
    safe,
    extra,
    variantKey,
    strategy,
  };
}

/**
 * Read-only integrity check for a setup package before Garage61 upload.
 */
export function checkSetupPackageIntegrity(paths, options = {}) {
  const expectedSeason = String(options.expectedSeason || EXPECTED_SEASON_DEFAULT).toUpperCase();
  const requiredVariants = Array.isArray(options.requiredVariants) ? options.requiredVariants : BASE_VARIANT_KEYS;

  const parsed = [];
  const invalid = [];
  const seasonMismatches = [];
  const duplicates = [];
  const seenKeys = new Map();
  const variantsByCombo = new Map();

  for (const raw of paths || []) {
    const item = parseSetupPath(raw);
    if (!item.ok) {
      invalid.push(item);
      continue;
    }
    parsed.push(item);

    if (item.season !== expectedSeason) {
      seasonMismatches.push({ path: item.path, found: item.season, expected: expectedSeason });
    }

    const dedupeKey = `${item.season}|${item.week}|${item.carCode}|${item.trackCode}|${item.variantKey}`;
    if (seenKeys.has(dedupeKey)) {
      duplicates.push({ key: dedupeKey, first: seenKeys.get(dedupeKey), duplicate: item.path });
    } else {
      seenKeys.set(dedupeKey, item.path);
    }

    const comboKey = `${item.season}|${item.week}|${item.carCode}|${item.trackCode}`;
    if (!variantsByCombo.has(comboKey)) variantsByCombo.set(comboKey, new Set());
    variantsByCombo.get(comboKey).add(item.variantKey);
  }

  const missing = [];
  for (const [comboKey, presentSet] of variantsByCombo.entries()) {
    for (const req of requiredVariants) {
      if (!presentSet.has(req)) {
        missing.push({ combo: comboKey, variant: req });
      }
    }
  }

  return {
    ok: invalid.length === 0 && seasonMismatches.length === 0 && duplicates.length === 0 && missing.length === 0,
    expectedSeason,
    totalInput: (paths || []).length,
    validCount: parsed.length,
    invalid,
    seasonMismatches,
    duplicates,
    missing,
    rosterCount: MMT_ROSTER.length,
    parsed,
  };
}
