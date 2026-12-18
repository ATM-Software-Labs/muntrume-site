/**
 * Muntru Bot · Guides & Hotlaps forum (guides-and-hotlaps, type 15 forum in RACING). REST only, 0 Cloudflare D1 reads.
 *
 * - One thread per series of the 2027 S1 road schedule (IMSA, GT Sprint, endurance, GT4/TCR, LMP3, cups, formula);
 *   dedupe: stored thread id + active AND archived thread name check, never duplicated.
 * - Every thread starter shows the official series logo artwork (raster JPG, the same image muntru.me/series/ uses);
 *   never SVG, never a random car photo. A post without a valid raster cover is never sent.
 * - Clean card: title links to the real muntru.me/series/<slug>/ page; weekly track links directly to its real
 *   muntru.me/tracks/<slug>/ page with its layout config (never a generic W01); cars are native Discord Link Buttons
 *   (style 5) with each brand's custom emoji so clicking opens muntru.me/car/<slug>/ directly (never the emoji popover).
 *   Zero links to /guides/ and no bare URLs in the starter card.
 * - Weekly update inside the thread: one hotlap / track guide per class, always of THAT series' calendar track (never a
 *   fixed per-class video of another circuit). Classes without a verified video of the track get no video (never a wrong one).
 *   Plain-text message (no custom embeds,
 *   no SUPPRESS_EMBEDS flag) with each verified YouTube URL on its own bare line so Discord renders the playable
 *   video preview/player.
 * - Never posts in #general or RACE FORUM; every Discord call bounded by a short timeout, no retry loops;
 *   storage written once per run, only after something was really sent.
 */

export const GUIDES_KEY = "guides_hotlaps_v2";
export const GUIDES_FORUM_NAME = "📚┃guides-and-hotlaps";
export const GUIDES_FORUM_ID = "1583135237268050011"; // 🏁 RACING · forum (gallery layout)
export const RACING_CATEGORY_ID = "1218987250977738802";
export const API_TIMEOUT_MS = 6000;
const FORBIDDEN = new Set(["1188239583478022167", "1351882142078079017"]); // #general, RACE FORUM

/** Brand emojis (Muntru Bot application emojis, from workers/muntru-bot/brand-emojis.json; usable in every server). */
export const BRAND_EMOJIS = Object.freeze({
  acura: "<:brand_acura:1581821386152738837>", aston: "<:brand_aston:1581821388908666900>", audi: "<:brand_audi:1581821389546070058>",
  bmw: "<:brand_bmw:1581821392767156255>", cadillac: "<:brand_cadillac:1581821395199983747>", chevy: "<:brand_chevy:1581821396206755950>",
  dallara: "<:brand_dallara:1581821399218262020>", ferrari: "<:brand_ferrari:1581821400656904353>", ford: "<:brand_ford:1581821402929963120>",
  honda: "<:brand_honda:1583244472836427838>", hyundai: "<:brand_hyundai:1583244475470319720>", lambo: "<:brand_lambo:1581821403924275260>",
  ligier: "<:brand_ligier:1583244478096085177>", mclaren: "<:brand_mclaren:1581821405090291745>", mercedes: "<:brand_mercedes:1581821406184738877>",
  porsche: "<:brand_porsche:1581821407166201998>", toyota: "<:brand_toyota:1583244481518501898>",
});

/** Parses "<:name:id>" into Discord component emoji object { id, name }. */
export function parseBrandEmoji(brand) {
  const raw = BRAND_EMOJIS[brand];
  const m = String(raw || "").match(/^<(a?):([a-zA-Z0-9_]+):(\d+)>$/);
  return m ? { id: m[3], name: m[2], ...(m[1] ? { animated: true } : {}) } : null;
}

/** car(folder, label, brand, shortLabel?) · shortLabel = crisp button text alongside the brand emoji. */
const car = (folder, label, brand, shortLabel = null) => ({ folder, label, brand, code: shortLabel, shortLabel: shortLabel || label });
const GTP = {
  name: "GTP",
  cars: [
    car("porsche963gtp", "Porsche 963 GTP", "porsche", "963 GTP"),
    car("ferrari499p", "Ferrari 499P", "ferrari", "499P"),
    car("bmwmhybridv8", "BMW M Hybrid V8", "bmw", "M Hybrid V8"),
    car("acuraarx06gtp", "Acura ARX-06 GTP", "acura", "ARX-06"),
    car("cadillacvseriesrgtp", "Cadillac V-Series.R GTP", "cadillac", "V-Series.R"),
    car("amvalkyriegtp", "Aston Martin Valkyrie AMR-LMH", "aston", "Valkyrie"),
  ],
};
const LMP2 = { name: "LMP2", cars: [car("dallarap217", "Dallara P217", "dallara", "P217 LMP2")] };
const GT3_IMSA = [
  car("bmwm4gt3", "BMW M4 GT3 EVO", "bmw", "M4 GT3"),
  car("fordmustanggt3", "Ford Mustang GT3", "ford", "Mustang GT3"),
  car("porsche992rgt3", "Porsche 911 GT3 R (992)", "porsche", "911 GT3 R"),
  car("ferrari296gt3", "Ferrari 296 GT3", "ferrari", "296 GT3"),
  car("chevyvettez06rgt3", "Corvette Z06 GT3.R", "chevy", "Z06 GT3.R"),
  car("mercedesamgevogt3", "Mercedes-AMG GT3 2020", "mercedes", "AMG GT3"),
  car("mclaren720sgt3", "McLaren 720S GT3 EVO", "mclaren", "720S GT3"),
  car("acuransxevo22gt3", "Acura NSX GT3 EVO 22", "acura", "NSX GT3"),
  car("amvantageevogt3", "Aston Martin Vantage GT3 EVO", "aston", "Vantage GT3"),
  car("lamborghinitemerariogt3", "Lamborghini Temerario GT3", "lambo", "Temerario"),
];
const GT3_ALL = [GT3_IMSA[0], GT3_IMSA[1], GT3_IMSA[2], GT3_IMSA[3], car("audir8lmsevo2gt3", "Audi R8 LMS EVO II GT3", "audi", "R8 GT3"), ...GT3_IMSA.slice(4)];
const GT4 = [
  car("porsche718gt4", "Porsche 718 Cayman GT4 Clubsport MR", "porsche", "718 GT4"),
  car("mclaren570sgt4", "McLaren 570S GT4", "mclaren", "570S GT4"),
  car("amvantagegt4", "Aston Martin Vantage GT4", "aston", "Vantage GT4"),
  car("mercedesamggt4", "Mercedes-AMG GT4", "mercedes", "AMG GT4"),
  car("bmwm4evogt4", "BMW M4 G82 GT4 Evo", "bmw", "M4 GT4"),
  car("fordmustanggt4", "Ford Mustang GT4", "ford", "Mustang GT4"),
];
const TCR = [
  car("hyundaielantracn7", "Hyundai Elantra N TCR", "hyundai", "Elantra"),
  car("hondacivictyper", "Honda Civic Type R TCR", "honda", "Civic TCR"),
  car("hyundaivelostern", "Hyundai Veloster N TCR", "hyundai", "Veloster"),
  car("audirs3lms", "Audi RS3 LMS Gen2 TCR", "audi", "RS3 TCR"),
];

const IR = "https://www.iracing.com/wp-content/uploads/";
/**
 * Road series of the 2027 S1 schedule (public/data/season_schedule_2027_s1.json) with one guide thread each.
 * page = muntru.me/series/<page>/ (verified 200). logo = official series artwork, full-size raster JPG
 * (same file as src/data/iracing-series-logos.json without the -350x197 thumbnail suffix; verified 200 image/jpeg).
 */
