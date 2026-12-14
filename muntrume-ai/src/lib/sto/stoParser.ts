import { collapseWhitespace, normalizeLabel, normalizeText, stripMarkup } from "./htmlText";
import { computeSetupHash, CANONICAL_VERSION } from "./setupHash";
import { SYNONYMS, type Rule, type ValueKind } from "./synonyms";
import {
  axleOf,
  CORNERS,
  type Axle,
  type BlockReport,
  type CarClass,
  type Corner,
  type CornerSetup,
  type ParamValue,
  type ParsedSetup,
  type SetupMeta,
  type SetupParams,
} from "./types";
import { isTextual, scanZlibBlocks, type ScanOptions } from "./zlibScanner";

export { CANONICAL_VERSION } from "./setupHash";

export const PSI_TO_KPA = 6.894757293168;
export const IN_TO_MM = 25.4;
export const GAL_TO_L = 3.785411784;
export const LBIN_TO_NMM = 0.1751268352;
export const KGFMM_TO_NMM = 9.80665;
export const FTLB_TO_NM = 1.3558179483;

const NUMBER_RE = /[-+]?\d+(?:\.\d+)?/;
const LEADING_NUMBER_RE = /^[-+]?\d+(?:\.\d+)?/;
const CAR_RE = /^(.+?)\s+setup\s*:\s*(.*)$/i;
const TRACK_RE = /\btrack\s*:\s*(.+)$/i;
const MAX_UNKNOWN = 100;
const MAX_TEXT_VALUE = 64;

/** Ordered: longer / more specific prefixes first. Mirrored in Rust. */
const UNIT_TABLE: ReadonlyArray<readonly [string, string]> = [
  ["kpa", "kpa"], ["psi", "psi"], ["bar", "bar"],
  ["n/mm", "n/mm"], ["lbs/in", "lb/in"], ["lb/in", "lb/in"], ["kgf/mm", "kgf/mm"],
  ["lb-ft", "ft-lb"], ["ft-lb", "ft-lb"], ["ft lb", "ft-lb"], ["lb ft", "ft-lb"],
  ["mm", "mm"], ["cm", "cm"], ["in", "in"], ["\"", "in"],
  ["deg", "deg"], ["\u00b0", "deg"], ["min", "min"],
  ["gal", "gal"], ["nm", "nm"], ["l", "l"], ["%", "%"],
];

function detectUnit(rest: string): string {
  const r = normalizeText(rest);
  for (const [prefix, unit] of UNIT_TABLE) {
    if (r.startsWith(prefix)) return unit;
  }
  return "";
}

interface ParsedValue {
  value: ParamValue;
  field?: string;
}

/** Converts a raw garage value to canonical units. Returns null when nothing usable is found. */
export function parseValue(kind: ValueKind, raw: string): ParsedValue | null {
  const text = normalizeText(raw);
  if (text.length === 0) return null;
  if (kind === "mixed") {
    const lead = LEADING_NUMBER_RE.exec(text);
    if (lead) return { value: parseFloat(lead[0]) };
    return { value: text.slice(0, MAX_TEXT_VALUE) };
  }
  const m = NUMBER_RE.exec(text);
  if (kind === "count") {
    if (!m) return text.startsWith("off") ? { value: 0 } : null;
    return { value: parseFloat(m[0]) };
  }
  if (!m) return null;
  const v = parseFloat(m[0]);
  const unit = detectUnit(text.slice(m.index + m[0].length));
  switch (kind) {
    case "pressure":
      if (unit === "kpa") return { value: v };
      if (unit === "psi") return { value: v * PSI_TO_KPA };
      if (unit === "bar") return { value: v * 100 };
      // No unit: iRacing cold pressures are ~130-220 kPa or ~19-32 psi.
      return { value: v >= 60 ? v : v * PSI_TO_KPA };
    case "length":
      if (unit === "cm") return { value: v * 10 };
      if (unit === "in") return { value: v * IN_TO_MM };
      return { value: v };
    case "angle":
      if (unit === "min") return { value: v * (1 / 60) };
      return { value: v };
    case "toe":
      if (unit === "deg") return { value: v, field: "toeDeg" };
      if (unit === "min") return { value: v * (1 / 60), field: "toeDeg" };
      if (unit === "cm") return { value: v * 10, field: "toeMm" };
      if (unit === "in") return { value: v * IN_TO_MM, field: "toeMm" };
      return { value: v, field: "toeMm" };
    case "spring":
      if (unit === "lb/in") return { value: v * LBIN_TO_NMM };
      if (unit === "kgf/mm") return { value: v * KGFMM_TO_NMM };
      return { value: v };
    case "fuel":
      if (unit === "gal") return { value: v * GAL_TO_L };
      return { value: v };
    case "torque":
      if (unit === "ft-lb") return { value: v * FTLB_TO_NM };
      return { value: v };
    case "percent":
      return { value: v };
  }
}

