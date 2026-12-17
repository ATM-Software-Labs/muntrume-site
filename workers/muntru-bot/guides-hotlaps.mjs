/**
 * Muntru Bot · Guides & Hotlaps forum (guides-and-hotlaps, type 15 forum in RACING). REST only, 0 Cloudflare D1 reads.
 *
 * - One thread per series of the 2027 S1 road schedule (IMSA, GT Sprint, endurance, GT4/TCR, LMP3, cups, formula);
 *   dedupe: stored thread id + active AND archived thread name check, never duplicated.
 * - Every thread starter shows the official series logo artwork (raster JPG, the same image muntru.me/series/ uses);
 *   never SVG, never a random car photo. A post without a valid raster cover is never sent.
 * - Clean card: title links to the real muntru.me/series/<slug>/ page (the only text link); compact format line
 *   (licence, duration, multiclass/single-make) and current week; cars as a grid of brand emojis per class where each
 *   emoji opens its muntru.me/car/<slug>/ page. Zero links to /guides/ and no bare URLs.
 * - Weekly hotlap / YouTube update inside the thread (once per week), same clean style.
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

/** car(folder, label, brand, code?) · code = short tag shown only when a brand repeats inside one class. */
const car = (folder, label, brand, code = null) => ({ folder, label, brand, code });
const GTP = { name: "GTP", cars: [car("porsche963gtp", "Porsche 963 GTP", "porsche"), car("ferrari499p", "Ferrari 499P", "ferrari"), car("bmwmhybridv8", "BMW M Hybrid V8", "bmw"), car("acuraarx06gtp", "Acura ARX-06 GTP", "acura"), car("cadillacvseriesrgtp", "Cadillac V-Series.R GTP", "cadillac"), car("amvalkyriegtp", "Aston Martin Valkyrie AMR-LMH", "aston")] };
const LMP2 = { name: "LMP2", cars: [car("dallarap217", "Dallara P217", "dallara")] };
const GT3_IMSA = [car("bmwm4gt3", "BMW M4 GT3 EVO", "bmw"), car("fordmustanggt3", "Ford Mustang GT3", "ford"), car("porsche992rgt3", "Porsche 911 GT3 R (992)", "porsche"), car("ferrari296gt3", "Ferrari 296 GT3", "ferrari"), car("chevyvettez06rgt3", "Corvette Z06 GT3.R", "chevy"), car("mercedesamgevogt3", "Mercedes-AMG GT3 2020", "mercedes"), car("mclaren720sgt3", "McLaren 720S GT3 EVO", "mclaren"), car("acuransxevo22gt3", "Acura NSX GT3 EVO 22", "acura"), car("amvantageevogt3", "Aston Martin Vantage GT3 EVO", "aston"), car("lamborghinitemerariogt3", "Lamborghini Temerario GT3", "lambo")];
const GT3_ALL = [GT3_IMSA[0], GT3_IMSA[1], GT3_IMSA[2], GT3_IMSA[3], car("audir8lmsevo2gt3", "Audi R8 LMS EVO II GT3", "audi"), ...GT3_IMSA.slice(4)];
const GT4 = [car("porsche718gt4", "Porsche 718 Cayman GT4 Clubsport MR", "porsche"), car("mclaren570sgt4", "McLaren 570S GT4", "mclaren"), car("amvantagegt4", "Aston Martin Vantage GT4", "aston"), car("mercedesamggt4", "Mercedes-AMG GT4", "mercedes"), car("bmwm4evogt4", "BMW M4 G82 GT4 Evo", "bmw"), car("fordmustanggt4", "Ford Mustang GT4", "ford")];
const TCR = [car("hyundaielantracn7", "Hyundai Elantra N TCR", "hyundai", "Elantra"), car("hondacivictyper", "Honda Civic Type R TCR", "honda"), car("hyundaivelostern", "Hyundai Veloster N TCR", "hyundai", "Veloster"), car("audirs3lms", "Audi RS3 LMS Gen2 TCR", "audi")];

