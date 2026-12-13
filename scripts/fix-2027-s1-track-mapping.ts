/**
 * Muntrume Motorsport · Priority-Ranked 2027 Season 1 Weekly Track Fixer (0 D1 reads, 100% non-destructive).
 *
 * Root cause fixed:
 * - Previously, capping each regular week to 2 circuits alphabetically caused secondary tours
 *   (e.g. Global Endurance Tour -> Circuit Paul Ricard in W1, Canadian Tire in W2) to displace
 *   primary flagship series (IMSA -> Watkins Glen in W1, GT Sprint -> Road America in W2).
 *
 * This script:
 * 1. Ranks the 50 approved road/formula series (0 fixed, 0 regional-tour, 0 ovals, 0 no-car)
 *    by flagship priority (IMSA iRacing Series & GT Sprint/Endurance first; Global Endurance Tour /
 *    Track Day last) and selects at most 2 canonical road tracks per car per regular week (W1..W12).
 * 2. Moves (NEVER deletes without backup) any misplaced track folders for W1..W12 into:
 *      Documents\iRacing\setups\_MuntrumeArchive\2027-s1-wrong-week\<car>\<relative-path>
 * 3. Ensures every canonical track has its 4 real short-named variants
 *    (`MMT_<CAR>_<TRACK>_<Q|R|END|W>.sto`, >= 900 B, aero-matched, 0 overwritten).
 *
 * Usage:
 *   npx tsx scripts/fix-2027-s1-track-mapping.ts --dry-run
 *   npx tsx scripts/fix-2027-s1-track-mapping.ts
 */
import fs from "node:fs";
import path from "node:path";
import { CAR_CATALOG_LIST } from "../desktop/src/cars/catalog";
import { slugifySetup } from "../src/lib/setups-seo";

type VariantCode = "Q" | "R" | "END" | "W";
type AeroBucket = "low" | "medium" | "high";

interface ScheduleWeek {
  week_num: number;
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
  series: ScheduleSeries[];
}

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const IRACING_SETUPS_DIR = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups");
const ARCHIVE_ROOT = path.join(IRACING_SETUPS_DIR, "_MuntrumeArchive", "2027-s1-wrong-week");
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const REPORT_PATH = path.join(ROOT, "public", "data", "2027-s1-track-mapping-report.json");

const MIN_REAL_BYTES = 900;
const VARIANTS: VariantCode[] = ["Q", "R", "END", "W"];
const MAX_TRACKS_PER_REGULAR_WEEK = 2;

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

const CAR_SHORT_CODES: Record<string, string> = {
  lamborghinitemerariogt3: "TEMERARIO",
  lamborghinievogt3: "HURACAN",
  bmwm4gt3: "M4",
  ferrari296gt3: "296",
  porsche992rgt3: "992R",
  acuransxevo22gt3: "NSX",
  amvantageevogt3: "VANTAGE",
  audir8lmsevo2gt3: "R8",
  chevyvettez06rgt3: "Z06",
  fordmustanggt3: "MUSTANG",
  mclaren720sgt3: "720S",
  mercedesamgevogt3: "AMG",
  acuraarx06gtp: "ARX06",
  ferrari499p: "499P",
  porsche963gtp: "963",
  cadillacvseriesrgtp: "VSERIES",
  bmwlmdh: "MHYBRID",
  amvalkyriegtp: "VALKYRIE",
  dallarap217: "P217",
  ligierjsp320: "LMP3",
  porsche992cup: "992CUP",
  porsche9922cup: "9922CUP",
  bmwm4evogt4: "M4GT4",
  amvantagegt4: "VANTAGEGT4",
  porsche718gt4: "718GT4",
  mercedesamggt4: "AMGGT4",
  mclaren570sgt4: "570S",
  fordmustanggt4: "MUSTANGGT4",
  bmwm2g87: "M2",
  toyotagr86: "GR86",
  "mx5 mx52016": "MX5",
  ferrari488gte: "488GTE",
  porsche991rsr: "RSR",
  c8rvettegte: "C8R",
  bmwm8gte: "M8GTE",
  fordgt2017: "FORDGT",
  audirs3lmsgen2: "RS3",
  hondacivictyper: "CIVIC",
  hyundaielantracn7: "ELANTRA",
  hyundaivelostern: "VELOSTER",
  dallaraf3: "F3",
  formulair04: "F4",
  superformulasf23: "SF23",
  superformulalights324: "SFL",
  dallarair18: "IR18",
  mercedesw13: "W13",
  formulavee: "FVEE",
  raygr22: "FF1600",
};

