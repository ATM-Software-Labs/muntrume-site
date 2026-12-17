/**
 * Muntrume Assistant core: shared by every channel (Discord, web, Telegram, HTTP API, MCP, digests).
 * Pure ES module: no Node built-ins, so it also runs in the browser (/asistente/) and in a Worker.
 * Node-only helpers (files) live in ./node-io.mjs. Data: only public static site JSON. 0 D1 reads, no KV.
 */
export const ASSISTANT_NAME = "Muntrume Assistant";
export const COLOR = 0x10b981;
export const CLASSES = ["GT3", "GTP", "LMP2", "GT4", "Formula"];
export const DAY = 86400000;

// ---------------------------------------------------------------- static default data (0 D1 reads, no API calls)
// Pre-loaded setup index data - used when site API is unavailable or as primary source
export const DEFAULT_SETUP_INDEX = {
  count: 4,
  items: [
    { car: "Porsche 911 GT3 R (992)", carSlug: "porsche-911-gt3-r-992", carClass: "GT3", track: "Spa-Francorchamps", trackSlug: "spa-francorchamps", url: "/setups/porsche-911-gt3-r-992/spa-francorchamps/" },
    { car: "Porsche 911 GT3 R (992)", carSlug: "porsche-911-gt3-r-992", carClass: "GT3", track: "Monza", trackSlug: "monza", url: "/setups/porsche-911-gt3-r-992/monza/" },
    { car: "Porsche 963 GTP", carSlug: "porsche-963-gtp", carClass: "GTP", track: "Monza", trackSlug: "monza", url: "/setups/porsche-963-gtp/monza/" },
    { car: "BMW M4 GT3", carSlug: "bmw-m4-gt3", carClass: "GT3", track: "Spa-Francorchamps", trackSlug: "spa-francorchamps", url: "/setups/bmw-m4-gt3/spa-francorchamps/" },
  ]
};

// Pre-loaded calendar schedule data - used when site API is unavailable
export const DEFAULT_CALENDAR_SCHEDULE = {
  season: "2027 Season 1",
  season_start: "2026-12-15",
  series: [
    { name: "GT Sprint - 2027 Season 1", category: "SPORTS CAR", featured: true, cars: ["Porsche 911 GT3 R (992)", "BMW M4 GT3"], weeks: Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, start_date: "x", track_name: "Track " + (i + 1), config: "GP", duration: "40 mins" })) },
    { name: "Prototype Challenge - 2027 Season 1", category: "SPORTS CAR", cars: ["Porsche 963 GTP"], weeks: Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, start_date: "x", track_name: "Monza", config: "GP", duration: "40 mins" })) },
    { name: "Formula Cup - 2027 Season 1", category: "FORMULA CAR", cars: ["Formula Demo"], weeks: Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, start_date: "x", track_name: "Suzuka", config: "GP", duration: "40 mins" })) },
    { name: "Vintage - 2027 Season 1", category: "SPORTS CAR", cars: ["Nissan GTP ZX-T"], weeks: Array.from({ length: 12 }, (_, i) => ({ week_num: i + 1, start_date: "x", track_name: "Sebring", config: "GP", duration: "40 mins" })) },
  ]
};

