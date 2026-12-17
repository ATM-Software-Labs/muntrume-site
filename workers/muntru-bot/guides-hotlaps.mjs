/**
 * Muntru Bot · Guides & Hotlaps forum (guides-and-hotlaps, type 15 forum in RACING). REST only, 0 Cloudflare D1 reads.
 *
 * - One thread per series (dedupe: stored thread id + active-thread name check), never duplicated.
 * - Every post opens with a cover image: real YouTube thumbnail (i.ytimg.com) of the week's track video, or a real
 *   muntru.me car image of the series. A post without a valid cover is never sent (no plain-text gallery cards).
 * - Open format first (main), Fixed as a compact secondary reference.
 * - Car list links to the official muntru.me car pages (/car/<folder>/, all verified 200).
 * - Structure: base guide from scratch (thread starter) + weekly hotlap / YouTube update inside the thread (once per week).
 * - Never posts in #general or RACE FORUM; every Discord call bounded by a short timeout, no retry loops;
 *   storage written once per run, only after something was really sent.
 */

export const GUIDES_KEY = "guides_hotlaps_v1";
export const GUIDES_FORUM_NAME = "📚┃guides-and-hotlaps";
export const GUIDES_FORUM_ID = "1583135237268050011"; // 🏁 RACING · forum (gallery layout)
export const RACING_CATEGORY_ID = "1218987250977738802";
export const API_TIMEOUT_MS = 6000;
const FORBIDDEN = new Set(["1188239583478022167", "1351882142078079017"]); // #general, RACE FORUM

const car = (folder, label) => ({ folder, label });
export const SERIES_GUIDES = Object.freeze({
  imsa: {
    key: "imsa",
    short: "IMSA",
    open: "IMSA iRacing Series",
    fixed: "IMSA iRacing Series · Fixed",
    scheduleRe: /^imsa iracing series/i,
    cover: "/assets/cars/porsche963gtp.webp",
    classes: [
      { name: "GTP", cars: [car("porsche963gtp", "Porsche 963 GTP"), car("ferrari499p", "Ferrari 499P"), car("bmwmhybridv8", "BMW M Hybrid V8"), car("acuraarx06gtp", "Acura ARX-06 GTP"), car("cadillacvseriesrgtp", "Cadillac V-Series.R GTP"), car("amvalkyriegtp", "Aston Martin Valkyrie AMR-LMH")] },
      { name: "GTD (GT3)", cars: [car("bmwm4gt3", "BMW M4 GT3 EVO"), car("fordmustanggt3", "Ford Mustang GT3"), car("porsche992rgt3", "Porsche 911 GT3 R (992)"), car("ferrari296gt3", "Ferrari 296 GT3"), car("chevyvettez06rgt3", "Corvette Z06 GT3.R"), car("mercedesamgevogt3", "Mercedes-AMG GT3 2020"), car("mclaren720sgt3", "McLaren 720S GT3 EVO"), car("acuransxevo22gt3", "Acura NSX GT3 EVO 22"), car("amvantageevogt3", "Aston Martin Vantage GT3 EVO"), car("lamborghinitemerariogt3", "Lamborghini Temerario GT3")] },
    ],
  },
  gtSprint: {
    key: "gtSprint",
    short: "GT Sprint",
    open: "GT Sprint Series",
    fixed: "GT3 Challenge Fixed",
    scheduleRe: /^gt sprint series/i,
    cover: "/assets/cars/bmwm4gt3.webp",
    classes: [
      { name: "GT3", cars: [car("bmwm4gt3", "BMW M4 GT3 EVO"), car("fordmustanggt3", "Ford Mustang GT3"), car("porsche992rgt3", "Porsche 911 GT3 R (992)"), car("ferrari296gt3", "Ferrari 296 GT3"), car("audir8lmsevo2gt3", "Audi R8 LMS EVO II GT3"), car("chevyvettez06rgt3", "Corvette Z06 GT3.R"), car("mercedesamgevogt3", "Mercedes-AMG GT3 2020"), car("mclaren720sgt3", "McLaren 720S GT3 EVO"), car("acuransxevo22gt3", "Acura NSX GT3 EVO 22"), car("amvantageevogt3", "Aston Martin Vantage GT3 EVO"), car("lamborghinitemerariogt3", "Lamborghini Temerario GT3")] },
    ],
  },
});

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