export const SERIES_GUIDES = Object.freeze({
  imsa: {
    key: "imsa", short: "IMSA", open: "IMSA iRacing Series", fixed: "IMSA iRacing Series · Fixed",
    scheduleId: "imsa-iracing-series-by-go-fast-2027-season-1", scheduleRe: /^imsa iracing series/i,
    page: "imsa-iracing-series-by-go-fast-2027-season-1", logo: IR + "2026/09/imsa-iracing-series-feature.jpg",
    lic: "B", mode: "multi", team: false, tags: ["IMSA"],
    classes: [GTP, LMP2, { name: "GTD", cars: GT3_IMSA }],
  },
  gtSprint: {
    key: "gtSprint", short: "GT Sprint", open: "GT Sprint Series", fixed: "GT3 Challenge Fixed",
    scheduleId: "gt-sprint-series-by-simucube-2027-season-1", scheduleRe: /^gt sprint series/i,
    page: "gt-sprint-series-by-simucube-2027-season-1", logo: IR + "2024/10/gt-sprint-feature.jpg",
    lic: "C", mode: "brands", team: false, tags: ["GT Sprint", "GT3"],
    classes: [{ name: "GT3", cars: GT3_ALL }],
  },
  imsaEndurance: {
    key: "imsaEndurance", short: "IMSA Endurance", open: "IMSA Endurance Series", fixed: null,
    scheduleId: "imsa-endurance-series-2027-season-1", scheduleRe: /^imsa endurance series/i,
    page: "imsa-endurance-series-2027-season-1", logo: IR + "2024/06/imsa-endurance-series-feature.jpg",
    lic: "C", mode: "multi", team: true, tags: ["IMSA", "Endurance"],
    classes: [GTP, LMP2, { name: "GTD", cars: GT3_IMSA }],
  },
  gtEndurance: {
    key: "gtEndurance", short: "GT Endurance", open: "GT Endurance Series", fixed: null,
    scheduleId: "gt-endurance-series-by-simucube-2027-season-1", scheduleRe: /^gt endurance series/i,
    page: "gt-endurance-series-by-simucube-2027-season-1", logo: IR + "2024/10/gt-endurance-feature.jpg",
    lic: "D", mode: "brands", team: true, tags: ["Endurance", "GT3"],
    classes: [{ name: "GT3", cars: GT3_ALL }],
  },
  globalEndurance: {
    key: "globalEndurance", short: "Global Endurance", open: "Global Endurance Tour", fixed: null,
    scheduleId: "global-endurance-tour-2027-season-1", scheduleRe: /^global endurance tour/i,
    page: "global-endurance-tour-2027-season-1", logo: IR + "2025/03/global-endurance-tour-feature.jpg",
    lic: "C", mode: "multi", team: true, tags: ["Endurance", "Prototipos"],
    classes: [GTP, LMP2, { name: "GT3", cars: GT3_IMSA }],
  },
  imsaPilot: {
    key: "imsaPilot", short: "IMSA Pilot Challenge", open: "IMSA Michelin Pilot Challenge", fixed: null,
    scheduleId: "imsa-michelin-pilot-challenge-2027-season-1", scheduleRe: /^imsa michelin pilot challenge/i,
    page: "imsa-michelin-pilot-challenge-2027-season-1", logo: IR + "2024/10/imsa-pilot-challenge-feature.jpg",
    lic: "D", mode: "multi", team: false, tags: ["IMSA", "GT4"],
    classes: [{ name: "GS", cars: GT4 }, { name: "TCR", cars: TCR }],
  },
  gt4Falken: {
    key: "gt4Falken", short: "GT4 Falken", open: "GT4 Falken Tyre Challenge", fixed: null,
    scheduleId: "gt4-falken-tyre-challenge-2027-season-1", scheduleRe: /^gt4 falken tyre challenge/i,
    page: "gt4-falken-tyre-challenge-2027-season-1", logo: IR + "2024/10/falken-gt4-challenge-fixed-feature.jpg",
    lic: "D", mode: "brands", team: false, tags: ["GT4"],
    classes: [{ name: "GT4", cars: GT4 }],
  },
  lmp3: {
    key: "lmp3", short: "LMP3 Trophy", open: "LMP3 Trophy", fixed: null,
    scheduleId: "lmp3-trophy-2027-season-1", scheduleRe: /^lmp3 trophy/i,
    page: "lmp3-trophy-2027-season-1", logo: IR + "2024/03/lmp3-trophy-fixed-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Prototipos"],
    classes: [{ name: "LMP3", cars: [car("ligierjsp320", "Ligier JS P320", "ligier", "JS P320")] }],
  },
  porscheCup: {
    key: "porscheCup", short: "Porsche Cup", open: "iRacing Porsche Cup", fixed: "iRacing Porsche Cup · Fixed",
    scheduleId: "iracing-porsche-cup-by-conspit-2027-season-1", scheduleRe: /^iracing porsche cup/i,
    page: "iracing-porsche-cup-by-conspit-2027-season-1", logo: IR + "2025/12/iracing-porsche-cup-by-conspit-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Copa"],
    classes: [{ name: "Cup", cars: [car("porsche9922cup", "Porsche 911 Cup (992.2)", "porsche", "911 Cup")] }],
  },
  ferrari296: {
    key: "ferrari296", short: "Ferrari 296 Challenge", open: "Ferrari 296 Challenge", fixed: null,
    scheduleId: "ferrari-296-challenge-2027-season-1", scheduleRe: /^ferrari 296 challenge/i,
    page: "ferrari-296-challenge-2027-season-1", logo: IR + "2020/09/ferrari-296-challenge-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Copa"],
    classes: [{ name: "Challenge", cars: [car("ferrari296challenge", "Ferrari 296 Challenge", "ferrari", "296 Challenge")] }],
  },
  superFormula: {
    key: "superFormula", short: "Super Formula", open: "Super Formula Series", fixed: "Super Formula Series · Fixed",
    scheduleId: "formula-b-super-formula-series-2027-season-1", scheduleRe: /super formula series/i,
    page: "formula-b-super-formula-series-2027-season-1", logo: IR + "2024/09/formula-b-super-formula-series-feature-1.jpg",
    lic: "C", mode: "single", team: false, tags: ["Fórmula"],
    classes: [{ name: "SF23", cars: [car("superformulasf23toyota", "Super Formula SF23 - Toyota", "toyota", "SF23 Toyota"), car("superformulasf23honda", "Super Formula SF23 - Honda", "honda", "SF23 Honda")] }],
  },
  dallaraF3: {
    key: "dallaraF3", short: "Dallara F3", open: "Dallara F3 Series", fixed: "Dallara F3 Series · Fixed",
    scheduleId: "formula-c-dallara-f3-series-by-thrustmaster-2027-season-1", scheduleRe: /dallara f3 series/i,
    page: "formula-c-dallara-f3-series-by-thrustmaster-2027-season-1", logo: IR + "2025/09/formula-c-dallara-f3-series-fixed-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Fórmula"],
    classes: [{ name: "F3", cars: [car("dallaraf3", "Dallara F3", "dallara", "Dallara F3")] }],
  },
});
export const GUIDE_SERIES_ORDER = Object.freeze(Object.keys(SERIES_GUIDES));

