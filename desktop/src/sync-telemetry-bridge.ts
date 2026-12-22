/**
 * Typed bridge connecting desktop UI views to the shared sync path encoder
 * and IRSDK telemetry state machine (0 changes to protected mmt-redesign.ts).
 */

export interface EncodedSetupPath {
  ok: boolean;
  code: string | null;
  endpoint: string | null;
  recoverable: boolean;
}

export interface TelemetryStateResult {
  state: "idle" | "waiting_irsdk" | "ibt_loaded" | "mismatch_ref" | "error";
  compatible: boolean;
  showMetrics: boolean;
  mismatch?: { car: boolean; track: boolean };
}

export function encodeSetupApiPathSafe(baseUrl: string, relativePath: string): EncodedSetupPath {
  try {
    const u = new URL(String(baseUrl || "").trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      return { ok: false, code: "invalid_protocol", endpoint: null, recoverable: true };
    }
    const cleanRel = String(relativePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
    if (!cleanRel || cleanRel.includes("..")) {
      return { ok: false, code: "invalid_relative_path", endpoint: null, recoverable: true };
    }
    const encoded = cleanRel.split("/").filter(Boolean).map(encodeURIComponent).join("/");
    return {
      ok: true,
      code: null,
      endpoint: `${u.toString().replace(/\/+$/, "")}/${encoded}`,
      recoverable: false,
    };
  } catch {
    return { ok: false, code: "invalid_base_url", endpoint: null, recoverable: true };
  }
}

export function resolveTelemetryStateSafe(input: {
  irsdkConnected?: boolean;
  hasIbtSession?: boolean;
  hasError?: boolean;
  sessionCar?: string;
  sessionTrack?: string;
  refCar?: string;
  refTrack?: string;
}): TelemetryStateResult {
  if (input.hasError) {
    return { state: "error", compatible: false, showMetrics: false };
  }
  if (!input.hasIbtSession) {
    return {
      state: input.irsdkConnected ? "idle" : "waiting_irsdk",
      compatible: false,
      showMetrics: false,
    };
  }
  const norm = (s?: string) => String(s || "").trim().toLowerCase();
  const carMismatch = Boolean(norm(input.sessionCar) && norm(input.refCar) && norm(input.sessionCar) !== norm(input.refCar));
  const trackMismatch = Boolean(norm(input.sessionTrack) && norm(input.refTrack) && norm(input.sessionTrack) !== norm(input.refTrack));
  if (carMismatch || trackMismatch) {
    return {
      state: "mismatch_ref",
      compatible: false,
      showMetrics: true,
      mismatch: { car: carMismatch, track: trackMismatch },
    };
  }
  return { state: "ibt_loaded", compatible: true, showMetrics: true };
}

/**
 * Short debounce for Standings pit/status tags (PIT/OUT/TOW/DNF) so row width does not flicker.
 */
export function createPitTagDebouncer(holdMs = 1500) {
  const last = new Map<number, { tag: string; changedAtMs: number }>();
  return function stabilize(carIdx: number, nextTag: string, nowMs = Date.now()): string {
    const prev = last.get(carIdx);
    if (!prev) {
      last.set(carIdx, { tag: nextTag, changedAtMs: nowMs });
      return nextTag;
    }
    if (prev.tag === nextTag) return nextTag;
    if (nowMs - prev.changedAtMs < holdMs) return prev.tag;
    last.set(carIdx, { tag: nextTag, changedAtMs: nowMs });
    return nextTag;
  };
}
