/**
 * Zero-Cost Project Import/Export (.mmtskin.json), Native Deflate URL Sharing (#design=...),
 * and 5-Slot LocalStorage Autosave Recovery for skins.muntru.me.
 * 100% client-side — zero D1 / R2 / Worker storage cost.
 */

import { cloneZones, createInitialDesign, getCarById } from "./catalog";
import { detectCarFromText } from "./car-autodetect";
import type {
  DecalLayer,
  FinishType,
  NumberPlateMode,
  PaletteConfig,
  PatternStyle,
  ResolutionMode,
  SkinDesignState,
  SpecConfig,
  SurfaceTexture,
  ZoneKey,
} from "./types";

export const MMTSKIN_FORMAT = "mmtskin-v1";
const AUTOSAVE_SLOTS_KEY = "mmt-skins-autosave-slots-v1";
const MAX_AUTOSAVE_SLOTS = 5;

export interface MmtSkinProjectFile {
  format: typeof MMTSKIN_FORMAT;
  version: 1;
  app: "skins.muntru.me";
  exportedAt: string;
  carId: string;
  carSlug: string;
  carName: string;
  layerOrder: string[];
  design: SkinDesignState;
}

export interface AutosaveSlotEntry {
  id: string;
  savedAt: string;
  carId: string;
  carName: string;
  designName: string;
  number: string;
  primary: string;
  secondary: string;
  accent: string;
  pattern: PatternStyle;
  fingerprint: string;
  state: SkinDesignState;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function compactDecalForStorage(d: DecalLayer, stripLargeDataUrls: boolean): DecalLayer | null {
  if (d.id.includes("-wireframe") && d.opacity <= 0.01) return null;
  if (stripLargeDataUrls && d.dataUrl && d.dataUrl.startsWith("data:") && d.dataUrl.length > 4096) {
    return null;
  }
  const copy: DecalLayer = {
    ...d,
    x: round4(d.x),
    y: round4(d.y),
    scale: round4(d.scale),
    rotation: Math.round(d.rotation * 10) / 10,
    opacity: round4(d.opacity),
  };
  return copy;
}

/**
 * Produces a clean, normalized SkinDesignState (~2–8 KB as JSON) ready for `.mmtskin.json`.
 */
export function buildCleanProjectObject(state: SkinDesignState, stripLargeDataUrls = false): MmtSkinProjectFile {
  const decals = state.decals
    .map((d) => compactDecalForStorage(d, stripLargeDataUrls))
    .filter((d): d is DecalLayer => Boolean(d));

  const car = getCarById(state.carId);
  const resolvedCarId = car?.id || state.carId;
  const cleanDesign: SkinDesignState = {
    ...state,
    carId: resolvedCarId,
    version: state.version || 2,
    decals,
    strokes: (state.strokes || []).map((st) => ({
      ...st,
      size: round4(st.size),
      points: st.points.map((pt) => ({ x: round4(pt.x), y: round4(pt.y) })),
    })),
    updatedAt: new Date().toISOString(),
  };

  return {
    format: MMTSKIN_FORMAT,
    version: 1,
    app: "skins.muntru.me",
    exportedAt: cleanDesign.updatedAt,
    carId: resolvedCarId,
    carSlug: resolvedCarId,
    carName: car?.name || resolvedCarId,
    layerOrder: decals.map((d) => d.id),
    design: cleanDesign,
  };
}

export function serializeMmtSkinJson(state: SkinDesignState): string {
  return JSON.stringify(buildCleanProjectObject(state, false), null, 2);
}

export function downloadMmtSkinProject(state: SkinDesignState): { filename: string; sizeKb: number } {
  const json = serializeMmtSkinJson(state);
  const bytes = new TextEncoder().encode(json);
  const sizeKb = Math.max(0.5, Math.round((bytes.byteLength / 1024) * 10) / 10);
  const slugBase = (state.name || state.carId || "muntrume")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 42);
  const filename = `${slugBase || state.carId}-${state.customNumber || "16"}.mmtskin.json`;
  const blob = new Blob([bytes], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { filename, sizeKb };
}

function normalizeRestoredDecal(raw: Partial<DecalLayer>, index: number): DecalLayer {
  const num = (v: unknown, fallback: number): number =>
    typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `restored-layer-${index}`,
    name: typeof raw.name === "string" && raw.name ? raw.name : `Layer ${index + 1}`,
    kind: raw.kind || "custom",
    ...(raw.assetId ? { assetId: raw.assetId } : {}),
    ...(raw.dataUrl ? { dataUrl: raw.dataUrl } : {}),
    ...(raw.text != null ? { text: String(raw.text) } : {}),
    ...(raw.shapeType ? { shapeType: raw.shapeType } : {}),
    ...(typeof raw.patchH === "number" && Number.isFinite(raw.patchH) ? { patchH: raw.patchH } : {}),
    color: typeof raw.color === "string" && raw.color ? raw.color : "#ffffff",
    x: num(raw.x, 0.5),
    y: num(raw.y, 0.5),
    scale: num(raw.scale, 1),
    rotation: num(raw.rotation, 0),
    opacity: Math.max(0, Math.min(1, num(raw.opacity, 1))),
    mirrorX: Boolean(raw.mirrorX),
    ...(raw.zoneHint ? { zoneHint: raw.zoneHint } : {}),
  };
}

