/**
 * fixed-series.ts
 * Single source of truth for classifying official iRacing 2027 S1 series into:
 * - Confirmed Fixed series (eligible for setup generation)
 * - Regional series (classified explicitly: only allowed if confirmed Fixed in schedule data; unmarked ones require review and are blocked)
 * - Open / non-Fixed series (blocked from setup generation)
 *
 * 100% static / build-time — 0 Cloudflare D1 reads.
 */
import schedule from "../../desktop/src/season_schedule_2027_s1.json";

export type SeriesSetupType = "fixed" | "open" | "unmarked";

export interface ScheduleWeekEntry {
  week_num: number;
  start_date?: string;
  track_name: string;
  config?: string;
  is_european?: boolean;
}

export interface RawScheduleSeries {
  id: string;
  name: string;
  category: string;
  tier?: string;
  license?: string;
  fixed?: boolean;
  cars?: string[];
  weeks?: ScheduleWeekEntry[];
}

export interface ClassifiedSeries {
  id: string;
  name: string;
  shortName: string;
  category: string;
  license: string;
  cars: string[];
  carSlugs: string[];
  tracks: string[];
  isRegional: boolean;
  setupType: SeriesSetupType;
  confirmedFixed: boolean;
  needsReview: boolean;
}

export interface FixedSeriesPolicy {
  season: string;
  seasonCode: string;
  confirmedFixed: ClassifiedSeries[];
  regionalNeedsReview: ClassifiedSeries[];
  nonFixed: ClassifiedSeries[];
  allSeries: ClassifiedSeries[];
  allowedCarSlugs: string[];
  allowedCarNames: string[];
}

const FIXED_NAME_RE = /\bfixed\b/i;
const OPEN_NAME_RE = /\bopen\b/i;
const REGIONAL_NAME_RE = /\bregional\b/i;

/**
 * Exact mapping from schedule car names (normalized lowercase) to catalog_index.json slugs.
 */
const SCHEDULE_CAR_TO_SLUGS: Record<string, readonly string[]> = {
  "bmw m4 gt3 evo": ["bmwm4gt3"],
  "mercedes amg gt3 2020": ["mercedesamgevogt3", "mercedesamggt3"],
  "porsche 911 gt3 r 992": ["porsche992rgt3"],
  "ferrari 296 gt3": ["ferrari296gt3"],
  "audi r8 lms evo ii gt3": ["audir8lmsevo2gt3"],
  "chevrolet corvette z06 gt3 r": ["chevyvettez06rgt3"],
  "ford mustang gt3": ["fordmustanggt3"],
  "mclaren 720s gt3 evo": ["mclaren720sgt3"],
  "acura nsx gt3 evo 22": ["acuransxevo22gt3"],
  "aston martin vantage gt3 evo": ["amvantageevogt3"],
  "lamborghini temerario gt3": ["lamborghinitemerariogt3", "lamborghinievogt3"],
  "lamborghini huracan gt3 evo": ["lamborghinievogt3"],
  "bmw m hybrid v8 evo": ["bmwlmdh"],
  "cadillac v series r gtp": ["cadillacvseriesrgtp"],
  "acura arx 06 gtp": ["acuraarx06gtp"],
  "porsche 963 gtp": ["porsche963gtp"],
  "ferrari 499p": ["ferrari499p"],
  "aston martin valkyrie amr lmh": ["amvalkyriegtp"],
  "dallara p217": ["dallarap217"],
  "porsche 911 cup 992 2": ["porsche9922cup", "porsche992cup"],
  "hyundai elantra n tcr": ["hyundaielantracn7"],
  "honda civic type r tcr": ["hondacivictyper"],
  "hyundai veloster n tcr": ["hyundaivelostern"],
  "audi rs3 lms gen2 tcr": ["audirs3lmsgen2", "audirs3lms"],
  "fia f4": ["formulair04"],
  "usf 2000": ["usf2000"],
  "super formula lights": ["superformulalights324"],
  "dallara f3": ["dallaraf3"],
  "dallara il 15": ["dallarail15"],
  "super formula sf23 toyota": ["superformulasf23 toyota"],
  "super formula sf23 honda": ["superformulasf23 honda"],
  "dallara ir18": ["dallarair18"],
};

function normCarName(name: string): string {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function mapScheduleCarToSlugs(carName: string): string[] {
  const key = normCarName(carName);
  const direct = SCHEDULE_CAR_TO_SLUGS[key];
  if (direct) return [...direct];
  return [];
}

export function isConfirmedFixedSeries(series: Pick<RawScheduleSeries, "name" | "fixed">): boolean {
  if (series.fixed === true) return true;
  return FIXED_NAME_RE.test(String(series.name || ""));
}

export function isRegionalSeries(series: Pick<RawScheduleSeries, "name">): boolean {
  return REGIONAL_NAME_RE.test(String(series.name || ""));
}

export function classifySeries(series: RawScheduleSeries): ClassifiedSeries {
  const name = String(series.name || "").trim();
  const confirmedFixed = isConfirmedFixedSeries(series);
  const isRegional = isRegionalSeries(series);
  const setupType: SeriesSetupType = confirmedFixed
    ? "fixed"
    : OPEN_NAME_RE.test(name)
      ? "open"
      : "unmarked";

  const cars = Array.isArray(series.cars) ? series.cars.filter(Boolean) : [];
  const carSlugSet = new Set<string>();
  for (const car of cars) {
    for (const slug of mapScheduleCarToSlugs(car)) {
      carSlugSet.add(slug);
    }
  }

  const tracks = Array.from(
    new Set((series.weeks || []).map((w) => String(w.track_name || "").trim()).filter(Boolean))
  );

  const shortName = name
    .replace(/\s*-\s*2027 Season 1(?:\s*-\s*Fixed)?$/i, (m) => (/fixed/i.test(m) ? " - Fixed" : ""))
    .replace(/\s+2027 Season 1$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return {
    id: series.id,
    name,
    shortName,
    category: String(series.category || "SPORTS CAR"),
    license: String(series.license || ""),
    cars,
    carSlugs: Array.from(carSlugSet),
    tracks,
    isRegional,
    setupType,
    confirmedFixed,
    needsReview: isRegional && !confirmedFixed,
  };
}

let cachedPolicy: FixedSeriesPolicy | null = null;

export function getFixedSeriesPolicy(): FixedSeriesPolicy {
  if (cachedPolicy) return cachedPolicy;

  const raw = schedule as {
    season?: string;
    season_code?: string;
    series?: RawScheduleSeries[];
  };
  const allSeries = (raw.series || []).map(classifySeries);
  const confirmedFixed = allSeries.filter((s) => s.confirmedFixed);
  const regionalNeedsReview = allSeries.filter((s) => s.needsReview);
  const nonFixed = allSeries.filter((s) => !s.confirmedFixed);

  const allowedCarSlugSet = new Set<string>();
  const allowedCarNameSet = new Set<string>();
  for (const s of confirmedFixed) {
    for (const slug of s.carSlugs) allowedCarSlugSet.add(slug);
    for (const car of s.cars) allowedCarNameSet.add(car);
  }

  cachedPolicy = {
    season: raw.season || "2027 Season 1",
    seasonCode: raw.season_code || "27S1",
    confirmedFixed,
    regionalNeedsReview,
    nonFixed,
    allSeries,
    allowedCarSlugs: Array.from(allowedCarSlugSet).sort(),
    allowedCarNames: Array.from(allowedCarNameSet).sort(),
  };

  return cachedPolicy;
}