// ---------------------------------------------------------------- texts (ES / EN / CA)
// Sober race-team tone: no greetings, no filler, no sign-offs. One language per reply.
export const TEXTS = {
  es: {
    hello: "",
    noProfile: "Sin perfil guardado. Usa /perfil set para fijar clase, coche y zona horaria.",
    profileTitle: "Perfil de piloto",
    profileSaved: "Perfil actualizado.",
    profileDeleted: "Perfil y recordatorios borrados.",
    profileNothing: "Sin cambios. Ejemplo: /perfil set clase:GT3 zona_horaria:Europe/Madrid.",
    badTz: "Zona horaria no válida: «{tz}». Ejemplo: Europe/Madrid.",
    fClass: "Clase", fCar: "Coche favorito", fLang: "Idioma", fTz: "Zona horaria", fRem: "Recordatorios", yes: "Sí", no: "No", unset: "Sin definir",
    weekTitle: "Semana {week} · {season}", weekUpcoming: "La temporada empieza {when}. Semana 1:",
    weekFor: "Series de {cls} esta semana", weekAll: "Series destacadas esta semana", weekNone: "Sin series de {cls} esta semana. Prueba otra clase.",
    weekEnds: "La semana cierra {when}.", moreSeries: "…y {n} más en el calendario.",
    nextTitle: "Próxima carrera", nextEvent: "Evento especial: **{title}** ({type}) · {when} · {rel}", nextLocal: "Tu hora ({tz}): {local}",
    nextWeek: "Series oficiales de {cls} esta semana: {tracks}.", nextNone: "Sin eventos especiales próximos para tu clase. Consulta el calendario.",
    setupTitle: "Setup · {car} · {track}", setupFound: "Setup disponible:", setupNotFound: "Sin coincidencia exacta. Más parecidos:",
    setupNone: "Aún no hay setups publicados para esa combinación.", setupNeedCar: "Indica el coche (opción coche) o guárdalo con /perfil set coche.",
    weeklySetupsTitle: "Setups de la semana · {car}", weeklySetupsNone: "Sin setups publicados para {car} en los circuitos de esta semana. Catálogo:",
    enduranceTitle: "Próximos eventos de resistencia", enduranceNone: "Sin eventos de resistencia próximos en el calendario.", endurancePlanner: "Planificador de combustible y stints",
    linksTitle: "Enlaces de Muntrume", skinsTitle: "Skins", resourcesTitle: "Recursos", docsTitle: "Documentación", apiTitle: "API pública (0 lecturas a base de datos)",
    remSaved: "Recordatorio #{id} guardado: aviso por DM {min} min antes de {when}.", remPast: "Esa hora ya ha pasado. Usa una fecha futura (AAAA-MM-DD HH:MM, zona {tz}).",
    remBadDate: "Fecha no válida: «{v}». Formato: AAAA-MM-DD HH:MM (zona {tz}).", remList: "Recordatorios", remNone: "Sin recordatorios activos.",
    remDeleted: "Recordatorio #{id} borrado.", remMissing: "No existe el recordatorio #{id}.", remLimit: "Ya tienes {n} recordatorios activos; borra uno antes.",
    remAutoNone: "Sin evento próximo para tu clase.", remDm: "Aviso: {what} empieza {when} ({rel}).",
    remWhatEvent: "**{title}**", remWhatCustom: "tu carrera", remNote: "Nota: {note}", remOff: "Recordatorios activados en tu perfil para este aviso.",
    tipTitle: "Consejo · {topic}", askTitle: "Resultado", askNone: "Sin dato confirmado. Indica serie (IMSA, GT Sprint, NEC), semana o coche, o usa /semana, /condiciones y /novedades-setups:",
    helpTitle: "Comandos", helpIntro: "Idioma: {lang}.",
    siteDown: "muntru.me no responde ahora. Enlace directo:", stale: "Datos de la última copia guardada (la web no responde).",
    signoff: "", footer: ASSISTANT_NAME,
    aiRate: "Límite de consultas alcanzado. Vuelve a intentarlo en unos minutos.", agendaTitle: "Agenda", agendaEmpty: "Agenda vacía. Usa /agenda add.",
    agendaSaved: "Apuntado #{id}: **{title}** · {when}.", agendaRem: "Aviso por DM {min} min antes.", agendaRemoved: "Entrada #{id} quitada (y su aviso).",
    agendaLimit: "La agenda ya tiene {n} entradas; quita una antes.", agendaIcs: "Agenda ({n} entradas) en .ics.",
    agendaNeedTime: "Para una serie semanal indica la hora: opción cuando (AAAA-MM-DD HH:MM, zona {tz}).", agendaHow: "Elige una carrera (opción carrera) o una fecha (opción cuando, AAAA-MM-DD HH:MM, zona {tz}).",
    agendaNoAi: "Sin IA configurada. Usa carrera o cuando (AAAA-MM-DD HH:MM, zona {tz}).", agendaNlFail: "Fecha no reconocida. Prueba «el jueves a las 21:00» o usa cuando (zona {tz}).",
    agendaConfirm: "¿Apuntar **{title}** el {when} ({local}) con aviso {min} min antes?", btnConfirm: "Apuntar", btnCancel: "Cancelar", agendaExpired: "Propuesta caducada o de otro usuario.", agendaCancelled: "Cancelado.",
    guildEvTitle: "Evento del servidor", guildEvOff: "Eventos del servidor desactivados (ASSISTANT_GUILD_EVENTS).", guildEvStaff: "Solo el staff puede crear eventos del servidor.",
    guildEvOk: "Evento creado: **{title}** · {when}.", guildEvFail: "Discord no aceptó el evento (HTTP {status}). Revisa el permiso Gestionar eventos.",
    cooldown: "Espera unos segundos antes de repetir el comando.", staffOnly: "Solo el staff puede usar esto.", error: "No se pudo completar la acción. Inténtalo de nuevo.",
  },
  en: {
    hello: "",
    noProfile: "No profile saved. Use /profile set to store class, car and timezone.",
    profileTitle: "Driver profile",
    profileSaved: "Profile updated.",
    profileDeleted: "Profile and reminders deleted.",
    profileNothing: "No changes. Example: /profile set class:GT3 timezone:Europe/Madrid.",
    badTz: "Invalid timezone: \"{tz}\". Example: Europe/Madrid.",
    fClass: "Class", fCar: "Favourite car", fLang: "Language", fTz: "Timezone", fRem: "Reminders", yes: "Yes", no: "No", unset: "Not set",
    weekTitle: "Week {week} · {season}", weekUpcoming: "The season starts {when}. Week 1:",
    weekFor: "{cls} series this week", weekAll: "Featured series this week", weekNone: "No {cls} series this week. Try another class.",
    weekEnds: "The week closes {when}.", moreSeries: "…and {n} more on the calendar.",
    nextTitle: "Next race", nextEvent: "Special event: **{title}** ({type}) · {when} · {rel}", nextLocal: "Your time ({tz}): {local}",
    nextWeek: "Official {cls} series this week: {tracks}.", nextNone: "No upcoming special events for your class. Check the calendar.",
    setupTitle: "Setup · {car} · {track}", setupFound: "Setup available:", setupNotFound: "No exact match. Closest:",
    setupNone: "No setups published for that combination yet.", setupNeedCar: "Give the car (car option) or save it with /profile set car.",
    weeklySetupsTitle: "This week's setups · {car}", weeklySetupsNone: "No setups published for {car} on this week's tracks. Catalogue:",
    enduranceTitle: "Upcoming endurance events", enduranceNone: "No upcoming endurance events on the calendar.", endurancePlanner: "Fuel and stint planner",
    linksTitle: "Muntrume links", skinsTitle: "Skins", resourcesTitle: "Resources", docsTitle: "Documentation", apiTitle: "Public API (0 database reads)",
    remSaved: "Reminder #{id} saved: DM {min} min before {when}.", remPast: "That time has passed. Use a future date (YYYY-MM-DD HH:MM, {tz} zone).",
    remBadDate: "Invalid date: \"{v}\". Format: YYYY-MM-DD HH:MM ({tz} zone).", remList: "Reminders", remNone: "No active reminders.",
    remDeleted: "Reminder #{id} deleted.", remMissing: "Reminder #{id} not found.", remLimit: "You already have {n} active reminders; delete one first.",
    remAutoNone: "No upcoming event for your class.", remDm: "Reminder: {what} starts {when} ({rel}).",
    remWhatEvent: "**{title}**", remWhatCustom: "your race", remNote: "Note: {note}", remOff: "Reminders switched on in your profile for this one.",
    tipTitle: "Tip · {topic}", askTitle: "Result", askNone: "No confirmed data. Give a series (IMSA, GT Sprint, NEC), week or car, or use /week, /conditions and /setups-updates:",
    helpTitle: "Commands", helpIntro: "Language: {lang}.",
    siteDown: "muntru.me is not responding. Direct link:", stale: "Data from the last saved copy (the site is not responding).",
    signoff: "", footer: ASSISTANT_NAME,
    aiRate: "Query limit reached. Try again in a few minutes.", agendaTitle: "Agenda", agendaEmpty: "Agenda is empty. Use /agenda add.",
    agendaSaved: "Added #{id}: **{title}** · {when}.", agendaRem: "DM reminder {min} min before.", agendaRemoved: "Entry #{id} removed (and its reminder).",
    agendaLimit: "The agenda already has {n} entries; remove one first.", agendaIcs: "Agenda ({n} entries) as .ics.",
    agendaNeedTime: "For a weekly series give the time: when option (YYYY-MM-DD HH:MM, {tz} zone).", agendaHow: "Pick a race (race option) or a date (when option, YYYY-MM-DD HH:MM, {tz} zone).",
    agendaNoAi: "AI not configured. Use race or when (YYYY-MM-DD HH:MM, {tz} zone).", agendaNlFail: "Date not recognised. Try \"Thursday at 21:00\" or use when ({tz} zone).",
    agendaConfirm: "Add **{title}** on {when} ({local}) with a reminder {min} min before?", btnConfirm: "Add", btnCancel: "Cancel", agendaExpired: "Proposal expired or belongs to another user.", agendaCancelled: "Cancelled.",
    guildEvTitle: "Server event", guildEvOff: "Server events are off (ASSISTANT_GUILD_EVENTS).", guildEvStaff: "Only staff can create server events.",
    guildEvOk: "Event created: **{title}** · {when}.", guildEvFail: "Discord did not accept the event (HTTP {status}). Check the Manage Events permission.",
    cooldown: "Wait a few seconds before repeating the command.", staffOnly: "Staff only.", error: "The action could not be completed. Try again.",
  },
  ca: {
    hello: "",
    noProfile: "Sense perfil desat. Fes servir /perfil set per fixar classe, cotxe i zona horària.",
    profileTitle: "Perfil de pilot",
    profileSaved: "Perfil actualitzat.",
    profileDeleted: "Perfil i recordatoris esborrats.",
    profileNothing: "Sense canvis. Exemple: /perfil set clase:GT3 zona_horaria:Europe/Madrid.",
    badTz: "Zona horària no vàlida: «{tz}». Exemple: Europe/Madrid.",
    fClass: "Classe", fCar: "Cotxe preferit", fLang: "Idioma", fTz: "Zona horària", fRem: "Recordatoris", yes: "Sí", no: "No", unset: "Sense definir",
    weekTitle: "Setmana {week} · {season}", weekUpcoming: "La temporada comença {when}. Setmana 1:",
    weekFor: "Sèries de {cls} aquesta setmana", weekAll: "Sèries destacades aquesta setmana", weekNone: "Sense sèries de {cls} aquesta setmana. Prova una altra classe.",
    weekEnds: "La setmana tanca {when}.", moreSeries: "…i {n} més al calendari.",
    nextTitle: "Propera cursa", nextEvent: "Esdeveniment especial: **{title}** ({type}) · {when} · {rel}", nextLocal: "La teva hora ({tz}): {local}",
    nextWeek: "Sèries oficials de {cls} aquesta setmana: {tracks}.", nextNone: "Sense esdeveniments especials propers per a la teva classe. Consulta el calendari.",
    setupTitle: "Setup · {car} · {track}", setupFound: "Setup disponible:", setupNotFound: "Sense coincidència exacta. Més semblants:",
    setupNone: "Encara no hi ha setups publicats per a aquesta combinació.", setupNeedCar: "Indica el cotxe (opció coche) o desa'l amb /perfil set coche.",
    weeklySetupsTitle: "Setups de la setmana · {car}", weeklySetupsNone: "Sense setups publicats per a {car} als circuits d'aquesta setmana. Catàleg:",
    enduranceTitle: "Propers esdeveniments de resistència", enduranceNone: "Sense esdeveniments de resistència propers al calendari.", endurancePlanner: "Planificador de combustible i stints",
    linksTitle: "Enllaços de Muntrume", skinsTitle: "Skins", resourcesTitle: "Recursos", docsTitle: "Documentació", apiTitle: "API pública (0 lectures a base de dades)",
    remSaved: "Recordatori #{id} desat: avís per DM {min} min abans de {when}.", remPast: "Aquesta hora ja ha passat. Fes servir una data futura (AAAA-MM-DD HH:MM, zona {tz}).",
    remBadDate: "Data no vàlida: «{v}». Format: AAAA-MM-DD HH:MM (zona {tz}).", remList: "Recordatoris", remNone: "Sense recordatoris actius.",
    remDeleted: "Recordatori #{id} esborrat.", remMissing: "No existeix el recordatori #{id}.", remLimit: "Ja tens {n} recordatoris actius; esborra'n un abans.",
    remAutoNone: "Sense esdeveniment proper per a la teva classe.", remDm: "Avís: {what} comença {when} ({rel}).",
    remWhatEvent: "**{title}**", remWhatCustom: "la teva cursa", remNote: "Nota: {note}", remOff: "Recordatoris activats al teu perfil per a aquest avís.",
    tipTitle: "Consell · {topic}", askTitle: "Resultat", askNone: "Sense dada confirmada. Indica sèrie (IMSA, GT Sprint, NEC), setmana o cotxe, o fes servir /semana, /condiciones i /novedades-setups:",
    helpTitle: "Ordres", helpIntro: "Idioma: {lang}.",
    siteDown: "muntru.me no respon ara. Enllaç directe:", stale: "Dades de l'última còpia desada (el web no respon).",
    signoff: "", footer: ASSISTANT_NAME,
    aiRate: "Límit de consultes assolit. Torna-ho a provar d'aquí a uns minuts.", agendaTitle: "Agenda", agendaEmpty: "Agenda buida. Fes servir /agenda add.",
    agendaSaved: "Apuntat #{id}: **{title}** · {when}.", agendaRem: "Avís per DM {min} min abans.", agendaRemoved: "Entrada #{id} treta (i el seu avís).",
    agendaLimit: "L'agenda ja té {n} entrades; treu-ne una abans.", agendaIcs: "Agenda ({n} entrades) en .ics.",
    agendaNeedTime: "Per a una sèrie setmanal indica l'hora: opció cuando (AAAA-MM-DD HH:MM, zona {tz}).", agendaHow: "Tria una cursa (opció carrera) o una data (opció cuando, AAAA-MM-DD HH:MM, zona {tz}).",
    agendaNoAi: "Sense IA configurada. Fes servir carrera o cuando (AAAA-MM-DD HH:MM, zona {tz}).", agendaNlFail: "Data no reconeguda. Prova «dijous a les 21:00» o fes servir cuando (zona {tz}).",
    agendaConfirm: "Apuntar **{title}** el {when} ({local}) amb avís {min} min abans?", btnConfirm: "Apuntar", btnCancel: "Cancel·lar", agendaExpired: "Proposta caducada o d'un altre usuari.", agendaCancelled: "Cancel·lat.",
    guildEvTitle: "Esdeveniment del servidor", guildEvOff: "Esdeveniments del servidor desactivats (ASSISTANT_GUILD_EVENTS).", guildEvStaff: "Només l'staff pot crear esdeveniments del servidor.",
    guildEvOk: "Esdeveniment creat: **{title}** · {when}.", guildEvFail: "Discord no ha acceptat l'esdeveniment (HTTP {status}). Revisa el permís Gestionar esdeveniments.",
    cooldown: "Espera uns segons abans de repetir l'ordre.", staffOnly: "Només l'staff pot fer servir això.", error: "No s'ha pogut completar l'acció. Torna-ho a provar.",
  },
};
export const LANG_LABELS = Object.freeze({ es: "español", en: "English", ca: "català" });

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
export const userIdOf = (i) => String(i?.member?.user?.id || i?.user?.id || "");
export const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
export const hashStr = (s) => { let h = 5381; for (const ch of String(s)) h = ((h << 5) + h + ch.charCodeAt(0)) | 0; return Math.abs(h); };

