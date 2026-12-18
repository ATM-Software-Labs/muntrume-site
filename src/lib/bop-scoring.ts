export interface BopLapRecord {
  category?: string;
  brand?: string;
  model?: string;
  track?: string;
  lapMs?: number;
  lapFormatted?: string;
  variant?: string;
  timestampMs?: number | null;
  rawLower?: string;
}

export interface BopBestLap {
  lapMs: number;
  lapFormatted: string;
  variant?: string;
  track?: string;
}

export interface BopTrackOption {
  key: string;
  label: string;
  brandCount: number;
  /** Timestamp (ms) of the most recent bot lap recorded on this track. */
  lastMs?: number;
}

export type BopTimeScope = "season" | "history";

/** Start of 2027 Season 1 testing/schedule window (UTC). */
export const CURRENT_SEASON_START_MS = Date.parse("2026-12-13T00:00:00Z");

export function filterLapsByScope(
  laps: BopLapRecord[],
  scope: BopTimeScope = "season",
): BopLapRecord[] {
  const list = Array.isArray(laps) ? laps : [];
  if (scope === "history") return list;
  return list.filter((l) => {
    const ts = Number(l.timestampMs);
    return Number.isFinite(ts) && ts >= CURRENT_SEASON_START_MS;
  });
}

const PROTO_IN_GT3_RE = /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i;
const NON_BOP_LAYOUT_RE =
  /\((?:[^)]*\b(?:bugatti|cup|short|oval|club|national|legends|infield|rallycross|school|classic\s*boot)\b[^)]*)\)/i;
const MAX_REALISTIC_DELTA_SEC = 8.0;

/**
 * Realistic lap-time bounds (in ms) for canonical road/endurance circuits in GT3.
 * Used to reject impossible/mismatched layout times (e.g., 1:34.993 Bugatti inside Le Mans 24h
 * or 1:05.541 Cup inside Watkins Glen Boot).
 */
const GT3_TRACK_BOUNDS_MS: Array<{ re: RegExp; minMs: number; maxMs: number }> = [
  { re: /24 heures du mans|le mans/i, minMs: 215_000, maxMs: 270_000 },
  { re: /nordschleife|24h/i, minMs: 360_000, maxMs: 540_000 },
  { re: /monza/i, minMs: 100_000, maxMs: 120_000 },
  { re: /watkins glen/i, minMs: 98_000, maxMs: 120_000 },
  { re: /suzuka/i, minMs: 112_000, maxMs: 135_000 },
  { re: /paul ricard/i, minMs: 115_000, maxMs: 142_000 },
  { re: /road atlanta/i, minMs: 74_000, maxMs: 92_000 },
  { re: /road america/i, minMs: 118_000, maxMs: 145_000 },
  { re: /spa-?francorchamps/i, minMs: 128_000, maxMs: 155_000 },
  { re: /sebring/i, minMs: 112_000, maxMs: 138_000 },
  { re: /daytona/i, minMs: 98_000, maxMs: 122_000 },
  { re: /imola|enzo e dino ferrari/i, minMs: 96_000, maxMs: 118_000 },
  { re: /barcelona/i, minMs: 98_000, maxMs: 120_000 },
  { re: /silverstone/i, minMs: 112_000, maxMs: 138_000 },
  { re: /fuji/i, minMs: 94_000, maxMs: 116_000 },
  { re: /mugello/i, minMs: 102_000, maxMs: 124_000 },
  { re: /red bull ring/i, minMs: 84_000, maxMs: 105_000 },
  { re: /virginia international/i, minMs: 102_000, maxMs: 195_000 },
];

const CATEGORY_PACE_SCALE: Record<string, { minFactor: number; maxFactor: number }> = {
  GTP: { minFactor: 0.84, maxFactor: 0.98 },
  GT3: { minFactor: 1.0, maxFactor: 1.0 },
  GT4: { minFactor: 1.04, maxFactor: 1.25 },
  TCR: { minFactor: 1.06, maxFactor: 1.3 },
};

/**
 * Display-safe lap time: strips variant suffixes like "(_R)" / "_R" and always renders
 * from the real lapMs when the raw text is malformed or disagrees with it. Never invents data.
 */
