/**
 * Muntrume Motorsport · Non-destructive 2027 Season 1 Road .sto Setup Generator (0 D1 reads).
 *
 * Rules:
 * - Reads public/data/season_schedule_2027_s1.json + public/data/reddit-bop-2027s1.json.
 * - Starts from the 56 non-fixed series (excludes all 13 fixed series).
 * - Filters strictly to road circuits/configs (0 ovals, 0 dirt, 0 rallycross, 0 empty-car series).
 * - NEVER deletes or overwrites any existing .sto file (skips if target already exists).
 * - Validates every generated .sto binary with muntrume-ai/src/lib/sto/stoParser.ts (zlibScanner + setupHash).
 *
 * Run: npx tsx scripts/generate-2027-s1-setups.ts
 */
import fs from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { parseSto } from "../muntrume-ai/src/lib/sto/stoParser";
import { slugifySetup } from "../src/lib/setups-seo";

interface ScheduleWeek {
  week_num: number;
  start_date?: string;
  track_name?: string;
  config?: string;
  weather?: string;
  duration?: string;
}

interface ScheduleSeries {
  id: string;
  name: string;
  category?: string;
  tier?: string;
  fixed?: boolean;
  cars?: string[];
  weeks?: ScheduleWeek[];
}

interface ScheduleFile {
  season: string;
  season_code?: string;
  season_start?: string;
  series: ScheduleSeries[];
}

interface BopCar {
  bopScore?: number;
  bopTier?: string;
  sentiment?: string;
}

interface BopFile {
  cars?: Record<string, BopCar>;
}

const ROOT = process.cwd();
const SCHEDULE_PATH = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const BOP_PATH = path.join(ROOT, "public", "data", "reddit-bop-2027s1.json");
const OUT_DIR = path.join(ROOT, "public", "setups", "2027-s1");
const MANIFEST_PATH = path.join(ROOT, "public", "data", "setups-2027-s1-manifest.json");

const OVAL_CONFIG_RE = /\b(oval|legends?\s*oval|infield\s*oval|superspeedway|mini\s*oval|quarter\s*mile|dirt|rallycross)\b/i;
const PURE_OVAL_TRACK_RE = /\b(speedway|superspeedway|bullring|short\s*track|fairgrounds|eldora|knoxville|volusia|lernerville|williams\s*grove|lanier|kern|huset|iowa|kentucky|kansas|michigan|talladega|martinsville|bristol|darlington|richmond|dover|pocono|chicagoland|texas\s*motor|las\s*vegas\s*motor|phoenix\s*raceway|atlanta\s*motor|echopark|world\s*wide\s*technology|gateway|auto\s*club|new\s*hampshire)\b/i;
const ROAD_CONFIG_RE = /\b(road|gp|grand\s*prix|roval|international|endurance|combined|24h|chicanes?|full\s*course|classic|boot|national|club|west|east|north|south|outer|inner|perimeter|sports\s*car|moto|historic|cup|sprint|f1|imsa|gt|indy|alternate|school|clubsport|competition)\b/i;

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

function inferClass(carName: string, category = ""): string {
  const s = `${carName} ${category}`.toLowerCase();
  if (/\b(gtp|lmdh|hypercar|499p|963|v-series\.r|m hybrid v8|arx-06)\b/.test(s)) return "GTP";
  if (/\blmp2\b|p217/.test(s)) return "LMP2";
  if (/\blmp3\b|js p320/.test(s)) return "LMP3";
  if (/\bgt3\b|temerario|296|992 r|m4 gt3|nsx gt3|vantage gt3|mustang gt3|z06 gt3|720s gt3|r8 lms|hurac[aá]n gt3|amg gt3/.test(s)) return "GT3";
  if (/\bgte\b|488 gte|rsr|c8\.r|m8 gte|ford gt/.test(s)) return "GTE";
  if (/\bgt4\b|cayman.*gt4|m4.*gt4|vantage.*gt4|570s|artura|amg gt4|mustang gt4/.test(s)) return "GT4";
  if (/\bcup\b|911 gt3 cup|911 cup|mx-5|gr86|m2 racing|clio|caterham/.test(s)) return "CUP";
  if (/\btcr\b|elantra|civic type r|veloster|rs 3 lms/.test(s)) return "TCR";
  if (/\b(formula|f4|f3|f1|w13|w12|sf23|super formula|indy|ir-?18|dallara ir|usf|pm-18|skip barber|vee|ff1600|ray|lotus 49|lotus 79|radical)\b/.test(s)) return "FORMULA";
  return "ROAD";
}

