#!/usr/bin/env node
/**
 * Muntrume Motorsport · Versioned Setups Manifest Builder & Compatibility Validator
 *
 * Generates and validates `setups-manifest.json` with:
 *   - Semantic manifest versioning (`schemaVersion`, `manifestVersion`, `manifestSha256`)
 *   - Strict compatibility catalog & checks for `carId` / `trackId` / `condition`
 *   - Cryptographic SHA-256 checksums & byte sizes for every `.sto` binary
 *   - Target path safety guards for `Documents/iRacing/setups/<carId>/`
 *
 * Guarantees:
 *   - 100% READ-ONLY over `.sto` files (never creates, modifies, renames, or deletes `.sto`).
 *   - 0 D1 reads.
 *
 * CLI:
 *   node scripts/setups-manifest.mjs --build [--out setups-manifest.json]
 *   node scripts/setups-manifest.mjs --verify [--manifest setups-manifest.json]
 *   node scripts/setups-manifest.mjs --check-compat --car ferrari296gt3 --track circuit-de-spa-francorchamps --condition dry
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const MANIFEST_SCHEMA_VERSION = "2.0.0";
export const DEFAULT_MANIFEST_VERSION = "2027.1.0";
export const DEFAULT_SEASON_CODE = "27S1";
export const DEFAULT_SEASON_NAME = "2027 Season 1";
export const MAX_STO_BYTES = 1024 * 1024; // 1 MiB safety ceiling (matches desktop/core/src/manifest.rs)

export const VALID_CONDITIONS = Object.freeze(["dry", "wet", "mixed"]);
export const VALID_SESSIONS = Object.freeze(["qualy", "race", "endurance", "mixed"]);

const SHA256_RE = /^[a-f0-9]{64}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
// Valid iRacing car folder names under Documents/iRacing/setups/<carId>/ (lowercase alphanumeric + single internal space/hyphen/underscore, no slashes or ..)
const SAFE_CAR_ID_RE = /^[a-z0-9]+(?:[ _-][a-z0-9]+)*$/;
const SAFE_TRACK_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_FILENAME_RE = /^[A-Za-z0-9][A-Za-z0-9._ -]*\.sto$/;

/**
 * Deterministic mapping from repo carSlug (`public/setups/2027-s1/<carSlug>`)
 * to canonical iRacing `<carId>` folder (`Documents/iRacing/setups/<carId>/`).
 */
