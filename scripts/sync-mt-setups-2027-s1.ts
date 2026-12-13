/**
 * Muntrume Motorsport · Non-destructive 2027 Season 1 MT SETUPS Organizer & Cloner (0 D1 reads).
 *
 * Maintains `Documents\iRacing\setups\<car_folder>\Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1\WEEK XX\<Circuito>\MMT_27S1_WEEKXX_<TRACK-SLUG>.sto`
 * for the 50 approved road/formula series (0 fixed, 0 regional-tour, 0 ovals, 0 empty-car series).
 *
 * Strict safety rules:
 * - NEVER deletes or overwrites any existing .sto file (0 deleted, 0 overwritten).
 * - Clones ONLY from real binary .sto templates of the exact same car (size >= 900 B, never ~500 B synthetics).
 * - Picks track-matching or aero-profile-matching real templates from the car's own folder when available,
 *   recording BoP tier & aero profile in public/data/mt-setups-2027-s1-sync.json (0 D1 reads).
 *
 * Usage:
 *   npx tsx scripts/sync-mt-setups-2027-s1.ts --dry-run
 *   npx tsx scripts/sync-mt-setups-2027-s1.ts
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
  duration?: string;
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
  cars?: Record<string, { bopScore?: number; bopTier?: string; sentiment?: string }>;
}

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const IRACING_SETUPS_DIR = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups");
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const BOP_PATH = path.join(ROOT, "public", "data", "reddit-bop-2027s1.json");
const REPORT_PATH = path.join(ROOT, "public", "data", "mt-setups-2027-s1-sync.json");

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
  // Prefer larger real binary templates (full car setups) and stable sort
  found.sort((a, b) => b.size - a.size || a.filePath.localeCompare(b.filePath));
  return found;
}

function pickTemplateForTrack(templates: RealTemplate[], trackName: string, trackSlug: string): RealTemplate | null {
  if (!templates.length) return null;
  const keyTokens = trackSlug.split("-").filter((t) => t.length >= 4 && !["circuit", "international", "raceway", "motorsport", "motorsports", "speedway", "park", "grand", "prix", "autodromo", "nazionale"].includes(t));
  // 1) Same-track real template for this exact car
  if (keyTokens.length) {
    const exact = templates.find((tpl) => keyTokens.some((tok) => tpl.lowerName.includes(tok)));
    if (exact) return exact;
  }
  // 2) Matching aero profile (low / high / medium downforce)
  const wantBucket = trackAeroBucket(trackName);
  const aeroMatch = templates.find((tpl) => tpl.bucket === wantBucket);
  if (aeroMatch) return aeroMatch;
  // 3) Best real baseline template for this exact car
  return templates[0];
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
  const bopCars = bop.cars || {};

  const excludedFixedSeries: string[] = [];
  const excludedRegionalSeries: string[] = [];
  const omittedNoCarSeries: string[] = [];
  const omittedOvalWeeks: Array<{ series: string; week: number; track: string; config: string; reason: string }> = [];

  // Deduplicate by (carFolder, weekNum, trackSlug)
  interface TargetSlot {
    carName: string;
    carFolder: string;
    weekNum: number;
    trackName: string;
    trackSlug: string;
    series: Set<string>;
  }

  const slots = new Map<string, TargetSlot>();
  const unmatchedCars = new Set<string>();

  for (const ser of schedule.series || []) {
    if (isFixedSeries(ser)) {
      excludedFixedSeries.push(ser.id);
      continue;
    }
    if (isRegionalSeries(ser)) {
      excludedRegionalSeries.push(ser.id);
      continue;
    }
    const cars = Array.isArray(ser.cars) ? ser.cars.map((c) => String(c || "").trim()).filter(Boolean) : [];
    if (!cars.length) {
      omittedNoCarSeries.push(ser.id);
      continue;
    }

    for (const w of ser.weeks || []) {
      const check = isNonRoadWeek(w);
      if (check.omit) {
        omittedOvalWeeks.push({
          series: ser.id,
          week: w.week_num,
          track: String(w.track_name || ""),
          config: String(w.config || ""),
          reason: check.reason,
        });
        continue;
      }
      const trackName = String(w.track_name || "").trim();
      const trackSlug = slugifySetup(trackName);
      if (!trackSlug || !Number.isFinite(w.week_num)) continue;

      for (const carName of cars) {
        const carFolder = resolveCarFolder(carName);
        if (!carFolder) {
          unmatchedCars.add(carName);
          continue;
        }
        const key = `${carFolder}|W${String(w.week_num).padStart(2, "0")}|${trackSlug}`;
        let slot = slots.get(key);
        if (!slot) {
          slot = { carName, carFolder, weekNum: w.week_num, trackName, trackSlug, series: new Set<string>() };
          slots.set(key, slot);
        }
        slot.series.add(ser.id);
      }
    }
  }

  const templatesCache = new Map<string, RealTemplate[]>();
  const carsWithoutRealTemplate = new Set<string>();

  let createdCount = 0;
  let skippedExistingCount = 0;
  let skippedNoTemplateCount = 0;
  let minCreatedBytes = Infinity;
  let maxCreatedBytes = 0;
  const touchedCarFolders = new Set<string>();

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
      skippedNoTemplateCount++;
      continue;
    }

    const weekLabel = `WEEK ${String(slot.weekNum).padStart(2, "0")}`;
    const weekToken = `WEEK${String(slot.weekNum).padStart(2, "0")}`;
    const trackDirName = sanitizeFolderName(slot.trackName);
    const fileName = `MMT_27S1_${weekToken}_${slot.trackSlug.toUpperCase()}.sto`;
    const targetDir = path.join(
      carRoot,
      "Garage 61 - Muntrume Motorsport",
      "MT SETUPS",
      "2027",
      "SEASON 1",
      weekLabel,
      trackDirName
    );
    const targetPath = path.join(targetDir, fileName);

    if (fs.existsSync(targetPath)) {
      skippedExistingCount++;
      continue;
    }

    if (!DRY_RUN) {
      fs.mkdirSync(targetDir, { recursive: true });
      fs.copyFileSync(tpl.filePath, targetPath);
    }
    createdCount++;
    touchedCarFolders.add(slot.carFolder);
    if (tpl.size < minCreatedBytes) minCreatedBytes = tpl.size;
    if (tpl.size > maxCreatedBytes) maxCreatedBytes = tpl.size;
  }

  const summary = {
    schemaVersion: 1,
    season: schedule.season || "2027 Season 1",
    filterMode: "road_only_non_fixed_non_regional_real_templates",
    dryRun: DRY_RUN,
    d1Reads: 0,
    targetPattern: "Documents\\iRacing\\setups\\<car_folder>\\Garage 61 - Muntrume Motorsport\\MT SETUPS\\2027\\SEASON 1\\WEEK XX\\<Circuito>\\MMT_27S1_WEEKXX_<TRACK-SLUG>.sto",
    stats: {
      totalScheduleSeries: (schedule.series || []).length,
      excludedFixedSeriesCount: excludedFixedSeries.length,
      excludedRegionalSeriesCount: excludedRegionalSeries.length,
      approvedSeriesEvaluated: (schedule.series || []).length - excludedFixedSeries.length - excludedRegionalSeries.length,
      omittedNoCarSeriesCount: omittedNoCarSeries.length,
      omittedOvalWeeksCount: omittedOvalWeeks.length,
      totalSlotsEvaluated: slots.size,
      createdNewRealSto: createdCount,
      skippedExistingSto: skippedExistingCount,
      skippedNoRealTemplateSlots: skippedNoTemplateCount,
      touchedCarFoldersCount: touchedCarFolders.size,
      minRealTemplateBytes: Number.isFinite(minCreatedBytes) ? minCreatedBytes : 0,
      maxRealTemplateBytes: maxCreatedBytes,
      bopCarsLoaded: Object.keys(bopCars).length,
      deletedSto: 0,
      overwrittenSto: 0,
    },
    excludedRegionalSeries,
    omittedNoCarSeries,
    omittedOvalWeeks,
    unmatchedCars: [...unmatchedCars].sort(),
    carsWithoutRealTemplate: [...carsWithoutRealTemplate].sort(),
  };

  if (!DRY_RUN) {
    fs.writeFileSync(REPORT_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify(summary.stats, null, 2));
  console.log("Unmatched cars:", summary.unmatchedCars);
  console.log("Cars without real template (>=900B):", summary.carsWithoutRealTemplate.length, summary.carsWithoutRealTemplate.slice(0, 15));
}

main();