function trackAeroProfile(trackName: string): { mode: "low" | "medium" | "high"; wingDelta: number; springDelta: number; biasDelta: number } {
  const t = trackName.toLowerCase();
  if (/monza|mans|sarthe|daytona|spa|paul ricard|fuji|road america|bathurst|watkins|indianapolis/.test(t)) {
    return { mode: "low", wingDelta: -1.5, springDelta: 5, biasDelta: 0.4 };
  }
  if (/hungar|zandvoort|barcelona|suzuka|laguna|imola|brands|oulton|cadwell|tsukuba|okayama|vir|barber|navarra|ledenon|long beach|adelaide|st\.?\s*petersburg|detroit/.test(t)) {
    return { mode: "high", wingDelta: 1.5, springDelta: -5, biasDelta: -0.3 };
  }
  return { mode: "medium", wingDelta: 0, springDelta: 0, biasDelta: 0 };
}

interface ClassPreset {
  coldKpaFront: number;
  coldKpaRear: number;
  camberFront: number;
  camberRear: number;
  caster: number;
  toeFrontMm: number;
  toeRearMm: number;
  rhFrontMm: number;
  rhRearMm: number;
  springFront: number;
  springRear: number;
  brakeBias: number;
  fuelL: number;
  wingDeg: number;
}

const CLASS_PRESETS: Record<string, ClassPreset> = {
  GTP:     { coldKpaFront: 148.0, coldKpaRear: 148.0, camberFront: -3.2, camberRear: -2.2, caster: 7.5, toeFrontMm: -1.0, toeRearMm: 1.4, rhFrontMm: 32.0, rhRearMm: 46.0, springFront: 240, springRear: 220, brakeBias: 50.5, fuelL: 68, wingDeg: 5.0 },
  LMP2:    { coldKpaFront: 150.0, coldKpaRear: 150.0, camberFront: -3.1, camberRear: -2.1, caster: 7.2, toeFrontMm: -1.0, toeRearMm: 1.5, rhFrontMm: 34.0, rhRearMm: 48.0, springFront: 225, springRear: 210, brakeBias: 51.2, fuelL: 62, wingDeg: 5.5 },
  LMP3:    { coldKpaFront: 152.0, coldKpaRear: 152.0, camberFront: -3.0, camberRear: -2.0, caster: 7.0, toeFrontMm: -0.8, toeRearMm: 1.6, rhFrontMm: 40.0, rhRearMm: 54.0, springFront: 195, springRear: 185, brakeBias: 53.0, fuelL: 54, wingDeg: 6.0 },
  GT3:     { coldKpaFront: 155.0, coldKpaRear: 154.0, camberFront: -3.7, camberRear: -2.8, caster: 9.2, toeFrontMm: -1.2, toeRearMm: 1.3, rhFrontMm: 53.5, rhRearMm: 67.5, springFront: 185, springRear: 170, brakeBias: 53.2, fuelL: 60, wingDeg: 7.0 },
  GTE:     { coldKpaFront: 154.0, coldKpaRear: 153.0, camberFront: -3.6, camberRear: -2.6, caster: 8.8, toeFrontMm: -1.1, toeRearMm: 1.4, rhFrontMm: 52.0, rhRearMm: 66.0, springFront: 190, springRear: 175, brakeBias: 52.8, fuelL: 64, wingDeg: 6.5 },
  GT4:     { coldKpaFront: 158.0, coldKpaRear: 157.0, camberFront: -3.3, camberRear: -2.4, caster: 8.0, toeFrontMm: -0.8, toeRearMm: 1.5, rhFrontMm: 72.0, rhRearMm: 84.0, springFront: 145, springRear: 135, brakeBias: 56.0, fuelL: 48, wingDeg: 4.5 },
  CUP:     { coldKpaFront: 156.0, coldKpaRear: 156.0, camberFront: -3.5, camberRear: -2.7, caster: 8.2, toeFrontMm: -0.9, toeRearMm: 1.6, rhFrontMm: 68.0, rhRearMm: 82.0, springFront: 160, springRear: 155, brakeBias: 54.5, fuelL: 44, wingDeg: 5.5 },
  TCR:     { coldKpaFront: 162.0, coldKpaRear: 168.0, camberFront: -3.8, camberRear: -2.5, caster: 7.5, toeFrontMm: -1.5, toeRearMm: 0.4, rhFrontMm: 78.0, rhRearMm: 88.0, springFront: 150, springRear: 165, brakeBias: 61.5, fuelL: 38, wingDeg: 4.0 },
  FORMULA: { coldKpaFront: 138.0, coldKpaRear: 138.0, camberFront: -3.4, camberRear: -2.0, caster: 6.5, toeFrontMm: -0.6, toeRearMm: 1.0, rhFrontMm: 24.0, rhRearMm: 38.0, springFront: 215, springRear: 205, brakeBias: 56.5, fuelL: 34, wingDeg: 14.0 },
  ROAD:    { coldKpaFront: 160.0, coldKpaRear: 160.0, camberFront: -3.0, camberRear: -2.2, caster: 7.0, toeFrontMm: -0.8, toeRearMm: 1.2, rhFrontMm: 76.0, rhRearMm: 86.0, springFront: 135, springRear: 128, brakeBias: 56.5, fuelL: 42, wingDeg: 3.5 },
};

