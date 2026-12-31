/**
 * Muntrume Assistant · Discord adapter (slash commands, components, mentions). Shared logic: ./assistant/core.mjs.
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
import { ASSISTANT_NAME, COLOR, CLASSES, DAY, TEXTS, tr, cleanText, displayName, userIdOf, norm, hashStr, resolveLang, pickLang, LANG_LABELS, isValidTimeZone, tzOffsetMs, parseLocalDateTime, formatInTz, discordTs, createMemoryStore, SiteDownError, seriesMatchesClass, weekIndexFor, weekView, eventMatchesClass, upcomingEvents, setupCars, findCar, scoreMatch, autocompleteChoices, sameTrack, icsDate, icsEsc, buildIcs, searchKnowledge, DEFAULT_AI_MODEL, createAi, buildGrounding, buildSystemPrompt, TIP_TOPICS, normalizeProfile, createEngine, calendarLinks, feedToken, verifyFeedToken, safeEqual, fuelPlan, fuelText, parseLapTime, parseWhen, timeTable, timeText } from "./assistant/core.mjs";
import { loadSiteLinks, createFileStore, loadKnowledge, createSiteData, fileDisk, loadXSources } from "./assistant/node-io.mjs";
import { createXFeed } from "./assistant/x.mjs";
import { dict } from "../src/i18n/dict.mjs";
import { detectMessageLang, suppressLinkPreviews } from "../discord-bot/inactivity-watcher.mjs";
import { formatChannelGuide } from "../discord-bot/channel-structure.mjs";
import { RADIO_CATEGORIES, RADIO_VISIBILITY, buildRadioTipPayload, handleRadioTipComponent, normalizeRadioCategory, getCategoryPool } from "../discord-bot/radio-tips.mjs";
import { askMuntrumeAi, createIracingFeed } from "../discord-bot/iracing-feed.mjs";
import { buildWeeklySetupsReply } from "../discord-bot/weekly-setups.mjs";
import { buildConversationalReply, detectChatLang } from "../workers/muntru-bot/teammate.mjs";
import { buildServerGuidePayload, handleOnboardingTestInteraction } from "../workers/muntru-bot/welcome-guide.mjs";
export * from "./assistant/core.mjs";
export { loadSiteLinks, createFileStore, loadKnowledge, createSiteData, fileDisk } from "./assistant/node-io.mjs";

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
      opt(3, "idioma", "language", "Idioma de las respuestas", "Reply language", { choices: [{ name: "Español", value: "es" }, { name: "English", value: "en" }, { name: "Català", value: "ca" }] }),
      opt(3, "zona_horaria", "timezone", "Zona horaria (ej. Europe/Madrid)", "Timezone (e.g. Europe/Madrid)", { autocomplete: true, max_length: 64 }),
      opt(5, "recordatorios", "reminders", "Recibir recordatorios por DM", "Get DM reminders"),
    ] }),
    opt(1, "borrar", "delete", "Borrar tu perfil y recordatorios", "Delete your profile and reminders"),
  ] },
  { type: 1, ...L("semana", "week"), ...D("Briefing semanal 2027 S1 (GT Sprint, IMSA, NEC en W13 y Garage 61)", "2027 S1 weekly briefing (GT Sprint, IMSA, NEC in W13 & Garage 61)"), options: [
    opt(4, "semana", "week", "Semana concreta (1-12 regular, 13 NEC)", "Specific week (1-12 regular, 13 NEC)", { min_value: 1, max_value: 13 }),
    opt(3, "clase", "class", "Otra clase", "Another class", { choices: CLASS_CHOICES }),
  ] },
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
  { type: 1, ...L("novedades-setups", "setup-updates"), ...D("Último lote de setups 2027 S1 y cómo sincronizar Garage 61", "Latest 2027 S1 setups batch & how to sync Garage 61") },
  { type: 1, ...L("radar", "radar"), ...D("Radar simracing 2027 S1 (iRacing, YouTube, X, Reddit y BoP)", "2027 S1 simracing radar (iRacing, YouTube, X, Reddit & BoP)"), options: [
    opt(3, "fuente", "source", "Filtrar por fuente", "Filter by source", { choices: [
      { name: "Todas", value: "todas" },
      { name: "iRacing Oficial", value: "iracing" },
      { name: "YouTube", value: "youtube" },
      { name: "Reddit", value: "reddit" },
      { name: "BoP 2027 S1", value: "bop" },
    ] }),
    opt(5, "solo_para_mi", "private", "Responder solo para mí (efímero)", "Reply only to me (ephemeral)"),
  ] },
  { type: 1, ...L("rol", "role"), ...D("Activar o quitar tus roles abiertos (Fan o iRacing)", "Toggle your open roles (Fan or iRacing)"), options: [
    opt(3, "rol", "role", "Rol abierto a gestionar", "Open role to toggle", { required: true, choices: [
      { name: "Fan (Zona pública)", value: "fan" },
      { name: "iRacing (Series y práctica)", value: "iracing" },
    ] }),
    opt(3, "accion", "action", "Poner o quitar (por defecto alterna)", "Add or remove (defaults to toggle)", { choices: [
      { name: "Poner", value: "poner" },
      { name: "Quitar", value: "quitar" },
    ] }),
  ] },
  { type: 1, ...L("condiciones", "conditions"), ...D("Clima, temp. pista/aire, hora sim y formato de 2027 S1 (IMSA, GT Sprint, NEC)", "Weather, track/air temp, sim time & format for 2027 S1 (IMSA, GT Sprint, NEC)"), options: [
    opt(4, "semana", "week", "Semana (1-12 regular, 13 NEC)", "Week (1-12 regular, 13 NEC)", { min_value: 1, max_value: 13 }),
    opt(3, "serie", "series", "Filtrar por serie", "Filter by series", { choices: [
      { name: "Todas (IMSA + GT Sprint)", value: "todas" },
      { name: "IMSA", value: "imsa" },
      { name: "GT Sprint (GT3)", value: "gt_sprint" },
      { name: "NEC (Semana 13)", value: "nec" },
    ] }),
    opt(3, "circuito", "track", "Buscar por circuito (ej. Monza, Watkins, Paul Ricard)", "Search by track (e.g. Monza, Watkins, Paul Ricard)", { max_length: 80 }),
  ] },
  { type: 1, ...L("bop-laps", "bop-laps"), ...D("Tabla BoP semanal por serie y marca (A-Z) sin nombres de piloto, desde #laps", "Weekly BoP lap table by series & brand (A-Z), anonymous, from #laps"), options: [
    opt(3, "serie", "series", "Serie o categoría road 2027 S1 (GT3 primero)", "2027 S1 road series/category (GT3 first)", { autocomplete: true, max_length: 40 }),
    opt(3, "semana", "week", "Semana (W01..W12 regular, W13 NEC)", "Week (W01..W12 regular, W13 NEC)", { autocomplete: true, max_length: 20 }),
    opt(3, "circuito", "track", "Circuito (filtrado por semana/serie)", "Track (filtered by week/series)", { autocomplete: true, max_length: 80 }),
    opt(5, "solo_para_mi", "private", "Responder solo para mí (efímero; automático en #general)", "Reply only to me (ephemeral; automatic in #general)"),
  ] },
  { type: 1, ...L("endurance", "endurance"), ...D("Próximos eventos de resistencia", "Upcoming endurance events") },
  { type: 1, ...L("novedades", "news"), ...D("Novedades de la comunidad del simracing", "Sim-racing community news"), options: [opt(3, "sim", "sim", "Filtrar por simulador", "Filter by sim", { autocomplete: true, max_length: 20 }), opt(3, "tipo", "type", "Tipo de novedad", "News type", { choices: [["Actualización", "Update", "update"], ["Rumor", "Rumour", "leak"], ["Vídeo", "Video", "video"], ["Evento", "Event", "event"]].map(([es, en, v]) => ({ name: es, name_localizations: { "en-US": en, "en-GB": en }, value: v })) })] },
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
  { type: 1, ...L("consejo", "tip"), ...D("Radio real e historias de Alonso, resistencia y simracing", "Real race radio & stories: Alonso, endurance & simracing"), options: [
    opt(3, "visibilidad", "visibility", "Solo para mí (privado) o para todos en el canal", "Only for me (private) or for everyone in the channel", {
      choices: RADIO_VISIBILITY.map((v) => ({ name: v.es, name_localizations: { "en-US": v.en, "en-GB": v.en }, value: v.value })),
    }),
    opt(3, "tema", "topic", "Categoría de radio o historia (opcional)", "Radio or story category (optional)", {
      choices: RADIO_CATEGORIES.map((c) => ({ name: c.es, name_localizations: { "en-US": c.en, "en-GB": c.en }, value: c.value })),
    }),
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
    opt(3, "youtube_url", "youtube_url", "URL de YouTube (opcional)", "YouTube URL (optional)"),
    opt(3, "image_url", "image_url", "URL de imagen o miniatura (opcional)", "Image URL or thumbnail (optional)"),
  ] },
  { type: 1, ...L("combustible", "fuel"), ...D("Calculadora de combustible y stints", "Fuel and stint calculator"), options: [
    opt(10, "consumo", "fuel_per_lap", "Consumo por vuelta (L)", "Fuel per lap (L)", { required: true, min_value: 0.1, max_value: 49 }),
    opt(4, "minutos", "minutes", "Duración en minutos (carrera por tiempo)", "Length in minutes (timed race)", { min_value: 1, max_value: 2880 }),
    opt(3, "tiempo_vuelta", "lap_time", "Tiempo por vuelta, ej. 1:40.5", "Lap time, e.g. 1:40.5", { max_length: 12 }),
    opt(4, "vueltas", "laps", "Vueltas (carrera por vueltas)", "Laps (lap race)", { min_value: 1, max_value: 2000 }),
    opt(10, "deposito", "tank", "Depósito (L)", "Tank size (L)", { min_value: 1, max_value: 1000 }),
    opt(4, "seguridad", "safety_laps", "Vueltas de seguridad (por defecto 1)", "Safety laps (default 1)", { min_value: 0, max_value: 10 }),
  ] },
  { type: 1, ...L("hora", "time"), ...D("Convierte una hora de carrera a UTC, Madrid y tu zona", "Convert a race time to UTC, Madrid and your zone"), options: [
    opt(3, "cuando", "when", "AAAA-MM-DD HH:MM (tu zona) o HH:MM; añade utc al final si es UTC", "YYYY-MM-DD HH:MM (your zone) or HH:MM; add utc at the end for UTC", { required: true, max_length: 40 }),
  ] },
  { type: 1, ...L("ayuda", "help"), ...D("Todo lo que puede hacer el asistente", "Everything the assistant can do") },
  { type: 1, ...L("probar", "test"), ...D("Prueba el bot al instante (DM o servidor)", "Test the bot right away (DM or server)"), options: [
    opt(3, "mensaje", "message", "Texto de prueba opcional", "Optional test text", { max_length: 120 }),
  ] },
  { type: 1, ...L("estado", "status"), ...D("Estado del bot, idioma, modo DM/servidor y enlaces", "Bot status, language, DM/server mode and links") },
  { type: 1, ...L("rapido", "quick"), ...D("Enlaces rápidos sin vista previa gigante", "Quick links without giant link previews"), options: [
    opt(3, "destino", "target", "Sección concreta (opcional)", "Specific section (optional)", {
      choices: [
        { name: "Setups", value: "setups" },
        { name: "Calendario / Schedule", value: "calendario" },
        { name: "Endurance", value: "endurance" },
        { name: "Skins", value: "skins" },
        { name: "Recursos / Resources", value: "recursos" },
        { name: "Bot (bot.muntru.me)", value: "bot" },
      ],
    }),
  ] },
  { type: 1, ...L("salud", "health"), ...D("Comprobación rápida de salud de bot.muntru.me", "Quick health check for bot.muntru.me") },
  { type: 1, ...L("canales", "channels"), ...D("Guía limpia de canales del servidor (sin previews)", "Clean server channel guide (no link previews)") },
  { type: 1, ...L("preguntar", "ask-ai"), ...D("Consulta a Muntrume AI (ai.muntru.me) en DM o servidor", "Ask Muntrume AI (ai.muntru.me) in DM or server"), options: [
    opt(3, "consulta", "query", "Tu pregunta sobre simracing, setups o estrategia", "Your simracing, setup or strategy question", { required: true, max_length: 300 }),
    opt(3, "visibilidad", "visibility", "Solo para mí o para todos", "Only for me or for everyone", {
      choices: RADIO_VISIBILITY.map((v) => ({ name: v.es, name_localizations: { "en-US": v.en, "en-GB": v.en }, value: v.value })),
    }),
  ] },
  { type: 1, ...L("iracing", "iracing"), ...D("Estado en vivo de iRacing, parches y novedades X.com", "Live iRacing server status, patches & X.com updates"), options: [
    opt(3, "seccion", "section", "Todo, solo estado o solo novedades", "All, status only or news only", {
      choices: [
        { name: "Todo / All", value: "all" },
        { name: "Estado servidores / Server status", value: "estado" },
        { name: "Novedades X.com / News", value: "noticias" },
      ],
    }),
  ] },
  { type: 1, ...L("setups", "setups"), ...D("Acceso rápido a la bóveda de setups sin previews", "Quick access to the setup vault without link previews") },
  { type: 1, ...L("laps", "laps"), ...D("Tabla BoP y vueltas de la semana, sin nombres de piloto", "Weekly BoP lap table, no driver names"), options: [
    opt(3, "serie", "series", "Serie o categoría road 2027 S1 (GT3 primero)", "2027 S1 road series/category (GT3 first)", { autocomplete: true, max_length: 40 }),
    opt(3, "semana", "week", "Semana (W01..W12 regular, W13 NEC)", "Week (W01..W12 regular, W13 NEC)", { autocomplete: true, max_length: 20 }),
    opt(3, "circuito", "track", "Circuito (filtrado por semana/serie)", "Track (filtered by week/series)", { autocomplete: true, max_length: 80 }),
  ] },
  { type: 1, ...L("tracks", "tracks"), ...D("Circuitos de esta semana y del catálogo", "This week's tracks and the catalogue") },
  { type: 1, ...L("cars", "cars"), ...D("Coches del catálogo de setups", "Cars in the setups catalogue") },
  { type: 1, ...L("guia", "guide"), ...D("Guía corta del servidor: canales, normas, setups y comandos", "Short server guide: channels, rules, setups and commands") },
  { type: 1, ...L("onboarding", "onboarding"), ...D("Onboarding del servidor", "Server onboarding"), options: [
    opt(1, "test", "test", "Prueba el flujo sin asignar roles", "Dry-run the flow without assigning roles"),
  ] },
];
for (const c of ASSISTANT_COMMANDS) {
  if (c.name !== "evento-servidor") {
    c.dm_permission = true;
    c.contexts = [0, 1, 2];
    c.integration_types = [0, 1];
  }
  for (const o of c.options || []) { if (!o.name_localizations) delete o.name_localizations; for (const p of o.options || []) if (!p.name_localizations) delete p.name_localizations; }
}
export const ASSISTANT_COMMAND_NAMES = ASSISTANT_COMMANDS.map((c) => c.name);

const HELP_CA = {
  perfil: "desar · veure · esborrar", semana: "sèries de la teva classe aquesta setmana", calendario: "qualsevol setmana de la temporada",
  "proxima-carrera": "propera cursa a la teva hora", setup: "setup per cotxe i circuit", "setups-semana": "setups de la setmana per al teu cotxe",
  "novedades-setups": "últim lot de setups i sincronització Garage 61", radar: "novetats road/GT3/IMSA/NEC", rol: "activar o treure rols oberts (Fan / iRacing)",
  condiciones: "clima, temperatura de pista/aire, hora sim i format per esdeveniment", "bop-laps": "taula BoP de millors temps per marca (A-Z) des de #laps",
  endurance: "esdeveniments de resistència", novedades: "novetats de la comunitat", recordatorio: "avisos per DM abans de córrer",
  consejo: "ràdios de cursa (resistència, trànsit, simracing) · privat/públic", pregunta: "cerca a la documentació", enlaces: "skins · recursos · docs · api",
  agenda: "apunta curses, avisos i .ics", combustible: "combustible, stints i parades", hora: "hora de cursa en UTC, Madrid i la teva zona",
  "evento-servidor": "staff: esdeveniment del servidor", probar: "prova ràpida del bot (DM i servidor)", estado: "estat del bot, idioma i accessos ràpids",
  rapido: "enllaços ràpids sense previsualització", salud: "salut ràpida de bot.muntru.me (0 D1)", canales: "guia de canals del servidor",
  preguntar: "consulta a Muntrume AI (ai.muntru.me)", iracing: "estat dels servidors d'iRacing i novetats", setups: "accés directe als setups", alta: "demanar l'alta a l'equip",
  laps: "taula BoP i voltes de la setmana", tracks: "circuits d'aquesta setmana", cars: "cotxes del catàleg", guia: "guia curta del servidor", onboarding: "prova del flux d'entrada",
};
const HELP = [
  ["perfil", "profile", "set · ver · borrar", "set · view · delete"],
  ["semana", "week", "series de tu clase esta semana", "your class's series this week"],
  ["calendario", "calendar", "cualquier semana de la temporada", "any week of the season"],
  ["proxima-carrera", "next-race", "próximo evento en tu hora", "next event in your time"],
  ["setup", "setup", "setup por coche y circuito", "setup by car and track"],
  ["setups-semana", "weekly-setups", "setups de la semana para tu coche", "this week's setups for your car"],
  ["novedades-setups", "setup-updates", "último lote de setups y sincronización Garage 61", "latest setups batch & Garage 61 sync"],
  ["radar", "radar", "novedades road/GT3/IMSA/NEC de iRacing, YouTube, X y Reddit", "road/GT3/IMSA/NEC updates from iRacing, YouTube, X & Reddit"],
  ["rol", "role", "activar o quitar roles abiertos (Fan / iRacing)", "toggle open roles (Fan / iRacing)"],
  ["condiciones", "conditions", "clima, temp. pista/aire, hora sim y formato por evento 2027 S1", "weather, track/air temp, sim time & format per 2027 S1 event"],
  ["bop-laps", "bop-laps", "tabla BoP de mejores tiempos por marca (A-Z) desde #laps", "BoP best lap table by brand (A-Z) from #laps"],
  ["endurance", "endurance", "eventos de resistencia", "endurance events"],
  ["novedades", "news", "novedades de la comunidad", "community news"],
  ["recordatorio", "reminder", "avisos por DM antes de correr", "DM reminders before racing"],
  ["consejo", "tip", "radios de carrera (resistencia, tráfico, simracing) · privado/público", "race radio (endurance, traffic, simracing) · private/public"],
  ["pregunta", "ask", "busca en docs y FAQ", "search docs and FAQ"],
  ["enlaces", "links", "skins · recursos · docs · api", "skins · resources · docs · api"],
  ["agenda", "agenda", "apunta carreras, avisos y .ics", "add races, reminders and .ics"],
  ["combustible", "fuel", "combustible, stints y paradas", "fuel, stints and stops"],
  ["hora", "time", "hora de carrera en UTC, Madrid y tu zona", "race time in UTC, Madrid and your zone"],
  ["evento-servidor", "server-event", "staff: evento del servidor", "staff: server event"],
  ["probar", "test", "prueba rápida del bot (DM y servidor)", "quick bot self-test (DM & server)"],
  ["estado", "status", "estado del bot, idioma y accesos rápidos", "bot status, language and quick links"],
  ["rapido", "quick", "enlaces rápidos sin preview (setups, calendario, skins, endurance)", "quick no-preview links (setups, schedule, skins, endurance)"],
  ["salud", "health", "salud rápida de bot.muntru.me (0 D1)", "quick health check for bot.muntru.me (0 D1)"],
  ["canales", "channels", "guía limpia de canales del servidor", "clean server channel guide"],
  ["preguntar", "ask-ai", "consulta a Muntrume AI (ai.muntru.me)", "ask Muntrume AI (ai.muntru.me)"],
  ["iracing", "iracing", "estado de servidores iRacing y novedades X.com", "iRacing server status & X.com updates"],
  ["setups", "setups", "acceso directo a la bóveda de setups (<url>)", "direct access to the setup vault (<url>)"],
  ["laps", "laps", "tabla BoP y vueltas de la semana", "weekly BoP lap table"],
  ["tracks", "tracks", "circuitos de esta semana", "this week's tracks"],
  ["cars", "cars", "coches del catálogo de setups", "cars in the setups catalogue"],
  ["guia", "guide", "guía corta del servidor", "short server guide"],
  ["onboarding", "onboarding", "prueba del flujo de entrada", "dry-run the join flow"],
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

export function createAssistant({ env = {}, store = createMemoryStore(), site, knowledge, links, now = () => Date.now(), fetchImpl = globalThis.fetch, news } = {}) {
  if (news === undefined) news = env.X_BEARER_TOKEN ? createXFeed({ env, config: loadXSources(), fetchImpl, now, disk: env.ASSISTANT_DATA_DIR ? fileDisk(env.ASSISTANT_DATA_DIR) : null }) : null;
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  const botUrl = String(env.PUBLIC_BOT_ORIGIN || env.BOT_PUBLIC_URL || "https://bot.muntru.me").replace(/\/+$/, "");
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
  const embed = (c, title, description, fields = [], extra = {}) => {
    if (extra && extra.url) {
      return { embeds: [{ title, description: suppressLinkPreviews(String(description || "")).slice(0, 4000), color: COLOR, fields: fields.slice(0, 25), footer: { text: tr(c.lang, "footer") }, ...extra }], allowed_mentions: { parse: [] } };
    }
    const parts = [];
    if (title) parts.push("**" + title + "**");
    if (description) parts.push(suppressLinkPreviews(String(description)));
    if (fields && fields.length) {
      parts.push(fields.slice(0, 25).map((f) => "• **" + f.name + ":** " + suppressLinkPreviews(String(f.value || ""))).join("\n"));
    }
    return { content: parts.join("\n").slice(0, 1950), flags: 4, allowed_mentions: { parse: [] } };
  };
  const reply = (payload, ephemeral = true) => {
    const baseFlags = Number(payload && payload.flags) || 0;
    const flags = ephemeral ? (baseFlags | 64) : (baseFlags || undefined);
    return { response: { type: 4, data: { ...payload, ...(flags !== undefined ? { flags } : {}) } } };
  };
  const deferred = (interaction, build, ephemeral = true) => ({
    response: { type: 5, data: ephemeral ? { flags: 64 } : {} },
    after: async (api) => {
      const payload = await build();
      await api("PATCH", "/webhooks/" + env.DISCORD_APPLICATION_ID + "/" + interaction.token + "/messages/@original", payload);
    },
    build,
  });
  const siteDown = (c, url) => embed(c, ASSISTANT_NAME, c.t("siteDown") + "\n" + abs(url));
  const staleNote = (c, stale) => (stale ? "\n\n_" + c.t("stale") + "_" : "");

  // ---- profile
  function profileFields(c, p) {
    const v = (x) => x || c.t("unset");
    return [
      { name: c.t("fClass"), value: v(p.cls), inline: true }, { name: c.t("fCar"), value: v(p.car && p.carName ? p.carName : p.car), inline: true },
      { name: c.t("fLang"), value: p.lang ? ({ es: "Español", en: "English", ca: "Català" }[p.lang] || "Español") : c.t("unset"), inline: true },
      { name: c.t("fTz"), value: v(p.tz), inline: true }, { name: c.t("fRem"), value: p.reminders ? c.t("yes") : c.t("no"), inline: true },
    ];
  }
  async function cmdPerfil(interaction, c) {
    const { sub, get } = options(interaction);
    if (sub === "borrar") { store.deleteUser(c.userId); return reply(embed(c, c.t("profileTitle"), c.t("profileDeleted"))); }
    if (sub === "set") {
      const patch = {};
      const cls = get("clase"); if (cls && CLASSES.includes(cls)) patch.cls = cls;
      const lang = get("idioma"); if (lang === "es" || lang === "en" || lang === "ca") patch.lang = lang;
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
      return reply(embed(c2, c2.t("profileTitle"), c2.t("profileSaved"), profileFields(c2, saved)));
    }
    if (!c.prefs || !Object.keys(c.prefs).length) return reply(embed(c, c.t("profileTitle"), c.t("noProfile")));
    return reply(embed(c, c.t("profileTitle"), c.t("signoff"), profileFields(c, c.prefs)));
  }

  // ---- calendar
  async function buildWeek(c, cls, weekNum) {
    let data;
    try { data = await site.schedule(); } catch { return siteDown(c, R.calendar); }
    const v = weekView(data.schedule, now(), cls, weekNum);
    const lines = v.rows.slice(0, 12).map((r) => "• **" + cleanText(r.series, 70) + "** · " + cleanText(r.track, 70) + (r.duration ? " · " + r.duration : ""));
    let desc = "";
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
      let desc = "";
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
      let s, data;
      try { [s, data] = await Promise.all([site.get("/api/setups/index.json"), site.schedule()]); } catch { return siteDown(c, R.setups); }
      if (!carQ) return embed(c, ASSISTANT_NAME, c.t("setupNeedCar") + "\n" + abs(R.setups));
      const car = findCar(s.data.items, carQ);
      const forCar = car ? s.data.items.filter((i) => i.carSlug === car.slug) : [];
      if (!forCar.length) return embed(c, ASSISTANT_NAME, c.t("setupNone") + "\n" + abs(R.setups));
      const exact = trackQ ? forCar.find((i) => i.trackSlug === trackQ) || forCar.find((i) => norm(i.track) === norm(trackQ)) : null;
      if (exact) return embed(c, c.t("setupTitle", { car: exact.car, track: exact.track }), c.t("setupFound") + "\n" + abs(exact.url) + staleNote(c, s.stale), [], { url: abs(exact.url) });
      if (trackQ) {
        const near = forCar.map((i) => ({ i, sc: scoreMatch(i.track, trackQ) })).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc).map((x) => x.i);
        const list = near.slice(0, 8).map((i) => "• [" + i.track + "](" + abs(i.url) + ")").join("\n");
        return embed(c, car.name, c.t("setupNotFound") + "\n" + (list || abs(R.setups)) + staleNote(c, s.stale));
      }
      const weekTracks = [];
      try {
        const { getSeasonWeekState, getWeeklyTracksForCar } = await import("../discord-bot/weekly-setups.mjs");
        const st = getSeasonWeekState(data.schedule, now());
        for (const row of getWeeklyTracksForCar(data.schedule, car.name, st.weekNum)) weekTracks.push(row.trackName);
      } catch {}
      if (!weekTracks.length) {
        return embed(c, car.name, (c.lang === "en" ? "This week's schedule is unknown; I will not invent tracks." : "No tengo el calendario de esta semana; no voy a inventar circuitos.") + "\n" + abs(R.calendar));
      }
      const weekItems = forCar.filter((i) => weekTracks.some((t) => norm(i.track) === norm(t) || norm(i.track).includes(norm(t)) || norm(t).includes(norm(i.track))));
      const list = (weekItems.length ? weekItems : []).slice(0, 8).map((i) => "• [" + i.track + "](" + abs(i.url) + ")").join("\n");
      return embed(c, car.name, (c.lang === "en" ? "This week's tracks only:" : "Solo circuitos de esta semana:") + "\n" + (list || abs(R.setups)) + staleNote(c, s.stale));
    });
  }
  async function cmdSetupsSemana(interaction, c) {
    const { get } = options(interaction);
    const carQ = get("coche") || c.prefs.car || "";
    return deferred(interaction, async () => {
      let s, data;
      try { [s, data] = await Promise.all([site.get("/api/setups/index.json"), site.schedule()]); } catch { return siteDown(c, R.setups); }
      if (!carQ) return embed(c, ASSISTANT_NAME, c.t("setupNeedCar") + "\n" + abs(R.setups));
      const car = findCar(s.data.items, carQ);
      if (!car) return embed(c, ASSISTANT_NAME, c.t("setupNone") + "\n" + abs(R.setups));
      return buildWeeklySetupsReply({
        schedule: data.schedule,
        setupItems: s.data.items,
        car,
        nowMs: now(),
        lang: c.lang,
        origin,
        sameTrackFn: sameTrack,
        stale: Boolean(s.stale || data.stale),
      });
    });
  }

  // ---- endurance + links
  async function cmdNovedades(interaction, c) {
    const { get } = options(interaction);
    return deferred(interaction, async () => {
      if (!news || !news.enabled) return embed(c, pickLang(c.lang, { es: "Novedades de la comunidad", en: "Community news", ca: "Novetats de la comunitat" }), pickLang(c.lang, { es: "Novedades no conectadas (staff: define X_BEARER_TOKEN).", en: "Community news not connected (staff: set X_BEARER_TOKEN).", ca: "Novetats no connectades (staff: defineix X_BEARER_TOKEN)." }));
      const list = await news.latest({ sim: String(get("sim") || ""), type: String(get("tipo") || ""), limit: 8 });
      return embed(c, pickLang(c.lang, { es: "Novedades de la comunidad", en: "Community news", ca: "Novetats de la comunitat" }), news.format(list, c.lang));
    }, false);
  }
  async function cmdEndurance(interaction, c) {
    return deferred(interaction, async () => {
      let cal;
      try { cal = await site.get("/api/calendar/index.json"); } catch { return siteDown(c, R.endurance); }
      const evs = upcomingEvents(cal.data, now(), { enduranceOnly: true, limit: 5 });
      const body = evs.length ? evs.map((e) => "• **" + cleanText(e.title, 80) + "** · " + discordTs(e.startMs, "F") + " (" + discordTs(e.startMs, "R") + ") · " + formatInTz(e.startMs, c.tz, c.lang)).join("\n") : c.t("enduranceNone");
      return embed(c, c.t("enduranceTitle"), body + "\n\n" + c.t("endurancePlanner") + ": " + abs(R.endurance) + staleNote(c, cal.stale));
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
    const body = "**" + c.t(title) + "**\n" + list.filter(([, u]) => u).map(([n, u]) => "• " + n + ": <" + abs(u) + ">").join("\n");
    return reply({ content: suppressLinkPreviews(body), allowed_mentions: { parse: [] } }, false);
  }
  function cmdEnlaces(interaction, c) {
    const all = [["Calendario / Calendar", R.calendar], ["Setups", R.setups], ["Endurance", R.endurance], ["Skins", R.skins], ["Recursos / Resources", R.recursos], ["Docs", R.docs], ["API", R.api], ["Bot", botUrl], ["Discord", R.discord], ["Únete / Join", R.join], ["App", R.app]];
    const body = "**" + c.t("linksTitle") + "**\n" + all.filter(([, u]) => u).map(([n, u]) => "• " + n + ": <" + abs(u) + ">").join("\n");
    return reply({ content: suppressLinkPreviews(body), allowed_mentions: { parse: [] } }, false);
  }

  // ---- reminders
  function cmdRecordatorio(interaction, c) {
    const { sub, get } = options(interaction);
    const mine = store.listReminders(c.userId).filter((r) => !r.sent);
    if (sub === "lista") {
      const body = mine.length ? mine.map((r) => "#" + r.id + " · " + (r.title ? cleanText(r.title, 60) + " · " : "") + discordTs(r.atMs, "F") + " (−" + r.leadMin + " min)" + (r.note ? " · " + r.note : "")).join("\n") : c.t("remNone");
      return reply(embed(c, c.t("remList"), body));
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
      return reply(embed(c, c.t("remList"), c.t("remSaved", { id: r.id, min: leadMin, when: discordTs(atMs, "F") }) + extra));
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
      if (r.sent || !/^\d{5,}$/.test(String(r.userId)) || r.atMs - r.leadMin * 60000 > now()) continue; // other channels (tg:...) are dispatched by their connector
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

  // ---- tips (real radio clips & stories), ask, help
  function cmdConsejo(interaction, c) {
    const { get } = options(interaction);
    const cat = normalizeRadioCategory(get("tema"));
    const vis = get("visibilidad") === "public" ? "public" : "private";
    const pool = getCategoryPool(cat);
    const idx = hashStr(c.userId + cat + Math.floor(now() / 60000)) % pool.length;
    const data = buildRadioTipPayload({ cat, index: idx, lang: c.lang, visibility: vis, showContext: false, copied: false, origin });
    return { response: { type: 4, data } };
  }
  function cmdCombustible(interaction, c) {
    const { get } = options(interaction);
    const plan = fuelPlan({ minutes: get("minutos") || 0, laps: get("vueltas") || 0, lapSec: parseLapTime(get("tiempo_vuelta") || "") || 0, perLap: get("consumo"), tank: get("deposito") || 0, safetyLaps: get("seguridad") ?? 1 });
    return plainReply("**" + pickLang(c.lang, { es: "Combustible y stints", en: "Fuel & stints", ca: "Combustible i stints" }) + "**\n" + fuelText(plan, c.lang) + "\n<" + abs(R.endurance || "/endurance/") + ">");
  }
  function cmdHora(interaction, c) {
    const { get } = options(interaction);
    const t = timeTable(parseWhen(get("cuando"), c.tz, now()), { tz: c.tz, lang: c.lang });
    return plainReply("**" + pickLang(c.lang, { es: "Conversor horario", en: "Time converter", ca: "Conversor horari" }) + "**\n" + timeText(t, c.lang) + (t ? "\n`" + t.snippets[0].code + "`" : ""));
  }
  function dictText(key, lang, vars = {}) {
    const entry = dict[key];
    const raw = entry ? (lang === "en" ? entry.en : lang === "ca" ? (entry.ca || entry.es || entry.en) : entry.es || entry.en) : key;
    return suppressLinkPreviews(String(raw).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : "")));
  }
  function plainReply(content) {
    return { response: { type: 4, data: { content, flags: 4, allowed_mentions: { parse: [] } } } };
  }
  function cmdProbar(interaction, c) {
    const { get } = options(interaction);
    const isDm = !interaction || !interaction.guild_id;
    const where = dictText(isDm ? "bot.test.where.dm" : "bot.test.where.guild", c.lang);
    const langLabel = String(c.lang || "es").toUpperCase();
    const echo = cleanText(get("mensaje") || "", 120);
    let desc = dictText("bot.test.body", c.lang, { name: c.name, where, lang: langLabel, botUrl });
    if (echo) desc += "\n" + dictText("bot.test.echo", c.lang, { echo });
    return plainReply(desc);
  }
  function cmdEstado(interaction, c) {
    const isDm = !interaction || !interaction.guild_id;
    const where = dictText(isDm ? "bot.test.where.dm" : "bot.test.where.guild", c.lang);
    const langLabel = String(c.lang || "es").toUpperCase();
    const mode = dictText(aiOn() ? "bot.status.mode.ai" : "bot.status.mode.local", c.lang);
    const desc = dictText("bot.status.body", c.lang, { where, lang: langLabel, mode, site: origin, botUrl });
    return plainReply(desc);
  }
  function cmdRapido(interaction, c) {
    const { get } = options(interaction);
    const target = String(get("destino") || "").toLowerCase();
    const map = {
      setups: ["Setups", origin + "/setups/"],
      calendario: [pickLang(c.lang, { es: "Calendario", en: "Schedule", ca: "Calendari" }), origin + "/calendar/"],
      endurance: ["Endurance", origin + "/endurance/"],
      skins: ["Skins", "https://skins.muntru.me"],
      recursos: [pickLang(c.lang, { es: "Recursos", en: "Resources", ca: "Recursos" }), origin + "/recursos/"],
      bot: ["Muntru Bot", botUrl],
    };
    if (target && map[target]) {
      const [label, url] = map[target];
      return plainReply(dictText("bot.quick.one", c.lang, { label, url }));
    }
    return plainReply(dictText("bot.quick.all", c.lang, { site: origin, botUrl }));
  }
  function cmdSalud(interaction, c) {
    const isDm = !interaction || !interaction.guild_id;
    const where = dictText(isDm ? "bot.test.where.dm" : "bot.test.where.guild", c.lang);
    const mode = dictText(aiOn() ? "bot.status.mode.ai" : "bot.status.mode.local", c.lang);
    return plainReply(dictText("bot.health.body", c.lang, { where, mode, site: origin, botUrl }));
  }
  const iracingFeed = createIracingFeed({ env, fetchImpl, now, news });
  function cmdCanales(interaction, c) {
    return plainReply(formatChannelGuide({ env, lang: c.lang, origin, botUrl }));
  }
  function cmdPreguntar(interaction, c) {
    const { get } = options(interaction);
    const q = cleanText(get("consulta") || "", 300);
    const ephemeral = get("visibilidad") !== "public";
    return deferred(interaction, async () => {
      const aiRes = await askMuntrumeAi({ question: q, lang: c.lang, env: { ...env, MUNTRUME_AI_ENDPOINT: env.MUNTRUME_AI_ENDPOINT || "https://ai.muntru.me/api/ai" }, fetchImpl });
      if (aiRes && aiRes.text) {
        const footer = "\n_Muntrume AI · <https://ai.muntru.me>_";
        return { content: suppressLinkPreviews(aiRes.text + footer).slice(0, 1950), flags: 4, allowed_mentions: { parse: [] } };
      }
      return answer(c, q);
    }, ephemeral);
  }
  function cmdIracing(interaction, c) {
    const { get } = options(interaction);
    const section = String(get("seccion") || "all").toLowerCase();
    return deferred(interaction, async () => {
      const content = await iracingFeed.formatSummary({ lang: c.lang, section, origin });
      return { content: content.slice(0, 1950), flags: 4, allowed_mentions: { parse: [] } };
    }, false);
  }
  function cmdGuia(interaction, c) {
    const lang = c.lang === "en" ? "en" : "es";
    return { response: { type: 4, data: { flags: 64, ...buildServerGuidePayload(lang) } } };
  }
  function cmdOnboarding(interaction) {
    return handleOnboardingTestInteraction({ ...interaction, data: { ...(interaction.data || {}), name: "onboarding", options: interaction.data?.options?.length ? interaction.data.options : [{ type: 1, name: "test" }] } });
  }
  function cmdLaps(interaction, c) {
    return deferred(interaction, async () => {
      const en = c.lang === "en";
      return {
        content: (en
          ? "**Laps / BoP**\nThis week's anonymous lap table lives in Discord `/laps` (same data as `/bop-laps`).\nBoP: <" + origin + "/bop/>\nSetups: <" + origin + "/setups/>"
          : "**Vueltas / BoP**\nLa tabla anónima de la semana está en `/laps` (mismos datos que `/bop-laps`).\nBoP: <" + origin + "/bop/>\nSetups: <" + origin + "/setups/>"),
        flags: 4,
        allowed_mentions: { parse: [] },
      };
    });
  }
  async function cmdTracks(interaction, c) {
    return deferred(interaction, async () => {
      try {
        const data = await site.schedule();
        const v = weekView(data.schedule, now(), null, null);
        const tracks = [...new Set(v.rows.map((r) => r.track).filter(Boolean))].slice(0, 16);
        const en = c.lang === "en";
        const body = tracks.length
          ? tracks.map((t) => "• " + t).join("\n")
          : (en ? "No tracks listed for this week." : "No hay circuitos listados para esta semana.");
        return { content: (en ? "**Tracks this week**\n" : "**Circuitos de esta semana**\n") + body + "\n<" + origin + "/calendar/>", flags: 4, allowed_mentions: { parse: [] } };
      } catch {
        return siteDown(c, origin + "/calendar/");
      }
    });
  }
  async function cmdCars(interaction, c) {
    return deferred(interaction, async () => {
      try {
        const items = (await site.get("/api/setups/index.json")).data.items || [];
        const cars = setupCars(items).slice(0, 20);
        const en = c.lang === "en";
        const body = cars.length
          ? cars.map((x) => "• " + x.name + (x.cls ? " · " + x.cls : "")).join("\n")
          : (en ? "No cars in the catalogue right now." : "Ahora mismo no hay coches en el catálogo.");
        return { content: (en ? "**Cars**\n" : "**Coches**\n") + body + "\n<" + origin + "/setups/>", flags: 4, allowed_mentions: { parse: [] } };
      } catch {
        return siteDown(c, origin + "/setups/");
      }
    });
  }
  function cmdSetupsQuick(interaction, c) {
    const text = c.lang === "ca"
      ? `**Setups de Muntrume**\n• Catàleg complet: <${origin}/setups/>\n• Setup Vault (.sto): <${origin}/garage/>\n• Generador Fixed: <${origin}/setup-builder/>\n• Cercar cotxe/circuit: \`/setup\``
      : c.lang === "en"
      ? `**Muntrume Setup Vault**\n• All setups: <${origin}/setups/>\n• Setup Vault (.sto): <${origin}/garage/>\n• Fixed builder: <${origin}/setup-builder/>\n• Search by car/track: \`/setup\``
      : `**Setups de Muntrume**\n• Catálogo completo: <${origin}/setups/>\n• Setup Vault (.sto): <${origin}/garage/>\n• Generador Fixed: <${origin}/setup-builder/>\n• Buscar coche/circuito: \`/setup\``;
    return plainReply(text);
  }
  function cmdAyuda(interaction, c) {
    const en = c.lang === "en";
    const rows = HELP.map(([es, enName, des, den, dca]) => "• `/" + (en ? enName : es) + "` · " + (en ? den : c.lang === "ca" ? (dca || HELP_CA[es] || des) : des)).join("\n");
    const intro = c.t("helpIntro", { lang: LANG_LABELS[c.lang] || LANG_LABELS.es }) + (c.prefs.cls ? " · " + c.t("fClass") + ": " + c.prefs.cls : "") + (c.prefs.tz ? " · " + c.prefs.tz : "");
    return plainReply("**" + c.t("helpTitle") + "** · " + intro + "\n" + rows + (Object.keys(c.prefs).length ? "" : "\n" + c.t("noProfile")));
  }


  // ---- AI (shared core client: any chat-completions-compatible endpoint; env only) + rate limit
  const ai = createAi({ env, fetchImpl, now });
  const aiOn = () => ai.enabled();
  const rateOk = (userId) => ai.rateOk(userId);
  const groundingContext = (c, question) => buildGrounding({ site, knowledge, prefs: c.prefs, lang: c.lang, question, now: now(), origin, news });
  const systemPrompt = (c, context) => buildSystemPrompt({ name: c.name, lang: c.lang, prefs: c.prefs, tz: c.tz, context });
  const chat = (messages, maxTokens = 350) => ai.chat(messages, maxTokens);
  /** Free-form question: AI when configured (grounded + rate limited), else local knowledge search. Returns a message payload. */
  async function answer(c, rawQuestion) {
    const q = cleanText(rawQuestion, Number(env.ASSISTANT_AI_MAX_QUESTION) || 400);
    if (!q) return embed(c, c.t("askTitle"), c.t("askNone") + "\n" + abs(R.docs));
    if (aiOn()) {
      if (!rateOk(c.userId)) return embed(c, c.t("askTitle"), c.t("aiRate"));
      const ctxText = await groundingContext(c, q);
      const text = await chat([{ role: "system", content: systemPrompt(c, ctxText) }, { role: "user", content: q }]);
      if (text) return embed(c, c.t("askTitle"), text.slice(0, 1800));
    } else if (env.MUNTRUME_AI_ENDPOINT && env.MUNTRUME_AI_ENDPOINT !== "0") {
      if (!rateOk(c.userId)) return embed(c, c.t("askTitle"), c.t("aiRate"));
      const mAi = await askMuntrumeAi({ question: q, lang: c.lang, env, fetchImpl });
      if (mAi && mAi.text) return { content: suppressLinkPreviews(mAi.text + "\n_Muntrume AI · <https://ai.muntru.me>_").slice(0, 1950), flags: 4, allowed_mentions: { parse: [] } };
    }
    let pages = [], llms = "";
    try { pages = (await site.get("/api/index.json")).data.pages || []; } catch {}
    try { llms = (await site.get("/llms.txt", { text: true })).data || ""; } catch {}
    const hits = searchKnowledge({ knowledge, question: q, lang: c.lang, pages, llms });
    if (!hits.length) return embed(c, c.t("askTitle"), c.t("askNone") + "\n" + abs(R.docs));
    return embed(c, c.t("askTitle"), hits.map((h) => "**" + cleanText(h.title, 90) + "**\n" + String(h.text || "").slice(0, 400) + (h.url ? "\n" + abs(h.url) : "")).join("\n\n"));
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
    return c.t("agendaSaved", { id: res.a.id, title: res.a.title, when: discordTs(res.a.startMs, "F") }) + (res.rem ? " " + c.t("agendaRem", { min: res.rem.leadMin }) : "");
  }
  async function cmdAgenda(interaction, c) {
    const { sub, get } = options(interaction);
    if (sub === "ver") {
      const list = store.listAgenda(c.userId).filter((a) => a.endMs > now()).sort((a, b) => a.startMs - b.startMs);
      const body = list.length ? list.slice(0, 20).map((a) => "#" + a.id + " · **" + a.title + "** · " + discordTs(a.startMs, "F") + " (" + discordTs(a.startMs, "R") + ")").join("\n") : c.t("agendaEmpty");
      return reply(embed(c, c.t("agendaTitle"), body));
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
      const feed = env.ASSISTANT_FEED_SECRET && env.ASSISTANT_PUBLIC_URL ? async () => "\n" + pickLang(c.lang, { es: "Feed de calendario en vivo: ", en: "Live calendar feed: ", ca: "Feed de calendari en directe: " }) + String(env.ASSISTANT_PUBLIC_URL).replace(/\/+$/, "") + "/assistant/ics/" + (await feedToken(env.ASSISTANT_FEED_SECRET, c.userId)) + ".ics" : async () => "";
      return deferred(interaction, async () => ({ ...embed(c, c.t("agendaTitle"), c.t("agendaIcs", { n: list.length }) + (await feed())), files: [{ name: "muntrume-agenda.ics", type: "text/calendar", content: ics }] }));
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
      ...embed(c, c.t("agendaTitle"), c.t("agendaConfirm", { title: cleanText(j.title, 90), when: discordTs(at, "F"), local: formatInTz(at, c.tz, c.lang), min: lead })),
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
    const youtubeUrl = String(get("youtube_url") || "").trim();
    const imageUrl = String(get("image_url") || "").trim();
    // Derive image: if there's a youtubeUrl without its own image, use the maxresdefault thumbnail
    const finalImage = imageUrl || (youtubeUrl && youtubeUrl.includes("v=") ? `https://img.youtube.com/vi/${youtubeUrl.split("v=")[1].split("&")[0]}/maxresdefault.jpg` : "");
    const body = {
      name: cleanText(get("titulo"), 100) || "Muntrume race", privacy_level: 2, entity_type: 3,
      scheduled_start_time: new Date(at).toISOString(), scheduled_end_time: new Date(at + hours * 3600000).toISOString(),
      entity_metadata: { location: cleanText(get("lugar"), 100) || abs(R.calendar) }, description: cleanText(get("descripcion"), 900),
    };
    // Add media metadata for Discord scheduled event (YouTube URL + thumbnail image)
    if (youtubeUrl || imageUrl) {
      body.entity_metadata = body.entity_metadata || {};
      if (youtubeUrl) body.entity_metadata.youtube_url = youtubeUrl;
      if (imageUrl || finalImage) body.entity_metadata.image = imageUrl || finalImage;
    }
    const embedExtra = youtubeUrl ? { url: youtubeUrl } : undefined;
    return {
      response: { type: 5, data: {} },
      after: async (api) => {
        const r = await api("POST", "/guilds/" + env.DISCORD_GUILD_ID + "/scheduled-events", body, "Muntrume Assistant team race");
        const msg = r.ok ? c.t("guildEvOk", { title: body.name, when: discordTs(at, "F") }) : c.t("guildEvFail", { status: r.status });
        await api("PATCH", "/webhooks/" + env.DISCORD_APPLICATION_ID + "/" + interaction.token + "/messages/@original", embed(c, c.t("guildEvTitle"), msg, embedExtra));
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
    const fake = { member: message.member ? { ...message.member, user: message.author } : null, user: message.author, guild_id: message.guild_id, locale: undefined };
    const text = String(message.content || "").replace(new RegExp("<@!?" + botUserId + ">", "g"), "").trim();
    const prefs = store.getUser(userIdOf(fake)) || {};
    const detectedChatLang = text ? detectChatLang(text, prefs.lang || resolveLang(fake, prefs, env)) : (prefs.lang || resolveLang(fake, prefs, env));
    if (!prefs.lang && text) {
      const detected = detectedChatLang === "en" ? "en" : detectMessageLang(text, resolveLang(fake, prefs, env));
      fake.locale = detected === "en" ? "en-US" : "es-ES";
    }
    const c = ctx(fake);
    const channelKey = String(message.channel_id || c.userId || "dm");
    // Natural-language language switching (no slash command required: ES / EN / CA)
    if (/\b(hablame en ingl[eé]s|h[aá]blame en ingl[eé]s|en ingl[eé]s|switch to english|speak english|in english|english please)\b/i.test(text)) {
      store.setUser(c.userId, { lang: "en" });
      return {
        content: "Language set: English.",
        flags: 4,
        allowed_mentions: { parse: [] },
        message_reference: { message_id: message.id },
      };
    }
    if (/\b(hablame en espa[ñn]ol|h[aá]blame en espa[ñn]ol|en espa[ñn]ol|ponlo en espa[ñn]ol|switch to spanish|speak spanish|in spanish|espa[ñn]ol por favor)\b/i.test(text)) {
      store.setUser(c.userId, { lang: "es" });
      return {
        content: "Idioma fijado: español.",
        flags: 4,
        allowed_mentions: { parse: [] },
        message_reference: { message_id: message.id },
      };
    }
    if (/\b(parla'?m en catal[aà]|hablame en catal[aà]n|h[aá]blame en catal[aà]n|en catal[aà]n?|switch to catalan|speak catalan|catal[aà] si us plau)\b/i.test(text)) {
      store.setUser(c.userId, { lang: "ca" });
      return {
        content: "Idioma fixat: català.",
        flags: 4,
        allowed_mentions: { parse: [] },
        message_reference: { message_id: message.id },
      };
    }
    if (/^(probar|test|ping)\b/i.test(text)) {
      const echo = /^(probar|test)\s+(.+)/i.exec(text);
      const fakeInt = { guild_id: message.guild_id, data: { options: echo ? [{ name: "mensaje", value: echo[2] }] : [] } };
      return { ...cmdProbar(fakeInt, c).response.data, message_reference: { message_id: message.id } };
    }
    // Natural small-talk, greetings, banter, thanks, farewells in ES / EN / CA (varied, non-repeating)
    const chatReply = buildConversationalReply(text, {
      lang: detectedChatLang,
      origin,
      channelKey,
      allowCasualFallback: false,
    });
    if (chatReply) {
      return {
        content: chatReply,
        flags: 4,
        allowed_mentions: { parse: [] },
        message_reference: { message_id: message.id },
      };
    }
    if (/\b(salas? de voz|canales? de voz|voice rooms?|voice channels?)\b/i.test(text)) {
      const voiceList = "Paddock Lounge · Training Room · Race Room · Pit Wall 1 · Pit Wall 2 · Pit Lane AFK";
      const content = pickLang(c.lang, {
        es: "**Salas de voz:** " + voiceList + "\nCharla: **Paddock Lounge** · Carrera: **Race Room** / **Pit Wall 1–2**.",
        en: "**Voice rooms:** " + voiceList + "\nChat: **Paddock Lounge** · Racing: **Race Room** / **Pit Wall 1–2**.",
        ca: "**Sales de veu:** " + voiceList + "\nXerrada: **Paddock Lounge** · Cursa: **Race Room** / **Pit Wall 1–2**.",
      });
      return { content, flags: 4, allowed_mentions: { parse: [] }, message_reference: { message_id: message.id } };
    }
    if (/\b(consejo|radio de boxes|give me a tip|race tip)\b/i.test(text)) {
      return { ...cmdConsejo({ guild_id: message.guild_id, data: { options: [{ name: "visibilidad", value: "public" }] } }, c).response.data, message_reference: { message_id: message.id } };
    }
    if (/\b(semana 13|week 13|qu[eé] toca esta semana|que toca esta semana|setups? de esta semana|cu[aá]ndo empieza la temporada|what tracks this week|this week'?s setups?|when does the season start)\b/i.test(text)) {
      try {
        const [s, data] = await Promise.all([site.get("/api/setups/index.json"), site.schedule()]);
        const carMatch = findCar(s.data.items, text) || (c.prefs.car ? findCar(s.data.items, c.prefs.car) : null) || { name: "GT3 / Road", slug: "" };
        const res = buildWeeklySetupsReply({
          schedule: data.schedule,
          setupItems: s.data.items,
          car: carMatch,
          nowMs: now(),
          lang: c.lang,
          origin,
          sameTrackFn: sameTrack,
          stale: Boolean(s.stale || data.stale),
        });
        return { ...res, message_reference: { message_id: message.id } };
      } catch {
        return { content: suppressLinkPreviews(pickLang(c.lang, { es: "Setups de esta semana: <" + abs(R.setups) + ">", en: "This week's setups: <" + abs(R.setups) + ">", ca: "Setups d'aquesta setmana: <" + abs(R.setups) + ">" })), flags: 4, allowed_mentions: { parse: [] }, message_reference: { message_id: message.id } };
      }
    }
    if (/^(estado|status)\b/i.test(text)) {
      return { ...cmdEstado({ guild_id: message.guild_id, data: { options: [] } }, c).response.data, message_reference: { message_id: message.id } };
    }
    if (/^(salud|health)\b/i.test(text)) {
      return { ...cmdSalud({ guild_id: message.guild_id, data: { options: [] } }, c).response.data, message_reference: { message_id: message.id } };
    }
    if (/^(rapido|rápido|quick|links|enlaces)\b/i.test(text)) {
      return { ...cmdRapido({ guild_id: message.guild_id, data: { options: [] } }, c).response.data, message_reference: { message_id: message.id } };
    }
    if (/^(canales|channels)\b/i.test(text)) {
      return { ...cmdCanales({ guild_id: message.guild_id, data: { options: [] } }, c).response.data, message_reference: { message_id: message.id } };
    }
    if (/^(iracing)\b/i.test(text)) {
      const summary = await iracingFeed.formatSummary({ lang: c.lang, section: "all", origin });
      return { content: summary.slice(0, 1950), flags: 4, allowed_mentions: { parse: [] }, message_reference: { message_id: message.id } };
    }
    if (/^(ayuda|help)\b/i.test(text)) {
      return { ...cmdAyuda({ guild_id: message.guild_id, data: { options: [] } }, c).response.data, message_reference: { message_id: message.id } };
    }
    if (/^(agenda|ap[uú]ntame|apuntame|schedule|add me|remind me)\b/i.test(text) || /\b(ap[uú]ntame|schedule me|add .* to my agenda)\b/i.test(text)) {
      return { ...(await proposeFromText(c, text, 30)), message_reference: { message_id: message.id } };
    }
    const answered = await answer(c, text);
    const ansText = String(answered?.content || answered?.embeds?.[0]?.description || "");
    if (/No tengo dato confirmado|don'?t have confirmed data/i.test(ansText)) {
      const naturalFallback = buildConversationalReply(text, {
        lang: detectedChatLang,
        origin,
        channelKey,
        allowCasualFallback: true,
      });
      if (naturalFallback) {
        return {
          content: naturalFallback,
          flags: 4,
          allowed_mentions: { parse: [] },
          message_reference: { message_id: message.id },
        };
      }
    }
    return { ...answered, message_reference: { message_id: message.id } };
  }

  const HANDLERS = { perfil: cmdPerfil, semana: cmdSemana, calendario: cmdCalendario, "proxima-carrera": cmdProxima, setup: cmdSetup, setups: cmdSetupsQuick, "setups-semana": cmdSetupsSemana, endurance: cmdEndurance, novedades: cmdNovedades, skins: (i, c) => linksEmbed(c, "skins"), recursos: (i, c) => linksEmbed(c, "recursos"), docs: (i, c) => linksEmbed(c, "docs"), api: (i, c) => linksEmbed(c, "api"), enlaces: cmdEnlaces, recordatorio: cmdRecordatorio, consejo: cmdConsejo, pregunta: cmdPregunta, preguntar: cmdPreguntar, iracing: cmdIracing, ayuda: cmdAyuda, probar: cmdProbar, estado: cmdEstado, rapido: cmdRapido, salud: cmdSalud, canales: cmdCanales, combustible: cmdCombustible, hora: cmdHora, agenda: cmdAgenda, "evento-servidor": cmdEventoServidor, laps: cmdLaps, tracks: cmdTracks, cars: cmdCars, guia: cmdGuia, guide: cmdGuia, onboarding: cmdOnboarding };

  async function autocomplete(interaction) {
    const { focused, get } = options(interaction);
    if (!focused) return { type: 8, data: { choices: [] } };
    const q = String(focused.value || "");
    if (focused.name === "sim") {
      const ids = news && news.sims ? news.sims() : [];
      return { type: 8, data: { choices: autocompleteChoices(ids.map((id) => ({ name: news.simLabel(id), value: id })), q) } };
    }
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
    /** Saved preferences of a user (memory / DO store, never D1); read-only. */
    userPrefs: (userId) => (userId ? store.getUser(String(userId)) || {} : {}),
    handlesComponent: (customId) => /^(agd_(ok|no)|tip_(next|ctx|copy)):/.test(String(customId || "")),
    handleMessage,
    answer: (interactionLike, q) => answer(ctx(interactionLike), q),
    aiEnabled: aiOn,
    news,
    async handle(interaction) {
      if (interaction?.type === 4) return { response: await autocomplete(interaction) };
      const c = ctx(interaction);
      if (interaction?.type === 3) {
        const cid = String(interaction?.data?.custom_id || "");
        if (/^tip_(next|ctx|copy):/.test(cid)) return handleRadioTipComponent(cid, { lang: c.lang, origin });
        return handleAgendaButton(interaction, c);
      }
      return HANDLERS[interaction.data.name](interaction, c);
    },
    runDueReminders,
    store,
    site,
  };
}
