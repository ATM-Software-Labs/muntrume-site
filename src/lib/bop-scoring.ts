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

const PROTO_IN_GT3_RE = /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i;

export function normalizeTrackKey(track: string | undefined | null): string {
  return String(track || "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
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

export function selectBestLapsByCategoryBrand(
  laps: BopLapRecord[],
  activeTracksByCat: Record<string, string>,
  fallbackBestMap?: Record<string, BopBestLap>,
): {
  bestByCatBrand: Record<string, BopBestLap>;
  fastestByCat: Record<string, BopBestLap>;
} {
  const bestByCatBrand: Record<string, BopBestLap> = {};
  const byCat: Record<string, BopLapRecord[]> = {};

  for (const l of Array.isArray(laps) ? laps : []) {
    let cat = String(l.category || "GT3");
    const ms = Number(l.lapMs);
    if (!l.brand || !Number.isFinite(ms) || ms <= 0) continue;
    const rawCheck = `${l.model || ""} ${l.rawLower || ""}`;
    if (cat === "GT3" && PROTO_IN_GT3_RE.test(rawCheck)) {
      if (/\b(valkyrie|amr[-\s]*lmh)\b/i.test(rawCheck)) {
        cat = "GTP";
      } else {
        continue;
      }
    }
    if (!byCat[cat]) byCat[cat] = [];
    byCat[cat].push({ ...l, category: cat });
  }

  for (const [cat, catLaps] of Object.entries(byCat)) {
    const targetTrack = activeTracksByCat[cat] || "";
    const trackFiltered = targetTrack
      ? catLaps.filter((l) => trackMatches(extractLapTrack(l), targetTrack))
      : [];
    const pool = trackFiltered.length > 0 ? trackFiltered : cat === "GT3" ? [] : catLaps;

    for (const l of pool) {
      const ms = Number(l.lapMs);
      const key = `${cat}::${l.brand}`;
      const track = extractLapTrack(l);
      if (!bestByCatBrand[key] || ms < bestByCatBrand[key].lapMs) {
        bestByCatBrand[key] = {
          lapMs: ms,
          lapFormatted: String(l.lapFormatted || ""),
          variant: l.variant ? String(l.variant) : "",
          track,
        };
      }
    }
  }

  if (fallbackBestMap && typeof fallbackBestMap === "object") {
    for (const [key, hit] of Object.entries(fallbackBestMap)) {
      if (!hit || !Number.isFinite(Number(hit.lapMs))) continue;
      const cat = key.split("::")[0] || "GT3";
      const targetTrack = activeTracksByCat[cat] || "";
      if (targetTrack && hit.track && !trackMatches(hit.track, targetTrack)) continue;
      if (!bestByCatBrand[key] || Number(hit.lapMs) < bestByCatBrand[key].lapMs) {
        bestByCatBrand[key] = {
          lapMs: Number(hit.lapMs),
          lapFormatted: String(hit.lapFormatted || ""),
          variant: hit.variant ? String(hit.variant) : "",
          track: hit.track || "",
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

  return { bestByCatBrand, fastestByCat };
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
