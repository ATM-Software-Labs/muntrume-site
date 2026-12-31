/**
 * Muntru Bot · BoP Lap Comparison Tables by Brand (A -> Z) & `/bop-laps` (0 Cloudflare D1 reads).
 *
 * - Reads real lap entries from Discord `#laps` (`1302272941643272243`) + optional local Garage 61 snapshots.
 * - Groups by active 2027 Season 1 week tracks (max 2 regular road tracks / week; Week 13 = NEC).
 * - Sorts all GT3 brands strictly alphabetically (A -> Z) and associates Discord custom brand emojis
 *   (or uniform text monogram badges when no custom guild emoji exists; 0 logo files modified).
 * - NEVER fabricates lap times or deltas: brands without a recorded lap in `#laps` display "Sin registro".
 * - Publishes/updates one editable message in `#setups` (`1218987338600939590`, NEVER `#general`).
 * - Persists state strictly in Durable Object JSON storage (0 Cloudflare D1 reads).
 */
import { resolveInteractionLang } from "./lang.mjs";
import { isAutomatedPostBlocked, isGeneralChannel, CHANNEL_ROUTES } from "./channel-policy.mjs";
import { resolveActiveWeekNum } from "./weekly-briefing.mjs";
import brandEmojiAssets from "./brand-emojis.json" with { type: "json" };

export const LAPS_CHANNEL_ID = "1302272941643272243";
export const BOP_DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000; // max 1 automatic post per 24h

/** Canonical 2027 S1 road brands by category, strictly sorted A -> Z within each category. */
/** Internal lap classifier: keeps single-brand classes so their laps never leak into GT3. Not published. */
const LAP_CLASSIFIER_BRANDS = Object.freeze({
  GT3: Object.freeze([
    { brand: "Acura", code: "ACU", model: "Acura NSX GT3 EVO 22", emojiKeys: ["acura", "nsx"], matchRe: /\b(acura\s*nsx|nsx\s*gt3|acura)\b/i },
    { brand: "Aston Martin", code: "AST", model: "Aston Martin Vantage GT3 EVO", emojiKeys: ["aston", "astonmartin", "vantage"], matchRe: /\b(aston.*gt3|vantage\s*gt3|aston\s*martin)\b/i },
    { brand: "Audi", code: "AUD", model: "Audi R8 LMS EVO II GT3", emojiKeys: ["audi", "r8"], matchRe: /\b(audi|r8\s*lms)\b/i },
    { brand: "BMW", code: "BMW", model: "BMW M4 GT3 EVO", emojiKeys: ["bmw", "m4"], matchRe: /\b(bmw\s*m4\s*gt3|m4\s*gt3)\b/i },
    { brand: "Chevrolet", code: "CHV", model: "Chevrolet Corvette Z06 GT3.R", emojiKeys: ["chevrolet", "chevy", "corvette", "z06"], matchRe: /\b(chevrolet|chevy|corvette|z06)\b/i },
    { brand: "Ferrari", code: "FER", model: "Ferrari 296 GT3", emojiKeys: ["ferrari", "296"], matchRe: /\b(ferrari\s*296|296\s*gt3)\b/i },
    { brand: "Ford", code: "FOR", model: "Ford Mustang GT3", emojiKeys: ["ford", "mustang"], matchRe: /\b(ford\s*mustang|mustang\s*gt3)\b/i },
    { brand: "Lamborghini", code: "LAM", model: "Lamborghini Temerario GT3", emojiKeys: ["lamborghini", "lambo", "temerario", "huracan"], matchRe: /\b(lamborghini|lambo|temerario|hurac[aá]n)\b/i },
    { brand: "McLaren", code: "MCL", model: "McLaren 720S GT3 EVO", emojiKeys: ["mclaren", "720s"], matchRe: /\b(mclaren\s*720|720s\s*gt3)\b/i },
    { brand: "Mercedes-AMG", code: "MER", model: "Mercedes-AMG GT3 2020", emojiKeys: ["mercedes", "amg", "merc"], matchRe: /\b(mercedes.*gt3|amg\s*gt3)\b/i },
    { brand: "Porsche", code: "POR", model: "Porsche 911 GT3 R (992)", emojiKeys: ["porsche", "911", "992"], matchRe: /\b(porsche\s*911|911\s*gt3|992\s*gt3)\b/i },
  ]),
  GTP: Object.freeze([
    { brand: "Acura", code: "ACU", model: "Acura ARX-06 GTP", emojiKeys: ["acura"], matchRe: /\b(arx-?06|acura.*gtp)\b/i },
    { brand: "Aston Martin", code: "AST", model: "Aston Martin Valkyrie", emojiKeys: ["aston", "astonmartin"], matchRe: /\b(valkyrie|amr[-\s]*lmh|aston.*(?:gtp|lmh))\b/i },
    { brand: "BMW", code: "BMW", model: "BMW M Hybrid V8", emojiKeys: ["bmw"], matchRe: /\b(m\s*hybrid\s*v8|bmw.*gtp)\b/i },
    { brand: "Cadillac", code: "CAD", model: "Cadillac V-Series.R GTP", emojiKeys: ["cadillac"], matchRe: /\b(cadillac|v-?series\.?r)\b/i },
    { brand: "Ferrari", code: "FER", model: "Ferrari 499P", emojiKeys: ["ferrari"], matchRe: /\b(499p|ferrari.*gtp)\b/i },
    { brand: "Porsche", code: "POR", model: "Porsche 963", emojiKeys: ["porsche"], matchRe: /\b(porsche\s*963|963\s*gtp)\b/i },
  ]),
  LMP2: Object.freeze([
    { brand: "Dallara", code: "DAL", model: "Dallara P217", emojiKeys: ["dallara", "lmp2"], matchRe: /\b(p217|lmp2)\b/i },
  ]),
  GT4: Object.freeze([
    { brand: "Aston Martin", code: "AST", model: "Aston Martin Vantage GT4", emojiKeys: ["aston"], matchRe: /\b(vantage\s*gt4|aston.*gt4)\b/i },
    { brand: "BMW", code: "BMW", model: "BMW M4 G82 GT4", emojiKeys: ["bmw"], matchRe: /\b(m4.*gt4|g82\s*gt4)\b/i },
    { brand: "Ford", code: "FOR", model: "Ford Mustang GT4", emojiKeys: ["ford", "mustang"], matchRe: /\b(mustang\s*gt4|ford.*gt4)\b/i },
    { brand: "McLaren", code: "MCL", model: "McLaren 570S GT4", emojiKeys: ["mclaren"], matchRe: /\b(570s\s*gt4|mclaren.*gt4)\b/i },
    { brand: "Mercedes-AMG", code: "MER", model: "Mercedes-AMG GT4", emojiKeys: ["mercedes", "amg"], matchRe: /\b(mercedes.*gt4|amg\s*gt4)\b/i },
    { brand: "Porsche", code: "POR", model: "Porsche 718 Cayman GT4", emojiKeys: ["porsche"], matchRe: /\b(718\s*cayman|cayman\s*gt4)\b/i },
  ]),
  TCR: Object.freeze([
    { brand: "Audi", code: "AUD", model: "Audi RS 3 LMS", emojiKeys: ["audi"], matchRe: /\b(rs\s*3\s*lms|audi.*tcr)\b/i },
    { brand: "Honda", code: "HON", model: "Honda Civic Type R TCR", emojiKeys: ["honda"], matchRe: /\b(civic\s*type\s*r|honda.*tcr)\b/i },
    { brand: "Hyundai", code: "HYU", model: "Hyundai Elantra N TC", emojiKeys: ["hyundai"], matchRe: /\b(elantra\s*n|veloster\s*n|hyundai.*tc)\b/i },
  ]),
  Formula: Object.freeze([
    { brand: "Dallara", code: "DAL", model: "Super Formula / F3", emojiKeys: ["dallara"], matchRe: /\b(sf23|super\s*formula|dallara\s*f3|ir-?18)\b/i },
    { brand: "FIA", code: "FIA", model: "FIA F4", emojiKeys: ["fia", "f4"], matchRe: /\b(fia\s*f4|formula\s*4|ir-?04)\b/i },
  ]),
});