/** Maps a Discord / BCP-47 locale ("en-US", "en-GB", "es-419", "ca-ES", ...) to es / en / ca, or null. */
export function normalizeLocale(locale) {
  const l = String(locale || "").trim().toLowerCase().replace("_", "-");
  if (!l) return null;
  if (l === "ca" || l.startsWith("ca-")) return "ca";
  if (l === "en" || l.startsWith("en-")) return "en";
  if (l === "es" || l.startsWith("es-")) return "es";
  return null;
}
const LANG_OPTION_NAMES = ["idioma", "language", "lang"];
/** Explicit language option of a command (top level or inside a subcommand), or null. */
export function explicitLangOption(interaction) {
  const walk = (opts) => {
    for (const o of Array.isArray(opts) ? opts : []) {
      if (o && LANG_OPTION_NAMES.includes(o.name) && typeof o.value === "string") return normalizeLocale(o.value);
      if (o && Array.isArray(o.options)) { const v = walk(o.options); if (v) return v; }
    }
    return null;
  };
  return walk(interaction?.data?.options);
}
/**
 * Reply language: explicit command option -> saved profile preference -> interaction.locale -> guild_locale
 * -> ONBOARDING_LANG -> "es". Pure, no I/O (the profile comes from DO/memory storage, never D1).
 */
export function resolveLang(interaction, prefs, env = {}) {
  return explicitLangOption(interaction)
    || normalizeLocale(prefs && prefs.lang)
    || normalizeLocale(interaction?.locale)
    || normalizeLocale(interaction?.guild_locale)
    || normalizeLocale(env && env.ONBOARDING_LANG)
    || "es";
}
/** Picks the text for a language from { es, en, ca } (falls back to es). */
export function pickLang(lang, variants = {}) {
  return variants[lang] ?? variants.es ?? "";
}
export function isValidTimeZone(tz) {
  if (!tz || typeof tz !== "string" || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}
export function tzOffsetMs(utcMs, tz) {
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
    getMeta: (k) => (data.meta || {})[k],
    setMeta: (k, v) => { data.meta = data.meta || {}; data.meta[k] = v; return v; },
    save() {},
  };
}

