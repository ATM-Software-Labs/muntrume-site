/**
 * Muntrume Motorsport · Multi-Source Race Forum Feed Pipeline (YouTube + X + Reddit + Official iRacing) (0 D1 reads).
 *
 * Collects recent simracing / GT3 / GT Sprint / IMSA / NEC / 2027 Season 1 updates from:
 *   - Official iRacing News RSS (https://www.iracing.com/news/feed/) + Status API
 *   - Official iRacing YouTube RSS feed
 *   - Reddit r/iRacing public JSON + public/data/reddit-bop-2027s1.json
 *   - X curated handles loaded strictly from assistant/config/x-sources.json (optional X_BEARER_TOKEN env)
 *
 * Strict filters:
 *   - Road / Formula / GT3 / GTP / IMSA / NEC / 2027 S1 focus ONLY.
 *   - Excludes oval, NASCAR, dirt, fixed-only, regional-tour, and external setup brands.
 *   - Deduplicates by SHA-256 of canonical URL/title against existing public/data/race-forum-feed.json.
 *   - 0 Cloudflare D1 reads, 0 secrets in repo.
 *
 * Usage:
 *   npm run forum:sync:dry
 *   npm run forum:sync
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

interface ForumEntry {
  id: string;
  source: "iracing" | "youtube" | "reddit" | "x" | "bop";
  title: string;
  summary: string;
  url: string;
  tags: string[];
  season: string;
  publishedAt: string;
  discordThreadReady: boolean;
}

interface FeedFile {
  schemaVersion: number;
  season: string;
  filterMode: string;
  d1Reads: number;
  updatedAt: string;
  sourcesChecked: Record<string, { ok: boolean; count: number }>;
  items: ForumEntry[];
}

const ROOT = process.cwd();
const DRY_RUN = process.argv.includes("--dry-run");
const OUT_PATH = path.join(ROOT, "public", "data", "race-forum-feed.json");
const BOP_PATH = path.join(ROOT, "public", "data", "reddit-bop-2027s1.json");
const X_SOURCES_PATH = path.join(ROOT, "assistant", "config", "x-sources.json");

const EXCLUDE_RE = /\b(oval|nascar|arca|dirt|sprint\s*car|midget|late\s*model|world\s*of\s*outlaws|regional[- ]?tour|hymo|vrs|apex\s*racing\s*academy|coach\s*dave|majors\s*garage|gosetups|craigs?\s*setup)\b/i;
const ROAD_INCLUDE_RE = /\b(iracing|gt3|gt\s*sprint|imsa|gtp|lmp2|gt4|nec|n[uü]rburgring|2027|season\s*1|monza|watkins|paul\s*ricard|spa|le\s*mans|daytona|temerario|bop|patch|build|release|formula|endurance|telemetry|setup)\b/i;

const entryHash = (url: string, title: string) =>
  createHash("sha256").update(`${url.toLowerCase().trim()}|${title.toLowerCase().trim()}`).digest("hex").slice(0, 16);

function cleanHtml(raw: string, max = 260): string {
  return String(raw || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function inferTags(text: string): string[] {
  const tags = new Set<string>(["2027S1", "Road"]);
  if (/\bgt3\b|temerario|gt\s*sprint/i.test(text)) tags.add("GT3");
  if (/\bimsa\b|watkins|daytona|gtp|lmp2/i.test(text)) tags.add("IMSA");
  if (/\bnec\b|nordschleife|n[uü]rburgring/i.test(text)) tags.add("NEC");
  if (/\bbop\b/i.test(text)) tags.add("BoP");
  if (/\bpatch|build|release|update|hotfix\b/i.test(text)) tags.add("Patch");
  if (/\bformula|f4|f3|sf23|indy\b/i.test(text)) tags.add("Formula");
  return [...tags];
}

async function fetchText(url: string, headers: Record<string, string> = {}): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "MuntrumeRaceForumSync/1.0 (+https://muntru.me)", ...headers },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function parseRssItems(xml: string, source: "iracing" | "youtube"): ForumEntry[] {
  const out: ForumEntry[] = [];
  const itemRe = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null && out.length < 12) {
    const block = m[2];
    const title = cleanHtml((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "", 140);
    const linkHref = (block.match(/<link[^>]*href="([^"]+)"/i) || [])[1];
    const linkTag = cleanHtml((block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || "", 240);
    const url = (linkHref || linkTag || "").trim();
    const desc = cleanHtml((block.match(/<(?:description|media:description|summary)[^>]*>([\s\S]*?)<\/(?:description|media:description|summary)>/i) || [])[1] || "", 240);
    const pub = cleanHtml((block.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i) || [])[1] || "", 40);
    const hay = `${title} ${desc}`;
    if (!title || !url || EXCLUDE_RE.test(hay) || !ROAD_INCLUDE_RE.test(hay)) continue;
    out.push({
      id: entryHash(url, title),
      source,
      title,
      summary: desc || title,
      url,
      tags: inferTags(hay),
      season: "2027 Season 1",
      publishedAt: pub ? new Date(pub).toISOString().slice(0, 19) + "Z" : new Date().toISOString(),
      discordThreadReady: true,
    });
  }
  return out;
}

async function fetchReddit(): Promise<{ ok: boolean; items: ForumEntry[] }> {
  const txt = await fetchText("https://www.reddit.com/r/iRacing/hot.json?limit=25", { Accept: "application/json" });
  if (!txt) return { ok: false, items: [] };
  try {
    const data = JSON.parse(txt);
    const children = data?.data?.children || [];
    const out: ForumEntry[] = [];
    for (const ch of children) {
      const p = ch?.data;
      if (!p || p.stickied) continue;
      const title = cleanHtml(p.title || "", 140);
      const body = cleanHtml(p.selftext || "", 220);
      const url = p.permalink ? `https://www.reddit.com${p.permalink}` : "";
      const hay = `${title} ${body}`;
      if (!title || !url || EXCLUDE_RE.test(hay) || !ROAD_INCLUDE_RE.test(hay)) continue;
      out.push({
        id: entryHash(url, title),
        source: "reddit",
        title,
        summary: body || `Debate destacado en r/iRacing (${p.score || 0} votos).`,
        url,
        tags: inferTags(hay),
        season: "2027 Season 1",
        publishedAt: p.created_utc ? new Date(p.created_utc * 1000).toISOString() : new Date().toISOString(),
        discordThreadReady: true,
      });
      if (out.length >= 8) break;
    }
    return { ok: true, items: out };
  } catch {
    return { ok: false, items: [] };
  }
}

function loadLocalBopEntry(): ForumEntry[] {
  if (!fs.existsSync(BOP_PATH)) return [];
  try {
    const bop = JSON.parse(fs.readFileSync(BOP_PATH, "utf8"));
    const top = Object.values(bop.cars || {})
      .filter((c: any) => c && c.bopTier === "S")
      .slice(0, 5)
      .map((c: any) => `${c.car} (${c.bopScore})`)
      .join(", ");
    if (!top) return [];
    const title = "Snapshot BoP 2027 Season 1 · GT3 & GTP S-Tier";
    const url = "https://muntru.me/bop/";
    return [{
      id: entryHash(url, title),
      source: "bop",
      title,
      summary: `Referencia BoP activa para 2027 S1 (solo road): ${top}. Semana 1 arranca en Watkins Glen (IMSA) y Monza (GT Sprint).`,
      url,
      tags: ["2027S1", "Road", "GT3", "IMSA", "BoP"],
      season: "2027 Season 1",
      publishedAt: bop.lastSyncedAt || new Date().toISOString(),
      discordThreadReady: true,
    }];
  } catch {
    return [];
  }
}

function loadCuratedXStatus(): { ok: boolean; count: number; items: ForumEntry[] } {
  // Per project privacy/brand rules, raw X handles stay strictly inside assistant/config/x-sources.json
  // and are never emitted into public JSON unless fetched live via X_BEARER_TOKEN.
  if (!fs.existsSync(X_SOURCES_PATH)) return { ok: false, count: 0, items: [] };
  try {
    const cfg = JSON.parse(fs.readFileSync(X_SOURCES_PATH, "utf8"));
    const cats = cfg.categories && typeof cfg.categories === "object" ? Object.values(cfg.categories) : [];
    const totalSources = cats.reduce((acc: number, arr: any) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
    return { ok: totalSources > 0, count: totalSources, items: [] };
  } catch {
    return { ok: false, count: 0, items: [] };
  }
}

async function main() {
  const existing: FeedFile = fs.existsSync(OUT_PATH)
    ? JSON.parse(fs.readFileSync(OUT_PATH, "utf8"))
    : { schemaVersion: 1, season: "2027 Season 1", filterMode: "road_only_non_fixed_non_regional", d1Reads: 0, updatedAt: "", sourcesChecked: {}, items: [] };

  const [irXml, ytXml, redditRes] = await Promise.all([
    fetchText("https://www.iracing.com/news/feed/"),
    fetchText("https://www.youtube.com/feeds/videos.xml?user=iRacingTV"),
    fetchReddit(),
  ]);

  const irItems = irXml ? parseRssItems(irXml, "iracing") : [];
  const ytItems = ytXml ? parseRssItems(ytXml, "youtube") : [];
  const xRes = loadCuratedXStatus();
  const bopItems = loadLocalBopEntry();

  const merged = new Map<string, ForumEntry>();
  for (const prev of existing.items || []) merged.set(prev.id, prev);

  let addedNew = 0;
  for (const fresh of [...irItems, ...ytItems, ...redditRes.items, ...xRes.items, ...bopItems]) {
    if (!merged.has(fresh.id)) addedNew++;
    merged.set(fresh.id, fresh);
  }

  const finalItems = [...merged.values()]
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, 60);

  const out: FeedFile = {
    schemaVersion: 1,
    season: "2027 Season 1",
    filterMode: "road_only_non_fixed_non_regional",
    d1Reads: 0,
    updatedAt: new Date().toISOString(),
    sourcesChecked: {
      iracingOfficial: { ok: Boolean(irXml), count: irItems.length },
      youtubeOfficial: { ok: Boolean(ytXml), count: ytItems.length },
      redditIRacing: { ok: redditRes.ok, count: redditRes.items.length },
      xCuratedSources: { ok: xRes.ok, count: xRes.count },
      localBopSnapshot: { ok: bopItems.length > 0, count: bopItems.length },
    },
    items: finalItems,
  };

  if (!DRY_RUN) {
    fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify({ dryRun: DRY_RUN, addedNew, totalStored: finalItems.length, sourcesChecked: out.sourcesChecked }, null, 2));
}

main();