function applyExactLayerOrder(decals: DecalLayer[], layerOrder?: unknown): DecalLayer[] {
  if (!Array.isArray(layerOrder) || layerOrder.length === 0) return decals;
  const byId = new Map<string, DecalLayer>();
  for (const d of decals) byId.set(d.id, d);
  const ordered: DecalLayer[] = [];
  const used = new Set<string>();
  for (const id of layerOrder) {
    if (typeof id !== "string" || used.has(id)) continue;
    const hit = byId.get(id);
    if (hit) {
      ordered.push(hit);
      used.add(id);
    }
  }
  for (const d of decals) {
    if (!used.has(d.id)) ordered.push(d);
  }
  return ordered;
}

/**
 * Parses `.mmtskin.json` (mmtskin-v1) as well as legacy `SkinDesignState` `.json` files.
 * Restores carId (auto-detecting aliases if needed), pattern, palette, spec, zones,
 * all layer properties (position, scale, rotation, color, opacity), and exact stack order.
 */
export function parseMmtSkinProject(rawJson: string): SkinDesignState {
  const parsed = JSON.parse(rawJson) as Partial<MmtSkinProjectFile> & Partial<SkinDesignState>;
  const candidate: Partial<SkinDesignState> =
    parsed.format === MMTSKIN_FORMAT && parsed.design ? parsed.design : parsed;

  if (!candidate || typeof candidate !== "object") {
    throw new Error("El archivo no es un proyecto .mmtskin.json válido de skins.muntru.me.");
  }

  const rawCarHint =
    candidate.carId ||
    parsed.carId ||
    parsed.carSlug ||
    parsed.carName ||
    candidate.name ||
    "";
  const detected = detectCarFromText(rawCarHint);
  const resolvedCarId = detected?.carId || candidate.carId || parsed.carSlug || "";

  if (!resolvedCarId || (!candidate.palette && !Array.isArray(candidate.decals))) {
    throw new Error("El archivo no es un proyecto .mmtskin.json válido de skins.muntru.me.");
  }

  const base = createInitialDesign(resolvedCarId);
  const car = getCarById(resolvedCarId);
  const restoredDecals = Array.isArray(candidate.decals)
    ? applyExactLayerOrder(
        candidate.decals.map((d, idx) => normalizeRestoredDecal(d, idx)),
        parsed.layerOrder,
      )
    : [];

  return {
    ...base,
    ...candidate,
    carId: car?.id || resolvedCarId,
    palette: { ...base.palette, ...(candidate.palette || {}) },
    spec: { ...base.spec, ...(candidate.spec || {}) },
    zones: candidate.zones ? candidate.zones : cloneZones(car.defaultZones),
    decals: restoredDecals,
    strokes: Array.isArray(candidate.strokes) ? candidate.strokes : [],
    updatedAt: new Date().toISOString(),
  };
}

// ============================================================================
// Compact URL Share Codec (#design=d_<deflate-base64url> or #design=u_<raw>)
// ============================================================================

interface CompactDecalWire {
  i: string;
  n: string;
  k: DecalLayer["kind"];
  a?: string;
  u?: string;
  t?: string;
  sh?: DecalLayer["shapeType"];
  ph?: number;
  c: string;
  x: number;
  y: number;
  s: number;
  r: number;
  o?: number;
  m?: 1;
  z?: ZoneKey;
}