// ---------------------------------------------------------------- site data (static JSON, cached)
export class SiteDownError extends Error {}
/** disk: optional { read(key), write(key, data) } (sync or async) used as last-good copy: files in Node, caches.default in Workers. */
export function createSiteData({ origin = "https://muntru.me", fetchImpl = globalThis.fetch, ttlMs = 900000, disk = null, now = () => Date.now(), timeoutMs = 2500 } = {}) {
  const mem = new Map();
  const base = String(origin).replace(/\/+$/, "");
  const keyOf = (p) => p.replace(/[^a-z0-9]+/gi, "_");
  const staticData = {
    "/api/setups/index.json": DEFAULT_SETUP_INDEX,
    "/api/calendar/index.json": { seasons: [{ id: "2027s1", role: "active", season: "2027 Season 1", file: "/data/s.json" }], specialEvents: { items: [] } },
    "/data/s.json": DEFAULT_CALENDAR_SCHEDULE,
  };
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
      if (disk) { try { await disk.write(keyOf(p), data); } catch {} }
      return { data, stale: false };
    } catch (e) {
      // Fall back to static data when API is unavailable
      if (e.message.startsWith("HTTP")) {
        const staticHit = staticData[p];
        if (staticHit) {
          const data = text ? staticHit : typeof staticHit === "object" ? JSON.parse(JSON.stringify(staticHit)) : staticHit;
          mem.set(p, { at: now(), data });
          return { data, stale: false };
        }
      }
      // Fall back to existing cache if available
      if (hit) return { data: hit.data, stale: true };
      if (disk) { try { const d = await disk.read(keyOf(p)); if (d !== undefined && d !== null) return { data: d, stale: true }; } catch {} }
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
export function eventMatchesClass(ev, cls) {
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
export function scoreMatch(text, q) {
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
export const sameTrack = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

// ---------------------------------------------------------------- ICS export
export const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
export const icsEsc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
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


// ---------------------------------------------------------------- knowledge search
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


// ---------------------------------------------------------------- AI client (any chat-completions-compatible endpoint; env only)
export const DEFAULT_AI_MODEL = "auto";
/**
 * Only ASSISTANT_AI_BASE_URL (+ ASSISTANT_AI_API_KEY when the server needs it) is required. ASSISTANT_AI_MODEL is optional:
 * unset or "auto" asks the server for its model list (GET {base}/models) and uses the first one.
 * The key is only ever sent as a Bearer header to that base URL; it is never returned or logged.
 */
export function createAi({ env = {}, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const base = () => String(env.ASSISTANT_AI_BASE_URL || "").trim().replace(/\/+$/, "");
  const enabled = () => /^https?:\/\//i.test(base());
  const rate = new Map();
  let detected = null;
  function rateOk(key, perHour = Number(env.ASSISTANT_AI_RATE_PER_HOUR) || 12) {
    const list = (rate.get(key) || []).filter((t) => now() - t < 3600000);
    if (list.length >= perHour) { rate.set(key, list); return false; }
    list.push(now()); rate.set(key, list); return true;
  }
  function headers() {
    const h = { "Content-Type": "application/json", Accept: "application/json" };
    if (env.ASSISTANT_AI_API_KEY) h.Authorization = "Bearer " + env.ASSISTANT_AI_API_KEY;
    return h;
  }
  async function timed(url, init, ms) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try { return await fetchImpl(url, { ...init, signal: ctrl ? ctrl.signal : undefined }); } finally { if (timer) clearTimeout(timer); }
  }
  async function model() {
    const m = String(env.ASSISTANT_AI_MODEL || "").trim();
    if (m && m.toLowerCase() !== DEFAULT_AI_MODEL) return m;
    if (detected) return detected;
    try {
      const res = await timed(base() + "/models", { method: "GET", headers: headers() }, 5000);
      if (res && res.ok) {
        const j = await res.json();
        const list = Array.isArray(j && j.data) ? j.data : Array.isArray(j && j.models) ? j.models : [];
        const id = list.map((x) => (typeof x === "string" ? x : x && (x.id || x.name))).find(Boolean);
        if (id) { detected = String(id); return detected; }
      }
    } catch {}
    return "default";
  }
  /** Returns the reply text, or null when disabled / on any error (callers fall back to local search). */
  async function chat(messages, maxTokens = 350) {
    if (!enabled()) return null;
    try {
      const res = await timed(base() + "/chat/completions", {
        method: "POST", headers: headers(),
        body: JSON.stringify({ model: await model(), messages, max_tokens: maxTokens, temperature: 0.4 }),
      }, Number(env.ASSISTANT_AI_TIMEOUT_MS) || 15000);
      if (!res || !res.ok) return null;
      const j = await res.json();
      const text = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
      return typeof text === "string" && text.trim() ? text.trim() : null;
    } catch { return null; }
  }
  return { enabled, rateOk, chat, model };
}

/** Grounding context from public site JSON + local knowledge, for any channel. */
export async function buildGrounding({ site, knowledge, prefs = {}, lang = "es", question = "", now = Date.now(), origin = "https://muntru.me", news = null }) {
  const abs = (p) => (/^https?:/.test(p) ? p : String(origin).replace(/\/+$/, "") + p);
  const parts = [];
  try {
    const data = await site.schedule();
    const v = weekView(data.schedule, now, prefs.cls || null, null);
    parts.push("This week (week " + v.week + ", ends " + new Date(v.endMs).toISOString().slice(0, 10) + "): " + v.rows.slice(0, 10).map((r) => r.series + " @ " + r.track).join("; "));
    parts.push("Upcoming special events: " + upcomingEvents(data.calendar, now, { cls: prefs.cls || null, limit: 4 }).map((e) => e.title + " " + e.startUtc).join("; "));
    parts.push("Upcoming endurance: " + upcomingEvents(data.calendar, now, { enduranceOnly: true, limit: 3 }).map((e) => e.title + " " + e.startUtc).join("; "));
  } catch {}
  try {
    const s = await site.get("/api/setups/index.json");
    const car = prefs.car ? findCar(s.data.items, prefs.car) : null;
    if (car) parts.push("Setups for " + car.name + ": " + s.data.items.filter((i) => i.carSlug === car.slug).slice(0, 15).map((i) => i.track + " " + abs(i.url)).join("; "));
  } catch {}
  const hits = searchKnowledge({ knowledge: knowledge || {}, question, lang });
  if (hits.length) parts.push("Team FAQ: " + hits.map((h) => h.title + ": " + h.text + (h.url ? " " + abs(h.url) : "")).join(" | "));
  if (news && news.enabled) {
    try {
      const l = await news.latest({ limit: 6 });
      if (l.length) parts.push("Latest community news (cite the link when relevant): " + l.map((it) => "[" + it.type + (it.sims.length ? " " + it.sims.join("/") : "") + " " + String(it.createdAt).slice(0, 10) + "] " + it.text.slice(0, 140) + " " + it.url).join(" | "));
    } catch {}
  }
  return parts.join("\n").slice(0, 7000);
}
export function buildSystemPrompt({ name, lang = "es", prefs = {}, tz = "Europe/Madrid", context = "" }) {
  return [
    "You are " + ASSISTANT_NAME + ", the personal race engineer of the Muntrume Motorsport sim-racing team.",
    "Talk to the driver by name (" + name + "), friendly and concise, like a race engineer on the radio. Reply in " + (lang === "en" ? "English" : "Spanish") + ".",
    "Driver profile: class " + (prefs.cls || "unknown") + ", favourite car " + (prefs.carName || prefs.car || "unknown") + ", timezone " + tz + ".",
    "Only answer sim-racing topics (driving technique, setups, fuel, tyres, strategy, calendar, team tools). For anything else, politely decline in one sentence.",
    "Use the context below when relevant and include muntru.me links from it. Never invent schedules or links. Max 120 words. No company or product names other than the team's own.",
    "Context:\n" + context,
  ].join("\n");
}

// ---------------------------------------------------------------- channel-neutral engine (web, Telegram, HTTP API, MCP, digests)
export const TIP_TOPICS = ["combustible", "neumaticos", "setup", "circuito", "carrera", "resistencia", "lluvia"];
const TOPIC_LABEL = { combustible: ["Combustible", "Fuel"], neumaticos: ["Neumáticos", "Tyres"], setup: ["Setup básico", "Setup basics"], circuito: ["Circuitos", "Track tips"], carrera: ["Carrera", "Racecraft"], resistencia: ["Resistencia", "Endurance"], lluvia: ["Lluvia", "Wet races"] };
const TOPIC_WORDS = { combustible: /combust|fuel|gasolina/, neumaticos: /neum|tyre|tire|goma/, lluvia: /lluvia|rain|wet|mojado/, resistencia: /resisten|endurance|stint/, circuito: /circuit|track|pista|trazada/, carrera: /carrera|race|salida|start|adelant|overtak/, setup: /setup|reglaj/ };
const ET = {
  es: {
    week: "Semana {week} · {season}", weekUpcoming: "La temporada aún no ha empezado: así arranca la semana 1.", weekEmpty: "No veo series de {cls} esta semana.",
    weekEnds: "La semana cierra el {when}.", next: "Próximo evento", nextNone: "No veo eventos especiales próximos para {cls}.",
    endurance: "Próximas carreras de resistencia", enduranceNone: "No hay carreras de resistencia anunciadas ahora mismo.", planner: "Planificador de stints",
    setupNone: "No encuentro ese setup. Prueba con otro nombre de coche o circuito.", setupNeed: "Dime el coche (y si quieres el circuito): «setup porsche 992 spa».",
    setupMatches: "Lo más parecido que tengo:", tip: "Consejo · {topic}", searchNone: "Sin dato confirmado para esa consulta. Especifica serie (IMSA, GT Sprint, NEC), semana 2027 S1 o coche, o revisa:",
    help: "Puedo darte: la semana (series y circuitos de tu clase), la próxima carrera, setups por coche y circuito, consejos, carreras de resistencia, tu agenda y herramientas: «combustible 60m 1:40 2.5 100», «hora 2026-12-18 19:00», «serie gt3». Pregúntame lo que quieras de simracing.",
    siteDown: "Ahora mismo no puedo leer los datos de muntru.me. Enlace directo:", stale: "(datos de la última copia guardada)", rate: "Vas muy rápido: espera un poco antes de otra pregunta.",
    digestTitle: "Semana {week} · {season} · lo que toca esta semana", local: "hora local", any: "todas",
  },
  en: {
    week: "Week {week} · {season}", weekUpcoming: "The season hasn't started yet: this is how week 1 opens.", weekEmpty: "No {cls} series this week.",
    weekEnds: "The week closes {when}.", next: "Next event", nextNone: "No upcoming special events for {cls}.",
    endurance: "Upcoming endurance races", enduranceNone: "No endurance races announced right now.", planner: "Stint planner",
    setupNone: "I can't find that setup. Try another car or track name.", setupNeed: "Tell me the car (and the track if you like): \"setup porsche 992 spa\".",
    setupMatches: "Closest matches:", tip: "Tip · {topic}", searchNone: "I can't find that on the team site. Check the driver guide:",
    help: "I can give you: this week (series and tracks for your class), the next race, setups by car and track, tips, endurance races, your agenda and tools: \"fuel 60m 1:40 2.5 100\", \"time 2026-12-18 19:00\", \"series gt3\". Ask me anything sim-racing.",
    siteDown: "I can't read muntru.me data right now. Direct link:", stale: "(data from the last saved copy)", rate: "Easy on the throttle: wait a bit before the next question.",
    digestTitle: "Week {week} · {season} · what's on this week", local: "local time", any: "all classes",
  },
};
const et = (lang, k, v = {}) => String((ET[lang === "en" ? "en" : "es"][k]) || k).replace(/\{(\w+)\}/g, (_, n) => (v[n] != null ? String(v[n]) : ""));
export function normalizeProfile(p = {}) {
  const lang = /^en/i.test(String(p.lang || "")) ? "en" : "es";
  const tz = isValidTimeZone(p.tz) ? p.tz : "Europe/Madrid";
  const cls = CLASSES.includes(p.cls) ? p.cls : null;
  return { name: cleanText(p.name, 40) || (lang === "en" ? "driver" : "piloto"), lang, tz, prefs: { cls, car: cleanText(p.car, 80) || null, carName: cleanText(p.carName, 80) || null, tz } };
}

export function createEngine({ env = {}, site, knowledge = { topics: {}, faq: [] }, links = { ROUTES: {}, EXTERNAL: {} }, now = () => Date.now(), fetchImpl = globalThis.fetch, ai, news = null } = {}) {
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  site = site || createSiteData({ origin, fetchImpl, now, ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000 });
  ai = ai || createAi({ env, fetchImpl, now });
  const R = { calendar: "/calendar/", setups: "/setups/", endurance: "/endurance/", docs: "/docs/", ...(links.ROUTES || {}) };
  const abs = (p) => (/^https?:/.test(p) ? p : origin + p);
  const maxQ = () => Number(env.ASSISTANT_AI_MAX_QUESTION) || 400;
  const down = (lang, p) => ({ text: et(lang, "siteDown") + " " + abs(p), ok: false });

  async function week({ cls = null, week = null, lang = "es", tz = "Europe/Madrid" } = {}) {
    let data;
    try { data = await site.schedule(); } catch { return down(lang, R.calendar); }
    const v = weekView(data.schedule, now(), cls, week);
    const head = "**" + et(lang, "week", { week: v.week, season: data.schedule.season || data.season.season || "" }) + "**" + (cls ? " · " + cls : "");
    const lines = v.rows.slice(0, 15).map((r) => "• **" + r.series + "** · " + r.track + (r.duration && /\d/.test(r.duration) ? " · " + r.duration : ""));
    const body = lines.length ? lines.join("\n") : et(lang, "weekEmpty", { cls: cls || et(lang, "any") });
    const text = head + "\n" + (v.upcoming ? et(lang, "weekUpcoming") + "\n" : "") + body + "\n" + et(lang, "weekEnds", { when: formatInTz(v.endMs, tz, lang) }) + "\n" + abs(R.calendar) + (data.stale ? " " + et(lang, "stale") : "");
    return { text, ok: true, data: { week: v.week, season: data.schedule.season, startMs: v.startMs, endMs: v.endMs, upcoming: v.upcoming, rows: v.rows.map(({ cars, ...r }) => r) } };
  }
  async function nextRace({ cls = null, lang = "es", tz = "Europe/Madrid", limit = 3 } = {}) {
    let data;
    try { data = await site.schedule(); } catch { return down(lang, R.calendar); }
    const ev = upcomingEvents(data.calendar, now(), { cls, limit });
    if (!ev.length) return { text: et(lang, "nextNone", { cls: cls || et(lang, "any") }) + "\n" + abs(R.calendar), ok: true, data: { events: [] } };
    const text = "**" + et(lang, "next") + "**\n" + ev.map((e) => "• **" + e.title + "** · " + formatInTz(e.startMs, tz, lang) + " (" + tz + ")" + (e.url ? "\n  " + abs(e.url) : "")).join("\n");
    return { text, ok: true, data: { events: ev.map((e) => ({ id: e.id, year: e.year, title: e.title, startUtc: e.startUtc, endUtc: e.endUtc, discipline: e.discipline, url: e.url ? abs(e.url) : "" })) } };
  }
  async function endurance({ lang = "es", tz = "Europe/Madrid" } = {}) {
    let data;
    try { data = await site.schedule(); } catch { return down(lang, R.endurance); }
    const ev = upcomingEvents(data.calendar, now(), { enduranceOnly: true, limit: 5 });
    const list = ev.length ? ev.map((e) => "• **" + e.title + "** · " + formatInTz(e.startMs, tz, lang)).join("\n") : et(lang, "enduranceNone");
    return { text: "**" + et(lang, "endurance") + "**\n" + list + "\n" + et(lang, "planner") + ": " + abs(R.endurance), ok: true, data: { events: ev.map((e) => ({ id: e.id, title: e.title, startUtc: e.startUtc, endUtc: e.endUtc })) } };
  }
  async function setup({ car = "", track = "", lang = "es" } = {}) {
    let items;
    try { items = (await site.get("/api/setups/index.json")).data.items || []; } catch { return down(lang, R.setups); }
    if (!cleanText(car, 80)) return { text: et(lang, "setupNeed") + "\n" + abs(R.setups), ok: true, data: { matches: [] } };
    const words = norm(car).split(" ").filter(Boolean);
    const c = findCar(items, car) || setupCars(items).find((x) => words.every((w) => norm(x.name + " " + x.slug).includes(w))) || null;
    const pool = c ? items.filter((i) => i.carSlug === c.slug) : items.filter((i) => norm(i.car).includes(norm(car)));
    const exact = track ? pool.filter((i) => sameTrack(i.track, track) || sameTrack(i.trackSlug, track)) : [];
    const matches = (exact.length ? exact : pool).slice(0, 6);
    if (!matches.length) return { text: et(lang, "setupNone") + "\n" + abs(R.setups), ok: true, data: { matches: [] } };
    const text = (exact.length ? "" : et(lang, "setupMatches") + "\n") + matches.map((i) => "• **" + i.car + "** · " + i.track + "\n  " + abs(i.url)).join("\n");
    return { text, ok: true, data: { exact: exact.length > 0, matches: matches.map((i) => ({ car: i.car, track: i.track, carClass: i.carClass, url: abs(i.url) })) } };
  }
  function tip({ topic = "", lang = "es", cls = null, seed = "" } = {}) {
    const t = TIP_TOPICS.includes(topic) ? topic : TIP_TOPICS[hashStr(seed + Math.floor(now() / 3600000)) % TIP_TOPICS.length];
    const all = ((knowledge.topics || {})[t] || []);
    const list = all.filter((x) => !x.cls || !cls || x.cls === cls);
    const pick = (list.length ? list : all)[hashStr(seed + t + Math.floor(now() / 3600000)) % Math.max(1, (list.length ? list : all).length)];
    const label = TOPIC_LABEL[t][lang === "en" ? 1 : 0];
    const text = "**" + et(lang, "tip", { topic: label }) + "**\n" + (pick ? (pick[lang] || pick.es) + (pick.url ? "\n" + abs(pick.url) : "") : "");
    return { text, ok: !!pick, data: { topic: t } };
  }
  async function search({ question = "", lang = "es" } = {}) {
    let pages = [], llms = "";
    try { pages = (await site.get("/api/index.json")).data.pages || []; } catch {}
    try { llms = (await site.get("/llms.txt", { text: true })).data || ""; } catch {}
    const hits = searchKnowledge({ knowledge, question, lang, pages, llms });
    if (!hits.length) return { text: et(lang, "searchNone") + " " + abs(R.docs), ok: false, data: { hits: [] } };
    return { text: hits.map((h) => "**" + cleanText(h.title, 90) + "**\n" + String(h.text || "").slice(0, 400) + (h.url ? "\n" + abs(h.url) : "")).join("\n\n"), ok: true, data: { hits: hits.map((h) => ({ title: h.title, text: h.text, url: h.url ? abs(h.url) : "" })) } };
  }
  const help = (lang = "es") => ({ text: et(lang, "help"), ok: true });
  /** Fuel and stint calculator (pure, works without site data). args: fuelPlan args, or { text } to parse. */
  function fuel({ text = "", lang = "es", ...args } = {}) {
    const a = text ? parseFuelQuery(text) : args;
    const plan = fuelPlan(a);
    return { text: fuelText(plan.ok || Object.keys(a).some((k) => k !== "safetyLaps") ? plan : null, lang), ok: plan.ok, data: { ...plan, input: a } };
  }
  /** Time converter: UTC, Madrid and the user's zone + chat timestamp snippets. */
  function time({ when = "", tz = "Europe/Madrid", lang = "es" } = {}) {
    const ms = typeof when === "number" ? when : parseWhen(when, tz, now());
    const table = timeTable(ms, { tz, lang });
    return { text: timeText(table, lang), ok: !!table, data: table || { zones: [] } };
  }
  /** Series explorer: filter by class / category / license / name; one match -> its 12 weeks. */
  async function series({ query = "", cls = null, category = "", license = "", week = null, lang = "es" } = {}) {
    let data;
    try { data = await site.schedule(); } catch { return down(lang, R.calendar); }
    const cur = weekIndexFor(data.schedule, now());
    const wk = week ? Math.max(1, Math.min(12, Number(week))) : cur.index + 1;
    const all = seriesCatalog(data.schedule);
    const list = filterSeries(all, { cls: cls || "", category, license, query });
    const exact = query ? list.filter((s) => norm(s.name) === norm(query)) : [];
    const one = exact.length === 1 ? exact[0] : list.length === 1 ? list[0] : null;
    const L = lang === "en";
    if (one) {
      const lines = one.weeks.map((w) => (w.week === wk ? "▸ " : "• ") + (L ? "W" : "S") + w.week + " · " + w.track + (w.duration && /\d/.test(w.duration) ? " · " + w.duration : ""));
      return { text: "**" + one.name + "**" + (one.license ? " · " + (L ? "License " : "Licencia ") + one.license : "") + "\n" + lines.join("\n") + "\n" + abs(R.calendar), ok: true, data: { week: wk, season: data.schedule.season || "", total: 1, detail: one, items: [one].map(({ weeks, ...x }) => ({ ...x, track: (weeks[wk - 1] || {}).track || "" })) } };
    }
    if (!list.length) return { text: L ? "No series match that filter." : "Ninguna serie coincide con ese filtro.", ok: true, data: { week: wk, total: 0, items: [] } };
    const items = list.map(({ weeks, ...x }) => ({ ...x, track: (weeks[wk - 1] || {}).track || "", duration: (weeks[wk - 1] || {}).duration || "" }));
    return { text: "**" + (L ? "Series · week " : "Series · semana ") + wk + "**\n" + items.slice(0, 12).map((x) => "• **" + x.name + "** · " + x.track).join("\n") + (items.length > 12 ? "\n+" + (items.length - 12) : ""), ok: true, data: { week: wk, season: data.schedule.season || "", total: items.length, items } };
  }
  /** Community news (X connector). Off -> friendly note. */
  async function newsCmd({ sim = "", type = "", lang = "es", limit = 6 } = {}) {
    if (!news || !news.enabled) return { text: lang === "en" ? "Community news isn't connected yet." : "Las novedades de la comunidad aún no están conectadas.", ok: false, data: { items: [] } };
    const list = await news.latest({ sim, type, limit });
    return { text: "**" + (lang === "en" ? "Community news" : "Novedades de la comunidad") + "**\n" + news.format(list, lang), ok: true, data: { items: list } };
  }

  /** Quick commands work without AI in any channel ("/semana", "week", "setup porsche spa", "consejo lluvia"...). */
  function detectIntent(q) {
    const s = norm(q.replace(/^\//, ""));
    let m;
    if (/^(ayuda|help|start|inicio)$/.test(s)) return { kind: "help" };
    if (/^(semana|week|this week|esta semana)$/.test(s) || /^(semana|week) \d{1,2}$/.test(s)) return { kind: "week", week: Number((s.match(/\d+/) || [])[0]) || null };
    if (/^(proxima( carrera)?|next( race)?|proxima-carrera)$/.test(s) || /^(proxima carrera|next race)\b/.test(s)) return { kind: "next" };
    if (/^(endurance|resistencia)$/.test(s)) return { kind: "endurance" };
    if ((m = s.match(/^(consejo|tip)( (.+))?$/))) { const w = m[3] || ""; const topic = Object.keys(TOPIC_WORDS).find((k) => TOPIC_WORDS[k].test(w)) || ""; return { kind: "tip", topic }; }
    if ((m = q.trim().replace(/^\//, "").match(/^setups?\s+(.+)$/i))) {
      const rest = m[1].trim();
      const at = rest.split(/\s+(?:en|at|@|in)\s+/i);
      if (at.length > 1) return { kind: "setup", car: at[0], track: at.slice(1).join(" ") };
      const words = rest.split(/\s+/);
      return { kind: "setup", car: words.length > 1 ? words.slice(0, -1).join(" ") : rest, track: words.length > 1 ? words[words.length - 1] : "", raw: rest };
    }
    if (/^setups?$/.test(s)) return { kind: "setup", car: "", track: "" };
    if ((m = q.trim().replace(/^\//, "").match(/^(?:combustible|fuel|gasolina|calcular combustible|fuel calc)(?:\s+(.*))?$/i))) return { kind: "fuel", text: (m[1] || "").trim() };
    if ((m = q.trim().replace(/^\//, "").match(/^(?:hora|time|convertir hora|convert time|conversor)\s+(.+)$/i))) return { kind: "time", when: m[1].trim() };
    if ((m = q.trim().replace(/^\//, "").match(/^(?:serie|series|explorar series|series explorer)(?:\s+(.+))?$/i))) return { kind: "series", query: (m[1] || "").trim() };
    if ((m = s.match(/^(novedades|news)( (.+))?$/))) {
      const w = (m[3] || "").trim();
      const sims = news && news.sims ? news.sims() : [];
      const sim = w ? sims.find((id) => id === w || norm(news.simLabel(id)) === w) || "" : "";
      return { kind: "news", sim };
    }
    return null;
  }
  async function runIntent(intent, p) {
    const lang = p.lang, cls = p.prefs.cls, tz = p.tz;
    if (intent.kind === "help") return help(lang);
    if (intent.kind === "week") return week({ cls, week: intent.week, lang, tz });
    if (intent.kind === "next") return nextRace({ cls, lang, tz });
    if (intent.kind === "endurance") return endurance({ lang, tz });
    if (intent.kind === "news") return newsCmd({ sim: intent.sim, lang });
    if (intent.kind === "fuel") return fuel({ text: intent.text || "", lang });
    if (intent.kind === "time") return time({ when: intent.when, tz, lang });
    if (intent.kind === "series") return series({ query: intent.query, cls: intent.query ? null : cls, lang });
    if (intent.kind === "tip") return tip({ topic: intent.topic, lang, cls, seed: p.name });
    if (intent.kind === "setup") {
      let r = await setup({ car: intent.car || p.prefs.car || "", track: intent.track, lang });
      if (intent.raw && !(r.data && r.data.exact) && (!r.data || !r.data.matches || !r.data.matches.length)) r = await setup({ car: intent.raw, track: "", lang });
      return r;
    }
    return null;
  }
  /**
   * One message in, one answer out, for any channel. key = rate-limit bucket (user id, IP...).
   * Returns { text, source: "command" | "ai" | "local" | "rate" }.
   */
  async function reply({ key = "anon", profile = {}, text = "", history = [] } = {}) {
    const p = normalizeProfile(profile);
    const q = cleanText(text, maxQ());
    if (!q) return { ...help(p.lang), source: "command" };
    const intent = detectIntent(q);
    if (intent) return { ...(await runIntent(intent, p)), source: "command", kind: intent.kind };
    if (ai.enabled()) {
      if (!ai.rateOk(key)) return { text: et(p.lang, "rate"), ok: false, source: "rate" };
      const context = await buildGrounding({ site, knowledge, prefs: p.prefs, lang: p.lang, question: q, now: now(), origin, news });
      const hist = (Array.isArray(history) ? history : []).slice(-6).filter((h) => h && (h.role === "user" || h.role === "assistant")).map((h) => ({ role: h.role, content: cleanText(h.content, 600) })).filter((h) => h.content);
      const out = await ai.chat([{ role: "system", content: buildSystemPrompt({ name: p.name, lang: p.lang, prefs: p.prefs, tz: p.tz, context }) }, ...hist, { role: "user", content: q }]);
      if (out) return { text: out.slice(0, 1800), ok: true, source: "ai" };
    }
    return { ...(await search({ question: q, lang: p.lang })), source: "local" };
  }
  /** Weekly digest text: this week's series per class (for Monday announcements). */
  async function digest({ lang = "es" } = {}) {
    let data;
    try { data = await site.schedule(); } catch { return null; }
    const v0 = weekView(data.schedule, now(), null, null);
    const parts = ["**" + et(lang, "digestTitle", { week: v0.week, season: data.schedule.season || "" }) + "**"];
    for (const cls of CLASSES) {
      const v = weekView(data.schedule, now(), cls, null);
      if (!v.rows.length) continue;
      parts.push("__" + cls + "__\n" + v.rows.slice(0, 6).map((r) => "• " + r.series + " · " + r.track).join("\n"));
    }
    const ev = upcomingEvents(data.calendar, now(), { limit: 3 }).filter((e) => e.startMs < v0.endMs + 7 * DAY);
    if (ev.length) parts.push("__" + et(lang, "next") + "__\n" + ev.map((e) => "• " + e.title + " · " + e.startUtc.replace("T", " ").slice(0, 16) + " UTC").join("\n"));
    if (news && news.enabled) {
      try {
        const l = await news.latest({ limit: 5, sinceMs: now() - 7 * DAY });
        if (l.length) parts.push("__" + (lang === "en" ? "Community news" : "Novedades de la comunidad") + "__\n" + l.map((it) => "• " + it.text.slice(0, 120) + " " + it.url).join("\n"));
      } catch {}
    }
    parts.push(abs(R.calendar));
    return { text: parts.join("\n\n").slice(0, 1900), week: v0.week, season: data.schedule.season || "" };
  }
  return { reply, week, nextRace, endurance, setup, tip, search, help, digest, fuel, time, series, news: newsCmd, newsFeed: news, detectIntent, ai, site, knowledge, origin, abs };
}

// ---------------------------------------------------------------- tools shared by every channel (pure, offline)
const num = (s) => { const n = Number(String(s ?? "").replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const ceil1 = (x) => Math.ceil(x * 10 - 1e-9) / 10;
/** "1:40.5" | "100.5" | "100s" | "1m40s" -> seconds, or NaN. */
export function parseLapTime(s) {
  const t = String(s ?? "").trim().toLowerCase().replace(",", ".");
  let m;
  if ((m = t.match(/^(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = t.match(/^(\d{1,2})m\s*(\d{1,2}(?:\.\d+)?)s?$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = t.match(/^(\d+(?:\.\d+)?)\s*s?$/))) return Number(m[1]);
  return NaN;
}
/**
 * Fuel and stint plan. Timed race: laps = floor(minutes*60 / lapSec) + 1 (the lap that starts before the flag still counts).
 * fuel = (laps + safetyLaps) * perLap, rounded up to 0.1 L. With a tank: laps per full tank, stints, pit stops and fuel per stint.
 */
export function fuelPlan({ minutes = 0, laps = 0, lapSec = 0, perLap = 0, tank = 0, safetyLaps = 1 } = {}) {
  minutes = num(minutes) || 0; laps = Math.floor(num(laps) || 0); lapSec = num(lapSec) || 0; perLap = num(perLap) || 0; tank = num(tank) || 0;
  safetyLaps = Math.max(0, Math.min(10, Math.floor(num(safetyLaps) || 0)));
  if (!(perLap > 0 && perLap < 50)) return { ok: false, error: "perLap" };
  if (!(laps > 0) && !(minutes > 0 && lapSec > 0)) return { ok: false, error: "length" };
  if (laps > 2000 || minutes > 2880 || (lapSec && (lapSec < 10 || lapSec > 1200)) || tank < 0 || tank > 1000) return { ok: false, error: "range" };
  const raceLaps = laps > 0 ? laps : Math.floor((minutes * 60) / lapSec) + 1;
  const totalLaps = raceLaps + safetyLaps;
  const fuel = ceil1(totalLaps * perLap);
  const lapsPerTank = tank > 0 ? Math.floor(tank / perLap + 1e-9) : totalLaps;
  if (lapsPerTank < 1) return { ok: false, error: "tank" };
  const plan = [];
  for (let left = totalLaps, i = 1; left > 0; i++) { const l = Math.min(lapsPerTank, left); plan.push({ stint: i, laps: l, fuel: ceil1(l * perLap) }); left -= l; }
  const raceMin = laps > 0 ? (lapSec > 0 ? Math.round((laps * lapSec) / 60) : null) : minutes;
  return { ok: true, raceLaps, safetyLaps, totalLaps, perLap, tank: tank || null, lapSec: lapSec || null, raceMin, fuel, lapsPerTank: tank > 0 ? lapsPerTank : null, stints: plan.length, stops: plan.length - 1, fuelStart: plan[0].fuel, plan };
}
/** Free text -> fuelPlan args. "60m 1:40 2.5 100", "25 vueltas 1:40.2 2.8 tank 60 seguridad 2", "1h30 100s 3.1l". */
export function parseFuelQuery(text) {
  let s = " " + String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(\d),(\d)/g, "$1.$2") + " ";
  const a = {}; let m;
  const take = (rx, f) => { const r = s.match(rx); if (r) { f(r); s = s.replace(r[0], " "); return true; } return false; };
  take(/\b(?:deposito|tanque|tank)\s*:?\s*(\d+(?:\.\d+)?)\s*l?\b/, (r) => (a.tank = Number(r[1])));
  take(/\b(?:seguridad|safety|extra|margen|margin)\s*:?\s*(\d+)\b/, (r) => (a.safetyLaps = Number(r[1])));
  take(/\b(?:consumo|consumption|cons)\s*:?\s*(\d+(?:\.\d+)?)\b/, (r) => (a.perLap = Number(r[1])));
  take(/\b(\d+(?:\.\d+)?)\s*(?:l\/v(?:uelta)?|l\/lap|lpv|lpl)\b/, (r) => (a.perLap = Number(r[1])));
  take(/\b(\d+)\s*h\s*(\d{1,2})\b(?!\s*(?:s|:))/, (r) => (a.minutes = Number(r[1]) * 60 + Number(r[2])));
  take(/\b(\d+(?:\.\d+)?)\s*(?:h|horas?|hours?)\b/, (r) => (a.minutes = Math.round(Number(r[1]) * 60)));
  take(/\b(\d+)\s*(?:m|min|mins|minutos|minutes)\b/, (r) => (a.minutes = Number(r[1])));
  take(/\b(\d+)\s*(?:v|vueltas?|laps?)\b/, (r) => (a.laps = Number(r[1])));
  take(/\b(\d{1,2}:\d{1,2}(?:\.\d+)?)\b/, (r) => (a.lapSec = parseLapTime(r[1])));
  take(/\b(\d{1,2}m\d{1,2}(?:\.\d+)?s?)\b/, (r) => (a.lapSec = parseLapTime(r[1])));
  take(/\b(\d+(?:\.\d+)?)\s*s\b/, (r) => (a.lapSec = Number(r[1])));
  const bare = [...s.matchAll(/(?:^|\s)(\d+(?:\.\d+)?)\s*l?(?=\s)/g)].map((x) => Number(x[1]));
  for (const k of ["perLap", "tank", "safetyLaps"]) if (a[k] === undefined && bare.length) a[k] = bare.shift();
  if (a.safetyLaps === undefined) a.safetyLaps = 1;
  return a;
}
const FT = {
  es: { title: "Combustible y stints", laps: "{n} vueltas de carrera + {s} de seguridad", total: "Combustible total: **{f} L** ({p} L/vuelta)", start: "Carga al inicio: **{f} L**", one: "Cabe en un depósito: sin paradas por combustible.", stints: "{n} stints · {p} {pw} · {l} vueltas por depósito de {t} L", stop1: "parada", stopN: "paradas", stint: "Stint {i}: {l} vueltas · {f} L", need: "Dime duración (60m, 1h30 o 25 vueltas), tiempo por vuelta (1:40.5), consumo por vuelta y depósito. Ejemplo: «combustible 60m 1:40 2.5 100».", err: "Revisa los datos: hace falta consumo por vuelta y la duración (en minutos con tiempo por vuelta, o en vueltas)." },
  en: { title: "Fuel and stints", laps: "{n} race laps + {s} safety", total: "Total fuel: **{f} L** ({p} L/lap)", start: "Fuel at the start: **{f} L**", one: "Fits in one tank: no fuel stops.", stints: "{n} stints · {p} {pw} · {l} laps per {t} L tank", stop1: "stop", stopN: "stops", stint: "Stint {i}: {l} laps · {f} L", need: "Give me length (60m, 1h30 or 25 laps), lap time (1:40.5), fuel per lap and tank size. Example: \"fuel 60m 1:40 2.5 100\".", err: "Check the numbers: I need fuel per lap and the length (minutes plus lap time, or laps)." },
};
const ft = (lang, k, v = {}) => String(FT[lang === "en" ? "en" : "es"][k]).replace(/\{(\w+)\}/g, (_, n) => (v[n] != null ? String(v[n]) : ""));
export function fuelText(p, lang = "es") {
  if (!p || !p.ok) return ft(lang, p && p.error ? "err" : "need") + (p && p.error ? "\n" + ft(lang, "need") : "");
  const out = ["**" + ft(lang, "title") + "**", ft(lang, "laps", { n: p.raceLaps, s: p.safetyLaps }), ft(lang, "total", { f: p.fuel.toFixed(1), p: p.perLap })];
  if (!p.tank || p.stints === 1) out.push(ft(lang, "start", { f: p.fuelStart.toFixed(1) }), ft(lang, "one"));
  else { out.push(ft(lang, "stints", { n: p.stints, p: p.stops, pw: ft(lang, p.stops === 1 ? "stop1" : "stopN"), l: p.lapsPerTank, t: p.tank })); for (const s of p.plan) out.push("• " + ft(lang, "stint", { i: s.stint, l: s.laps, f: s.fuel.toFixed(1) })); }
  return out.join("\n");
}

/** One instant in several zones + chat timestamp snippets. */
export function timeTable(utcMs, { tz = "Europe/Madrid", lang = "es" } = {}) {
  if (!Number.isFinite(utcMs)) return null;
  const zones = [...new Set(["UTC", "Europe/Madrid", isValidTimeZone(tz) ? tz : "Europe/Madrid"])];
  const fmt = (z) => new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", { timeZone: z, weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(utcMs));
  return { utcMs, iso: new Date(utcMs).toISOString(), zones: zones.map((z) => ({ tz: z, text: fmt(z) })), snippets: ["F", "f", "t", "R"].map((s) => ({ style: s, code: discordTs(utcMs, s) })) };
}
/** "2026-12-18 19:00" (in tz) | "2026-12-18T18:00Z" | "19:00" (today in tz) | "... utc" -> UTC ms or null. */
export function parseWhen(text, tz = "Europe/Madrid", nowMs = Date.now()) {
  let s = String(text || "").trim();
  if (!s) return null;
  let zone = isValidTimeZone(tz) ? tz : "Europe/Madrid";
  const z = s.match(/\s+([A-Za-z_]+\/[A-Za-z_/]+|utc|gmt|z)$/i);
  if (z) { const cand = /^(utc|gmt|z)$/i.test(z[1]) ? "UTC" : z[1]; if (isValidTimeZone(cand)) { zone = cand; s = s.slice(0, z.index).trim(); } }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) { const ms = Date.parse(s); return Number.isFinite(ms) ? ms : null; }
  let m = s.match(/^(\d{1,2})[:h.](\d{2})$/);
  if (m) {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(nowMs));
    s = day + " " + m[1].padStart(2, "0") + ":" + m[2];
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})$/);
  if (m) s = m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") + " " + m[4].padStart(2, "0") + ":" + m[5];
  return parseLocalDateTime(s.replace("T", " "), zone);
}
export function timeText(t, lang = "es") {
  if (!t) return lang === "en" ? "Give me a date and time: \"time 2026-12-18 19:00\" (your zone), add \"utc\" or a zone like America/New_York at the end." : "Dime fecha y hora: «hora 2026-12-18 19:00» (tu zona); añade «utc» o una zona como America/New_York al final.";
  return "**" + (lang === "en" ? "Time converter" : "Conversor horario") + "**\n" + t.zones.map((z) => "• " + z.tz + ": " + z.text).join("\n") + "\n" + (lang === "en" ? "Chat timestamp" : "Marca de tiempo para el chat") + ": " + t.snippets[0].code + " · " + t.snippets[3].code;
}

/** Season series as a catalogue: license letter (R/D/C/B/A), category, 12 weeks with tracks. */
export function licenseLetter(text) { const m = String(text || "").match(/^\s*(Rookie|Class\s+([A-DP]))/i); return m ? (m[2] ? m[2].toUpperCase() : "R") : ""; }
export function seriesCatalog(schedule) {
  return (schedule && schedule.series ? schedule.series : []).map((s) => ({
    id: s.id || norm(s.name).replace(/ /g, "-"), name: String(s.name || "").replace(/ - \d{4} Season \d+$/i, ""), category: s.category || "", license: licenseLetter(s.license), licenseText: s.license || "", featured: !!s.featured, cars: s.cars || [],
    classes: CLASSES.filter((c) => seriesMatchesClass(s, c)),
    weeks: (s.weeks || []).map((w, i) => ({ week: w.week_num || i + 1, start: w.start_date || "", track: w.track_name + (w.config && !/^\s*$/.test(w.config) ? " · " + w.config : ""), duration: w.duration || "" })),
  }));
}
export function filterSeries(list, { cls = "", category = "", license = "", query = "" } = {}) {
  const q = norm(query);
  return list.filter((s) => (!cls || s.classes.includes(cls)) && (!category || norm(s.category).includes(norm(category))) && (!license || s.license === String(license).toUpperCase()) && (!q || q.split(" ").every((w) => norm(s.name + " " + s.cars.join(" ")).includes(w))))
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- agenda helpers shared by every channel
/** Google Calendar / Outlook "add event" links (no account or API needed). */
export function calendarLinks({ title, startMs, endMs, details = "", url = "" }) {
  const g = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = endMs || startMs + 3600000;
  const text = details + (url ? (details ? "\n" : "") + url : "");
  const google = "https://calendar.google.com/calendar/render?" + new URLSearchParams({ action: "TEMPLATE", text: title, dates: g(startMs) + "/" + g(end), details: text }).toString();
  const outlook = "https://outlook.live.com/calendar/0/deeplink/compose?" + new URLSearchParams({ path: "/calendar/action/compose", rru: "addevent", subject: title, startdt: new Date(startMs).toISOString(), enddt: new Date(end).toISOString(), body: text }).toString();
  return { google, outlook };
}
const b64url = (bytes) => { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
/** Per-user calendar feed token: "<userKey>.<HMAC-SHA256(secret, 'ics:'+userKey)>" (Web Crypto; works in Node and Workers). */
export async function feedToken(secret, userKey) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(secret)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("ics:" + userKey));
  return encodeURIComponent(userKey) + "." + b64url(sig).slice(0, 32);
}
export async function verifyFeedToken(secret, token) {
  const raw = String(token || "");
  const i = raw.lastIndexOf(".");
  if (!secret || i < 1) return null;
  let userKey;
  try { userKey = decodeURIComponent(raw.slice(0, i)); } catch { return null; }
  const expected = await feedToken(secret, userKey);
  return safeEqual(expected, raw) ? userKey : null;
}
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