/** BoP rule: only categories with MORE than 3 distinct brands are published (GT3, GTP, GT4), A–Z. */
export const BOP_MIN_BRANDS_EXCLUSIVE = 3;
export const CATEGORY_BRANDS_AZ = Object.freeze(
  Object.fromEntries(
    Object.entries(LAP_CLASSIFIER_BRANDS).filter(([, list]) => new Set(list.map((b) => b.brand)).size > BOP_MIN_BRANDS_EXCLUSIVE),
  ),
);

/** 11 canonical 2027 S1 GT3 brands, strictly sorted A -> Z (backwards-compatible export). */
export const GT3_BRANDS_AZ = CATEGORY_BRANDS_AZ.GT3;

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Parses `New: MM:SS.mmm` (prioritized even with markdown/backticks/newlines), `M:SS.mmm`, `MM:SS,mmm`, or `Mm SS.mmms` into milliseconds. Returns null if invalid/unrealistic. */
export function parseLapTimeMs(text) {
  const s = String(text || "");
  const toMs = (m1, m2, m3) => {
    const total = Number(m1) * 60_000 + Number(m2) * 1000 + Number(String(m3).padEnd(3, "0"));
    return total >= 40_000 && total <= 900_000 ? total : null;
  };

  // 1) Explicitly labeled New / Current / Best / Lap Time (allows **bold**, `code`, newlines between label and time)
  const newMatches = [...s.matchAll(/\b(?:new|actual|current|best|nuevo|lap\s*time)\b[*_`~\s:\-]*(\d{1,2}):([0-5]\d)[.,](\d{2,3})\b/gi)];
  let bestLabeled = null;
  for (const m of newMatches) {
    const val = toMs(m[1], m[2], m[3]);
    if (val !== null && (bestLabeled === null || val < bestLabeled)) bestLabeled = val;
  }
  if (bestLabeled !== null) return bestLabeled;

  // 2) Fallback: collect all valid MM:SS.mmm / MmSS.mmms candidates, skipping those explicitly labeled Old/Prev, and take the fastest
  const allMatches = [
    ...s.matchAll(/\b(\d{1,2}):([0-5]\d)[.,](\d{2,3})\b/g),
    ...s.matchAll(/\b(\d{1,2})\s*m\s*([0-5]?\d)[.,](\d{2,3})\s*s?\b/gi),
  ];
  let fastestNonOld = null;
  let fastestAny = null;
  for (const m of allMatches) {
    const val = toMs(m[1], m[2], m[3]);
    if (val === null) continue;
    if (fastestAny === null || val < fastestAny) fastestAny = val;
    const prefix = s.slice(Math.max(0, (m.index || 0) - 24), m.index || 0);
    if (/\b(?:old|prev|previous|anterior|was)\b[*_`~\s:\-]*$/i.test(prefix)) continue;
    if (fastestNonOld === null || val < fastestNonOld) fastestNonOld = val;
  }
  return fastestNonOld ?? fastestAny;
}

export function formatLapTimeMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const remMs = Math.round(ms % 1000);
  return `${mins}:${String(secs).padStart(2, "0")}.${String(remMs).padStart(3, "0")}`;
}

export function formatDeltaMs(deltaMs) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return "REF";
  return `+${(deltaMs / 1000).toFixed(3)}s`;
}

function trackAliases(trackName) {
  const n = String(trackName || "").toLowerCase();
  const baseNoParens = n.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const aliases = [n, baseNoParens];
  if (n.includes("watkins glen")) aliases.push("watkins", "glen");
  if (n.includes("monza")) aliases.push("autodromo nazionale monza", "monza");
  if (n.includes("paul ricard")) aliases.push("paul ricard", "ricard");
  if (n.includes("road america")) aliases.push("road america");
  if (n.includes("motegi")) aliases.push("motegi");
  if (n.includes("mosport") || n.includes("canadian tire")) aliases.push("mosport", "ctmp", "canadian tire");
  if (n.includes("arag")) aliases.push("aragon", "aragón");
  if (n.includes("nürburgring") || n.includes("nurburgring")) aliases.push("nurburgring", "nürburgring", "nordschleife", "vln", "nec");
  if (n.includes("daytona")) aliases.push("daytona");
  if (n.includes("hockenheim")) aliases.push("hockenheim");
  if (n.includes("silverstone")) aliases.push("silverstone");
  if (n.includes("dino ferrari") || n.includes("imola")) aliases.push("imola");
  if (n.includes("spa-francorchamps") || n.includes("spa")) aliases.push("spa");
  if (n.includes("mugello")) aliases.push("mugello");
  if (n.includes("st. petersburg")) aliases.push("st. petersburg", "st pete");
  if (n.includes("interlagos") || n.includes("carlos pace")) aliases.push("interlagos", "carlos pace");
  if (n.includes("red bull ring")) aliases.push("red bull ring", "spielberg");
  if (n.includes("mount panorama") || n.includes("bathurst")) aliases.push("bathurst", "mount panorama");
  if (n.includes("le mans") || n.includes("24 heures")) aliases.push("le mans", "sarthe");
  return [...new Set(aliases.filter(Boolean))];
}

function collectComponentText(nodes, out) {
  if (!Array.isArray(nodes)) return;
  for (const c of nodes) {
    if (!c || typeof c !== "object") continue;
    if (c.content) out.push(String(c.content));
    if (c.label) out.push(String(c.label));
    if (c.title) out.push(String(c.title));
    if (c.description) out.push(String(c.description));
    if (Array.isArray(c.components)) collectComponentText(c.components, out);
    if (c.accessory) collectComponentText([c.accessory], out);
  }
}

function extractMessageText(msg) {
  const parts = [String(msg?.content || "")];
  for (const emb of Array.isArray(msg?.embeds) ? msg.embeds : []) {
    if (emb.author?.name) parts.push(String(emb.author.name));
    if (emb.title) parts.push(String(emb.title));
    if (emb.description) parts.push(String(emb.description));
    for (const f of Array.isArray(emb.fields) ? emb.fields : []) {
      parts.push(`${f.name || ""} ${f.value || ""}`);
    }
    if (emb.footer?.text) parts.push(String(emb.footer.text));
  }
  collectComponentText(msg?.components, parts);
  for (const snap of Array.isArray(msg?.message_snapshots) ? msg.message_snapshots : []) {
    if (snap?.message) parts.push(extractMessageText(snap.message));
  }
  return parts.join(" \n ");
}

const BOP_SUMMARY_MSG_RE = /\b(tabla bop|comparativa bop|bop lap table|bop lap comparison|fuente de datos y variantes|data source & variants|sin registro semanal)\b/i;

/**
 * Parses real lap records from Discord `#laps` messages across all active 2027 S1 road categories.
 * Ignores Muntru Bot's own BoP summary embeds/messages so multi-track tables never cross-contaminate tracks.
 * Strictly anonymous: never stores or exposes driver names, tags, or mentions.
 */
export function parseLapsFromMessages(messages = []) {
  const records = [];
  const catOrder = ["GTP", "LMP2", "GT4", "Formula", "GT3"]; // specific classes before generic GT3
  for (const msg of Array.isArray(messages) ? messages : []) {
    // Skip Muntru Bot's own BoP summary tables so multi-track embeds never cross-contaminate tracks,
    // while keeping Garage 61's official Discord bot messages (which have author.bot=true and no webhook_id).
    const raw = extractMessageText(msg);
    if (BOP_SUMMARY_MSG_RE.test(raw)) continue;
    const lapMs = parseLapTimeMs(raw);
    if (!lapMs) continue;

    let matchedCat = null;
    let brandObj = null;
    for (const cat of catOrder) {
      if (cat === "GT3" && /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i.test(raw)) continue;
      const hit = (LAP_CLASSIFIER_BRANDS[cat] || []).find((b) => b.matchRe.test(raw));
      if (hit) {
        matchedCat = cat;
        brandObj = hit;
        break;
      }
    }
    if (!brandObj || !matchedCat) continue;

    const trackMatch = raw.match(/(?:\*\*track\*\*|track)\s*:\s*([^\n\r]+)/i);
    const track = trackMatch ? trackMatch[1].trim() : "";
    if (/\((?:[^)]*\b(?:bugatti|cup|short|oval|club|national|legends|infield|rallycross|school)\b[^)]*)\)/i.test(track)) {
      continue;
    }

    // Match explicit setup variant suffixes (_Q/_R/_END/_W) or full session words, avoiding false hits on car names like "GT3 R" / "V-Series.R"
    const variantMatch = raw.match(/(?:^|[\s\-\/\[])(_(?:Q|R|END|W)\b|\b(?:Qualy|Qualifying|Endurance|Wet)\b)/i);
    let variant = "";
    if (variantMatch) {
      const v = variantMatch[1].toUpperCase();
      if (v === "_Q" || v.startsWith("QUAL")) variant = "_Q";
      else if (v === "_END" || v.startsWith("END")) variant = "_END";
      else if (v === "_W" || v === "WET") variant = "_W";
      else if (v === "_R") variant = "_R";
    }

    const timestampMs = msg?.timestamp ? Date.parse(String(msg.timestamp)) : null;

    records.push({
      category: matchedCat,
      brand: brandObj.brand,
      model: brandObj.model,
      track,
      lapMs,
      lapFormatted: formatLapTimeMs(lapMs),
      variant,
      timestampMs: Number.isFinite(timestampMs) ? timestampMs : null,
      rawLower: raw.toLowerCase(),
      messageId: String(msg?.id || ""),
    });
  }
  return records;
}

