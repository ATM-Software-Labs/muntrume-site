/**
 * Modular, configurable multi-source Radar connectors (YouTube, Reddit, X.com, Official iRacing).
 * - Zero hardcoded secrets: API keys and bearer tokens come strictly from `env` / `.dev.vars` / Worker secrets.
 * - Zero Cloudflare D1 reads.
 * - X.com is disabled by default (`enabled: false`) so there is no paid-API dependency unless explicitly enabled.
 */

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function splitCsv(val) {
  return String(val || "")
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isFlagEnabled(val, defaultVal = false) {
  if (val === undefined || val === null || val === "") return defaultVal;
  const s = String(val).trim().toLowerCase();
  if (s === "1" || s === "true" || s === "yes" || s === "on") return true;
  if (s === "0" || s === "false" || s === "no" || s === "off") return false;
  return defaultVal;
}

export function decodeXmlEntities(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRssItems(xml, source) {
  const out = [];
  const entryMatches = String(xml || "").match(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi) || [];
  for (const block of entryMatches.slice(0, 15)) {
    const title = decodeXmlEntities((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const linkTag = (block.match(/<link[^>]+href="([^"]+)"/i) || [])[1] || (block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || "";
    const url = decodeXmlEntities(linkTag);
    const summary = decodeXmlEntities(
      (block.match(/<(?:media:description|description|summary)[^>]*>([\s\S]*?)<\/(?:media:description|description|summary)>/i) || [])[1] || ""
    ).slice(0, 220);
    const publishedAt = decodeXmlEntities(
      (block.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i) || [])[1] || ""
    ) || new Date().toISOString();
    if (!title || !url) continue;
    out.push({
      id: fnv1a(`${source}:${url}`),
      source,
      title: title.slice(0, 110),
      summary,
      url,
      tags: ["2027S1", "Road"],
      publishedAt,
    });
  }
  return out;
}

/**
 * Builds normalized connector configuration from `env` + optional JSON file config.
 * Never exposes secrets in returned metadata.
 */
export function buildRadarSourcesConfig(env = {}, fileConfig = null) {
  const fc = fileConfig && typeof fileConfig === "object" ? fileConfig : {};
  const ytFile = fc.youtube || {};
  const rdFile = fc.reddit || {};
  const xFile = fc.x || {};
  const irFile = fc.iracing || {};

  const ytChannels = splitCsv(env.RADAR_YT_CHANNEL_IDS);
  const ytPlaylists = splitCsv(env.RADAR_YT_PLAYLIST_IDS);
  const ytRssUrls = splitCsv(env.RADAR_YT_RSS_URLS);
  const rdSubs = splitCsv(env.RADAR_REDDIT_SUBREDDITS);
  const xHandles = splitCsv(env.RADAR_X_HANDLES);

  return {
    iracing: {
      enabled: isFlagEnabled(env.RADAR_IRACING_RSS_ENABLED, irFile.enabled !== false),
      rssUrl: String(env.RADAR_IRACING_RSS_URL || irFile.rssUrl || "https://www.iracing.com/news/feed/").trim(),
    },
    youtube: {
      enabled: isFlagEnabled(env.RADAR_YT_ENABLED, ytFile.enabled !== false),
      apiKey: String(env.RADAR_YT_API_KEY || "").trim(),
      channelIds: ytChannels.length ? ytChannels : (Array.isArray(ytFile.channelIds) ? ytFile.channelIds : []),
      playlistIds: ytPlaylists.length ? ytPlaylists : (Array.isArray(ytFile.playlistIds) ? ytFile.playlistIds : []),
      rssUrls: ytRssUrls.length
        ? ytRssUrls
        : (Array.isArray(ytFile.rssUrls) && ytFile.rssUrls.length ? ytFile.rssUrls : ["https://www.youtube.com/feeds/videos.xml?user=iRacingTV"]),
    },
    reddit: {
      enabled: isFlagEnabled(env.RADAR_REDDIT_ENABLED, rdFile.enabled !== false),
      subreddits: rdSubs.length ? rdSubs : (Array.isArray(rdFile.subreddits) && rdFile.subreddits.length ? rdFile.subreddits : ["iRacing"]),
      userAgent: String(env.RADAR_REDDIT_USER_AGENT || rdFile.userAgent || "MuntruBot/1.0 (+https://bot.muntru.me)").trim(),
      limit: Math.max(1, Math.min(25, Number(env.RADAR_REDDIT_LIMIT || rdFile.limit || 12) || 12)),
    },
    x: {
      // Disabled by default: requires explicit RADAR_X_ENABLED=1 + bearer token or custom endpoint
      enabled: isFlagEnabled(env.RADAR_X_ENABLED, Boolean(xFile.enabled === true)),
      bearerToken: String(env.RADAR_X_BEARER_TOKEN || "").trim(),
      endpoint: String(env.RADAR_X_ENDPOINT || xFile.endpoint || "").trim(),
      handles: xHandles.length ? xHandles : (Array.isArray(xFile.handles) ? xFile.handles : []),
    },
  };
}

export async function fetchIRacingRssConnector({ config, fetchImpl }) {
  if (!config?.enabled || !config.rssUrl || typeof fetchImpl !== "function") {
    return { ok: false, skipped: true, items: [] };
  }
  try {
    const res = await fetchImpl(config.rssUrl, { headers: { "User-Agent": "MuntruBot/1.0 (+https://bot.muntru.me)" } });
    if (!res?.ok) return { ok: false, status: res?.status || 0, items: [] };
    const xml = await res.text();
    return { ok: true, status: res.status || 200, items: parseRssItems(xml, "iracing") };
  } catch {
    return { ok: false, error: true, items: [] };
  }
}

/**
 * YouTube connector: supports channel IDs, playlist IDs, RSS URLs, and optional Data API v3 key.
 * Gracefully uses RSS feeds when no API key is set, and never throws on empty lists.
 */
export async function fetchYouTubeConnector({ config, fetchImpl }) {
  if (!config?.enabled || typeof fetchImpl !== "function") {
    return { ok: false, skipped: true, items: [] };
  }
  const items = [];
  let okCount = 0;

  // 1) Optional YouTube Data API v3 for configured playlists/channels if RADAR_YT_API_KEY is present
  if (config.apiKey && (config.playlistIds?.length || config.channelIds?.length)) {
    for (const pid of (config.playlistIds || []).slice(0, 5)) {
      try {
        const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=8&playlistId=${encodeURIComponent(pid)}&key=${encodeURIComponent(config.apiKey)}`;
        const res = await fetchImpl(url);
        if (!res?.ok) continue;
        const data = await res.json();
        okCount++;
        for (const it of data?.items || []) {
          const sn = it?.snippet;
          const vid = sn?.resourceId?.videoId;
          if (!sn?.title || !vid) continue;
          items.push({
            id: fnv1a(`yt:${vid}`),
            source: "youtube",
            title: String(sn.title).slice(0, 110),
            summary: String(sn.description || "").replace(/\s+/g, " ").trim().slice(0, 220),
            url: `https://www.youtube.com/watch?v=${vid}`,
            tags: ["2027S1", "Road"],
            publishedAt: sn.publishedAt || new Date().toISOString(),
          });
        }
      } catch {}
    }
  }

  // 2) RSS feeds (direct rssUrls + UC... channel IDs + playlist IDs)
  const rssTargets = new Set(Array.isArray(config.rssUrls) ? config.rssUrls : []);
  for (const cid of config.channelIds || []) {
    if (/^UC[a-zA-Z0-9_-]{10,}$/.test(cid)) {
      rssTargets.add(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(cid)}`);
    } else if (/^https?:\/\//i.test(cid)) {
      rssTargets.add(cid);
    }
  }
  if (!config.apiKey) {
    for (const pid of config.playlistIds || []) {
      if (pid) rssTargets.add(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(pid)}`);
    }
  }

  for (const feedUrl of [...rssTargets].slice(0, 8)) {
    try {
      const res = await fetchImpl(feedUrl, { headers: { "User-Agent": "MuntruBot/1.0 (+https://bot.muntru.me)" } });
      if (!res?.ok) continue;
      const xml = await res.text();
      okCount++;
      items.push(...parseRssItems(xml, "youtube"));
    } catch {}
  }

  return { ok: okCount > 0, feedsChecked: rssTargets.size, items };
}