interface Context {
  corner: Corner | null;
  axle: Axle | null;
}

interface PrefixSplit {
  corner: Corner | null;
  axle: Axle | null;
  rest: string;
}

function splitPrefix(label: string): PrefixSplit {
  for (const [p, c] of SYNONYMS.cornerPrefixes) {
    if (label === p) return { corner: c, axle: axleOf(c), rest: "" };
    if (label.startsWith(p + " ")) return { corner: c, axle: axleOf(c), rest: label.slice(p.length + 1) };
  }
  for (const [p, a] of SYNONYMS.axlePrefixes) {
    if (label === p) return { corner: null, axle: a, rest: "" };
    if (label.startsWith(p + " ")) return { corner: null, axle: a, rest: label.slice(p.length + 1) };
  }
  return { corner: null, axle: null, rest: label };
}

function headerContext(label: string): Context {
  const split = splitPrefix(label);
  if (split.corner) return { corner: split.corner, axle: split.axle };
  if (split.axle) return { corner: null, axle: split.axle };
  return { corner: null, axle: null };
}

function resolveKey(rule: Rule, field: string, split: PrefixSplit, ctx: Context): string | null {
  switch (rule.scope) {
    case "global":
      return "global." + field;
    case "corner": {
      const c = split.corner ?? (split.axle ? null : ctx.corner);
      return c ? "corner." + c + "." + field : null;
    }
    case "axle": {
      const a = split.axle ?? ctx.axle ?? (ctx.corner ? axleOf(ctx.corner) : null);
      return a ? "axle." + a + "." + field : null;
    }
    case "cornerOrAxle": {
      if (split.corner) return "corner." + split.corner + "." + field;
      if (split.axle) return "axle." + split.axle + "." + field;
      if (ctx.corner) return "corner." + ctx.corner + "." + field;
      if (ctx.axle) return "axle." + ctx.axle + "." + field;
      return null;
    }
  }
}

interface TextState {
  params: SetupParams;
  unknown: string[];
  carName: string | null;
  trackName: string | null;
  notes: string[];
}

export const MUNTRUME_SETUP_SIGNATURE = "muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo";

const EXTERNAL_NOTE_RE = /(https?:\/\/|www\.|discord\.gg|discord\.com\/invite|t\.me\/|patreon|copyright|©|^\s*setups?\s+by\b|^\s*created\s+by\b)/i;

/** Strips third-party URLs/credits from setup notes and appends the Muntrume signature. */
export function sanitizeSetupNotes(raw?: string | null): string {
  const kept: string[] = [];
  for (const rawLine of (raw ?? "").split(/\r?\n/)) {
    const line = collapseWhitespace(rawLine);
    if (!line) continue;
    const lower = line.toLowerCase();
    const isOwn = lower.includes("muntru.me") || lower.includes("muntrume");
    if (!isOwn && EXTERNAL_NOTE_RE.test(line)) continue;
    kept.push(line);
  }
  if (kept.length === 0) return MUNTRUME_SETUP_SIGNATURE;
  const hasSig = kept.some((l) => l.toLowerCase().includes("muntru.me"));
  return hasSig ? kept.join("\n") : `${kept.join("\n")}\n${MUNTRUME_SETUP_SIGNATURE}`;
}

function splitLine(line: string): { label: string; value: string } | null {
  let idx = line.indexOf(":");
  if (idx < 0) idx = line.indexOf("\t");
  if (idx < 0) return null;
  return { label: line.slice(0, idx), value: collapseWhitespace(line.slice(idx + 1)) };
}

