/**
 * Muntru Bot · Team race-week commands (0 D1 reads, 0 extra bindings).
 *
 * /pista            this week's track card + at most one current-week video
 * /proxima-carrera  IMSA / GT Sprint / NEC this week, Europe/Madrid, muntru.me links
 * /ayuda            registered commands, one language (ES or EN)
 * /perfil           Discord roles + language, and how to change them
 *
 * Videos: only tracks on the current week's team schedule. Shop-named titles/channels never post.
 * Text: Spanish or English. Role labels are one word.
 */
import { resolveInteractionLang } from "./lang.mjs";
import { resolveActiveWeekNum } from "./weekly-briefing.mjs";
import { queryEventConditions, resolveCurrentWeek } from "./event-conditions.mjs";
import {
  TRACK_VIDEO_META,
  isGuideVideoAllowed,
  trackKey,
  trackPageUrl,
  youtubeUrl,
} from "./guides-hotlaps.mjs";
import { LANGUAGE_ROLES, ONBOARD_ROLE_LABELS, WELCOME_GUIDE_IDS } from "./welcome-guide.mjs";
import { SELF_ROLES } from "./self-roles.mjs";

const MADRID = "Europe/Madrid";

export const TEAM_COMMANDS = [
  {
    name: "pista",
    name_localizations: { "en-US": "track", "en-GB": "track" },
    description: "Circuito de esta semana: ficha, condiciones y vídeo solo si se corre ahora",
    description_localizations: {
      "en-US": "This week's track: card, conditions, and a video only if it is raced now",
      "en-GB": "This week's track: card, conditions, and a video only if it is raced now",
    },
    contexts: [0, 1, 2],
    integration_types: [0, 1],
    options: [
      {
        type: 3,
        name: "circuito",
        name_localizations: { "en-US": "track", "en-GB": "track" },
        description: "Circuito (si no, los de esta semana)",
        description_localizations: { "en-US": "Track (defaults to this week's tracks)", "en-GB": "Track (defaults to this week's tracks)" },
        required: false,
        max_length: 80,
      },
    ],
  },
];

export const REGISTERED_HELP = Object.freeze([
  ["ayuda", "help", "lista de comandos", "command list"],
  ["proxima-carrera", "next-race", "series del equipo esta semana, hora de Madrid", "team series this week, Madrid time"],
  ["pista", "track", "ficha del circuito y vídeo solo de esta semana", "track card and this week's video only"],
  ["semana", "week", "briefing 2027 S1 de la semana", "2027 S1 weekly briefing"],
  ["calendario", "calendar", "calendario de una semana", "calendar for a given week"],
  ["condiciones", "conditions", "clima, formato y duración", "weather, format and length"],
  ["setup", "setup", "enlace al setup de coche y circuito", "setup link for a car and track"],
  ["novedades-setups", "setup-updates", "último lote de setups del equipo", "latest team setups batch"],
  ["bop", "bop", "categorías BoP multimarca", "multi-brand BoP categories"],
  ["bop-laps", "bop-laps", "mejores vueltas por marca", "best laps by brand"],
  ["combustible", "fuel", "cálculo de combustible", "fuel calculator"],
  ["perfil", "profile", "roles, idioma y cómo cambiarlos", "roles, language, and how to change them"],
  ["recordatorio", "reminder", "aviso por DM antes de correr", "DM reminder before racing"],
  ["roles", "roles", "poner o quitar roles abiertos", "add or remove open roles"],
  ["radar", "radar", "novedades de iRacing y comunidad", "iRacing and community updates"],
  ["preguntar", "ask-ai", "consulta técnica", "technical question"],
  ["canales", "channels", "guía de canales", "channel guide"],
  ["alta", "alta", "pedir el alta en el equipo", "request to join the team"],
  ["opina", "opina", "opinión rápida de compañero", "quick teammate opinion"],
  ["estado-bot", "estado-bot", "estado del bot", "bot status"],
  ["alerts", "alerts", "silenciar o ver avisos del owner", "mute or inspect owner alerts"],
  ["digest", "digest", "resumen del owner por DM", "owner DM digest"],
]);

const langOf = (lang) => (String(lang || "").toLowerCase().startsWith("en") ? "en" : "es");

function opt(interaction, ...names) {
  const opts = Array.isArray(interaction?.data?.options) ? interaction.data.options : [];
  const hit = opts.find((o) => names.includes(o.name));
  return hit ? hit.value : undefined;
}

function weekEvents(conditions, weeklyData, now) {
  const weekNum = resolveActiveWeekNum(weeklyData, now);
  const fromConditions = queryEventConditions(conditions, { weekNum, series: "todas", now });
  if (fromConditions.length) return { weekNum, events: fromConditions };
  const w = (weeklyData?.weeks || []).find((x) => Number(x.weekNum) === weekNum) || null;
  const events = [];
  if (w?.imsaTrack) events.push({ weekNum, seriesKey: "imsa", seriesName: "IMSA", track: w.imsaTrack, config: w.imsaConfig || "", startDate: w.startDate, duration: "" });
  if (w?.gtSprintTrack) events.push({ weekNum, seriesKey: "gt_sprint", seriesName: "GT Sprint (GT3)", track: w.gtSprintTrack, config: w.gtSprintConfig || "", startDate: w.startDate, duration: "" });
  if (w?.necTrack) events.push({ weekNum, seriesKey: "nec", seriesName: "NEC", track: w.necTrack, config: w.necConfig || "", startDate: w.startDate, duration: "" });
  return { weekNum, events };
}