/**
 * Reddit connector: fetches configured subreddits with custom User-Agent,
 * gracefully handling HTTP 429 rate limits and network errors.
 */
export async function fetchRedditConnector({ config, fetchImpl }) {
  if (!config?.enabled || !config.subreddits?.length || typeof fetchImpl !== "function") {
    return { ok: false, skipped: true, items: [] };
  }
  const items = [];
  let okCount = 0;
  let rateLimited = false;
  let retryAfterSec = 0;

  for (const sub of config.subreddits.slice(0, 5)) {
    const cleanSub = String(sub).replace(/^r\//i, "").trim();
    if (!cleanSub) continue;
    try {
      const url = `https://www.reddit.com/r/${encodeURIComponent(cleanSub)}/hot.json?limit=${config.limit || 12}`;
      const res = await fetchImpl(url, {
        headers: {
          "User-Agent": config.userAgent || "MuntruBot/1.0 (+https://bot.muntru.me)",
          Accept: "application/json",
        },
      });
      if (res?.status === 429) {
        rateLimited = true;
        retryAfterSec = Number(res.headers?.get?.("retry-after") || 60) || 60;
        continue;
      }
      if (!res?.ok) continue;
      const parsed = await res.json();
      const children = parsed?.data?.children || [];
      okCount++;
      for (const ch of children) {
        const d = ch?.data;
        if (!d || d.stickied) continue;
        items.push({
          id: fnv1a(`reddit:${d.id || d.permalink}`),
          source: "reddit",
          title: String(d.title || "").slice(0, 110),
          summary: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 220),
          url: d.permalink ? `https://www.reddit.com${d.permalink}` : String(d.url || ""),
          tags: ["2027S1", "Road"],
          publishedAt: d.created_utc ? new Date(d.created_utc * 1000).toISOString() : new Date().toISOString(),
        });
      }
    } catch {}
  }

  return { ok: okCount > 0, rateLimited, retryAfterSec, items };
}