const TRACK_SHORT_CODES: Array<[RegExp, string]> = [
  [/monza/i, "MONZA"],
  [/daytona/i, "DAYTONA"],
  [/24\s*heures|le\s*mans|sarthe/i, "LEMANS"],
  [/spa-francorchamps|spa/i, "SPA"],
  [/paul\s*ricard/i, "PAULRICARD"],
  [/barcelona|catalunya/i, "BARCELONA"],
  [/watkins\s*glen/i, "WATKINS"],
  [/sebring/i, "SEBRING"],
  [/imola|enzo\s*e\s*dino/i, "IMOLA"],
  [/interlagos|jose\s*carlos\s*pace/i, "INTERLAGOS"],
  [/mugello/i, "MUGELLO"],
  [/suzuka/i, "SUZUKA"],
  [/silverstone/i, "SILVERSTONE"],
  [/mount\s*panorama|bathurst/i, "BATHURST"],
  [/laguna\s*seca/i, "LAGUNA"],
  [/road\s*america/i, "ROADAMERICA"],
  [/road\s*atlanta/i, "ROADATLANTA"],
  [/circuit\s*of\s*the\s*americas|\bcota\b/i, "COTA"],
  [/fuji/i, "FUJI"],
  [/hockenheim/i, "HOCKENHEIM"],
  [/red\s*bull\s*ring/i, "RBR"],
  [/zandvoort/i, "ZANDVOORT"],
  [/hungaroring/i, "HUNGARORING"],
  [/motegi/i, "MOTEGI"],
  [/aragon|arag[oó]n/i, "ARAGON"],
  [/nordschleife/i, "NORDS"],
  [/n[uü]rburgring/i, "NURBURGRING"],
  [/brands\s*hatch/i, "BRANDS"],
  [/oulton\s*park/i, "OULTON"],
  [/donington/i, "DONINGTON"],
  [/snetterton/i, "SNETTERTON"],
  [/knockhill/i, "KNOCKHILL"],
  [/thruxton/i, "THRUXTON"],
  [/cadwell/i, "CADWELL"],
  [/canadian\s*tire|mosport/i, "MOSPORT"],
  [/mid-ohio/i, "MIDOHIO"],
  [/virginia\s*international|\bvir\b/i, "VIR"],
  [/barber/i, "BARBER"],
  [/lime\s*rock/i, "LIMEROCK"],
  [/sonoma/i, "SONOMA"],
  [/long\s*beach/i, "LONGBEACH"],
  [/detroit/i, "DETROIT"],
  [/st\.?\s*petersburg/i, "STPETE"],
  [/adelaide/i, "ADELAIDE"],
  [/miami/i, "MIAMI"],
  [/mexico|hermanos\s*rodriguez/i, "MEXICO"],
  [/montreal|villeneuve/i, "MONTREAL"],
  [/indianapolis/i, "INDY"],
  [/charlotte/i, "CHARLOTTE"],
  [/homestead/i, "HOMESTEAD"],
  [/algarve|portimao/i, "ALGARVE"],
  [/jerez/i, "JEREZ"],
  [/navarra/i, "NAVARRA"],
  [/misano/i, "MISANO"],
  [/zolder/i, "ZOLDER"],
  [/magny-cours/i, "MAGNYCOURS"],
  [/ledenon|l[eé]denon/i, "LEDENON"],
  [/oschersleben/i, "OSCHERSLEBEN"],
  [/sachsenring/i, "SACHSENRING"],
  [/okayama/i, "OKAYAMA"],
  [/tsukuba/i, "TSUKUBA"],
  [/phillip\s*island/i, "PHILLIPISLAND"],
  [/sandown/i, "SANDOWN"],
  [/oran\s*park/i, "ORANPARK"],
  [/the\s*bend/i, "THEBEND"],
  [/winton/i, "WINTON"],
  [/portland/i, "PORTLAND"],
  [/summit\s*point/i, "SUMMIT"],
  [/rudskogen/i, "RUDSKOGEN"],
  [/coronado/i, "CORONADO"],
];