/**
 * Resolves Discord custom brand emoji `<:name:id>` from guild or application emojis if present;
 * otherwise falls back to clean brand logo URL reference without bracketed `[ACU]`/`[AST]` text tags.
 * Never modifies any existing logo file.
 */
export const BRAND_LOGO_PATHS = Object.freeze({
  Acura: "/assets/brand/logos/logo-acura.svg",
  "Aston Martin": "/assets/brand/logos/logo-aston.svg",
  Audi: "/assets/brand/logos/logo-audi.svg",
  BMW: "/assets/brand/logos/logo-bmw.svg",
  Cadillac: "/assets/brand/logos/logo-cadillac.svg",
  Chevrolet: "/assets/brand/logos/logo-chevy.svg",
  Dallara: "/assets/brand/logos/logo-dallara.svg",
  Ferrari: "/assets/brand/logos/logo-ferrari.svg",
  FIA: "/assets/brand/logos/logo-fia.svg",
  Ford: "/assets/brand/logos/logo-ford.svg",
  Lamborghini: "/assets/brand/logos/logo-lambo.svg",
  McLaren: "/assets/brand/logos/logo-mclaren.svg",
  "Mercedes-AMG": "/assets/brand/logos/logo-mercedes.svg",
  Porsche: "/assets/brand/logos/logo-porsche.webp",
});

export function resolveBrandIcons(guildEmojis = [], appEmojis = [], origin = "https://muntru.me") {
  const map = {};
  const list = [...(Array.isArray(guildEmojis) ? guildEmojis : []), ...(Array.isArray(appEmojis) ? appEmojis : [])];
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const allBrands = Object.values(CATEGORY_BRANDS_AZ).flat();
  for (const b of allBrands) {
    if (map[b.brand]) continue;
    const found = list.find((e) => {
      const ename = String(e?.name || "").toLowerCase();
      return b.emojiKeys.some((k) => ename === k || ename === `brand_${k}` || ename.includes(k));
    });
    if (found && found.id) {
      map[b.brand] = { prefix: `<:${found.name}:${found.id}>`, isEmoji: true, logoUrl: `${base}${BRAND_LOGO_PATHS[b.brand] || ""}` };
    } else {
      map[b.brand] = { prefix: "•", isEmoji: false, logoUrl: BRAND_LOGO_PATHS[b.brand] ? `${base}${BRAND_LOGO_PATHS[b.brand]}` : null };
    }
  }
  return map;
}

/**
 * Ensures all 14 brand logos from `brand-emojis.json` exist as Discord Application Emojis
 * (`POST /applications/{appId}/emojis`) without touching guild emoji slots or any logo file on disk.
 */
export async function ensureApplicationBrandEmojis({ appId, guildEmojis = [], appEmojis = [], api }) {
  if (!api || !appId) return { appEmojis, created: 0, errors: [] };
  const existing = [...(Array.isArray(guildEmojis) ? guildEmojis : []), ...(Array.isArray(appEmojis) ? appEmojis : [])];
  const out = Array.isArray(appEmojis) ? [...appEmojis] : [];
  let created = 0;
  const errors = [];
  for (const asset of Object.values(brandEmojiAssets || {})) {
    const targetName = String(asset?.name || "").toLowerCase();
    if (!targetName || !asset?.dataUri) continue;
    const already = existing.some((e) => String(e?.name || "").toLowerCase() === targetName);
    if (already) continue;
    let res = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await api("POST", `/applications/${appId}/emojis`, {
        name: targetName,
        image: asset.dataUri,
      }).catch((e) => ({ ok: false, status: 0, data: { message: String(e?.message || e) } }));
      if (res?.ok && res.data?.id) break;
      if (res?.status === 429) {
        const waitMs = Math.min(5000, Math.max(400, Math.ceil(Number(res.data?.retry_after || 1) * 1000)));
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      break;
    }
    if (res?.ok && res.data?.id) {
      out.push(res.data);
      existing.push(res.data);
      created++;
      await new Promise((r) => setTimeout(r, 150));
    } else {
      errors.push({ name: targetName, status: res?.status || 0, msg: String(res?.data?.message || "").slice(0, 80) });
    }
  }
  return { appEmojis: out, created, errors };
}

function formatBrandLabel(brand, iconEntry) {
  if (iconEntry && typeof iconEntry === "object") {
    if (iconEntry.isEmoji && iconEntry.prefix) return `${iconEntry.prefix} **${brand}**`;
    return `• **${brand}**`;
  }
  if (typeof iconEntry === "string" && iconEntry.startsWith("<:")) {
    return `${iconEntry} **${brand}**`;
  }
  return `• **${brand}**`;
}

/** Brands excluded from IMSA BoP blocks/records (Audi R8 LMS GT3 does not race in IMSA). */
export const IMSA_EXCLUDED_BRANDS = new Set(["Audi"]);

export function isImsaSeries(series = "") {
  return /\bimsa\b/i.test(String(series || ""));
}

const TRACK_LAP_RANGES_MS = [
  { re: /watkins\s*glen/i, GT3: [98_000, 122_000], GTP: [85_000, 108_000], GT4: [106_000, 132_000] },
  { re: /monza/i, GT3: [101_000, 124_000], GTP: [88_000, 112_000], GT4: [110_000, 136_000] },
  { re: /paul\s*ricard/i, GT3: [108_000, 135_000], GTP: [94_000, 118_000], GT4: [116_000, 145_000] },
  { re: /road\s*america/i, GT3: [118_000, 146_000], GTP: [104_000, 130_000], GT4: [128_000, 158_000] },
  { re: /spa/i, GT3: [130_000, 162_000], GTP: [115_000, 145_000], GT4: [142_000, 175_000] },
  { re: /le\s*mans|sarthe/i, GT3: [228_000, 268_000], GTP: [195_000, 235_000], GT4: [242_000, 290_000] },
  { re: /sebring/i, GT3: [115_000, 144_000], GTP: [100_000, 128_000], GT4: [124_000, 154_000] },
  { re: /daytona/i, GT3: [100_000, 124_000], GTP: [88_000, 112_000], GT4: [108_000, 134_000] },
  { re: /imola|enzo/i, GT3: [97_000, 120_000], GTP: [85_000, 108_000], GT4: [106_000, 132_000] },
  { re: /suzuka/i, GT3: [115_000, 144_000], GTP: [100_000, 126_000], GT4: [124_000, 155_000] },
];

/** Rejects impossible/out-of-range laps for known road circuits (e.g. 1:05.541 at Watkins Glen GT3). */
export function isRealisticBopLapMs(trackName = "", category = "GT3", lapMs = 0) {
  const ms = Number(lapMs || 0);
  if (!Number.isFinite(ms) || ms < 55_000 || ms > 720_000) return false;
  const cat = CATEGORY_BRANDS_AZ[category] ? category : "GT3";
  const t = String(trackName || "");
  for (const r of TRACK_LAP_RANGES_MS) {
    if (r.re.test(t) && Array.isArray(r[cat])) {
      return ms >= r[cat][0] && ms <= r[cat][1];
    }
  }
  return true;
}