interface CompactShareWireV1 {
  v: 1;
  c: string; // carId
  nm: string; // design name
  drv: string; // driverId
  dn: string; // customDriverName
  num: string; // customNumber
  cid: string; // customerId
  res: ResolutionMode;
  pat: PatternStyle;
  st?: SurfaceTexture;
  pal: [string, string, string, string, string, string];
  sp: [FinishType, number, number, number, 0 | 1];
  f: SkinDesignState["fontStyle"];
  nmode: NumberPlateMode;
  lv?: SkinDesignState["layerVisibility"];
  zo?: SkinDesignState["zoneOverrides"];
  d: CompactDecalWire[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const cs = new CompressionStream("deflate-raw");
    const writer = cs.writable.getWriter();
    void writer.write(input as unknown as BufferSource);
    void writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    void writer.write(input as unknown as BufferSource);
    void writer.close();
    const buf = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function encodeDesignToShareHash(state: SkinDesignState): Promise<string> {
  const wireDecals: CompactDecalWire[] = [];
  for (const d of state.decals) {
    // Skip hidden wireframes and large local base64 images so URL stays compact for Discord/WhatsApp
    if (d.id.includes("-wireframe") && d.opacity <= 0.01) continue;
    if (d.dataUrl && d.dataUrl.startsWith("data:") && d.dataUrl.length > 2048) continue;
    wireDecals.push({
      i: d.id,
      n: d.name,
      k: d.kind,
      ...(d.assetId ? { a: d.assetId } : {}),
      ...(d.dataUrl ? { u: d.dataUrl } : {}),
      ...(d.text ? { t: d.text } : {}),
      ...(d.shapeType ? { sh: d.shapeType } : {}),
      ...(typeof d.patchH === "number" ? { ph: round4(d.patchH) } : {}),
      c: d.color,
      x: round4(d.x),
      y: round4(d.y),
      s: round4(d.scale),
      r: Math.round(d.rotation * 10) / 10,
      ...(d.opacity < 0.999 ? { o: round4(d.opacity) } : {}),
      ...(d.mirrorX ? { m: 1 as const } : {}),
      ...(d.zoneHint ? { z: d.zoneHint } : {}),
    });
  }

  const wire: CompactShareWireV1 = {
    v: 1,
    c: state.carId,
    nm: state.name,
    drv: state.driverId,
    dn: state.customDriverName,
    num: state.customNumber,
    cid: state.customerId,
    res: state.resolution,
    pat: state.pattern,
    ...(state.surfaceTexture && state.surfaceTexture !== "none" ? { st: state.surfaceTexture } : {}),
    pal: [
      state.palette.primary,
      state.palette.secondary,
      state.palette.accent,
      state.palette.detail,
      state.palette.numberColor,
      state.palette.numberBg,
    ],
    sp: [
      state.spec.finish,
      Math.round(state.spec.metallic),
      Math.round(state.spec.roughness),
      Math.round(state.spec.clearcoat),
      state.spec.carbonAccent ? 1 : 0,
    ],
    f: state.fontStyle,
    nmode: state.numberMode || "sim-stamped",
    ...(state.layerVisibility ? { lv: state.layerVisibility } : {}),
    ...(state.zoneOverrides && Object.keys(state.zoneOverrides).length > 0 ? { zo: state.zoneOverrides } : {}),
    d: wireDecals,
  };

  const rawBytes = new TextEncoder().encode(JSON.stringify(wire));
  const compressed = await deflateBytes(rawBytes);
  if (compressed && compressed.byteLength < rawBytes.byteLength) {
    return `#design=d_${bytesToBase64Url(compressed)}`;
  }
  return `#design=u_${bytesToBase64Url(rawBytes)}`;
}

export async function buildShareableDesignUrl(state: SkinDesignState): Promise<string> {
  const hash = await encodeDesignToShareHash(state);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}${hash}`;
}

export async function decodeDesignFromHash(hashString: string): Promise<SkinDesignState | null> {
  const clean = (hashString || "").replace(/^#/, "");
  if (!clean.startsWith("design=")) return null;
  const token = clean.slice("design=".length).trim();
  if (!token) return null;

  try {
    let jsonBytes: Uint8Array | null = null;
    if (token.startsWith("d_")) {
      const compressed = base64UrlToBytes(token.slice(2));
      jsonBytes = await inflateBytes(compressed);
    } else if (token.startsWith("u_")) {
      jsonBytes = base64UrlToBytes(token.slice(2));
    } else {
      jsonBytes = base64UrlToBytes(token);
    }
    if (!jsonBytes) return null;
    const wire = JSON.parse(new TextDecoder().decode(jsonBytes)) as CompactShareWireV1;
    if (!wire || wire.v !== 1 || !wire.c || !Array.isArray(wire.pal)) return null;

    const base = createInitialDesign();
    const car = getCarById(wire.c);
    const palette: PaletteConfig = {
      primary: wire.pal[0] || base.palette.primary,
      secondary: wire.pal[1] || base.palette.secondary,
      accent: wire.pal[2] || base.palette.accent,
      detail: wire.pal[3] || base.palette.detail,
      numberColor: wire.pal[4] || base.palette.numberColor,
      numberBg: wire.pal[5] || base.palette.numberBg,
    };
    const spec: SpecConfig = {
      finish: wire.sp?.[0] || "satin",
      metallic: wire.sp?.[1] ?? 28,
      roughness: wire.sp?.[2] ?? 32,
      clearcoat: wire.sp?.[3] ?? 78,
      carbonAccent: Boolean(wire.sp?.[4]),
    };
    const decals: DecalLayer[] = (wire.d || []).map((w) => ({
      id: w.i,
      name: w.n,
      kind: w.k,
      assetId: w.a,
      dataUrl: w.u,
      text: w.t,
      shapeType: w.sh,
      patchH: w.ph,
      color: w.c,
      x: w.x,
      y: w.y,
      scale: w.s,
      rotation: w.r,
      opacity: w.o ?? 1,
      mirrorX: Boolean(w.m),
      zoneHint: w.z,
    }));

    return {
      ...base,
      name: wire.nm || `MMT · ${car.name} #${wire.num || "16"}`,
      carId: wire.c,
      driverId: wire.drv || "custom",
      customDriverName: wire.dn || "",
      customNumber: wire.num || "16",
      customerId: wire.cid || "994512",
      resolution: wire.res === 4096 ? 4096 : 2048,
      pattern: wire.pat || "solid-factory",
      surfaceTexture: wire.st || "none",
      palette,
      spec,
      fontStyle: wire.f || "racing-bold",
      showNumberOnCar: false,
      numberMode: wire.nmode || "sim-stamped",
      layerVisibility: wire.lv,
      zoneOverrides: wire.zo,
      zones: cloneZones(car.defaultZones),
      decals,
      strokes: [],
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

// ============================================================================
// 5-Slot LocalStorage Autosave History
// ============================================================================

export function computeStateFingerprint(s: SkinDesignState): string {
  const decalSig = s.decals
    .map((d) => `${d.id}:${d.assetId || d.text || ""}:${d.color}:${round4(d.x)}:${round4(d.y)}:${round4(d.scale)}:${Math.round(d.rotation)}`)
    .join("|");
  return [
    s.carId,
    s.pattern,
    s.surfaceTexture || "none",
    s.palette.primary,
    s.palette.secondary,
    s.palette.accent,
    s.palette.detail,
    s.spec.finish,
    s.spec.metallic,
    s.spec.roughness,
    s.spec.clearcoat,
    s.customNumber,
    s.customDriverName,
    s.numberMode || "sim-stamped",
    decalSig,
  ].join("~");
}

export function loadAutosaveSlots(): AutosaveSlotEntry[] {
  try {
    const raw = localStorage.getItem(AUTOSAVE_SLOTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as AutosaveSlotEntry[]) : [];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_AUTOSAVE_SLOTS) : [];
  } catch {
    return [];
  }
}

export function recordAutosaveSlot(state: SkinDesignState): AutosaveSlotEntry[] {
  const fp = computeStateFingerprint(state);
  const slots = loadAutosaveSlots();
  if (slots[0]?.fingerprint === fp) {
    return slots;
  }

  const car = getCarById(state.carId);
  const compactProject = buildCleanProjectObject(state, true);
  const nowIso = new Date().toISOString();
  const entry: AutosaveSlotEntry = {
    id: `auto-${Date.now()}`,
    savedAt: nowIso,
    carId: state.carId,
    carName: car.name,
    designName: state.name || car.name,
    number: state.customNumber || "16",
    primary: state.palette.primary,
    secondary: state.palette.secondary,
    accent: state.palette.accent,
    pattern: state.pattern,
    fingerprint: fp,
    state: compactProject.design,
  };

  // If the newest slot was saved < 5s ago on the same car, update it in place so slider drags don't flood all 5 slots
  const prevMs = slots[0] ? Date.parse(slots[0].savedAt) : 0;
  let updated: AutosaveSlotEntry[];
  if (slots[0] && slots[0].carId === state.carId && Date.now() - prevMs < 5000) {
    updated = [entry, ...slots.slice(1)];
  } else {
    const deduped = slots.filter((item) => item.fingerprint !== fp);
    updated = [entry, ...deduped].slice(0, MAX_AUTOSAVE_SLOTS);
  }

  try {
    localStorage.setItem(AUTOSAVE_SLOTS_KEY, JSON.stringify(updated));
  } catch {
    // Trim to 3 slots if localStorage quota is tight
    try {
      localStorage.setItem(AUTOSAVE_SLOTS_KEY, JSON.stringify(updated.slice(0, 3)));
    } catch {}
  }
  return updated;
}