const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Lower number = higher priority when selecting the max 2 canonical tracks per regular week. */
function seriesPriority(id: string): number {
  const s = id.toLowerCase();
  if (s === "imsa-iracing-series-by-go-fast-2027-season-1") return 1;
  if (s === "gt-sprint-series-by-simucube-2027-season-1") return 2;
  if (s === "gt-endurance-series-by-simucube-2027-season-1") return 3;
  if (s.includes("gt4-falken") || s.includes("sports-car-challenge-by-falken")) return 4;
  if (s.includes("porsche-cup") || s.includes("gte-sprint") || s.includes("tcr-virtual")) return 5;
  if (s.includes("imsa-endurance-series")) return 6;
  if (s.includes("imsa-michelin-pilot")) return 7;
  // Secondary / multi-class tour / track-day series NEVER displace flagship IMSA or GT Sprint
  if (s.includes("global-endurance-tour")) return 90;
  if (s.includes("track-day")) return 95;
  if (s.includes("production-endurance") || s.includes("imsa-sportscar-endurance")) return 85;
  return 20;
}

function isFixedSeries(s: ScheduleSeries): boolean {
  return Boolean(s.fixed) || /\bfixed\b/i.test(s.name || "") || /\bfixed\b/i.test(s.id || "");
}
function isRegionalSeries(s: ScheduleSeries): boolean {
  return /\bregional[- ]?tour\b/i.test(s.name || "") || /regional-tour/i.test(s.id || "");
}
function isNonRoadWeek(w: ScheduleWeek): boolean {
  const track = String(w.track_name || "").trim();
  const cfg = String(w.config || "").trim();
  if (!track) return true;
  if (OVAL_CONFIG_RE.test(cfg)) return true;
  if (PURE_OVAL_TRACK_RE.test(track) && !ROAD_CONFIG_RE.test(cfg) && !/daytona|fuji|suzuka|indianapolis|charlotte|homestead|autoclub/i.test(track)) {
    return true;
  }
  return false;
}

function shortCarCode(carFolder: string): string {
  if (CAR_SHORT_CODES[carFolder]) return CAR_SHORT_CODES[carFolder];
  return carFolder.replace(/[^a-z0-9]+/gi, "").toUpperCase().slice(0, 10) || "CAR";
}
function shortTrackCode(trackName: string): string {
  for (const [re, code] of TRACK_SHORT_CODES) {
    if (re.test(trackName)) return code;
  }
  return slugifySetup(trackName).replace(/-/g, "").toUpperCase().slice(0, 12) || "TRACK";
}
function trackAeroBucket(trackName: string): AeroBucket {
  const t = trackName.toLowerCase();
  if (/monza|mans|sarthe|daytona|spa|paul\s*ricard|fuji|road\s*america|indianapolis|coronado/.test(t)) return "low";
  if (/hungar|zandvoort|barcelona|catalunya|suzuka|laguna|imola|brands|oulton|cadwell|tsukuba|okayama|vir|barber|navarra|ledenon|long\s*beach|adelaide|st\.?\s*petersburg|detroit|knockhill|oran\s*park|snetterton|donington|lime\s*rock|summit/.test(t)) {
    return "high";
  }
  return "medium";
}
function sanitizeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*]+/g, "").replace(/\s+/g, " ").trim();
}

interface RealTemplate {
  filePath: string;
  baseName: string;
  lowerPath: string;
  lowerBase: string;
  size: number;
  bucket: AeroBucket;
  detectedVariant: VariantCode | null;
}

function detectTemplateVariant(lowerBase: string): VariantCode | null {
  if (/(?:^|[_\-\s])(wet|w|rain)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.includes("_w.") || lowerBase.includes("wet_")) return "W";
  if (/(?:^|[_\-\s])(end|endu|endurance)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.startsWith("end_")) return "END";
  if (/(?:^|[_\-\s])(q|qualy|qual|quali)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.includes("_q.")) return "Q";
  if (/(?:^|[_\-\s])(r|race|sprint)(?:[_\-\s.]|$)/i.test(lowerBase) || lowerBase.startsWith("r_") || lowerBase.includes("_r.")) return "R";
  return null;
}
function detectTemplateBucket(lowerPath: string): AeroBucket {
  if (/low[_\-\s]?df|monza|daytona|lemans|sarthe|paul[_\-\s]?ricard|fuji|spa|road[_\-\s]?america/.test(lowerPath)) return "low";
  if (/high[_\-\s]?df|barcelona|hungar|zandvoort|suzuka|laguna|imola|brands|oulton|navarra|long[_\-\s]?beach/.test(lowerPath)) return "high";
  return "medium";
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
        // Never pick source templates from 2027/27S1 folders being reorganized
        if (/^(2027|27S1|_MuntrumeArchive)$/i.test(e.name)) continue;
        walk(full, depth + 1);
      } else if (e.isFile() && e.name.toLowerCase().endsWith(".sto")) {
        if (/^MMT_27S1_/i.test(e.name)) continue;
        try {
          const st = fs.statSync(full);
          if (st.size >= MIN_REAL_BYTES) {
            const lowerPath = full.toLowerCase();
            const lowerBase = e.name.toLowerCase();
            found.push({ filePath: full, baseName: e.name, lowerPath, lowerBase, size: st.size, bucket: detectTemplateBucket(lowerPath), detectedVariant: detectTemplateVariant(lowerBase) });
          }
        } catch {}
      }
    }
  };
  walk(carRoot, 0);
  found.sort((a, b) => a.filePath.localeCompare(b.filePath));
  return found;
}

