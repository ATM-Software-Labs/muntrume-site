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

import { resolveInteractionLang } from "./lang.mjs";
import { isAutomatedPostBlocked, CHANNEL_ROUTES } from "./channel-policy.mjs";
import { youtubeId, trackKey, currentWeekTrackKeys, isGuideVideoAllowed } from "./guides-hotlaps.mjs";
import { preferOwnItem } from "./own-links.mjs";
import { isExternalBrandText } from "./brand-filter.mjs";
import { buildSpecialEventThread } from "./special-events-forum.mjs";
import {
  buildRadarSourcesConfig,
  fetchIRacingRssConnector,
  fetchYouTubeConnector,
  fetchRedditConnector,
  fetchXConnector,
} from "./radar-sources.mjs";

export const RADAR_INTERVAL_MS = 12 * 60 * 60 * 1000; // source polling: every 12 h (was 6 h)
export const RADAR_MIN_MINOR_BATCH = 2;
/** RACES anti-spam: at most one Radar digest per 24 h and 3 per rolling 7 days (forced /radar runs bypass it). */
export const RADAR_DIGEST_MIN_GAP_MS = 24 * 60 * 60 * 1000;
export const RADAR_DIGEST_MAX_PER_WEEK = 3;
export const RADAR_DIGEST_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const RADAR_DIGEST_LOG_KEY = "radar_digest_log";

/** RACE FORUM is reserved for important races / special events (never generic news, patches or clips). */
const IMPORTANT_EVENT_RE = /(special\s*events?|evento\s*especial|esdeveniment\s*especial|\b\d{1,2}\s*h(?:ours?|oras|ores)?\s+(?:of|de|del|at)\b|\b(?:24|12|10|8|6)\s*(?:h|hours?|horas|hores)\b|petit\s*le\s*mans|roar\s*before|daytona\s*24|rolex\s*24|sebring\s*12|bathurst\s*12|spa\s*24|n[uü]rburgring\s*24|24\s*heures|le\s*mans\s*24|world\s*championship|championship\s*finals?|season\s*finale)/i;
const NOT_EVENT_TITLE_RE = /\b(hotfix|patch|release\s*notes|bop|career\s*mode|new\s*feature|new\s*content|updated\s*content)\b/i;

export function isImportantRaceEvent(item) {
  if (!item || typeof item !== "object") return false;
  const text = (item.title || "") + " " + (item.summary || "") + " " + (Array.isArray(item.tags) ? item.tags.join(" ") : "");
  if (!text.trim()) return false;
  if (NOT_EVENT_TITLE_RE.test(String(item.title || "")) && !/special\s*event/i.test(text)) return false;
  return IMPORTANT_EVENT_RE.test(text);
}

/** Pure limiter for Radar digests in RACES. log = array of past post timestamps (ms). */
export function radarDigestAllowed(log = [], nowMs = Date.now()) {
  const recent = (Array.isArray(log) ? log : []).map(Number).filter((t) => Number.isFinite(t) && t <= nowMs && nowMs - t < RADAR_DIGEST_WINDOW_MS).sort((a, b) => a - b);
  const last = recent.length ? recent[recent.length - 1] : 0;
  if (last && nowMs - last < RADAR_DIGEST_MIN_GAP_MS) {
    return { ok: false, reason: "min_gap", nextInMin: Math.ceil((RADAR_DIGEST_MIN_GAP_MS - (nowMs - last)) / 60000), recent };
  }
  if (recent.length >= RADAR_DIGEST_MAX_PER_WEEK) {
    return { ok: false, reason: "weekly_cap", nextInMin: Math.ceil((RADAR_DIGEST_WINDOW_MS - (nowMs - recent[0])) / 60000), recent };
  }
  return { ok: true, reason: null, nextInMin: 0, recent };
}

const RELEVANT_RE = /\b(gt3|gt\s*sprint|imsa|nec|n[uü]rburgring|endurance|bop|tire|tyre|neum[aá]tico|physics|f[ií]sica|patch|hotfix|release\s*notes|2027\s*season\s*1|2027\s*s1|27s1|gtp|lmp2|temerario|paul\s*ricard|watkins\s*glen|monza|daytona|sebring|le\s*mans|career\s*mode|touring\s*car)\b/i;
const EXCLUDED_RE = /\b(fixed|regional[\s-]*tour|oval|nascar|dirt|short\s*track|superspeedway|stock\s*car|arca|midget|sprint\s*car|late\s*model|world\s*of\s*outlaws|hymo|vrs|coach\s*dave|cda|grid\s*and\s*go|p1doks|majors\s*garage)\b/i;
const ENDURANCE_TAG_RE = /\b(endurance|resistencia|stint|24h|12h|6h|nec|n[uü]rburgring\s*endurance|le\s*mans|daytona\s*24|sebring\s*12|petit\s*le\s*mans)\b/i;