export const CAR_SLUG_TO_IRACING_ID = Object.freeze({
  "acura-arx-06-gtp": { carId: "acuraarx06gtp", name: "Acura ARX-06 GTP", carClass: "GTP" },
  "acura-nsx-gt3-evo-22": { carId: "acuransxevo22gt3", name: "Acura NSX GT3 EVO 22", carClass: "GT3" },
  "aston-martin-dbr9-gt1": { carId: "astonmartin dbr9", name: "Aston Martin DBR9 GT1", carClass: "GTE" },
  "aston-martin-valkyrie-amr-lmh": { carId: "amvalkyriegtp", name: "Aston Martin Valkyrie AMR-LMH", carClass: "GTP" },
  "aston-martin-vantage-gt3-evo": { carId: "amvantageevogt3", name: "Aston Martin Vantage GT3 EVO", carClass: "GT3" },
  "aston-martin-vantage-gt4": { carId: "amvantagegt4", name: "Aston Martin Vantage GT4", carClass: "GT4" },
  "audi-90-gto": { carId: "audi90gto", name: "Audi 90 GTO", carClass: "Touring" },
  "audi-r8-lms-evo-ii-gt3": { carId: "audir8lmsevo2gt3", name: "Audi R8 LMS EVO II GT3", carClass: "GT3" },
  "audi-rs3-lms-gen2-tcr": { carId: "audirs3lmsgen2", name: "Audi RS3 LMS Gen2 TCR", carClass: "TCR" },
  "bmw-m-hybrid-v8-evo": { carId: "bmwlmdh", name: "BMW M Hybrid V8 (Evo)", carClass: "GTP" },
  "bmw-m2-racing-g87": { carId: "bmwm2g87", name: "BMW M2 Racing (G87)", carClass: "Touring" },
  "bmw-m4-g82-gt4-evo": { carId: "bmwm4evogt4", name: "BMW M4 G82 GT4 Evo", carClass: "GT4" },
  "bmw-m4-gt3-evo": { carId: "bmwm4gt3", name: "BMW M4 GT3 EVO", carClass: "GT3" },
  "bmw-m8-gte": { carId: "bmwm8gte", name: "BMW M8 GTE", carClass: "GTE" },
  "cadillac-cts-v-racecar": { carId: "cadillacctsvr", name: "Cadillac CTS-V Racecar", carClass: "Touring" },
  "cadillac-v-series-r-gtp": { carId: "cadillacvseriesrgtp", name: "Cadillac V-Series.R GTP", carClass: "GTP" },
  "caterham-420r": { carId: "caterham caterham420r", name: "Caterham Seven 420R", carClass: "Touring" },
  "caterham-academy": { carId: "caterham caterhamacademy", name: "Caterham Academy", carClass: "Touring" },
  "chevrolet-corvette-c6-r-gt1": { carId: "c6r", name: "Chevrolet Corvette C6.R GT1", carClass: "GTE" },
  "chevrolet-corvette-z06-gt3-r": { carId: "chevyvettez06rgt3", name: "Chevrolet Corvette Z06 GT3.R", carClass: "GT3" },
  "corvette-c8-r-gte": { carId: "c8rvettegte", name: "Chevrolet Corvette C8.R GTE", carClass: "GTE" },
  "dallara-f3": { carId: "dallaraf3", name: "Dallara F3", carClass: "Formula" },
  "dallara-ir-01": { carId: "dallarair01", name: "Dallara iR-01", carClass: "Formula" },
  "dallara-ir18": { carId: "dallarair18", name: "Dallara IR18 IndyCar", carClass: "Formula" },
  "dallara-p217": { carId: "dallarap217", name: "Dallara P217 LMP2", carClass: "LMP2" },
  "ferrari-296-challenge": { carId: "ferrari296challenge", name: "Ferrari 296 Challenge", carClass: "GT3" },
  "ferrari-296-gt3": { carId: "ferrari296gt3", name: "Ferrari 296 GT3", carClass: "GT3" },
  "ferrari-488-gte": { carId: "ferrari488gte", name: "Ferrari 488 GTE", carClass: "GTE" },
  "ferrari-499p": { carId: "ferrari499p", name: "Ferrari 499P", carClass: "GTP" },
  "fia-f4": { carId: "formulair04", name: "FIA F4", carClass: "Formula" },
  "ford-gt-gt2": { carId: "fordgt", name: "Ford GT GT2", carClass: "GTE" },
  "ford-gte": { carId: "fordgt2017", name: "Ford GTE", carClass: "GTE" },
  "ford-mustang-fr500s": { carId: "fr500s", name: "Ford Mustang FR500S", carClass: "Touring" },
  "ford-mustang-gt3": { carId: "fordmustanggt3", name: "Ford Mustang GT3", carClass: "GT3" },
  "ford-mustang-gt4": { carId: "fordmustanggt4", name: "Ford Mustang GT4", carClass: "GT4" },
  "formula-vee-classic": { carId: "formulavee", name: "Formula Vee - Classic", carClass: "Formula" },
  "formula-vee-conqueror": { carId: "formulavee formulavee2", name: "Formula Vee - Conqueror", carClass: "Formula" },
  "formula-vee-sabre": { carId: "formulavee formulavee3", name: "Formula Vee - Sabre", carClass: "Formula" },
  "global-mazda-mx-5-cup": { carId: "mx5 mx52016", name: "Global Mazda MX-5 Cup", carClass: "Touring" },
  "honda-civic-type-r-tcr": { carId: "hondacivictyper", name: "Honda Civic Type R TCR", carClass: "TCR" },
  "hpd-arx-01c": { carId: "hpdarx01c", name: "HPD ARX-01c", carClass: "LMP2" },
  "hyundai-elantra-n-tcr": { carId: "hyundaielantracn7", name: "Hyundai Elantra N TCR", carClass: "TCR" },
  "hyundai-veloster-n-tcr": { carId: "hyundaivelostern", name: "Hyundai Veloster N TCR", carClass: "TCR" },
  "kia-optima": { carId: "kiaoptima", name: "Kia Optima", carClass: "Touring" },
  "lamborghini-temerario-gt3": { carId: "lamborghinitemerariogt3", name: "Lamborghini Temerario GT3", carClass: "GT3" },
  "lamborghini-huracan-gt3-evo": { carId: "lamborghinievogt3", name: "Lamborghini Huracán GT3 EVO", carClass: "GT3" },
  "legends-ford-34-coupe": { carId: "legends ford34c", name: "Legends Ford '34 Coupe", carClass: "Oval" },
  "ligier-js-p320": { carId: "ligierjsp320", name: "Ligier JS P320", carClass: "LMP3" },
  "lotus-49": { carId: "lotus49", name: "Lotus 49", carClass: "Formula" },
  "lotus-79": { carId: "lotus79", name: "Lotus 79", carClass: "Formula" },
  "mclaren-570s-gt4": { carId: "mclaren570sgt4", name: "McLaren 570S GT4", carClass: "GT4" },
  "mclaren-720s-gt3-evo": { carId: "mclaren720sgt3", name: "McLaren 720S GT3 EVO", carClass: "GT3" },
  "mercedes-amg-gt3-2020": { carId: "mercedesamgevogt3", name: "Mercedes-AMG GT3 2020", carClass: "GT3" },
  "mercedes-amg-gt4": { carId: "mercedesamggt4", name: "Mercedes-AMG GT4", carClass: "GT4" },
  "mercedes-amg-w13-e-performance": { carId: "mercedesw13", name: "Mercedes-AMG W13 E Performance", carClass: "Formula" },
  "nissan-gtp-zx-t": { carId: "nissangtpzxt", name: "Nissan GTP ZX-T", carClass: "Prototype" },
  "porsche-718-cayman-gt4-clubsport-mr": { carId: "porsche718gt4", name: "Porsche 718 Cayman GT4 Clubsport MR", carClass: "GT4" },
  "porsche-911-cup-992-2": { carId: "porsche9922cup", name: "Porsche 911 Cup (992.2)", carClass: "Touring" },
  "porsche-911-gt3-r-992": { carId: "porsche992rgt3", name: "Porsche 911 GT3 R (992)", carClass: "GT3" },
  "porsche-911-rsr": { carId: "porsche991rsr", name: "Porsche 911 RSR", carClass: "GTE" },
  "porsche-963-gtp": { carId: "porsche963gtp", name: "Porsche 963 GTP", carClass: "GTP" },
  "porsche-mission-r": { carId: "porschemissionr", name: "Porsche Mission R", carClass: "Prototype" },
  "radical-sr10": { carId: "radicalsr10", name: "Radical SR10", carClass: "Prototype" },
  "ray-ff1600": { carId: "raygr22", name: "Ray FF1600", carClass: "Formula" },
  "renault-clio": { carId: "renaultcliocup", name: "Renault Clio R.S. V", carClass: "Touring" },
  "scca-spec-racer-ford": { carId: "specracer", name: "SCCA Spec Racer Ford", carClass: "Prototype" },
  "skip-barber-formula-2000": { carId: "rt2000", name: "Skip Barber Formula 2000", carClass: "Formula" },
  "stock-car-brasil-chevrolet-cruze": { carId: "stockcarbrasil cruze", name: "Stock Car Brasil Chevrolet Cruze", carClass: "Touring" },
  "stock-car-brasil-toyota-corolla": { carId: "stockcarbrasil corolla", name: "Stock Car Brasil Toyota Corolla", carClass: "Touring" },
  "super-formula-lights": { carId: "superformulalights324", name: "Super Formula Lights 324", carClass: "Formula" },
  "super-formula-sf23-honda": { carId: "superformulasf23 honda", name: "Super Formula SF23 - Honda", carClass: "Formula" },
  "super-formula-sf23-toyota": { carId: "superformulasf23 toyota", name: "Super Formula SF23 - Toyota", carClass: "Formula" },
  "supercars-chevrolet-camaro-gen-3": { carId: "supercars chevycamarogen3", name: "Supercars Chevrolet Camaro Gen 3", carClass: "Touring" },
  "supercars-ford-mustang-gen-3": { carId: "supercars fordmustanggen3", name: "Supercars Ford Mustang Gen 3", carClass: "Touring" },
  "toyota-gr86": { carId: "toyotagr86", name: "Toyota GR86", carClass: "Touring" },
});