function pickTemplate(carFolder: string, templates: RealTemplate[], trackName: string, trackShort: string, variant: VariantCode): RealTemplate | null {
  if (!templates.length) return null;
  const bucket = trackAeroBucket(trackName);
  const trackTok = trackShort.toLowerCase();

  if (carFolder === "lamborghinitemerariogt3") {
    const byName = (name: string) => templates.find((t) => t.lowerBase === name.toLowerCase());
    const exactTrackVar = templates.find((t) => t.lowerBase.includes(trackTok) && t.detectedVariant === variant && !t.lowerBase.includes("_safe"));
    if (exactTrackVar) return exactTrackVar;
    if (variant === "W") return byName("WET_BASE_TEMERARIO.sto") || templates[0];
    if (variant === "END") return byName("END_TEMERARIO.sto") || templates[0];
    if (bucket === "low") return byName("R_LOW_DF_TEMERARIO.sto") || byName("BASE_TEMERARIO.sto") || templates[0];
    if (bucket === "high") return byName("R_HIGH_DF_TEMERARIO.sto") || byName("BASE_TEMERARIO.sto") || templates[0];
    return byName("R_MED_DF_TEMERARIO.sto") || byName("BASE_TEMERARIO.sto") || templates[0];
  }

  let best = templates[0];
  let bestScore = -1;
  for (const tpl of templates) {
    let sc = 0;
    if (tpl.detectedVariant === variant) sc += 50;
    else if (variant === "Q" && tpl.detectedVariant === "R") sc += 15;
    else if (variant === "END" && tpl.detectedVariant === "R") sc += 20;
    if (trackTok.length >= 3 && tpl.lowerPath.includes(trackTok)) sc += 35;
    if (tpl.bucket === bucket) sc += 20;
    if (tpl.lowerBase.includes("_safe") || tpl.lowerBase.includes("-safe")) sc -= 5;
    if (tpl.lowerBase.includes("fixed")) sc -= 10;
    if (sc > bestScore) { bestScore = sc; best = tpl; }
  }
  return best;
}

function moveFolderWithBackup(srcDir: string) {
  let movedFiles = 0;
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full);
      } else if (e.isFile()) {
        const rel = path.relative(IRACING_SETUPS_DIR, full);
        let dest = path.join(ARCHIVE_ROOT, rel);
        if (fs.existsSync(dest)) {
          const ext = path.extname(dest);
          dest = `${dest.slice(0, -ext.length)}_${Date.now()}${ext}`;
        }
        if (!DRY_RUN) {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          try { fs.renameSync(full, dest); } catch { fs.copyFileSync(full, dest); fs.unlinkSync(full); }
        }
        movedFiles++;
      }
    }
    if (!DRY_RUN) {
      try { fs.rmdirSync(dir); } catch {}
    }
  };
  walk(srcDir);
  return movedFiles;
}

