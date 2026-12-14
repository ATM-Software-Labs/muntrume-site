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
}

const PROTO_IN_GT3_RE = /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i;
const MAX_REALISTIC_DELTA_SEC = 8.0;

export function normalizeTrackKey(track: string | undefined | null): string {
  return String(track || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function formatTrackDisplay(track: string | undefined | null): string {
  const clean = String(track || "").trim();
  if (!clean) return "";
  return clean
    .split(/\s+/)
    .map((w) => {
      if (/^\(.*\)$/.test(w)) {
        const inner = w.slice(1, -1);
        return `(${inner.charAt(0).toUpperCase()}${inner.slice(1).toLowerCase()})`;
      }
      if (/^(gp|gt|f1|vir|ctmp|nec|imsa)$/i.test(w)) return w.toUpperCase();
      if (/^(de|del|des|du|la|le|les|di|of|and)$/i.test(w)) return w.toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");
}

export function extractLapTrack(lap: BopLapRecord): string {
  if (lap.track) return String(lap.track).trim();
  const m = String(lap.rawLower || "").match(/(?:\*\*track\*\*|track)\s*:\s*([^\n\r]+)/i);
  return m ? m[1].trim() : "";
}

export function trackMatches(lapTrack: string, targetTrack: string): boolean {
  const lt = normalizeTrackKey(lapTrack);
  const tt = normalizeTrackKey(targetTrack);
  if (!lt || !tt) return false;
  return lt === tt || lt.includes(tt) || tt.includes(lt);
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
  const map: Record<string, Map<string, { label: string; brands: Set<string> }>> = {};

  for (const l of Array.isArray(laps) ? laps : []) {
    const cat = normalizeLapCategory(l);
    const ms = Number(l.lapMs);
    if (!cat || !l.brand || !Number.isFinite(ms) || ms <= 0) continue;
    const rawTrack = extractLapTrack(l);
    const tKey = normalizeTrackKey(rawTrack);
    if (!tKey) continue;
    if (!map[cat]) map[cat] = new Map();
    const cur = map[cat].get(tKey) || { label: formatTrackDisplay(rawTrack), brands: new Set<string>() };
    cur.brands.add(String(l.brand));
    map[cat].set(tKey, cur);
  }

  const out: Record<string, BopTrackOption[]> = {};
  for (const [cat, trackMap] of Object.entries(map)) {
    const pref = preferredTracksByCat[cat] || "";
    const list: BopTrackOption[] = [...trackMap.entries()].map(([key, info]) => ({
      key,
      label: info.label,
      brandCount: info.brands.size,
    }));
    list.sort((a, b) => {
      const aPref = pref && trackMatches(a.key, pref) ? 1 : 0;
      const bPref = pref && trackMatches(b.key, pref) ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;
      if (a.brandCount !== b.brandCount) return b.brandCount - a.brandCount;
      return a.label.localeCompare(b.label, "es");
    });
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
    if (!cat || !l.brand || !Number.isFinite(ms) || ms <= 0) continue;
    if (!byCat[cat]) byCat[cat] = [];
    byCat[cat].push({ ...l, category: cat });
  }

  const tracksByCat = getAvailableTracksByCategory(laps, activeTracksByCat);
  const selectedTrackByCat: Record<string, string> = {};

  for (const [cat, catLaps] of Object.entries(byCat)) {
    const requestedTrack = activeTracksByCat[cat] || "";
    let pool = requestedTrack
      ? catLaps.filter((l) => trackMatches(extractLapTrack(l), requestedTrack))
      : [];

    let chosenLabel = requestedTrack ? formatTrackDisplay(requestedTrack) : "";

    // Never merge laps across different tracks: if requested track has no laps, pick the single best track with data.
    if (pool.length === 0) {
      const firstTrack = (tracksByCat[cat] || [])[0];
      if (firstTrack) {
        pool = catLaps.filter((l) => trackMatches(extractLapTrack(l), firstTrack.key));
        chosenLabel = firstTrack.label;
      }
    } else {
      const matchedOpt = (tracksByCat[cat] || []).find((t) => trackMatches(t.key, requestedTrack));
      if (matchedOpt) chosenLabel = matchedOpt.label;
    }

    if (chosenLabel) selectedTrackByCat[cat] = chosenLabel;

    // Collect fastest lap per brand within this single track
    const perBrand: Record<string, BopBestLap> = {};
    for (const l of pool) {
      const ms = Number(l.lapMs);
      const brand = String(l.brand);
      const track = extractLapTrack(l);
      if (!perBrand[brand] || ms < perBrand[brand].lapMs) {
        perBrand[brand] = {
          lapMs: ms,
          lapFormatted: String(l.lapFormatted || ""),
          variant: l.variant ? String(l.variant) : "",
          track: formatTrackDisplay(track),
        };
      }
    }

    // Anomaly guard: discard laps with unrealistic deltas (> 8s from the fastest valid lap on the same track)
    const brandEntries = Object.entries(perBrand);
    if (brandEntries.length > 0) {
      const sortedMs = brandEntries.map(([, v]) => v.lapMs).sort((a, b) => a - b);
      const refMs = sortedMs[0];
      for (const [brand, hit] of brandEntries) {
        const diffSec = (hit.lapMs - refMs) / 1000;
        if (diffSec <= MAX_REALISTIC_DELTA_SEC) {
          bestByCatBrand[`${cat}::${brand}`] = hit;
        }
      }
    }
  }

  if (fallbackBestMap && typeof fallbackBestMap === "object") {
    for (const [key, hit] of Object.entries(fallbackBestMap)) {
      if (!hit || !Number.isFinite(Number(hit.lapMs))) continue;
      const cat = key.split("::")[0] || "GT3";
      const targetTrack = selectedTrackByCat[cat] || activeTracksByCat[cat] || "";
      if (!hit.track || (targetTrack && !trackMatches(hit.track, targetTrack))) continue;
      if (!bestByCatBrand[key] || Number(hit.lapMs) < bestByCatBrand[key].lapMs) {
        bestByCatBrand[key] = {
          lapMs: Number(hit.lapMs),
          lapFormatted: String(hit.lapFormatted || ""),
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