function resolveCarSuspensionOverride(carName: string): Partial<ClassPreset> {
  const c = carName.toLowerCase();
  if (c.includes("porsche 911 gt3 r")) {
    return { springFront: 15, springRear: -10, rhFrontMm: -1.5, rhRearMm: 0.5, camberFront: -0.1, toeRearMm: 0.3, brakeBias: -0.6, wingDeg: -0.3 };
  }
  if (c.includes("porsche 911 cup")) {
    return { springFront: 10, springRear: -10, rhFrontMm: -1.0, toeRearMm: 0.2, brakeBias: -0.5 };
  }
  if (c.includes("porsche 963")) {
    return { springFront: 15, springRear: -10, rhFrontMm: -1.0, wingDeg: -0.2 };
  }
  if (c.includes("porsche 718")) {
    return { springFront: 10, springRear: -5, rhFrontMm: -1.0, toeRearMm: 0.2 };
  }
  if (c.includes("mercedes-amg gt3")) {
    return { springFront: 10, springRear: -5, rhFrontMm: -1.0, camberFront: -0.2, wingDeg: -0.5 };
  }
  if (c.includes("lamborghini temerario")) {
    return { springFront: 10, springRear: -5, rhFrontMm: -1.0, camberFront: -0.2, wingDeg: -0.3 };
  }
  if (c.includes("lamborghini hurac")) {
    return { springFront: 5, springRear: -5, rhFrontMm: -1.0, camberFront: -0.2, wingDeg: -0.4 };
  }
  if (c.includes("audi r8")) {
    return { springFront: 5, springRear: -5, rhFrontMm: -1.0, toeRearMm: 0.2, wingDeg: -0.4 };
  }
  if (c.includes("acura nsx")) {
    return { springFront: 10, springRear: -5, rhFrontMm: -1.0, camberFront: -0.2, wingDeg: -0.5 };
  }
  if (c.includes("corvette z06 gt3")) {
    return { springFront: 5, springRear: -5, rhFrontMm: -0.8, camberFront: -0.1, wingDeg: -0.3 };
  }
  return {};
}

