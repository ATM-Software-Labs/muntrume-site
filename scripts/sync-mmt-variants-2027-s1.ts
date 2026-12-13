/**
 * Muntrume Motorsport · 2027 Season 1 Differentiated Session Variants (_Q, _R, _END, _W) Sync (0 D1 reads).
 *
 * Replaces single long generic filenames with clean short variant names:
 *   MMT_<CAR_SHORT>_<TRACK_SHORT>_<Q|R|END|W>.sto
 *
 * Priority & Aero/Variant Intelligence:
 * - Special aero/base mapping for Lamborghini Temerario GT3 (R_LOW_DF_TEMERARIO, R_MED_DF_TEMERARIO,
 *   R_HIGH_DF_TEMERARIO, END_TEMERARIO, WET_BASE_TEMERARIO, and track-specific _Q/_R/_END/_W templates)
 *   so Monza/Daytona/Le Mans/Paul Ricard/Spa run Low-DF and technical tracks run High/Med-DF.
 * - Scores real car .sto templates (>= 900 B, ignoring synthetic ~500 B and legacy long MMT_27S1_* files)
 *   by session variant (_Q, _R, _END, _W), exact circuit match, and aero downforce bucket.
 * - Strictly 50 approved road/formula series (0 fixed, 0 regional-tour, 0 ovals, 0 no-car series).
 * - 100% NON-DESTRUCTIVE: 0 .sto deleted, 0 .sto overwritten.
 *
 * Usage:
 *   npx tsx scripts/sync-mmt-variants-2027-s1.ts --dry-run
 *   npx tsx scripts/sync-mmt-variants-2027-s1.ts
 */
import fs from "node:fs";
import path from "node:path";
import { CAR_CATALOG_LIST } from "../desktop/src/cars/catalog";
import { slugifySetup } from "../src/lib/setups-seo";

type VariantCode = "Q" | "R" | "END" | "W";
type AeroBucket = "low" | "medium" | "high";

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
  series: ScheduleSeries[];
}

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const IRACING_SETUPS_DIR = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups");
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const REPORT_PATH = path.join(ROOT, "public", "data", "mmt-variants-2027-s1-report.json");