export function cleanLapDisplay(raw: string | undefined | null, lapMs: number): string {
  const ms = Number(lapMs);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const mins = Math.floor(ms / 60000);
  const secs = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  const fromMs = mins + ":" + secs;
  const txt = String(raw || "")
    .replace(/\s*\([^)]*\)\s*/g, "")
    .replace(/_[a-z0-9]+$/i, "")
    .trim();
  const m = txt.match(/^(\d{1,2}):(\d{2})\.(\d{3})$/);
  if (!m) return fromMs;
  const parsed = Number(m[1]) * 60000 + Number(m[2]) * 1000 + Number(m[3]);
  return parsed === Math.round(ms) ? txt : fromMs;
}

export function isDisallowedBopLayout(track: string | undefined | null): boolean {
  return NON_BOP_LAYOUT_RE.test(String(track || ""));
}

export function isRealisticLapForTrack(
  category: string,
  track: string | undefined | null,
  lapMs: number,
): boolean {
  if (!Number.isFinite(lapMs) || lapMs < 45_000 || lapMs > 600_000) return false;
  const rawTrack = String(track || "").trim();
  if (!rawTrack || isDisallowedBopLayout(rawTrack)) return false;

  const scale = CATEGORY_PACE_SCALE[category] || CATEGORY_PACE_SCALE.GT3;
  for (const b of GT3_TRACK_BOUNDS_MS) {
    if (b.re.test(rawTrack)) {
      const minAllowed = Math.round(b.minMs * scale.minFactor);
      const maxAllowed = Math.round(b.maxMs * scale.maxFactor);
      return lapMs >= minAllowed && lapMs <= maxAllowed;
    }
  }
  return true;
}

function extractLayoutTag(track: string): string {
  const m = String(track || "").match(/\(([^)]+)\)/);
  return m
    ? m[1]
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
    : "";
}