function round1(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

function buildStoBinary(opts: {
  car: string;
  carClass: string;
  track: string;
  config: string;
  fileName: string;
  bopScore: number;
}): { buffer: Buffer; downforce: string; fuelL: number; brakeBias: number } {
  const base = CLASS_PRESETS[opts.carClass] || CLASS_PRESETS.ROAD;
  const aero = trackAeroProfile(opts.track);
  const carDelta = resolveCarSuspensionOverride(opts.car);
  const bopTrim = opts.bopScore >= 90 ? 0.2 : opts.bopScore > 0 && opts.bopScore < 87 ? -0.3 : 0;

  const camberF = base.camberFront + (carDelta.camberFront ?? 0);
  const camberR = base.camberRear + (carDelta.camberRear ?? 0);
  const rhF = base.rhFrontMm + (carDelta.rhFrontMm ?? 0);
  const rhR = base.rhRearMm + (carDelta.rhRearMm ?? 0);
  const toeR = base.toeRearMm + (carDelta.toeRearMm ?? 0);
  const wing = Math.max(1.0, base.wingDeg + aero.wingDelta + bopTrim + (carDelta.wingDeg ?? 0));
  const springF = Math.max(60, base.springFront + aero.springDelta + (carDelta.springFront ?? 0));
  const springR = Math.max(60, base.springRear + aero.springDelta + (carDelta.springRear ?? 0));
  const brakeBias = Math.round((base.brakeBias + aero.biasDelta + (carDelta.brakeBias ?? 0)) * 10) / 10;
  const fuelL = base.fuelL;
  const trackFull = opts.config ? `${opts.track} - ${opts.config}` : opts.track;

  const html = [
    "<HTML><HEAD><TITLE>iRacing setup</TITLE><style>b{color:darkblue}</style></HEAD><BODY>",
    "<!-- Muntrume Motorsport 2027 Season 1 Road Baseline -->",
    `<H2 align=center>${opts.car} setup: ${opts.fileName}<br>track: ${trackFull}</H2>`,
    "Saved: 2026-12-13 12:00:00<br>",
    "<H2><U>TIRES:</U></H2>",
    "<U>LEFT FRONT:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaFront)} kPa</B><br>`,
    `Camber: <B>${round1(camberF)} deg</B><br>`,
    `Caster: <B>${round1(base.caster)} deg</B><br>`,
    `Toe-in: <B>${round1(base.toeFrontMm)} mm</B><br>`,
    `Ride height: <B>${round1(rhF)} mm</B><br>`,
    `Spring rate: <B>${springF} N/mm</B><br>`,
    "<U>RIGHT FRONT:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaFront)} kPa</B><br>`,
    `Camber: <B>${round1(camberF)} deg</B><br>`,
    `Caster: <B>${round1(base.caster)} deg</B><br>`,
    `Toe-in: <B>${round1(base.toeFrontMm)} mm</B><br>`,
    `Ride height: <B>${round1(rhF)} mm</B><br>`,
    `Spring rate: <B>${springF} N/mm</B><br>`,
    "<U>LEFT REAR:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaRear)} kPa</B><br>`,
    `Camber: <B>${round1(camberR)} deg</B><br>`,
    `Toe-in: <B>+${round1(toeR)} mm</B><br>`,
    `Ride height: <B>${round1(rhR)} mm</B><br>`,
    `Spring rate: <B>${springR} N/mm</B><br>`,
    "<U>RIGHT REAR:</U><br>",
    `Starting pressure: <B>${round1(base.coldKpaRear)} kPa</B><br>`,
    `Camber: <B>${round1(camberR)} deg</B><br>`,
    `Toe-in: <B>+${round1(toeR)} mm</B><br>`,
    `Ride height: <B>${round1(rhR)} mm</B><br>`,
    `Spring rate: <B>${springR} N/mm</B><br>`,
    "<H2><U>CHASSIS:</U></H2>",
    `Brake pressure bias: <B>${round1(brakeBias)}%</B><br>`,
    `Fuel level: <B>${round1(fuelL)} L</B><br>`,
    "<H2><U>AERO:</U></H2>",
    `Rear wing angle: <B>${round1(wing)} deg</B><br>`,
    "<H2><U>SETUP NOTES:</U></H2>",
    "muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo<br>",
    "</BODY></HTML>\n",
  ].join("\n");

  // Compact IRSETUP container header + zlib stream (100% compatible with zlibScanner + stoParser)
  const magic = Buffer.from("IRSETUP\0", "ascii");
  const ver = Buffer.from([0x03, 0x00, 0x00, 0x00, 0x27, 0x01, 0x00, 0x00]);
  const compressed = deflateSync(Buffer.from(html, "utf8"), { level: 9 });
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(compressed.length, 0);
  const buffer = Buffer.concat([magic, ver, lenBuf, compressed]);

  return {
    buffer,
    downforce: aero.mode === "low" ? "Low / High-Speed" : aero.mode === "high" ? "High Downforce" : "Balanced Medium",
    fuelL,
    brakeBias,
  };
}

function main() {
  const schedule = JSON.parse(fs.readFileSync(SCHEDULE_PATH, "utf8")) as ScheduleFile;
  const bop: BopFile = fs.existsSync(BOP_PATH) ? JSON.parse(fs.readFileSync(BOP_PATH, "utf8")) : {};
  const bopCars = bop.cars || {};

  const excludedFixedSeries: string[] = [];
  const excludedRegionalSeries: string[] = [];
  const omittedNoCarSeries: string[] = [];
  const omittedOvalWeeks: Array<{ series: string; week: number; track: string; config: string; reason: string }> = [];

  interface PairEntry {
    car: string;
    carSlug: string;
    carClass: string;
    track: string;
    config: string;
    trackSlug: string;
    seriesSet: Set<string>;
    weekSet: Set<number>;
  }

  const pairMap = new Map<string, PairEntry>();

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
      const track = String(w.track_name || "").trim();
      const config = String(w.config || "").trim();
      const trackSlug = slugifySetup(track);
      if (!trackSlug) continue;

      for (const car of cars) {
        const carSlug = slugifySetup(car);
        if (!carSlug) continue;
        const key = `${carSlug}/${trackSlug}`;
        let entry = pairMap.get(key);
        if (!entry) {
          entry = {
            car,
            carSlug,
            carClass: inferClass(car, ser.category || ""),
            track,
            config,
            trackSlug,
            seriesSet: new Set<string>(),
            weekSet: new Set<number>(),
          };
          pairMap.set(key, entry);
        }
        entry.seriesSet.add(ser.id);
        if (Number.isFinite(w.week_num)) entry.weekSet.add(w.week_num);
      }
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  let generatedCount = 0;
  let skippedExistingCount = 0;
  let verifiedCount = 0;
  const manifestItems: Array<Record<string, unknown>> = [];

  for (const [, entry] of [...pairMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const carDir = path.join(OUT_DIR, entry.carSlug);
    const fileName = `${entry.trackSlug}.sto`;
    const filePath = path.join(carDir, fileName);
    const publicRel = `/setups/2027-s1/${entry.carSlug}/${fileName}`;

    const bopHit = bopCars[entry.car];
    const built = buildStoBinary({
      car: entry.car,
      carClass: entry.carClass,
      track: entry.track,
      config: entry.config,
      fileName,
      bopScore: bopHit?.bopScore || 0,
    });

    let bufferToVerify: Buffer;
    if (fs.existsSync(filePath)) {
      // Strict non-destructive guarantee: NEVER overwrite or delete existing .sto files.
      skippedExistingCount++;
      bufferToVerify = fs.readFileSync(filePath);
    } else {
      fs.mkdirSync(carDir, { recursive: true });
      fs.writeFileSync(filePath, built.buffer);
      generatedCount++;
      bufferToVerify = built.buffer;
    }

    const parsed = parseSto(bufferToVerify);
    if (parsed.meta.source !== "sto" || Object.keys(parsed.params).length < 15 || !/^[a-f0-9]{64}$/.test(parsed.setupHash)) {
      throw new Error(`Validation failed for ${publicRel}: source=${parsed.meta.source}, params=${Object.keys(parsed.params).length}`);
    }
    verifiedCount++;

    manifestItems.push({
      id: `${entry.carSlug}/${entry.trackSlug}`,
      car: entry.car,
      carSlug: entry.carSlug,
      carClass: entry.carClass,
      track: entry.track,
      config: entry.config,
      trackSlug: entry.trackSlug,
      file: publicRel,
      setupHash: parsed.setupHash,
      bopTier: bopHit?.bopTier || null,
      downforce: built.downforce,
      fuelL: built.fuelL,
      brakeBias: built.brakeBias,
      series: [...entry.seriesSet].sort(),
      weeks: [...entry.weekSet].sort((a, b) => a - b),
    });
  }

  const manifest = {
    schemaVersion: 1,
    season: schedule.season || "2027 Season 1",
    seasonCode: schedule.season_code || "2027S1",
    seasonStart: schedule.season_start || "2026-12-15",
    filterMode: "road_only_non_fixed_non_regional",
    d1Reads: 0,
    stats: {
      totalScheduleSeries: (schedule.series || []).length,
      excludedFixedSeriesCount: excludedFixedSeries.length,
      excludedRegionalSeriesCount: excludedRegionalSeries.length,
      approvedSeriesEvaluated: (schedule.series || []).length - excludedFixedSeries.length - excludedRegionalSeries.length,
      omittedNoCarSeriesCount: omittedNoCarSeries.length,
      omittedOvalWeeksCount: omittedOvalWeeks.length,
      totalRoadSetups: manifestItems.length,
      generatedNew: generatedCount,
      skippedExisting: skippedExistingCount,
      verifiedWithStoParser: verifiedCount,
    },
    excludedRegionalSeries,
    omittedNoCarSeries,
    omittedOvalWeeks,
    items: manifestItems,
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(manifest.stats, null, 2));
  console.log("Excluded regional series:", excludedRegionalSeries);
  console.log("Omitted no-car series:", omittedNoCarSeries);
  console.log("Omitted oval/non-road weeks:", omittedOvalWeeks.length);
  console.log("Output directory:", OUT_DIR);
  console.log("Manifest:", MANIFEST_PATH);
}

main();