/** Only real, public image URLs are accepted as covers. */
export function isValidCover(url) {
  const s = String(url || "");
  return /^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/(?:hq|mq|sd|maxres)default\.jpg$/.test(s)
    || /^https:\/\/muntru\.me\/(?:assets\/cars\/[a-z0-9]+\.webp|og\/[a-z0-9-]+\.png)$/.test(s)
    || /^attachment:\/\/[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(s);
}

/** Cover for a post: week's YouTube thumbnail first, then the series car image on muntru.me. Never empty. */
export function pickCover({ video = null, series, origin = "https://muntru.me" } = {}) {
  const id = youtubeId(video);
  if (id) return youtubeThumb(id);
  const cfg = SERIES_GUIDES[series] || SERIES_GUIDES.imsa;
  return String(origin || "https://muntru.me").replace(/\/+$/, "") + cfg.cover;
}

export const carPageUrl = (folder, origin = "https://muntru.me") => String(origin || "https://muntru.me").replace(/\/+$/, "") + "/car/" + String(folder).toLowerCase() + "/";

const T = {
  es: {
    thread: "{short} · Guía base y hotlap semanal", open: "Formato principal: Open", fixed: "Referencia: Fixed",
    fixedLine: "{fixed}: mismo calendario con setup fijo; sirve para medir ritmo puro antes de tocar reglajes.",
    base: "Guía base desde cero",
    steps: ["Elige coche y clase en las fichas de abajo; empieza con el setup del equipo (variante _R para carrera, _Q para clasificar).", "Primeras 10 vueltas solo para referencias: frenadas, vértices y salida de curva lenta. Sin buscar el límite.", "Ajusta solo presiones y ala/ARB con datos de vuelta en la mano; un cambio por tanda.", "Clasificación: dos vueltas lanzadas limpias. Carrera: ritmo constante y cero incidentes en la primera vuelta."],
    cars: "Coches de la serie · fichas oficiales", weekly: "Actualización semanal",
    weeklyLine: "Cada lunes, en este hilo: circuito de la semana, vuelta de referencia (hotlap) y vídeo de YouTube.",
    update: "Semana {week} · {track}", hotlap: "Hotlap de referencia", pending: "pendiente: deja tu mejor vuelta Open en este hilo", video: "Vídeo", setups: "Setups",
  },
  en: {
    thread: "{short} · Base guide and weekly hotlap", open: "Main format: Open", fixed: "Reference: Fixed",
    fixedLine: "{fixed}: same calendar with a fixed setup; useful to measure raw pace before changing the setup.",
    base: "Base guide from scratch",
    steps: ["Pick car and class from the pages below; start with the team setup (_R for the race, _Q for qualifying).", "First 10 laps for references only: braking points, apexes and slow-corner exits. No limit hunting yet.", "Adjust only pressures and wing/ARB with lap data at hand; one change per run.", "Qualifying: two clean flying laps. Race: steady pace and zero incidents on lap one."],
    cars: "Series cars · official pages", weekly: "Weekly update",
    weeklyLine: "Every Monday in this thread: track of the week, reference lap (hotlap) and YouTube video.",
    update: "Week {week} · {track}", hotlap: "Reference hotlap", pending: "pending: post your best Open lap in this thread", video: "Video", setups: "Setups",
  },
  ca: {
    thread: "{short} · Guia base i hotlap setmanal", open: "Format principal: Open", fixed: "Referència: Fixed",
    fixedLine: "{fixed}: mateix calendari amb setup fix; serveix per mesurar ritme pur abans de tocar reglatges.",
    base: "Guia base des de zero",
    steps: ["Tria cotxe i classe a les fitxes de sota; comença amb el setup de l'equip (_R per a cursa, _Q per classificar).", "Primeres 10 voltes només per a referències: frenades, vèrtexs i sortida de revolt lent. Sense buscar el límit.", "Ajusta només pressions i ala/ARB amb dades de volta; un canvi per tanda.", "Classificació: dues voltes llançades netes. Cursa: ritme constant i zero incidents a la primera volta."],
    cars: "Cotxes de la sèrie · fitxes oficials", weekly: "Actualització setmanal",
    weeklyLine: "Cada dilluns, en aquest fil: circuit de la setmana, volta de referència (hotlap) i vídeo de YouTube.",
    update: "Setmana {week} · {track}", hotlap: "Hotlap de referència", pending: "pendent: deixa la teva millor volta Open en aquest fil", video: "Vídeo", setups: "Setups",
  },
};
const tr = (lang) => T[lang] || T.es;

/** Thread starter (base guide). Returns the payload for POST /channels/{forum}/threads, or null without a valid cover. */
export function buildGuideThread({ series = "imsa", lang = "es", origin = "https://muntru.me", video = null, cover = null } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg) return null;
  const t = tr(lang);
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const img = cover || pickCover({ video, series, origin: site });
  if (!isValidCover(img)) return null;
  const carLines = cfg.classes.map((c) => "**" + c.name + "**: " + c.cars.map((x) => "[" + x.label + "](<" + carPageUrl(x.folder, site) + ">)").join(" · "));
  const content = [
    "## " + t.open + " · " + cfg.open,
    "### " + t.base,
    ...t.steps.map((s, i) => (i + 1) + ". " + s),
    "### " + t.cars,
    ...carLines,
    "### " + t.weekly,
    t.weeklyLine,
    "-# " + t.fixed + " · " + t.fixedLine.replace("{fixed}", cfg.fixed),
    "-# " + t.setups + ": <" + site + "/setups/> · <" + site + "/guides/>",
  ].join("\n").slice(0, 1990);
  return {
    name: t.thread.replace("{short}", cfg.short).slice(0, 100),
    auto_archive_duration: 10080,
    message: {
      content,
      embeds: [{ title: cfg.open + " · Open", url: site + "/guides/", color: 0xe11d48, image: { url: img } }],
      allowed_mentions: { parse: [] },
    },
    dedupeKey: "thread:" + cfg.key,
  };
}

