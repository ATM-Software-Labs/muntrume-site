/**
 * Community news connector (X API v2, recent search). OFF unless X_BEARER_TOKEN is set. Pure module (fetch only).
 * Sources: assistant/config/x-sources.json (handles grouped by category + sim tags + sim keywords).
 * Cache: memory TTL (ASSISTANT_X_TTL_SECONDS, default 900) + optional disk last-good copy; honours x-rate-limit-reset.
 * The bearer token is only sent in the Authorization header to the X API; it is never returned, logged or stored.
 */
import { cleanText } from "./core.mjs";

export const NEWS_TYPES = ["update", "leak", "video", "event", "news"];
const TYPE_RX = [
  ["leak", /\b(leak(ed|s)?|rumou?rs?|insider|datamin(ed|ing)|spotted|filtrad[oa]|rumor)\b/i],
  ["update", /\b(update|patch|hotfix|build|release notes|changelog|season \d+ (is )?(live|out)|actualizaci[oó]n|parche|v\d+\.\d+)/i],
  ["video", /(youtube\.com|youtu\.be|twitch\.tv|\bvideo\b|\bstream(ing)?\b|\blive now\b|\bdirecto\b|\bon board\b|\bonboard\b)/i],
  ["event", /\b(event|race|league|championship|endurance|registration|entries|round \d+|grand prix|esports|evento|carrera|liga|campeonato|inscripci[oó]n)\b/i],
];
export function classifyType(text) { for (const [t, rx] of TYPE_RX) if (rx.test(text)) return t; return "news"; }
export function classifySims(text, source, sims = {}) {
  const out = new Set((source && source.sims) || []);
  const low = String(text || "").toLowerCase();
  for (const [id, s] of Object.entries(sims)) if ((s.keywords || []).some((k) => low.includes(String(k).toLowerCase()))) out.add(id);
  return [...out];
}
export function flattenSources(cfg = {}) {
  const list = [];
  for (const [category, items] of Object.entries(cfg.categories || {})) for (const s of items || []) if (s && /^[A-Za-z0-9_]{1,15}$/.test(s.handle || "")) list.push({ handle: s.handle, category, sims: s.sims || [] });
  return list;
}
/** Builds "(from:a OR from:b) -is:retweet -is:reply" queries under the 512-char limit. */
export function buildQueries(sources, maxLen = 512) {
  const tail = ") -is:retweet -is:reply";
  const out = [];
  let cur = [];
  for (const s of sources) {
    const next = [...cur, "from:" + s.handle];
    if (("(" + next.join(" OR ") + tail).length > maxLen && cur.length) { out.push("(" + cur.join(" OR ") + tail); cur = ["from:" + s.handle]; }
    else cur = next;
  }
  if (cur.length) out.push("(" + cur.join(" OR ") + tail);
  return out;
}