/** Verified YouTube track guides / onboards per track (from src/lib/video-links.ts + verified oEmbed). */
export const TRACK_VIDEOS = Object.freeze({
  watkins: "6ftjzb8Ny6k", monza: "Bzzisr7jCVU", roadamerica: "yMnlK_uyZE4", daytona: "bFbPDDgtYhs", sebring: "S_Sb4pp3mqs",
  spa: "xQk9NoLs8_E", suzuka: "0qvDdH-YyRw", fuji: "G0qoyqjHv1c", silverstone: "ijcodp01DHE", imola: "27429G-0N9Y",
  barcelona: "H-RWfyPQA-Y", redbullring: "PT9sjFCyqCc", zandvoort: "ZS3t2y7Wb-M", hockenheim: "B4K4j6l-khY", brandshatch: "QopmH7l5VDI",
  cota: "IoJPNqFGayc", lagunaseca: "gpf_H8TIdLQ", roadatlanta: "4JLjBpPndv4", longbeach: "kFgsC9nMyNU", lemans: "z7Oh9hcoDKM",
  nurburgring: "QtX0uiLDt1c", interlagos: "xK1ud15MmdA", bathurst: "J3xlhNfeyvA", mugello: "Y1r8i14t9Kc", algarve: "oUOG1ilzVZg",
  paulricard: "jFjaqsW4vLI", okayama: "4bgKKMh_MIU",
});

/** Verified muntru.me/tracks/<slug>/ pages (from src/data/iracing-tracks.json, all HTTP 200). */
export const TRACK_SLUGS = Object.freeze({
  watkins: "watkins-glen-international",
  monza: "autodromo-nazionale-monza",
  roadamerica: "road-america",
  daytona: "daytona",
  sebring: "sebring-international-raceway",
  spa: "circuit-de-spa-francorchamps",
  suzuka: "suzuka-international-racing-course",
  fuji: "fuji-international-speedway",
  silverstone: "silverstone-circuit",
  imola: "autodromo-enzo-e-dino-ferrari",
  barcelona: "circuit-de-barcelona-catalunya",
  redbullring: "red-bull-ring-spielberg",
  zandvoort: "circuit-park-zandvoort",
  hockenheim: "hockenheimring",
  brandshatch: "brands-hatch",
  cota: "circuit-of-the-americas",
  lagunaseca: "weathertech-raceway-laguna-seca",
  roadatlanta: "road-atlanta",
  longbeach: "long-beach-street-circuit",
  lemans: "circuit-de-la-sarthe",
  nurburgring: "nurburgring-nordschleife",
  interlagos: "autodromo-jose-carlos-pace",
  bathurst: "mount-panorama-circuit",
  mugello: "autodromo-internazionale-del-mugello",
  algarve: "algarve-international-circuit",
  paulricard: "circuit-paul-ricard",
  okayama: "okayama-international-circuit",
});

/**
 * Track layouts of the 2027 S1 calendar that share a venue with another layout. Keyed separately so a video of one
 * layout (e.g. Watkins Glen Boot, Nurburgring GP) is never shown for the other (Classic Boot, Combined 24h).
 */
export function trackLayoutKey(name, config = "") {
  const base = trackKey(name);
  if (!base) return null;
  const n = String(name || "") + " " + String(config || "");
  if (base === "watkins") return /classic/i.test(n) ? "watkinsclassic" : "watkinsboot";
  if (base === "nurburgring") return /combined|gesamtstrecke|nordschleife/i.test(n) ? "nurburgringcombined" : "nurburgringgp";
  return base;
}

const LAYOUT_TRACK_KEYS = [
  [/motegi/i, "motegi"], [/canadian tire|mosport/i, "mosport"], [/motorland|arag[oó]n/i, "aragon"], [/miami/i, "miami"],
  [/navarra/i, "navarra"], [/donington/i, "donington"], [/oulton/i, "oulton"], [/hungaroring/i, "hungaroring"],
  [/st\.? petersburg/i, "stpetersburg"], [/zolder/i, "zolder"], [/magny-cours/i, "magnycours"], [/gilles villeneuve|montr[ée]al/i, "montreal"],
  [/charlotte/i, "charlotte"], [/hermanos rodr|mexico/i, "mexico"], [/l[ée]denon/i, "ledenon"], [/rudskogen/i, "rudskogen"],
  [/the bend/i, "thebend"], [/oran park/i, "oranpark"], [/virginia/i, "vir"],
];

/** Calendar track -> catalog key, layout-aware (null when the track is not catalogued). */
export function calendarTrackKey(name, config = "") {
  const k = trackLayoutKey(name, config);
  if (k) return k;
  const s = String(name || "");
  for (const [re, key] of LAYOUT_TRACK_KEYS) if (re.test(s)) return key;
  return null;
}

const LAYOUT_SLUGS = {
  watkinsclassic: "watkins-glen-international", watkinsboot: "watkins-glen-international",
  nurburgringcombined: "nurburgring-nordschleife", nurburgringgp: "nurburgring-grand-prix-strecke",
};

/**
 * Verified real YouTube hotlap per car/category, ordered with the BoP meta car first
 * (IDs from src/lib/video-links.ts and YouTube oEmbed-verified hotlaps).
 */
export const CLASS_HOTLAPS = Object.freeze({
  GTP: Object.freeze([
    { car: "Porsche 963 GTP", id: "Qk1ve94p3kU", meta: true },
    { car: "Cadillac V-Series.R GTP", id: "3kW5HojC1RE", meta: true },
  ]),
  LMP2: Object.freeze([
    { car: "Dallara P217", id: "ywxvYIdzj34", meta: true },
  ]),
  GTD: Object.freeze([
    { car: "BMW M4 GT3 EVO", id: "C5I0ym_w0Uo", meta: true },
    { car: "Porsche 911 GT3 R (992)", id: "J281j1yjDqY", meta: true },
  ]),
  GT3: Object.freeze([
    { car: "BMW M4 GT3 EVO", id: "C5I0ym_w0Uo", meta: true },
    { car: "Porsche 911 GT3 R (992)", id: "J281j1yjDqY", meta: true },
  ]),
  GT4: Object.freeze([
    { car: "Porsche 718 Cayman GT4", id: "cOpxuf0Vh9M", meta: true },
    { car: "BMW M4 GT4", id: "stGkw6p7Cio", meta: false },
  ]),
  GS: Object.freeze([
    { car: "Porsche 718 Cayman GT4", id: "cOpxuf0Vh9M", meta: true },
    { car: "BMW M4 GT4", id: "stGkw6p7Cio", meta: false },
  ]),
  TCR: Object.freeze([
    { car: "Hyundai Elantra N TCR", id: "286OEfTiDV0", meta: true },
  ]),
  LMP3: Object.freeze([
    { car: "Ligier JS P320", id: "y7iAel1JmuA", meta: true },
  ]),
  Cup: Object.freeze([
    { car: "Porsche 911 Cup (992.2)", id: "kFgsC9nMyNU", meta: true },
    { car: "Porsche 911 Cup (992.2)", id: "STaTEEr0BoU", meta: true },
  ]),
  Challenge: Object.freeze([
    { car: "Ferrari 296 Challenge", id: "mtIVZUGoS6E", meta: true },
  ]),
  SF23: Object.freeze([
    { car: "Super Formula SF23", id: "kvYSqIUVbRM", meta: true },
  ]),
  F3: Object.freeze([
    { car: "Dallara F3", id: "1yrE5vsI4ec", meta: true },
  ]),
});