const IR = "https://www.iracing.com/wp-content/uploads/";
/**
 * Road series of the 2027 S1 schedule (public/data/season_schedule_2027_s1.json) with one guide thread each.
 * page = muntru.me/series/<page>/ (verified 200). logo = official series artwork, full-size raster JPG
 * (same file as src/data/iracing-series-logos.json without the -350x197 thumbnail suffix; verified 200 image/jpeg).
 * lic = licence floor; mode = multi (multiclass) | brands (multi-make, one class) | single (single-make);
 * team = team endurance. tags = forum tag names (besides Open + Hotlap).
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
    classes: [{ name: "LMP3", cars: [car("ligierjsp320", "Ligier JS P320", "ligier")] }],
  },
  porscheCup: {
    key: "porscheCup", short: "Porsche Cup", open: "iRacing Porsche Cup", fixed: "iRacing Porsche Cup · Fixed",
    scheduleId: "iracing-porsche-cup-by-conspit-2027-season-1", scheduleRe: /^iracing porsche cup/i,
    page: "iracing-porsche-cup-by-conspit-2027-season-1", logo: IR + "2025/12/iracing-porsche-cup-by-conspit-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Copa"],
    classes: [{ name: "Cup", cars: [car("porsche9922cup", "Porsche 911 Cup (992.2)", "porsche")] }],
  },
  ferrari296: {
    key: "ferrari296", short: "Ferrari 296 Challenge", open: "Ferrari 296 Challenge", fixed: null,
    scheduleId: "ferrari-296-challenge-2027-season-1", scheduleRe: /^ferrari 296 challenge/i,
    page: "ferrari-296-challenge-2027-season-1", logo: IR + "2020/09/ferrari-296-challenge-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Copa"],
    classes: [{ name: "Challenge", cars: [car("ferrari296challenge", "Ferrari 296 Challenge", "ferrari")] }],
  },
  superFormula: {
    key: "superFormula", short: "Super Formula", open: "Super Formula Series", fixed: "Super Formula Series · Fixed",
    scheduleId: "formula-b-super-formula-series-2027-season-1", scheduleRe: /super formula series/i,
    page: "formula-b-super-formula-series-2027-season-1", logo: IR + "2024/09/formula-b-super-formula-series-feature-1.jpg",
    lic: "C", mode: "single", team: false, tags: ["Fórmula"],
    classes: [{ name: "SF23", cars: [car("superformulasf23toyota", "Super Formula SF23 - Toyota", "toyota"), car("superformulasf23honda", "Super Formula SF23 - Honda", "honda")] }],
  },
  dallaraF3: {
    key: "dallaraF3", short: "Dallara F3", open: "Dallara F3 Series", fixed: "Dallara F3 Series · Fixed",
    scheduleId: "formula-c-dallara-f3-series-by-thrustmaster-2027-season-1", scheduleRe: /dallara f3 series/i,
    page: "formula-c-dallara-f3-series-by-thrustmaster-2027-season-1", logo: IR + "2025/09/formula-c-dallara-f3-series-fixed-feature.jpg",
    lic: "D", mode: "single", team: false, tags: ["Fórmula"],
    classes: [{ name: "F3", cars: [car("dallaraf3", "Dallara F3", "dallara")] }],
  },
});
export const GUIDE_SERIES_ORDER = Object.freeze(Object.keys(SERIES_GUIDES));

/** Verified YouTube videos per track (same ids as src/lib/video-links.ts). */
export const TRACK_VIDEOS = Object.freeze({
  watkins: "6ftjzb8Ny6k", monza: "Bzzisr7jCVU", roadamerica: "yMnlK_uyZE4", daytona: "bFbPDDgtYhs", sebring: "S_Sb4pp3mqs",
  spa: "xQk9NoLs8_E", suzuka: "0qvDdH-YyRw", fuji: "G0qoyqjHv1c", silverstone: "ijcodp01DHE", imola: "27429G-0N9Y",
  barcelona: "H-RWfyPQA-Y", redbullring: "PT9sjFCyqCc", zandvoort: "ZS3t2y7Wb-M", hockenheim: "B4K4j6l-khY", brandshatch: "QopmH7l5VDI",
  cota: "IoJPNqFGayc", lagunaseca: "gpf_H8TIdLQ", roadatlanta: "4JLjBpPndv4", longbeach: "kFgsC9nMyNU", lemans: "z7Oh9hcoDKM",
  nurburgring: "QtX0uiLDt1c", interlagos: "xK1ud15MmdA", bathurst: "J3xlhNfeyvA", mugello: "Y1r8i14t9Kc", algarve: "oUOG1ilzVZg",
});