export function createXFeed({ env = {}, config = { categories: {}, sims: {} }, fetchImpl = globalThis.fetch, now = () => Date.now(), disk = null } = {}) {
  const token = String(env.X_BEARER_TOKEN || "").trim();
  const enabled = token.length > 0;
  const sources = flattenSources(config);
  const byHandle = new Map(sources.map((s) => [s.handle.toLowerCase(), s]));
  const ttl = (Number(env.ASSISTANT_X_TTL_SECONDS) || 900) * 1000;
  let items = [], fetchedAt = 0, blockedUntil = 0, inflight = null, lastError = null;
  const base = String(env.X_API_BASE || "https://api.x.com").replace(/\/+$/, "");

  async function fetchQuery(q) {
    const url = base + "/2/tweets/search/recent?" + new URLSearchParams({ query: q, max_results: "50", "tweet.fields": "created_at,author_id,entities", expansions: "author_id", "user.fields": "username,name" }).toString();
    const res = await fetchImpl(url, { headers: { Authorization: "Bearer " + token, Accept: "application/json" } });
    if (res.status === 429) {
      const reset = Number(res.headers && res.headers.get ? res.headers.get("x-rate-limit-reset") : 0);
      blockedUntil = reset > 0 ? reset * 1000 : now() + 15 * 60000;
      throw new Error("rate_limited");
    }
    if (!res.ok) throw new Error("http_" + res.status);
    const j = await res.json();
    const users = new Map(((j.includes && j.includes.users) || []).map((u) => [u.id, u]));
    return (j.data || []).map((tw) => {
      const u = users.get(tw.author_id) || {};
      const src = byHandle.get(String(u.username || "").toLowerCase()) || { category: "other", sims: [] };
      const urls = ((tw.entities && tw.entities.urls) || []).map((x) => x.expanded_url || "").join(" ");
      const text = cleanText(String(tw.text || "").replace(/https:\/\/t\.co\/\w+/g, "").trim(), 280);
      return { id: String(tw.id), handle: u.username || "", category: src.category, sims: classifySims(text + " " + urls, src, config.sims), type: classifyType(text + " " + urls), text, createdAt: tw.created_at || "", url: "https://x.com/" + (u.username || "i") + "/status/" + tw.id };
    });
  }
  async function refresh() {
    if (!enabled || !sources.length) return items;
    if (now() < blockedUntil) return items;
    const fresh = [];
    for (const q of buildQueries(sources)) {
      try { fresh.push(...(await fetchQuery(q))); } catch (e) { lastError = String(e && e.message || e); if (lastError === "rate_limited") break; }
    }
    if (fresh.length) {
      const seen = new Map();
      for (const it of [...fresh, ...items]) if (!seen.has(it.id)) seen.set(it.id, it);
      items = [...seen.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 300);
      fetchedAt = now();
      lastError = null;
      if (disk) { try { await disk.write("x_news", { items, fetchedAt }); } catch {} }
    } else if (!items.length && disk) {
      try { const d = await disk.read("x_news"); if (d && Array.isArray(d.items)) { items = d.items; fetchedAt = d.fetchedAt || 0; } } catch {}
    }
    return items;
  }
  async function ensure() {
    if (!enabled) return [];
    if (now() - fetchedAt < ttl && items.length) return items;
    if (!inflight) inflight = refresh().finally(() => { inflight = null; });
    return inflight;
  }
  /** latest({ sim, type, category, limit, sinceMs }) */
  async function latest({ sim = "", type = "", category = "", limit = 10, sinceMs = 0 } = {}) {
    const list = await ensure();
    return list.filter((it) => (!sim || it.sims.includes(sim)) && (!type || it.type === type) && (!category || it.category === category) && (!sinceMs || Date.parse(it.createdAt) >= sinceMs)).slice(0, Math.max(1, Math.min(50, limit)));
  }
  const simLabel = (id) => (config.sims && config.sims[id] && config.sims[id].label) || id;
  return { enabled, latest, refresh, format: (list, lang) => formatNews(list, lang, simLabel), sims: () => Object.keys(config.sims || {}), simLabel, status: () => ({ enabled, sources: sources.length, cached: items.length, fetchedAt, rateLimitedUntil: blockedUntil > now() ? blockedUntil : 0, lastError }) };
}

/** Plain text list for chat channels. */
export function formatNews(list, lang = "es", simLabel = (s) => s) {
  const TYPE = { es: { update: "Actualización", leak: "Rumor", video: "Vídeo", event: "Evento", news: "Noticia" }, en: { update: "Update", leak: "Rumour", video: "Video", event: "Event", news: "News" } }[lang === "en" ? "en" : "es"];
  if (!list.length) return lang === "en" ? "No community news right now." : "Sin novedades de la comunidad ahora mismo.";
  return list.map((it) => "• **" + TYPE[it.type] + (it.sims.length ? " · " + it.sims.map(simLabel).join("/") : "") + "** · " + it.text.slice(0, 180) + "\n  " + it.url).join("\n");
}
