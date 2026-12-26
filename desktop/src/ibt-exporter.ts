import { normalizeTelemetryByDistance, type TelemetryLapSample } from "./hotlap-studio";

export interface IbtExportResult {
  ok: true;
  hash: string;
  lapNumber: number;
  format: "json" | "ndjson";
  data: string;
  count: number;
  deduplicated?: boolean;
}

export interface IbtExportFallback {
  ok: false;
  fallback: "Ver en iRacing Replay";
  reason: string;
}

const exportedHashes = new Set<string>();

function computeSimpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Converts a telemetry lap (from live iRacing SDK or local .ibt file) into
 * distance-normalized (0..1) JSON or NDJSON, deduplicated by content hash + lap.
 * Safe to invoke whether the desktop app window is open or closed.
 */
export function exportIbtLap(params: {
  lapNumber: number;
  samples: TelemetryLapSample[];
  format?: "json" | "ndjson";
  steps?: number;
  trackId?: string | number;
  carId?: string | number;
  sourceKey?: string;
}): IbtExportResult | IbtExportFallback {
  const { lapNumber, samples, format = "ndjson", steps, trackId = "", carId = "", sourceKey = "" } = params;
  if (!Number.isFinite(lapNumber) || lapNumber <= 0) {
    return { ok: false, fallback: "Ver en iRacing Replay", reason: "invalid_lap" };
  }
  const normalized = normalizeTelemetryByDistance(samples, { format, steps });
  if (!normalized.ok) {
    return { ok: false, fallback: "Ver en iRacing Replay", reason: "no_valid_samples" };
  }
  const hash = computeSimpleHash(`${sourceKey}|${trackId}|${carId}|${lapNumber}|${normalized.data}`);
  if (exportedHashes.has(hash)) {
    return {
      ok: true,
      hash,
      lapNumber,
      format: normalized.format,
      data: normalized.data,
      count: normalized.count,
      deduplicated: true,
    };
  }
  exportedHashes.add(hash);
  return {
    ok: true,
    hash,
    lapNumber,
    format: normalized.format,
    data: normalized.data,
    count: normalized.count,
  };
}

export function resetIbtExportCache(): void {
  exportedHashes.clear();
}