const MIN_REAL_STO_BYTES = 900;
const VARIANTS: VariantCode[] = ["Q", "R", "END", "W"];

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
        walk(full, depth + 1);
      } else if (e.isFile() && e.name.toLowerCase().endsWith(".sto")) {
        // Never use previous generic long MMT_27S1_* clones as source templates
        if (/^MMT_27S1_/i.test(e.name)) continue;
        try {
          const st = fs.statSync(full);
          if (st.size >= MIN_REAL_STO_BYTES) {
            const lowerPath = full.toLowerCase();
            const lowerBase = e.name.toLowerCase();
            found.push({
              filePath: full,
              baseName: e.name,
              lowerPath,
              lowerBase,
              size: st.size,
              bucket: detectTemplateBucket(lowerPath),
              detectedVariant: detectTemplateVariant(lowerBase),
            });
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

  // Priority explicit aero/session mapping for Lamborghini Temerario GT3
  if (carFolder === "lamborghinitemerariogt3") {
    const byName = (name: string) => templates.find((t) => t.lowerBase === name.toLowerCase());
    // 1) Exact track + variant match in car's real setups (e.g., MMT_TEMERARIO_BARCELONA_Q.sto)
    const exactTrackVar = templates.find(
      (t) => t.lowerBase.includes(trackTok) && t.detectedVariant === variant && !t.lowerBase.includes("_safe")
    );
    if (exactTrackVar) return exactTrackVar;

    // 2) Dedicated session & aero base templates (18.478 B real Temerario binaries)
    if (variant === "W") return byName("WET_BASE_TEMERARIO.sto") || templates[0];
    if (variant === "END") return byName("END_TEMERARIO.sto") || templates[0];
    if (bucket === "low") {
      return byName("R_LOW_DF_TEMERARIO.sto") || byName("daytona_sprint.sto") || byName("BASE_TEMERARIO.sto") || templates[0];
    }
    if (bucket === "high") {
      return byName("R_HIGH_DF_TEMERARIO.sto") || byName("BASE_TEMERARIO.sto") || templates[0];
    }
    return byName("R_MED_DF_TEMERARIO.sto") || byName("BASE_TEMERARIO.sto") || templates[0];
  }

  // General intelligent scoring for all other road/formula cars
  let best: RealTemplate = templates[0];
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
    if (sc > bestScore) {
      bestScore = sc;
      best = tpl;
    }
  }
  return best;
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

  interface TargetSlot {
    carName: string;
    carFolder: string;
    weekNum: number;
    trackName: string;
    trackShort: string;
    aero: AeroBucket;
  }

  const slots = new Map<string, TargetSlot>();
  let excludedFixed = 0, excludedRegional = 0, omittedNoCar = 0, omittedOvalWeeks = 0;

  for (const ser of schedule.series || []) {
    if (isFixedSeries(ser)) { excludedFixed++; continue; }
    if (isRegionalSeries(ser)) { excludedRegional++; continue; }
    const cars = Array.isArray(ser.cars) ? ser.cars.map((c) => String(c || "").trim()).filter(Boolean) : [];
    if (!cars.length) { omittedNoCar++; continue; }

    for (const w of ser.weeks || []) {
      if (isNonRoadWeek(w)) { omittedOvalWeeks++; continue; }
      const trackName = String(w.track_name || "").trim();
      const trackShort = shortTrackCode(trackName);
      const aero = trackAeroBucket(trackName);
      if (!Number.isFinite(w.week_num)) continue;

      for (const carName of cars) {
        const carFolder = resolveCarFolder(carName);
        if (!carFolder) continue;
        const key = `${carFolder}|W${String(w.week_num).padStart(2, "0")}|${trackShort}`;
        if (!slots.has(key)) {
          slots.set(key, { carName, carFolder, weekNum: w.week_num, trackName, trackShort, aero });
        }
      }
    }
  }

  // Sort so lamborghinitemerariogt3 is processed first
  const orderedSlots = [...slots.values()].sort((a, b) => {
    const pa = a.carFolder === "lamborghinitemerariogt3" ? 0 : 1;
    const pb = b.carFolder === "lamborghinitemerariogt3" ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.carFolder.localeCompare(b.carFolder) || a.weekNum - b.weekNum || a.trackShort.localeCompare(b.trackShort);
  });

  const templatesCache = new Map<string, RealTemplate[]>();
  const carsWithoutRealTemplate = new Set<string>();
  const touchedCars = new Set<string>();
  const temerarioAudit: Array<{ week: number; track: string; aero: AeroBucket; files: Record<string, string> }> = [];
  const temerarioSeen = new Set<string>();

  let createdTotal = 0;
  let existingTotal = 0;
  let temerarioCreated = 0;
  let minBytes = Infinity;
  let maxBytes = 0;

  const ensureCopy = (src: RealTemplate, targetPath: string, isTemerario: boolean) => {
    if (fs.existsSync(targetPath)) {
      existingTotal++;
      return;
    }
    if (!DRY_RUN) {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.copyFileSync(src.filePath, targetPath);
    }
    createdTotal++;
    if (isTemerario) temerarioCreated++;
    if (src.size < minBytes) minBytes = src.size;
    if (src.size > maxBytes) maxBytes = src.size;
  };

  for (const slot of orderedSlots) {
    const carRoot = path.join(IRACING_SETUPS_DIR, slot.carFolder);
    let templates = templatesCache.get(slot.carFolder);
    if (!templates) {
      templates = collectRealTemplates(carRoot);
      templatesCache.set(slot.carFolder, templates);
    }
    if (!templates.length) {
      carsWithoutRealTemplate.add(`${slot.carName} (${slot.carFolder})`);
      continue;
    }

    const carShort = shortCarCode(slot.carFolder);
    const weekLabel = `WEEK ${String(slot.weekNum).padStart(2, "0")}`;
    const trackDirName = sanitizeFolderName(slot.trackName);
    const isTemerario = slot.carFolder === "lamborghinitemerariogt3";
    const auditFiles: Record<string, string> = {};

    for (const v of VARIANTS) {
      const tpl = pickTemplate(slot.carFolder, templates, slot.trackName, slot.trackShort, v);
      if (!tpl) continue;
      const fileName = `MMT_${carShort}_${slot.trackShort}_${v}.sto`;
      auditFiles[v] = `${fileName} <- ${tpl.baseName} (${tpl.size} B)`;

      const targets = [
        path.join(carRoot, "Garage 61 - Muntrume Motorsport", "MT SETUPS", "2027", "SEASON 1", weekLabel, trackDirName, fileName),
        path.join(carRoot, "Garage 61", "MT SETUPS", "2027", "SEASON 1", weekLabel, trackDirName, fileName),
        path.join(carRoot, "MMT by Muntrume", "27S1", weekLabel, trackDirName, fileName),
      ];
      for (const tPath of targets) ensureCopy(tpl, tPath, isTemerario);
    }

    touchedCars.add(slot.carFolder);
    if (isTemerario) {
      const aKey = `W${slot.weekNum}:${slot.trackShort}`;
      if (!temerarioSeen.has(aKey)) {
        temerarioSeen.add(aKey);
        temerarioAudit.push({ week: slot.weekNum, track: slot.trackName, aero: slot.aero, files: auditFiles });
      }
    }
  }

  const report = {
    schemaVersion: 1,
    season: schedule.season || "2027 Season 1",
    namingPattern: "MMT_<CAR_SHORT>_<TRACK_SHORT>_<Q|R|END|W>.sto",
    variants: VARIANTS,
    dryRun: DRY_RUN,
    d1Reads: 0,
    stats: {
      approvedSeries: (schedule.series || []).length - excludedFixed - excludedRegional,
      excludedFixed,
      excludedRegional,
      omittedNoCar,
      omittedOvalWeeks,
      totalSlotsEvaluated: orderedSlots.length,
      syncedCarFolders: touchedCars.size,
      createdVariantStoFiles: createdTotal,
      existingVariantStoFiles: existingTotal,
      temerarioVariantFilesCreated: temerarioCreated,
      minRealTemplateBytes: Number.isFinite(minBytes) ? minBytes : 0,
      maxRealTemplateBytes: maxBytes,
      deletedSto: 0,
      overwrittenSto: 0,
    },
    temerarioAudit,
    carsWithoutRealTemplate: [...carsWithoutRealTemplate].sort(),
  };

  if (!DRY_RUN) {
    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify(report.stats, null, 2));
  console.log("Temerario sample (first 6):", JSON.stringify(temerarioAudit.slice(0, 6), null, 2));
}

main();