/**
 * Builds A -> Z BoP table rows for a specific circuit & category from parsed real laps within the active week window.
 * Strictly omits all driver names, tags, or mentions, excludes Audi from IMSA, and rejects impossible lap times.
 */
/** Single-make series (F4 / Formula 4): hotlap and track guide stay, but they never enter BoP tables or calculations. */
export const NO_BOP_CATEGORIES = Object.freeze(new Set(["Formula"]));
const NO_BOP_LINE = Object.freeze({ es: "Sin BoP (monomarca)", en: "No BoP (single-make)", ca: "Sense BoP (monomarca)" });

export function buildTrackBopTable(trackName, parsedLaps = [], brandIcons = {}, weekWindow = null, category = "GT3", { series = "" } = {}) {
  if (NO_BOP_CATEGORIES.has(category)) {
    return {
      category,
      trackName,
      noBop: true,
      recordedBrandsCount: 0,
      fastestFormatted: null,
      rows: [{ category, brand: "—", model: "", icon: "", hasLap: false, lapFormatted: null, deltaFormatted: null, line: NO_BOP_LINE.es }],
    };
  }
  const catKey = CATEGORY_BRANDS_AZ[category] ? category : "GT3";
  const excludeAudi = isImsaSeries(series);
  const brandsList = CATEGORY_BRANDS_AZ[catKey].filter((b) => !(excludeAudi && IMSA_EXCLUDED_BRANDS.has(b.brand)));
  const aliases = trackAliases(trackName);
  const matchingLaps = parsedLaps.filter((lap) => {
    if ((lap.category || "GT3") !== catKey) return false;
    if (excludeAudi && IMSA_EXCLUDED_BRANDS.has(lap.brand)) return false;
    if (!aliases.some((a) => lap.rawLower.includes(a))) return false;
    if (!isRealisticBopLapMs(trackName, catKey, lap.lapMs)) return false;
    if (weekWindow && Number.isFinite(lap.timestampMs)) {
      if (lap.timestampMs < weekWindow.minMs || lap.timestampMs >= weekWindow.maxMs) return false;
    }
    return true;
  });

  const bestByBrand = new Map();
  for (const lap of matchingLaps) {
    const prev = bestByBrand.get(lap.brand);
    if (!prev || lap.lapMs < prev.lapMs) {
      bestByBrand.set(lap.brand, lap);
    }
  }

  let fastestMs = Infinity;
  for (const lap of bestByBrand.values()) {
    if (lap.lapMs < fastestMs) fastestMs = lap.lapMs;
  }

  const rows = brandsList.map((b) => {
    const best = bestByBrand.get(b.brand) || null;
    const iconEntry = brandIcons[b.brand] || null;
    const catLabel = catKey === "LMP2" ? "Dallara P217" : b.brand;
    const brandLabel = formatBrandLabel(catLabel, iconEntry);
    if (!best) {
      return {
        category: catKey,
        brand: b.brand,
        model: b.model,
        icon: brandLabel,
        hasLap: false,
        lapFormatted: null,
        deltaFormatted: null,
        line: `${brandLabel} — ${catKey === "LMP2" ? "Pendiente" : "Pendiente"}`,
      };
    }
    const deltaMs = best.lapMs - fastestMs;
    const variantTag = best.variant ? ` \`${best.variant}\`` : "";
    return {
      category: catKey,
      brand: b.brand,
      model: b.model,
      icon: brandLabel,
      hasLap: true,
      lapMs: best.lapMs,
      lapFormatted: best.lapFormatted,
      deltaFormatted: formatDeltaMs(deltaMs),
      variant: best.variant,
      line: `${brandLabel} — \`${best.lapFormatted}\` (${formatDeltaMs(deltaMs)})${variantTag}`,
    };
  });

  return {
    category: catKey,
    trackName,
    recordedBrandsCount: bestByBrand.size,
    fastestFormatted: Number.isFinite(fastestMs) ? formatLapTimeMs(fastestMs) : null,
    rows,
  };
}

/** Splits lines into Embed fields strictly at newline boundaries so Discord never truncates a line mid-text. */
function chunkLinesForFields(fieldTitle, lines, maxLen = 980) {
  const safeLines = Array.isArray(lines) ? lines : [];
  if (!safeLines.length) return [{ name: fieldTitle.slice(0, 256), value: "—", inline: false }];
  const fields = [];
  let buf = [];
  let len = 0;
  for (const rawLine of safeLines) {
    const line = String(rawLine || "");
    const addLen = (buf.length ? 1 : 0) + line.length;
    if (buf.length > 0 && len + addLen > maxLen) {
      const partIdx = fields.length + 1;
      fields.push({
        name: (partIdx === 1 ? fieldTitle : `${fieldTitle} (${partIdx})`).slice(0, 256),
        value: buf.join("\n"),
        inline: false,
      });
      buf = [line];
      len = line.length;
    } else {
      buf.push(line);
      len += addLen;
    }
  }
  if (buf.length > 0) {
    const partIdx = fields.length + 1;
    fields.push({
      name: (partIdx === 1 ? fieldTitle : `${fieldTitle} (${partIdx})`).slice(0, 256),
      value: buf.join("\n"),
      inline: false,
    });
  }
  return fields;
}

export function normalizeSeriesRequest(val, fallbackCategory = "GT3") {
  const s = String(val || "").trim().toLowerCase();
  if (!s) {
    const cat = CATEGORY_BRANDS_AZ[fallbackCategory] ? fallbackCategory : "GT3";
    return { seriesKey: cat, seriesLabel: cat === "GT3" ? "GT Sprint (GT3)" : cat, categories: [cat], trackSource: cat === "GTP" || cat === "LMP2" ? "imsa" : "both" };
  }
  if (s === "all" || s === "todas" || s === "todo") {
    return { seriesKey: "ALL", seriesLabel: "GT Sprint & IMSA", categories: ["GT3", "GTP"], trackSource: "split" };
  }
  if (s.includes("gt sprint") || s === "gtsprint") {
    return { seriesKey: "GT Sprint", seriesLabel: "GT Sprint (GT3)", categories: ["GT3"], trackSource: "gtSprint" };
  }
  if (s === "imsa") {
    return { seriesKey: "IMSA", seriesLabel: "IMSA (GTP · GT3)", categories: ["GTP", "GT3"], trackSource: "imsa" };
  }
  if (s === "gtp" || s.includes("gtp")) {
    return { seriesKey: "GTP", seriesLabel: "IMSA · GTP", categories: ["GTP"], trackSource: "imsa" };
  }
  if (s === "gt3" || s.includes("gt3")) {
    return { seriesKey: "GT3", seriesLabel: "GT3", categories: ["GT3"], trackSource: "both" };
  }
  if (s === "gt4" || s.includes("gt4")) {
    return { seriesKey: "GT4", seriesLabel: "GT4", categories: ["GT4"], trackSource: "both" };
  }
  if (s === "formula" || s.includes("f4") || s.includes("fia f4") || s === "formula 4") {
    return { seriesKey: "Formula", seriesLabel: "FIA Formula 4", categories: ["Formula"], trackSource: "both" };
  }
  if (s.includes("nec") || s.includes("nürburgring") || s.includes("nurburgring")) {
    return { seriesKey: "NEC", seriesLabel: "NEC (Nürburgring)", categories: ["GT3"], trackSource: "nec" };
  }
  return { seriesKey: "GT Sprint", seriesLabel: "GT Sprint (GT3)", categories: ["GT3"], trackSource: "gtSprint" };
}

/**
 * Builds the clean Discord embed payload for the active/requested week's BoP lap comparison tables (A -> Z).
 * Separates series/categories cleanly across embeds and fields so no row is ever truncated mid-line.
 * Never starts content or title with an emoji; wraps URLs in <...>.
 */
