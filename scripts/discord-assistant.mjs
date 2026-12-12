/**
 * Muntrume Assistant: personal sim-racing assistant for the team Discord.
 *
 * - Speaks to each driver by their server display name, in their language (profile > Discord locale > ONBOARDING_LANG > es),
 *   with a friendly race-engineer tone.
 * - Data: only the public static site JSON (PUBLIC_SITE_ORIGIN, default https://muntru.me): /api/calendar/index.json,
 *   the active season schedule it points to, /api/setups/index.json, /api/index.json and /llms.txt.
 *   In-memory cache (ASSISTANT_CACHE_TTL_SECONDS, default 900) plus a last-good copy on disk, so a site outage degrades
 *   to the last known data or to a friendly fallback with links. 0 D1 reads, no KV.
 * - Driver preferences and reminders live in a local JSON file (ASSISTANT_DATA_DIR, default discord-bot/data/), written
 *   atomically. Only Discord user IDs and the preferences the driver chose are stored. /perfil borrar removes them.
 * - Reminders are sent by the node bot (--serve) every minute. No tokens or secrets are read or stored here: the caller
 *   passes the Discord REST helper in.
 * - Optional answer hook for /pregunta (ASSISTANT_ANSWER_HOOK_URL) is disabled unless that variable is set.
 */
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
export const ASSISTANT_NAME = "Muntrume Assistant";
const COLOR = 0x10b981;
export const CLASSES = ["GT3", "GTP", "LMP2", "GT4", "Formula"];
const DAY = 86400000;

// ---------------------------------------------------------------- texts (ES / EN)
export const TEXTS = {
  es: {
    hello: ["¡Hola, {name}!", "¿Qué tal, {name}?", "Aquí tu ingeniero, {name}.", "Radio check, {name}: te recibo alto y claro."],
    noProfile: "Aún no tengo tu perfil. Usa /perfil set para decirme tu clase, coche y zona horaria y te lo preparo todo a medida.",
    profileTitle: "Tu perfil de piloto",
    profileSaved: "Perfil actualizado. Lo tengo apuntado en la pizarra del box.",
    profileDeleted: "Perfil y recordatorios borrados. Si vuelves, empezamos de cero.",
    profileNothing: "No me has pasado ningún cambio. Prueba /perfil set clase:GT3 zona_horaria:Europe/Madrid.",
    badTz: "No reconozco la zona horaria «{tz}». Usa un nombre como Europe/Madrid o America/Mexico_City.",
    fClass: "Clase", fCar: "Coche favorito", fLang: "Idioma", fTz: "Zona horaria", fRem: "Recordatorios", yes: "Sí", no: "No", unset: "Sin definir",
    weekTitle: "Semana {week} · {season}", weekUpcoming: "La temporada arranca {when}. Te adelanto la semana 1.",
    weekFor: "Series de {cls} esta semana", weekAll: "Series destacadas esta semana", weekNone: "No veo series de {cls} esta semana. Prueba otra clase con la opción clase.",
    weekEnds: "La semana cierra {when}.", moreSeries: "…y {n} más en el calendario.",
    nextTitle: "Próxima carrera", nextEvent: "Evento especial: **{title}** ({type}) · {when} · {rel}", nextLocal: "En tu hora ({tz}): {local}",
    nextWeek: "Series oficiales de {cls}: esta semana corres en {tracks}.", nextNone: "No tengo eventos especiales próximos para tu clase. Revisa el calendario.",
    setupTitle: "Setup · {car} · {track}", setupFound: "Aquí lo tienes, listo para cargar en el garaje.", setupNotFound: "No encuentro ese setup exacto. Te dejo los más parecidos:",
    setupNone: "No hay setups publicados para esa combinación todavía.", setupNeedCar: "Dime el coche (opción coche) o guárdalo en tu perfil con /perfil set coche.",
    weeklySetupsTitle: "Setups de la semana · {car}", weeklySetupsNone: "Esta semana no hay setups publicados para {car} en los circuitos del calendario. Catálogo completo:",
    enduranceTitle: "Próximos eventos de resistencia", enduranceNone: "No hay eventos de resistencia próximos en el calendario ahora mismo.", endurancePlanner: "Planificador de combustible y stints",
    linksTitle: "Enlaces de Muntrume", skinsTitle: "Skins", resourcesTitle: "Recursos", docsTitle: "Documentación", apiTitle: "API pública (0 lecturas a base de datos)",
    remSaved: "Recordatorio #{id} guardado: te escribo por DM {min} min antes de {when}.", remPast: "Esa hora ya ha pasado. Dame una fecha futura (AAAA-MM-DD HH:MM, en tu zona {tz}).",
    remBadDate: "No entiendo la fecha «{v}». Formato: AAAA-MM-DD HH:MM (tu zona {tz}).", remList: "Tus recordatorios", remNone: "No tienes recordatorios activos.",
    remDeleted: "Recordatorio #{id} borrado.", remMissing: "No encuentro el recordatorio #{id}.", remLimit: "Ya tienes {n} recordatorios activos; borra alguno antes de crear otro.",
    remAutoNone: "No hay un evento próximo para tu clase al que apuntarte.", remDm: "{hello} Aviso de tu ingeniero: {what} empieza {when} ({rel}). ¡Calienta neumáticos y revisa combustible!",
    remWhatEvent: "**{title}**", remWhatCustom: "tu carrera", remNote: "Nota: {note}", remOff: "Tienes los recordatorios desactivados en el perfil; los he activado para este aviso.",
    tipTitle: "Consejo del ingeniero · {topic}", askTitle: "Esto es lo que encuentro", askNone: "No encuentro nada claro sobre eso. Prueba con otras palabras o mira la documentación:",
    helpTitle: "Lo que puedo hacer por ti", helpIntro: "Te hablo en {lang} y uso tu perfil para filtrar todo.",
    siteDown: "Ahora mismo no puedo leer los datos de muntru.me. Te dejo el enlace directo mientras vuelve:", stale: "Datos de la última copia guardada (la web no responde ahora).",
    signoff: "Box, box: lo que necesites.", footer: ASSISTANT_NAME,
    aiRate: "Vas muy rápido con las preguntas: espera un rato y seguimos.", agendaTitle: "Tu agenda", agendaEmpty: "Tu agenda está vacía. Usa /agenda add.",
    agendaSaved: "Apuntado #{id}: **{title}** · {when}.", agendaRem: "Te aviso por DM {min} min antes.", agendaRemoved: "Entrada #{id} quitada (y su aviso).",
    agendaLimit: "Tu agenda ya tiene {n} entradas; quita alguna antes.", agendaIcs: "Aquí tienes tu agenda ({n} entradas) en .ics para tu calendario.",
    agendaNeedTime: "Para una serie semanal dime también la hora: opción cuando (AAAA-MM-DD HH:MM, zona {tz}).", agendaHow: "Elige una carrera (opción carrera) o una fecha (opción cuando, AAAA-MM-DD HH:MM, zona {tz}).",
    agendaNoAi: "Para entender frases necesito la IA configurada. Mientras, usa carrera o cuando (AAAA-MM-DD HH:MM, zona {tz}).", agendaNlFail: "No he sacado una fecha clara. Prueba con «el jueves a las 21:00» o usa cuando (zona {tz}).",
    agendaConfirm: "¿Te apunto a **{title}** el {when} ({local}) con aviso {min} min antes?", btnConfirm: "Apuntar", btnCancel: "Cancelar", agendaExpired: "Esa propuesta ha caducado o no es tuya.", agendaCancelled: "Cancelado, no apunto nada.",
    guildEvTitle: "Evento del servidor", guildEvOff: "Los eventos del servidor están desactivados (ASSISTANT_GUILD_EVENTS).", guildEvStaff: "Solo el staff puede crear eventos del servidor.",
    guildEvOk: "Evento creado: **{title}** · {when}.", guildEvFail: "Discord no ha aceptado el evento (HTTP {status}). Revisa el permiso Gestionar eventos.",
  },
  en: {
    hello: ["Hi, {name}!", "How's it going, {name}?", "Your engineer here, {name}.", "Radio check, {name}: loud and clear."],
    noProfile: "I don't have your profile yet. Use /profile set to tell me your class, car and timezone and I'll tailor everything.",
    profileTitle: "Your driver profile",
    profileSaved: "Profile updated. It's on the pit wall board.",
    profileDeleted: "Profile and reminders deleted. If you come back, we start fresh.",
    profileNothing: "You didn't give me any changes. Try /profile set class:GT3 timezone:Europe/Madrid.",
    badTz: "I don't recognise the timezone \"{tz}\". Use a name like Europe/Madrid or America/New_York.",
    fClass: "Class", fCar: "Favourite car", fLang: "Language", fTz: "Timezone", fRem: "Reminders", yes: "Yes", no: "No", unset: "Not set",
    weekTitle: "Week {week} · {season}", weekUpcoming: "The season starts {when}. Here's week 1 in advance.",
    weekFor: "{cls} series this week", weekAll: "Featured series this week", weekNone: "I don't see {cls} series this week. Try another class with the class option.",
    weekEnds: "The week closes {when}.", moreSeries: "…and {n} more on the calendar.",
    nextTitle: "Next race", nextEvent: "Special event: **{title}** ({type}) · {when} · {rel}", nextLocal: "Your time ({tz}): {local}",
    nextWeek: "Official {cls} series: this week you race at {tracks}.", nextNone: "No upcoming special events for your class. Check the calendar.",
    setupTitle: "Setup · {car} · {track}", setupFound: "Here it is, ready to load in the garage.", setupNotFound: "I can't find that exact setup. Closest matches:",
    setupNone: "No setups published for that combination yet.", setupNeedCar: "Tell me the car (car option) or save it in your profile with /profile set car.",
    weeklySetupsTitle: "This week's setups · {car}", weeklySetupsNone: "No setups published for {car} on this week's tracks. Full catalogue:",
    enduranceTitle: "Upcoming endurance events", enduranceNone: "No upcoming endurance events on the calendar right now.", endurancePlanner: "Fuel and stint planner",
    linksTitle: "Muntrume links", skinsTitle: "Skins", resourcesTitle: "Resources", docsTitle: "Documentation", apiTitle: "Public API (0 database reads)",
    remSaved: "Reminder #{id} saved: I'll DM you {min} min before {when}.", remPast: "That time has already passed. Give me a future date (YYYY-MM-DD HH:MM, in your {tz} zone).",
    remBadDate: "I can't read the date \"{v}\". Format: YYYY-MM-DD HH:MM (your {tz} zone).", remList: "Your reminders", remNone: "You have no active reminders.",
    remDeleted: "Reminder #{id} deleted.", remMissing: "I can't find reminder #{id}.", remLimit: "You already have {n} active reminders; delete one first.",
    remAutoNone: "There's no upcoming event for your class to remind you about.", remDm: "{hello} Engineer's call: {what} starts {when} ({rel}). Warm up the tyres and check your fuel!",
    remWhatEvent: "**{title}**", remWhatCustom: "your race", remNote: "Note: {note}", remOff: "Reminders were off in your profile; I switched them on for this one.",
    tipTitle: "Engineer's tip · {topic}", askTitle: "Here's what I found", askNone: "I can't find anything clear about that. Try other words or check the docs:",
    helpTitle: "What I can do for you", helpIntro: "I talk to you in {lang} and use your profile to filter everything.",
    siteDown: "I can't read muntru.me data right now. Here's the direct link while it comes back:", stale: "Data from the last saved copy (the site isn't answering right now).",
    signoff: "Box, box: whatever you need.", footer: ASSISTANT_NAME,
    aiRate: "You're asking fast: give it a little while and we'll carry on.", agendaTitle: "Your agenda", agendaEmpty: "Your agenda is empty. Use /agenda add.",
    agendaSaved: "Added #{id}: **{title}** · {when}.", agendaRem: "I'll DM you {min} min before.", agendaRemoved: "Entry #{id} removed (and its reminder).",
    agendaLimit: "Your agenda already has {n} entries; remove one first.", agendaIcs: "Here's your agenda ({n} entries) as .ics for your calendar.",
    agendaNeedTime: "For a weekly series also give me the time: when option (YYYY-MM-DD HH:MM, {tz} zone).", agendaHow: "Pick a race (race option) or a date (when option, YYYY-MM-DD HH:MM, {tz} zone).",
    agendaNoAi: "To understand sentences I need the AI configured. Meanwhile use race or when (YYYY-MM-DD HH:MM, {tz} zone).", agendaNlFail: "I couldn't get a clear date. Try \"Thursday at 21:00\" or use when ({tz} zone).",
    agendaConfirm: "Add **{title}** on {when} ({local}) with a reminder {min} min before?", btnConfirm: "Add it", btnCancel: "Cancel", agendaExpired: "That proposal expired or isn't yours.", agendaCancelled: "Cancelled, nothing added.",
    guildEvTitle: "Server event", guildEvOff: "Server events are turned off (ASSISTANT_GUILD_EVENTS).", guildEvStaff: "Only staff can create server events.",
    guildEvOk: "Event created: **{title}** · {when}.", guildEvFail: "Discord didn't accept the event (HTTP {status}). Check the Manage Events permission.",
  },
};
export function tr(lang, key, vars = {}) {
  const table = TEXTS[lang] || TEXTS.es;
  let raw = table[key] ?? TEXTS.es[key] ?? key;
  if (Array.isArray(raw)) raw = raw[Math.abs(Number(vars.__pick || 0)) % raw.length];
  return String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ""));
}

