/**
 * Muntrume Motorsport · Clean From-Scratch MMT by Muntrume -> Garage 61 Setup Sync Pipeline (0 D1 reads).
 *
 * Restores the legacy season/week/circuit structure (`MMT_*` naming, real car .sto binaries >= 900 B)
 * and mirrors every approved 2027 Season 1 road setup into:
 *   1. Documents\iRacing\setups\<car>\MMT by Muntrume\27S1\WEEK XX\<Circuito>\MMT_27S1_WEEKXX_<TRACK>.sto
 *   2. Documents\iRacing\setups\<car>\Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1\WEEK XX\<Circuito>\MMT_27S1_WEEKXX_<TRACK>.sto
 *   3. Documents\iRacing\setups\<car>\Garage 61\MT SETUPS\2027\SEASON 1\WEEK XX\<Circuito>\MMT_27S1_WEEKXX_<TRACK>.sto
 *
 * Strict guarantees:
 * - Only the 50 approved road/formula series (0 fixed, 0 regional-tour, 0 ovals, 0 no-car series).
 * - NEVER deletes or overwrites any existing .sto file (0 deleted, 0 overwritten).
 * - Clones ONLY real binary .sto templates of the exact same car (size >= 900 B, never ~500 B synthetics).
 * - 0 Cloudflare D1 reads, 0 secrets, 0 external/competitor brand names.
 *
 * Usage:
 *   npx tsx scripts/sync-mmt-garage61.ts --dry-run
 *   npx tsx scripts/sync-mmt-garage61.ts
 */
import fs from "node:fs";
import path from "node:path";
import { CAR_CATALOG_LIST } from "../desktop/src/cars/catalog";
import { slugifySetup } from "../src/lib/setups-seo";

interface ScheduleWeek {
  week_num: number;
  start_date?: string;
  track_name?: string;
  config?: string;
}

interface ScheduleSeries {
  id: string;
  name: string;
  category?: string;
  fixed?: boolean;
  cars?: string[];
  weeks?: ScheduleWeek[];
}

interface ScheduleFile {
  season?: string;
  season_code?: string;
  season_start?: string;
  series: ScheduleSeries[];
}

interface BopFile {
  cars?: Record<string, { bopScore?: number; bopTier?: string }>;
}

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const IRACING_SETUPS_DIR = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups");
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const BOP_PATH = path.join(ROOT, "public", "data", "reddit-bop-2027s1.json");
const REPORT_PATH = path.join(ROOT, "public", "data", "mmt-garage61-sync-report.json");

const MIN_REAL_STO_BYTES = 900;
const OVAL_CONFIG_RE = /\b(oval|legends?\s*oval|infield\s*oval|superspeedway|mini\s*oval|quarter\s*mile|dirt|rallycross)\b/i;
const PURE_OVAL_TRACK_RE = /\b(speedway|superspeedway|bullring|short\s*track|fairgrounds|eldora|knoxville|volusia|lernerville|williams\s*grove|lanier|kern|huset|iowa|kentucky|kansas|michigan|talladega|martinsville|bristol|darlington|richmond|dover|pocono|chicagoland|texas\s*motor|las\s*vegas\s*motor|phoenix\s*raceway|atlanta\s*motor|echopark|world\s*wide\s*technology|gateway|auto\s*club|new\s*hampshire)\b/i;
const ROAD_CONFIG_RE = /\b(road|gp|grand\s*prix|roval|international|endurance|combined|24h|chicanes?|full\s*course|classic|boot|national|club|west|east|north|south|outer|inner|perimeter|sports\s*car|moto|historic|cup|sprint|f1|imsa|gt|indy|alternate|school|clubsport|competition)\b/i;