/** Weekly update inside the series thread (hotlap + YouTube video). null without a valid cover. */
export function buildWeeklyUpdate({ series = "imsa", lang = "es", weekNum = 1, track = "", hotlap = null, video = null, origin = "https://muntru.me" } = {}) {
  const cfg = SERIES_GUIDES[series];
  if (!cfg || !track) return null;
  const t = tr(lang);
  const vid = youtubeId(video) || TRACK_VIDEOS[trackKey(track)] || null;
  const img = pickCover({ video: vid, series, origin });
  if (!isValidCover(img)) return null;
  const lines = [
    "### " + t.update.replace("{week}", String(weekNum)).replace("{track}", String(track).replace(/[*_\x60]/g, "")),
    "- **" + t.open + "** · " + t.hotlap + ": " + (hotlap ? String(hotlap).slice(0, 40) : t.pending),
    vid ? "- " + t.video + ": " + youtubeUrl(vid) : null,
    "-# " + t.fixed + ": " + cfg.fixed,
  ].filter(Boolean);
  return {
    content: lines.join("\n").slice(0, 1900),
    embeds: [{ title: cfg.short + " · " + String(track).slice(0, 80), url: vid ? youtubeUrl(vid) : String(origin).replace(/\/+$/, "") + "/guides/", color: 0xe11d48, image: { url: img } }],
    allowed_mentions: { parse: [] },
    dedupeKey: "week:" + cfg.key + ":" + weekNum,
  };
}

/** Track of the given week for a series in a season schedule ({ series: [{ name, weeks: [{ week_num, track_name, start_date }] }] }). */
export function seriesWeek(schedule, series, nowMs = Date.now()) {
  const cfg = SERIES_GUIDES[series];
  const list = (schedule && Array.isArray(schedule.series) ? schedule.series : []).filter((s) => cfg && cfg.scheduleRe.test(String(s.name || "")) && !/fixed/i.test(String(s.name || "")));
  const weeks = (list[0] && Array.isArray(list[0].weeks) ? list[0].weeks : []).slice().sort((a, b) => a.week_num - b.week_num);
  let cur = null;
  for (const w of weeks) { const st = Date.parse(String(w.start_date || "") + "T00:00:00Z"); if (Number.isFinite(st) && st <= nowMs) cur = w; }
  return cur ? { weekNum: cur.week_num, track: cur.track_name } : null;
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
  const order = String(env.GUIDES_SERIES || "imsa,gtSprint").split(",").map((s) => s.trim()).filter((s) => SERIES_GUIDES[s]);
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
      }
      const payload = buildGuideThread({ series, lang: l, origin, video: wk && wk.video });
      if (!payload) { actions.push({ series, action: "skipped", reason: "no_cover" }); continue; }
      if (tagIds === null) {
        const ch = await bounded(() => api("GET", "/channels/" + forumId), timeoutMs);
        if (ch && ch.ok && ch.data && ch.data.type !== 15) return { ok: false, skipped: true, reason: "not_a_forum", writes: 0 };
        tagIds = new Map(((ch && ch.ok && ch.data && ch.data.available_tags) || []).map((x) => [String(x.name).toLowerCase(), String(x.id)]));
      }
      const tags = ["open", SERIES_GUIDES[series].short.toLowerCase(), "hotlap"].map((n) => tagIds.get(n)).filter(Boolean);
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