export function computeSha256Buffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export function computeSha256File(filePath) {
  return computeSha256Buffer(fs.readFileSync(filePath));
}

function titleFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export const TRACK_CODE_TO_CANONICAL_ID = Object.freeze({
  mnz: "autodromo-nazionale-monza",
  monza: "autodromo-nazionale-monza",
  spa: "circuit-de-spa-francorchamps",
  hoc: "hockenheimring-baden-wurttemberg",
  hockenheim: "hockenheimring-baden-wurttemberg",
  indy: "indianapolis-motor-speedway",
  indianapolis: "indianapolis-motor-speedway",
  silv: "silverstone-circuit",
  silverstone: "silverstone-circuit",
  wat: "watkins-glen-international",
  watkins: "watkins-glen-international",
  day: "daytona-international-speedway",
  daytona: "daytona-international-speedway",
  seb: "sebring-international-raceway",
  sebring: "sebring-international-raceway",
  lemans: "circuit-des-24-heures-du-mans",
  imo: "autodromo-internazionale-enzo-e-dino-ferrari",
  imola: "autodromo-internazionale-enzo-e-dino-ferrari",
  bar: "circuit-de-barcelona-catalunya",
  barcelona: "circuit-de-barcelona-catalunya",
  rbr: "red-bull-ring",
  vir: "virginia-international-raceway",
  cota: "circuit-of-the-americas",
  suz: "suzuka-international-racing-course",
  suzuka: "suzuka-international-racing-course",
  bath: "mount-panorama-circuit",
  bathurst: "mount-panorama-circuit",
  lag: "weathertech-raceway-at-laguna-seca",
  laguna: "weathertech-raceway-at-laguna-seca",
  roadam: "road-america",
  roadamerica: "road-america",
  roadatl: "road-atlanta",
  roadatlanta: "road-atlanta",
  paul: "circuit-paul-ricard",
  paulricard: "circuit-paul-ricard",
  mugello: "autodromo-internazionale-del-mugello",
  interlagos: "autodromo-jose-carlos-pace",
  aragon: "motorland-aragon",
  motegi: "mobility-resort-motegi",
  zandvoort: "circuit-zandvoort",
  zolder: "circuit-zolder",
  jerez: "circuito-de-jerez",
  navarra: "circuito-de-navarra",
  misano: "misano-world-circuit-marco-simoncelli",
  nurburgring: "nurburgring-grand-prix-strecke",
  nords: "nurburgring-nordschleife",
});

