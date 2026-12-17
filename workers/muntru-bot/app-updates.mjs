/**
 * Muntru Bot · MMT Sync app updates -> #app-updates (INFO, read-only for the community). REST only, 0 Cloudflare D1 reads.
 *
 * - Release notes live in this file (APP_RELEASES, newest first), written from the repo history; nothing is invented.
 * - One post per version, never duplicated: version list in Durable Object storage + a scan of the channel's last
 *   messages for the same "MMT Sync vX.Y.Z" title (covers posts made before the state existed).
 * - Only the newest release is announced (no backlog spam); one storage write, only after a post or an adoption.
 */

export const APP_UPDATES_KEY = "app_updates_v1";
export const APP_UPDATES_CHANNEL_ID = "1583232171076747314"; // 📲┃app-updates (📋 INFO)
export const APP_UPDATES_TIMEOUT_MS = 6000;
const FORBIDDEN = new Set(["1188239583478022167", "1351882142078079017"]); // #general, RACE FORUM

export const APP_RELEASES = Object.freeze([
  {
    version: "0.8.4",
    date: "2026-12-17",
    url: "https://muntru.me/app/",
    download: "https://github.com/ATM-Software-Labs/muntrume-site/releases/tag/desktop-v0.8.4",
    image: "https://muntru.me/og/overlay.png",
    released: [
      "Selector de setups a descargar: todos o solo Q y R, con Safe, Wet y Endurance opcionales.",
      "Solo se descargan setups con manifiesto completo y sin borrados; contador diario «Hoy x/100».",
      "Botón de la elección actual con color claro fijo y foco visible.",
    ],
    next: [
      "Standings V2: cabecera compacta por clase (sesión, vuelta/estimadas, tiempo, temperatura de pista, SOF y coches) y filas densas con ganancia/pérdida de posición, licencia + SR, iRating + delta, GAP/INT y últimas vueltas en color.",
      "Relatives compacto: barra con temperatura de aire/pista, SOF, incidentes y reloj; pie con vuelta actual/estimada y tiempo de carrera.",
      "Nueva opción «Ocultar en Lone Qualify» por widget.",
      "Auto-colocación inteligente de overlays con zonas seguras (línea de visión de pista y retrovisor virtual) y Modo OBS (webcam y alertas).",
      "Capa de consola de ingeniería en Analizar, Estrategia, Rendimiento, Hardware, Ajustes y cabecera.",
      "Estudio de overlays: vista previa con auto-ajuste por módulo, widget centrado y Delta Bar.",
      "Compilación nativa para Linux (.deb y .AppImage) en CI.",
      "Aviso legal y menú «Más» opacos, y asistente de 30 s sin cuenta vinculada.",
    ],
  },
]);

const T = {
  es: { title: "MMT Sync v{v}", lead: "Novedades de la app de escritorio del equipo.", released: "Ya en el instalador v{v}", next: "Ya en el repositorio · llega con la próxima compilación", links: "Descarga e info" },
  en: { title: "MMT Sync v{v}", lead: "What's new in the team's desktop app.", released: "In the v{v} installer", next: "Already in the repo · ships with the next build", links: "Download and info" },
  ca: { title: "MMT Sync v{v}", lead: "Novetats de l'app d'escriptori de l'equip.", released: "Ja a l'instal·lador v{v}", next: "Ja al repositori · arriba amb la propera compilació", links: "Descàrrega i info" },
};