export function buildBopLapsPayload({
  weeklyData,
  parsedLaps = [],
  brandIcons = {},
  weekNum = null,
  series = "",
  category = "GT3",
  trackFilter = "",
  lang = "es",
  origin = "https://muntru.me",
  now = new Date(),
}) {
  const isEn = String(lang || "es").toLowerCase().startsWith("en");
  const isCa = String(lang || "").toLowerCase() === "ca";
  const baseOrigin = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const req = normalizeSeriesRequest(series, category);
  const activeWeek = Number.isInteger(weekNum) && weekNum >= 1 && weekNum <= 13
    ? weekNum
    : resolveActiveWeekNum(weeklyData, now);
  const w = (weeklyData?.weeks || []).find((x) => Number(x.weekNum) === activeWeek) || (weeklyData?.weeks || [])[0];

  const weekStartMs = Date.parse(`${w?.startDate || weeklyData?.seasonStart || "2026-12-15"}T00:00:00Z`);
  // Allow pre-week practice up to 7 days before W01 launch; strictly exclude older weeks/seasons
  const weekWindow = Number.isFinite(weekStartMs)
    ? { minMs: activeWeek === 1 ? weekStartMs - 7 * 86_400_000 : weekStartMs, maxMs: weekStartMs + 7 * 86_400_000 }
    : null;

  const customTrack = trackFilter && String(trackFilter).trim() ? String(trackFilter).trim() : "";
  const sections = [];
  const pushSection = (sectionTitle, catKey, tracksList, color) => {
    for (const trk of tracksList) {
      if (!trk) continue;
      sections.push({
        sectionTitle,
        color,
        table: buildTrackBopTable(trk, parsedLaps, brandIcons, weekWindow, catKey, { series: sectionTitle }),
      });
    }
  };

  if (activeWeek === 13 || req.trackSource === "nec") {
    const trks = customTrack ? [customTrack] : ["Nürburgring Combined"];
    pushSection("NEC", "GT3", trks, 0xE1251B);
  } else if (req.seriesKey === "ALL") {
    const gtTrks = customTrack ? [customTrack] : (w?.gtSprintTrack ? [w.gtSprintTrack] : (w?.tracks || []).slice(0, 1));
    pushSection("GT Sprint", "GT3", gtTrks, 0xE1251B);
    const imsaTrks = customTrack ? [customTrack] : (w?.imsaTrack ? [w.imsaTrack] : (w?.tracks || []).slice(0, 1));
    for (const imsaCat of ["GTP", "GT3"]) {
      pushSection("IMSA", imsaCat, imsaTrks, 0x0057B8);
    }
  } else if (req.trackSource === "gtSprint") {
    const trks = customTrack ? [customTrack] : (w?.gtSprintTrack ? [w.gtSprintTrack] : (w?.tracks || []).slice(0, 1));
    pushSection("GT Sprint", "GT3", trks, 0xE1251B);
  } else if (req.trackSource === "imsa") {
    const trks = customTrack ? [customTrack] : (w?.imsaTrack ? [w.imsaTrack] : (w?.tracks || []).slice(0, 1));
    for (const catKey of req.categories) {
      pushSection("IMSA", catKey, trks, 0x0057B8);
    }
  } else {
    const trks = customTrack ? [customTrack] : (w?.tracks || []).slice(0, 2);
    for (const catKey of req.categories) {
      pushSection(req.seriesLabel, catKey, trks, catKey === "GT3" ? 0xE1251B : 0x0057B8);
    }
  }

  const tables = sections.map((s) => s.table);
  const tracks = [...new Set(tables.map((t) => t.trackName))];
  const totalRecorded = tables.reduce((acc, tb) => acc + tb.recordedBrandsCount, 0);

  // If no laps match this week's exact tracks, note clearly if other circuits/dates have laps in #laps
  let otherContextNote = "";
  if (totalRecorded === 0 && parsedLaps.length > 0 && tables.some((t) => !t.noBop)) {
    const catLaps = parsedLaps.filter((l) => req.categories.includes(l.category || "GT3"));
    const sampleTracks = [];
    for (const l of catLaps.length ? catLaps : parsedLaps) {
      const m = l.rawLower.match(/\b(watkins glen|monza|paul ricard|road america|motegi|mosport|aragon|aragón|nürburgring|nurburgring|daytona|hockenheim|silverstone|imola|spa|mugello|interlagos|red bull ring|bathurst|le mans|sebring|suzuka|laguna seca|barcelona)\b/i);
      if (m) {
        const label = m[1].replace(/\b\w/g, (ch) => ch.toUpperCase());
        if (!sampleTracks.includes(label)) sampleTracks.push(label);
      }
      if (sampleTracks.length >= 4) break;
    }
    const countRef = catLaps.length || parsedLaps.length;
    otherContextNote = isEn
      ? `\nNote: #laps currently has ${countRef} recorded laps on other circuits/dates (${sampleTracks.join(", ") || "various tracks"}), none matching ${tracks.join(" / ")} in this active week window.`
      : (isCa ? `\nNota: #laps té ${countRef} voltes registrades en altres circuits o dates (${sampleTracks.join(", ") || "diversos circuits"}), cap coincident amb ${tracks.join(" / ")} a la finestra activa.` : `\nNota: #laps tiene ${countRef} vueltas registradas en otros circuitos o fechas (${sampleTracks.join(", ") || "varios circuitos"}), ninguna coincidente con ${tracks.join(" / ")} en la ventana activa.`);
  }

  const weekCode = `W${String(activeWeek).padStart(2, "0")}`;
  const embeds = [];
  // Group sections by (sectionTitle, trackName) so IMSA (GTP + LMP2 Dallara P217 + GT3) stays together in one embed per track
  const groupedEmbeds = [];
  const groupMap = new Map();
  for (const sec of sections) {
    const gKey = `${sec.sectionTitle}::${sec.table.trackName}`;
    let grp = groupMap.get(gKey);
    if (!grp) {
      grp = { sectionTitle: sec.sectionTitle, trackName: sec.table.trackName, color: sec.color, tables: [] };
      groupMap.set(gKey, grp);
      groupedEmbeds.push(grp);
    }
    grp.tables.push(sec.table);
  }

  for (let i = 0; i < groupedEmbeds.length && embeds.length < 10; i++) {
    const grp = groupedEmbeds[i];
    const fields = [];
    for (const tb of grp.tables) {
      const catHeader = tb.category === "LMP2" ? "LMP2 (Dallara P217)" : tb.category;
      const noBopText = isEn ? NO_BOP_LINE.en : (isCa ? NO_BOP_LINE.ca : NO_BOP_LINE.es);
      if (tb.noBop) {
        fields.push({ name: (grp.tables.length === 1 ? tb.trackName : `${catHeader} · ${tb.trackName}`).slice(0, 256) + ` · ${noBopText}`, value: noBopText, inline: false });
        continue;
      }
      const fieldTitle = grp.tables.length === 1
        ? `${tb.trackName}${tb.fastestFormatted ? ` · Ref ${tb.fastestFormatted}` : (isEn ? " · Pending" : " · Pendiente")}`
        : `${catHeader} · ${tb.trackName}${tb.fastestFormatted ? ` · Ref ${tb.fastestFormatted}` : (isEn ? " · Pending" : " · Pendiente")}`;
      fields.push(...chunkLinesForFields(fieldTitle, tb.rows.map((r) => r.line), 980));
    }
    const isFirst = i === 0;
    const isLast = i === groupedEmbeds.length - 1 || embeds.length === 9;
    const classNames = [...new Set(grp.tables.map((t) => (t.category === "LMP2" ? "Dallara P217 (LMP2)" : t.category)))].join(" · ");
    const emb = {
      title: `${grp.sectionTitle} · ${classNames} · ${weekCode}`,
      color: grp.color,
      fields,
      thumbnail: { url: "https://muntru.me/og/garage.png" },
      author: { name: "Muntrume Motorsport", icon_url: "https://muntru.me/assets/img/logo-128.png" },
    };
    if (isFirst && otherContextNote) {
      emb.description = otherContextNote.trim();
    }
    if (isLast) {
      emb.footer = { text: `2027 S1 ${weekCode} · #laps (Garage 61) · ${baseOrigin.replace(/^https?:\/\//, "")}/bop` };
    }
    embeds.push(emb);
  }

  const content = isEn
    ? `BoP 2027 S1 ${weekCode} · ${req.seriesLabel} (${totalRecorded} records)`
    : (isCa ? `BoP 2027 S1 ${weekCode} · ${req.seriesLabel} (${totalRecorded} registres)` : `BoP 2027 S1 ${weekCode} · ${req.seriesLabel} (${totalRecorded} registros)`);

  const hash = fnv1a(JSON.stringify({ weekCode, series: req.seriesKey, tracks, lines: tables.map((t) => t.rows.map((r) => r.line)) }));
  const recordsSnapshot = {};
  for (const tb of tables) {
    const brandMap = {};
    for (const r of tb.rows) {
      if (r.hasLap && Number.isFinite(r.lapMs)) brandMap[r.brand] = r.lapMs;
    }
    recordsSnapshot[`${tb.category}:${tb.trackName}`] = brandMap;
  }

  return {
    weekNum: activeWeek,
    series: req.seriesKey,
    tracks,
    totalRecorded,
    recordsSnapshot,
    hash,
    payload: {
      content,
      embeds,
      // IMPORTANT: Never set flag 4 (SUPPRESS_EMBEDS) on messages with embeds!
      allowed_mentions: { parse: [] },
    },
  };
}