export function normalizeTrackId(rawTrack) {
  const clean = String(rawTrack || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return TRACK_CODE_TO_CANONICAL_ID[clean] || clean;
}

/**
 * Infers `{ trackId, condition, compatibleConditions, session, safe }` from a `.sto` filename.
 * Supports both slug filenames (`circuit-de-spa-francorchamps.sto`, `monza_wet.sto`)
 * and MMT variant suffixes (`..._Q.sto`, `..._R_W.sto`, `..._END_W_SAFE.sto`, `..._MIX.sto`).
 */
export function parseStoVariantMeta(fileName) {
  const base = path.basename(String(fileName || ""));
  const stem = base.replace(/\.sto$/i, "");

  let trackStem = stem;
  let condition = "dry";
  let session = "race";
  let safe = false;

  // 1) Support MMT short naming convention: MMT_<CAR>_<TRACK>_<SESSION>[_<TOKENS>].sto
  const mmtRe = /^MMT_(?<car>[A-Z0-9]+(?:_(?:GT3|GT4|GTP|GTE|LMP2|LMP3|TCR|CUP))?)_(?<track>[A-Z0-9]+)_(?<tokens>(?:Q|QUALI|QUALY|R|RACE|P|PRAC|END|ENDURANCE|MIX|MIXED|W|WET|RAIN|DRY|SAFE)(?:[_-](?:[A-Z0-9]+))*)$/i;
  const mmtMatch = stem.match(mmtRe);

  // 2) Support slug naming convention with underscore-delimited trailing variant tokens: <track-slug>_<TOKENS>.sto
  const suffixRe = /^(?<track>[a-z0-9]+(?:-[a-z0-9]+)*?)_(?<tokens>(?:Q|QUALI|QUALY|R|RACE|END|ENDURANCE|MIX|MIXED|W|WET|RAIN|DRY|SAFE)(?:[_-](?:Q|QUALI|QUALY|R|RACE|END|ENDURANCE|MIX|MIXED|W|WET|RAIN|DRY|SAFE))*)$/i;
  const slugMatch = !mmtMatch ? stem.match(suffixRe) : null;
  const activeMatch = mmtMatch || slugMatch;

  if (activeMatch && activeMatch.groups && activeMatch.groups.tokens) {
    trackStem = normalizeTrackId(activeMatch.groups.track);
    const toks = activeMatch.groups.tokens
      .toUpperCase()
      .split(/[_-]+/)
      .filter(Boolean);

    if (toks.includes("SAFE")) safe = true;
    if (toks.includes("MIX") || toks.includes("MIXED")) {
      condition = "mixed";
      session = "mixed";
    } else if (toks.includes("W") || toks.includes("WET") || toks.includes("RAIN")) {
      condition = "wet";
    } else if (toks.includes("DRY")) {
      condition = "dry";
    }

    if (toks.includes("Q") || toks.includes("QUALI") || toks.includes("QUALY")) {
      session = "qualy";
    } else if (toks.includes("END") || toks.includes("ENDURANCE")) {
      session = "endurance";
    } else if (toks.includes("R") || toks.includes("RACE")) {
      session = "race";
    }
  } else {
    trackStem = normalizeTrackId(stem);
  }

  const compatibleConditions =
    condition === "mixed"
      ? ["mixed", "wet", "dry"]
      : condition === "wet"
        ? ["wet", "mixed"]
        : ["dry"];

  return {
    trackId: trackStem,
    condition,
    compatibleConditions,
    session,
    safe,
  };
}

function loadOptionalJson(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function walkStoFilesSorted(dir, rootDir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      walkStoFilesSorted(full, rootDir, out);
    } else if (e.isFile() && e.name.toLowerCase().endsWith(".sto")) {
      const relPosix = path.relative(rootDir, full).replace(/\\/g, "/");
      out.push({ fullPath: full, sourcePath: relPosix });
    }
  }
  return out;
}

/**
 * Computes a deterministic aggregate SHA-256 over all manifest entries.
 */
export function computeManifestDigest(entries) {
  const canonical = (entries || [])
    .map((e) => `${e.id}|${e.carId}|${e.trackId}|${e.condition}|${e.session}|${e.targetDir}/${e.targetFileName}|${e.sizeBytes}|${e.sha256}`)
    .sort()
    .join("\n");
  return computeSha256Buffer(Buffer.from(canonical, "utf8"));
}

/**
 * Scans `public/setups/2027-s1` read-only and builds the versioned `setups-manifest.json` object.
 */