const TRACK_KEYS = [
  [/watkins/i, "watkins"], [/monza/i, "monza"], [/road america/i, "roadamerica"], [/daytona/i, "daytona"], [/sebring/i, "sebring"],
  [/spa/i, "spa"], [/suzuka/i, "suzuka"], [/fuji/i, "fuji"], [/silverstone/i, "silverstone"], [/imola|enzo e dino/i, "imola"],
  [/barcelona|catalunya/i, "barcelona"], [/red bull ring|spielberg/i, "redbullring"], [/zandvoort/i, "zandvoort"], [/hockenheim/i, "hockenheim"],
  [/brands hatch/i, "brandshatch"], [/americas|cota/i, "cota"], [/laguna seca/i, "lagunaseca"], [/road atlanta/i, "roadatlanta"],
  [/long beach/i, "longbeach"], [/le mans|24 heures/i, "lemans"], [/n[uü]rburgring/i, "nurburgring"], [/interlagos|jos[eé] carlos pace/i, "interlagos"],
  [/bathurst|mount panorama/i, "bathurst"], [/mugello/i, "mugello"], [/algarve|portim[aã]o/i, "algarve"],
  [/paul ricard/i, "paulricard"], [/okayama/i, "okayama"],
];

export function trackKey(name) {
  const s = String(name || "");
  for (const [re, k] of TRACK_KEYS) if (re.test(s)) return k;
  return null;
}

export function youtubeId(input) {
  const s = String(input || "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/i);
  return m ? m[1] : null;
}
export const youtubeThumb = (id) => "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
export const youtubeUrl = (id) => "https://www.youtube.com/watch?v=" + id;

/** Picks at least 1 real verified hotlap per class/category in the series (prioritizing the meta car), avoiding duplicate IDs. */
export function pickSeriesHotlaps(series, { excludeIds = [] } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg) return [];
  const used = new Set((excludeIds || []).map((x) => youtubeId(x)).filter(Boolean));
  const picked = [];
  for (const cls of cfg.classes) {
    const list = CLASS_HOTLAPS[cls.name] || [];
    const chosen = list.find((item) => item && youtubeId(item.id) && !used.has(youtubeId(item.id))) || list.find((item) => item && youtubeId(item.id));
    if (!chosen) continue;
    const id = youtubeId(chosen.id);
    used.add(id);
    picked.push({ className: cls.name, car: chosen.car, id, url: youtubeUrl(id), meta: Boolean(chosen.meta) });
  }
  return picked;
}

/**
 * Hotlap / track guide per calendar track layout AND class. Every id below was checked with YouTube oEmbed: the title
 * names this track (and this class/car). A class missing here means no verified video of that track was found, and the
 * weekly update then posts no video for that class instead of a video of another circuit.
 */
export const TRACK_CLASS_VIDEOS = Object.freeze({
  watkinsclassic: Object.freeze({
    GTP: { car: "IMSA GTP", id: "d0R0jVP7Vow" },
    LMP2: { car: "Dallara P217", id: "wNvAQftgP-M" },
    GTD: { car: "BMW M4 GT3", id: "dYR-1LxA6Ts" },
    GT3: { car: "BMW M4 GT3", id: "dYR-1LxA6Ts" },
  }),
  monza: Object.freeze({
    GT3: { car: "Porsche 911 GT3 R", id: "NJyK_hrHnig" },
    GTD: { car: "Porsche 911 GT3 R", id: "NJyK_hrHnig" },
    GTP: { car: "Porsche 963 GTP", id: "3b-ObMV4WmA" },
    LMP2: { car: "Dallara P217", id: "hE5imTjWX_Q" },
    F3: { car: "Dallara F3", id: "QqgFcvWawNY" },
  }),
  paulricard: Object.freeze({
    GTP: { car: "Acura ARX-06 GTP", id: "CblG0cLkrGk" },
    GT3: { car: "Ferrari 296 GT3", id: "rDi6EHZG8KQ" },
    GTD: { car: "Ferrari 296 GT3", id: "rDi6EHZG8KQ" },
    SF23: { car: "Super Formula SF23", id: "btO45PFmqwI" },
    track: { car: "", id: "jFjaqsW4vLI" },
  }),
  okayama: Object.freeze({
    GS: { car: "Porsche 718 Cayman GT4", id: "4_awALzAXsk" },
    GT4: { car: "Porsche 718 Cayman GT4", id: "4_awALzAXsk" },
    TCR: { car: "Audi RS3 LMS TCR", id: "f9fFLGTDcZE" },
    LMP3: { car: "Ligier JS P320", id: "oweTip4QW7k" },
  }),
  hockenheim: Object.freeze({
    GT4: { car: "Porsche 718 Cayman GT4", id: "_A60cfWGyeg" },
    GS: { car: "Porsche 718 Cayman GT4", id: "_A60cfWGyeg" },
    LMP3: { car: "Ligier JS P320", id: "IeepLnuwG1I" },
  }),
  nurburgringcombined: Object.freeze({
    Cup: { car: "Porsche 911 Cup (992.2)", id: "e1wo6YV0hgo" },
  }),
  mugello: Object.freeze({
    Challenge: { car: "Ferrari 296 Challenge", id: "xQRP7D9nkx4" },
  }),
  silverstone: Object.freeze({
    SF23: { car: "Super Formula SF23", id: "dt_CgOZoq-M" },
    F3: { car: "Dallara F3", id: "Qmlyet8Lt4g" },
  }),
  roadamerica: Object.freeze({
    GT3: { car: "BMW M4 GT3", id: "h2FiegryZm8" },
    LMP2: { car: "Dallara P217", id: "mIsdBXkbjOg" },
    GTP: { car: "Porsche 963 GTP", id: "WRwzkfXF6Z0" },
  }),
  motegi: Object.freeze({
    GTP: { car: "Porsche 963 GTP", id: "bSnnKizDwCA" },
    LMP2: { car: "Dallara P217", id: "wM7qzApQkdU" },
    GT3: { car: "Ferrari 296 GT3", id: "woT5Nigt3L0" },
    GTD: { car: "Ferrari 296 GT3", id: "woT5Nigt3L0" },
  }),
  mosport: Object.freeze({
    GTP: { car: "Acura ARX-06 GTP", id: "6Ruq8hkGzI4" },
    LMP2: { car: "Dallara P217", id: "5oQlzpDq6zA" },
    GT3: { car: "Porsche 911 GT3 R (992)", id: "GU5kWTHxGss" },
    GTD: { car: "Porsche 911 GT3 R (992)", id: "GU5kWTHxGss" },
  }),
  bathurst: Object.freeze({
    GS: { car: "Porsche 718 Cayman GT4", id: "GaSXhXtTgq8" },
    GT4: { car: "Porsche 718 Cayman GT4", id: "GaSXhXtTgq8" },
    TCR: { car: "TCR", id: "5d2x9P-nscU" },
  }),
  interlagos: Object.freeze({
    GS: { car: "Porsche 718 Cayman GT4", id: "gX1HQTYXFOM" },
    GT4: { car: "Porsche 718 Cayman GT4", id: "OQ9qnJcMeuk" },
    TCR: { car: "TCR", id: "s13WJUYKlQE" },
    Cup: { car: "Porsche 911 Cup (992.2)", id: "uKB3h9WmMls" },
  }),
  miami: Object.freeze({
    GT4: { car: "Porsche 718 Cayman GT4", id: "h0cWLh69XU8" },
    LMP3: { car: "Ligier JS P320", id: "Tcozu612N0M" },
  }),
  nurburgringgp: Object.freeze({
    GT3: { car: "Porsche 911 GT3 R", id: "Bg9KD_vw98E" },
  }),
  suzuka: Object.freeze({
    Cup: { car: "Porsche 911 Cup (992.2)", id: "EcALMJo45RU" },
  }),
});