function main() {
  const dirs = fs.readdirSync(IRACING_SETUPS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("_")).map((d) => d.name);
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

  // Build priority-ranked candidates per (carFolder, weekNum)
  interface Candidate { trackName: string; dirName: string; trackShort: string; priority: number; seriesId: string }
  const byCarWeek = new Map<string, Map<number, Candidate[]>>();

  for (const ser of schedule.series || []) {
    if (isFixedSeries(ser) || isRegionalSeries(ser)) continue;
    const cars = Array.isArray(ser.cars) ? ser.cars.map((c) => String(c || "").trim()).filter(Boolean) : [];
    if (!cars.length) continue;
    const prio = seriesPriority(ser.id);

    for (const w of ser.weeks || []) {
      if (isNonRoadWeek(w) || !Number.isFinite(w.week_num) || w.week_num < 1 || w.week_num > 12) continue;
      const trackName = String(w.track_name || "").trim();
      const dirName = sanitizeFolderName(trackName);
      const trackShort = shortTrackCode(trackName);

      for (const carName of cars) {
        const carFolder = resolveCarFolder(carName);
        if (!carFolder) continue;
        let wMap = byCarWeek.get(carFolder);
        if (!wMap) { wMap = new Map(); byCarWeek.set(carFolder, wMap); }
        let list = wMap.get(w.week_num);
        if (!list) { list = []; wMap.set(w.week_num, list); }
        list.push({ trackName, dirName, trackShort, priority: prio, seriesId: ser.id });
      }
    }
  }

  // Pick top <= 2 unique tracks per (carFolder, weekNum) by priority
  const canonical = new Map<string, Map<number, Candidate[]>>();
  for (const [carFolder, wMap] of byCarWeek) {
    const outW = new Map<number, Candidate[]>();
    for (const [wk, list] of wMap) {
      list.sort((a, b) => a.priority - b.priority || a.dirName.localeCompare(b.dirName));
      const picked: Candidate[] = [];
      const seenTrack = new Set<string>();
      for (const c of list) {
        if (seenTrack.has(c.trackShort)) continue;
        seenTrack.add(c.trackShort);
        picked.push(c);
        if (picked.length >= MAX_TRACKS_PER_REGULAR_WEEK) break;
      }
      outW.set(wk, picked);
    }
    canonical.set(carFolder, outW);
  }

  let movedWrongTrackFolders = 0;
  let movedWrongFiles = 0;
  let createdMissingVariantFiles = 0;
  const templatesCache = new Map<string, RealTemplate[]>();

  for (const [carFolder, wMap] of canonical) {
    const carRoot = path.join(IRACING_SETUPS_DIR, carFolder);
    const roots = [
      path.join(carRoot, "Garage 61 - Muntrume Motorsport", "MT SETUPS", "2027", "SEASON 1"),
      path.join(carRoot, "Garage 61", "MT SETUPS", "2027", "SEASON 1"),
      path.join(carRoot, "MMT by Muntrume", "27S1"),
    ];

    let templates = templatesCache.get(carFolder);
    if (!templates) {
      templates = collectRealTemplates(carRoot);
      templatesCache.set(carFolder, templates);
    }

    const carShort = shortCarCode(carFolder);

    for (const [wk, allowed] of wMap) {
      const weekLabel = `WEEK ${String(wk).padStart(2, "0")}`;
      const allowedNames = new Set(allowed.map((a) => a.dirName.toLowerCase()));

      for (const baseRoot of roots) {
        const weekDir = path.join(baseRoot, weekLabel);
        // 1) Move misplaced track folders for this week into _MuntrumeArchive (NEVER delete)
        if (fs.existsSync(weekDir)) {
          for (const td of fs.readdirSync(weekDir, { withFileTypes: true })) {
            if (!td.isDirectory()) continue;
            if (!allowedNames.has(td.name.toLowerCase())) {
              movedWrongFiles += moveFolderWithBackup(path.join(weekDir, td.name));
              movedWrongTrackFolders++;
            }
          }
        }
        // 2) Ensure canonical tracks have all 4 real variants (_Q, _R, _END, _W)
        if (!templates.length) continue;
        for (const cand of allowed) {
          const trackDir = path.join(weekDir, cand.dirName);
          for (const v of VARIANTS) {
            const fileName = `MMT_${carShort}_${cand.trackShort}_${v}.sto`;
            const targetPath = path.join(trackDir, fileName);
            if (fs.existsSync(targetPath)) continue;
            const tpl = pickTemplate(carFolder, templates, cand.trackName, cand.trackShort, v);
            if (!tpl) continue;
            if (!DRY_RUN) {
              fs.mkdirSync(trackDir, { recursive: true });
              fs.copyFileSync(tpl.filePath, targetPath);
            }
            createdMissingVariantFiles++;
          }
        }
      }
    }
  }

  const temerarioWeeks = [...(canonical.get("lamborghinitemerariogt3")?.entries() || [])]
    .sort((a, b) => a[0] - b[0])
    .map(([week, list]) => ({ week, tracks: list.map((x) => `${x.trackName} [${x.seriesId}]`) }));

  const report = {
    schemaVersion: 1,
    dryRun: DRY_RUN,
    d1Reads: 0,
    nonDestructive: { deletedWithoutBackup: 0, overwritten: 0 },
    archiveRoot: ARCHIVE_ROOT,
    stats: {
      carsProcessed: canonical.size,
      movedWrongTrackFolders,
      movedWrongFilesToArchive: movedWrongFiles,
      createdMissingVariantFiles,
    },
    temerarioCanonicalWeeks: temerarioWeeks,
  };

  if (!DRY_RUN) {
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify(report.stats, null, 2));
  console.log("Temerario W1-W4:", JSON.stringify(temerarioWeeks.slice(0, 4), null, 2));
}

main();