export function buildSetupsManifest(options = {}) {
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const setupsSubdir = options.setupsSubdir || "public/setups/2027-s1";
  const setupsAbsDir = path.resolve(rootDir, setupsSubdir);
  const manifestVersion = options.manifestVersion || DEFAULT_MANIFEST_VERSION;
  const seasonCode = options.seasonCode || DEFAULT_SEASON_CODE;
  const seasonName = options.seasonName || DEFAULT_SEASON_NAME;
  const generatedAt = options.generatedAt || new Date().toISOString();

  if (!fs.existsSync(setupsAbsDir)) {
    throw new Error(`Setups source directory does not exist: ${setupsAbsDir}`);
  }

  // Optional metadata enrichment (0 D1 reads, local static JSONs only)
  const legacy2027 = loadOptionalJson(path.join(rootDir, "public", "data", "setups-2027-s1-manifest.json"));
  const tracksCatalog = loadOptionalJson(path.join(rootDir, "src", "data", "iracing-tracks.json"));

  const legacyByPair = new Map();
  if (legacy2027 && Array.isArray(legacy2027.items)) {
    for (const item of legacy2027.items) {
      if (item && item.carSlug && item.trackSlug) {
        legacyByPair.set(`${item.carSlug}/${item.trackSlug}`, item);
      }
    }
  }

  const trackNameBySlug = new Map();
  if (Array.isArray(tracksCatalog)) {
    for (const t of tracksCatalog) {
      if (t && t.slug && t.name) {
        trackNameBySlug.set(String(t.slug), String(t.name));
      }
    }
  }

  const files = walkStoFilesSorted(setupsAbsDir, rootDir);
  const carsSpec = {};
  const tracksSpec = {};
  const entries = [];
  const usedTargets = new Set();

  for (const { fullPath, sourcePath } of files) {
    const relFromSetups = path.relative(setupsAbsDir, fullPath).replace(/\\/g, "/");
    const parts = relFromSetups.split("/").filter(Boolean);
    if (parts.length < 2) continue;

    const carSlug = parts[0].toLowerCase();
    const fileName = parts[parts.length - 1];
    const mappedCar = CAR_SLUG_TO_IRACING_ID[carSlug] || {
      carId: carSlug.replace(/-/g, ""),
      name: titleFromSlug(carSlug),
      carClass: "ROAD",
    };

    const parsedVariant = parseStoVariantMeta(fileName);
    const trackId = parsedVariant.trackId;
    const legacyMeta = legacyByPair.get(`${carSlug}/${trackId}`) || null;

    const rawBytes = fs.readFileSync(fullPath);
    const sizeBytes = rawBytes.byteLength;
    const sha256 = computeSha256Buffer(rawBytes);

    const carId = mappedCar.carId;
    const carName = (legacyMeta && legacyMeta.car) || mappedCar.name;
    const carClass = (legacyMeta && legacyMeta.carClass) || mappedCar.carClass;
    const trackName = (legacyMeta && legacyMeta.track) || trackNameBySlug.get(trackId) || titleFromSlug(trackId);
    const trackConfig = (legacyMeta && legacyMeta.config) || "Standard";

    if (!carsSpec[carId]) {
      carsSpec[carId] = {
        carId,
        carSlugs: [carSlug],
        name: carName,
        carClass,
      };
    } else if (!carsSpec[carId].carSlugs.includes(carSlug)) {
      carsSpec[carId].carSlugs.push(carSlug);
    }

    if (!tracksSpec[trackId]) {
      tracksSpec[trackId] = {
        trackId,
        name: trackName,
        configs: [trackConfig],
        supportedConditions: [...VALID_CONDITIONS],
      };
    } else if (!tracksSpec[trackId].configs.includes(trackConfig)) {
      tracksSpec[trackId].configs.push(trackConfig);
    }

    let targetFileName = fileName;
    const targetKey = `${carId}/${targetFileName}`.toLowerCase();
    if (usedTargets.has(targetKey)) {
      targetFileName = `${carSlug}__${fileName}`;
    }
    usedTargets.add(`${carId}/${targetFileName}`.toLowerCase());

    const idSuffix = parsedVariant.safe ? `${parsedVariant.session}-safe` : parsedVariant.session;
    const baseId = `${seasonCode.toLowerCase()}:${carId.replace(/\s+/g, "_")}:${trackId}:${parsedVariant.condition}:${idSuffix}`;
    let id = baseId;
    let dupIdx = 2;
    while (entries.some((existing) => existing.id === id)) {
      const fileStem = fileName.replace(/\.sto$/i, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
      id = `${baseId}:${fileStem}-${dupIdx++}`.replace(/-\d+$/, (m) => (entries.some((ex) => ex.id === `${baseId}:${fileStem}`) ? m : ""));
    }

    entries.push({
      id,
      revision: 1,
      season: seasonCode,
      carId,
      carSlug,
      carClass,
      trackId,
      trackConfig,
      condition: parsedVariant.condition,
      compatibleConditions: parsedVariant.compatibleConditions,
      session: parsedVariant.session,
      safe: parsedVariant.safe,
      sourcePath,
      targetDir: carId,
      targetFileName,
      sizeBytes,
      sha256,
      setupHash: legacyMeta && legacyMeta.setupHash ? String(legacyMeta.setupHash) : null,
    });
  }

  const byCondition = { dry: 0, wet: 0, mixed: 0 };
  for (const e of entries) {
    byCondition[e.condition] = (byCondition[e.condition] || 0) + 1;
  }

  const manifestSha256 = computeManifestDigest(entries);

  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    manifestVersion,
    season: seasonName,
    seasonCode,
    generatedAt,
    d1Reads: 0,
    hashAlgorithm: "sha256",
    targetLayout: "Documents/iRacing/setups/<carId>/<targetFileName>",
    manifestSha256,
    stats: {
      totalEntries: entries.length,
      uniqueCars: Object.keys(carsSpec).length,
      uniqueTracks: Object.keys(tracksSpec).length,
      byCondition,
    },
    compatibility: {
      conditions: [...VALID_CONDITIONS],
      sessions: [...VALID_SESSIONS],
      cars: carsSpec,
      tracks: tracksSpec,
    },
    entries,
  };
}