/**
 * Videos for a series on its calendar track: one per class when a verified video of that track+class exists.
 * Returns { key, items: [{ className, car, id, url }], fallback } ; fallback = same-track guide when no class video exists.
 */
export function pickTrackClassVideos(series, track, config = "") {
  const cfg = SERIES_GUIDES[series];
  const key = calendarTrackKey(track, config);
  const table = (key && TRACK_CLASS_VIDEOS[key]) || null;
  const items = [];
  if (cfg && table) {
    const used = new Set();
    for (const cls of cfg.classes) {
      const v = table[cls.name];
      const id = v && youtubeId(v.id);
      if (!id || used.has(id)) continue;
      used.add(id);
      items.push({ className: cls.name, car: v.car || cls.name, id, url: youtubeUrl(id) });
    }
  }
  const fb = table && table.track ? youtubeId(table.track.id) : null;
  return { key, items, fallback: fb ? { id: fb, url: youtubeUrl(fb) } : null };
}

/**
 * Richer weekly references per calendar track layout AND class: track guide, setup video and hotlap from a setup shop.
 * Every id was checked with YouTube oEmbed (title names this track and this class/car). A missing role means no verified
 * video of that track+class was found; nothing from another circuit is substituted.
 */
export const TRACK_CLASS_REFERENCES = Object.freeze({
  watkinsclassic: Object.freeze({
    GTP: Object.freeze({ car: "IMSA GTP", guide: "d0R0jVP7Vow", setup: "wWryqY0Ma_s", hotlap: "55IaGK808hg" }),
    LMP2: Object.freeze({ car: "Dallara P217", hotlap: "wNvAQftgP-M" }),
    GTD: Object.freeze({ car: "BMW M4 GT3", guide: "dYR-1LxA6Ts", hotlap: "9e_IEZAZ1lQ" }),
    GT3: Object.freeze({ car: "BMW M4 GT3", guide: "dYR-1LxA6Ts", hotlap: "9e_IEZAZ1lQ" }),
  }),
  monza: Object.freeze({
    GT3: Object.freeze({ car: "Porsche 911 GT3 R", guide: "NJyK_hrHnig", setup: "1ltp4bWvMXU", hotlap: "H5DpAE5bHzI" }),
    GTD: Object.freeze({ car: "Porsche 911 GT3 R", guide: "NJyK_hrHnig", setup: "1ltp4bWvMXU", hotlap: "H5DpAE5bHzI" }),
  }),
  paulricard: Object.freeze({
    GTP: Object.freeze({ car: "Acura ARX-06 GTP", hotlap: "CblG0cLkrGk" }),
    GT3: Object.freeze({ car: "Ferrari 296 GT3", hotlap: "rDi6EHZG8KQ" }),
    GTD: Object.freeze({ car: "Ferrari 296 GT3", hotlap: "rDi6EHZG8KQ" }),
    LMP2: Object.freeze({ car: "Dallara P217", hotlap: "RuGuT8L22P8" }),
    track: Object.freeze({ car: "", guide: "jFjaqsW4vLI" }),
  }),
  okayama: Object.freeze({
    GS: Object.freeze({ car: "Porsche 718 Cayman GT4", guide: "4_awALzAXsk", hotlap: "IhL61zNSFbo" }),
    GT4: Object.freeze({ car: "Porsche 718 Cayman GT4", guide: "4_awALzAXsk", hotlap: "IhL61zNSFbo" }),
    TCR: Object.freeze({ car: "TCR", guide: "f9fFLGTDcZE", setup: "wAPB7uwKFVw", hotlap: "c9PzYvZQp6I" }),
  }),
  hockenheim: Object.freeze({
    GT4: Object.freeze({ car: "Porsche 718 Cayman GT4", guide: "_A60cfWGyeg", setup: "3nElNXxPfT0", hotlap: "n3EWnp9yfTM" }),
    GS: Object.freeze({ car: "Porsche 718 Cayman GT4", guide: "_A60cfWGyeg", setup: "3nElNXxPfT0", hotlap: "n3EWnp9yfTM" }),
    LMP3: Object.freeze({ car: "Ligier JS P320", guide: "IeepLnuwG1I", setup: "uxNCbDRrOkw", hotlap: "AxYxvon8jzk" }),
  }),
  nurburgringcombined: Object.freeze({
    Cup: Object.freeze({ car: "Porsche 911 Cup (992.2)", guide: "e1wo6YV0hgo", setup: "14eN7lESKe8", hotlap: "qFqyy8-XdMU" }),
  }),
  mugello: Object.freeze({
    Challenge: Object.freeze({ car: "Ferrari 296 Challenge", guide: "xQRP7D9nkx4", hotlap: "NpG7HQMi3U0" }),
  }),
  silverstone: Object.freeze({
    SF23: Object.freeze({ car: "Super Formula SF23", guide: "ERXGZPWqc60", setup: "3eY91scPVYM", hotlap: "pK5IU-PGY7E", extra: "dt_CgOZoq-M" }),
    F3: Object.freeze({ car: "Dallara F3", guide: "Qmlyet8Lt4g", setup: "s2jJxQdi2SQ", hotlap: "qBlafsWQcV4" }),
  }),
});
/** Discord shows at most 5 video players per message. */
export const MAX_PLAYERS_PER_MESSAGE = 5;
export const REFERENCE_ROLES = Object.freeze(["guide", "setup", "hotlap", "extra"]);

/** References for a series on its calendar track, grouped per class. */
export function pickTrackClassReferences(series, track, config = "") {
  const cfg = SERIES_GUIDES[series];
  const key = calendarTrackKey(track, config);
  const table = (key && TRACK_CLASS_REFERENCES[key]) || null;
  const classes = [];
  const used = new Set();
  if (cfg && table) {
    for (const cls of cfg.classes) {
      const v = table[cls.name];
      if (!v) continue;
      const refs = [];
      for (const role of REFERENCE_ROLES) {
        const id = v[role] && youtubeId(v[role]);
        if (!id || used.has(id)) continue;
        used.add(id);
        refs.push({ role, id, url: youtubeUrl(id) });
      }
      if (refs.length) classes.push({ className: cls.name, car: v.car || cls.name, refs });
    }
  }
  const tg = table && table.track && table.track.guide ? youtubeId(table.track.guide) : null;
  return { key, classes, trackGuide: tg ? { id: tg, url: youtubeUrl(tg) } : null, ids: [...used, ...(tg ? [tg] : [])] };
}

export const SEASON_LABEL = "2027 S1";

/** Only real raster images are accepted as covers (Discord never renders SVG): series logo, YouTube thumb, muntru.me raster, attachment. */
export function isValidCover(url) {
  const s = String(url || "");
  return /^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/(?:hq|mq|sd|maxres)default\.jpg$/.test(s)
    || /^https:\/\/www\.iracing\.com\/wp-content\/uploads\/\d{4}\/\d{2}\/[\w-]+\.(?:jpg|jpeg|png|webp)$/i.test(s)
    || /^https:\/\/muntru\.me\/(?:assets\/[\w/-]+|og\/[a-z0-9-]+)\.(?:png|jpg|jpeg|webp)$/i.test(s)
    || /^attachment:\/\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(s);
}