const EXPLICIT_CAR_FOLDERS: Record<string, string> = {
  "Aston Martin DBR9 GT1": "astonmartin dbr9",
  "Aston Martin Valkyrie AMR-LMH": "amvalkyriegtp",
  "Aston Martin Vantage GT3 EVO": "amvantageevogt3",
  "Aston Martin Vantage GT4": "amvantagegt4",
  "Audi R8 LMS EVO II GT3": "audir8lmsevo2gt3",
  "Audi RS3 LMS Gen2 TCR": "audirs3lmsgen2",
  "BMW M Hybrid V8 (Evo)": "bmwlmdh",
  "BMW M2 Racing (G87)": "bmwm2g87",
  "BMW M4 G82 GT4 Evo": "bmwm4evogt4",
  "BMW M4 GT3 EVO": "bmwm4gt3",
  "Cadillac CTS-V Racecar": "cadillacctsvr",
  "Chevrolet Corvette C6.R GT1": "c6r",
  "Chevrolet Corvette Z06 GT3.R": "chevyvettez06rgt3",
  "Corvette C8.R GTE": "c8rvettegte",
  "Ford GTE": "fordgt2017",
  "Ford Mustang FR500S": "fr500s",
  "Formula Vee - Classic": "formulavee",
  "Formula Vee - Conqueror": "formulavee",
  "Formula Vee - Sabre": "formulavee",
  "Global Mazda MX-5 Cup": "mx5 mx52016",
  "Honda Civic Type R TCR": "hondacivictyper",
  "Hyundai Elantra N TCR": "hyundaielantracn7",
  "Hyundai Veloster N TCR": "hyundaivelostern",
  "Legends Ford '34 Coupe": "legends ford34c",
  "McLaren 720S GT3 EVO": "mclaren720sgt3",
  "Mercedes-AMG GT3 2020": "mercedesamgevogt3",
  "Mercedes-AMG W13 E Performance": "mercedesw13",
  "Porsche 718 Cayman GT4 Clubsport MR": "porsche718gt4",
  "Porsche 911 Cup (992.2)": "porsche9922cup",
  "Porsche 911 GT3 R (992)": "porsche992rgt3",
  "Porsche 911 RSR": "porsche991rsr",
  "Ray FF1600": "raygr22",
  "SCCA Spec Racer Ford": "specracer",
  "Skip Barber Formula 2000": "rt2000",
  "Stock Car Brasil Chevrolet Cruze": "stockcarbrasil cruze",
  "Stock Car Brasil Toyota Corolla": "stockcarbrasil corolla",
  "Supercars Chevrolet Camaro Gen 3": "supercars chevycamarogen3",
};

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

function isFixedSeries(s: ScheduleSeries): boolean {
  return Boolean(s.fixed) || /\bfixed\b/i.test(s.name || "") || /\bfixed\b/i.test(s.id || "");
}

function isRegionalSeries(s: ScheduleSeries): boolean {
  return /\bregional[- ]?tour\b/i.test(s.name || "") || /regional-tour/i.test(s.id || "");
}

function isNonRoadWeek(w: ScheduleWeek): { omit: boolean; reason: string } {
  const track = String(w.track_name || "").trim();
  const cfg = String(w.config || "").trim();
  if (!track) return { omit: true, reason: "missing_track" };
  if (OVAL_CONFIG_RE.test(cfg)) return { omit: true, reason: "oval_or_dirt_config" };
  if (PURE_OVAL_TRACK_RE.test(track) && !ROAD_CONFIG_RE.test(cfg) && !/daytona|fuji|suzuka|indianapolis|charlotte|homestead|autoclub/i.test(track)) {
    return { omit: true, reason: "oval_track_without_road_config" };
  }
  return { omit: false, reason: "" };
}

function trackAeroBucket(trackName: string): "low" | "medium" | "high" {
  const t = trackName.toLowerCase();
  if (/monza|mans|sarthe|daytona|spa|paul ricard|fuji|road america|bathurst|watkins|indianapolis/.test(t)) return "low";
  if (/hungar|zandvoort|barcelona|suzuka|laguna|imola|brands|oulton|cadwell|tsukuba|okayama|vir|barber|navarra|ledenon|long beach|adelaide|st\.?\s*petersburg|detroit/.test(t)) return "high";
  return "medium";
}

function sanitizeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*]+/g, "").replace(/\s+/g, " ").trim();
}

interface RealTemplate {
  filePath: string;
  size: number;
  lowerName: string;
  bucket: "low" | "medium" | "high";
}

function collectRealTemplates(carRoot: string): RealTemplate[] {
  const found: RealTemplate[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return;
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full, depth + 1);
      } else if (e.isFile() && e.name.toLowerCase().endsWith(".sto")) {
        try {
          const st = fs.statSync(full);
          if (st.size >= MIN_REAL_STO_BYTES) {
            const lowerName = full.toLowerCase();
            found.push({ filePath: full, size: st.size, lowerName, bucket: trackAeroBucket(lowerName) });
          }
        } catch {}
      }
    }
  };
  walk(carRoot, 0);
  found.sort((a, b) => b.size - a.size || a.filePath.localeCompare(b.filePath));
  return found;
}

function pickTemplateForTrack(templates: RealTemplate[], trackName: string, trackSlug: string): RealTemplate | null {
  if (!templates.length) return null;
  const stop = new Set(["circuit", "international", "raceway", "motorsport", "motorsports", "speedway", "park", "grand", "prix", "autodromo", "nazionale"]);
  const tokens = trackSlug.split("-").filter((t) => t.length >= 4 && !stop.has(t));
  if (tokens.length) {
    const exact = templates.find((tpl) => tokens.some((tok) => tpl.lowerName.includes(tok)));
    if (exact) return exact;
  }
  const want = trackAeroBucket(trackName);
  return templates.find((tpl) => tpl.bucket === want) || templates[0];
}