/**
 * Validates the structural schema, path-safety invariants, referential integrity,
 * and aggregate digest of a `setups-manifest.json` object.
 */
export function validateManifestSchema(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["manifest_not_an_object"] };
  }
  if (!SEMVER_RE.test(String(manifest.schemaVersion || ""))) {
    errors.push(`invalid_schema_version:${manifest.schemaVersion}`);
  }
  if (!SEMVER_RE.test(String(manifest.manifestVersion || ""))) {
    errors.push(`invalid_manifest_version:${manifest.manifestVersion}`);
  }
  if (manifest.hashAlgorithm !== "sha256") {
    errors.push(`unsupported_hash_algorithm:${manifest.hashAlgorithm}`);
  }
  if (!SHA256_RE.test(String(manifest.manifestSha256 || ""))) {
    errors.push("invalid_manifest_sha256");
  }
  if (!manifest.compatibility || typeof manifest.compatibility !== "object") {
    errors.push("missing_compatibility_catalog");
  }
  if (!Array.isArray(manifest.entries)) {
    errors.push("entries_not_an_array");
    return { valid: false, errors };
  }

  const cars = (manifest.compatibility && manifest.compatibility.cars) || {};
  const tracks = (manifest.compatibility && manifest.compatibility.tracks) || {};
  const seenIds = new Set();
  const seenTargets = new Set();

  for (let i = 0; i < manifest.entries.length; i++) {
    const e = manifest.entries[i];
    const loc = `entry[${i}](${e && e.id ? e.id : "unknown"})`;
    if (!e || typeof e !== "object") {
      errors.push(`${loc}:not_an_object`);
      continue;
    }
    if (!e.id || typeof e.id !== "string") {
      errors.push(`${loc}:missing_id`);
    } else if (seenIds.has(e.id)) {
      errors.push(`${loc}:duplicate_id:${e.id}`);
    } else {
      seenIds.add(e.id);
    }

    if (!SAFE_CAR_ID_RE.test(String(e.carId || ""))) {
      errors.push(`${loc}:unsafe_or_invalid_carId:${e.carId}`);
    } else if (!cars[e.carId]) {
      errors.push(`${loc}:unregistered_carId:${e.carId}`);
    }

    if (!SAFE_TRACK_ID_RE.test(String(e.trackId || ""))) {
      errors.push(`${loc}:unsafe_or_invalid_trackId:${e.trackId}`);
    } else if (!tracks[e.trackId]) {
      errors.push(`${loc}:unregistered_trackId:${e.trackId}`);
    }

    if (!VALID_CONDITIONS.includes(e.condition)) {
      errors.push(`${loc}:invalid_condition:${e.condition}`);
    }
    if (!Array.isArray(e.compatibleConditions) || e.compatibleConditions.length === 0) {
      errors.push(`${loc}:missing_compatibleConditions`);
    } else if (!e.compatibleConditions.every((c) => VALID_CONDITIONS.includes(c))) {
      errors.push(`${loc}:invalid_compatibleConditions`);
    }

    if (e.session && !VALID_SESSIONS.includes(e.session)) {
      errors.push(`${loc}:invalid_session:${e.session}`);
    }

    if (!SHA256_RE.test(String(e.sha256 || ""))) {
      errors.push(`${loc}:invalid_sha256:${e.sha256}`);
    }

    if (!Number.isInteger(e.sizeBytes) || e.sizeBytes <= 0 || e.sizeBytes > MAX_STO_BYTES) {
      errors.push(`${loc}:invalid_sizeBytes:${e.sizeBytes}`);
    }

    const src = String(e.sourcePath || "");
    if (!src || src.includes("..") || path.isAbsolute(src) || !src.toLowerCase().endsWith(".sto")) {
      errors.push(`${loc}:unsafe_sourcePath:${src}`);
    }

    if (e.targetDir !== e.carId) {
      errors.push(`${loc}:targetDir_mismatch:${e.targetDir}!=${e.carId}`);
    }
    if (!SAFE_FILENAME_RE.test(String(e.targetFileName || "")) || String(e.targetFileName).includes("..")) {
      errors.push(`${loc}:unsafe_targetFileName:${e.targetFileName}`);
    }

    const targetKey = `${e.targetDir}/${e.targetFileName}`.toLowerCase();
    if (seenTargets.has(targetKey)) {
      errors.push(`${loc}:duplicate_target_path:${targetKey}`);
    } else {
      seenTargets.add(targetKey);
    }
  }

  if (errors.length === 0) {
    const expectedDigest = computeManifestDigest(manifest.entries);
    if (expectedDigest !== manifest.manifestSha256) {
      errors.push(`manifest_digest_mismatch:expected=${expectedDigest},actual=${manifest.manifestSha256}`);
    }
  }

  return {
    valid: errors.length === 0,
    entryCount: manifest.entries.length,
    errors,
  };
}