/** Series logo (the thread starter cover). Never a car photo, never SVG. */
export function seriesLogo(series) {
  const cfg = SERIES_GUIDES[series] || SERIES_GUIDES.imsa;
  return cfg.logo;
}

/** Cover for a weekly update: week's YouTube thumbnail first, then the series logo. Never empty. */
export function pickCover({ video = null, series } = {}) {
  const id = youtubeId(video);
  if (id) return youtubeThumb(id);
  return seriesLogo(series);
}

const site0 = (origin) => String(origin || "https://muntru.me").replace(/\/+$/, "");
export const carPageUrl = (folder, origin = "https://muntru.me") => site0(origin) + "/car/" + String(folder).toLowerCase() + "/";
export const seriesPageUrl = (series, origin = "https://muntru.me") => {
  const cfg = SERIES_GUIDES[series];
  return site0(origin) + "/series/" + (cfg && cfg.page ? cfg.page + "/" : "");
};
/** Verified muntru.me/tracks/<slug>/ URL for a track name, or null if not in the catalog. */
export const trackPageUrl = (trackName, origin = "https://muntru.me") => {
  const key = trackLayoutKey(trackName);
  const slug = key && (LAYOUT_SLUGS[key] || TRACK_SLUGS[key] || TRACK_SLUGS[trackKey(trackName)]);
  return slug ? site0(origin) + "/tracks/" + slug + "/" : null;
};

/** One class row of brand emojis for compact visual display inside the embed (links live in native Link Buttons below). */
export function emojiRow(cars) {
  return cars.map((c) => BRAND_EMOJIS[c.brand] || "🏎️").join(" ");
}

/**
 * Native Discord Link Buttons (Action Rows of style 5 buttons) with each car's brand emoji.
 * Clicking any button/emoji opens https://muntru.me/car/<folder>/ directly instead of Discord's emoji popover.
 * Discord limits: max 5 buttons per row, max 5 rows (25 buttons total; largest series has 17 cars = 4 rows).
 */
export function buildCarButtons(classes, origin = "https://muntru.me") {
  const buttons = [];
  for (const cls of classes || []) {
    for (const c of cls.cars || []) {
      const emoji = parseBrandEmoji(c.brand);
      const btn = {
        type: 2,
        style: 5,
        label: String(c.shortLabel || c.label || c.folder).slice(0, 80),
        url: carPageUrl(c.folder, origin),
      };
      if (emoji) btn.emoji = emoji;
      buttons.push(btn);
      if (buttons.length >= 25) break;
    }
    if (buttons.length >= 25) break;
  }
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push({ type: 1, components: buttons.slice(i, i + 5) });
  }
  return rows;
}

const T = {
  es: {
    thread: "{short} · Guía y hotlap",
    lic: "Licencia {lic} → Pro", multi: "Multiclase", brands: "Multimarca", single: "Monomarca", team: "Resistencia por equipos",
    open: "Open", fixed: "Fixed disponible", race: "Carrera", trackWeek: "Circuito de la semana",
    guide: "Guía rápida",
    steps: ["Setup del equipo como base (_R carrera, _Q clasificación).", "10 vueltas de referencias antes de buscar el límite.", "Un cambio por tanda: presiones y ala/ARB con datos."],
    cars: "Pulsa un botón de abajo para abrir la ficha del coche",
    footer: "Guía de circuito y hotlaps cada semana en este hilo",
    hotlap: "Hotlap Open", trackGuide: "Guía de circuito", trackCard: "Ficha del circuito", hotlapCat: "Hotlap {cls} · {car}", metaTag: "meta",
    refGuide: "Guía de circuito", refSetup: "Setup", refHotlap: "Hotlap", more: "más referencias",
  },
  en: {
    thread: "{short} · Guide & hotlap",
    lic: "Licence {lic} → Pro", multi: "Multiclass", brands: "Multi-make", single: "Single-make", team: "Team endurance",
    open: "Open", fixed: "Fixed available", race: "Race", trackWeek: "Track of the week",
    guide: "Quick guide",
    steps: ["Team setup as the baseline (_R race, _Q qualifying).", "10 reference laps before hunting the limit.", "One change per run: pressures and wing/ARB with data."],
    cars: "Tap a button below to open the car page",
    footer: "Weekly track guide and hotlaps in this thread",
    hotlap: "Open hotlap", trackGuide: "Track guide", trackCard: "Track page", hotlapCat: "Hotlap {cls} · {car}", metaTag: "meta",
    refGuide: "Track guide", refSetup: "Setup", refHotlap: "Hotlap", more: "more references",
  },
  ca: {
    thread: "{short} · Guia i hotlap",
    lic: "Llicència {lic} → Pro", multi: "Multiclasse", brands: "Multimarca", single: "Monomarca", team: "Resistència per equips",
    open: "Open", fixed: "Fixed disponible", race: "Cursa", trackWeek: "Circuit de la setmana",
    guide: "Guia ràpida",
    steps: ["Setup de l'equip com a base (_R cursa, _Q classificació).", "10 voltes de referències abans de buscar el límit.", "Un canvi per tanda: pressions i ala/ARB amb dades."],
    cars: "Prem un botó de sota per obrir la fitxa del cotxe",
    footer: "Guia de circuit i hotlaps cada setmana en aquest fil",
    hotlap: "Hotlap Open", trackGuide: "Guia de circuit", trackCard: "Fitxa del circuit", hotlapCat: "Hotlap {cls} · {car}", metaTag: "meta",
    refGuide: "Guia de circuit", refSetup: "Setup", refHotlap: "Hotlap", more: "més referències",
  },
};
const tr = (lang) => T[lang] || T.es;
const clean = (s, n = 80) => String(s || "").replace(/[*_\x60|~]/g, "").trim().slice(0, n);
const pad2 = (n) => String(Math.max(0, Number(n) || 0)).padStart(2, "0");
/** "45 mins" -> "45 min", "22 laps" -> "22 laps"; anything without a number is dropped. */
export function fmtDuration(d) {
  const m = String(d || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*(mins?|minutes?|laps?|h|hours?)\b/i);
  if (!m) return null;
  const u = m[2].toLowerCase();
  return m[1] + (u.startsWith("min") ? " min" : u.startsWith("lap") ? " laps" : " h");
}

/** Formats the real track line for a week (linked to /tracks/<slug>/ + layout config, never generic W01). */
export function formatWeekTrack(week, origin = "https://muntru.me") {
  if (!week || !String(week.track || "").trim()) return null;
  const name = clean(week.track, 80);
  const url = trackPageUrl(name, origin);
  const cfg = clean(week.config || "", 40);
  const linked = url ? "[" + name + "](" + url + ")" : name;
  return cfg ? linked + " · " + cfg : linked;
}