// ---------------------------------------------------------------- small helpers
export function cleanText(raw, max = 64) {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, " ")
    .replace(/@(everyone|here)/gi, "[redacted]")
    .replace(/<[@#][!&]?\d+>/g, "[mention]")
    .replace(/[\x60*_~>|\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
export function displayName(interaction) {
  const m = interaction?.member;
  const u = m?.user || interaction?.user || {};
  return cleanText(m?.nick || u.global_name || u.username || "piloto", 32) || "piloto";
}
const userIdOf = (i) => String(i?.member?.user?.id || i?.user?.id || "");
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const hashStr = (s) => { let h = 5381; for (const ch of String(s)) h = ((h << 5) + h + ch.charCodeAt(0)) | 0; return Math.abs(h); };

export function resolveLang(interaction, prefs, env = {}) {
  if (prefs && (prefs.lang === "es" || prefs.lang === "en")) return prefs.lang;
  const loc = String(interaction?.locale || env.ONBOARDING_LANG || "es").toLowerCase();
  return loc.startsWith("en") ? "en" : "es";
}
export function isValidTimeZone(tz) {
  if (!tz || typeof tz !== "string" || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
function tzOffsetMs(utcMs, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(utcMs)).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}
/** "2026-12-20 19:30" in tz -> UTC ms, or null. */
export function parseLocalDateTime(text, tz = "Europe/Madrid") {
  const m = String(text || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m || !isValidTimeZone(tz)) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let utc = guess - tzOffsetMs(guess, tz);
  utc = guess - tzOffsetMs(utc, tz);
  return utc;
}
export function formatInTz(utcMs, tz, lang) {
  const zone = isValidTimeZone(tz) ? tz : "Europe/Madrid";
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", { timeZone: zone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(utcMs));
}
export const discordTs = (utcMs, style = "F") => "<t:" + Math.floor(utcMs / 1000) + ":" + style + ">";

// ---------------------------------------------------------------- site links (single source: src/lib/site-links.ts)
export function loadSiteLinks(file = path.join(ROOT, "src/lib/site-links.ts")) {
  const out = { ROUTES: {}, EXTERNAL: {} };
  try {
    const src = readFileSync(file, "utf8");
    for (const name of ["ROUTES", "EXTERNAL"]) {
      const m = src.match(new RegExp("export const " + name + " = \\{([\\s\\S]*?)\\n\\}"));
      if (!m) continue;
      for (const kv of m[1].matchAll(/^\s*([A-Za-z0-9_]+):\s*"([^"]+)"/gm)) out[name][kv[1]] = kv[2];
    }
  } catch {}
  const fallback = { home: "/", calendar: "/calendar/", setups: "/setups/", endurance: "/endurance/", skins: "/skins/", recursos: "/recursos/", docs: "/docs/", api: "/api/", discord: "/discord/", join: "/join/", calendarSpecialEvents: "/calendar/special-events/" };
  for (const [k, v] of Object.entries(fallback)) if (!out.ROUTES[k]) out.ROUTES[k] = v;
  return out;
}

// ---------------------------------------------------------------- stores
export function createMemoryStore(initial) {
  const data = initial || { users: {}, reminders: [], agenda: [], seq: 0 };
  return {
    data,
    getUser: (id) => data.users[id] || null,
    setUser: (id, prefs) => { data.users[id] = { ...(data.users[id] || {}), ...prefs, updatedAt: new Date().toISOString() }; return data.users[id]; },
    deleteUser: (id) => { delete data.users[id]; data.reminders = data.reminders.filter((r) => r.userId !== id); data.agenda = (data.agenda || []).filter((a) => a.userId !== id); },
    listReminders: (id) => data.reminders.filter((r) => r.userId === id),
    addReminder: (r) => { const rem = { ...r, id: ++data.seq }; data.reminders.push(rem); return rem; },
    removeReminder: (id, remId) => { const n = data.reminders.length; data.reminders = data.reminders.filter((r) => !(r.userId === id && r.id === remId)); return data.reminders.length !== n; },
    allReminders: () => data.reminders.slice(),
    listAgenda: (id) => (data.agenda || []).filter((a) => a.userId === id),
    addAgenda: (a) => { data.agenda = data.agenda || []; const e = { ...a, id: ++data.seq }; data.agenda.push(e); return e; },
    removeAgenda: (id, aId) => { data.agenda = data.agenda || []; const n = data.agenda.length; data.agenda = data.agenda.filter((a) => !(a.userId === id && a.id === aId)); data.reminders = data.reminders.filter((r) => !(r.userId === id && r.agendaId === aId)); return data.agenda.length !== n; },
    save() {},
  };
}
/** JSON file store (atomic write). File: <dir>/assistant-store.json */
export function createFileStore(dir) {
  const file = path.join(dir, "assistant-store.json");
  let initial;
  try { initial = JSON.parse(readFileSync(file, "utf8")); } catch {}
  if (!initial || typeof initial !== "object" || !initial.users) initial = { users: {}, reminders: [], seq: 0 };
  const mem = createMemoryStore(initial);
  const save = () => {
    mkdirSync(dir, { recursive: true });
    const tmp = file + ".tmp";
    writeFileSync(tmp, JSON.stringify(mem.data, null, 1));
    renameSync(tmp, file);
  };
  const wrap = (fn) => (...a) => { const r = fn(...a); save(); return r; };
  return { ...mem, file, setUser: wrap(mem.setUser), deleteUser: wrap(mem.deleteUser), addReminder: wrap(mem.addReminder), removeReminder: wrap(mem.removeReminder), addAgenda: wrap(mem.addAgenda), removeAgenda: wrap(mem.removeAgenda), save };
}

// ---------------------------------------------------------------- site data (static JSON, cached)
export class SiteDownError extends Error {}
export function createSiteData({ origin = "https://muntru.me", fetchImpl = globalThis.fetch, ttlMs = 900000, cacheDir = null, now = () => Date.now(), timeoutMs = 2500 } = {}) {
  const mem = new Map();
  const base = String(origin).replace(/\/+$/, "");
  const diskFile = (p) => cacheDir && path.join(cacheDir, "cache", p.replace(/[^a-z0-9]+/gi, "_") + ".json");
  async function get(p, { text = false } = {}) {
    const hit = mem.get(p);
    if (hit && now() - hit.at < ttlMs) return { data: hit.data, stale: false };
    try {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
      const res = await fetchImpl(base + p, { headers: { Accept: text ? "text/plain" : "application/json" }, signal: ctrl?.signal });
      if (timer) clearTimeout(timer);
      if (!res || !res.ok) throw new Error("HTTP " + (res && res.status));
      const data = text ? await res.text() : await res.json();
      mem.set(p, { at: now(), data });
      const f = diskFile(p);
      if (f) { try { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify({ data })); } catch {} }
      return { data, stale: false };
    } catch (e) {
      if (hit) return { data: hit.data, stale: true };
      const f = diskFile(p);
      if (f && existsSync(f)) { try { return { data: JSON.parse(readFileSync(f, "utf8")).data, stale: true }; } catch {} }
      throw new SiteDownError(p);
    }
  }
  async function schedule() {
    const cal = await get("/api/calendar/index.json");
    const active = (cal.data.seasons || []).find((s) => s.role === "active") || (cal.data.seasons || [])[0];
    if (!active || !active.file) throw new SiteDownError("schedule");
    const sch = await get(active.file);
    return { calendar: cal.data, season: active, schedule: sch.data, stale: cal.stale || sch.stale };
  }
  return { get, schedule, origin: base, peek: (p) => mem.get(p)?.data };
}

// ---------------------------------------------------------------- calendar logic
const CLASS_RX = {
  GT3: /\bGT3\b/i,
  GT4: /\bGT4\b/i,
  LMP2: /\bLMP2\b|\bP217\b/i,
  GTP: /\bGTP\b(?! ZX-T)|\bLMDh\b|Hybrid V8|\b963\b|\b499P\b|V-Series\.R|ARX-06|Valkyrie/i,
};
export function seriesMatchesClass(series, cls) {
  if (!cls) return true;
  if (cls === "Formula") return /FORMULA/i.test(series.category || "");
  const rx = CLASS_RX[cls];
  return !!rx && rx.test(series.name + " " + (series.cars || []).join(" "));
}
export function weekIndexFor(schedule, nowMs) {
  const start = Date.parse((schedule.season_start || "") + "T00:00:00Z");
  if (!Number.isFinite(start)) return { index: 0, upcoming: false, startMs: NaN };
  if (nowMs < start) return { index: 0, upcoming: true, startMs: start };
  const idx = Math.min(11, Math.floor((nowMs - start) / (7 * DAY)));
  return { index: idx, upcoming: false, startMs: start };
}
export function weekView(schedule, nowMs, cls, weekNum) {
  const w = weekIndexFor(schedule, nowMs);
  const index = weekNum ? Math.max(0, Math.min(11, weekNum - 1)) : w.index;
  const rows = [];
  for (const s of schedule.series || []) {
    if (!seriesMatchesClass(s, cls)) continue;
    const wk = (s.weeks || [])[index];
    if (!wk) continue;
    rows.push({ series: s.name.replace(/ - \d{4} Season \d+$/i, ""), track: wk.track_name + (wk.config && !/^\s*$/.test(wk.config) ? " · " + wk.config : ""), trackName: wk.track_name, duration: wk.duration || "", featured: !!s.featured, cars: s.cars || [] });
  }
  rows.sort((a, b) => Number(b.featured) - Number(a.featured) || a.series.localeCompare(b.series));
  const startMs = w.startMs + index * 7 * DAY;
  return { week: index + 1, upcoming: w.upcoming && !weekNum, startMs, endMs: startMs + 7 * DAY, rows };
}
function eventMatchesClass(ev, cls) {
  const d = String(ev.discipline || "");
  if (!cls) return /road|formula|endurance/i.test(d);
  if (cls === "Formula") return /formula/i.test(d);
  return /road|endurance/i.test(d) && !/dirt/i.test(d);
}
export function upcomingEvents(calendar, nowMs, { cls, enduranceOnly = false, limit = 5 } = {}) {
  return ((calendar.specialEvents && calendar.specialEvents.items) || [])
    .map((e) => ({ ...e, startMs: Date.parse(e.startUtc), endMs: Date.parse(e.endUtc) }))
    .filter((e) => Number.isFinite(e.startMs) && (e.endMs || e.startMs) > nowMs)
    .filter((e) => (enduranceOnly ? /endurance|team/i.test(e.discipline + " " + e.type) || /\b(6|8|10|12|24)\s*(h|hours|horas)\b/i.test(e.title) : eventMatchesClass(e, cls)))
    .sort((a, b) => a.startMs - b.startMs)
    .slice(0, limit);
}

// ---------------------------------------------------------------- setups logic
export function setupCars(items) {
  const m = new Map();
  for (const it of items || []) if (!m.has(it.carSlug)) m.set(it.carSlug, { slug: it.carSlug, name: it.car, cls: it.carClass });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
export function findCar(items, query) {
  const q = norm(query);
  if (!q) return null;
  const cars = setupCars(items);
  return cars.find((c) => c.slug === query) || cars.find((c) => norm(c.name) === q) || cars.find((c) => norm(c.name).includes(q) || norm(c.slug).includes(q.replace(/ /g, "-"))) || null;
}
function scoreMatch(text, q) {
  const a = norm(text), b = norm(q);
  if (!b) return 1;
  if (a === b) return 100;
  if (a.startsWith(b)) return 60;
  if (a.includes(b)) return 40;
  const words = b.split(" ").filter(Boolean);
  return words.every((w) => a.includes(w)) ? 20 : 0;
}
export function autocompleteChoices(list, query, limit = 25) {
  return list.map((x) => ({ ...x, s: scoreMatch(x.name, query) })).filter((x) => x.s > 0).map((x) => ({ ...x, s: x.s + (x.boost || 0) })).sort((a, b) => b.s - a.s || a.name.localeCompare(b.name)).slice(0, limit).map((x) => ({ name: x.name.slice(0, 100), value: String(x.value).slice(0, 100) }));
}
const sameTrack = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

// ---------------------------------------------------------------- ICS export
const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsEsc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
export function buildIcs(entries, nowMs = Date.now()) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Muntrume Motorsport//Muntrume Assistant//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Muntrume"];
  for (const e of entries) {
    lines.push("BEGIN:VEVENT", "UID:mmt-" + e.userId + "-" + e.id + "@muntru.me", "DTSTAMP:" + icsDate(nowMs), "DTSTART:" + icsDate(e.startMs), "DTEND:" + icsDate(e.endMs || e.startMs + 3600000), "SUMMARY:" + icsEsc(e.title));
    if (e.url) lines.push("URL:" + e.url);
    if (e.note) lines.push("DESCRIPTION:" + icsEsc(e.note));
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEsc(e.title), "TRIGGER:-PT" + (e.leadMin > 0 ? e.leadMin : 30) + "M", "END:VALARM", "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- knowledge (tips + FAQ)
export function loadKnowledge(file = path.join(ROOT, "discord-bot/knowledge.json")) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return { topics: {}, faq: [] }; }
}
export function searchKnowledge({ knowledge, question, lang, pages = [], llms = "" }) {
  const words = norm(question).split(" ").filter((w) => w.length > 2);
  if (!words.length) return [];
  const score = (text) => { const t = norm(text); return words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0); };
  const hits = [];
  for (const f of knowledge.faq || []) {
    const s = score((f.keywords || []).join(" ") + " " + (f.q?.es || "") + " " + (f.q?.en || ""));
    if (s) hits.push({ s: s + 1, title: f.q?.[lang] || f.q?.es, text: f.a?.[lang] || f.a?.es, url: f.url || "" });
  }
  for (const p of pages) {
    const s = score((p.title?.es || "") + " " + (p.title?.en || "") + " " + (p.description?.es || "") + " " + (p.description?.en || ""));
    if (s) hits.push({ s, title: p.title?.[lang] || p.title?.es, text: p.description?.[lang] || p.description?.es || "", url: p.path || "" });
  }
  for (const line of String(llms).split("\n")) {
    const m = line.match(/^-\s*\[([^\]]+)\]\(([^)]+)\)\s*:?\s*(.*)$/);
    if (!m) continue;
    const s = score(m[1] + " " + m[3]);
    if (s) hits.push({ s, title: m[1], text: m[3], url: m[2] });
  }
  const seen = new Set();
  return hits.sort((a, b) => b.s - a.s).filter((h) => { const k = h.url || h.title; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
}

// ---------------------------------------------------------------- command definitions
const L = (es, en) => ({ name: es, name_localizations: en ? { "en-US": en, "en-GB": en } : undefined });
const D = (es, en) => ({ description: es, description_localizations: { "en-US": en, "en-GB": en } });
const opt = (type, es, en, des, den, extra = {}) => ({ type, ...L(es, en), ...D(des, den), ...extra });
const CLASS_CHOICES = CLASSES.map((c) => ({ name: c, value: c }));
const TOPICS = ["combustible", "neumaticos", "setup", "circuito", "carrera", "resistencia", "lluvia"];
const TOPIC_NAMES = { combustible: ["Combustible", "Fuel"], neumaticos: ["Neumáticos", "Tyres"], setup: ["Setup básico", "Setup basics"], circuito: ["Circuitos", "Track tips"], carrera: ["Carrera", "Racecraft"], resistencia: ["Resistencia", "Endurance"], lluvia: ["Lluvia", "Wet races"] };

export const ASSISTANT_COMMANDS = [
  { type: 1, ...L("perfil", "profile"), ...D("Tu perfil de piloto: clase, coche, idioma, zona horaria", "Your driver profile: class, car, language, timezone"), options: [
    opt(1, "ver", "view", "Ver tu perfil", "View your profile"),
    opt(1, "set", "set", "Guardar preferencias", "Save preferences", { options: [
      opt(3, "clase", "class", "Clase preferida", "Preferred class", { choices: CLASS_CHOICES }),
      opt(3, "coche", "car", "Coche favorito", "Favourite car", { autocomplete: true, max_length: 80 }),
      opt(3, "idioma", "language", "Idioma de las respuestas", "Reply language", { choices: [{ name: "Español", value: "es" }, { name: "English", value: "en" }] }),
      opt(3, "zona_horaria", "timezone", "Zona horaria (ej. Europe/Madrid)", "Timezone (e.g. Europe/Madrid)", { autocomplete: true, max_length: 64 }),
      opt(5, "recordatorios", "reminders", "Recibir recordatorios por DM", "Get DM reminders"),
    ] }),
    opt(1, "borrar", "delete", "Borrar tu perfil y recordatorios", "Delete your profile and reminders"),
  ] },
  { type: 1, ...L("semana", "week"), ...D("Series y circuitos de esta semana para tu clase", "This week's series and tracks for your class"), options: [opt(3, "clase", "class", "Otra clase", "Another class", { choices: CLASS_CHOICES })] },
  { type: 1, ...L("calendario", "calendar"), ...D("Calendario de una semana concreta", "Calendar for a given week"), options: [
    opt(4, "semana", "week", "Número de semana (1-12)", "Week number (1-12)", { min_value: 1, max_value: 12 }),
    opt(3, "clase", "class", "Clase", "Class", { choices: CLASS_CHOICES }),
  ] },
  { type: 1, ...L("proxima-carrera", "next-race"), ...D("Tu próxima carrera, en tu hora", "Your next race, in your time") },
  { type: 1, ...L("setup", "setup"), ...D("Enlace al setup de un coche y circuito", "Link to a setup for a car and track"), options: [
    opt(3, "coche", "car", "Coche", "Car", { autocomplete: true, max_length: 80 }),
    opt(3, "circuito", "track", "Circuito", "Track", { autocomplete: true, max_length: 100 }),
  ] },
  { type: 1, ...L("setups-semana", "weekly-setups"), ...D("Setups de esta semana para tu coche", "This week's setups for your car"), options: [opt(3, "coche", "car", "Coche (si no, el de tu perfil)", "Car (defaults to your profile)", { autocomplete: true, max_length: 80 })] },
  { type: 1, ...L("endurance", "endurance"), ...D("Próximos eventos de resistencia", "Upcoming endurance events") },
  { type: 1, ...L("skins", "skins"), ...D("Enlaces a skins y al estudio", "Links to skins and the studio") },
  { type: 1, ...L("recursos", "resources"), ...D("Directorio de recursos del equipo", "Team resources directory") },
  { type: 1, ...L("docs", "docs"), ...D("Documentación y guías", "Documentation and guides") },
  { type: 1, ...L("api", "api"), ...D("API pública de muntru.me", "muntru.me public API") },
  { type: 1, ...L("enlaces", "links"), ...D("Todos los enlaces útiles", "All useful links") },
  { type: 1, ...L("recordatorio", "reminder"), ...D("Recordatorios por DM antes de tu carrera", "DM reminders before your race"), options: [
    opt(1, "crear", "create", "Crear un recordatorio", "Create a reminder", { options: [
      opt(3, "cuando", "when", "Fecha y hora: AAAA-MM-DD HH:MM (tu zona)", "Date and time: YYYY-MM-DD HH:MM (your zone)", { required: true, max_length: 16 }),
      opt(4, "minutos", "minutes", "Minutos de antelación (5-180)", "Minutes before (5-180)", { min_value: 5, max_value: 180 }),
      opt(3, "nota", "note", "Nota (serie, servidor…)", "Note (series, server…)", { max_length: 80 }),
    ] }),
    opt(1, "auto", "auto", "Avisarme del próximo evento de mi clase", "Remind me of my class's next event", { options: [opt(4, "minutos", "minutes", "Minutos de antelación (5-180)", "Minutes before (5-180)", { min_value: 5, max_value: 180 })] }),
    opt(1, "lista", "list", "Ver tus recordatorios", "List your reminders"),
    opt(1, "borrar", "delete", "Borrar un recordatorio", "Delete a reminder", { options: [opt(4, "id", "id", "Número del recordatorio", "Reminder number", { required: true, min_value: 1 })] }),
  ] },
  { type: 1, ...L("consejo", "tip"), ...D("Un consejo del ingeniero", "An engineer's tip"), options: [
    opt(3, "tema", "topic", "Tema", "Topic", { required: true, choices: TOPICS.map((k) => ({ name: TOPIC_NAMES[k][0], name_localizations: { "en-US": TOPIC_NAMES[k][1], "en-GB": TOPIC_NAMES[k][1] }, value: k })) }),
  ] },
  { type: 1, ...L("pregunta", "ask"), ...D("Busca en la documentación y preguntas frecuentes", "Search the docs and FAQ"), options: [opt(3, "texto", "text", "Tu pregunta", "Your question", { required: true, max_length: 200 })] },
  { type: 1, ...L("agenda", "agenda"), ...D("Tu agenda de carreras con avisos y exportación .ics", "Your race agenda with reminders and .ics export"), options: [
    opt(1, "add", "add", "Apuntar una carrera", "Add a race", { options: [
      opt(3, "carrera", "race", "Evento o serie de la semana", "Event or series this week", { autocomplete: true, max_length: 100 }),
      opt(3, "cuando", "when", "Fecha y hora: AAAA-MM-DD HH:MM (tu zona)", "Date and time: YYYY-MM-DD HH:MM (your zone)", { max_length: 16 }),
      opt(3, "titulo", "title", "Título (si es una carrera propia)", "Title (for a custom race)", { max_length: 90 }),
      opt(3, "texto", "text", "Dímelo con tus palabras (requiere IA)", "Say it in your own words (needs AI)", { max_length: 200 }),
      opt(4, "minutos", "minutes", "Aviso por DM X minutos antes (0 = sin aviso)", "DM reminder X minutes before (0 = none)", { min_value: 0, max_value: 180 }),
    ] }),
    opt(1, "ver", "view", "Ver tu agenda", "View your agenda"),
    opt(1, "quitar", "remove", "Quitar una entrada", "Remove an entry", { options: [opt(4, "id", "id", "Número de la entrada", "Entry number", { required: true, min_value: 1 })] }),
    opt(1, "exportar", "export", "Descargar tu agenda como .ics", "Download your agenda as .ics"),
  ] },
  { type: 1, ...L("evento-servidor", "server-event"), ...D("Staff: crear un evento del servidor para una carrera del equipo", "Staff: create a server event for a team race"), default_member_permissions: String(1n << 33n), dm_permission: false, options: [
    opt(3, "titulo", "title", "Título", "Title", { required: true, max_length: 100 }),
    opt(3, "cuando", "when", "Inicio: AAAA-MM-DD HH:MM (tu zona)", "Start: YYYY-MM-DD HH:MM (your zone)", { required: true, max_length: 16 }),
    opt(10, "horas", "hours", "Duración en horas", "Duration in hours", { min_value: 0.5, max_value: 30 }),
    opt(3, "lugar", "location", "Lugar o servidor", "Location or server", { max_length: 100 }),
    opt(3, "descripcion", "description", "Descripción", "Description", { max_length: 900 }),
  ] },
  { type: 1, ...L("ayuda", "help"), ...D("Todo lo que puede hacer el asistente", "Everything the assistant can do") },
];
for (const c of ASSISTANT_COMMANDS) for (const o of c.options || []) { if (!o.name_localizations) delete o.name_localizations; for (const p of o.options || []) if (!p.name_localizations) delete p.name_localizations; }
export const ASSISTANT_COMMAND_NAMES = ASSISTANT_COMMANDS.map((c) => c.name);

const HELP = [
  ["perfil", "profile", "set · ver · borrar", "set · view · delete"],
  ["semana", "week", "series de tu clase esta semana", "your class's series this week"],
  ["calendario", "calendar", "cualquier semana de la temporada", "any week of the season"],
  ["proxima-carrera", "next-race", "próximo evento en tu hora", "next event in your time"],
  ["setup", "setup", "setup por coche y circuito", "setup by car and track"],
  ["setups-semana", "weekly-setups", "setups de la semana para tu coche", "this week's setups for your car"],
  ["endurance", "endurance", "eventos de resistencia", "endurance events"],
  ["recordatorio", "reminder", "avisos por DM antes de correr", "DM reminders before racing"],
  ["consejo", "tip", "combustible, neumáticos, setup, lluvia…", "fuel, tyres, setup, rain…"],
  ["pregunta", "ask", "busca en docs y FAQ", "search docs and FAQ"],
  ["enlaces", "links", "skins · recursos · docs · api", "skins · resources · docs · api"],
  ["agenda", "agenda", "apunta carreras, avisos y .ics", "add races, reminders and .ics"],
  ["evento-servidor", "server-event", "staff: evento del servidor", "staff: server event"],
  ["alta", "alta", "pedir el alta en el equipo", "request to join the team"],
];

// ---------------------------------------------------------------- the assistant
function options(interaction) {
  let opts = interaction?.data?.options || [];
  let sub = null;
  if (opts[0] && (opts[0].type === 1 || opts[0].type === 2)) { sub = opts[0].name; opts = opts[0].options || []; }
  const get = (n) => { const o = opts.find((x) => x.name === n); return o ? o.value : undefined; };
  const focused = opts.find((x) => x.focused);
  return { sub, get, focused };
}
const TZ_SUGGEST = ["Europe/Madrid", "Europe/Lisbon", "Europe/London", "Europe/Paris", "Europe/Berlin", "Atlantic/Canary", "America/Mexico_City", "America/Bogota", "America/Argentina/Buenos_Aires", "America/Santiago", "America/Lima", "America/New_York", "America/Los_Angeles", "UTC"];

export function createAssistant({ env = {}, store = createMemoryStore(), site, knowledge, links, now = () => Date.now(), fetchImpl = globalThis.fetch } = {}) {
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  site = site || createSiteData({ origin, fetchImpl, ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000, cacheDir: env.ASSISTANT_DATA_DIR || null, now });
  knowledge = knowledge || loadKnowledge();
  links = links || loadSiteLinks();
  const R = links.ROUTES, X = links.EXTERNAL;
  const abs = (p) => (/^https?:/.test(p) ? p : origin + p);
  const maxRem = Number(env.ASSISTANT_MAX_REMINDERS) || 5;

  function ctx(interaction) {
    const userId = userIdOf(interaction);
    const prefs = store.getUser(userId) || {};
    const lang = resolveLang(interaction, prefs, env);
    const name = displayName(interaction);
    const tz = isValidTimeZone(prefs.tz) ? prefs.tz : "Europe/Madrid";
    const hello = tr(lang, "hello", { name, __pick: hashStr(userId + ":" + Math.floor(now() / DAY)) });
    return { userId, prefs, lang, name, tz, hello, t: (k, v) => tr(lang, k, v) };
  }
  const embed = (c, title, description, fields = [], extra = {}) => ({ embeds: [{ title, description: String(description || "").slice(0, 4000), color: COLOR, fields: fields.slice(0, 25), footer: { text: tr(c.lang, "footer") }, ...extra }], allowed_mentions: { parse: [] } });
  const reply = (payload, ephemeral = true) => ({ response: { type: 4, data: { ...payload, ...(ephemeral ? { flags: 64 } : {}) } } });
  const deferred = (interaction, build, ephemeral = true) => ({
    response: { type: 5, data: ephemeral ? { flags: 64 } : {} },
    after: async (api) => {
      const payload = await build();
      await api("PATCH", "/webhooks/" + env.DISCORD_APPLICATION_ID + "/" + interaction.token + "/messages/@original", payload);
    },
    build,
  });
  const siteDown = (c, url) => embed(c, ASSISTANT_NAME, c.hello + " " + c.t("siteDown") + "\n" + abs(url));
  const staleNote = (c, stale) => (stale ? "\n\n_" + c.t("stale") + "_" : "");

  // ---- profile
  function profileFields(c, p) {
    const v = (x) => x || c.t("unset");
    return [
      { name: c.t("fClass"), value: v(p.cls), inline: true }, { name: c.t("fCar"), value: v(p.car && p.carName ? p.carName : p.car), inline: true },
      { name: c.t("fLang"), value: p.lang ? (p.lang === "en" ? "English" : "Español") : c.t("unset"), inline: true },
      { name: c.t("fTz"), value: v(p.tz), inline: true }, { name: c.t("fRem"), value: p.reminders ? c.t("yes") : c.t("no"), inline: true },
    ];
  }
  async function cmdPerfil(interaction, c) {
    const { sub, get } = options(interaction);
    if (sub === "borrar") { store.deleteUser(c.userId); return reply(embed(c, c.t("profileTitle"), c.t("profileDeleted"))); }
    if (sub === "set") {
      const patch = {};
      const cls = get("clase"); if (cls && CLASSES.includes(cls)) patch.cls = cls;
      const lang = get("idioma"); if (lang === "es" || lang === "en") patch.lang = lang;
      const tz = get("zona_horaria");
      if (tz !== undefined) { if (!isValidTimeZone(tz)) return reply(embed(c, c.t("profileTitle"), c.t("badTz", { tz: cleanText(tz, 64) }))); patch.tz = tz; }
      const rem = get("recordatorios"); if (typeof rem === "boolean") patch.reminders = rem;
      const car = get("coche");
      if (car !== undefined) {
        let match = null;
        try { const s = await site.get("/api/setups/index.json"); match = findCar(s.data.items, car); } catch {}
        patch.car = match ? match.slug : cleanText(car, 80);
        patch.carName = match ? match.name : cleanText(car, 80);
      }
      if (!Object.keys(patch).length) return reply(embed(c, c.t("profileTitle"), c.t("profileNothing")));
      const saved = store.setUser(c.userId, patch);
      const c2 = ctx(interaction);
      return reply(embed(c2, c2.t("profileTitle"), c2.hello + " " + c2.t("profileSaved"), profileFields(c2, saved)));
    }
    if (!c.prefs || !Object.keys(c.prefs).length) return reply(embed(c, c.t("profileTitle"), c.hello + " " + c.t("noProfile")));
    return reply(embed(c, c.t("profileTitle"), c.hello + " " + c.t("signoff"), profileFields(c, c.prefs)));
  }

  // ---- calendar
  async function buildWeek(c, cls, weekNum) {
    let data;
    try { data = await site.schedule(); } catch { return siteDown(c, R.calendar); }
    const v = weekView(data.schedule, now(), cls, weekNum);
    const lines = v.rows.slice(0, 12).map((r) => "• **" + cleanText(r.series, 70) + "** · " + cleanText(r.track, 70) + (r.duration ? " · " + r.duration : ""));
    let desc = c.hello + " ";
    if (v.upcoming) desc += c.t("weekUpcoming", { when: discordTs(v.startMs, "D") }) + "\n";
    desc += "\n__" + (cls ? c.t("weekFor", { cls }) : c.t("weekAll")) + "__\n";
    desc += lines.length ? lines.join("\n") : c.t("weekNone", { cls });
    if (v.rows.length > 12) desc += "\n" + c.t("moreSeries", { n: v.rows.length - 12 });
    desc += "\n\n" + c.t("weekEnds", { when: discordTs(v.endMs, "F") }) + "\n" + abs(R.calendar);
    return embed(c, c.t("weekTitle", { week: v.week, season: data.season.season || data.schedule.season }), desc + staleNote(c, data.stale));
  }
  async function cmdSemana(interaction, c) {
    const { get } = options(interaction);
    const cls = get("clase") || c.prefs.cls || null;
    return deferred(interaction, () => buildWeek(c, cls, null));
  }
  async function cmdCalendario(interaction, c) {
    const { get } = options(interaction);
    return deferred(interaction, () => buildWeek(c, get("clase") || c.prefs.cls || null, Number(get("semana")) || null));
  }
  async function cmdProxima(interaction, c) {
    return deferred(interaction, async () => {
      let data;
      try { data = await site.schedule(); } catch { return siteDown(c, R.calendarSpecialEvents || R.calendar); }
      const cls = c.prefs.cls || null;
      const ev = upcomingEvents(data.calendar, now(), { cls, limit: 1 })[0];
      const v = weekView(data.schedule, now(), cls, null);
      let desc = c.hello + "\n\n";
      if (ev) {
        desc += c.t("nextEvent", { title: cleanText(ev.title, 80), type: cleanText(ev.type, 30), when: discordTs(ev.startMs, "F"), rel: discordTs(ev.startMs, "R") }) + "\n";
        desc += c.t("nextLocal", { tz: c.tz, local: formatInTz(ev.startMs, c.tz, c.lang) }) + "\n" + abs(ev.url || R.calendarSpecialEvents) + "\n\n";
      } else desc += c.t("nextNone") + "\n\n";
      if (cls && v.rows.length) desc += c.t("nextWeek", { cls, tracks: [...new Set(v.rows.map((r) => r.trackName))].slice(0, 4).join(", ") }) + "\n" + abs(R.calendar);
      return embed(c, c.t("nextTitle"), desc + staleNote(c, data.stale));
    });
  }

  // ---- setups
  async function cmdSetup(interaction, c) {
    const { get } = options(interaction);
    const carQ = get("coche") || c.prefs.car || "";
    const trackQ = get("circuito") || "";
    return deferred(interaction, async () => {
      let s;
      try { s = await site.get("/api/setups/index.json"); } catch { return siteDown(c, R.setups); }
      if (!carQ) return embed(c, ASSISTANT_NAME, c.hello + " " + c.t("setupNeedCar") + "\n" + abs(R.setups));
      const car = findCar(s.data.items, carQ);
      const forCar = car ? s.data.items.filter((i) => i.carSlug === car.slug) : [];
      if (!forCar.length) return embed(c, ASSISTANT_NAME, c.hello + " " + c.t("setupNone") + "\n" + abs(R.setups));
      const exact = trackQ ? forCar.find((i) => i.trackSlug === trackQ) || forCar.find((i) => norm(i.track) === norm(trackQ)) : null;
      if (exact) return embed(c, c.t("setupTitle", { car: exact.car, track: exact.track }), c.hello + " " + c.t("setupFound") + "\n" + abs(exact.url) + staleNote(c, s.stale), [], { url: abs(exact.url) });
      const near = trackQ ? forCar.map((i) => ({ i, sc: scoreMatch(i.track, trackQ) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).map((x) => x.i) : [];
      const list = (near.length ? near : forCar).slice(0, 8).map((i) => "• [" + i.track + "](" + abs(i.url) + ")").join("\n");
      return embed(c, car.name, c.hello + " " + (trackQ ? c.t("setupNotFound") : "") + "\n" + list + staleNote(c, s.stale));
    });
  }
  async function cmdSetupsSemana(interaction, c) {
    const { get } = options(interaction);
    const carQ = get("coche") || c.prefs.car || "";
    return deferred(interaction, async () => {
      let s, data;
      try { [s, data] = await Promise.all([site.get("/api/setups/index.json"), site.schedule()]); } catch { return siteDown(c, R.setups); }
      if (!carQ) return embed(c, ASSISTANT_NAME, c.hello + " " + c.t("setupNeedCar") + "\n" + abs(R.setups));
      const car = findCar(s.data.items, carQ);
      if (!car) return embed(c, ASSISTANT_NAME, c.hello + " " + c.t("setupNone") + "\n" + abs(R.setups));
      const tracks = [...new Set(weekView(data.schedule, now(), null, null).rows.map((r) => r.trackName))];
      const hits = s.data.items.filter((i) => i.carSlug === car.slug && tracks.some((t) => sameTrack(t, i.track)));
      const body = hits.length ? hits.slice(0, 10).map((i) => "• [" + i.track + "](" + abs(i.url) + ")").join("\n") : c.t("weeklySetupsNone", { car: car.name }) + "\n" + abs(R.setups);
      return embed(c, c.t("weeklySetupsTitle", { car: car.name }), c.hello + "\n\n" + body + staleNote(c, s.stale || data.stale));
    });
  }

  // ---- endurance + links
  async function cmdEndurance(interaction, c) {
    return deferred(interaction, async () => {
      let cal;
      try { cal = await site.get("/api/calendar/index.json"); } catch { return siteDown(c, R.endurance); }
      const evs = upcomingEvents(cal.data, now(), { enduranceOnly: true, limit: 5 });
      const body = evs.length ? evs.map((e) => "• **" + cleanText(e.title, 80) + "** · " + discordTs(e.startMs, "F") + " (" + discordTs(e.startMs, "R") + ") · " + formatInTz(e.startMs, c.tz, c.lang)).join("\n") : c.t("enduranceNone");
      return embed(c, c.t("enduranceTitle"), c.hello + "\n\n" + body + "\n\n" + c.t("endurancePlanner") + ": " + abs(R.endurance) + staleNote(c, cal.stale));
    });
  }
  const linkSets = {
    skins: ["skinsTitle", [["Skins", R.skins], ["Skins Studio", X.skinsStudio], ["Wallpapers", R.wallpapers]]],
    recursos: ["resourcesTitle", [["Recursos", R.recursos], ["Setups", R.setups], ["BoP", R.bop], ["Telemetry", R.telemetry], ["Overlay", R.overlay]]],
    docs: ["docsTitle", [["Docs", R.docs], ["Docs (EN)", "/docs/en/"], ["docs.muntru.me", X.docs], ["Developers", R.developers]]],
    api: ["apiTitle", [["API", R.api], ["/api/index.json", "/api/index.json"], ["/api/calendar/index.json", "/api/calendar/index.json"], ["/api/setups/index.json", "/api/setups/index.json"], ["api.muntru.me", X.api]]],
  };
  function linksEmbed(c, key) {
    const [title, list] = linkSets[key];
    return reply(embed(c, c.t(title), c.hello + "\n\n" + list.filter(([, u]) => u).map(([n, u]) => "• [" + n + "](" + abs(u) + ")").join("\n")), false);
  }
  function cmdEnlaces(interaction, c) {
    const all = [["Calendario / Calendar", R.calendar], ["Setups", R.setups], ["Endurance", R.endurance], ["Skins", R.skins], ["Recursos / Resources", R.recursos], ["Docs", R.docs], ["API", R.api], ["Discord", R.discord], ["Únete / Join", R.join], ["App", R.app]];
    return reply(embed(c, c.t("linksTitle"), c.hello + "\n\n" + all.filter(([, u]) => u).map(([n, u]) => "• [" + n + "](" + abs(u) + ")").join("\n")), false);
  }

  // ---- reminders
  function cmdRecordatorio(interaction, c) {
    const { sub, get } = options(interaction);
    const mine = store.listReminders(c.userId).filter((r) => !r.sent);
    if (sub === "lista") {
      const body = mine.length ? mine.map((r) => "#" + r.id + " · " + (r.title ? cleanText(r.title, 60) + " · " : "") + discordTs(r.atMs, "F") + " (−" + r.leadMin + " min)" + (r.note ? " · " + r.note : "")).join("\n") : c.t("remNone");
      return reply(embed(c, c.t("remList"), c.hello + "\n\n" + body));
    }
    if (sub === "borrar") {
      const id = Number(get("id"));
      return reply(embed(c, c.t("remList"), store.removeReminder(c.userId, id) ? c.t("remDeleted", { id }) : c.t("remMissing", { id })));
    }
    if (mine.length >= maxRem) return reply(embed(c, c.t("remList"), c.t("remLimit", { n: mine.length })));
    const leadMin = Math.max(5, Math.min(180, Number(get("minutos")) || 30));
    const create = (atMs, title, note) => {
      const extra = c.prefs.reminders ? "" : "\n" + c.t("remOff");
      if (!c.prefs.reminders) store.setUser(c.userId, { reminders: true });
      const r = store.addReminder({ userId: c.userId, atMs, leadMin, title: title || "", note: note || "", lang: c.lang, name: c.name, createdAt: new Date(now()).toISOString() });
      return reply(embed(c, c.t("remList"), c.hello + " " + c.t("remSaved", { id: r.id, min: leadMin, when: discordTs(atMs, "F") }) + extra));
    };
    if (sub === "auto") {
      return deferred(interaction, async () => {
        let cal;
        try { cal = await site.get("/api/calendar/index.json"); } catch { return siteDown(c, R.calendarSpecialEvents || R.calendar); }
        const ev = upcomingEvents(cal.data, now(), { cls: c.prefs.cls || null, limit: 5 }).find((e) => e.startMs - leadMin * 60000 > now());
        if (!ev) return embed(c, c.t("remList"), c.t("remAutoNone"));
        return create(ev.startMs, ev.title, "").response.data;
      });
    }
    const raw = String(get("cuando") || "");
    const atMs = parseLocalDateTime(raw, c.tz);
    if (atMs === null) return reply(embed(c, c.t("remList"), c.t("remBadDate", { v: cleanText(raw, 20), tz: c.tz })));
    if (atMs - leadMin * 60000 <= now()) return reply(embed(c, c.t("remList"), c.t("remPast", { tz: c.tz })));
    return create(atMs, "", cleanText(get("nota"), 80));
  }
  /** Sends due reminders by DM. Returns { sent, closed }. Safe to call every minute. */
  async function runDueReminders(api) {
    let sent = 0, closed = 0;
    for (const r of store.allReminders()) {
      if (r.sent || r.atMs - r.leadMin * 60000 > now()) continue;
      const prefs = store.getUser(r.userId) || {};
      store.removeReminder(r.userId, r.id);
      if (prefs.reminders === false || r.atMs < now() - 30 * 60000) continue;
      const lang = prefs.lang || r.lang || "es";
      const hello = tr(lang, "hello", { name: r.name || "piloto", __pick: hashStr(r.userId) });
      const what = r.title ? tr(lang, "remWhatEvent", { title: cleanText(r.title, 80) }) : tr(lang, "remWhatCustom");
      const content = tr(lang, "remDm", { hello, what, when: discordTs(r.atMs, "t"), rel: discordTs(r.atMs, "R") }) + (r.note ? "\n" + tr(lang, "remNote", { note: r.note }) : "");
      try {
        const ch = await api("POST", "/users/@me/channels", { recipient_id: r.userId });
        const msg = ch.ok && ch.data && ch.data.id ? await api("POST", "/channels/" + ch.data.id + "/messages", { content, allowed_mentions: { parse: [] } }) : ch;
        if (msg.ok) sent++; else closed++;
      } catch { closed++; }
    }
    return { sent, closed };
  }

  // ---- tips, ask, help
  function cmdConsejo(interaction, c) {
    const { get } = options(interaction);
    const topic = TOPICS.includes(get("tema")) ? get("tema") : "setup";
    const tips = (knowledge.topics && knowledge.topics[topic]) || [];
    const pool = tips.filter((t) => !t.classes || !c.prefs.cls || t.classes.includes(c.prefs.cls));
    const list = pool.length ? pool : tips;
    const pick = list.length ? list[hashStr(c.userId + topic + Math.floor(now() / 3600000)) % list.length] : null;
    const name = TOPIC_NAMES[topic][c.lang === "en" ? 1 : 0];
    const text = pick ? pick[c.lang] || pick.es : "";
    return reply(embed(c, c.t("tipTitle", { topic: name }), c.hello + "\n\n" + text + (pick && pick.url ? "\n" + abs(pick.url) : "")));
  }
  function cmdAyuda(interaction, c) {
    const en = c.lang === "en";
    const rows = HELP.map(([es, enName, des, den]) => "• **/" + (en ? enName : es) + "** · " + (en ? den : des)).join("\n");
    const intro = c.t("helpIntro", { lang: en ? "English" : "español" }) + (c.prefs.cls ? " · " + c.t("fClass") + ": " + c.prefs.cls : "") + (c.prefs.tz ? " · " + c.prefs.tz : "");
    return reply(embed(c, c.t("helpTitle"), c.hello + " " + intro + "\n\n" + rows + (Object.keys(c.prefs).length ? "" : "\n\n" + c.t("noProfile"))));
  }


  // ---- AI (optional, chat-completions-compatible endpoint; env only) + rate limit
  const aiOn = () => !!(env.ASSISTANT_AI_BASE_URL && env.ASSISTANT_AI_MODEL);
  const rate = new Map();
  function rateOk(userId) {
    const perHour = Number(env.ASSISTANT_AI_RATE_PER_HOUR) || 12;
    const list = (rate.get(userId) || []).filter((t) => now() - t < 3600000);
    if (list.length >= perHour) { rate.set(userId, list); return false; }
    list.push(now()); rate.set(userId, list); return true;
  }
  async function groundingContext(c, question) {
    const parts = [];
    try {
      const data = await site.schedule();
      const v = weekView(data.schedule, now(), c.prefs.cls || null, null);
      parts.push("This week (week " + v.week + ", ends " + new Date(v.endMs).toISOString().slice(0, 10) + "): " + v.rows.slice(0, 10).map((r) => r.series + " @ " + r.track).join("; "));
      parts.push("Upcoming special events: " + upcomingEvents(data.calendar, now(), { cls: c.prefs.cls || null, limit: 4 }).map((e) => e.title + " " + e.startUtc).join("; "));
      parts.push("Upcoming endurance: " + upcomingEvents(data.calendar, now(), { enduranceOnly: true, limit: 3 }).map((e) => e.title + " " + e.startUtc).join("; "));
    } catch {}
    try {
      const s = await site.get("/api/setups/index.json");
      const car = c.prefs.car ? findCar(s.data.items, c.prefs.car) : null;
      if (car) parts.push("Setups for " + car.name + ": " + s.data.items.filter((i) => i.carSlug === car.slug).slice(0, 15).map((i) => i.track + " " + abs(i.url)).join("; "));
    } catch {}
    const hits = searchKnowledge({ knowledge, question, lang: c.lang });
    if (hits.length) parts.push("Team FAQ: " + hits.map((h) => h.title + ": " + h.text + (h.url ? " " + abs(h.url) : "")).join(" | "));
    return parts.join("\n").slice(0, 6000);
  }
  function systemPrompt(c, context) {
    return [
      "You are " + ASSISTANT_NAME + ", the personal race engineer of the Muntrume Motorsport sim-racing team.",
      "Talk to the driver by name (" + c.name + "), friendly and concise, like a race engineer on the radio. Reply in " + (c.lang === "en" ? "English" : "Spanish") + ".",
      "Driver profile: class " + (c.prefs.cls || "unknown") + ", favourite car " + (c.prefs.carName || c.prefs.car || "unknown") + ", timezone " + c.tz + ".",
      "Only answer sim-racing topics (driving technique, setups, fuel, tyres, strategy, calendar, team tools). For anything else, politely decline in one sentence.",
      "Use the context below when relevant and include muntru.me links from it. Never invent schedules or links. Max 120 words. No company or product names other than the team's own.",
      "Context:\n" + context,
    ].join("\n");
  }
  /** Calls the configured chat endpoint. Returns text or null (disabled, error, empty). */
  async function chat(messages, maxTokens = 350) {
    if (!aiOn()) return null;
    try {
      const headers = { "Content-Type": "application/json" };
      if (env.ASSISTANT_AI_API_KEY) headers.Authorization = "Bearer " + env.ASSISTANT_AI_API_KEY;
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), Number(env.ASSISTANT_AI_TIMEOUT_MS) || 15000) : null;
      const res = await fetchImpl(String(env.ASSISTANT_AI_BASE_URL).replace(/\/+$/, "") + "/chat/completions", {
        method: "POST", headers, signal: ctrl?.signal,
        body: JSON.stringify({ model: env.ASSISTANT_AI_MODEL, messages, max_tokens: maxTokens, temperature: 0.4 }),
      });
      if (timer) clearTimeout(timer);
      if (!res || !res.ok) return null;
      const j = await res.json();
      const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      return typeof text === "string" && text.trim() ? text.trim() : null;
    } catch { return null; }
  }
  /** Free-form question: AI when configured (grounded + rate limited), else local knowledge search. Returns a message payload. */
  async function answer(c, rawQuestion) {
    const q = cleanText(rawQuestion, Number(env.ASSISTANT_AI_MAX_QUESTION) || 400);
    if (!q) return embed(c, c.t("askTitle"), c.hello + " " + c.t("askNone") + "\n" + abs(R.docs));
    if (aiOn()) {
      if (!rateOk(c.userId)) return embed(c, c.t("askTitle"), c.hello + " " + c.t("aiRate"));
      const ctxText = await groundingContext(c, q);
      const text = await chat([{ role: "system", content: systemPrompt(c, ctxText) }, { role: "user", content: q }]);
      if (text) return embed(c, c.t("askTitle"), text.slice(0, 1800));
    }
    let pages = [], llms = "";
    try { pages = (await site.get("/api/index.json")).data.pages || []; } catch {}
    try { llms = (await site.get("/llms.txt", { text: true })).data || ""; } catch {}
    const hits = searchKnowledge({ knowledge, question: q, lang: c.lang, pages, llms });
    if (!hits.length) return embed(c, c.t("askTitle"), c.hello + " " + c.t("askNone") + "\n" + abs(R.docs));
    return embed(c, c.t("askTitle"), c.hello + "\n\n" + hits.map((h) => "**" + cleanText(h.title, 90) + "**\n" + String(h.text || "").slice(0, 400) + (h.url ? "\n" + abs(h.url) : "")).join("\n\n"));
  }
  async function cmdPregunta(interaction, c) {
    const { get } = options(interaction);
    return deferred(interaction, () => answer(c, get("texto")));
  }

  // ---- agenda (personal race calendar) + ICS export
  const pending = new Map(); // natural-language proposals awaiting a button click (in memory, 10 min)
  async function agendaCandidates(c, q) {
    const out = [];
    try {
      const data = await site.schedule();
      for (const e of upcomingEvents(data.calendar, now(), { cls: c.prefs.cls || null, limit: 15 })) out.push({ name: e.title + " · " + e.dateLabel, value: "ev:" + e.id + ":" + e.year });
      const v = weekView(data.schedule, now(), c.prefs.cls || null, null);
      for (const r of v.rows.slice(0, 40)) out.push({ name: "S" + v.week + " · " + r.series + " · " + r.trackName, value: ("wk:" + v.week + ":" + r.series).slice(0, 100) });
    } catch {}
    return autocompleteChoices(out, q);
  }
  async function resolveAgendaRef(ref) {
    const data = await site.schedule();
    const m = String(ref || "").match(/^ev:(.+):(\d{4})$/);
    if (m) {
      const e = upcomingEvents(data.calendar, 0, { limit: 999, enduranceOnly: false, cls: null }).concat(upcomingEvents(data.calendar, 0, { limit: 999, enduranceOnly: true }))
        .find((x) => x.id === m[1] && String(x.year) === m[2]);
      if (e) return { title: e.title, startMs: e.startMs, endMs: e.endMs || e.startMs + 2 * 3600000, url: abs(e.url || R.calendarSpecialEvents) };
    }
    return null;
  }
  function addAgenda(c, entry, leadMin) {
    const list = store.listAgenda(c.userId);
    if (list.length >= (Number(env.ASSISTANT_MAX_AGENDA) || 30)) return { error: c.t("agendaLimit", { n: list.length }) };
    const a = store.addAgenda({ userId: c.userId, title: cleanText(entry.title, 90), startMs: entry.startMs, endMs: entry.endMs || entry.startMs + 3600000, url: entry.url || "", note: entry.note || "", leadMin: leadMin || 0 });
    let rem = null;
    if (leadMin && entry.startMs - leadMin * 60000 > now()) {
      if (!c.prefs.reminders) store.setUser(c.userId, { reminders: true });
      rem = store.addReminder({ userId: c.userId, atMs: entry.startMs, leadMin, title: a.title, note: "", lang: c.lang, name: c.name, agendaId: a.id, createdAt: new Date(now()).toISOString() });
    }
    return { a, rem };
  }
  function agendaSavedText(c, res) {
    return c.hello + " " + c.t("agendaSaved", { id: res.a.id, title: res.a.title, when: discordTs(res.a.startMs, "F") }) + (res.rem ? " " + c.t("agendaRem", { min: res.rem.leadMin }) : "");
  }
  async function cmdAgenda(interaction, c) {
    const { sub, get } = options(interaction);
    if (sub === "ver") {
      const list = store.listAgenda(c.userId).filter((a) => a.endMs > now()).sort((a, b) => a.startMs - b.startMs);
      const body = list.length ? list.slice(0, 20).map((a) => "#" + a.id + " · **" + a.title + "** · " + discordTs(a.startMs, "F") + " (" + discordTs(a.startMs, "R") + ")").join("\n") : c.t("agendaEmpty");
      return reply(embed(c, c.t("agendaTitle"), c.hello + "\n\n" + body));
    }
    if (sub === "quitar") {
      const id = Number(get("id"));
      const ok = store.removeAgenda(c.userId, id);
      return reply(embed(c, c.t("agendaTitle"), ok ? c.t("agendaRemoved", { id }) : c.t("remMissing", { id })));
    }
    if (sub === "exportar") {
      const list = store.listAgenda(c.userId);
      if (!list.length) return reply(embed(c, c.t("agendaTitle"), c.t("agendaEmpty")));
      const ics = buildIcs(list, now());
      return deferred(interaction, async () => ({ ...embed(c, c.t("agendaTitle"), c.hello + " " + c.t("agendaIcs", { n: list.length })), files: [{ name: "muntrume-agenda.ics", type: "text/calendar", content: ics }] }));
    }
    // add
    const leadMin = get("minutos") === undefined ? 30 : Math.max(0, Math.min(180, Number(get("minutos")) || 0));
    const ref = get("carrera");
    const when = get("cuando");
    const text = get("texto");
    if (text && !ref && !when) return deferred(interaction, () => proposeFromText(c, text, leadMin));
    return deferred(interaction, async () => {
      let entry = null;
      if (ref) {
        try { entry = await resolveAgendaRef(ref); } catch { return siteDown(c, R.calendar); }
        if (!entry && String(ref).startsWith("wk:") && when) entry = { title: String(ref).split(":").slice(2).join(":"), startMs: parseLocalDateTime(when, c.tz) };
        if (!entry && String(ref).startsWith("wk:")) return embed(c, c.t("agendaTitle"), c.t("agendaNeedTime", { tz: c.tz }));
      } else if (when) {
        const at = parseLocalDateTime(when, c.tz);
        if (at !== null) entry = { title: cleanText(get("titulo"), 90) || c.t("remWhatCustom"), startMs: at };
        else return embed(c, c.t("agendaTitle"), c.t("remBadDate", { v: cleanText(when, 20), tz: c.tz }));
      }
      if (!entry || !Number.isFinite(entry.startMs)) return embed(c, c.t("agendaTitle"), c.t("agendaHow", { tz: c.tz }));
      if (entry.startMs <= now()) return embed(c, c.t("agendaTitle"), c.t("remPast", { tz: c.tz }));
      const res = addAgenda(c, entry, leadMin);
      if (res.error) return embed(c, c.t("agendaTitle"), res.error);
      return embed(c, c.t("agendaTitle"), agendaSavedText(c, res));
    });
  }
  /** Natural language -> proposal with Confirm/Cancel buttons (AI path only). */
  async function proposeFromText(c, text, leadMin = 30) {
    if (!aiOn()) return embed(c, c.t("agendaTitle"), c.t("agendaNoAi", { tz: c.tz }));
    if (!rateOk(c.userId)) return embed(c, c.t("agendaTitle"), c.t("aiRate"));
    const nowLocal = formatInTz(now(), c.tz, "en") + " (" + c.tz + "), ISO " + new Date(now()).toISOString();
    const raw = await chat([
      { role: "system", content: "Extract a race to schedule. Reply ONLY with JSON {\"title\":string,\"local\":\"YYYY-MM-DD HH:MM\",\"minutes\":number|null} in the driver's timezone " + c.tz + ". Now: " + nowLocal + ". Resolve relative days (e.g. Thursday = next Thursday). Context:\n" + (await groundingContext(c, text)) },
      { role: "user", content: cleanText(text, 300) },
    ], 120);
    let j = null;
    try { j = JSON.parse(String(raw || "").replace(/^[^{]*/, "").replace(/[^}]*$/, "")); } catch {}
    const at = j ? parseLocalDateTime(j.local, c.tz) : null;
    if (!j || at === null || at <= now()) return embed(c, c.t("agendaTitle"), c.t("agendaNlFail", { tz: c.tz }));
    const key = Math.random().toString(36).slice(2, 10);
    const lead = Number.isFinite(Number(j.minutes)) && j.minutes !== null ? Math.max(0, Math.min(180, Number(j.minutes))) : leadMin;
    pending.set(key, { userId: c.userId, entry: { title: cleanText(j.title, 90) || c.t("remWhatCustom"), startMs: at }, leadMin: lead, exp: now() + 600000 });
    return {
      ...embed(c, c.t("agendaTitle"), c.hello + " " + c.t("agendaConfirm", { title: cleanText(j.title, 90), when: discordTs(at, "F"), local: formatInTz(at, c.tz, c.lang), min: lead })),
      components: [{ type: 1, components: [
        { type: 2, style: 3, label: c.t("btnConfirm"), custom_id: "agd_ok:" + key },
        { type: 2, style: 2, label: c.t("btnCancel"), custom_id: "agd_no:" + key },
      ] }],
    };
  }
  function handleAgendaButton(interaction, c) {
    const m = String(interaction?.data?.custom_id || "").match(/^agd_(ok|no):([a-z0-9]{4,12})$/);
    const p = m && pending.get(m[2]);
    if (!m || !p || p.userId !== c.userId || p.exp < now()) return { response: { type: 4, data: { flags: 64, content: c.t("agendaExpired") } } };
    pending.delete(m[2]);
    if (m[1] === "no") return { response: { type: 7, data: { content: c.t("agendaCancelled"), embeds: [], components: [] } } };
    const res = addAgenda(c, p.entry, p.leadMin);
    return { response: { type: 7, data: { content: res.error || agendaSavedText(c, res), embeds: [], components: [], allowed_mentions: { parse: [] } } } };
  }

  // ---- guild scheduled events (staff only, opt-in)
  function isStaffMember(member) {
    if (!member) return false;
    if (env.DISCORD_ROLE_STAFF && Array.isArray(member.roles) && member.roles.includes(env.DISCORD_ROLE_STAFF)) return true;
    try { const p = BigInt(member.permissions || "0"); return (p & (1n << 3n)) !== 0n || (p & (1n << 33n)) !== 0n; } catch { return false; }
  }
  async function cmdEventoServidor(interaction, c) {
    if (env.ASSISTANT_GUILD_EVENTS !== "1") return reply(embed(c, c.t("guildEvTitle"), c.t("guildEvOff")));
    if (!isStaffMember(interaction.member)) return reply(embed(c, c.t("guildEvTitle"), c.t("guildEvStaff")));
    const { get } = options(interaction);
    const at = parseLocalDateTime(get("cuando"), c.tz);
    if (at === null || at <= now()) return reply(embed(c, c.t("guildEvTitle"), c.t("remBadDate", { v: cleanText(get("cuando"), 20), tz: c.tz })));
    const hours = Math.max(0.5, Math.min(30, Number(get("horas")) || 2));
    const body = {
      name: cleanText(get("titulo"), 100) || "Muntrume race", privacy_level: 2, entity_type: 3,
      scheduled_start_time: new Date(at).toISOString(), scheduled_end_time: new Date(at + hours * 3600000).toISOString(),
      entity_metadata: { location: cleanText(get("lugar"), 100) || abs(R.calendar) }, description: cleanText(get("descripcion"), 900),
    };
    return {
      response: { type: 5, data: {} },
      after: async (api) => {
        const r = await api("POST", "/guilds/" + env.DISCORD_GUILD_ID + "/scheduled-events", body, "Muntrume Assistant team race");
        const msg = r.ok ? c.t("guildEvOk", { title: body.name, when: discordTs(at, "F") }) : c.t("guildEvFail", { status: r.status });
        await api("PATCH", "/webhooks/" + env.DISCORD_APPLICATION_ID + "/" + interaction.token + "/messages/@original", embed(c, c.t("guildEvTitle"), msg));
      },
      body,
    };
  }

  // ---- @mention / DM messages (gateway, MessageContent intent)
  /** Returns a message payload to send in the same channel, or null to stay quiet. */
  async function handleMessage(message, botUserId) {
    if (!message || !message.author || message.author.bot) return null;
    const isDm = !message.guild_id;
    const mentioned = (message.mentions || []).some((u) => u.id === botUserId);
    if (!isDm && !mentioned) return null;
    const fake = { member: message.member ? { ...message.member, user: message.author } : null, user: message.author, locale: undefined };
    const c = ctx(fake);
    const text = String(message.content || "").replace(new RegExp("<@!?" + botUserId + ">", "g"), "").trim();
    if (/^(agenda|ap[uú]ntame|apuntame|schedule|add me|remind me)\b/i.test(text) || /\b(ap[uú]ntame|schedule me|add .* to my agenda)\b/i.test(text)) {
      return { ...(await proposeFromText(c, text, 30)), message_reference: { message_id: message.id } };
    }
    return { ...(await answer(c, text)), message_reference: { message_id: message.id } };
  }

  const HANDLERS = { perfil: cmdPerfil, semana: cmdSemana, calendario: cmdCalendario, "proxima-carrera": cmdProxima, setup: cmdSetup, "setups-semana": cmdSetupsSemana, endurance: cmdEndurance, skins: (i, c) => linksEmbed(c, "skins"), recursos: (i, c) => linksEmbed(c, "recursos"), docs: (i, c) => linksEmbed(c, "docs"), api: (i, c) => linksEmbed(c, "api"), enlaces: cmdEnlaces, recordatorio: cmdRecordatorio, consejo: cmdConsejo, pregunta: cmdPregunta, ayuda: cmdAyuda, agenda: cmdAgenda, "evento-servidor": cmdEventoServidor };

  async function autocomplete(interaction) {
    const { focused, get } = options(interaction);
    if (!focused) return { type: 8, data: { choices: [] } };
    const q = String(focused.value || "");
    if (focused.name === "zona_horaria") {
      const list = TZ_SUGGEST.map((z) => ({ name: z, value: z }));
      if (isValidTimeZone(q) && !TZ_SUGGEST.includes(q)) list.unshift({ name: q, value: q });
      return { type: 8, data: { choices: autocompleteChoices(list, q) } };
    }
    let items = [];
    try { items = (await site.get("/api/setups/index.json")).data.items || []; } catch { return { type: 8, data: { choices: [] } }; }
    if (focused.name === "coche") {
      const c = ctx(interaction);
      const cars = setupCars(items).map((x) => ({ name: x.name + " (" + x.cls + ")", value: x.slug, boost: c.prefs.cls && x.cls === c.prefs.cls ? 10 : 0 }));
      return { type: 8, data: { choices: autocompleteChoices(cars, q) } };
    }
    if (focused.name === "carrera") return { type: 8, data: { choices: await agendaCandidates(ctx(interaction), q) } };
    if (focused.name === "circuito") {
      const car = findCar(items, get("coche") || ctx(interaction).prefs.car || "");
      const pool = car ? items.filter((i) => i.carSlug === car.slug) : items;
      const tracks = [...new Map(pool.map((i) => [i.trackSlug, { name: i.track, value: i.trackSlug }])).values()];
      return { type: 8, data: { choices: autocompleteChoices(tracks, q) } };
    }
    return { type: 8, data: { choices: [] } };
  }

  return {
    handles: (name) => Object.prototype.hasOwnProperty.call(HANDLERS, name),
    handlesComponent: (customId) => /^agd_(ok|no):/.test(String(customId || "")),
    handleMessage,
    answer: (interactionLike, q) => answer(ctx(interactionLike), q),
    aiEnabled: aiOn,
    async handle(interaction) {
      if (interaction?.type === 4) return { response: await autocomplete(interaction) };
      const c = ctx(interaction);
      if (interaction?.type === 3) return handleAgendaButton(interaction, c);
      return HANDLERS[interaction.data.name](interaction, c);
    },
    runDueReminders,
    store,
    site,
  };
}