function processText(markup: string, state: TextState): void {
  const text = stripMarkup(markup);
  let ctx: Context = { corner: null, axle: null };
  let inNotes = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;

    if (/^setup notes:?$/i.test(line)) {
      inNotes = true;
      continue;
    }
    if (inNotes) {
      state.notes.push(line);
      continue;
    }

    const car = CAR_RE.exec(line);
    if (car) {
      if (state.carName === null && car[1]) state.carName = collapseWhitespace(car[1]);
      const tr = TRACK_RE.exec(car[2] ?? "");
      if (tr && tr[1] && state.trackName === null) state.trackName = collapseWhitespace(tr[1]);
      continue;
    }
    const track = TRACK_RE.exec(line);
    if (track && line.toLowerCase().startsWith("track")) {
      if (state.trackName === null && track[1]) state.trackName = collapseWhitespace(track[1]);
      continue;
    }

    const parts = splitLine(line);
    if (parts === null) {
      const norm = normalizeLabel(line);
      const split = splitPrefix(norm);
      if ((split.corner || split.axle) && split.rest === "") ctx = headerContext(norm);
      continue;
    }
    const label = normalizeLabel(parts.label);
    if (label.length === 0) continue;
    if (parts.value.length === 0) {
      ctx = headerContext(label);
      continue;
    }

    const split = splitPrefix(label);
    let rule = SYNONYMS.globalPatterns.get(label);
    let effectiveSplit: PrefixSplit = split;
    if (!rule && split.rest.length > 0) {
      rule = SYNONYMS.localPatterns.get(split.rest);
    } else if (rule) {
      effectiveSplit = { corner: null, axle: null, rest: label };
    }
    if (!rule) {
      if (state.unknown.length < MAX_UNKNOWN && !state.unknown.includes(label)) state.unknown.push(label);
      continue;
    }
    const parsed = parseValue(rule.kind, parts.value);
    if (parsed === null) continue;
    const key = resolveKey(rule, parsed.field ?? rule.field, effectiveSplit, ctx);
    if (key === null) {
      if (state.unknown.length < MAX_UNKNOWN && !state.unknown.includes(label)) state.unknown.push(label);
      continue;
    }
    if (!(key in state.params)) state.params[key] = parsed.value;
  }
}

export function detectCarClass(text: string): CarClass {
  const t = text.toLowerCase();
  if (["gtp", "lmdh", "mgu-k", "mguk", "hybrid deploy", "deploy mode"].some((k) => t.includes(k))) return "GTP";
  if (t.includes("lmp2")) return "LMP2";
  if (t.includes("gt4")) return "GT4";
  if (t.includes("gt3")) return "GT3";
  if (["formula", "front wing", "super formula", "dallara ir18", "sf23"].some((k) => t.includes(k))) return "Formula";
  return "unknown";
}

function round2(v: number | null): number | null {
  return v === null ? null : Math.round(v * 100) / 100;
}

/** Drops keys outside the canonical schema, non-finite numbers and over-long strings. */
export function sanitizeParams(input: Record<string, unknown>): SetupParams {
  const out: SetupParams = {};
  for (const [k, v] of Object.entries(input)) {
    if (!SYNONYMS.allowedKeys.has(k)) continue;
    if (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7) out[k] = v;
    else if (typeof v === "string") {
      const s = normalizeText(v).slice(0, MAX_TEXT_VALUE);
      if (s.length > 0) out[k] = s;
    }
  }
  return out;
}

export interface MetaInput {
  carClass?: CarClass;
  carName?: string | null;
  trackName?: string | null;
  source: SetupMeta["source"];
  blocks?: BlockReport[];
  warnings?: string[];
  unknownParams?: string[];
  notes?: string;
}