/** Thread starter: series logo card + real track resource + native brand-emoji Link Buttons. */
export function buildGuideThread({ series = "imsa", lang = "es", origin = "https://muntru.me", week = null, cover = null } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg) return null;
  const t = tr(lang);
  const site = site0(origin);
  const img = cover || seriesLogo(series);
  if (!isValidCover(img)) return null;
  const modeLine = cfg.mode === "multi" ? t.multi + " (" + cfg.classes.map((c) => c.name).join(" · ") + ")" : t[cfg.mode] + " " + cfg.classes[0].name;
  const dur = week && fmtDuration(week.duration);
  const trackLine = formatWeekTrack(week, site);
  const desc = [
    "**" + t.open + "** · " + t.lic.replace("{lic}", cfg.lic) + " · " + modeLine,
    "**" + t.race + "** · " + [cfg.team ? t.team : null, dur, cfg.fixed ? t.fixed : null].filter(Boolean).join(" · "),
    trackLine ? "**" + t.trackWeek + "** · " + trackLine : null,
  ].filter((x) => x && !/\*\* · $/.test(x)).join("\n");
  const fields = cfg.classes.map((c) => ({ name: c.name, value: emojiRow(c.cars).slice(0, 1024), inline: c.cars.length <= 3 }));
  fields.push({ name: t.guide, value: t.steps.map((s, i) => (i + 1) + ". " + s).join("\n"), inline: false });
  const embed = {
    title: cfg.open,
    url: seriesPageUrl(series, site),
    description: desc + "\n-# " + t.cars,
    color: 0xe11d48,
    fields,
    image: { url: img },
    footer: { text: t.footer },
  };
  const components = buildCarButtons(cfg.classes, site);
  return {
    name: t.thread.replace("{short}", cfg.short).slice(0, 100),
    message: { embeds: [embed], components, allowed_mentions: { parse: [] } },
    dedupeKey: "thread:" + cfg.key,
  };
}

/**
 * Weekly update inside the series thread: track resource + track guide + at least 1 real hotlap per class/category (meta car first).
 * Sent as plain text ONLY (no custom embeds, no SUPPRESS_EMBEDS flag) with each YouTube URL on its own bare line
 * so Discord renders the playable YouTube preview/player. Zero /guides/ links, zero empty fields or broken placeholders.
 */
export function buildWeeklyUpdate({ series = "imsa", lang = "es", weekNum = 1, track = "", config = "", hotlap = null, video = null, hotlaps = null, origin = "https://muntru.me" } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg || !String(track || "").trim()) return null;
  const t = tr(lang);
  const trackName = clean(track, 90);
  const layout = clean(config, 40);
  const trackUrl = trackPageUrl(trackName, origin);
  const rich = pickTrackClassReferences(series, trackName, layout);
  const titleTrack = layout ? trackName + " (" + layout + ")" : trackName;
  const lines = [
    "**" + SEASON_LABEL + " · " + titleTrack + "** — " + cfg.open,
  ];
  if (trackUrl) lines.push(t.trackCard + ": <" + trackUrl + ">");
  const cleanHotlap = clean(hotlap, 40);
  if (cleanHotlap) lines.push("**" + t.hotlap + ":** " + cleanHotlap);

  if (rich.classes.length) {
    const roleLabel = { guide: t.refGuide, setup: t.refSetup, hotlap: t.refHotlap, extra: t.refHotlap };
    // One group per class (kept together), so a message never splits a class across posts.
    const groups = [];
    const shown = new Set();
    for (const c of rich.classes) {
      const g = [];
      for (const ref of c.refs) {
        const car = c.car && c.car !== c.className ? " · " + c.car : "";
        g.push({ label: roleLabel[ref.role] + " · " + c.className + car, url: ref.url });
        shown.add(ref.id);
      }
      if (g.length) groups.push(g);
    }
    if (rich.trackGuide && !shown.has(rich.trackGuide.id)) {
      groups.push([{ label: t.trackGuide + " · " + trackName, url: rich.trackGuide.url }]);
    }
    // Discord renders at most 5 video players per message: pack groups into messages of <= 5 YouTube URLs.
    const chunks = [];
    let cur = [];
    let curN = 0;
    for (const g of groups) {
      if (curN && curN + g.length > MAX_PLAYERS_PER_MESSAGE) { chunks.push(cur); cur = []; curN = 0; }
      cur.push(...g);
      curN += g.length;
    }
    if (cur.length) chunks.push(cur);
    const render = (items) => items.flatMap((it) => ["", "**" + it.label + "**", it.url]);
    const content = [...lines, ...render(chunks[0] || [])].join("\n").slice(0, 1980);
    const continuations = chunks.slice(1).map((items) => ({
      content: ["**" + SEASON_LABEL + " · " + titleTrack + "** — " + cfg.open + " · " + t.more, ...render(items)].join("\n").slice(0, 1980),
      allowed_mentions: { parse: [] },
    }));
    return {
      content,
      allowed_mentions: { parse: [] },
      ...(continuations.length ? { continuations } : {}),
      dedupeKey: "week:" + cfg.key + ":" + weekNum,
    };
  }

  const picked = pickTrackClassVideos(series, trackName, layout);
  // Explicit hotlaps are only accepted when they are videos catalogued for this very track.
  const allowed = new Set(Object.values((picked.key && TRACK_CLASS_VIDEOS[picked.key]) || {}).map((v) => youtubeId(v && v.id)).filter(Boolean));
  const rawHotlaps = Array.isArray(hotlaps)
    ? hotlaps.map((h) => {
      const id = youtubeId(h && (h.id || h.url));
      if (!id || !allowed.has(id)) return null;
      return { className: clean(h.className || "", 24), car: clean(h.car || "", 50), id, url: youtubeUrl(id) };
    }).filter(Boolean)
    : picked.items;
  const trackVid = youtubeId(video) && allowed.has(youtubeId(video)) ? youtubeId(video) : null;

  if (trackVid) {
    lines.push("", "**" + t.trackGuide + " · " + trackName + "**", youtubeUrl(trackVid));
  }
  for (const h of rawHotlaps) {
    if (trackVid && h.id === trackVid) continue;
    const label = t.hotlapCat.replace("{cls}", h.className || cfg.classes[0].name).replace("{car}", h.car || cfg.short);
    lines.push("", "**" + label + "**", youtubeUrl(h.id));
  }
  const missingClass = !Array.isArray(hotlaps) && picked.items.length < cfg.classes.length;
  if (!trackVid && ((!rawHotlaps.length) || missingClass) && picked.fallback && !rawHotlaps.some((h) => h.id === picked.fallback.id)) {
    lines.push("", "**" + t.trackGuide + " · " + trackName + "**", picked.fallback.url);
  }

  return {
    content: lines.join("\n").slice(0, 1980),
    allowed_mentions: { parse: [] },
    dedupeKey: "week:" + cfg.key + ":" + weekNum,
  };
}

/** Track of the given week for a series in a season schedule. Falls back to upcoming Week 1 if season starts within days. */
export function seriesWeek(schedule, series, nowMs = Date.now()) {
  const cfg = SERIES_GUIDES[series];
  const list = (schedule && Array.isArray(schedule.series) ? schedule.series : []).filter((s) => cfg && (String(s.id || "") === cfg.scheduleId || (cfg.scheduleRe.test(String(s.name || "")) && !/fixed/i.test(String(s.name || "")))));
  const weeks = (list[0] && Array.isArray(list[0].weeks) ? list[0].weeks : []).slice().sort((a, b) => a.week_num - b.week_num);
  let cur = null;
  for (const w of weeks) { const st = Date.parse(String(w.start_date || "") + "T00:00:00Z"); if (Number.isFinite(st) && st <= nowMs) cur = w; }
  if (!cur && weeks.length) cur = weeks[0];
  return cur
    ? {
      weekNum: cur.week_num,
      track: cur.track_name,
      ...(cur.config ? { config: String(cur.config) } : {}),
      ...(fmtDuration(cur.duration) ? { duration: String(cur.duration) } : {}),
    }
    : null;
}

/** Tag names (lowercase) the given series need in the forum. */
export function neededForumTags(series = GUIDE_SERIES_ORDER) {
  const names = new Map();
  for (const k of series) for (const n of ["Open", ...((SERIES_GUIDES[k] && SERIES_GUIDES[k].tags) || []), "Hotlap"]) if (!names.has(n.toLowerCase())) names.set(n.toLowerCase(), n);
  return names;
}