/**
 * X.com connector: disabled by default (`enabled: false`) with zero paid-API dependency.
 * Ready to activate later via `RADAR_X_ENABLED=1`, `RADAR_X_BEARER_TOKEN`, and `RADAR_X_HANDLES` (or custom endpoint).
 */
export async function fetchXConnector({ config, fetchImpl }) {
  if (!config?.enabled) {
    return { ok: false, enabled: false, skipped: true, reason: "disabled_by_default", items: [] };
  }
  if ((!config.bearerToken && !config.endpoint) || !config.handles?.length || typeof fetchImpl !== "function") {
    return { ok: false, enabled: true, skipped: true, reason: "missing_credentials_or_handles", items: [] };
  }
  try {
    const query = config.handles.slice(0, 8).map((h) => `from:${h.replace(/^@/, "")}`).join(" OR ");
    const targetUrl = config.endpoint || `https://api.x.com/2/tweets/search/recent?query=${encodeURIComponent(`(${query}) -is:retweet`)}&max_results=10&tweet.fields=created_at,author_id`;
    const headers = { "User-Agent": "MuntruBot/1.0 (+https://bot.muntru.me)", Accept: "application/json" };
    if (config.bearerToken) headers.Authorization = `Bearer ${config.bearerToken}`;
    const res = await fetchImpl(targetUrl, { headers });
    if (res?.status === 429) return { ok: false, enabled: true, rateLimited: true, items: [] };
    if (!res?.ok) return { ok: false, enabled: true, status: res?.status || 0, items: [] };
    const data = await res.json();
    const items = (Array.isArray(data?.data) ? data.data : []).map((t) => ({
      id: fnv1a(`x:${t.id}`),
      source: "x",
      title: String(t.text || "").replace(/\s+/g, " ").trim().slice(0, 110),
      summary: String(t.text || "").replace(/\s+/g, " ").trim().slice(0, 220),
      url: `https://x.com/i/web/status/${t.id}`,
      tags: ["2027S1", "Road"],
      publishedAt: t.created_at || new Date().toISOString(),
    })).filter((it) => it.title);
    return { ok: true, enabled: true, items };
  } catch {
    return { ok: false, enabled: true, error: true, items: [] };
  }
}
