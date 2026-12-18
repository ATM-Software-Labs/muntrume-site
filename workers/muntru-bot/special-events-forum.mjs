/**
 * Muntru Bot · #race-forum Special Events thread template (REST only, 0 Cloudflare D1 reads).
 *
 * Fixed structure for Daytona 24 - 2027 and future top special events:
 * 1. Cosas a tener en cuenta (multiclass traffic, tyres/fuel, incidents, night/track temperature)
 * 2. Carreras antiguas / referencias (general verifiable endurance patterns, no invented stats)
 * 3. Cómo prepararse (stints, Garage 61 telemetry practice, pre-race checklist)
 * 4. Hotlap / Track Guide en YouTube (bare https://www.youtube.com/watch?v=... on its own line at the end,
 *    outside embeds/code blocks/markdown links so Discord renders the playable preview/player).
 */

import { TRACK_VIDEOS, trackKey, trackPageUrl, youtubeId, youtubeUrl } from "./guides-hotlaps.mjs";

export const RACE_FORUM_ID = "1351882142078079017";
export const ENDURANCE_TAG_ID = "1355929058105622699";
export const SPECIAL_EVENTS_KEY = "special_events_forum_v1";

/** Curated top special events starting with Daytona 24 - 2027 (verified YouTube IDs only). */
export const TOP_SPECIAL_EVENTS = Object.freeze({
  daytona24_2027: Object.freeze({
    key: "daytona24_2027",
    title: "iRacing Special Event: 24 Hours of Daytona (2027)",
    legacyTitles: ["Daytona 24 - 2027"],
    // Extra verified YouTube IDs/URLs (own line each). The 2nd URL was a placeholder: add it here when known.
    extraYoutubeUrls: [],
    track: "Daytona International Speedway · Road Course",
    duration: "24 Horas · Evento de equipo",
    cars: "GTP · LMP2 · GT3",
    dateLabel: "Enero 2027 · iRacing Special Event",
    trackGuideId: "bFbPDDgtYhs",
    considerations: [
      "Tráfico multiclase (GTP, LMP2 y GT3): cede en las rectas del óvalo y evita paralelos en T1, International Horseshoe y Bus Stop.",
      "Neumáticos y combustible: valora dobles stints nocturnos con pista fría, usa el rebufo del óvalo para ahorrar fuel y cuida la entrada a boxes.",
      "Incidencias: vigila los off-tracks en salida de T1, vértice de T6 y pianos de la Bus Stop para proteger el límite de incidentes.",
      "Noche y temperatura: pista más fría = más agarre y velocidad punta, pero cambian las referencias de frenada; al amanecer reajusta presiones.",
    ],
    references: [
      "La carrera no se gana en las dos primeras horas: muchos splits se rompen por tráfico frío y toques en la Bus Stop.",
      "La regularidad nocturna, evitar daños aerodinámicos (que cuestan segundos por vuelta en el óvalo) y gestionar los doblajes al amanecer marcan la diferencia.",
    ],
    preparation: [
      "Planifica los stints, relevos y ventanas de combustible del equipo con margen (incluyendo piloto de respaldo para la noche).",
      "Entrena y compara telemetría en Garage 61: frenada de T1, tracción saliendo del infield hacia el óvalo y paso limpio por la Bus Stop.",
      "Checklist previo: probar cambio de piloto, botón de pit limiter, mapas de combustible/lluvia, gasolina de salida y estrategia de neumáticos.",
    ],
  }),
});

const clean = (s, n = 180) => String(s || "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
/** Notes go inside Discord spoilers: "• ||text||" (pipes stripped from the text so the spoiler never breaks). */
const spoiler = (x) => "• ||" + clean(x, 180).replace(/\|/g, "") + "||";
const CHAT_NOTICE = "💬 **Aviso de chat:** las notas están en spoiler (pulsa para verlas). Comenta estrategia y dudas en este hilo, sin spoilers fuera de etiqueta.";
const normalizeTitle = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Template for future top special events (same format as Daytona 24 - 2027): spoiler notes, chat notice,
 * legacyTitles (adopted instead of duplicated) and extraYoutubeUrls (bare watch?v= lines at the end).
 * Usage: TOP_SPECIAL_EVENTS.foo = defineSpecialEvent({ key, title, track, ... }) and pass it to upsertSpecialEventThread({ event }).
 * Omitted notes fall back to generic endurance defaults; optional `chatNotice` overrides the default chat line.
 */
export function defineSpecialEvent(def = {}) {
  const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);
  return Object.freeze({
    ...def,
    key: String(def.key || normalizeTitle(def.title).replace(/ /g, "_")),
    legacyTitles: list(def.legacyTitles),
    extraYoutubeUrls: list(def.extraYoutubeUrls),
    considerations: list(def.considerations),
    references: list(def.references),
    preparation: list(def.preparation),
  });
}