/**
 * Returns true ONLY if `currSnapshot` has at least one brand with a newly recorded lap
 * or a strictly faster lap time than `prevSnapshot` for the active week.
 */
export function hasNewWeeklyRecords(prevSnapshot = null, currSnapshot = {}) {
  const prev = prevSnapshot && typeof prevSnapshot === "object" ? prevSnapshot : {};
  let newCount = 0;
  for (const [track, brands] of Object.entries(currSnapshot || {})) {
    const prevTrack = prev[track] || {};
    for (const [brand, lapMs] of Object.entries(brands || {})) {
      if (!Number.isFinite(lapMs) || lapMs <= 0) continue;
      const prevMs = Number(prevTrack[brand]);
      if (!Number.isFinite(prevMs) || lapMs < prevMs) {
        newCount++;
      }
    }
  }
  return newCount > 0;
}

/**
 * Fetches `#laps` messages + guild emojis, refreshes the DO cache, and publishes/updates
 * `#setups` (`1218987338600939590`, NEVER `#general`) AT MOST ONCE PER 24 HOURS and ONLY
 * when new or improved weekly records are detected (unless `force === true`).
 */
export async function syncBopLapsTable({ env = {}, api, store, weeklyData, weekNum = null, force = false, dryRun = false, now = new Date() }) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const defaultLapsId = String(env.AUTOSORT?.targets?.laps || env.DISCORD_CH_TELEMETRY || LAPS_CHANNEL_ID);
  const dedicatedMap = store ? await store.get("dedicated_channels_map") : null;
  const setupsChannelId = String(
    env.BOP_LAPS_CHANNEL_ID ||
    dedicatedMap?.bopLaps ||
    env.SETUPS_UPDATES_CHANNEL_ID ||
    env.DISCORD_CH_FIXED_SETUPS ||
    CHANNEL_ROUTES.setups
  );
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();

  if (isAutomatedPostBlocked(setupsChannelId, env)) {
    return { ok: true, skipped: true, reason: "blocked_in_general", channelId: setupsChannelId };
  }

  // Dynamically discover all accessible laps / telemetry / Garage 61 text channels in the guild
  const appId = String(env.DISCORD_APPLICATION_ID || "1581452035994292278");
  const [guildChRes, emojisRes, appEmojisRes] = await Promise.all([
    api("GET", `/guilds/${guildId}/channels`),
    api("GET", `/guilds/${guildId}/emojis`),
    api("GET", `/applications/${appId}/emojis`),
  ]);

  const guildChannels = guildChRes?.ok && Array.isArray(guildChRes.data) ? guildChRes.data : [];
  const discoveredLapsChannels = guildChannels.filter(
    (c) =>
      (Number(c.type) === 0 || Number(c.type) === 5) &&
      String(c.id) !== setupsChannelId &&
      !/bop[-_\s]*laps/i.test(String(c.name || "")) &&
      /\b(laps?|garage\s*61|g61|telemetr|tiempos?|records?)\b/i.test(String(c.name || ""))
  );
  const scanChannelMap = new Map();
  scanChannelMap.set(defaultLapsId, guildChannels.find((c) => String(c.id) === defaultLapsId)?.name || "laps");
  for (const c of discoveredLapsChannels) {
    scanChannelMap.set(String(c.id), String(c.name || c.id));
  }

  const rawMessages = [];
  const seenMsgIds = new Set();
  const channelsScanned = [];
  let diagWithTime = 0;
  let diagWithBrand = 0;
  let diagWithEmbed = 0;
  let diagWithAttachment = 0;
  let sampleShapes = [];
  const allBrandsFlat = Object.values(CATEGORY_BRANDS_AZ).flat();
  const prevCache = store ? await store.get("bop_laps_cache").catch(() => null) : null;
  const prevLaps = Array.isArray(prevCache?.parsedLaps) ? prevCache.parsedLaps : [];
  const prevMsgIds = new Set(prevLaps.map((l) => String(l?.messageId || "")).filter(Boolean));
  const maxHistoryPages = Math.min(8, Math.max(1, Number(env.BOP_LAPS_HISTORY_PAGES || 4)));

  for (const [cid, cname] of scanChannelMap.entries()) {
    const list = [];
    let beforeId = "";
    let lastStatus = 0;
    for (let page = 0; page < maxHistoryPages; page++) {
      const qs = beforeId ? `?limit=100&before=${encodeURIComponent(beforeId)}` : "?limit=100";
      const res = await api("GET", `/channels/${cid}/messages${qs}`);
      lastStatus = res?.status || lastStatus;
      const chunk = res?.ok && Array.isArray(res.data) ? res.data : [];
      if (chunk.length === 0) break;
      list.push(...chunk);
      const reachedKnown = prevMsgIds.size > 0 && chunk.some((m) => prevMsgIds.has(String(m?.id || "")));
      if (chunk.length < 100 || reachedKnown) break;
      beforeId = String(chunk[chunk.length - 1]?.id || "");
      if (!beforeId) break;
    }
    const parsedHere = parseLapsFromMessages(list);
    for (const m of list) {
      const txt = extractMessageText(m);
      if (parseLapTimeMs(txt)) diagWithTime++;
      if (allBrandsFlat.some((b) => b.matchRe.test(txt))) diagWithBrand++;
      if (Array.isArray(m?.embeds) && m.embeds.length) diagWithEmbed++;
      if (Array.isArray(m?.attachments) && m.attachments.length) diagWithAttachment++;
      if (sampleShapes.length < 3 && (m?.embeds?.length || m?.content)) {
        sampleShapes.push({
          ts: String(m.timestamp || "").slice(0, 10),
          isWebhook: Boolean(m.webhook_id),
          embeds: (m.embeds || []).length,
          embedTitle: String(m.embeds?.[0]?.title || "").slice(0, 60),
          embedFields: (m.embeds?.[0]?.fields || []).map((f) => String(f.name || "")).slice(0, 5),
          hasTime: Boolean(parseLapTimeMs(txt)),
          hasBrand: allBrandsFlat.some((b) => b.matchRe.test(txt)),
        });
      }
    }
    channelsScanned.push({
      id: cid,
      name: cname,
      status: lastStatus,
      msgCount: list.length,
      parsedCount: parsedHere.length,
      latestAt: list[0]?.timestamp ? String(list[0].timestamp) : null,
      diag: { diagWithTime, diagWithBrand, diagWithEmbed, diagWithAttachment, sampleShapes },
    });
    for (const m of list) {
      const mid = String(m?.id || "");
      if (mid && seenMsgIds.has(mid)) continue;
      if (mid) seenMsgIds.add(mid);
      rawMessages.push(m);
    }
  }

  const guildEmojis = emojisRes?.ok && Array.isArray(emojisRes.data) ? emojisRes.data : [];
  let appEmojis = appEmojisRes?.ok && Array.isArray(appEmojisRes.data?.items)
    ? appEmojisRes.data.items
    : (appEmojisRes?.ok && Array.isArray(appEmojisRes.data) ? appEmojisRes.data : []);
  const emojiEnsure = await ensureApplicationBrandEmojis({ appId, guildEmojis, appEmojis, api });
  appEmojis = emojiEnsure.appEmojis;
  const freshParsed = parseLapsFromMessages(rawMessages);
  // Merge fresh parsed laps with previously cached historical laps (deduped by messageId, 0 D1 reads)
  const mergedMap = new Map();
  for (const rec of [...freshParsed, ...prevLaps]) {
    if (!rec || !Number.isFinite(Number(rec.lapMs))) continue;
    const key = rec.messageId ? `m:${rec.messageId}` : `${rec.category}:${rec.brand}:${rec.lapMs}:${rec.timestampMs || 0}`;
    if (!mergedMap.has(key)) mergedMap.set(key, rec);
  }
  const parsedLaps = [...mergedMap.values()]
    .sort((a, b) => Number(b.timestampMs || 0) - Number(a.timestampMs || 0))
    .slice(0, 500);
  const brandIcons = resolveBrandIcons(guildEmojis, appEmojis, env.PUBLIC_SITE_ORIGIN || "https://muntru.me");
  const emojiDiag = {
    guildEmojisCount: guildEmojis.length,
    appEmojisCount: appEmojis.length,
    createdThisRun: emojiEnsure.created,
    missingBrands: Object.entries(brandIcons).filter(([, v]) => !v.isEmoji).map(([k]) => k),
    errors: emojiEnsure.errors,
  };

  const latestMsg = rawMessages[0] || null;
  const latestMessageAt = latestMsg?.timestamp ? String(latestMsg.timestamp) : null;
  const latestHasEmbed = Boolean(latestMsg?.embeds?.length);
  const latestIsWebhook = Boolean(latestMsg?.webhook_id);

  if (store) {
    await store.put("bop_laps_cache", {
      updatedAt: new Date(nowMs).toISOString(),
      channelsScanned,
      messagesScanned: rawMessages.length,
      latestMessageAt,
      latestHasEmbed,
      latestIsWebhook,
      parsedLapsCount: parsedLaps.length,
      parsedLaps,
      brandIcons,
      emojiDiag,
    });
  }

  // Group active categories that have laps (default GT3 always included)
  const activeCategories = ["GT3"];
  for (const cat of ["GTP", "GT4"]) {
    if (parsedLaps.some((l) => l.category === cat)) activeCategories.push(cat);
  }

  const built = buildBopLapsPayload({
    weeklyData,
    parsedLaps,
    brandIcons,
    weekNum,
    series: "ALL",
    lang: "es",
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    now: new Date(nowMs),
  });

  // If GT4 also has weekly laps, append their separated embed cleanly
  for (const extraCat of ["GT4"]) {
    if (!activeCategories.includes(extraCat)) continue;
    const extraBuilt = buildBopLapsPayload({
      weeklyData,
      parsedLaps,
      brandIcons,
      weekNum,
      series: extraCat,
      lang: "es",
      origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
      now: new Date(nowMs),
    });
    if (extraBuilt.totalRecorded > 0 && Array.isArray(built.payload.embeds) && built.payload.embeds.length < 10) {
      for (const emb of extraBuilt.payload.embeds || []) {
        if (built.payload.embeds.length < 10) built.payload.embeds.push(emb);
      }
      built.totalRecorded += extraBuilt.totalRecorded;
      Object.assign(built.recordsSnapshot, extraBuilt.recordsSnapshot || {});
    }
  }

  const storageKey = "bop_laps_table_message";
  const prev = store ? await store.get(storageKey) : null;
  const prevSnapshot = prev && prev.weekNum === built.weekNum ? (prev.recordsSnapshot || {}) : {};
  const foundNewRecords = built.totalRecorded > 0 && hasNewWeeklyRecords(prevSnapshot, built.recordsSnapshot);

  if (!force) {
    if (!foundNewRecords) {
      return {
        ok: true,
        skipped: true,
        action: "skipped",
        reason: "no_new_records",
        channelId: setupsChannelId,
        messageId: prev?.messageId || null,
        channelsScanned,
        activeCategories,
        messagesScanned: rawMessages.length,
        latestMessageAt,
        latestHasEmbed,
        latestIsWebhook,
        parsedLapsCount: parsedLaps.length,
        tracks: built.tracks,
        totalRecorded: built.totalRecorded,
      };
    }
    const lastPubMs = Number(prev?.lastPublishedMs || 0);
    if (lastPubMs && (nowMs - lastPubMs) < BOP_DAILY_COOLDOWN_MS) {
      return {
        ok: true,
        skipped: true,
        action: "skipped",
        reason: "daily_cooldown",
        nextAllowedInMin: Math.ceil((BOP_DAILY_COOLDOWN_MS - (nowMs - lastPubMs)) / 60_000),
        channelId: setupsChannelId,
        messageId: prev?.messageId || null,
        channelsScanned,
        activeCategories,
        tracks: built.tracks,
        totalRecorded: built.totalRecorded,
      };
    }
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      action: prev?.messageId ? "would_update" : "would_create",
      foundNewRecords,
      channelId: setupsChannelId,
      channelsScanned,
      activeCategories,
      messagesScanned: rawMessages.length,
      parsedLapsCount: parsedLaps.length,
      tracks: built.tracks,
      totalRecorded: built.totalRecorded,
      payload: built.payload,
    };
  }

  // Edit in-place if message already exists
  if (prev && prev.channelId === setupsChannelId && prev.messageId) {
    const patchRes = await api("PATCH", `/channels/${setupsChannelId}/messages/${prev.messageId}`, built.payload);
    if (patchRes?.ok) {
      const rec = {
        channelId: setupsChannelId,
        messageId: prev.messageId,
        hash: built.hash,
        weekNum: built.weekNum,
        recordsSnapshot: built.recordsSnapshot,
        lastPublishedMs: nowMs,
        updatedAt: new Date(nowMs).toISOString(),
      };
      if (store) await store.put(storageKey, rec);
      return { ok: true, skipped: false, action: "updated", status: patchRes.status, ...rec, channelsScanned, activeCategories, messagesScanned: rawMessages.length, parsedLapsCount: parsedLaps.length, tracks: built.tracks, totalRecorded: built.totalRecorded, emojiDiag };
    }
  }

  const postRes = await api("POST", `/channels/${setupsChannelId}/messages`, built.payload);
  if (!postRes?.ok || !postRes.data?.id) {
    return { ok: false, action: "post_failed", status: postRes?.status || 0, channelId: setupsChannelId, channelsScanned };
  }
  const messageId = String(postRes.data.id);
  const rec = {
    channelId: setupsChannelId,
    messageId,
    hash: built.hash,
    weekNum: built.weekNum,
    recordsSnapshot: built.recordsSnapshot,
    lastPublishedMs: nowMs,
    updatedAt: new Date(nowMs).toISOString(),
  };
  if (store) await store.put(storageKey, rec);
  return {
    ok: true,
    skipped: false,
    action: "created",
    status: postRes.status,
    ...rec,
    channelsScanned,
    activeCategories,
    messagesScanned: rawMessages.length,
    parsedLapsCount: parsedLaps.length,
    tracks: built.tracks,
    totalRecorded: built.totalRecorded,
    emojiDiag,
  };
}