export const releaseTitle = (version) => "MMT Sync v" + String(version || "").replace(/^v/i, "");
const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Discord payload for one release: short content + one embed with a real image. null on invalid input. */
export function buildAppUpdatePost(release, { lang = "es" } = {}) {
  const r = release || {};
  const v = String(r.version || "").replace(/^v/i, "");
  if (!VERSION_RE.test(v)) return null;
  const released = (Array.isArray(r.released) ? r.released : []).filter(Boolean);
  const next = (Array.isArray(r.next) ? r.next : []).filter(Boolean);
  if (!released.length && !next.length) return null;
  if (!/^https:\/\/[^\s]+\.(?:png|jpe?g|webp)$/i.test(String(r.image || ""))) return null;
  const t = T[lang] || T.es;
  const bullets = (list) => list.map((x) => "• " + String(x).replace(/\s+/g, " ").trim()).join("\n");
  const fields = [];
  if (released.length) fields.push({ name: t.released.replace("{v}", v), value: bullets(released).slice(0, 1024) });
  if (next.length) fields.push({ name: t.next, value: bullets(next).slice(0, 1024) });
  const links = [r.url ? "<" + r.url + ">" : null, r.download ? "<" + r.download + ">" : null].filter(Boolean);
  return {
    content: ("📲 **" + releaseTitle(v) + "** · " + t.lead + (links.length ? "\n-# " + t.links + ": " + links.join(" · ") : "")).slice(0, 1900),
    embeds: [{
      title: releaseTitle(v), url: r.url || undefined, color: 0xe11d48,
      fields, image: { url: r.image },
      footer: { text: "muntru.me · MMT Sync" },
      timestamp: r.date ? new Date(r.date + "T12:00:00Z").toISOString() : undefined,
    }],
    allowed_mentions: { parse: [] },
  };
}

/** True when one of the messages already announces this version (bot post with the same release title). */
export function alreadyAnnounced(messages, version, botId = null) {
  const title = releaseTitle(version);
  const esc = title.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  const re = new RegExp(esc + "(?![\\d.])");
  return (Array.isArray(messages) ? messages : []).some((m) => {
    if (botId && m && m.author && String(m.author.id) !== String(botId)) return false;
    return re.test(String((m && m.content) || "")) || ((m && m.embeds) || []).some((e) => re.test(String((e && e.title) || "")));
  });
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0, data: { error: "timeout" } }), ms); })]);
  } catch (e) { return { ok: false, status: 0, data: { error: String((e && e.message) || e).slice(0, 80) } }; }
  finally { clearTimeout(timer); }
}

/** Announces the newest release once. 0 Discord calls when the state already has it. */
export async function runAppUpdates({ env = {}, api, store, releases = APP_RELEASES, dryRun = false, log = () => {}, now = Date.now() } = {}) {
  const channelId = String(env.APP_UPDATES_CHANNEL_ID || APP_UPDATES_CHANNEL_ID).trim();
  if (!channelId || FORBIDDEN.has(channelId)) return { ok: true, skipped: true, reason: "no_channel", writes: 0 };
  const latest = (Array.isArray(releases) ? releases : [])[0];
  if (!latest) return { ok: true, skipped: true, reason: "no_release", writes: 0 };
  const state = (store && (await store.get(APP_UPDATES_KEY))) || {};
  const posted = Array.isArray(state.versions) ? state.versions : [];
  if (posted.includes(latest.version)) return { ok: true, skipped: true, reason: "already_posted", writes: 0 };
  const payload = buildAppUpdatePost(latest, { lang: env.APP_UPDATES_LANG || "es" });
  if (!payload) return { ok: false, skipped: true, reason: "invalid_release", writes: 0 };
  const recent = await bounded(() => api("GET", "/channels/" + channelId + "/messages?limit=25"), APP_UPDATES_TIMEOUT_MS);
  if (recent && recent.ok && alreadyAnnounced(recent.data, latest.version, env.DISCORD_APPLICATION_ID || null)) {
    if (!dryRun && store) await store.put(APP_UPDATES_KEY, { versions: [...posted, latest.version].slice(-30), at: now });
    return { ok: true, action: "adopted", version: latest.version, channelId, writes: dryRun ? 0 : 1 };
  }
  if (dryRun) return { ok: true, dryRun: true, action: "would_send", version: latest.version, channelId, payload, writes: 0 };
  const res = await bounded(() => api("POST", "/channels/" + channelId + "/messages", payload), APP_UPDATES_TIMEOUT_MS);
  if (!res || !res.ok) { log({ msg: "app_update_failed", status: res && res.status }); return { ok: false, action: "failed", status: res && res.status, writes: 0 }; }
  if (store) await store.put(APP_UPDATES_KEY, { versions: [...posted, latest.version].slice(-30), at: now });
  return { ok: true, action: "sent", version: latest.version, channelId, messageId: (res.data && res.data.id) || null, writes: 1 };
}