function stripLayoutTag(track: string): string {
  return String(track || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Preserves layout tokens so different layouts (e.g. Le Mans 24h vs Bugatti) never merge. */
export function normalizeTrackKey(track: string | undefined | null): string {
  return String(track || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function formatTrackDisplay(track: string | undefined | null): string {
  const clean = String(track || "").trim();
  if (!clean) return "";
  return clean
    .split(/\s+/)
    .map((w) => {
      const m = w.match(/^(\(?)(.+?)(\)?)$/);
      if (!m) return w;
      const [, pre, core, post] = m;
      if (/^(gp|gt|f1|vir|ctmp|nec|imsa)$/i.test(core)) return `${pre}${core.toUpperCase()}${post}`;
      if (!pre && /^(de|del|des|du|la|le|les|di|of|and)$/i.test(core)) return `${core.toLowerCase()}${post}`;
      return `${pre}${core.charAt(0).toUpperCase()}${core.slice(1).toLowerCase()}${post}`.replace(/-(\p{L})/gu, (_, c) => "-" + c.toUpperCase());
    })
    .join(" ");
}

export function extractLapTrack(lap: BopLapRecord): string {
  if (lap.track) return String(lap.track).trim();
  const m = String(lap.rawLower || "").match(/(?:\*\*track\*\*|track)\s*:\s*([^\n\r]+)/i);
  return m ? m[1].trim() : "";
}

export function trackMatches(lapTrack: string, targetTrack: string): boolean {
  if (isDisallowedBopLayout(lapTrack)) return false;
  const fullLap = normalizeTrackKey(lapTrack);
  const fullTarget = normalizeTrackKey(targetTrack);
  if (!fullLap || !fullTarget) return false;
  if (fullLap === fullTarget) return true;

  const lapLayout = extractLayoutTag(lapTrack);
  const targetLayout = extractLayoutTag(targetTrack);
  if (lapLayout && targetLayout && lapLayout !== targetLayout) return false;

  const baseLap = stripLayoutTag(lapTrack);
  const baseTarget = stripLayoutTag(targetTrack);
  if (!baseLap || !baseTarget) return false;
  return baseLap === baseTarget || baseLap.includes(baseTarget) || baseTarget.includes(baseLap);
}

function normalizeLapCategory(l: BopLapRecord): string | null {
  let cat = String(l.category || "GT3");
  const rawCheck = `${l.model || ""} ${l.rawLower || ""}`;
  if (cat === "GT3" && PROTO_IN_GT3_RE.test(rawCheck)) {
    if (/\b(valkyrie|amr[-\s]*lmh)\b/i.test(rawCheck)) {
      cat = "GTP";
    } else {
      return null;
    }
  }
  return cat;
}

export function getAvailableTracksByCategory(
  laps: BopLapRecord[],
  preferredTracksByCat: Record<string, string> = {},
): Record<string, BopTrackOption[]> {
  const map: Record<string, Map<string, { label: string; brands: Set<string>; lastMs: number }>> = {};

  for (const l of Array.isArray(laps) ? laps : []) {
    const cat = normalizeLapCategory(l);
    const ms = Number(l.lapMs);
    const rawTrack = extractLapTrack(l);
    if (!cat || !l.brand || !isRealisticLapForTrack(cat, rawTrack, ms)) continue;
    const tKey = normalizeTrackKey(rawTrack);
    if (!tKey) continue;
    if (!map[cat]) map[cat] = new Map();
    const cur = map[cat].get(tKey) || { label: formatTrackDisplay(rawTrack), brands: new Set<string>(), lastMs: 0 };
    cur.brands.add(String(l.brand));
    const ts = Number(l.timestampMs);
    if (Number.isFinite(ts) && ts > cur.lastMs) cur.lastMs = ts;
    map[cat].set(tKey, cur);
  }

  const out: Record<string, BopTrackOption[]> = {};
  for (const [cat, trackMap] of Object.entries(map)) {
    const pref = preferredTracksByCat[cat] || "";
    const list: BopTrackOption[] = [...trackMap.entries()].map(([key, info]) => ({
      key,
      label: info.label,
      brandCount: info.brands.size,
      lastMs: info.lastMs,
    }));
    // Default circuit = the one with the most recent lap recorded by Muntru Bot in this category,
    // so the page follows real Discord #laps activity instead of an alphabetical tie-break.
    list.sort((a, b) => {
      const aLast = a.lastMs || 0;
      const bLast = b.lastMs || 0;
      if (aLast !== bLast) return bLast - aLast;
      if (a.brandCount !== b.brandCount) return b.brandCount - a.brandCount;
      return a.label.localeCompare(b.label, "es");
    });
    void pref;
    out[cat] = list;
  }
  return out;
}

export function selectBestLapsByCategoryBrand(
  laps: BopLapRecord[],
  activeTracksByCat: Record<string, string>,
  fallbackBestMap?: Record<string, BopBestLap>,
): {
  bestByCatBrand: Record<string, BopBestLap>;
  fastestByCat: Record<string, BopBestLap>;
  selectedTrackByCat: Record<string, string>;
  tracksByCat: Record<string, BopTrackOption[]>;
} {
  const bestByCatBrand: Record<string, BopBestLap> = {};
  const byCat: Record<string, BopLapRecord[]> = {};

  for (const l of Array.isArray(laps) ? laps : []) {
    const cat = normalizeLapCategory(l);
    const ms = Number(l.lapMs);
    const rawTrack = extractLapTrack(l);
    if (!cat || !l.brand || !isRealisticLapForTrack(cat, rawTrack, ms)) continue;
    if (!byCat[cat]) byCat[cat] = [];
    byCat[cat].push({ ...l, category: cat, track: rawTrack });
  }

  const tracksByCat = getAvailableTracksByCategory(laps, activeTracksByCat);
  const selectedTrackByCat: Record<string, string> = {};

  for (const [cat, catLaps] of Object.entries(byCat)) {
    const requestedTrack = activeTracksByCat[cat] || "";
    let pool = requestedTrack
      ? catLaps.filter((l) => trackMatches(extractLapTrack(l), requestedTrack))
      : [];

    let chosenLabel = requestedTrack && pool.length > 0 ? formatTrackDisplay(requestedTrack) : "";

    // Never merge laps across different tracks: if requested track has no laps, pick the single best track with data.
    if (pool.length === 0) {
      const firstTrack = (tracksByCat[cat] || [])[0];
      if (firstTrack) {
        pool = catLaps.filter((l) => trackMatches(extractLapTrack(l), firstTrack.label));
        chosenLabel = firstTrack.label;
      }
    } else {
      const matchedOpt = (tracksByCat[cat] || []).find((t) => trackMatches(t.label, requestedTrack));
      if (matchedOpt) chosenLabel = matchedOpt.label;
    }

    if (chosenLabel) selectedTrackByCat[cat] = chosenLabel;

    // Collect fastest valid lap per brand within this single track & layout
    const perBrand: Record<string, BopBestLap> = {};
    for (const l of pool) {
      const ms = Number(l.lapMs);
      const brand = String(l.brand);
      const track = extractLapTrack(l);
      if (!perBrand[brand] || ms < perBrand[brand].lapMs) {
        perBrand[brand] = {
          lapMs: ms,
          lapFormatted: cleanLapDisplay(l.lapFormatted, ms),
          variant: l.variant ? String(l.variant) : "",
          track: formatTrackDisplay(track),
        };
      }
    }

    // Median-anchored outlier guard: prevents a single rogue/impossible lap from becoming REF and hiding real laps
    const brandEntries = Object.entries(perBrand);
    if (brandEntries.length > 0) {
      const sortedMs = brandEntries.map(([, v]) => v.lapMs).sort((a, b) => a - b);
      const anchorMs =
        sortedMs.length >= 3 ? sortedMs[Math.floor(sortedMs.length / 2)] : sortedMs[0];
      const coherent = brandEntries.filter(([, hit]) => {
        const diffFromAnchor = Math.abs(hit.lapMs - anchorMs) / 1000;
        return diffFromAnchor <= MAX_REALISTIC_DELTA_SEC;
      });
      if (coherent.length > 0) {
        const refMs = Math.min(...coherent.map(([, v]) => v.lapMs));
        for (const [brand, hit] of coherent) {
          if ((hit.lapMs - refMs) / 1000 <= MAX_REALISTIC_DELTA_SEC) {
            bestByCatBrand[`${cat}::${brand}`] = hit;
          }
        }
      }
    }
  }

  if (fallbackBestMap && typeof fallbackBestMap === "object") {
    for (const [key, hit] of Object.entries(fallbackBestMap)) {
      const ms = Number(hit?.lapMs);
      const cat = key.split("::")[0] || "GT3";
      if (!hit || !hit.track || !isRealisticLapForTrack(cat, hit.track, ms)) continue;
      const targetTrack = selectedTrackByCat[cat] || activeTracksByCat[cat] || "";
      if (targetTrack && !trackMatches(hit.track, targetTrack)) continue;
      if (!bestByCatBrand[key] || ms < bestByCatBrand[key].lapMs) {
        bestByCatBrand[key] = {
          lapMs: ms,
          lapFormatted: cleanLapDisplay(hit.lapFormatted, ms),
          variant: hit.variant ? String(hit.variant) : "",
          track: formatTrackDisplay(hit.track),
        };
      }
    }
  }

  const fastestByCat: Record<string, BopBestLap> = {};
  for (const [key, hit] of Object.entries(bestByCatBrand)) {
    const cat = key.split("::")[0] || "GT3";
    if (!fastestByCat[cat] || hit.lapMs < fastestByCat[cat].lapMs) {
      fastestByCat[cat] = hit;
    }
  }

  return { bestByCatBrand, fastestByCat, selectedTrackByCat, tracksByCat };
}

export function computeBopScoreAndTier(diffSec: number): {
  bopScore: number;
  bopTier: "S" | "A" | "B" | "C";
} {
  if (diffSec <= 0.0005) return { bopScore: 99, bopTier: "S" };
  if (diffSec <= 0.25) return { bopScore: Math.round(98 - diffSec * 20), bopTier: "S" };
  if (diffSec <= 0.65) return { bopScore: Math.round(92 - (diffSec - 0.25) * 25), bopTier: "A" };
  if (diffSec <= 1.2) return { bopScore: Math.round(81 - (diffSec - 0.65) * 22), bopTier: "B" };
  return { bopScore: Math.max(45, Math.round(68 - (diffSec - 1.2) * 15)), bopTier: "C" };
}

export function formatDeltaSec(diffSec: number): { deltaText: string; isRef: boolean } {
  const isRef = diffSec <= 0.0005;
  return {
    isRef,
    deltaText: isRef ? "REF" : `+${diffSec.toFixed(3)}s`,
  };
}