export function currentWeekTrackKeysFromEvents(events) {
  const keys = [];
  for (const e of events || []) {
    const key = trackKey(e.track);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

export function pickCurrentWeekTrackVideo(trackName, allowedTrackKeys) {
  const key = trackKey(trackName);
  if (!key || !Array.isArray(allowedTrackKeys) || !allowedTrackKeys.includes(key)) return null;
  const meta = TRACK_VIDEO_META[key];
  if (!meta || !isGuideVideoAllowed(meta, { track: trackName, allowedTrackKeys })) return null;
  return { id: meta.id, url: youtubeUrl(meta.id), title: meta.title, track: key };
}

export function formatMadrid(isoOrMs, lang = "es") {
  const ms = typeof isoOrMs === "number" ? isoOrMs : Date.parse(String(isoOrMs));
  if (!Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", {
    timeZone: MADRID,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(ms)) + " Europe/Madrid";
}

function matchEvents(events, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return events;
  return events.filter((e) => `${e.track} ${e.config} ${e.seriesName}`.toLowerCase().includes(q) || (trackKey(e.track) && trackKey(q) === trackKey(e.track)));
}

export function buildPistaPayload({ weeklyData, conditions, trackQuery = "", lang = "es", origin = "https://muntru.me", now = new Date() } = {}) {
  const L = langOf(lang);
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const { weekNum, events } = weekEvents(conditions, weeklyData, now);
  const allowed = currentWeekTrackKeysFromEvents(events);
  const selected = matchEvents(events, trackQuery);
  const lines = [];
  lines.push(L === "en"
    ? `**This week's tracks · Week ${weekNum}**`
    : `**Circuitos de esta semana · Semana ${weekNum}**`);

  if (trackQuery && !selected.length) {
    const key = trackKey(trackQuery);
    const url = trackPageUrl(trackQuery, site);
    lines.push(L === "en"
      ? `**${trackQuery}** is not on this week's IMSA / GT Sprint / NEC schedule.`
      : `**${trackQuery}** no está en el calendario IMSA / GT Sprint / NEC de esta semana.`);
    if (url) lines.push((L === "en" ? "Track page: " : "Ficha: ") + "<" + url + ">");
    lines.push(L === "en" ? "No video: only current-week tracks get a video." : "Sin vídeo: solo se publica vídeo de los circuitos de esta semana.");
    lines.push("<" + site + "/calendar/> · <" + site + "/tracks/>");
    return { content: lines.join("\n"), flags: 4, allowed_mentions: { parse: [] } };
  }

  const rows = selected.length ? selected : events;
  for (const e of rows) {
    const url = trackPageUrl(e.track, site);
    const bits = [
      `**${e.seriesName}** · ${e.track}` + (e.config ? ` (${e.config})` : ""),
      e.duration ? e.duration : null,
      e.weatherOfficial || null,
      url ? "<" + url + ">" : null,
    ].filter(Boolean);
    lines.push("• " + bits.join(" · "));
    const video = pickCurrentWeekTrackVideo(e.track, allowed);
    if (video) lines.push((L === "en" ? "  Video: " : "  Vídeo: ") + video.url);
  }
  if (!rows.length) {
    lines.push(L === "en" ? "No team tracks listed for this week." : "No hay circuitos del equipo para esta semana.");
  }
  lines.push("<" + site + "/calendar/> · <" + site + "/tracks/> · `/setup`");
  return { content: lines.join("\n").slice(0, 1900), flags: 4, allowed_mentions: { parse: [] } };
}

export function buildProximaCarreraPayload({ weeklyData, conditions, lang = "es", origin = "https://muntru.me", now = new Date() } = {}) {
  const L = langOf(lang);
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const { weekNum, events } = weekEvents(conditions, weeklyData, now);
  const startDate = events[0]?.startDate || (weeklyData?.weeks || []).find((w) => Number(w.weekNum) === weekNum)?.startDate || weeklyData?.seasonStart;
  const startMs = Date.parse(String(startDate || "") + "T00:00:00Z");
  const madrid = formatMadrid(startMs, L);
  const lines = [
    L === "en"
      ? `**Next team races · Week ${weekNum}**`
      : `**Próximas carreras del equipo · Semana ${weekNum}**`,
  ];
  if (madrid) {
    lines.push(L === "en" ? `Week start: **${madrid}**` : `Inicio de semana: **${madrid}**`);
  }
  for (const e of events) {
    const url = trackPageUrl(e.track, site);
    lines.push(`• **${e.seriesName}** · ${e.track}` + (e.config ? ` (${e.config})` : "") + (e.duration ? ` · ${e.duration}` : "") + (url ? ` · <${url}>` : ""));
  }
  if (!events.length) lines.push(L === "en" ? "No team series listed for this week." : "No hay series del equipo para esta semana.");
  lines.push("<" + site + "/calendar/> · `/pista` · `/recordatorio`");
  return { content: lines.join("\n").slice(0, 1900), flags: 4, allowed_mentions: { parse: [] } };
}

export function buildAyudaPayload({ lang = "es", origin = "https://muntru.me" } = {}) {
  const L = langOf(lang);
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const rows = REGISTERED_HELP.map(([es, en, des, den]) => "• `/" + (L === "en" ? en : es) + "` · " + (L === "en" ? den : des));
  const intro = L === "en"
    ? "**Muntru Bot commands** (English)\nRegistered commands on this server:"
    : "**Comandos de Muntru Bot** (español)\nComandos registrados en este servidor:";
  const foot = L === "en"
    ? `Change language with the Español / English buttons or \`/perfil\`.\n<${site}/calendar/> · <${site}/setups/> · <https://muntru.me/join>`
    : `Cambia el idioma con los botones Español / English o \`/perfil\`.\n<${site}/calendar/> · <${site}/setups/> · <https://muntru.me/join>`;
  return { content: (intro + "\n" + rows.join("\n") + "\n" + foot).slice(0, 1900), flags: 68, allowed_mentions: { parse: [] } };
}

export function memberRoleSummary(memberRoles = []) {
  const ids = new Set((memberRoles || []).map(String));
  const langs = [];
  if (ids.has(LANGUAGE_ROLES.es.id)) langs.push("Español");
  if (ids.has(LANGUAGE_ROLES.en.id)) langs.push("English");
  const interests = [];
  for (const role of SELF_ROLES) {
    if (ids.has(role.id)) interests.push(ONBOARD_ROLE_LABELS[role.key] || role.label);
  }
  return { langs, interests };
}

export function buildPerfilPayload({ interaction, lang = "es" } = {}) {
  const L = langOf(lang);
  const roles = interaction?.member?.roles || [];
  const { langs, interests } = memberRoleSummary(roles);
  const rolesCh = "<#" + WELCOME_GUIDE_IDS.rolesChannelId + ">";
  const lines = L === "en"
    ? [
      "**Your profile**",
      "• Language: " + (langs.length ? langs.join(" + ") : "not set"),
      "• Roles: " + (interests.length ? interests.join(", ") : "none yet"),
      "Change language with the Español / English buttons on the welcome message.",
      "Change roles with `/roles` or in " + rolesCh + ". Open roles: `iRacing`, `Endurance`, `Ingenieria`, `Partners`, `Fans`.",
      "Save class, car and timezone with `/perfil set`.",
    ]
    : [
      "**Tu perfil**",
      "• Idioma: " + (langs.length ? langs.join(" + ") : "sin elegir"),
      "• Roles: " + (interests.length ? interests.join(", ") : "ninguno todavía"),
      "Cambia el idioma con los botones Español / English del mensaje de bienvenida.",
      "Cambia roles con `/roles` o en " + rolesCh + ". Roles abiertos: `iRacing`, `Endurance`, `Ingenieria`, `Partners`, `Fans`.",
      "Guarda clase, coche y zona horaria con `/perfil set`.",
    ];
  return { content: lines.join("\n"), flags: 64, allowed_mentions: { parse: [] } };
}

function perfilSub(interaction) {
  const opts = Array.isArray(interaction?.data?.options) ? interaction.data.options : [];
  return opts[0] && (opts[0].type === 1 || opts[0].type === 2) ? String(opts[0].name || "") : "";
}

export function isPersistedAssistantCommand(interaction) {
  if (!interaction || interaction.type !== 2) return false;
  const name = String(interaction.data?.name || "");
  if (name === "recordatorio" || name === "reminder" || name === "agenda") return true;
  if (name === "perfil" || name === "profile") {
    const sub = perfilSub(interaction);
    return sub === "set" || sub === "borrar" || sub === "delete";
  }
  return false;
}

export function handleTeamCommandInteraction(interaction, { weeklyData, conditions, env = {} } = {}) {
  if (!interaction || interaction.type !== 2) return null;
  const name = String(interaction.data?.name || "");
  const lang = resolveInteractionLang(interaction);
  const origin = env.PUBLIC_SITE_ORIGIN || "https://muntru.me";
  const now = new Date();

  if (name === "pista" || name === "track") {
    return { response: { type: 4, data: buildPistaPayload({ weeklyData, conditions, trackQuery: String(opt(interaction, "circuito", "track") || ""), lang, origin, now }) } };
  }
  if (name === "proxima-carrera" || name === "next-race") {
    return { response: { type: 4, data: buildProximaCarreraPayload({ weeklyData, conditions, lang, origin, now }) } };
  }
  if (name === "ayuda" || name === "help") {
    return { response: { type: 4, data: buildAyudaPayload({ lang, origin }) } };
  }
  if (name === "perfil" || name === "profile") {
    const sub = perfilSub(interaction);
    if (!sub || sub === "ver" || sub === "view") {
      return { response: { type: 4, data: buildPerfilPayload({ interaction, lang }) } };
    }
  }
  return null;
}

export { resolveCurrentWeek };
