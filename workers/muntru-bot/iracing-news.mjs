/**
 * Muntru Bot · Official iRacing news -> #race-forum (forum, RACING). REST only, 0 Cloudflare D1 reads.
 *
 * - Source: iracing.com WordPress REST API (posts + embedded featured media), one bounded GET per run.
 * - Every post ALWAYS carries a real photo: featured media -> Jetpack/Yoast image -> og:image / twitter:image /
 *   media:content / first valid <img> of the article HTML -> clean muntru.me cover. Never a text-only post.
 * - Dedupe: posted article URLs in Durable Object storage + existing forum thread titles (active and archived),
 *   so an article already shared by hand or by the bot is never posted twice.
 * - Road focus by default (same exclusions as the race-forum feed pipeline); capped posts per run, no retry loops,
 *   one storage write per run and only after something was really sent or adopted.
 */

export const IRACING_NEWS_KEY = "iracing_news_v1";
export const IRACING_NEWS_API = "https://www.iracing.com/wp-json/wp/v2/posts?per_page=12&_embed=wp:featuredmedia&_fields=id,date_gmt,link,title,excerpt,featured_media,jetpack_featured_media_url,yoast_head_json,_links,_embedded";
export const RACE_FORUM_ID = "1351882142078079017";
export const FALLBACK_COVER = "https://muntru.me/og/default.png";
export const OWN_NEWS_URL = "https://muntru.me/noticias/";
export const NEWS_MAX_PER_RUN = 3;
export const NEWS_MAX_AGE_MS = 4 * 24 * 3600_000;
export const NEWS_TIMEOUT_MS = 8000;
const KEEP_URLS = 200;