/** Adds the missing forum tags once (single PATCH keeping every existing tag; Discord max 20). Returns name -> id. */
async function ensureForumTags({ api, forumId, avail, tagIds, series, timeoutMs, dryRun, enabled }) {
  if (!enabled || dryRun) return tagIds;
  const missing = [...neededForumTags(series)].filter(([k]) => !tagIds.has(k)).map(([, n]) => n);
  if (!missing.length || avail.length + missing.length > 20) return tagIds;
  const body = { available_tags: [...avail.map((x) => ({ id: x.id, name: x.name, moderated: !!x.moderated, emoji_id: x.emoji_id || null, emoji_name: x.emoji_name || null })), ...missing.map((name) => ({ name }))] };
  const res = await bounded(() => api("PATCH", "/channels/" + forumId, body), timeoutMs);
  const next = res && res.ok && res.data && Array.isArray(res.data.available_tags) ? res.data.available_tags : null;
  return next ? new Map(next.map((x) => [String(x.name).toLowerCase(), String(x.id)])) : tagIds;
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0, data: { error: "timeout" } }), ms); })]);
  } catch (e) { return { ok: false, status: 0, data: { error: String((e && e.message) || e).slice(0, 80) } }; }
  finally { clearTimeout(timer); }
}

/**
 * Weekly run: for each series, create its thread once (if missing) and post this week's track guide + hotlaps update once.
 * weekly: { [series]: { weekNum, track, config?, hotlap?, video?, hotlaps? } }
 */
export async function runGuidesHotlaps({ env = {}, api, store, weekly = {}, now = Date.now(), dryRun = false, timeoutMs = API_TIMEOUT_MS, log = () => {}, lang = null } = {}) {
  const forumId = String(env.GUIDES_HOTLAPS_CHANNEL_ID || GUIDES_FORUM_ID).trim();
  if (!forumId || FORBIDDEN.has(forumId)) return { ok: true, skipped: true, reason: "no_forum", writes: 0 };
  const l = lang || env.GUIDES_LANG || "es";
  const origin = env.PUBLIC_SITE_ORIGIN || "https://muntru.me";
  const order = String(env.GUIDES_SERIES || GUIDE_SERIES_ORDER.join(",")).split(",").map((s) => s.trim()).filter((s) => SERIES_GUIDES[s]);
  const state = (store && (await store.get(GUIDES_KEY))) || {};
  const threads = { ...(state.threads || {}) };
  const weeks = { ...(state.weeks || {}) };
  let active = null;
  let tagIds = null; // forum tag name -> id (fetched once, only when a thread must be created)
  const actions = [];
  for (const series of order) {
    const wk = weekly[series] || null;
    if (!threads[series]) {
      if (active === null) {
        const res = await bounded(() => api("GET", "/guilds/" + String(env.DISCORD_GUILD_ID || "1188239582865661992") + "/threads/active"), timeoutMs);
        active = res && res.ok && res.data && Array.isArray(res.data.threads) ? res.data.threads.filter((x) => String(x.parent_id) === forumId) : [];
        // archived threads too: a series thread that went quiet is adopted, never duplicated
        const arch = await bounded(() => api("GET", "/channels/" + forumId + "/threads/archived/public?limit=100"), timeoutMs);
        if (arch && arch.ok && arch.data && Array.isArray(arch.data.threads)) active = active.concat(arch.data.threads.filter((x) => String(x.parent_id) === forumId));
      }
      const payload = buildGuideThread({ series, lang: l, origin, week: wk });
      if (!payload) { actions.push({ series, action: "skipped", reason: "no_cover" }); continue; }
      if (tagIds === null) {
        const ch = await bounded(() => api("GET", "/channels/" + forumId), timeoutMs);
        if (ch && ch.ok && ch.data && ch.data.type !== 15) return { ok: false, skipped: true, reason: "not_a_forum", writes: 0 };
        const avail = (ch && ch.ok && ch.data && ch.data.available_tags) || [];
        tagIds = new Map(avail.map((x) => [String(x.name).toLowerCase(), String(x.id)]));
        tagIds = await ensureForumTags({ api, forumId, avail, tagIds, series: order, timeoutMs, dryRun, enabled: env.GUIDES_SYNC_TAGS !== "0" && ch && ch.ok });
      }
      const tags = ["open", ...(SERIES_GUIDES[series].tags || [SERIES_GUIDES[series].short]).map((n) => String(n).toLowerCase()), "hotlap"].map((n) => tagIds.get(n)).filter(Boolean);
      if (tags.length) payload.applied_tags = tags.slice(0, 5);
      const existing = active.find((x) => String(x.name || "") === payload.name);
      if (existing) {
        threads[series] = String(existing.id);
        actions.push({ series, action: "adopted", id: String(existing.id) });
      } else {
        if (dryRun) { actions.push({ series, action: "would_create", payload }); continue; }
        const { dedupeKey, ...body } = payload;
        const res = await bounded(() => api("POST", "/channels/" + forumId + "/threads", body), timeoutMs);
        if (!res || !res.ok || !res.data || !res.data.id) { log({ msg: "guides_thread_failed", series, status: res && res.status }); actions.push({ series, action: "failed", status: res && res.status }); break; }
        threads[series] = String(res.data.id);
        actions.push({ series, action: "created", id: threads[series] });
      }
      if (!wk || weeks[series] === wk.weekNum) continue;
    }
    if (!wk || weeks[series] === wk.weekNum) { actions.push({ series, action: "skipped", reason: wk ? "already_posted" : "no_week" }); continue; }
    const upd = buildWeeklyUpdate({ series, lang: l, weekNum: wk.weekNum, track: wk.track, config: wk.config, hotlap: wk.hotlap, video: wk.video, hotlaps: wk.hotlaps, origin });
    if (!upd) { actions.push({ series, action: "skipped", reason: "no_video" }); continue; }
    if (dryRun) { actions.push({ series, action: "would_update", payload: upd }); continue; }
    const { dedupeKey, continuations = [], ...body } = upd;
    const res = await bounded(() => api("POST", "/channels/" + threads[series] + "/messages", body), timeoutMs);
    if (!res || !res.ok) { log({ msg: "guides_update_failed", series, status: res && res.status }); actions.push({ series, action: "failed", status: res && res.status }); break; }
    // Extra references go in follow-up messages of the same thread, each with <= 5 players.
    for (const cont of continuations) {
      const rc = await bounded(() => api("POST", "/channels/" + threads[series] + "/messages", cont), timeoutMs);
      if (!rc || !rc.ok) { log({ msg: "guides_continuation_failed", series, status: rc && rc.status }); actions.push({ series, action: "continuation_failed", status: rc && rc.status }); break; }
      actions.push({ series, action: "continued", id: (rc.data && rc.data.id) || null });
    }
    weeks[series] = wk.weekNum;
    actions.push({ series, action: "updated", id: (res.data && res.data.id) || null });
  }
  const changed = actions.some((a) => a.action === "created" || a.action === "updated" || a.action === "adopted");
  if (!dryRun && changed && store) await store.put(GUIDES_KEY, { threads, weeks, at: now });
  return { ok: !actions.some((a) => a.action === "failed"), action: changed ? "sent" : (dryRun ? "dry" : "skipped"), actions, writes: !dryRun && changed ? 1 : 0 };
}