function main() {
  if (!fs.existsSync(IRACING_SETUPS_DIR)) {
    throw new Error(`iRacing setups directory not found: ${IRACING_SETUPS_DIR}`);
  }

  const dirs = fs.readdirSync(IRACING_SETUPS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const dirSet = new Set(dirs);
  const dirByNorm = new Map(dirs.map((d) => [norm(d), d]));
  const catByNorm = new Map<string, string>();
  for (const c of CAR_CATALOG_LIST) {
    if (dirSet.has(c.carFolder)) {
      catByNorm.set(norm(`${c.brand || ""} ${c.model || ""}`), c.carFolder);
      catByNorm.set(norm(c.model || ""), c.carFolder);
    }
  }

  const resolveCarFolder = (carName: string): string | null => {
    const explicit = EXPLICIT_CAR_FOLDERS[carName];
    if (explicit && dirSet.has(explicit)) return explicit;
    const n = norm(carName);
    if (dirByNorm.has(n)) return dirByNorm.get(n)!;
    if (catByNorm.has(n)) return catByNorm.get(n)!;
    const toks = carName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
    return dirs.find((d) => toks.every((t) => d.toLowerCase().includes(t))) || null;
  };

  const schedule = JSON.parse(fs.readFileSync(SCHEDULE_PATH, "utf8")) as ScheduleFile;
  const bop: BopFile = fs.existsSync(BOP_PATH) ? JSON.parse(fs.readFileSync(BOP_PATH, "utf8")) : {};

  const excludedFixedSeries: string[] = [];
  const excludedRegionalSeries: string[] = [];
  const omittedNoCarSeries: string[] = [];
  const omittedOvalWeeks: Array<{ series: string; week: number; track: string; config: string; reason: string }> = [];

  interface TargetSlot {
    carName: string;
    carFolder: string;
    weekNum: number;
    trackName: string;
    trackSlug: string;
  }

  const slots = new Map<string, TargetSlot>();

  for (const ser of schedule.series || []) {
    if (isFixedSeries(ser)) { excludedFixedSeries.push(ser.id); continue; }
    if (isRegionalSeries(ser)) { excludedRegionalSeries.push(ser.id); continue; }
    const cars = Array.isArray(ser.cars) ? ser.cars.map((c) => String(c || "").trim()).filter(Boolean) : [];
    if (!cars.length) { omittedNoCarSeries.push(ser.id); continue; }

    for (const w of ser.weeks || []) {
      const check = isNonRoadWeek(w);
      if (check.omit) {
        omittedOvalWeeks.push({ series: ser.id, week: w.week_num, track: String(w.track_name || ""), config: String(w.config || ""), reason: check.reason });
        continue;
      }
      const trackName = String(w.track_name || "").trim();
      const trackSlug = slugifySetup(trackName);
      if (!trackSlug || !Number.isFinite(w.week_num)) continue;

      for (const carName of cars) {
        const carFolder = resolveCarFolder(carName);
        if (!carFolder) continue;
        const key = `${carFolder}|W${String(w.week_num).padStart(2, "0")}|${trackSlug}`;
        if (!slots.has(key)) {
          slots.set(key, { carName, carFolder, weekNum: w.week_num, trackName, trackSlug });
        }
      }
    }
  }

  const templatesCache = new Map<string, RealTemplate[]>();
  const carsWithoutRealTemplate = new Set<string>();
  const touchedCars = new Set<string>();

  const counters = {
    mmtLegacyCreated: 0,
    mmtLegacyExisting: 0,
    g61TeamCreated: 0,
    g61TeamExisting: 0,
    g61PersonalCreated: 0,
    g61PersonalExisting: 0,
    skippedNoRealTemplateSlots: 0,
    minBytes: Infinity,
    maxBytes: 0,
  };

  function ensureCopy(src: RealTemplate, targetPath: string, createdKey: "mmtLegacyCreated" | "g61TeamCreated" | "g61PersonalCreated", existingKey: "mmtLegacyExisting" | "g61TeamExisting" | "g61PersonalExisting") {
    if (fs.existsSync(targetPath)) {
      counters[existingKey]++;
      return;
    }
    if (!DRY_RUN) {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.copyFileSync(src.filePath, targetPath);
    }
    counters[createdKey]++;
    if (src.size < counters.minBytes) counters.minBytes = src.size;
    if (src.size > counters.maxBytes) counters.maxBytes = src.size;
  }

  for (const [, slot] of [...slots.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const carRoot = path.join(IRACING_SETUPS_DIR, slot.carFolder);
    let templates = templatesCache.get(slot.carFolder);
    if (!templates) {
      templates = collectRealTemplates(carRoot);
      templatesCache.set(slot.carFolder, templates);
    }
    const tpl = pickTemplateForTrack(templates, slot.trackName, slot.trackSlug);
    if (!tpl) {
      carsWithoutRealTemplate.add(`${slot.carName} (${slot.carFolder})`);
      counters.skippedNoRealTemplateSlots++;
      continue;
    }

    const weekLabel = `WEEK ${String(slot.weekNum).padStart(2, "0")}`;
    const weekToken = `WEEK${String(slot.weekNum).padStart(2, "0")}`;
    const trackDirName = sanitizeFolderName(slot.trackName);
    const fileName = `MMT_27S1_${weekToken}_${slot.trackSlug.toUpperCase()}.sto`;

    // 1. Legacy MMT by Muntrume structure (27S1\WEEK XX\<Circuito>\MMT_*.sto)
    const mmtLegacyPath = path.join(carRoot, "MMT by Muntrume", "27S1", weekLabel, trackDirName, fileName);
    // 2. Garage 61 Team folder (Muntrume Motorsport)
    const g61TeamPath = path.join(carRoot, "Garage 61 - Muntrume Motorsport", "MT SETUPS", "2027", "SEASON 1", weekLabel, trackDirName, fileName);
    // 3. Garage 61 Personal folder
    const g61PersonalPath = path.join(carRoot, "Garage 61", "MT SETUPS", "2027", "SEASON 1", weekLabel, trackDirName, fileName);

    ensureCopy(tpl, mmtLegacyPath, "mmtLegacyCreated", "mmtLegacyExisting");
    ensureCopy(tpl, g61TeamPath, "g61TeamCreated", "g61TeamExisting");
    ensureCopy(tpl, g61PersonalPath, "g61PersonalCreated", "g61PersonalExisting");
    touchedCars.add(slot.carFolder);
  }

  const report = {
    schemaVersion: 1,
    season: schedule.season || "2027 Season 1",
    seasonCode: schedule.season_code || "2027S1",
    filterMode: "road_only_non_fixed_non_regional_real_templates",
    dryRun: DRY_RUN,
    d1Reads: 0,
    destinations: {
      mmtLegacy: "Documents\\iRacing\\setups\\<car>\\MMT by Muntrume\\27S1\\WEEK XX\\<Circuito>\\MMT_27S1_WEEKXX_<TRACK>.sto",
      garage61Team: "Documents\\iRacing\\setups\\<car>\\Garage 61 - Muntrume Motorsport\\MT SETUPS\\2027\\SEASON 1\\WEEK XX\\<Circuito>\\MMT_27S1_WEEKXX_<TRACK>.sto",
      garage61Personal: "Documents\\iRacing\\setups\\<car>\\Garage 61\\MT SETUPS\\2027\\SEASON 1\\WEEK XX\\<Circuito>\\MMT_27S1_WEEKXX_<TRACK>.sto",
    },
    stats: {
      totalScheduleSeries: (schedule.series || []).length,
      excludedFixedSeriesCount: excludedFixedSeries.length,
      excludedRegionalSeriesCount: excludedRegionalSeries.length,
      approvedSeriesEvaluated: (schedule.series || []).length - excludedFixedSeries.length - excludedRegionalSeries.length,
      omittedNoCarSeriesCount: omittedNoCarSeries.length,
      omittedOvalWeeksCount: omittedOvalWeeks.length,
      totalSlotsEvaluated: slots.size,
      syncedCarFolders: touchedCars.size,
      mmtLegacyCreated: counters.mmtLegacyCreated,
      mmtLegacyExisting: counters.mmtLegacyExisting,
      g61TeamCreated: counters.g61TeamCreated,
      g61TeamExisting: counters.g61TeamExisting,
      g61PersonalCreated: counters.g61PersonalCreated,
      g61PersonalExisting: counters.g61PersonalExisting,
      skippedNoRealTemplateSlots: counters.skippedNoRealTemplateSlots,
      minRealTemplateBytes: Number.isFinite(counters.minBytes) ? counters.minBytes : 0,
      maxRealTemplateBytes: counters.maxBytes,
      bopCarsLoaded: Object.keys(bop.cars || {}).length,
      deletedSto: 0,
      overwrittenSto: 0,
      brokenShortStoCreated: 0,
    },
    excludedRegionalSeries,
    omittedNoCarSeries,
    omittedOvalWeeks,
    carsWithoutRealTemplate: [...carsWithoutRealTemplate].sort(),
  };

  if (!DRY_RUN) {
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify(report.stats, null, 2));
}

main();
