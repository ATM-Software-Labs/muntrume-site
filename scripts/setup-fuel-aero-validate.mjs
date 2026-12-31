/**
 * Fuel + rear-wing validator for Muntrume setup packs.
 * READ-ONLY over .sto files. Rules live in scripts/setup-validation-rules.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readStoFuelAero } from "./setup-sto-read.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_RULES_PATH = path.join(HERE, "setup-validation-rules.json");
export const DEFAULT_MANIFEST_PATH = path.join(HERE, "..", "setups-manifest.json");
export const DEFAULT_BOP_LAPS_PATH = path.join(HERE, "..", "public", "data", "bop-laps-snapshot.json");

export function loadJson(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

export function loadRules(rulesPath = DEFAULT_RULES_PATH) {
  return loadJson(rulesPath);
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeCategory(raw) {
  const s = String(raw || "").trim().toUpperCase();
  if (s === "FORMULA" || s === "FORMULA CAR") return "FORMULA";
  if (s === "TOURING") return "CUP";
  if (s === "PROTOTYPE" || s === "OVAL" || s === "DIRT") return "ROAD";
  if (["GT3", "GT4", "GTE", "GTP", "LMP2", "LMP3", "TCR", "ROAD", "CUP"].includes(s)) return s;
  return "ROAD";
}

export function detectSession(fileName, manifestSession) {
  const name = String(fileName || "").toUpperCase();
  if (manifestSession === "qualy" || /(?:^|[_\-])Q(?:[_\-.]|$)/.test(name) || /QUALY/.test(name)) return "qualy";
  if (manifestSession === "endurance" || /(?:^|[_\-])END(?:[_\-.]|$)/.test(name)) return "endurance";
  return "race";
}

export function resolveTrackAero(trackId, trackName, rules) {
  const hay = `${trackId || ""} ${trackName || ""}`.toLowerCase().replace(/[-_]/g, " ");
  const low = rules.trackAero?.low || [];
  const high = rules.trackAero?.high || [];
  if (low.some((token) => hay.includes(String(token).toLowerCase()))) return "low";
  if (high.some((token) => hay.includes(String(token).toLowerCase()))) return "high";
  return "medium";
}

export function buildLookups({ manifest, bopLaps, rules }) {
  const carBySlug = new Map();
  const carById = new Map();
  for (const car of Object.values(manifest?.compatibility?.cars || {})) {
    carById.set(car.carId, car);
    for (const slug of car.carSlugs || []) carBySlug.set(slug, car);
  }
  const entryByPath = new Map();
  for (const entry of manifest?.entries || []) {
    if (entry.sourcePath) entryByPath.set(entry.sourcePath.replace(/\\/g, "/"), entry);
  }
  const lapByKey = new Map();
  for (const lap of bopLaps?.laps || []) {
    const model = slugify(lap.model || "");
    const track = slugify(String(lap.track || "").replace(/\(.*\)/, ""));
    if (!model || !track || !Number.isFinite(lap.lapMs)) continue;
    const key = `${model}|${track}`;
    const sec = lap.lapMs / 1000;
    const prev = lapByKey.get(key);
    if (!prev || sec < prev) lapByKey.set(key, sec);
  }
  const overrideByKey = new Map();
  for (const row of rules.carTrackOverrides || []) {
    overrideByKey.set(`${row.carId}|${row.trackId}`, row);
  }
  return { carBySlug, carById, entryByPath, lapByKey, overrideByKey };
}

export function resolveTrackId(rawTrack, rules, manifest) {
  const slug = slugify(rawTrack);
  const aliases = rules.trackAliases || {};
  if (aliases[slug]) return aliases[slug];
  if (manifest?.compatibility?.tracks?.[slug]) return slug;
  for (const trackId of Object.keys(manifest?.compatibility?.tracks || {})) {
    if (trackId.includes(slug) || slug.includes(trackId)) return trackId;
  }
  return slug;
}

export function resolveCar(carSlug, lookups) {
  return lookups.carBySlug.get(carSlug) || lookups.carById.get(carSlug) || null;
}

function findLapTimeSec({ car, trackId, trackName, override, lookups }) {
  if (override && Number.isFinite(override.lapTimeSec) && override.lapTimeSec > 0) {
    return { lapTimeSec: override.lapTimeSec, source: override.lapTimeSource || "carTrackOverride" };
  }
  const model = slugify(car?.name || "");
  const track = slugify(trackName || trackId);
  const exact = lookups.lapByKey.get(`${model}|${track}`);
  if (exact) return { lapTimeSec: exact, source: "bop-laps-snapshot" };
  for (const [key, sec] of lookups.lapByKey.entries()) {
    const [lapModel, lapTrack] = key.split("|");
    if (model && lapModel.includes(model.split("-")[0]) && (lapTrack.includes(track) || track.includes(lapTrack))) {
      return { lapTimeSec: sec, source: "bop-laps-snapshot-fuzzy" };
    }
  }
  return { lapTimeSec: null, source: "category-default" };
}

export function resolveRule({ carId, trackId, category, rules, override }) {
  const catKey = normalizeCategory(category);
  const cat = rules.categories?.[catKey] || rules.categories?.ROAD;
  const source = override ? "car+track" : "category";
  const fuelPerLapL = override && Number.isFinite(override.fuelPerLapL) ? override.fuelPerLapL : cat?.fuelPerLapL;
  const wingRange = (override && override.wingDeg) || cat?.wingDeg || null;
  return {
    source,
    category: catKey,
    fuelPerLapL: Number.isFinite(fuelPerLapL) ? fuelPerLapL : null,
    fuelPerLapPlaceholder: override?.fuelPerLapPlaceholder ?? cat?.fuelPerLapPlaceholder ?? true,
    tankCapacityL: override && Number.isFinite(override.tankCapacityL) ? override.tankCapacityL : cat?.tankCapacityL,
    tankCapacityLPlaceholder: cat?.tankCapacityLPlaceholder ?? true,
    defaultLapTimeSec: cat?.defaultLapTimeSec,
    wingRequired: cat?.wingRequired !== false,
    wingDeg: wingRange,
    wingPlaceholder: override?.wingPlaceholder ?? cat?.wingPlaceholder ?? true,
    bopSeason: override?.bopSeason || rules.currentBopSeason,
  };
}

export function computeRequiredFuelL({ session, fuelPerLapL, lapTimeSec, rules, tankCapacityL }) {
  const fuelMarginL = Number(rules.fuel.fuelMarginL) || 0;
  const extraSafetyLaps = Number(rules.fuel.extraSafetyLaps) || 0;
  const pitStopAllowanceL = Number(rules.fuel.pitStopAllowanceL) || 0;
  let stintLaps;
  if (session === "qualy") {
    stintLaps = Number(rules.session.qualyLaps) || 4;
  } else {
    const minutes = session === "endurance"
      ? Number(rules.session.enduranceMinutesDefault) || 90
      : Number(rules.session.raceMinutesDefault) || 45;
    stintLaps = Math.max(1, Math.ceil((minutes * 60) / lapTimeSec));
  }
  const stintFuelL = stintLaps * fuelPerLapL;
  const extraSafetyLapL = extraSafetyLaps * fuelPerLapL;
  const raceFuelL = stintFuelL + fuelMarginL + extraSafetyLapL + pitStopAllowanceL;
  const tank = Number(tankCapacityL);
  const pitRequired = Number.isFinite(tank) && tank > 0 && raceFuelL > tank;
  const requiredStartFuelL = pitRequired ? tank : raceFuelL;
  return {
    stintLaps,
    stintFuelL: round2(stintFuelL),
    fuelMarginL,
    extraSafetyLapL: round2(extraSafetyLapL),
    pitStopAllowanceL,
    raceFuelL: round2(raceFuelL),
    tankCapacityL: Number.isFinite(tank) ? tank : null,
    pitRequired,
    requiredStartFuelL: round2(requiredStartFuelL),
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function alert(level, code, message, extra = {}) {
  return { level, code, message, ...extra };
}

export function validateSetupRecord(record, ctx) {
  const { rules, lookups, manifest } = ctx;
  const alerts = [];
  const warnings = [];
  const rel = record.relPath.replace(/\\/g, "/");
  const manifestEntry = lookups.entryByPath.get(record.sourcePath) || lookups.entryByPath.get(`public/setups/${rel}`) || null;
  const carSlug = record.carSlug;
  const car = resolveCar(carSlug, lookups);
  const carId = manifestEntry?.carId || car?.carId || carSlug;
  const rawTrack = record.trackSlug;
  const trackId = manifestEntry?.trackId || resolveTrackId(rawTrack, rules, manifest);
  const category = manifestEntry?.carClass || car?.carClass || "ROAD";
  const session = detectSession(record.fileName, manifestEntry?.session);
  const override = lookups.overrideByKey.get(`${carId}|${trackId}`) || null;
  const rule = resolveRule({ carId, trackId, category, rules, override });
  const parsed = record.parsed || { readable: false, fuelL: null, rearWingDeg: null };
  const aero = resolveTrackAero(trackId, parsed.trackName || rawTrack, rules);
  const lap = findLapTimeSec({
    car,
    trackId,
    trackName: manifest?.compatibility?.tracks?.[trackId]?.name || parsed.trackName,
    override,
    lookups,
  });
  const lapTimeSec = lap.lapTimeSec || rule.defaultLapTimeSec;

  if (rule.bopSeason && rules.currentBopSeason && rule.bopSeason !== rules.currentBopSeason) {
    warnings.push(alert("warning", "PREVIOUS_BOP", `BoP ${rule.bopSeason} is older than current ${rules.currentBopSeason}`, { carId, trackId }));
  }
  if (/26S[1-4]/i.test(rel) || /26S[1-4]/i.test(record.fileName)) {
    warnings.push(alert("warning", "PREVIOUS_BOP", "Setup path or filename refers to a previous season BoP", { carId, trackId }));
  }

  if (!parsed.readable) {
    alerts.push(alert("red", "UNREADABLE_STO", "Could not read fuel or wing from .sto (binary not decoded)", { carId, trackId }));
  }

  if (rule.fuelPerLapL === null) {
    alerts.push(alert("red", "NO_CONSUMPTION_DATA", "No fuel consumption data for this carId+trackId or category", { carId, trackId }));
  }

  let fuelPlan = null;
  if (rule.fuelPerLapL !== null && Number.isFinite(lapTimeSec) && lapTimeSec > 0) {
    fuelPlan = computeRequiredFuelL({
      session,
      fuelPerLapL: rule.fuelPerLapL,
      lapTimeSec,
      rules,
      tankCapacityL: rule.tankCapacityL,
    });
  }

  if (parsed.fuelL === null) {
    alerts.push(alert("red", "NO_FUEL_LEVEL", "Setup has no readable fuel level", { carId, trackId }));
  } else if (fuelPlan && parsed.fuelL + 1e-9 < fuelPlan.requiredStartFuelL) {
    alerts.push(alert("red", "FUEL_BELOW_MARGIN", `Fuel ${parsed.fuelL} L is below required start fuel ${fuelPlan.requiredStartFuelL} L`, {
      carId,
      trackId,
      fuelL: parsed.fuelL,
      requiredStartFuelL: fuelPlan.requiredStartFuelL,
    }));
  }

  const wingWindow = rule.wingDeg ? rule.wingDeg[aero] : null;
  if (rule.wingRequired && parsed.rearWingDeg === null) {
    alerts.push(alert("red", "NO_WING_DATA", "Setup has no readable rear wing angle", { carId, trackId, aero }));
  } else if (wingWindow && parsed.rearWingDeg !== null) {
    const [minWing, maxWing] = wingWindow;
    if (parsed.rearWingDeg < minWing || parsed.rearWingDeg > maxWing) {
      alerts.push(alert("red", "WING_OUT_OF_RANGE", `Rear wing ${parsed.rearWingDeg} deg outside ${aero} range ${minWing}-${maxWing}`, {
        carId,
        trackId,
        aero,
        rearWingDeg: parsed.rearWingDeg,
        minWing,
        maxWing,
      }));
    }
  }

  return {
    relPath: rel,
    fileName: record.fileName,
    carSlug,
    carId,
    trackId,
    category: rule.category,
    session,
    aero,
    ruleSource: rule.source,
    fuelL: parsed.fuelL,
    rearWingDeg: parsed.rearWingDeg,
    fuelPerLapL: rule.fuelPerLapL,
    lapTimeSec,
    lapTimeSource: lap.source,
    fuelPlan,
    wingWindow,
    placeholders: {
      fuelPerLap: rule.fuelPerLapPlaceholder,
      tankCapacity: rule.tankCapacityLPlaceholder,
      wing: rule.wingPlaceholder,
      pitStopAllowance: Boolean(rules.fuel.pitStopAllowanceLPlaceholder),
    },
    redAlerts: alerts,
    warnings,
    ok: alerts.length === 0,
  };
}

export function validateSetupTree({ srcDir, rules, manifest, bopLaps }) {
  const lookups = buildLookups({ manifest, bopLaps, rules });
  const files = [];
  const emptyDirs = [];
  walkSetupTree(srcDir, srcDir, files, emptyDirs);
  const results = [];
  for (const file of files) {
    const buf = fs.readFileSync(file.absPath);
    const parsed = readStoFuelAero(buf);
    results.push(validateSetupRecord({ ...file, parsed }, { rules, lookups, manifest }));
  }
  const cars = new Set(results.map((r) => r.carId || r.carSlug));
  const red = results.filter((r) => r.redAlerts.length > 0);
  const warnings = results.flatMap((r) => r.warnings.map((w) => ({ relPath: r.relPath, ...w })));
  return {
    generatedAt: new Date().toISOString(),
    srcDir,
    currentBopSeason: rules.currentBopSeason,
    counts: {
      cars: cars.size,
      sto: results.length,
      emptyDirsSkipped: emptyDirs.length,
      redAlerts: red.reduce((n, r) => n + r.redAlerts.length, 0),
      setupsWithRed: red.length,
      warnings: warnings.length,
      ok: results.filter((r) => r.ok).length,
    },
    emptyDirsSkipped: emptyDirs,
    placeholdersNeedingConfirmation: rules.placeholdersNeedingConfirmation,
    warnings,
    results,
  };
}

export function walkSetupTree(root, current, files, emptyDirs) {
  if (!fs.existsSync(current)) return;
  const entries = fs.readdirSync(current, { withFileTypes: true });
  const stos = [];
  const dirs = [];
  for (const entry of entries) {
    const abs = path.join(current, entry.name);
    if (entry.isDirectory()) dirs.push(abs);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".sto")) stos.push(abs);
  }
  if (stos.length === 0 && dirs.length === 0 && current !== root) {
    emptyDirs.push(path.relative(root, current).replace(/\\/g, "/"));
  }
  for (const abs of stos) {
    const relPath = path.relative(root, abs).replace(/\\/g, "/");
    const parts = relPath.split("/");
    let carSlug = parts[0] || "";
    let trackSlug = "";
    if (parts.length === 2) {
      trackSlug = parts[1].replace(/\.sto$/i, "");
    } else if (parts.length >= 3) {
      // season/car/track/file.sto or car/track/file.sto
      if (/^\d{4}-s\d$/i.test(parts[0]) || /^\d{2}S[1-4]$/i.test(parts[0])) {
        carSlug = parts[1];
        trackSlug = parts.length === 3 ? parts[2].replace(/\.sto$/i, "") : parts[2];
      } else {
        carSlug = parts[0];
        trackSlug = parts[1];
      }
    }
    files.push({
      absPath: abs,
      relPath,
      fileName: path.basename(abs),
      carSlug,
      trackSlug,
      sourcePath: `public/setups/${relPath}`,
    });
  }
  for (const dir of dirs) walkSetupTree(root, dir, files, emptyDirs);
}

export function formatValidationReport(report) {
  const lines = [];
  lines.push("MMT SETUP VALIDATION REPORT");
  lines.push(`generatedAt: ${report.generatedAt}`);
  lines.push(`srcDir: ${report.srcDir}`);
  lines.push(`cars: ${report.counts.cars}`);
  lines.push(`sto: ${report.counts.sto}`);
  lines.push(`emptyDirsSkipped: ${report.counts.emptyDirsSkipped}`);
  lines.push(`ok: ${report.counts.ok}`);
  lines.push(`setupsWithRed: ${report.counts.setupsWithRed}`);
  lines.push(`redAlerts: ${report.counts.redAlerts}`);
  lines.push(`warnings: ${report.counts.warnings}`);
  lines.push("");
  lines.push("RED ALERTS");
  const redRows = report.results.filter((r) => r.redAlerts.length);
  if (redRows.length === 0) lines.push("(none)");
  for (const row of redRows) {
    for (const a of row.redAlerts) {
      lines.push(`- RED ${row.relPath} [${row.carId} / ${row.trackId}] ${a.code}: ${a.message}`);
    }
  }
  lines.push("");
  lines.push("WARNINGS");
  if (!report.warnings.length) lines.push("(none)");
  for (const w of report.warnings) {
    lines.push(`- WARN ${w.relPath || ""} ${w.code}: ${w.message}`);
  }
  lines.push("");
  lines.push("PLACEHOLDERS NEEDING CONFIRMATION");
  for (const p of report.placeholdersNeedingConfirmation || []) {
    lines.push(`- ${p.key}: ${p.reason}`);
  }
  lines.push("");
  lines.push("FUEL / WING SUMMARY");
  for (const row of report.results) {
    const fuel = row.fuelL === null ? "NA" : `${row.fuelL}L`;
    const wing = row.rearWingDeg === null ? "NA" : `${row.rearWingDeg}deg`;
    const req = row.fuelPlan ? `${row.fuelPlan.requiredStartFuelL}L` : "NA";
    lines.push(`- ${row.relPath} car=${row.carId} track=${row.trackId} session=${row.session} aero=${row.aero} fuel=${fuel} required=${req} wing=${wing} status=${row.ok ? "OK" : "RED"}`);
  }
  return lines.join("\n") + "\n";
}

export function loadDefaultContext(root = process.cwd()) {
  const rules = loadRules(path.join(root, "scripts", "setup-validation-rules.json"));
  const manifest = loadJson(path.join(root, "setups-manifest.json"));
  const bopLaps = fs.existsSync(path.join(root, "public", "data", "bop-laps-snapshot.json"))
    ? loadJson(path.join(root, "public", "data", "bop-laps-snapshot.json"))
    : { laps: [] };
  return { rules, manifest, bopLaps };
}