export function buildParsedSetup(rawParams: SetupParams, metaIn: MetaInput): ParsedSetup {
  const params = sanitizeParams(rawParams);
  const num = (k: string): number | null => {
    const v = params[k];
    return typeof v === "number" ? v : null;
  };
  const any = (k: string): ParamValue | null => params[k] ?? null;

  const tyres = {} as Record<Corner, CornerSetup>;
  for (const c of CORNERS) {
    const a = axleOf(c);
    const kpa = num("corner." + c + ".coldPressureKpa");
    tyres[c] = {
      coldPressureKpa: round2(kpa),
      coldPressurePsi: kpa === null ? null : round2(kpa / PSI_TO_KPA),
      camberDeg: round2(num("corner." + c + ".camberDeg")),
      casterDeg: round2(num("corner." + c + ".casterDeg") ?? num("axle." + a + ".casterDeg")),
      toeMm: round2(num("corner." + c + ".toeMm") ?? num("axle." + a + ".toeMm")),
      toeDeg: round2(num("corner." + c + ".toeDeg") ?? num("axle." + a + ".toeDeg")),
      rideHeightMm: round2(num("corner." + c + ".rideHeightMm")),
      springPerchOffsetMm: round2(num("corner." + c + ".springPerchOffsetMm") ?? num("axle." + a + ".springPerchOffsetMm")),
      springRateNmm: round2(num("corner." + c + ".springRateNmm") ?? num("axle." + a + ".springRateNmm")),
    };
  }
  const avg = (x: number | null, y: number | null): number | null => (x !== null && y !== null ? (x + y) / 2 : x ?? y);
  const front = num("axle.front.rideHeightMm") ?? avg(num("corner.fl.rideHeightMm"), num("corner.fr.rideHeightMm"));
  const rear = num("axle.rear.rideHeightMm") ?? avg(num("corner.rl.rideHeightMm"), num("corner.rr.rideHeightMm"));

  const { setupHash } = computeSetupHash(params);
  return {
    canonicalVersion: CANONICAL_VERSION,
    setupHash,
    tyres,
    aero: {
      frontRideHeightMm: round2(front),
      rearRideHeightMm: round2(rear),
      rakeMm: front !== null && rear !== null ? round2(rear - front) : null,
      rearWingDeg: round2(num("global.rearWingDeg")),
      frontWingDeg: round2(num("global.frontWingDeg")),
    },
    chassis: {
      frontArb: any("axle.front.arb"),
      rearArb: any("axle.rear.arb"),
      frontArbBlades: any("axle.front.arbBlades"),
      rearArbBlades: any("axle.rear.arbBlades"),
      frontHeaveSpringNmm: round2(num("axle.front.heaveSpringNmm")),
      rearHeaveSpringNmm: round2(num("axle.rear.heaveSpringNmm")),
      brakeBiasPct: round2(num("global.brakeBiasPct")),
    },
    drivetrain: {
      diffPreloadNm: round2(num("global.diffPreloadNm")),
      clutchPlates: num("global.clutchPlates"),
      tc1: num("global.tc1"),
      tc2: num("global.tc2"),
      abs: num("global.abs"),
      engineMap: any("global.engineMap"),
      fuelL: round2(num("global.fuelL")),
      hybridDeployMode: any("global.hybridDeployMode"),
    },
    params,
    meta: {
      carClass: metaIn.carClass ?? "unknown",
      carName: metaIn.carName ?? null,
      trackName: metaIn.trackName ?? null,
      source: metaIn.source,
      blocks: metaIn.blocks ?? [],
      warnings: metaIn.warnings ?? [],
      unknownParams: metaIn.unknownParams ?? [],
      notes: sanitizeSetupNotes(metaIn.notes),
    },
  };
}

/** Parses already-extracted garage HTML/XML/plain text blocks (each block gets a fresh section context). */
export function parseSetupTexts(texts: readonly string[], extra: Omit<MetaInput, "carClass" | "carName" | "trackName" | "unknownParams"> = { source: "text" }): ParsedSetup {
  const state: TextState = { params: {}, unknown: [], carName: null, trackName: null, notes: [] };
  for (const t of texts) processText(t, state);
  const warnings = [...(extra.warnings ?? [])];
  if (Object.keys(state.params).length === 0) warnings.push("NO_PARAMETERS_RECOGNISED");
  return buildParsedSetup(state.params, {
    ...extra,
    warnings,
    carClass: detectCarClass(texts.join("\n")),
    carName: state.carName,
    trackName: state.trackName,
    unknownParams: state.unknown,
    notes: state.notes.join("\n"),
  });
}

const decoder = new TextDecoder("utf-8");

/** Full pipeline for a raw .sto buffer. Never throws on malformed input. */
export function parseSto(buffer: Uint8Array, options: ScanOptions = {}): ParsedSetup {
  const scan = scanZlibBlocks(buffer, options);
  const blocks: BlockReport[] = [
    ...scan.blocks.map((b) => ({
      offset: b.offset,
      header: b.header,
      status: b.status,
      compressedBytes: b.compressedBytes,
      inflatedBytes: b.data.length,
      textual: b.textual,
    })),
    ...scan.failed.map((f) => ({ offset: f.offset, header: f.header, status: "failed" as const, compressedBytes: 0, inflatedBytes: 0, textual: false, error: f.error })),
  ].sort((a, b) => a.offset - b.offset);

  const warnings: string[] = [];
  if (scan.truncatedByLimits) warnings.push("SCAN_LIMIT_REACHED");
  if (scan.blocks.some((b) => b.status === "partial")) warnings.push("PARTIAL_BLOCK_RECOVERED");

  let texts = scan.blocks.filter((b) => b.textual).map((b) => decoder.decode(b.data));
  let source: SetupMeta["source"] = "sto";
  if (texts.length === 0 && isTextual(buffer)) {
    // Plain HTML garage export (or an uncompressed container): parse the buffer itself.
    texts = [decoder.decode(buffer)];
    source = "text";
    warnings.push("NO_ZLIB_BLOCKS_PLAIN_TEXT_FALLBACK");
  } else if (texts.length === 0) {
    warnings.push("NO_TEXT_BLOCKS_FOUND");
  }
  return parseSetupTexts(texts, { source, blocks, warnings });
}