/**
 * Resolves a requested `carId` against `manifest.compatibility.cars`.
 * Accepts canonical `carId` (e.g. `ferrari296gt3`) or known `carSlug` alias when `allowSlugAlias = true`.
 */
export function resolveCanonicalCarId(manifest, rawCarId, { allowSlugAlias = true } = {}) {
  const input = String(rawCarId || "").trim().toLowerCase();
  if (!input) return { ok: false, carId: null, reason: "missing_car_id" };
  if (!SAFE_CAR_ID_RE.test(input)) return { ok: false, carId: null, reason: "unsafe_car_id" };

  const cars = (manifest && manifest.compatibility && manifest.compatibility.cars) || {};
  if (cars[input]) {
    return { ok: true, carId: input, viaAlias: false };
  }
  if (allowSlugAlias) {
    for (const [cid, meta] of Object.entries(cars)) {
      if (Array.isArray(meta.carSlugs) && meta.carSlugs.includes(input)) {
        return { ok: true, carId: cid, viaAlias: true };
      }
    }
  }
  return { ok: false, carId: null, reason: "unknown_car_id" };
}

/**
 * Validates compatibility of a setup entry (or queries compatible entries) against
 * `{ carId, trackId, condition }`.
 *
 * If `entry` is passed, verifies that the specific entry is compatible with `{ carId, trackId, condition }`.
 * If `entry` is omitted, finds all compatible entries in `manifest` for `{ carId, trackId, condition }`.
 */
export function validateSetupCompatibility(manifest, { carId, trackId, condition } = {}, entry = null) {
  const reasons = [];
  const cars = (manifest && manifest.compatibility && manifest.compatibility.cars) || {};
  const tracks = (manifest && manifest.compatibility && manifest.compatibility.tracks) || {};

  const carRes = resolveCanonicalCarId(manifest, carId, { allowSlugAlias: true });
  if (!carRes.ok) {
    reasons.push(carRes.reason);
  }

  const normTrack = normalizeTrackId(trackId);
  if (!normTrack) {
    reasons.push("missing_track_id");
  } else if (!SAFE_TRACK_ID_RE.test(normTrack)) {
    reasons.push("unsafe_track_id");
  } else if (!tracks[normTrack]) {
    reasons.push("unknown_track_id");
  }

  const normCond = String(condition || "").trim().toLowerCase();
  if (!normCond) {
    reasons.push("missing_condition");
  } else if (!VALID_CONDITIONS.includes(normCond)) {
    reasons.push("invalid_condition");
  }

  if (reasons.length > 0) {
    return {
      compatible: false,
      carId: carRes.carId,
      trackId: normTrack || null,
      condition: normCond || null,
      reasons,
      matches: [],
    };
  }

  const canonicalCar = carRes.carId;
  const checkSingle = (item) => {
    const itemReasons = [];
    if (item.carId !== canonicalCar) itemReasons.push("incompatible_car");
    if (item.trackId !== normTrack) itemReasons.push("incompatible_track");
    const allowedConds = Array.isArray(item.compatibleConditions)
      ? item.compatibleConditions
      : [item.condition];
    if (item.condition !== normCond && !allowedConds.includes(normCond)) {
      itemReasons.push("incompatible_condition");
    }
    return itemReasons;
  };

  if (entry) {
    const entryReasons = checkSingle(entry);
    return {
      compatible: entryReasons.length === 0,
      carId: canonicalCar,
      carName: cars[canonicalCar] ? cars[canonicalCar].name : canonicalCar,
      trackId: normTrack,
      trackName: tracks[normTrack] ? tracks[normTrack].name : normTrack,
      condition: normCond,
      exactConditionMatch: entry.condition === normCond,
      reasons: entryReasons,
      matches: entryReasons.length === 0 ? [entry] : [],
    };
  }

  const matches = (manifest.entries || []).filter((item) => checkSingle(item).length === 0);
  if (matches.length === 0) {
    // Diagnose why no entry matched (whether car+track exists for another condition, or pair doesn't exist)
    const sameCarTrack = (manifest.entries || []).filter(
      (item) => item.carId === canonicalCar && item.trackId === normTrack
    );
    if (sameCarTrack.length > 0) {
      reasons.push("incompatible_condition");
    } else {
      reasons.push("no_setup_for_car_track_pair");
    }
  }

  return {
    compatible: matches.length > 0,
    carId: canonicalCar,
    carName: cars[canonicalCar] ? cars[canonicalCar].name : canonicalCar,
    trackId: normTrack,
    trackName: tracks[normTrack] ? tracks[normTrack].name : normTrack,
    condition: normCond,
    reasons,
    matches,
  };
}