function parseWeekInput(val) {
  if (val === undefined || val === null || val === "") return null;
  const m = String(val).trim().match(/^(?:w|week|s|semana)?\s*0*(\d{1,2})$/i);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 13 ? n : null;
}

function normalizeSeriesToCategory(val) {
  const s = String(val || "").trim().toLowerCase();
  if (!s || s === "gt3" || s.includes("gt sprint") || s.includes("gt3")) return "GT3";
  if (s === "gtp" || s.includes("gtp") || s.includes("imsa")) return "GTP";
  if (s === "gt4" || s.includes("gt4")) return "GT4";
  if (s.includes("nec") || s.includes("nürburgring") || s.includes("nurburgring")) return "GT3";
  return "GT3";
}

/**
 * Autocomplete handler (`interaction.type === 4`) for `/bop-laps`:
 * - `semana`: W01..W12 regular + W13 NEC (from 2027 S1 schedule)
 * - `serie`: GT3 first, plus road/formula series (no fixed, no regional-tour, no ovals)
 * - `circuito`: dynamically filtered by the selected `semana` / `serie`
 */
export function handleBopLapsAutocomplete(interaction, weeklyData) {
  if (!interaction || interaction.type !== 4 || interaction?.data?.name !== "bop-laps") return null;
  const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
  const focused = opts.find((o) => o.focused);
  if (!focused) return { response: { type: 8, data: { choices: [] } } };

  const q = String(focused.value || "").trim().toLowerCase();
  const fname = String(focused.name || "").toLowerCase();
  const getVal = (n1, n2) => {
    const o = opts.find((x) => x.name === n1 || x.name === n2);
    return o ? o.value : "";
  };

  if (fname === "semana" || fname === "week") {
    const weeks = Array.isArray(weeklyData?.weeks) ? weeklyData.weeks : [];
    const choices = weeks.map((w) => {
      const code = `W${String(w.weekNum).padStart(2, "0")}`;
      const label = Number(w.weekNum) === 13
        ? `${code} · NEC (Nürburgring Combined)`
        : `${code} · ${(w.tracks || []).join(" / ").slice(0, 75)}`;
      return { name: label.slice(0, 100), value: code };
    }).filter((c) => !q || c.name.toLowerCase().includes(q) || c.value.toLowerCase().includes(q));
    return { response: { type: 8, data: { choices: choices.slice(0, 25) } } };
  }

  if (fname === "serie" || fname === "series" || fname === "categoria" || fname === "category") {
    const pool = [
      { name: "GT Sprint · Solo GT3 (2027 S1)", value: "GT Sprint" },
      { name: "IMSA · GTP / GT3 (2027 S1)", value: "IMSA" },
      { name: "GTP · IMSA Prototype (2027 S1)", value: "GTP" },
      { name: "GT3 · Todas las series GT3 (2027 S1)", value: "GT3" },
      { name: "GT4 · Sports Car Challenge (2027 S1)", value: "GT4" },
      { name: "FIA Formula 4 (2027 S1)", value: "Formula" },
      { name: "NEC · Nürburgring Endurance (W13)", value: "NEC" },
    ];
    const choices = pool.filter((c) => !q || c.name.toLowerCase().includes(q) || c.value.toLowerCase().includes(q));
    return { response: { type: 8, data: { choices: choices.slice(0, 25) } } };
  }

  if (fname === "circuito" || fname === "track") {
    const selWeek = parseWeekInput(getVal("semana", "week"));
    const selSeries = String(getVal("serie", "series") || getVal("categoria", "category") || "").toLowerCase();
    const weeks = Array.isArray(weeklyData?.weeks) ? weeklyData.weeks : [];

    let candidateTracks = [];
    if (selSeries.includes("nec") || selWeek === 13) {
      candidateTracks = ["Nürburgring Combined"];
    } else if (selWeek) {
      const w = weeks.find((x) => Number(x.weekNum) === selWeek);
      if (w) {
        if (selSeries.includes("gt sprint") && w.gtSprintTrack) {
          candidateTracks = [w.gtSprintTrack];
        } else if ((selSeries === "imsa" || selSeries.includes("gtp") || selSeries.includes("lmp2")) && w.imsaTrack) {
          candidateTracks = [w.imsaTrack];
        } else {
          candidateTracks = [...(w.tracks || [])];
        }
      }
    } else {
      const set = new Set();
      for (const w of weeks) {
        if (selSeries.includes("gt sprint") && w.gtSprintTrack) {
          set.add(w.gtSprintTrack);
        } else if ((selSeries === "imsa" || selSeries.includes("gtp") || selSeries.includes("lmp2")) && w.imsaTrack) {
          set.add(w.imsaTrack);
        } else {
          for (const t of w.tracks || []) set.add(t);
        }
      }
      candidateTracks = [...set];
    }

    const choices = candidateTracks
      .map((t) => ({ name: String(t).slice(0, 100), value: String(t).slice(0, 100) }))
      .filter((c) => !q || c.name.toLowerCase().includes(q));
    return { response: { type: 8, data: { choices: choices.slice(0, 25) } } };
  }

  return { response: { type: 8, data: { choices: [] } } };
}