export const EXCLUDE_RE = /\b(oval|e?nascar|arca|dirt|sprint\s*cars?|midgets?|late\s*models?|world\s*of\s*outlaws|short\s*track|chili\s*bowl|knoxville|eldora|regional[- ]?tour)\b/i;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
export function decodeEntities(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (_, n) => { const c = Number(n); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { const c = parseInt(h, 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; })
    .replace(/&([a-z]+);/gi, (m, n) => (n.toLowerCase() in ENTITIES ? ENTITIES[n.toLowerCase()] : m));
}
export function stripHtml(s, max = 300) {
  const t = decodeEntities(String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").replace(/\s*\[(?:…|\.\.\.)\]\s*$/, "…").trim();
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : t;
}

/** Accepts only absolute http(s) raster images; rejects data URIs, svg, tracking pixels, emoji, avatars and icons. */
export function isUsableImage(url) {
  const s = String(url || "").trim();
  if (!/^https?:\/\/[^\s"'<>]+$/i.test(s)) return false;
  if (/\.svg(?:[?#]|$)/i.test(s)) return false;
  if (/(?:gravatar\.com|\/emoji\/|s\.w\.org|pixel|spacer|blank\.gif|1x1|favicon|\/avatars?\/|logo[-_]?small)/i.test(s)) return false;
  return true;
}
const abs = (u, base) => { try { return new URL(decodeEntities(String(u || "").trim()), base || "https://www.iracing.com/").href; } catch { return ""; } };

function metaContent(html, attr, key) {
  const re1 = new RegExp("<meta[^>]+" + attr + "=[\"']" + key + "[\"'][^>]*content=[\"']([^\"']+)[\"']", "i");
  const re2 = new RegExp("<meta[^>]+content=[\"']([^\"']+)[\"'][^>]*" + attr + "=[\"']" + key + "[\"']", "i");
  const m = String(html || "").match(re1) || String(html || "").match(re2);
  return m ? m[1] : "";
}

/** Image candidates from article / feed HTML, in priority order: og:image, twitter:image, media:content, first <img>. */
export function imagesFromHtml(html, base = "https://www.iracing.com/") {
  const h = String(html || "");
  const out = [];
  const push = (u) => { const a = u ? abs(u, base) : ""; if (a && isUsableImage(a) && !out.includes(a)) out.push(a); };
  push(metaContent(h, "property", "og:image:secure_url"));
  push(metaContent(h, "property", "og:image"));
  push(metaContent(h, "name", "twitter:image"));
  push(metaContent(h, "name", "twitter:image:src"));
  for (const m of h.matchAll(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["'][^>]*>/gi)) {
    if (!/medium=["'](?:video|audio)["']/i.test(m[0])) push(m[1]);
  }
  for (const m of h.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const w = Number((tag.match(/\bwidth=["']?(\d+)/i) || [])[1] || 0);
    if (w && w < 200) continue;
    const src = (tag.match(/\b(?:data-src|src)=["']([^"']+)["']/i) || [])[1];
    if (src && !/^data:/i.test(src)) push(src);
  }
  return out;
}

/** Best real image of a WordPress REST post (with _embed), or null. */
export function imageFromPost(post) {
  const p = post || {};
  const fm = p._embedded && Array.isArray(p._embedded["wp:featuredmedia"]) ? p._embedded["wp:featuredmedia"][0] : null;
  const sizes = (fm && fm.media_details && fm.media_details.sizes) || {};
  const cands = [
    fm && fm.source_url,
    sizes.large && sizes.large.source_url, sizes.full && sizes.full.source_url,
    p.jetpack_featured_media_url,
    p.yoast_head_json && Array.isArray(p.yoast_head_json.og_image) && p.yoast_head_json.og_image[0] && p.yoast_head_json.og_image[0].url,
    p.yoast_head_json && p.yoast_head_json.twitter_image,
  ];
  for (const c of cands) { const a = c ? abs(c) : ""; if (a && isUsableImage(a)) return a; }
  const html = (p.content && p.content.rendered) || (p.excerpt && p.excerpt.rendered) || "";
  return imagesFromHtml(html)[0] || null;
}

/** Normalised article from a REST post. */
export function normalizePost(post) {
  const p = post || {};
  const url = String(p.link || "").trim();
  const title = stripHtml(p.title && p.title.rendered, 200);
  const dateMs = Date.parse(String(p.date_gmt || p.date || "") + (/Z|[+-]\d\d:?\d\d$/.test(String(p.date_gmt || "")) ? "" : "Z"));
  return { id: p.id != null ? String(p.id) : url, url, title, summary: stripHtml(p.excerpt && p.excerpt.rendered, 280), dateMs: Number.isFinite(dateMs) ? dateMs : 0, image: imageFromPost(p) };
}

export const canonicalUrl = (u) => String(u || "").trim().toLowerCase().replace(/^http:/, "https:").replace(/[?#].*$/, "").replace(/\/+$/, "");
export const titleKey = (t) => decodeEntities(String(t || "")).toLowerCase().replace(/^\s*\[[^\]]*\]\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();

export function isRelevantNews(item, mode = "road") {
  if (!item || !item.url || !item.title) return false;
  if (String(mode) === "all") return true;
  return !EXCLUDE_RE.test(item.title + " " + item.summary + " " + item.url);
}

/** Forum thread payload: one embed with the article photo (always), title, summary and link. null without an image. */
export function buildNewsThread(item, { lang = "es", tagId = null, fallbackCover = FALLBACK_COVER } = {}) {
  if (!item || !item.url || !item.title) return null;
  const image = isUsableImage(item.image) ? item.image : (isUsableImage(fallbackCover) ? fallbackCover : null);
  if (!image) return null;
  const L = { es: ["Novedad oficial de iRacing", "Leer en muntru.me", "Fuente"], en: ["Official iRacing news", "Read on muntru.me", "Source"], ca: ["Novetat oficial d'iRacing", "Llegeix a muntru.me", "Font"] }[lang] || ["Novedad oficial de iRacing", "Leer en muntru.me", "Fuente"];
  const day = item.dateMs ? new Date(item.dateMs).toISOString().slice(0, 10) : null;
  const ownUrl = OWN_NEWS_URL;
  const payload = {
    name: item.title.replace(/\s+/g, " ").slice(0, 100),
    auto_archive_duration: 10080,
    message: {
      content: "📰 **" + L[0] + "**" + (day ? " · " + day : "") + "\n-# " + L[1] + ": <" + ownUrl + "> · " + L[2] + ": <" + item.url + ">",
      embeds: [{
        title: item.title.slice(0, 256), url: ownUrl, color: 0x1d4ed8,
        description: item.summary ? item.summary.slice(0, 600) : undefined,
        image: { url: image },
        footer: { text: "muntru.me/noticias" },
        timestamp: item.dateMs ? new Date(item.dateMs).toISOString() : undefined,
      }],
      allowed_mentions: { parse: [] },
    },
  };
  if (tagId) payload.applied_tags = [String(tagId)];
  return payload;
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0, data: { error: "timeout" } }), ms); })]);
  } catch (e) { return { ok: false, status: 0, data: { error: String((e && e.message) || e).slice(0, 80) } }; }
  finally { clearTimeout(timer); }
}

/** Fetches the latest official posts (one GET). Returns normalised items, newest first. */
export async function fetchIracingNews({ fetchImpl = globalThis.fetch, url = IRACING_NEWS_API, timeoutMs = NEWS_TIMEOUT_MS } = {}) {
  const res = await bounded(async () => {
    const r = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": "MuntruBot/1.0 (+https://muntru.me)" } });
    return { ok: r.ok, status: r.status, data: r.ok ? await r.json() : null };
  }, timeoutMs);
  if (!res || !res.ok || !Array.isArray(res.data)) return { ok: false, status: res && res.status, items: [] };
  return { ok: true, items: res.data.map(normalizePost).filter((x) => x.url && x.title).sort((a, b) => b.dateMs - a.dateMs) };
}

/** Last resort for a post without any image in the API: the article page's og:image / twitter:image / first <img>. */
export async function fetchArticleImage(url, { fetchImpl = globalThis.fetch, timeoutMs = NEWS_TIMEOUT_MS } = {}) {
  const res = await bounded(async () => {
    const r = await fetchImpl(url, { headers: { accept: "text/html", "user-agent": "MuntruBot/1.0 (+https://muntru.me)" } });
    return { ok: r.ok, status: r.status, data: r.ok ? (await r.text()).slice(0, 400_000) : "" };
  }, timeoutMs);
  return res && res.ok ? imagesFromHtml(res.data, url)[0] || null : null;
}

/**
 * One pass: post the newest unseen official articles in #race-forum, each with its photo.
 * Returns { ok, action, posted: [...], adopted: n, writes }.
 */
export async function runIracingNews({ env = {}, api, store, fetchImpl = globalThis.fetch, now = Date.now(), dryRun = false, log = () => {}, maxPerRun = NEWS_MAX_PER_RUN, maxAgeMs = NEWS_MAX_AGE_MS, items = null } = {}) {
  if (String(env.IRACING_NEWS_ENABLED || "1") === "0") return { ok: true, skipped: true, reason: "disabled", writes: 0 };
  const forumId = String(env.IRACING_NEWS_CHANNEL_ID || env.DISCORD_CH_RACE_FORUM || RACE_FORUM_ID).trim();
  if (!forumId || forumId === String(env.GENERAL_CHANNEL_ID || "1188239583478022167")) return { ok: true, skipped: true, reason: "no_forum", writes: 0 };
  const state = (store && (await store.get(IRACING_NEWS_KEY))) || {};
  const seen = new Set((Array.isArray(state.urls) ? state.urls : []).map(canonicalUrl));
  let list = items;
  if (!list) { const f = await fetchIracingNews({ fetchImpl }); if (!f.ok) return { ok: false, action: "failed", reason: "fetch_failed", status: f.status, writes: 0 }; list = f.items; }
  const mode = env.IRACING_NEWS_FILTER || "road";
  const fresh = list.filter((x) => !seen.has(canonicalUrl(x.url)) && isRelevantNews(x, mode) && (!x.dateMs || now - x.dateMs <= maxAgeMs)).sort((a, b) => a.dateMs - b.dateMs);
  if (!fresh.length) return { ok: true, skipped: true, reason: "nothing_new", writes: 0 };
  // Existing forum threads (active + archived): an article already posted (by hand or before) is adopted, never re-posted.
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const [act, arch, ch] = await Promise.all([
    bounded(() => api("GET", "/guilds/" + guildId + "/threads/active"), NEWS_TIMEOUT_MS),
    bounded(() => api("GET", "/channels/" + forumId + "/threads/archived/public?limit=50"), NEWS_TIMEOUT_MS),
    bounded(() => api("GET", "/channels/" + forumId), NEWS_TIMEOUT_MS),
  ]);
  if (ch && ch.ok && ch.data && ch.data.type !== 15) return { ok: false, skipped: true, reason: "not_a_forum", writes: 0 };
  const threads = [...((act && act.ok && act.data && act.data.threads) || []), ...((arch && arch.ok && arch.data && arch.data.threads) || [])].filter((t) => String(t.parent_id) === forumId);
  const existingTitles = new Set(threads.map((t) => titleKey(t.name)));
  const tags = (ch && ch.ok && ch.data && Array.isArray(ch.data.available_tags)) ? ch.data.available_tags : [];
  const tag = tags.find((t) => /^(news|noticias|novedades|iracing)$/i.test(String(t.name))) || tags.find((t) => /^others?$/i.test(String(t.name))) || null;
  const posted = [];
  let adopted = 0;
  for (const item of fresh) {
    if (posted.length >= maxPerRun) break;
    if (existingTitles.has(titleKey(item.title))) { seen.add(canonicalUrl(item.url)); adopted++; continue; }
    if (!isUsableImage(item.image)) item.image = (await fetchArticleImage(item.url, { fetchImpl })) || null;
    const payload = buildNewsThread(item, { lang: env.IRACING_NEWS_LANG || "es", tagId: tag && tag.id, fallbackCover: env.IRACING_NEWS_FALLBACK_COVER || FALLBACK_COVER });
    if (!payload) continue;
    if (dryRun) { posted.push({ url: item.url, title: item.title, image: payload.message.embeds[0].image.url, dry: true }); continue; }
    const res = await bounded(() => api("POST", "/channels/" + forumId + "/threads", payload), NEWS_TIMEOUT_MS);
    if (!res || !res.ok) { log({ msg: "iracing_news_post_failed", status: res && res.status }); break; }
    seen.add(canonicalUrl(item.url));
    existingTitles.add(titleKey(item.title));
    posted.push({ url: item.url, title: item.title, image: payload.message.embeds[0].image.url, threadId: (res.data && res.data.id) || null });
  }
  const changed = !dryRun && (posted.length > 0 || adopted > 0);
  if (changed && store) await store.put(IRACING_NEWS_KEY, { urls: [...seen].slice(-KEEP_URLS), at: now });
  return { ok: true, action: posted.length && !dryRun ? "sent" : dryRun ? "dry" : "skipped", posted, adopted, writes: changed ? 1 : 0 };
}