function truncateClean(text, maxLen = 140) {
  const s = String(text || "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.5 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function chunkLinesForFields(fieldTitle, lines, maxLen = 980) {
  const safe = Array.isArray(lines) ? lines : [];
  if (!safe.length) return [{ name: fieldTitle.slice(0, 256), value: "—", inline: false }];
  const fields = [];
  let buf = [];
  let len = 0;
  for (const line of safe) {
    const addLen = (buf.length ? 1 : 0) + line.length;
    if (buf.length > 0 && len + addLen > maxLen) {
      const idx = fields.length + 1;
      fields.push({ name: (idx === 1 ? fieldTitle : `${fieldTitle} (${idx})`).slice(0, 256), value: buf.join("\n"), inline: false });
      buf = [line];
      len = line.length;
    } else {
      buf.push(line);
      len += addLen;
    }
  }
  if (buf.length > 0) {
    const idx = fields.length + 1;
    fields.push({ name: (idx === 1 ? fieldTitle : `${fieldTitle} (${idx})`).slice(0, 256), value: buf.join("\n"), inline: false });
  }
  return fields;
}

export function isMajorRadarItem(item) {
  if (!item || typeof item !== "object") return false;
  const src = String(item.source || "").toLowerCase();
  if (src === "iracing" || src === "bop") return true;
  const txt = `${item.title || ""} ${item.summary || ""}`;
  return /\b(patch|hotfix|release\s*notes|bop|2027\s*season\s*1|2027\s*s1)\b/i.test(txt);
}

/**
 * Selects matching `#race-forum` tags based on batch content.
 * Never defaults to `Endurance` when the items are not endurance-related.
 */
export function pickForumTagIds(availableTags = [], batch = []) {
  if (!Array.isArray(availableTags) || !availableTags.length) return [];
  const text = (Array.isArray(batch) ? batch : [])
    .map((it) => `${it?.title || ""} ${it?.summary || ""} ${(it?.tags || []).join(" ")} ${it?.source || ""}`)
    .join(" ");

  const wantEndurance = ENDURANCE_TAG_RE.test(text);
  const candidates = [];
  for (const tag of availableTags) {
    const tname = String(tag?.name || "").toLowerCase();
    if (!tag?.id || !tname) continue;
    if (/\b(endurance|resistencia|nec)\b/.test(tname)) {
      if (wantEndurance) candidates.push(tag.id);
      continue;
    }
    if (/\b(gt3|gt\s*sprint)\b/.test(tname) && /\b(gt3|gt\s*sprint)\b/i.test(text)) { candidates.push(tag.id); continue; }
    if (/\b(imsa|gtp|lmp2)\b/.test(tname) && /\b(imsa|gtp|lmp2)\b/i.test(text)) { candidates.push(tag.id); continue; }
    if (/\b(bop|setup|setups|telemetr)\b/.test(tname) && /\b(bop|setup|tire|tyre|physics|f[ií]sica)\b/i.test(text)) { candidates.push(tag.id); continue; }
    if (/\b(news|noticias|radar|update|parche|general|road|iracing)\b/.test(tname)) { candidates.push(tag.id); continue; }
  }
  return [...new Set(candidates)].slice(0, 3);
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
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

/** YouTube items only when they name a track raced this week. Unknown week tracks: drop every video. */
export function isRadarVideoAllowed(item, allowedTrackKeys = []) {
  if (!item) return false;
  const src = String(item.source || "").toLowerCase();
  const isYt = src === "youtube" || Boolean(youtubeId(item.url));
  if (!isYt) return true;
  if (isExternalBrandText(item.title) || isExternalBrandText(item.channel) || isExternalBrandText(item.summary)) return false;
  if (!Array.isArray(allowedTrackKeys) || !allowedTrackKeys.length) return false;
  const mentioned = trackKey((item.title || "") + " " + (item.summary || ""));
  if (!mentioned) return false;
  return allowedTrackKeys.includes(mentioned) && isGuideVideoAllowed({ id: youtubeId(item.url) || "xxxxxxxxxxx", title: item.title, channel: item.channel, track: mentioned }, { allowedTrackKeys });
}

/**
 * Fetches live items from modular Radar connectors (Official iRacing RSS, YouTube, Reddit, and optional X.com),
 * merges with the local Race Forum feed fallback, filters strictly, and deduplicates by URL/ID.
 */
export async function fetchLiveRadarItems({ fetchImpl = globalThis.fetch, fallbackItems = [], env = {}, sourcesConfig = null, allowedTrackKeys = null } = {}) {
  const cfg = buildRadarSourcesConfig(env, sourcesConfig);
  const gathered = [];
  const sourcesStatus = {
    iracing: false,
    youtube: false,
    reddit: false,
    redditRateLimited: false,
    x: false,
    xEnabled: Boolean(cfg.x?.enabled),
    fallback: Array.isArray(fallbackItems) ? fallbackItems.length : 0,
  };

  if (typeof fetchImpl === "function") {
    const [irRes, ytRes, rdRes, xRes] = await Promise.all([
      fetchIRacingRssConnector({ config: cfg.iracing, fetchImpl }),
      fetchYouTubeConnector({ config: cfg.youtube, fetchImpl }),
      fetchRedditConnector({ config: cfg.reddit, fetchImpl }),
      fetchXConnector({ config: cfg.x, fetchImpl }),
    ]);

    if (irRes?.ok) { sourcesStatus.iracing = true; gathered.push(...(irRes.items || [])); }
    if (ytRes?.ok) { sourcesStatus.youtube = true; gathered.push(...(ytRes.items || [])); }
    if (rdRes?.rateLimited) { sourcesStatus.redditRateLimited = true; }
    if (rdRes?.ok) { sourcesStatus.reddit = true; gathered.push(...(rdRes.items || [])); }
    if (xRes?.ok) { sourcesStatus.x = true; gathered.push(...(xRes.items || [])); }
  }

  for (const fb of Array.isArray(fallbackItems) ? fallbackItems : []) {
    gathered.push(fb);
  }

  const seen = new Set();
  const filtered = [];
  for (const item of gathered) {
    if (!isRadarRelevant(item)) continue;
    if (Array.isArray(allowedTrackKeys) && !isRadarVideoAllowed(item, allowedTrackKeys)) continue;
    const owned = preferOwnItem(item, env.PUBLIC_SITE_ORIGIN || "https://muntru.me");
    const key = normalizeItemKey(owned);
    if (seen.has(key)) continue;
    seen.add(key);
    filtered.push({ ...owned, dedupeKey: key });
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
  const isCa = String(lang || "").toLowerCase() === "ca";
  const baseOrigin = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const slice = items.slice(0, 6);

  const lines = slice.map((it) => {
    const tag = sourceLabel(it.source);
    const cleanTitle = truncateClean(it.title || "", 95);
    const link = it.url ? `${it.url}` : `${baseOrigin}/calendar/`;
    return `• **${tag}** · ${cleanTitle}\n  ${link}`;
  });

  const title = isCommand
    ? (isEn ? `Simracing Radar · 2027 Season 1 (${sourceFilter})` : (isCa ? `Radar Simracing · 2027 Season 1 (${sourceFilter})` : `Radar Simracing · 2027 Season 1 (${sourceFilter})`))
    : (isEn ? "Radar Digest · 2027 Season 1 (Road / GT3 / IMSA / NEC)" : (isCa ? "Resum Radar · 2027 Season 1 (Road / GT3 / IMSA / NEC)" : "Resumen Radar · 2027 Season 1 (Road / GT3 / IMSA / NEC)"));

  const fields = lines.length
    ? chunkLinesForFields(isEn ? `Filtered Updates (${slice.length})` : (isCa ? `Novetats filtrades (${slice.length})` : `Novedades filtradas (${slice.length})`), lines, 980)
    : [{
      name: isEn ? "Filtered Updates (0)" : (isCa ? "Novetats filtrades (0)" : "Novedades filtradas (0)"),
      value: isEn ? "No new road/GT3/IMSA items right now." : (isCa ? "Sense novetats road/GT3/IMSA noves en aquest cicle." : "Sin novedades road/GT3/IMSA nuevas en este ciclo."),
      inline: false,
    }];

  if (forumThreadUrl) {
    fields.push({
      name: isEn ? "Race Forum Thread" : (isCa ? "Fil a Race Forum" : "Hilo en Race Forum"),
      value: isEn
        ? `Discussion opened in Race Forum: ${forumThreadUrl}`
        : (isCa ? `Debat obert a Race Forum: ${forumThreadUrl}` : `Debate abierto en Race Forum: ${forumThreadUrl}`),
      inline: false,
    });
  }

  fields.push({
    name: isEn ? "Active Sources (0 D1)" : (isCa ? "Fonts connectades (0 D1)" : "Fuentes conectadas (0 D1)"),
    value: isEn
      ? `Official iRacing · YouTube · Reddit · ${xSourcesCount} curated X sources · BoP 2027 S1 (<${baseOrigin}/bop/>)`
      : (isCa ? `iRacing Oficial · YouTube · Reddit · ${xSourcesCount} fonts seleccionades de X · BoP 2027 S1 (<${baseOrigin}/bop/>)` : `iRacing Oficial · YouTube · Reddit · ${xSourcesCount} fuentes curadas de X · BoP 2027 S1 (<${baseOrigin}/bop/>)`),
    inline: false,
  });

  return {
    content: isCommand
      ? (isEn ? "Latest filtered simracing radar updates (road/formula only)." : (isCa ? "Últimes novetats filtrades del radar simracing (només road/formula)." : "Últimas novedades filtradas del radar simracing (solo road/formula)."))
      : (isEn ? "New 2027 Season 1 radar digest published." : (isCa ? "Nou resum del radar 2027 Season 1 publicat." : "Nuevo resumen del radar 2027 Season 1 publicado.")),
    embeds: [
      {
        title,
        description: isEn
          ? "Filtered strictly to GT3, GT Sprint, IMSA, NEC, physics/BoP/tire patches and 2027 S1 (no fixed, no regional tours, no ovals)."
          : (isCa ? "Filtrat estrictament a GT3, GT Sprint, IMSA, NEC, pegats de física/BoP/pneumàtics i 2027 S1 (sense fixed, sense regionals ni ovals)." : "Filtrado estrictamente a GT3, GT Sprint, IMSA, NEC, parches de física/BoP/neumáticos y 2027 S1 (sin fixed, sin regionales ni óvalos)."),
        color: 0xF59E0B,
        fields,
        footer: { text: "Muntru Bot · Radar 2027 Season 1" },
        timestamp: new Date().toISOString(),
      },
    ],
    // Keep embeds & link previews enabled (never set flags: 4 here)
    allowed_mentions: { parse: [] },
  };
}

/**
 * Runs one periodic Radar cycle:
 * - Checks 12 h polling cooldown + RACES digest limit (1 per 24 h, max 3 per 7 days) unless forced.
 * - Deduplicates by URL/ID in DO JSON storage (`radar_seen_ids`, 0 D1).
 * - Creates 1 thread in `#race-forum` ONLY for important races / special events in the batch (never generic news).
 * - Posts a clean digest in the Discord news/strategies channel linking both the source and the Race Forum thread.
 */
export async function runRadarCycle({
  env = {},
  api,
  store,
  fallbackFeed = null,
  fetchImpl = globalThis.fetch,
  sourcesConfig = null,
  force = false,
  dryRun = false,
  now = new Date(),
  weeklyData = null,
}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const lastRunMs = store ? Number((await store.get("radar_last_run_ms")) || 0) : 0;
  if (!force && lastRunMs && nowMs - lastRunMs < RADAR_INTERVAL_MS) {
    return { ok: true, skipped: true, reason: "cooldown", nextRunInMin: Math.ceil((RADAR_INTERVAL_MS - (nowMs - lastRunMs)) / 60000) };
  }

  const fallbackItems = Array.isArray(fallbackFeed?.items) ? fallbackFeed.items : [];
  const xSourcesCount = Number(fallbackFeed?.sourcesChecked?.xCuratedSources?.count || 12);
  const allowedTrackKeys = currentWeekTrackKeys(weeklyData && weeklyData.guideSchedule, nowMs);
  const { items, sourcesStatus } = await fetchLiveRadarItems({ fetchImpl, fallbackItems, env, sourcesConfig, allowedTrackKeys });

  const prevSeen = store ? (await store.get("radar_seen_ids")) : [];
  const seenSet = new Set(Array.isArray(prevSeen) ? prevSeen : []);
  const unseen = items.filter((it) => !seenSet.has(it.dedupeKey));

  if (!unseen.length) {
    if (store && !dryRun) await store.put("radar_last_run_ms", nowMs);
    return { ok: true, skipped: true, reason: "no_new_items", totalFiltered: items.length, sourcesStatus };
  }

  // Group minor updates into combined batches instead of posting one thread/message per small item
  const minBatch = Math.max(1, Math.min(10, Number(sourcesConfig?.minBatch || RADAR_MIN_MINOR_BATCH) || RADAR_MIN_MINOR_BATCH));
  const hasMajor = unseen.some(isMajorRadarItem);
  if (!force && unseen.length < minBatch && !hasMajor) {
    if (store && !dryRun) await store.put("radar_last_run_ms", nowMs);
    return { ok: true, skipped: true, reason: "batching_minor_items", pendingCount: unseen.length, sourcesStatus };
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

  const batch = unseen.slice(0, 6);
  const forumItems = batch.filter(isImportantRaceEvent);
  const topItem = forumItems[0] || null;

  const digestLog = store ? await store.get(RADAR_DIGEST_LOG_KEY) : [];
  const gate = radarDigestAllowed(digestLog, nowMs);
  if (!force && !gate.ok) {
    if (store && !dryRun) await store.put("radar_last_run_ms", nowMs);
    return { ok: true, skipped: true, reason: "races_digest_limit", limit: gate.reason, nextRunInMin: gate.nextInMin, pendingCount: unseen.length, sourcesStatus };
  }

  if (dryRun) {
    const preview = buildRadarDigestPayload({ items: batch, lang: "es", origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", xSourcesCount });
    return { ok: true, dryRun: true, newCount: batch.length, topItem, forumCount: forumItems.length, digestChannelId, raceForumId, sourcesStatus, payload: preview };
  }

  // 1) RACE FORUM thread only for important races / special events (smart tags); generic news never opens a thread
  let forumThreadId = null;
  let forumThreadUrl = null;
  let raceForumStatus = 0;
  if (raceForumId && topItem) {
    const chRes = await api("GET", `/channels/${raceForumId}`);
    const forumCh = chRes?.ok ? chRes.data : null;
    const siteBase = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
    const ytItem = forumItems.find((it) => youtubeId(it && it.url));
    const threadTitle = forumItems.length > 1
      ? truncateClean(`Eventos especiales · ${truncateClean(topItem.title, 70)} (+${forumItems.length - 1})`, 96)
      : truncateClean(`Evento especial · ${topItem.title || "Carrera destacada"}`, 96);
    const matchedTags = forumCh && forumCh.type === 15 ? pickForumTagIds(forumCh.available_tags || [], forumItems) : [];
    const specialPayload = buildSpecialEventThread(
      {
        title: threadTitle,
        dateLabel: sourceLabel(topItem.source),
        sourceUrl: topItem.url && !youtubeId(topItem.url) ? topItem.url : null,
        trackGuideUrl: ytItem ? ytItem.url : null,
      },
      { tagIds: matchedTags, origin: siteBase },
    );
    const threadBody = specialPayload ? specialPayload.message.content : threadTitle;

    let threadRes;
    if (forumCh && forumCh.type === 15 && specialPayload) {
      threadRes = await api("POST", `/channels/${raceForumId}/threads`, specialPayload);
    } else {
      threadRes = await api("POST", `/channels/${raceForumId}/messages`, {
        content: threadBody,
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
    if (digestRes?.ok) await store.put(RADAR_DIGEST_LOG_KEY, [...gate.recent, nowMs].slice(-RADAR_DIGEST_MAX_PER_WEEK));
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
  const privOpt = opts.find((o) => o.name === "solo_para_mi" || o.name === "private" || o.name === "ephemeral");
  const sourceFilter = srcOpt ? String(srcOpt.value || "todas").toLowerCase() : "todas";
  const isPrivate = Boolean(privOpt && privOpt.value === true);

  const lang = resolveInteractionLang(interaction);

  const allowedTrackKeys = currentWeekTrackKeys(env.weeklyData && env.weeklyData.guideSchedule, Date.now());
  const rawItems = Array.isArray(fallbackFeed?.items) ? fallbackFeed.items.filter(isRadarRelevant).filter((it) => isRadarVideoAllowed(it, allowedTrackKeys)).map((it) => preferOwnItem(it, env.PUBLIC_SITE_ORIGIN || "https://muntru.me")) : [];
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
  if (isPrivate) payload.flags = 64; // ephemeral only (keep embeds & link previews enabled)
  return { response: { type: 4, data: payload } };
}
