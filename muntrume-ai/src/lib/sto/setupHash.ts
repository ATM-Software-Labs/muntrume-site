import { createHash } from "node:crypto";
import type { SetupParams } from "./types";

export const CANONICAL_VERSION = "mmt-setup-v1";

/**
 * Fixed-point (hundredths) encoding, rounding half away from zero.
 * Implemented identically in Rust: sign * floor(|v| * 100 + 0.5).
 */
export function toCenti(v: number): string {
  const n = Math.floor(Math.abs(v) * 100 + 0.5);
  if (n === 0) return "0";
  return (v < 0 ? "-" : "") + String(n);
}

/**
 * Canonical string: version line + "key=n:<centi>" / "key=s:<text>" lines sorted by key (byte order).
 * Only physical parameters live in SetupParams: car/track names, file names, driver names and timestamps
 * are kept in meta and never reach the hash, so the same setup saved by two drivers hashes the same.
 */
export function canonicalString(params: SetupParams): string {
  const keys = Object.keys(params).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const lines: string[] = [CANONICAL_VERSION];
  for (const k of keys) {
    const v = params[k];
    if (typeof v === "number") {
      if (Number.isFinite(v)) lines.push(k + "=n:" + toCenti(v));
    } else if (typeof v === "string") {
      lines.push(k + "=s:" + v);
    }
  }
  return lines.join("\n");
}

export function computeSetupHash(params: SetupParams): { setupHash: string; canonical: string } {
  const canonical = canonicalString(params);
  const setupHash = createHash("sha256").update(canonical, "utf8").digest("hex");
  return { setupHash, canonical };
}