/** Resolves a verified YouTube video ID from an explicit URL/ID or from the event title/track name. */
export function resolveEventYouTubeId({ trackGuideId = null, trackGuideUrl = null, track = "", title = "" } = {}) {
  const direct = youtubeId(trackGuideId) || youtubeId(trackGuideUrl);
  if (direct) return direct;
  const key = trackKey(track) || trackKey(title);
  return key && TRACK_VIDEOS[key] ? TRACK_VIDEOS[key] : null;
}

/**
 * Builds a #race-forum thread payload for Daytona 24 - 2027 or any future special event.
 * Uses plain-text content ONLY (no custom embeds, no SUPPRESS_EMBEDS flag) and guarantees the verified
 * YouTube URL is NEVER truncated, always placed on its own bare line at the very end.
 */
export function buildSpecialEventThread(event = {}, { tagIds = [], origin = "https://muntru.me" } = {}) {
  const title = clean(event.title || "", 96);
  if (!title) return null;
  const siteBase = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const track = clean(event.track || "", 80);
  const trackUrl = trackPageUrl(track || title, siteBase);
  const metaParts = [clean(event.dateLabel || "", 50), clean(event.duration || "", 40), clean(event.cars || "", 50)].filter(Boolean);

  const considerations = Array.isArray(event.considerations) && event.considerations.length
    ? event.considerations
    : [
      "Tráfico multiclase: anticipa los doblajes en zonas rectas y evita cambios de línea bruscos en frenada.",
      "Neumáticos y combustible: calcula ventanas de stint, gestiona degradación y controla la entrada a boxes.",
      "Incidencias: protege el límite de off-tracks en chicanes y salidas críticas desde la primera vuelta.",
      "Noche y temperatura: adapta referencias de frenada y presiones al cambio de temperatura día/noche.",
    ];

  const references = Array.isArray(event.references) && event.references.length
    ? event.references
    : [
      "En eventos especiales de resistencia la supervivencia inicial y evitar daños aerodinámicos pesan más que una vuelta rápida aislada.",
      "La constancia en stints nocturnos y paradas limpias sin penalizaciones suele decidir las posiciones del split.",
    ];

  const preparation = Array.isArray(event.preparation) && event.preparation.length
    ? event.preparation
    : [
      "Define turnos de stints, relevos y combustible objetivo antes del día de carrera.",
      "Practica en sesión oficial y compara telemetría de frenadas y trazadas en Garage 61.",
      "Checklist previo: cambio de piloto probado, pit limiter, mapas de combustible/lluvia y presión en frío.",
    ];

  const ytId = resolveEventYouTubeId({
    trackGuideId: event.trackGuideId,
    trackGuideUrl: event.trackGuideUrl,
    track: event.track,
    title,
  });

  const bodySections = [
    "**" + title + "**" + (track ? " · " + track : ""),
    metaParts.length ? metaParts.join(" · ") : null,
    "**Cosas a tener en cuenta**\n" + considerations.map(spoiler).join("\n"),
    "**Carreras antiguas / referencias**\n" + references.map(spoiler).join("\n"),
    "**Cómo prepararse**\n" + preparation.map(spoiler).join("\n"),
    event.chatNotice ? clean(event.chatNotice, 240) : CHAT_NOTICE,
    trackUrl ? "Ficha del circuito: <" + trackUrl + ">" : null,
    event.sourceUrl && !youtubeId(event.sourceUrl) ? "Referencia oficial: <" + String(event.sourceUrl).trim() + ">" : null,
    "Calendario y setups 2027 S1: <" + siteBase + "/setups/>",
  ].filter(Boolean);

  const ytUrls = [ytId ? youtubeUrl(ytId) : null, ...(Array.isArray(event.extraYoutubeUrls) ? event.extraYoutubeUrls : [])]
    .map((u) => String(u || "").trim())
    .filter((u, i, a) => /^https:\/\/(www\.)?youtube\.com\/watch\?v=[\w-]{11}$/.test(u) && a.indexOf(u) === i);
  const ytTail = ytUrls.length ? "\n\n**Hotlap / Track Guide en YouTube**\n" + ytUrls.join("\n") : "";
  const maxBody = Math.max(200, 1980 - ytTail.length);
  const content = bodySections.join("\n\n").slice(0, maxBody) + ytTail;

  const payload = {
    name: title,
    auto_archive_duration: 10080,
    message: {
      content,
      allowed_mentions: { parse: [] },
    },
  };
  const validTags = (Array.isArray(tagIds) ? tagIds : []).map((x) => String(x || "").trim()).filter(Boolean).slice(0, 5);
  if (validTags.length) payload.applied_tags = validTags;
  return payload;
}