/**
 * Verifies every manifest entry against actual `.sto` files on disk (SHA-256 + byte size).
 */
export function verifyManifestOnDisk(manifest, { rootDir = process.cwd() } = {}) {
  const schemaReport = validateManifestSchema(manifest);
  const missingFiles = [];
  const sizeMismatches = [];
  const checksumMismatches = [];

  if (!schemaReport.valid) {
    return {
      ok: false,
      schemaValid: false,
      schemaErrors: schemaReport.errors,
      checkedCount: 0,
      missingFiles,
      sizeMismatches,
      checksumMismatches,
    };
  }

  const absRoot = path.resolve(rootDir);
  for (const entry of manifest.entries) {
    const full = path.resolve(absRoot, entry.sourcePath);
    if (!full.startsWith(absRoot + path.sep)) {
      missingFiles.push({ id: entry.id, sourcePath: entry.sourcePath, reason: "path_escape" });
      continue;
    }
    if (!fs.existsSync(full)) {
      missingFiles.push({ id: entry.id, sourcePath: entry.sourcePath, reason: "not_found" });
      continue;
    }
    const buf = fs.readFileSync(full);
    if (buf.byteLength !== entry.sizeBytes) {
      sizeMismatches.push({
        id: entry.id,
        sourcePath: entry.sourcePath,
        expected: entry.sizeBytes,
        actual: buf.byteLength,
      });
    }
    const actualSha = computeSha256Buffer(buf);
    if (actualSha !== entry.sha256) {
      checksumMismatches.push({
        id: entry.id,
        sourcePath: entry.sourcePath,
        expected: entry.sha256,
        actual: actualSha,
      });
    }
  }

  return {
    ok:
      schemaReport.valid &&
      missingFiles.length === 0 &&
      sizeMismatches.length === 0 &&
      checksumMismatches.length === 0,
    schemaValid: true,
    schemaErrors: [],
    checkedCount: manifest.entries.length,
    missingFiles,
    sizeMismatches,
    checksumMismatches,
  };
}

function parseCliArgs(argv) {
  const opts = {
    mode: "verify",
    manifestPath: "setups-manifest.json",
    outPath: "setups-manifest.json",
    manifestVersion: DEFAULT_MANIFEST_VERSION,
    car: null,
    track: null,
    condition: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--build") opts.mode = "build";
    else if (a === "--verify") opts.mode = "verify";
    else if (a === "--check-compat") opts.mode = "compat";
    else if (a === "--out" && argv[i + 1]) opts.outPath = argv[++i];
    else if (a === "--manifest" && argv[i + 1]) opts.manifestPath = argv[++i];
    else if (a === "--version" && argv[i + 1]) opts.manifestVersion = argv[++i];
    else if (a === "--car" && argv[i + 1]) opts.car = argv[++i];
    else if (a === "--track" && argv[i + 1]) opts.track = argv[++i];
    else if (a === "--condition" && argv[i + 1]) opts.condition = argv[++i];
  }
  return opts;
}

function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const rootDir = process.cwd();

  if (opts.mode === "build") {
    const manifest = buildSetupsManifest({
      rootDir,
      manifestVersion: opts.manifestVersion,
    });
    const schemaCheck = validateManifestSchema(manifest);
    if (!schemaCheck.valid) {
      console.error(JSON.stringify({ ok: false, errors: schemaCheck.errors }, null, 2));
      process.exit(1);
    }
    const outAbs = path.resolve(rootDir, opts.outPath);
    fs.writeFileSync(outAbs, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    console.log(
      JSON.stringify(
        {
          ok: true,
          action: "build",
          outPath: path.relative(rootDir, outAbs).replace(/\\/g, "/"),
          schemaVersion: manifest.schemaVersion,
          manifestVersion: manifest.manifestVersion,
          manifestSha256: manifest.manifestSha256,
          stats: manifest.stats,
        },
        null,
        2
      )
    );
    return;
  }

  const manifestAbs = path.resolve(rootDir, opts.manifestPath);
  if (!fs.existsSync(manifestAbs)) {
    console.error(`Manifest file not found: ${manifestAbs}`);
    process.exit(1);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestAbs, "utf8"));

  if (opts.mode === "compat") {
    const res = validateSetupCompatibility(manifest, {
      carId: opts.car,
      trackId: opts.track,
      condition: opts.condition,
    });
    console.log(
      JSON.stringify(
        {
          compatible: res.compatible,
          carId: res.carId,
          carName: res.carName,
          trackId: res.trackId,
          trackName: res.trackName,
          condition: res.condition,
          reasons: res.reasons,
          matchCount: res.matches.length,
          matches: res.matches.map((m) => ({
            id: m.id,
            sourcePath: m.sourcePath,
            targetPath: `Documents/iRacing/setups/${m.targetDir}/${m.targetFileName}`,
            sha256: m.sha256,
          })),
        },
        null,
        2
      )
    );
    process.exit(res.compatible ? 0 : 2);
  }

  const report = verifyManifestOnDisk(manifest, { rootDir });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli();
}