const TRACK_KEYS = [
  [/watkins/i, "watkins"], [/monza/i, "monza"], [/road america/i, "roadamerica"], [/daytona/i, "daytona"], [/sebring/i, "sebring"],
  [/spa/i, "spa"], [/suzuka/i, "suzuka"], [/fuji/i, "fuji"], [/silverstone/i, "silverstone"], [/imola|enzo e dino/i, "imola"],
  [/barcelona|catalunya/i, "barcelona"], [/red bull ring|spielberg/i, "redbullring"], [/zandvoort/i, "zandvoort"], [/hockenheim/i, "hockenheim"],
  [/brands hatch/i, "brandshatch"], [/americas|cota/i, "cota"], [/laguna seca/i, "lagunaseca"], [/road atlanta/i, "roadatlanta"],
  [/long beach/i, "longbeach"], [/le mans|24 heures/i, "lemans"], [/n[uü]rburgring/i, "nurburgring"], [/interlagos|jos[eé] carlos pace/i, "interlagos"],
  [/bathurst|mount panorama/i, "bathurst"], [/mugello/i, "mugello"], [/algarve|portim[aã]o/i, "algarve"],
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

/** One class row: brand emojis, each a masked link to its car page; short code only when the brand repeats in the class. */
export function emojiRow(cars, origin = "https://muntru.me") {
  const count = {};
  for (const c of cars) count[c.brand] = (count[c.brand] || 0) + 1;
  return cars.map((c) => {
    const emoji = BRAND_EMOJIS[c.brand] || "🏎️";
    const label = count[c.brand] > 1 && c.code ? emoji + " " + c.code : emoji;
    return "[" + label + "](" + carPageUrl(c.folder, origin) + ")";
  }).join("\u2002");
}

const T = {
  es: {
    thread: "{short} · Guía y hotlap",
    lic: "Licencia {lic} → Pro", multi: "Multiclase", brands: "Multimarca", single: "Monomarca", team: "Resistencia por equipos",
    open: "Open", fixed: "Fixed disponible", race: "Carrera", week: "Semana actual",
    guide: "Guía rápida",
    steps: ["Setup del equipo como base (_R carrera, _Q clasificación).", "10 vueltas de referencias antes de buscar el límite.", "Un cambio por tanda: presiones y ala/ARB con datos."],
    cars: "Pulsa un emoji para abrir la ficha del coche",
    footer: "Hotlap y vídeo de la semana cada lunes en este hilo",
    update: "Semana {week} · {track}", hotlap: "Hotlap Open", pending: "pendiente · deja tu mejor vuelta en este hilo", video: "Onboard de referencia en el título",
  },
  en: {
    thread: "{short} · Guide & hotlap",
    lic: "Licence {lic} → Pro", multi: "Multiclass", brands: "Multi-make", single: "Single-make", team: "Team endurance",
    open: "Open", fixed: "Fixed available", race: "Race", week: "Current week",
    guide: "Quick guide",
    steps: ["Team setup as the baseline (_R race, _Q qualifying).", "10 reference laps before hunting the limit.", "One change per run: pressures and wing/ARB with data."],
    cars: "Tap an emoji to open the car page",
    footer: "Weekly hotlap and video every Monday in this thread",
    update: "Week {week} · {track}", hotlap: "Open hotlap", pending: "pending · post your best lap in this thread", video: "Reference onboard in the title",
  },
  ca: {
    thread: "{short} · Guia i hotlap",
    lic: "Llicència {lic} → Pro", multi: "Multiclasse", brands: "Multimarca", single: "Monomarca", team: "Resistència per equips",
    open: "Open", fixed: "Fixed disponible", race: "Cursa", week: "Setmana actual",
    guide: "Guia ràpida",
    steps: ["Setup de l'equip com a base (_R cursa, _Q classificació).", "10 voltes de referències abans de buscar el límit.", "Un canvi per tanda: pressions i ala/ARB amb dades."],
    cars: "Prem un emoji per obrir la fitxa del cotxe",
    footer: "Hotlap i vídeo de la setmana cada dilluns en aquest fil",
    update: "Setmana {week} · {track}", hotlap: "Hotlap Open", pending: "pendent · deixa la teva millor volta en aquest fil", video: "Onboard de referència al títol",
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

/** Thread starter: series logo card + emoji car grid. Returns the payload for POST /channels/{forum}/threads, or null without a valid cover. */
export function buildGuideThread({ series = "imsa", lang = "es", origin = "https://muntru.me", week = null, cover = null } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg) return null;
  const t = tr(lang);
  const site = site0(origin);
  const img = cover || seriesLogo(series);
  if (!isValidCover(img)) return null;
  const modeLine = cfg.mode === "multi" ? t.multi + " (" + cfg.classes.map((c) => c.name).join(" · ") + ")" : t[cfg.mode] + " " + cfg.classes[0].name;
  const dur = week && fmtDuration(week.duration);
  const desc = [
    "**" + t.open + "** · " + t.lic.replace("{lic}", cfg.lic) + " · " + modeLine,
    "**" + t.race + "** · " + [cfg.team ? t.team : null, dur, cfg.fixed ? t.fixed : null].filter(Boolean).join(" · "),
    week && week.track ? "**" + t.week + "** · " + SEASON_LABEL + " · W" + pad2(week.weekNum) + " — " + clean(week.track) : null,
  ].filter((x) => x && !/\*\* · $/.test(x)).join("\n");
  const fields = cfg.classes.map((c) => ({ name: c.name, value: emojiRow(c.cars, site).slice(0, 1024), inline: c.cars.length <= 3 }));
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
  return {
    name: t.thread.replace("{short}", cfg.short).slice(0, 100),
    message: { embeds: [embed], allowed_mentions: { parse: [] } },
    dedupeKey: "thread:" + cfg.key,
  };
}

/** Weekly update inside the series thread (hotlap + YouTube onboard). Clean embed, zero /guides/ links. null without a valid cover. */
export function buildWeeklyUpdate({ series = "imsa", lang = "es", weekNum = 1, track = "", hotlap = null, video = null, origin = "https://muntru.me" } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg || !track) return null;
  const t = tr(lang);
  const vid = youtubeId(video) || TRACK_VIDEOS[trackKey(track)] || null;
  const img = pickCover({ video: vid, series });
  if (!isValidCover(img)) return null;
  const desc = [
    "**" + t.hotlap + "** · " + (hotlap ? clean(hotlap, 40) : t.pending),
    vid ? "-# " + t.video : null,
  ].filter(Boolean).join("\n");
  return {
    embeds: [{
      title: (SEASON_LABEL + " · " + t.update.replace("{week}", "W" + pad2(weekNum)).replace("{track}", clean(track))).slice(0, 256),
      url: vid ? youtubeUrl(vid) : seriesPageUrl(series, origin),
      description: desc,
      color: 0xe11d48,
      image: { url: img },
      footer: { text: cfg.open + (cfg.fixed ? " · " + t.fixed : "") },
    }],
    allowed_mentions: { parse: [] },
    dedupeKey: "week:" + cfg.key + ":" + weekNum,
  };
}

/** Track of the given week for a series in a season schedule ({ series: [{ name, weeks: [{ week_num, track_name, start_date }] }] }). */
export function seriesWeek(schedule, series, nowMs = Date.now()) {
  const cfg = SERIES_GUIDES[series];
  const list = (schedule && Array.isArray(schedule.series) ? schedule.series : []).filter((s) => cfg && (String(s.id || "") === cfg.scheduleId || (cfg.scheduleRe.test(String(s.name || "")) && !/fixed/i.test(String(s.name || "")))));
  const weeks = (list[0] && Array.isArray(list[0].weeks) ? list[0].weeks : []).slice().sort((a, b) => a.week_num - b.week_num);
  let cur = null;
  for (const w of weeks) { const st = Date.parse(String(w.start_date || "") + "T00:00:00Z"); if (Number.isFinite(st) && st <= nowMs) cur = w; }
  return cur ? { weekNum: cur.week_num, track: cur.track_name, ...(fmtDuration(cur.duration) ? { duration: String(cur.duration) } : {}) } : null;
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
 * Weekly run: for each series, create its thread once (if missing) or post this week's update once.
 * weekly: { [series]: { weekNum, track, hotlap?, video? } }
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
      if (existing) { threads[series] = String(existing.id); actions.push({ series, action: "adopted", id: String(existing.id) }); continue; }
      if (dryRun) { actions.push({ series, action: "would_create", payload }); continue; }
      const { dedupeKey, ...body } = payload;
      const res = await bounded(() => api("POST", "/channels/" + forumId + "/threads", body), timeoutMs);
      if (!res || !res.ok || !res.data || !res.data.id) { log({ msg: "guides_thread_failed", series, status: res && res.status }); actions.push({ series, action: "failed", status: res && res.status }); break; }
      threads[series] = String(res.data.id);
      if (wk) weeks[series] = wk.weekNum; // the starter already carries this week's cover / video
      actions.push({ series, action: "created", id: threads[series] });
      continue;
    }
    if (!wk || weeks[series] === wk.weekNum) { actions.push({ series, action: "skipped", reason: wk ? "already_posted" : "no_week" }); continue; }
    const upd = buildWeeklyUpdate({ series, lang: l, weekNum: wk.weekNum, track: wk.track, hotlap: wk.hotlap, video: wk.video, origin });
    if (!upd) { actions.push({ series, action: "skipped", reason: "no_cover" }); continue; }
    if (dryRun) { actions.push({ series, action: "would_update", payload: upd }); continue; }
    const { dedupeKey, ...body } = upd;
    const res = await bounded(() => api("POST", "/channels/" + threads[series] + "/messages", body), timeoutMs);
    if (!res || !res.ok) { log({ msg: "guides_update_failed", series, status: res && res.status }); actions.push({ series, action: "failed", status: res && res.status }); break; }
    weeks[series] = wk.weekNum;
    actions.push({ series, action: "updated", id: (res.data && res.data.id) || null });
  }
  const changed = actions.some((a) => a.action === "created" || a.action === "updated" || a.action === "adopted");
  if (!dryRun && changed && store) await store.put(GUIDES_KEY, { threads, weeks, at: now });
  return { ok: !actions.some((a) => a.action === "failed"), action: changed ? "sent" : (dryRun ? "dry" : "skipped"), actions, writes: !dryRun && changed ? 1 : 0 };
}
