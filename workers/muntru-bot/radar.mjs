/**
 * Muntru Bot · Periodic Simracing Radar & `/radar` (0 Cloudflare D1 reads).
 *
 * Sources:
 * - Official iRacing News RSS (https://www.iracing.com/news/feed/)
 * - Official iRacing YouTube RSS (https://www.youtube.com/feeds/videos.xml?user=iRacingTV)
 * - Reddit r/iRacing (hot JSON, graceful fallback on rate-limit)
 * - Curated X sources metadata + local 2027 S1 BoP / Race Forum feed (`virtual:race-forum-feed`)
 *
 * Strict filtering:
 * - Only GT3, GT Sprint, IMSA, NEC, physics/BoP/tire patches, and 2027 Season 1 road/formula.
 * - Excludes fixed, regional-tour / regional tour, ovals/NASCAR/dirt, and external setup brands.
 * - Deduplicates by normalized URL/ID in Durable Object / local JSON storage (0 D1 reads).
 * - Never starts messages or titles with an emoji; wraps bare URLs in <...>.
 */

import { isAutomatedPostBlocked, CHANNEL_ROUTES } from "./channel-policy.mjs";

export const RADAR_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

const RELEVANT_RE = /\b(gt3|gt\s*sprint|imsa|nec|n[uü]rburgring|endurance|bop|tire|tyre|neum[aá]tico|physics|f[ií]sica|patch|hotfix|release\s*notes|2027\s*season\s*1|2027\s*s1|27s1|gtp|lmp2|temerario|paul\s*ricard|watkins\s*glen|monza|daytona|sebring|le\s*mans|career\s*mode|touring\s*car)\b/i;
const EXCLUDED_RE = /\b(fixed|regional[\s-]*tour|oval|nascar|dirt|short\s*track|superspeedway|stock\s*car|arca|midget|sprint\s*car|late\s*model|world\s*of\s*outlaws|hymo|vrs|coach\s*dave|cda|grid\s*and\s*go|p1doks|majors\s*garage)\b/i;

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function decodeXmlEntities(s) {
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

export function normalizeItemKey(item) {
  const rawUrl = String(item?.url || "").trim().toLowerCase().replace(/\/+$/, "");
  if (rawUrl) return `url:${fnv1a(rawUrl)}`;
  const rawId = String(item?.id || item?.title || "").trim().toLowerCase();
  return `id:${fnv1a(rawId)}`;
}

export function isRadarRelevant(item) {
  if (!item || typeof item !== "object") return false;
  const text = `${item.title || ""} ${item.summary || ""} ${(item.tags || []).join(" ")}`.trim();
  if (!text) return false;
  if (EXCLUDED_RE.test(text)) return false;
  return RELEVANT_RE.test(text);
}

function parseRssItems(xml, source) {
  const out = [];
  const entryMatches = xml.match(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi) || [];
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
 * Fetches live items from Official iRacing RSS, YouTube iRacingTV RSS, and Reddit r/iRacing,
 * merges with the local Race Forum feed fallback, filters strictly, and deduplicates by URL/ID.
 */
export async function fetchLiveRadarItems({ fetchImpl = globalThis.fetch, fallbackItems = [] } = {}) {
  const gathered = [];
  const sourcesStatus = { iracing: false, youtube: false, reddit: false, fallback: Array.isArray(fallbackItems) ? fallbackItems.length : 0 };

  if (typeof fetchImpl === "function") {
    const fetchText = async (url, headers = {}) => {
      try {
        const res = await fetchImpl(url, { headers: { "User-Agent": "MuntruBot/1.0 (+https://bot.muntru.me)", ...headers } });
        if (!res.ok) return null;
        return await res.text();
      } catch {
        return null;
      }
    };

    const [irXml, ytXml, rdTxt] = await Promise.all([
      fetchText("https://www.iracing.com/news/feed/"),
      fetchText("https://www.youtube.com/feeds/videos.xml?user=iRacingTV"),
      fetchText("https://www.reddit.com/r/iRacing/hot.json?limit=12", { Accept: "application/json" }),
    ]);

    if (irXml) {
      sourcesStatus.iracing = true;
      gathered.push(...parseRssItems(irXml, "iracing"));
    }
    if (ytXml) {
      sourcesStatus.youtube = true;
      gathered.push(...parseRssItems(ytXml, "youtube"));
    }
    if (rdTxt) {
      try {
        const parsed = JSON.parse(rdTxt);
        const children = parsed?.data?.children || [];
        sourcesStatus.reddit = true;
        for (const ch of children) {
          const d = ch?.data;
          if (!d || d.stickied) continue;
          gathered.push({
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
  }

  for (const fb of Array.isArray(fallbackItems) ? fallbackItems : []) {
    gathered.push(fb);
  }

  const seen = new Set();
  const filtered = [];
  for (const item of gathered) {
    if (!isRadarRelevant(item)) continue;
    const key = normalizeItemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    filtered.push({ ...item, dedupeKey: key });
  }

  return { items: filtered, sourcesStatus };
}

function sourceLabel(src) {
  const s = String(src || "").toLowerCase();
  if (s === "iracing") return "iRacing Oficial";
  if (s === "youtube") return "YouTube";
  if (s === "reddit") return "Reddit";
  if (s === "x") return "X";
  if (s === "bop") return "BoP 2027 S1";
  return "Radar";
}

/**
 * Builds a clean digest embed for Discord (`#races` / strategies or `/radar`).
 * Never starts content or title with an emoji; wraps all URLs in <...>.
 */
export function buildRadarDigestPayload({ items = [], forumThreadUrl = null, lang = "es", sourceFilter = "todas", origin = "https://muntru.me", xSourcesCount = 12, isCommand = false }) {
  const isEn = String(lang || "es").toLowerCase().startsWith("en");
  const baseOrigin = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const slice = items.slice(0, 5);

  const lines = slice.map((it) => {
    const tag = sourceLabel(it.source);
    const cleanTitle = String(it.title || "").replace(/[\r\n]+/g, " ").trim().slice(0, 95);
    const link = it.url ? `<${it.url}>` : `<${baseOrigin}/calendar/>`;
    return `• **${tag}** · ${cleanTitle}\n  ${link}`;
  });

  const title = isCommand
    ? (isEn ? `Simracing Radar · 2027 Season 1 (${sourceFilter})` : `Radar Simracing · 2027 Season 1 (${sourceFilter})`)
    : (isEn ? "Radar Digest · 2027 Season 1 (Road / GT3 / IMSA / NEC)" : "Resumen Radar · 2027 Season 1 (Road / GT3 / IMSA / NEC)");

  const fields = [
    {
      name: isEn ? `Filtered Updates (${slice.length})` : `Novedades filtradas (${slice.length})`,
      value: lines.length ? lines.join("\n").slice(0, 1020) : (isEn ? "No new road/GT3/IMSA items right now." : "Sin novedades road/GT3/IMSA nuevas en este ciclo."),
      inline: false,
    },
  ];

  if (forumThreadUrl) {
    fields.push({
      name: isEn ? "Race Forum Thread" : "Hilo en Race Forum",
      value: isEn
        ? `Discussion opened in Race Forum: <${forumThreadUrl}>`
        : `Debate abierto en Race Forum: <${forumThreadUrl}>`,
      inline: false,
    });
  }

  fields.push({
    name: isEn ? "Active Sources (0 D1)" : "Fuentes conectadas (0 D1)",
    value: isEn
      ? `Official iRacing · YouTube · Reddit · ${xSourcesCount} curated X sources · BoP 2027 S1 (<${baseOrigin}/bop/>)`
      : `iRacing Oficial · YouTube · Reddit · ${xSourcesCount} fuentes curadas de X · BoP 2027 S1 (<${baseOrigin}/bop/>)`,
    inline: false,
  });

  return {
    content: isCommand
      ? (isEn ? "Latest filtered simracing radar updates (road/formula only)." : "Últimas novedades filtradas del radar simracing (solo road/formula).")
      : (isEn ? "New 2027 Season 1 radar digest published." : "Nuevo resumen del radar 2027 Season 1 publicado."),
    embeds: [
      {
        title,
        description: isEn
          ? "Filtered strictly to GT3, GT Sprint, IMSA, NEC, physics/BoP/tire patches and 2027 S1 (no fixed, no regional tours, no ovals)."
          : "Filtrado estrictamente a GT3, GT Sprint, IMSA, NEC, parches de física/BoP/neumáticos y 2027 S1 (sin fixed, sin regionales ni óvalos).",
        color: 0xF59E0B,
        fields,
        footer: { text: "Muntru Bot · Radar 2027 Season 1" },
        timestamp: new Date().toISOString(),
      },
    ],
    flags: 4,
    allowed_mentions: { parse: [] },
  };
}

/**
 * Runs one periodic Radar cycle:
 * - Checks 6h cooldown unless forced.
 * - Deduplicates by URL/ID in DO JSON storage (`radar_seen_ids`, 0 D1).
 * - Creates 1 structured thread in `#race-forum` for the top new item (auto-applying forum tag if required).
 * - Posts a clean digest in the Discord news/strategies channel linking both the source and the Race Forum thread.
 */
export async function runRadarCycle({
  env = {},
  api,
  store,
  fallbackFeed = null,
  fetchImpl = globalThis.fetch,
  force = false,
  dryRun = false,
  now = new Date(),
}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const lastRunMs = store ? Number((await store.get("radar_last_run_ms")) || 0) : 0;
  if (!force && lastRunMs && nowMs - lastRunMs < RADAR_INTERVAL_MS) {
    return { ok: true, skipped: true, reason: "cooldown", nextRunInMin: Math.ceil((RADAR_INTERVAL_MS - (nowMs - lastRunMs)) / 60000) };
  }

  const fallbackItems = Array.isArray(fallbackFeed?.items) ? fallbackFeed.items : [];
  const xSourcesCount = Number(fallbackFeed?.sourcesChecked?.xCuratedSources?.count || 12);
  const { items, sourcesStatus } = await fetchLiveRadarItems({ fetchImpl, fallbackItems });

  const prevSeen = store ? (await store.get("radar_seen_ids")) : [];
  const seenSet = new Set(Array.isArray(prevSeen) ? prevSeen : []);
  const unseen = items.filter((it) => !seenSet.has(it.dedupeKey));

  if (!unseen.length) {
    if (store && !dryRun) await store.put("radar_last_run_ms", nowMs);
    return { ok: true, skipped: true, reason: "no_new_items", totalFiltered: items.length, sourcesStatus };
  }

  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const raceForumId = String(env.AUTOSORT?.targets?.raceForum || "1351882142078079017");
  const digestChannelId = String(
    env.RADAR_CHANNEL_ID ||
    env.AUTOSORT?.targets?.races ||
    env.DISCORD_CH_ENDURANCE_STINTS ||
    CHANNEL_ROUTES.series
  ).trim();
  if (isAutomatedPostBlocked(digestChannelId, env)) {
    return { ok: true, skipped: true, reason: "blocked_in_general", digestChannelId };
  }

  const batch = unseen.slice(0, 5);
  const topItem = batch[0];

  if (dryRun) {
    const preview = buildRadarDigestPayload({ items: batch, lang: "es", origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", xSourcesCount });
    return { ok: true, dryRun: true, newCount: batch.length, topItem, digestChannelId, raceForumId, sourcesStatus, payload: preview };
  }

  // 1) Create structured Race Forum thread for the top new item
  let forumThreadId = null;
  let forumThreadUrl = null;
  let raceForumStatus = 0;
  if (raceForumId && topItem) {
    const chRes = await api("GET", `/channels/${raceForumId}`);
    const forumCh = chRes?.ok ? chRes.data : null;
    const threadBody = [
      `Radar 2027 Season 1 · ${sourceLabel(topItem.source)}`,
      topItem.summary ? `${topItem.summary}` : "Novedad relevante filtrada para Muntrume Motorsport (solo road/formula).",
      `• Fuente: <${topItem.url}>`,
      `• Calendario y setups 2027 S1: <${String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "")}/setups/>`,
    ].join("\n");

    let threadRes;
    if (forumCh && forumCh.type === 15) {
      const payload = {
        name: `Radar · ${String(topItem.title || "Novedad 2027 S1").slice(0, 88)}`,
        message: { content: threadBody, flags: 4, allowed_mentions: { parse: [] } },
      };
      if (Array.isArray(forumCh.available_tags) && forumCh.available_tags.length > 0) {
        payload.applied_tags = [forumCh.available_tags[0].id];
      }
      threadRes = await api("POST", `/channels/${raceForumId}/threads`, payload);
    } else {
      threadRes = await api("POST", `/channels/${raceForumId}/messages`, {
        content: threadBody,
        flags: 4,
        allowed_mentions: { parse: [] },
      });
    }
    raceForumStatus = threadRes?.status || 0;
    if (threadRes?.ok && threadRes.data?.id) {
      forumThreadId = String(threadRes.data.id);
      forumThreadUrl = `https://discord.com/channels/${guildId}/${forumThreadId}`;
    }
  }

  // 2) Publish clean digest in the Discord news/strategies channel
  const digestPayload = buildRadarDigestPayload({
    items: batch,
    forumThreadUrl,
    lang: env.RADAR_LANG || "es",
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    xSourcesCount,
    isCommand: false,
  });
  const digestRes = await api("POST", `/channels/${digestChannelId}/messages`, digestPayload);

  if (store && (digestRes?.ok || raceForumStatus === 201 || raceForumStatus === 200)) {
    for (const it of batch) seenSet.add(it.dedupeKey);
    const trimmed = [...seenSet].slice(-250);
    await store.put("radar_seen_ids", trimmed);
    await store.put("radar_last_run_ms", nowMs);
    await store.put("radar_last_items", { updatedAt: new Date(nowMs).toISOString(), forumThreadUrl, items: batch });
  }

  return {
    ok: Boolean(digestRes?.ok),
    skipped: false,
    newCount: batch.length,
    raceForumStatus,
    forumThreadId,
    digestStatus: digestRes?.status || 0,
    digestChannelId,
    digestMessageId: digestRes?.data?.id || null,
    sourcesStatus,
  };
}

/**
 * Fast-path handler for `/radar` (mobile & desktop, server & DM, < 5 ms, 0 D1).
 */
export function handleRadarInteraction(interaction, fallbackFeed = null, env = {}) {
  if (!interaction || interaction.type !== 2 || interaction?.data?.name !== "radar") return null;
  const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
  const srcOpt = opts.find((o) => o.name === "fuente" || o.name === "source");
  const privOpt = opts.find((o) => o.name === "solo_para_mi" || o.name === "private");
  const sourceFilter = srcOpt ? String(srcOpt.value || "todas").toLowerCase() : "todas";
  const isPrivate = Boolean(privOpt && privOpt.value === true);

  const locale = String(interaction.locale || interaction.guild_locale || "es").toLowerCase();
  const lang = locale.startsWith("en") ? "en" : "es";

  const rawItems = Array.isArray(fallbackFeed?.items) ? fallbackFeed.items.filter(isRadarRelevant) : [];
  const filtered = sourceFilter === "todas"
    ? rawItems
    : rawItems.filter((it) => String(it.source || "").toLowerCase() === sourceFilter);

  const xSourcesCount = Number(fallbackFeed?.sourcesChecked?.xCuratedSources?.count || 12);
  const payload = buildRadarDigestPayload({
    items: filtered.length ? filtered : rawItems,
    lang,
    sourceFilter,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    xSourcesCount,
    isCommand: true,
  });
  if (isPrivate) payload.flags = 68; // ephemeral + suppress embeds on bare links
  return { response: { type: 4, data: payload } };
}
