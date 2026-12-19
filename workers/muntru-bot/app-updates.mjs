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

export const APP_RELEASES = Object.freeze([]) // Se pobla dinámicamente desde GitHub API

const ERROR_LOG = (msg) => {
  if (typeof console !== "undefined") console.warn("[app-updates] " + msg)
};

/** Obtiene el último release desde la API pública de GitHub. Usa AbortController (no `timeout` en fetch). */
export async function fetchLatestGitHubRelease({ env = {} } = {}) {
  const token = String(env.GITHUB_TOKEN || "").trim()
  const headers = token ? { Authorization: `token ${token}` } : {}
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), APP_UPDATES_TIMEOUT_MS) : null
  try {
    const res = await fetch("https://api.github.com/repos/ATM-Software-Labs/muntrume-site/releases", {
      method: "GET",
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    })
    if (!res.ok) throw new Error(`GitHub API ${res.status}`)
    const data = await res.json()
    if (!Array.isArray(data) || data.length === 0) return null
    // Tomar el primero que tenga tag_name con prefix "desktop-v"
    const desktopRelease = data.find((r) => /^desktop-v/.test(String(r.tag_name || "")))
    if (!desktopRelease) return null
    // Normalizar versión: "desktop-v0.8.4" -> "0.8.4" (y "v0.8.4" -> "0.8.4")
    const version = String(desktopRelease.tag_name || "").replace(/^(desktop-)?v/i, "")
    // Formatear a objeto compatible con APP_RELEASES entries
    const url = String(desktopRelease.url || "")
    const download = String(desktopRelease.html_url || "")
    const image = "" // Sin imagen banner
    const released = (desktopRelease.body || "").split("\n").filter((l) => l.trim().length > 0).slice(0, 10)
    const next = [] // Próximas características se pueden derivar del body si hace falta
    return {
      version,
      date: String(desktopRelease.published_at || "").split("T")[0],
      url: url.replace("/releases/", "/releases/") || "https://muntru.me/app/",
      download: download.replace("/tag/", "/tag/") || "https://github.com/ATM-Software-Labs/muntrume-site/releases",
      image, // vacío: sin banner
      released,
      next,
    }
  } catch (e) {
    ERROR_LOG(`fetchLatestGitHubRelease: ${e}`)
    return null
  }
  finally {
    if (timer) clearTimeout(timer)
  }
}

const T = {
  es: { title: "MMT Sync v{v}", lead: "Novedades de la app de escritorio del equipo.", released: "Ya en el instalador v{v}", next: "Ya en el repositorio · llega con la próxima compilación", links: "Descarga e info" },
  en: { title: "MMT Sync v{v}", lead: "What's new in the team's desktop app.", released: "In the v{v} installer", next: "Already in the repo · ships with the next build", links: "Download and info" },
  ca: { title: "MMT Sync v{v}", lead: "Novetats de l'app d'escriptori de l'equip.", released: "Ja a l'instal·lador v{v}", next: "Ja al repositori · arriba amb la propera compilació", links: "Descàrrega i info" },
};

export const releaseTitle = (version) => "MMT Sync v" + String(version || "").replace(/^v/i, "");
const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Discord payload for one release: short content + embed (sin imagen banner). null on invalid input. */
export function buildAppUpdatePost(release, { lang = "es" } = {}) {
  const r = release || {};
  const v = String(r.version || "").replace(/^v/i, "");
  if (!VERSION_RE.test(v)) return null;
  const released = (Array.isArray(r.released) ? r.released : []).filter(Boolean);
  const next = (Array.isArray(r.next) ? r.next : []).filter(Boolean);
  if (!released.length && !next.length) return null;
  // Sin imagen banner: se omite el check de image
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
      fields, image: undefined,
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
export async function runAppUpdates({ env = {}, api, store, dryRun = false, log = () => {}, now = Date.now() } = {}) {
  const channelId = String(env.APP_UPDATES_CHANNEL_ID || APP_UPDATES_CHANNEL_ID).trim();
  if (!channelId || FORBIDDEN.has(channelId)) return { ok: true, skipped: true, reason: "no_channel", writes: 0 };
  // 1) Obtener el último release desde GitHub API. Si falla, no se anuncia nada (sin fallback inventado).
  let latest = await fetchLatestGitHubRelease({ env });
  if (!latest) return { ok: false, skipped: true, reason: "github_unavailable", writes: 0 };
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
