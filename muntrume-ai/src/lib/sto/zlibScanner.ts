import { constants, inflateSync, type ZlibOptions } from "node:zlib";

/**
 * Binary scanner for iRacing .sto containers.
 *
 * The .sto layout is proprietary and undocumented, so this scanner does not rely on any
 * offset table: it walks the buffer byte by byte looking for zlib stream headers
 * (CMF=0x78 -> deflate / 32K window, FLG in {0x01, 0x5E, 0x9C, 0xDA}, FDICT=0 and
 * (CMF*256+FLG) % 31 == 0) and tries to inflate from there. Successfully inflated
 * streams are skipped over entirely so headers inside compressed data are ignored.
 *
 * Failure handling never throws:
 *  1. full inflate (stops at the end of the stream, trailing bytes are ignored);
 *  2. Z_SYNC_FLUSH inflate, which returns whatever was decoded from a truncated stream;
 *  3. corrupted stream: binary search for the longest prefix that still inflates
 *     (partial recovery), kept only if it looks like text.
 */

export interface ScanOptions {
  maxBlocks?: number;
  maxInflatedBytesPerBlock?: number;
  maxTotalInflatedBytes?: number;
  /** Partially recovered blocks shorter than this are discarded. */
  minPartialBytes?: number;
}

export interface InflatedBlock {
  offset: number;
  header: string;
  status: "ok" | "partial";
  compressedBytes: number;
  data: Uint8Array;
  textual: boolean;
}

export interface FailedBlock {
  offset: number;
  header: string;
  error: string;
}

export interface ScanResult {
  candidates: number;
  blocks: InflatedBlock[];
  failed: FailedBlock[];
  truncatedByLimits: boolean;
}

const DEFAULTS: Required<ScanOptions> = {
  maxBlocks: 256,
  maxInflatedBytesPerBlock: 8 * 1024 * 1024,
  maxTotalInflatedBytes: 32 * 1024 * 1024,
  minPartialBytes: 32,
};

const VALID_FLG = new Set<number>([0x01, 0x5e, 0x9c, 0xda]);

export function isZlibHeader(cmf: number, flg: number): boolean {
  return cmf === 0x78 && VALID_FLG.has(flg) && (cmf * 256 + flg) % 31 === 0 && (flg & 0x20) === 0;
}

/**
 * Heuristic: >= 85% of the bytes are printable ASCII, whitespace or part of a well-formed
 * UTF-8 multi-byte sequence. Random/binary data fails. Mirrored in Rust.
 */
export function isTextual(data: Uint8Array): boolean {
  if (data.length === 0) return false;
  let good = 0;
  let i = 0;
  const n = data.length;
  while (i < n) {
    const b = data[i] ?? 0;
    if ((b >= 0x20 && b <= 0x7e) || b === 0x09 || b === 0x0a || b === 0x0d) {
      good++;
      i++;
      continue;
    }
    const need = b >= 0xc2 && b <= 0xdf ? 1 : b >= 0xe0 && b <= 0xef ? 2 : b >= 0xf0 && b <= 0xf4 ? 3 : 0;
    let ok = need > 0 && i + need < n;
    if (ok) {
      for (let k = 1; k <= need; k++) {
        const c = data[i + k] ?? 0;
        if (c < 0x80 || c > 0xbf) {
          ok = false;
          break;
        }
      }
    }
    if (ok) {
      good += need + 1;
      i += need + 1;
    } else {
      i++;
    }
  }
  return good / n >= 0.85;
}

function hex2(n: number): string {
  return n.toString(16).toUpperCase().padStart(2, "0");
}

interface InflateInfoResult {
  buffer: Buffer;
  engine: { bytesWritten: number };
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message.slice(0, 160);
  return "unknown inflate error";
}

function tryFull(input: Uint8Array, maxOut: number): { data: Buffer; consumed: number } | { error: string } {
  try {
    const opts: ZlibOptions = { info: true, maxOutputLength: maxOut };
    const res = inflateSync(input, opts) as unknown as InflateInfoResult;
    return { data: res.buffer, consumed: res.engine.bytesWritten };
  } catch (e) {
    return { error: errorMessage(e) };
  }
}

function trySync(input: Uint8Array, maxOut: number): Buffer | null {
  try {
    return inflateSync(input, { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: maxOut });
  } catch {
    return null;
  }
}

/** Longest prefix [0, n) of the stream that inflates without a data error. */
function recoverPrefix(input: Uint8Array, maxOut: number): { data: Buffer; consumed: number } | null {
  let lo = 2;
  let hi = input.length;
  let best: { data: Buffer; consumed: number } | null = null;
  let iterations = 0;
  while (lo <= hi && iterations < 40) {
    iterations++;
    const mid = Math.floor((lo + hi) / 2);
    const out = trySync(input.subarray(0, mid), maxOut);
    if (out !== null) {
      if (best === null || out.length >= best.data.length) best = { data: out, consumed: mid };
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export function scanZlibBlocks(buffer: Uint8Array, options: ScanOptions = {}): ScanResult {
  const opts = { ...DEFAULTS, ...options };
  const result: ScanResult = { candidates: 0, blocks: [], failed: [], truncatedByLimits: false };
  let total = 0;
  let i = 0;
  while (i + 1 < buffer.length) {
    const cmf = buffer[i] ?? 0;
    const flg = buffer[i + 1] ?? 0;
    if (!isZlibHeader(cmf, flg)) {
      i++;
      continue;
    }
    if (result.blocks.length >= opts.maxBlocks || total >= opts.maxTotalInflatedBytes) {
      result.truncatedByLimits = true;
      break;
    }
    result.candidates++;
    const header = hex2(cmf) + " " + hex2(flg);
    const maxOut = Math.max(1, Math.min(opts.maxInflatedBytesPerBlock, opts.maxTotalInflatedBytes - total));
    const slice = buffer.subarray(i);

    const full = tryFull(slice, maxOut);
    if ("data" in full) {
      const data = new Uint8Array(full.data);
      result.blocks.push({ offset: i, header, status: "ok", compressedBytes: full.consumed, data, textual: isTextual(data) });
      total += data.length;
      i += Math.max(2, full.consumed);
      continue;
    }

    // Truncated stream (no data error, just missing the end): Z_SYNC_FLUSH returns what was decoded.
    const synced = trySync(slice, maxOut);
    if (synced !== null && synced.length >= opts.minPartialBytes && isTextual(synced)) {
      const data = new Uint8Array(synced);
      result.blocks.push({ offset: i, header, status: "partial", compressedBytes: slice.length, data, textual: true });
      total += data.length;
      i += slice.length;
      continue;
    }

    // Corrupted stream: recover the longest decodable prefix.
    const recovered = recoverPrefix(slice, maxOut);
    if (recovered !== null && recovered.data.length >= opts.minPartialBytes && isTextual(recovered.data)) {
      const data = new Uint8Array(recovered.data);
      result.blocks.push({ offset: i, header, status: "partial", compressedBytes: recovered.consumed, data, textual: true });
      total += data.length;
      i += Math.max(2, recovered.consumed);
      continue;
    }

    result.failed.push({ offset: i, header, error: full.error });
    i++;
  }
  return result;
}