/**
 * On-demand fast-path handler for `/bop-laps` (mobile & desktop, server & DM, < 5 ms, 0 D1).
 * Automatically responds ephemerally (`flags: 64`) when invoked in `#general` to keep `#general` clean.
 */
export function handleBopLapsInteraction(interaction, { weeklyData, cachedLaps = null, env = {} } = {}) {
  if (!interaction || interaction.type !== 2 || (interaction?.data?.name !== "bop-laps" && interaction?.data?.name !== "laps")) return null;
  const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
  const weekOpt = opts.find((o) => o.name === "semana" || o.name === "week");
  const seriesOpt = opts.find((o) => o.name === "serie" || o.name === "series" || o.name === "categoria" || o.name === "category");
  const trackOpt = opts.find((o) => o.name === "circuito" || o.name === "track");
  const privOpt = opts.find((o) => o.name === "solo_para_mi" || o.name === "private" || o.name === "ephemeral" || o.name === "visibilidad");

  let weekNum = parseWeekInput(weekOpt?.value);
  const rawSeries = seriesOpt ? String(seriesOpt.value || "") : "ALL";
  if (!weekNum && /\bnec\b/i.test(rawSeries)) weekNum = 13;
  const trackFilter = trackOpt ? String(trackOpt.value || "") : "";
  const inGeneral = isGeneralChannel(interaction.channel_id, env);
  const explicitPublic = Boolean(privOpt && (privOpt.value === false || privOpt.value === "public" || privOpt.value === "false"));
  const explicitPrivate = Boolean(privOpt && (privOpt.value === true || privOpt.value === "private" || privOpt.value === "true"));
  const isPrivate = explicitPrivate || (!explicitPublic && inGeneral);
  const lang = resolveInteractionLang(interaction);

  const built = buildBopLapsPayload({
    weeklyData,
    parsedLaps: Array.isArray(cachedLaps?.parsedLaps) ? cachedLaps.parsedLaps : [],
    brandIcons: cachedLaps?.brandIcons || resolveBrandIcons([], [], env.PUBLIC_SITE_ORIGIN || "https://muntru.me"),
    weekNum,
    series: rawSeries,
    trackFilter,
    lang,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    now: new Date(),
  });
  // Use 64 (EPHEMERAL) without 4 (SUPPRESS_EMBEDS) so the BoP table embed renders cleanly!
  if (isPrivate) built.payload.flags = 64;
  return { response: { type: 4, data: built.payload } };
}

/**
 * Derive a sortable season key (e.g. "2027S1") from a lap record.
 */
function inferSeasonKey(rec) {
  if (rec?.season && String(rec.season).trim()) {
    return String(rec.season).trim().toUpperCase();
  }
  const ts = Number(rec?.timestampMs);
  if (Number.isFinite(ts) && ts > 0) {
    const d = new Date(ts);
    const quarter = Math.floor(d.getUTCMonth() / 3) + 1;
    return `${d.getUTCFullYear()}S${quarter}`;
  }
  return "UNKNOWN";
}

/**
 * Historical BoP lookup by circuit (`track`), grouped and sortable by season.
 * Provides a clear fallback message when the active week / track has 0 records.
 */
export function buildHistoricalBopByTrack(
  parsedLaps = [],
  { trackFilter = "", seasonOrder = "desc" } = {},
) {
  const list = Array.isArray(parsedLaps) ? parsedLaps : [];
  const aliases = trackFilter ? trackAliases(trackFilter) : [];

  const matched = aliases.length === 0
    ? list
    : list.filter((rec) => {
        const t = String(rec?.track || "").toLowerCase();
        return t && aliases.some((a) => t.includes(a));
      });

  const bySeason = new Map();
  for (const rec of matched) {
    const season = inferSeasonKey(rec);
    if (!bySeason.has(season)) bySeason.set(season, []);
    bySeason.get(season).push(rec);
  }

  const orderDir = seasonOrder === "asc" ? 1 : -1;
  const seasons = [...bySeason.entries()]
    .sort(([a], [b]) => a.localeCompare(b) * orderDir)
    .map(([season, records]) => ({
      season,
      count: records.length,
      records: [...records].sort((x, y) => Number(x.lapMs || Infinity) - Number(y.lapMs || Infinity)),
    }));

  const totalRecords = matched.length;
  return {
    track: trackFilter || "ALL",
    seasonOrder: seasonOrder === "asc" ? "asc" : "desc",
    totalRecords,
    seasons,
    fallbackMessage:
      totalRecords === 0
        ? `Sin registros BoP para "${trackFilter || "esta semana"}". Prueba con otro circuito o revisa el histórico por temporada.`
        : null,
  };
}