/** Deletes old messages posted by the bot in a thread/channel (keeps `keepId`, e.g. the starter message). */
export async function deleteOldBotMessages({ api, channelId, botUserId, keepId = null, dryRun = false } = {}) {
  if (!channelId || !botUserId) return { ok: false, deleted: 0, reason: "missing_args" };
  const res = await api("GET", "/channels/" + channelId + "/messages?limit=100");
  if (!res || !res.ok || !Array.isArray(res.data)) return { ok: false, deleted: 0, status: res && res.status };
  const mine = res.data.filter((m) => m.author && String(m.author.id) === String(botUserId) && String(m.id) !== String(keepId));
  let deleted = 0;
  for (const m of mine) {
    if (dryRun) { deleted++; continue; }
    const d = await api("DELETE", "/channels/" + channelId + "/messages/" + m.id);
    if (d && d.ok) deleted++;
  }
  return { ok: true, deleted, found: mine.length, dryRun };
}

/**
 * Publishes or updates a special event thread in #race-forum without duplicating.
 * Never edits or deletes threads owned by regular users.
 */
export async function upsertSpecialEventThread({
  api,
  forumId = RACE_FORUM_ID,
  event = TOP_SPECIAL_EVENTS.daytona24_2027,
  botUserId = null,
  guildId = "1188239582865661992",
  origin = "https://muntru.me",
  dryRun = false,
} = {}) {
  const chRes = await api("GET", "/channels/" + forumId);
  const forumCh = chRes && chRes.ok ? chRes.data : null;
  const availTags = (forumCh && Array.isArray(forumCh.available_tags)) ? forumCh.available_tags : [];
  const endTag = availTags.find((t) => /endurance|resistencia/i.test(String(t.name || "")));
  const payload = buildSpecialEventThread(event, { tagIds: endTag ? [endTag.id] : [], origin });
  if (!payload) return { ok: false, action: "invalid_event" };

  const actRes = await api("GET", "/guilds/" + guildId + "/threads/active");
  const archRes = await api("GET", "/channels/" + forumId + "/threads/archived/public?limit=100");
  const allThreads = [
    ...((actRes && actRes.ok && actRes.data && Array.isArray(actRes.data.threads)) ? actRes.data.threads : []),
    ...((archRes && archRes.ok && archRes.data && Array.isArray(archRes.data.threads)) ? archRes.data.threads : []),
  ].filter((t) => String(t.parent_id) === String(forumId));

  const targetKeys = [payload.name, ...(Array.isArray(event.legacyTitles) ? event.legacyTitles : [])].map(normalizeTitle);
  const existing = allThreads.find((t) => targetKeys.includes(normalizeTitle(t.name)));

  if (existing) {
    if (botUserId && String(existing.owner_id) !== String(botUserId)) {
      return { ok: true, action: "skipped_user_thread", threadId: String(existing.id) };
    }
    if (dryRun) return { ok: true, action: "would_update", threadId: String(existing.id), payload };
    const patchRes = await api("PATCH", "/channels/" + existing.id + "/messages/" + existing.id, payload.message);
    return { ok: Boolean(patchRes && patchRes.ok), action: "updated", threadId: String(existing.id), status: patchRes && patchRes.status };
  }

  if (dryRun) return { ok: true, action: "would_create", payload };
  const postRes = await api("POST", "/channels/" + forumId + "/threads", payload);
  return {
    ok: Boolean(postRes && postRes.ok),
    action: postRes && postRes.ok ? "created" : "failed",
    threadId: (postRes && postRes.data && postRes.data.id) ? String(postRes.data.id) : null,
    status: postRes && postRes.status,
  };
}
