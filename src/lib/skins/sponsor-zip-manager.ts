/**
 * Muntrume Motorsport · Compact 3-Tab CAD Inspector, Hybrid UV-Zones Loader, Full Layer Stack,
 * Existing Skin Importer (.png/.tga/.zip) & Structured AI Livery Compiler/Migrator (skins.muntru.me).
 *
 * 100% local-first (IndexedDB / localStorage, zero backend uploads).
 * Strictly isolated from studio-app.ts, live.rs, and mmt-redesign.ts.
 */
import JSZip from "jszip";
import {
  STUDIO_BRAND_LOGOS,
  STUDIO_IMSA_CATALOG,
  STUDIO_MMT_BRAND_KIT,
  searchStudioMenu,
  type StudioTabId,
} from "../../studio/studioMenuRegistry";
import {
  DEFAULT_NUMBER_ZONES,
  SPONSOR_UV_SLOTS,
  analyzeAlphaAndMargin,
  autoFitSponsorLayer,
  buildSponsorCatalogFromEntries,
  classifyContrast,
  classifyProportion,
  classifySlotLuminanceToContrast,
  deduplicateSponsorAssets,
  evaluateSponsorLayerSafety,
  getSponsorSlotById,
  isTextOrWordmarkAsset,
  normalizeSponsorSlotId,
  resolveSponsorLayerBox,
  suggestSlotFromAsset,
} from "./sponsor-zip-core.mjs";
import {
  detectCarFromName,
  getStudioCarById,
  loadFavoriteCarIds,
  loadRecentCarIds,
  saveRecentCarId,
  toggleFavoriteCarId,
} from "../../studio/carsCatalog";
import {
  DISCIPLINE_META,
  DISCIPLINE_SAFE_ZONES,
  getIracingCarOrCustom,
  listCarsByDiscipline,
  popularityBadgeLabel,
  type IracingCarItem,
  type IracingDiscipline,
} from "../../studio/iracingCars";
import {
  buildFallbackCarUvZones,
  loadCarUvZones,
  mapStudioSlotToUvSlot,
  placeSponsorSafely,
  recommendLiveryhausVariant,
  type CarUvZonesManifest,
} from "../uvSafePlacer";
import {
  DEFAULT_PAINT_BASE,
  PAINT_BASE_LAYER_ID,
  StudioLayersStore,
  ensurePaintBaseLayer,
  getVisibleRenderLayers,
  type ImportedBaseMode,
  type PaintBaseConfig,
  type PaintBaseFinish,
  type StudioBlendMode,
  type StudioLayer,
} from "../../studio/layersStore";
import {
  clearStudioStateInIndexedDb,
  loadStudioStateFromIndexedDb,
  saveStudioStateToIndexedDb,
} from "../../studio/layersDb";
import { importExistingSkinFile } from "../../studio/skinImporter";
import type { LiveryCatalogEntry } from "../../studio/liveryAiCompiler";
import {
  compileLiveryPlanV2,
  parsePromptToLiveryPlanV2,
  type LiveryPlanV2,
} from "../../studio/liveryAiV2";
import {
  cloneTeamPresetToCar,
  loadTeamPresets,
  saveTeamPreset,
  type TeamLiveryPreset,
} from "../../studio/teamPresets";
import {
  autoFixAllLayers,
  buildTradingPaintsZip,
  validateTradingPaintsReadiness,
} from "../../studio/uvValidator";
import { inferBaseFinishFromLayers } from "../../studio/specMap";
import {
  compileLayoutPresetToLayers,
  drawParametricLayoutToCanvas,
  mergeLayoutBelowSponsors,
  type AccentTone,
  type LayoutPresetId,
} from "../../studio/layoutPresets";
import {
  generateSponsorAutoLayout,
  restoreTemplateAnchors,
  shuffleSponsorPositions,
  type SponsorDensityProfile,
} from "../../studio/sponsorAutoLayout";
import {
  evaluateTradingPaintsExportGate,
  generateLiveryPack,
  saveLiveryPackToIndexedDb,
  type GeneratedLiveryPack,
} from "../../studio/liveryPackGenerator";
import { autoPlaceDefaultSponsors } from "../../studio/autoSponsorPlacer";
import { indexLocalTemplateFiles, resolveCarUvZonesCascade } from "../../studio/uvResolver";
import { exportCanvasOffThread } from "../../worker/exportWorker";
import type { SkinDesignState } from "./types";

export interface SponsorAssetWarning {
  code: string;
  severity: "warning" | "error";
  message: string;
}

export interface SponsorZipAsset {
  id: string;
  name: string;
  group: string;
  groupLabel?: string;
  file: string;
  url: string;
  format: "svg" | "png";
  availableFormats?: string[];
  width: number;
  height: number;
  proportion: string;
  contrast: "dark-bg" | "light-bg" | "neutral";
  recommendedSlot: string;
  hasAlpha: boolean;
  edgeClipped?: boolean;
  minMarginPct?: number;
  warnings: SponsorAssetWarning[];
  source: "liveryhaus" | "mmt" | "imsa" | "brand";
}

export interface SponsorUvLayer {
  id: string;
  sponsor: string;
  source: "liveryhaus" | "mmt" | "imsa" | "brand";
  assetId: string;
  assetName: string;
  assetFile: string;
  src: string;
  slotId: string;
  assetWidth: number;
  assetHeight: number;
  scale: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  flipX: boolean;
  lockRatio: boolean;
  visible: boolean;
  showSafeGuide: boolean;
}

type CompactTabId = StudioTabId;
type AssetSourceId = "liveryhaus" | "mmt" | "imsa" | "brand";

const STORAGE_LAYERS_KEY = "mmt_skins_studio_layers_v3";
const STORAGE_VARIANTS_KEY = "mmt_skins_ai_variants_v1";
const LIVERYHAUS_MANIFEST_URL = "/assets/sponsors/liveryhaus/manifest.json";

const MMT_BRAND_ASSETS: SponsorZipAsset[] = STUDIO_MMT_BRAND_KIT.map((item) => ({
  id: item.id,
  name: item.name,
  group: item.group,
  file: item.file,
  url: item.url,
  format: item.format,
  width: item.width,
  height: item.height,
  proportion: item.proportion,
  contrast: item.contrast,
  recommendedSlot: item.recommendedSlot,
  hasAlpha: true,
  warnings: [],
  source: "mmt",
}));

function buildImsaLocalAssets(): SponsorZipAsset[] {
  return STUDIO_IMSA_CATALOG.map((item) => ({
    id: item.id,
    name: item.name,
    group: item.group,
    file: item.file,
    url: item.url,
    format: item.format,
    width: item.width,
    height: item.height,
    proportion: item.proportion,
    contrast: item.contrast,
    recommendedSlot: item.recommendedSlot,
    hasAlpha: true,
    warnings: [],
    source: "imsa",
  }));
}

function buildBrandAssets(activeCarLabel: string): SponsorZipAsset[] {
  const carLow = activeCarLabel.toLowerCase();
  const list: SponsorZipAsset[] = STUDIO_BRAND_LOGOS.map((b) => ({
    id: b.id,
    name: b.name,
    group: b.keywords.some((kw) => carLow.includes(kw)) ? "Coche activo" : "Fabricantes",
    file: b.file,
    url: b.url,
    format: "svg",
    width: 512,
    height: 256,
    proportion: "wordmark",
    contrast: b.contrast,
    recommendedSlot: "hood",
    hasAlpha: true,
    warnings: [],
    source: "brand",
  }));

  list.sort((a, b) => {
    const aMatch = a.group === "Coche activo" ? 0 : 1;
    const bMatch = b.group === "Coche activo" ? 0 : 1;
    if (aMatch !== bMatch) return aMatch - bMatch;
    return a.name.localeCompare(b.name);
  });
  return list;
}

const imageCache = new Map<string, HTMLImageElement>();
const tintCanvasCache = new Map<string, HTMLCanvasElement>();
const layersStore = new StudioLayersStore();
let activeCarZones: CarUvZonesManifest = buildFallbackCarUvZones("ferrari_296_gt3");
let showAllSafeGuides = true;
let onLayerSelectedFromCanvas: ((layerId: string) => void) | null = null;
let currentPaintBase: PaintBaseConfig = { ...DEFAULT_PAINT_BASE };
let currentImportedBaseMode: ImportedBaseMode = "paint_plus_decals";
let paintBaseTouched = false;
let suppressNativeColorSync = false;
let activeCarIdForPersistence = "porsche_911_cup_992_2";

function normalizeHexColor(raw: string, fallback: string): string {
  const clean = String(raw || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean
      .split("")
      .map((c) => c + c)
      .join("")
      .toLowerCase()}`;
  }
  return fallback;
}

export function getPaintBaseRenderState(): {
  active: boolean;
  paint: PaintBaseConfig;
  importedBaseMode: ImportedBaseMode;
} {
  return {
    active: paintBaseTouched,
    paint: { ...currentPaintBase },
    importedBaseMode: currentImportedBaseMode,
  };
}

function makeVectorTextDecalSvg(text: string, color = "#ffffff"): string {
  const safe = String(text || "MUNTRUME")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const fontSize = safe.length > 16 ? 76 : safe.length > 10 ? 96 : 122;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 220" width="1200" height="220">` +
    `<text x="600" y="150" text-anchor="middle" font-family="Arial Black,Impact,sans-serif" font-style="italic" font-weight="900" font-size="${fontSize}" letter-spacing="4" fill="${color}">${safe}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function mapCustomZoneChoiceToSlot(choice: string, fallbackSlot: string): string {
  if (choice === "hood") return "hood";
  if (choice === "sides") return "sides_lr";
  if (choice === "rearWing") return "rear_wing";
  if (choice === "frontBumper" || choice === "rearBumper") return "bumpers";
  if (choice === "roof") return "windshield";
  return fallbackSlot || "sides_lr";
}

function getTintedImageSource(img: HTMLImageElement, tintColor?: string | null): HTMLImageElement | HTMLCanvasElement {
  if (!tintColor || !/^#[0-9a-fA-F]{6}$/.test(tintColor)) return img;
  const key = `${img.src.slice(0, 120)}::${tintColor.toLowerCase()}`;
  const cached = tintCanvasCache.get(key);
  if (cached) return cached;
  const w = Math.max(16, Math.min(1024, img.naturalWidth || 512));
  const h = Math.max(16, Math.min(1024, img.naturalHeight || 256));
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const octx = off.getContext("2d");
  if (!octx) return img;
  octx.clearRect(0, 0, w, h);
  octx.drawImage(img, 0, 0, w, h);
  octx.globalCompositeOperation = "source-in";
  octx.fillStyle = tintColor;
  octx.fillRect(0, 0, w, h);
  if (tintCanvasCache.size > 48) tintCanvasCache.clear();
  tintCanvasCache.set(key, off);
  return off;
}

function mapSlotFromUvToCad(slot: string | null | undefined): string {
  if (!slot) return "sides_lr";
  if (slot === "side_l" || slot === "side_r" || slot === "left_side" || slot === "right_side" || slot === "sides_lr") {
    return "sides_lr";
  }
  if (slot === "wing" || slot === "rear_wing") return "rear_wing";
  if (slot === "bumper" || slot === "bumpers") return "bumpers";
  if (slot === "hood") return "hood";
  if (slot === "windshield") return "windshield";
  return normalizeSponsorSlotId(slot);
}

function toLegacySponsorLayer(l: StudioLayer): SponsorUvLayer {
  return {
    id: l.id,
    sponsor: l.sourceTag === "liveryhaus" ? "Liveryhaus" : (l.sourceTag || "MMT").toUpperCase(),
    source: l.sourceTag === "mmt" || l.sourceTag === "imsa" || l.sourceTag === "brand" ? l.sourceTag : "liveryhaus",
    assetId: l.id,
    assetName: l.name,
    assetFile: l.assetFile || l.name,
    src: l.src || "",
    slotId: mapSlotFromUvToCad(l.slot),
    assetWidth: l.assetWidth || 1024,
    assetHeight: l.assetHeight || 256,
    scale: l.transform.scaleX || 0.9,
    scaleY: l.transform.scaleY || l.transform.scaleX || 0.9,
    offsetX: l.transform.x || 0,
    offsetY: l.transform.y || 0,
    rotationDeg: l.transform.rotation || 0,
    flipX: Boolean(l.flipText ?? l.transform.mirrorX),
    lockRatio: Math.abs((l.transform.scaleX || 0.9) - (l.transform.scaleY || l.transform.scaleX || 0.9)) < 0.001,
    visible: l.visible,
    showSafeGuide: true,
  };
}

export function getActiveSponsorUvLayers(): SponsorUvLayer[] {
  return layersStore
    .getState()
    .present.filter((l) => l.kind === "sponsor" || l.kind === "decal")
    .map(toLegacySponsorLayer);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => reject(new Error("No se pudo decodificar la imagen."));
    img.src = src;
  });
}

async function inspectImageMetrics(src: string, filePath: string): Promise<{
  width: number;
  height: number;
  hasAlpha: boolean;
  edgeClipped: boolean;
  minMarginPct: number;
  contrast: "dark-bg" | "light-bg" | "neutral";
  proportion: string;
  warnings: SponsorAssetWarning[];
}> {
  const img = await loadImage(src);
  const natW = img.naturalWidth || 512;
  const natH = img.naturalHeight || 128;

  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const sw = Math.max(8, Math.round(natW * scale));
  const sh = Math.max(8, Math.round(natH * scale));

  const c = document.createElement("canvas");
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    return {
      width: natW,
      height: natH,
      hasAlpha: true,
      edgeClipped: false,
      minMarginPct: 15,
      contrast: classifyContrast(filePath) as "dark-bg" | "light-bg" | "neutral",
      proportion: classifyProportion(natW, natH),
      warnings: [],
    };
  }
  ctx.clearRect(0, 0, sw, sh);
  ctx.drawImage(img, 0, 0, sw, sh);
  const rgba = ctx.getImageData(0, 0, sw, sh).data;
  const analysis = analyzeAlphaAndMargin(rgba, sw, sh);
  const contrast = classifyContrast(filePath, analysis.meanLuminance) as "dark-bg" | "light-bg" | "neutral";
  const proportion = classifyProportion(natW, natH);

  return {
    width: natW,
    height: natH,
    hasAlpha: analysis.hasAlpha,
    edgeClipped: analysis.edgeClipped,
    minMarginPct: analysis.minMarginPct,
    contrast,
    proportion,
    warnings: analysis.warnings as SponsorAssetWarning[],
  };
}

function persistLayers(): void {
  const st = layersStore.getState();
  const serializable = st.present.filter((l) => !(l.src && l.src.startsWith("blob:")));
  try {
    localStorage.setItem(STORAGE_LAYERS_KEY, JSON.stringify(serializable));
  } catch {
    /* ignore storage quota */
  }
  void saveStudioStateToIndexedDb({
    carId: activeCarIdForPersistence,
    updatedAt: new Date().toISOString(),
    activeLayerId: st.selectedLayerId,
    paintBase: currentPaintBase,
    importedBaseMode: currentImportedBaseMode,
    layers: serializable,
  });
}

function restorePersistedLayers(): void {
  try {
    const raw = localStorage.getItem(STORAGE_LAYERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((x) => x && typeof x.id === "string" && typeof x.kind === "string");
        const withBase = ensurePaintBaseLayer(valid, currentPaintBase);
        const pb = withBase.find((l) => l.id === PAINT_BASE_LAYER_ID);
        if (pb?.paintConfig) {
          currentPaintBase = { ...DEFAULT_PAINT_BASE, ...pb.paintConfig };
        }
        layersStore.dispatch({ type: "INIT", layers: withBase, selectedLayerId: null });
        return;
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  layersStore.dispatch({ type: "INIT", layers: ensurePaintBaseLayer([], currentPaintBase), selectedLayerId: null });
}

function triggerStudioRedraw(): void {
  suppressNativeColorSync = true;
  try {
    const primaryColor = document.getElementById("skColorPrimary") as HTMLInputElement | null;
    if (primaryColor) {
      primaryColor.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    const anyRange = document.querySelector<HTMLInputElement>("#skStudioShell input[type='range']");
    if (anyRange) {
      anyRange.dispatchEvent(new Event("input", { bubbles: true }));
    }
  } finally {
    suppressNativeColorSync = false;
  }
}

function sampleSlotMeanLuminance(slotId: string): number | null {
  const canvas = document.getElementById("skUvCanvas") as HTMLCanvasElement | null;
  if (!canvas || canvas.width < 16 || canvas.height < 16) return null;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  const uvSlot = mapStudioSlotToUvSlot(slotId);
  const slotRect = activeCarZones.slots[uvSlot] || getSponsorSlotById(slotId).rect;
  const rx = Math.max(0, Math.floor(slotRect.x * canvas.width));
  const ry = Math.max(0, Math.floor(slotRect.y * canvas.height));
  const rw = Math.max(4, Math.min(canvas.width - rx, Math.floor(slotRect.w * canvas.width)));
  const rh = Math.max(4, Math.min(canvas.height - ry, Math.floor(slotRect.h * canvas.height)));

  try {
    const data = ctx.getImageData(rx, ry, rw, rh).data;
    const stepX = Math.max(1, Math.floor(rw / 12));
    const stepY = Math.max(1, Math.floor(rh / 12));
    let sum = 0;
    let count = 0;
    for (let y = 0; y < rh; y += stepY) {
      for (let x = 0; x < rw; x += stepX) {
        const idx = (y * rw + x) * 4;
        if (data[idx + 3] < 20) continue;
        sum += 0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2];
        count++;
      }
    }
    if (count === 0) return null;
    return Math.round(sum / count);
  } catch {
    return null;
  }
}

function drawTransformedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  px: { cx: number; cy: number; w: number; h: number },
  rotationDeg: number,
  flipX: boolean,
  opacity = 1,
  blendMode: StudioBlendMode = "source-over",
  tintColor?: string | null,
): void {
  const source = getTintedImageSource(img, tintColor);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.globalCompositeOperation = blendMode;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(px.cx, px.cy);
  if (rotationDeg) ctx.rotate((rotationDeg * Math.PI) / 180);
  if (flipX) ctx.scale(-1, 1);
  ctx.drawImage(source, -px.w / 2, -px.h / 2, px.w, px.h);
  ctx.restore();
}

function drawSelectedLayerSelectionBox(
  ctx: CanvasRenderingContext2D,
  norm: { x: number; y: number; w: number; h: number },
  size: number,
): void {
  const x = norm.x * size;
  const y = norm.y * size;
  const w = norm.w * size;
  const h = norm.h * size;
  const hs = Math.max(6, size * 0.0075);
  ctx.save();
  ctx.strokeStyle = "#00e699";
  ctx.lineWidth = Math.max(1.5, size * 0.0018);
  ctx.setLineDash([]);
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = "#00e699";
  const corners = [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx - hs / 2, cy - hs / 2, hs, hs);
  }
  ctx.restore();
}

function drawVectorStripeLayer(ctx: CanvasRenderingContext2D, layer: StudioLayer, size: number): void {
  if (drawParametricLayoutToCanvas(ctx, layer, size)) return;
  const st = layer.stripeConfig;
  if (!st) return;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
  ctx.globalCompositeOperation = layer.blendMode;
  ctx.translate(size * 0.5 + layer.transform.x * size, size * 0.5 + layer.transform.y * size);
  ctx.rotate(((layer.transform.rotation || st.angle || 0) * Math.PI) / 180);
  const bandH = Math.max(6, st.thickness * size * (layer.transform.scaleY || 1));
  const offsetY = (st.position - 0.5) * size * 0.45;
  ctx.fillStyle = st.color;
  if (st.type === "racing") {
    ctx.fillRect(-size, offsetY - bandH * 0.65, size * 2, bandH * 0.45);
    ctx.fillRect(-size, offsetY + bandH * 0.2, size * 2, bandH * 0.45);
  } else {
    ctx.fillRect(-size, offsetY - bandH * 0.5, size * 2, bandH);
    if (st.secondaryColor) {
      ctx.fillStyle = st.secondaryColor;
      ctx.fillRect(-size, offsetY + bandH * 0.56, size * 2, Math.max(3, bandH * 0.14));
    }
  }
  ctx.restore();
}

function drawSlotGuideRect(
  ctx: CanvasRenderingContext2D,
  slotBox: { x: number; y: number; w: number; h: number },
  safeBox: { x: number; y: number; w: number; h: number },
  size: number,
  level: "green" | "amber" | "red",
  isSelected: boolean,
  tagLabel?: string,
): void {
  const colorMain =
    level === "red"
      ? "rgba(239, 68, 68, 0.92)"
      : level === "amber"
        ? "rgba(245, 158, 11, 0.92)"
        : isSelected
          ? "rgba(16, 185, 129, 0.95)"
          : "rgba(16, 185, 129, 0.42)";
  const colorSafe =
    level === "red"
      ? "rgba(248, 113, 113, 0.72)"
      : level === "amber"
        ? "rgba(251, 191, 36, 0.8)"
        : "rgba(52, 211, 153, 0.52)";

  ctx.save();
  ctx.strokeStyle = colorMain;
  ctx.lineWidth = Math.max(1.5, size * (isSelected ? 0.0022 : 0.0012));
  ctx.setLineDash(isSelected ? [] : [Math.max(4, size * 0.004), Math.max(4, size * 0.004)]);
  ctx.strokeRect(slotBox.x * size, slotBox.y * size, slotBox.w * size, slotBox.h * size);

  ctx.strokeStyle = colorSafe;
  ctx.lineWidth = Math.max(1, size * 0.0011);
  ctx.setLineDash([Math.max(3, size * 0.003), Math.max(3, size * 0.003)]);
  ctx.strokeRect(safeBox.x * size, safeBox.y * size, safeBox.w * size, safeBox.h * size);

  if (tagLabel) {
    ctx.setLineDash([]);
    const fontSize = Math.max(10, Math.round(size * 0.0105));
    ctx.font = `700 ${fontSize}px ui-monospace, Consolas, monospace`;
    const tw = ctx.measureText(tagLabel).width + 10;
    const th = fontSize + 6;
    const tx = slotBox.x * size;
    const ty = Math.max(2, slotBox.y * size - th - 2);
    ctx.fillStyle =
      level === "red"
        ? "rgba(153, 27, 27, 0.92)"
        : level === "amber"
          ? "rgba(146, 64, 14, 0.92)"
          : "rgba(6, 78, 59, 0.9)";
    ctx.fillRect(tx, ty, tw, th);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(tagLabel, tx + 5, ty + fontSize + 1);
  }
  ctx.restore();
}

/**
 * Called by compositor.ts -> renderSkinToCanvas() for BOTH live 2D/3D rendering AND 2048/4096 PNG/TGA export.
 * Renders the full ordered StudioLayersStore stack (imported_base / ghost reference, AI stripes, and UV-safe sponsors).
 */
export async function renderSponsorZipLayersToContext(
  ctx: CanvasRenderingContext2D,
  _state: SkinDesignState,
  size: number,
  opts: { forExport?: boolean; for3dPreview?: boolean } = {},
): Promise<void> {
  const storeState = layersStore.getState();
  const visibleLayers = getVisibleRenderLayers(storeState);
  if (visibleLayers.length === 0) return;

  const numZones = activeCarZones.numberPlates.length > 0 ? activeCarZones.numberPlates : DEFAULT_NUMBER_ZONES;

  for (const layer of visibleLayers) {
    // Skip ghost reference layers during final export so tracing guides are never baked into Trading Paints TGA
    const isGhost = Boolean(layer.ghostReference) || (layer.sourceTag === "imported" && currentImportedBaseMode === "ghost_30");
    if (opts.forExport && isGhost) continue;

    if (layer.kind === "base") {
      // paint_base is rendered at the very bottom by compositor.ts so patterns, shading & decals always sit cleanly on top
      if (layer.id === PAINT_BASE_LAYER_ID || layer.sourceTag === "paint_base") {
        continue;
      }
      if (layer.src) {
        try {
          const img = await loadImage(layer.src);
          const effMode: ImportedBaseMode = layer.importedBaseMode || currentImportedBaseMode;
          const effBlend: StudioBlendMode =
            effMode === "paint_plus_decals" ? "multiply" : effMode === "ghost_30" ? "source-over" : layer.blendMode;
          const effAlpha = effMode === "ghost_30" ? 0.3 : layer.opacity;
          drawTransformedImage(
            ctx,
            img,
            {
              cx: size * 0.5 + layer.transform.x * size,
              cy: size * 0.5 + layer.transform.y * size,
              w: size * (layer.transform.scaleX || 1),
              h: size * (layer.transform.scaleY || 1),
            },
            layer.transform.rotation,
            false,
            effAlpha,
            effBlend,
          );
        } catch {
          /* ignore */
        }
      } else if (layer.fillColor && !paintBaseTouched) {
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        ctx.globalCompositeOperation = layer.blendMode;
        ctx.fillStyle = layer.fillColor;
        ctx.fillRect(0, 0, size, size);
        ctx.restore();
      }
      continue;
    }

    if (layer.kind === "stripe") {
      drawVectorStripeLayer(ctx, layer, size);
      continue;
    }

    if (!layer.src) continue;
    let img: HTMLImageElement;
    try {
      img = await loadImage(layer.src);
    } catch {
      continue;
    }

    const legacy = toLegacySponsorLayer(layer);
    const box = resolveSponsorLayerBox(legacy, size);
    const useSymmetry =
      typeof layer.mirrorSymmetry === "boolean"
        ? layer.mirrorSymmetry
        : layer.slot === "sides_lr" || !layer.slot;
    const flipPixelsX = Boolean(layer.flipText ?? layer.transform.mirrorX);
    const singleSideOnly = !useSymmetry && (layer.slot === "side_l" || layer.slot === "side_r");
    const drawPrimary = singleSideOnly ? layer.slot !== "side_r" : true;
    const drawPaired = Boolean(box.paired) && (useSymmetry || layer.slot === "side_r");
    const drawCenterSymCopy =
      !box.paired && useSymmetry && Math.abs(layer.transform.x || 0) > 0.005;

    if (drawPrimary) {
      drawTransformedImage(ctx, img, box.px, box.rotationDeg, flipPixelsX, layer.opacity, layer.blendMode, layer.tintColor);
    }
    if (drawPaired && box.paired) {
      drawTransformedImage(ctx, img, box.paired.px, box.rotationDeg, flipPixelsX, layer.opacity, layer.blendMode, layer.tintColor);
    }
    if (drawCenterSymCopy) {
      const symLegacy = { ...legacy, offsetX: -(legacy.offsetX || 0) };
      const symBox = resolveSponsorLayerBox(symLegacy, size);
      drawTransformedImage(ctx, img, symBox.px, -box.rotationDeg, flipPixelsX, layer.opacity, layer.blendMode, layer.tintColor);
    }

    const isSelected = layer.id === storeState.selectedLayerId;
    if (!opts.forExport && !opts.for3dPreview && isSelected) {
      if (drawPrimary) drawSelectedLayerSelectionBox(ctx, box.norm, size);
      if (drawPaired && box.paired) drawSelectedLayerSelectionBox(ctx, box.paired.norm, size);
    }

    if (!opts.forExport && !opts.for3dPreview && showAllSafeGuides) {
      const safety = evaluateSponsorLayerSafety(legacy, numZones);
      const level = safety.trafficLight.level as "green" | "amber" | "red";
      const tag = `${box.slot.label.toUpperCase()} · ${safety.trafficLight.label}${flipPixelsX ? " · FLIP X" : ""}`;
      if (drawPrimary) {
        drawSlotGuideRect(ctx, safety.slotBox, safety.safeBox, size, level, isSelected, tag);
      }
      if (drawPaired && safety.pairedSlotBox && safety.pairedSafeBox) {
        drawSlotGuideRect(
          ctx,
          safety.pairedSlotBox,
          safety.pairedSafeBox,
          size,
          level,
          isSelected,
          drawPrimary ? undefined : tag,
        );
      }
    }
  }

  // Soft-red translucent audit overlay for areas violating safe-zone >= 15%, numberPlates or mirrored wordmarks
  // Visible in both 2D UV and 3D preview (never baked into final PNG/TGA export!)
  if (!opts.forExport) {
    const validation = validateTradingPaintsReadiness(storeState.present, activeCarZones);
    if (validation.highlightZones.length > 0) {
      ctx.save();
      for (const hz of validation.highlightZones) {
        ctx.fillStyle = "rgba(239, 68, 68, 0.24)";
        ctx.strokeStyle = "rgba(239, 68, 68, 0.92)";
        ctx.lineWidth = Math.max(2, size * 0.0022);
        ctx.fillRect(hz.x * size, hz.y * size, hz.w * size, hz.h * size);
        ctx.strokeRect(hz.x * size, hz.y * size, hz.w * size, hz.h * size);
      }
      ctx.restore();
    }
  }
}

function hitTestLayerAtUv(u: number, v: number): { layer: StudioLayer; side: "primary" | "paired" } | null {
  const list = layersStore.getState().present;
  const hitRotatedBox = (
    norm: { cx: number; cy: number; drawW?: number; drawH?: number; w: number; h: number },
    rotDeg: number,
  ): boolean => {
    const rad = (-(rotDeg || 0) * Math.PI) / 180;
    const dx = u - norm.cx;
    const dy = v - norm.cy;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    const halfW = Math.max(0.025, (norm.drawW ?? norm.w) * 0.52);
    const halfH = Math.max(0.025, (norm.drawH ?? norm.h) * 0.52);
    return Math.abs(lx) <= halfW && Math.abs(ly) <= halfH;
  };

  for (let i = list.length - 1; i >= 0; i--) {
    const layer = list[i];
    if (!layer.visible || layer.kind === "base" || layer.kind === "stripe") continue;
    const legacy = toLegacySponsorLayer(layer);
    const box = resolveSponsorLayerBox(legacy, 1);
    const useSymmetry =
      typeof layer.mirrorSymmetry === "boolean"
        ? layer.mirrorSymmetry
        : layer.slot === "sides_lr" || !layer.slot;
    const singleSideOnly = !useSymmetry && (layer.slot === "side_l" || layer.slot === "side_r");
    const drawPrimary = singleSideOnly ? layer.slot !== "side_r" : true;
    const drawPaired = Boolean(box.paired) && (useSymmetry || layer.slot === "side_r");

    if (drawPrimary && hitRotatedBox(box.norm, box.rotationDeg)) {
      return { layer, side: "primary" };
    }
    if (drawPaired && box.paired && hitRotatedBox(box.paired.norm, box.rotationDeg)) {
      return { layer, side: "paired" };
    }
  }
  return null;
}

let initialized = false;

export function initSponsorZipManager(): void {
  if (initialized || typeof document === "undefined") return;
  const host = document.getElementById("skCompactInspector");
  if (!host) return;
  initialized = true;

  restorePersistedLayers();

  // Exact 3 Fixed Tabs (Minimalist Full Parity with Quick-Jump Sub-Chips)
  const tabBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-compact-tab]"));
  const tabPanels: Record<CompactTabId, HTMLElement | null> = {
    logos: document.getElementById("skCompactTab-logos"),
    layers: document.getElementById("skCompactTab-layers"),
    cars_export: document.getElementById("skCompactTab-cars_export"),
  };
  const jumpSubchips = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-jump-target]"));

  // Global Instant Search + Quick Actions Bar + Compact UV Status Badge
  const globalSearchInput = document.getElementById("skGlobalMenuSearch") as HTMLInputElement | null;
  const globalSearchPop = document.getElementById("skGlobalSearchResults");
  const quickUndoBtn = document.getElementById("skQuickUndoBtn") as HTMLButtonElement | null;
  const quickRedoBtn = document.getElementById("skQuickRedoBtn") as HTMLButtonElement | null;
  const quickRelocateBtn = document.getElementById("skAutoPlaceSelectedBtn") as HTMLButtonElement | null;
  const quickAutoFixUvBtn = document.getElementById("skQuickAutoFixUvBtn") as HTMLButtonElement | null;
  const topUvStatusBadge = document.getElementById("skTopUvStatusBadge");
  const showSafeGuidesChk = document.getElementById("skShowSafeGuidesChk") as HTMLInputElement | null;
  const activeCarQuickChip = document.getElementById("skActiveCarQuickChip");
  const jumpToCarsTabBtn = document.getElementById("skJumpToCarsTabBtn") as HTMLButtonElement | null;
  const safeMirrorLogoBtn = document.getElementById("skSafeMirrorLogoBtn") as HTMLButtonElement | null;
  const safeRotBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-safe-rot]"));
  const exportSpecQuickBtn = document.getElementById("skExportSpecQuickBtn") as HTMLButtonElement | null;
  const exportUvChecklist = document.getElementById("skExportUvChecklist");
  const layerLockRatioMap = new Map<string, boolean>();

  // Tab 1: Discipline tabs, subcategories, car selector, team presets, slots, asset sources & Chatbot v2
  const disciplineBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-car-discipline]"));
  const subcatHost = document.getElementById("skCarSubcatChips");
  const carSearchInput = document.getElementById("skCompactCarFilterInput") as HTMLInputElement | null;
  const rosterCountBadge = document.getElementById("skRosterCountBadge");
  const compactCarSelect = document.getElementById("skCompactCarSelect") as HTMLSelectElement | null;
  const carFavBtn = document.getElementById("skCompactCarFavBtn") as HTMLButtonElement | null;
  const carPopBadge = document.getElementById("skCarPopBadge");
  const carMapsBadge = document.getElementById("skCarMapsBadge");
  const regenManifestBtn = document.getElementById("skRegenManifestInfoBtn") as HTMLButtonElement | null;
  const missingKitBar = document.getElementById("skMissingLocalKitBar");
  const useGenericUvBtn = document.getElementById("skUseGenericUvBtn") as HTMLButtonElement | null;
  const teamPresetBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-team-preset]"));
  const cloneTeamPresetBtn = document.getElementById("skCloneTeamPresetBtn") as HTMLButtonElement | null;
  const nativeCarSelect = document.getElementById("skCarSelect") as HTMLSelectElement | null;
  const clearBadgesBtn = document.getElementById("skCompactClearBadgesBtn") as HTMLButtonElement | null;
  const slotsGrid = document.getElementById("skCompactSlotsGrid");
  const allowMultiChk = document.getElementById("skAllowMultiSlotChk") as HTMLInputElement | null;
  const sourceBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-asset-source]"));
  const liveryhausTools = document.getElementById("skLiveryhausFilterRow");
  const showAllFormatsChk = document.getElementById("skShowAllFormatsChk") as HTMLInputElement | null;
  const contrastFilter = document.getElementById("skSponsorZipContrast") as HTMLSelectElement | null;
  const familyFilter = document.getElementById("skSponsorZipFamily") as HTMLSelectElement | null;
  const searchInput = document.getElementById("skSponsorZipSearch") as HTMLInputElement | null;
  const luminanceHint = document.getElementById("skSlotLuminanceHint");
  const assetGrid = document.getElementById("skSponsorZipAssetGrid");
  const slotStatusEl = document.getElementById("skCompactSlotStatus");

  // Auto-layout, parametric base layout, default auto-placer & finishes
  const densityProfileBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-density-profile]"));
  const shuffleSponsorsBtn = document.getElementById("skShuffleSponsorsBtn") as HTMLButtonElement | null;
  const restoreAnchorsBtn = document.getElementById("skRestoreAnchorsBtn") as HTMLButtonElement | null;
  const autoPlaceToggleChk = document.getElementById("skAutoPlaceOnCarChangeChk") as HTMLInputElement | null;
  const quickFinishBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-quick-finish]"));
  const autoFixOverlapsBtn = document.getElementById("skAutoFixOverlapsBtn") as HTMLButtonElement | null;
  const layerAutoFixNotice = document.getElementById("skLayerAutoFixNotice");
  const localKitsFolderInput = document.getElementById("skLocalKitsFolderInput") as HTMLInputElement | null;
  const localKitsBadge = document.getElementById("skLocalKitsBadge");
  const generatePack3Btn = document.getElementById("skGeneratePack3Btn") as HTMLButtonElement | null;
  const packVariantsGrid = document.getElementById("skPackVariantsGrid");
  const layoutPresetBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-layout-preset]"));
  const layoutAngleRange = document.getElementById("skLayoutAngleRange") as HTMLInputElement | null;
  const layoutThicknessRange = document.getElementById("skLayoutThicknessRange") as HTMLInputElement | null;
  const layoutContrastRange = document.getElementById("skLayoutContrastRange") as HTMLInputElement | null;
  const layoutFinishSel = document.getElementById("skLayoutFinishSelect") as HTMLSelectElement | null;
  const layoutAccentSel = document.getElementById("skLayoutAccentSelect") as HTMLSelectElement | null;

  let activeLayoutPreset: LayoutPresetId = "split_aero";
  let shuffleStep = 0;
  let autoPlaceOnCarChange = autoPlaceToggleChk ? autoPlaceToggleChk.checked : true;
  let activeQuickFinish: "matte" | "satin" | "gloss" | "metallic" = "satin";

  // Chatbot v2 controls (compact <details> inside Tab 1)
  const aiPromptInput = document.getElementById("skCompactAiPrompt") as HTMLTextAreaElement | null;
  const aiGenerateBtn = document.getElementById("skCompactAiGenBtn") as HTMLButtonElement | null;
  const aiSummaryEl = document.getElementById("skCompactAiSummary");
  const aiActionsRow = document.getElementById("skCompactAiActions");
  const aiApplyTopBtn = document.getElementById("skAiApplyTopBtn") as HTMLButtonElement | null;
  const aiReplaceGenBtn = document.getElementById("skAiReplaceGenBtn") as HTMLButtonElement | null;
  const aiMigrateCarBtn = document.getElementById("skAiDarkerBtn") as HTMLButtonElement | null;
  const aiDupVariantBtn = document.getElementById("skAiDupVariantBtn") as HTMLButtonElement | null;

  // Tab 2: Capa activa + compact layer stack
  const activeLayerHost = document.getElementById("skCompactActiveLayerHost");

  // Tab 3: Exportar + pre-export validator + Trading Paints ZIP + Avanzado
  const exportResSel = document.getElementById("skSponsorExportRes") as HTMLSelectElement | null;
  const exportPngBtn = document.getElementById("skSponsorExportPngBtn") as HTMLButtonElement | null;
  const exportTgaBtn = document.getElementById("skSponsorExportTgaBtn") as HTMLButtonElement | null;
  const includeSpecChk = document.getElementById("skIncludeSpecMapChk") as HTMLInputElement | null;
  const exportTpZipBtn = document.getElementById("skExportTradingPaintsZipBtn") as HTMLButtonElement | null;
  const preExportBar = document.getElementById("skPreExportAuditBar");
  const autoFixLogBox = document.getElementById("skAutoFixLogBox");
  const exportStatusEl = document.getElementById("skCompactExportStatus");
  const importSkinInput = document.getElementById("skImportEditableSkinInput") as HTMLInputElement | null;
  const importGhostChk = document.getElementById("skImportGhostRefChk") as HTMLInputElement | null;
  const importSkinStatus = document.getElementById("skImportEditableSkinStatus");
  const fileInput = document.getElementById("skSponsorZipInput") as HTMLInputElement | null;
  const loadLiveryhausBtn = document.getElementById("skLoadLiveryhausPackBtn") as HTMLButtonElement | null;
  const zipStatusEl = document.getElementById("skSponsorZipStatus");
  const clearLocalDataProxyBtn = document.getElementById("skExportClearLocalDataBtn") as HTMLButtonElement | null;

  let activeDiscipline: IracingDiscipline = "sports_car";
  let activeSubcategory = "all";
  let activeCarId = "porsche_911_cup_992_2";
  let recentCars = loadRecentCarIds();
  let favoriteCars = loadFavoriteCarIds();
  let activeSlotId = "sides_lr";
  let activeSource: AssetSourceId = "liveryhaus";
  let allowMultipleInSlot = false;
  let showAllFormats = false;
  let wordmarkMirrorOverride = false;
  let liveryhausAssets: SponsorZipAsset[] = [];
  let lastAiPlanV2: LiveryPlanV2 | null = null;
  let lastActivePreset: TeamLiveryPreset = loadTeamPresets()[0];
  let rosterData: {
    byDiscipline?: Record<string, { ready: number; total: number }>;
    cars?: Array<{ carId: string; displayName: string; discipline: IracingDiscipline; subcategory: string; popularity: 1 | 2 | 3; dynamicNumbers: boolean }>;
  } | null = null;
  const imsaAssets = buildImsaLocalAssets();
  const activeObjectUrls: string[] = [];

  const setTab = (rawTab: CompactTabId | "slots" | "layer" | "brand_slots" | "layer_uv" | "cars_local" | "export") => {
    const tab: CompactTabId =
      rawTab === "slots" || rawTab === "brand_slots"
        ? "logos"
        : rawTab === "layer" || rawTab === "layer_uv"
          ? "layers"
          : rawTab === "cars_local" || rawTab === "export"
            ? "cars_export"
            : rawTab;
    for (const btn of tabBtns) {
      const isMatch = btn.dataset.compactTab === tab;
      btn.classList.toggle("is-active", isMatch);
      btn.setAttribute("aria-selected", isMatch ? "true" : "false");
    }
    (Object.keys(tabPanels) as CompactTabId[]).forEach((k) => {
      tabPanels[k]?.classList.toggle("sk-hidden", k !== tab);
    });
    if (tab === "layers") renderActiveLayerTab();
    if (tab === "cars_export") renderPreExportAudit();
  };

  const syncTopUvStatusBadge = () => {
    if (!topUvStatusBadge) return;
    const found = activeCarZones.mapCompleteness?.found ?? 0;
    const total = activeCarZones.mapCompleteness?.total ?? 6;
    const report = validateTradingPaintsReadiness(layersStore.getState().present, activeCarZones);
    const isOk = report.ok && found >= total;
    const stateLabel = report.ok ? (found < total ? "Fallback OK" : "OK") : "Aviso";
    topUvStatusBadge.textContent = `${found}/${total} mapas · ${stateLabel}`;
    topUvStatusBadge.classList.toggle("is-ok", report.ok);
    topUvStatusBadge.classList.toggle("is-warn", !report.ok);
    topUvStatusBadge.title = isOk
      ? `${activeCarZones.displayName}: ${found}/${total} mapas UV · Trading Paints OK`
      : `${activeCarZones.displayName}: ${found}/${total} mapas · ${report.summary}`;
  };

  const setSlotStatus = (msg: string, isError = false) => {
    if (!slotStatusEl) return;
    slotStatusEl.textContent = msg;
    slotStatusEl.style.color = isError ? "#fca5a5" : "#94a3b8";
  };

  const setZipStatus = (msg: string, isError = false) => {
    if (!zipStatusEl) return;
    zipStatusEl.textContent = msg;
    zipStatusEl.style.color = isError ? "#fca5a5" : "#94a3b8";
  };

  const revokeObjectUrls = () => {
    while (activeObjectUrls.length) {
      const u = activeObjectUrls.pop();
      if (u) URL.revokeObjectURL(u);
    }
  };

  const getActiveCarLabel = (): string => getStudioCarById(activeCarId).displayName;

  const updateCarHeaderMetadata = (zones: CarUvZonesManifest, badgeOverride?: string, isPartialOverride?: boolean) => {
    activeCarZones = zones;
    const carMeta = getIracingCarOrCustom(zones.carId);
    if (activeCarQuickChip) {
      activeCarQuickChip.textContent = zones.displayName || carMeta.displayName;
    }
    if (carPopBadge) {
      const popLbl = popularityBadgeLabel(carMeta.popularity);
      carPopBadge.textContent = popLbl;
      carPopBadge.classList.toggle("is-top", carMeta.popularity === 1);
    }
    if (carFavBtn) {
      const isFav = favoriteCars.includes(zones.carId);
      carFavBtn.classList.toggle("is-active", isFav);
      carFavBtn.textContent = isFav ? "Fav ON" : "Fav";
    }
    if (carMapsBadge) {
      const found = zones.mapCompleteness?.found ?? 0;
      const total = zones.mapCompleteness?.total ?? 6;
      const isPartial = typeof isPartialOverride === "boolean" ? isPartialOverride : found < total;
      carMapsBadge.textContent = badgeOverride || (isPartial ? "Parcial (fallback OK)" : `OK · ${found}/${total} mapas`);
      carMapsBadge.classList.toggle("is-ok", !isPartial);
    }
    if (missingKitBar) {
      const missingLocal = !zones.availableAssets?.uvGuide || !zones.availableAssets?.decal;
      missingKitBar.classList.toggle("sk-hidden", !missingLocal);
    }
    syncTopUvStatusBadge();
    renderPreExportAudit();
  };

  const renderSubcategoryChips = () => {
    if (!subcatHost) return;
    const meta = DISCIPLINE_META.find((d) => d.id === activeDiscipline) || DISCIPLINE_META[0];
    const items = ["all", ...meta.subcategories];
    subcatHost.innerHTML = items
      .map((sub) => {
        const label = sub === "all" ? "Todos" : sub.replace("_", " ");
        const cls = activeSubcategory === sub ? " is-active" : "";
        return `<button type="button" class="sk-cad-chip${cls}" data-car-class="${sub}">${label}</button>`;
      })
      .join("");
    subcatHost.querySelectorAll<HTMLButtonElement>("[data-car-class]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeSubcategory = btn.dataset.carClass || "all";
        renderSubcategoryChips();
        renderCarSelectorOptions();
      });
    });
    if (rosterCountBadge && rosterData?.byDiscipline?.[activeDiscipline]) {
      const st = rosterData.byDiscipline[activeDiscipline];
      rosterCountBadge.textContent = `${st.ready}/${st.total} listos`;
    }
  };

  const selectStudioCar = async (carId: string, syncNative = true) => {
    const car = getIracingCarOrCustom(carId);
    activeCarId = car.carId;
    activeCarIdForPersistence = car.carId;
    if (car.discipline !== activeDiscipline) {
      activeDiscipline = car.discipline;
      activeSubcategory = "all";
      disciplineBtns.forEach((b) => {
        const on = b.dataset.carDiscipline === activeDiscipline;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      renderSubcategoryChips();
      renderCarSelectorOptions();
    }
    recentCars = saveRecentCarId(car.carId);

    if (compactCarSelect && compactCarSelect.value !== car.carId) {
      if (!Array.from(compactCarSelect.options).some((o) => o.value === car.carId)) {
        const opt = document.createElement("option");
        opt.value = car.carId;
        opt.textContent = `[${popularityBadgeLabel(car.popularity)}] ${car.displayName}`;
        compactCarSelect.appendChild(opt);
      }
      compactCarSelect.value = car.carId;
    }

    if (syncNative && nativeCarSelect) {
      const matchOpt = Array.from(nativeCarSelect.options).find(
        (o) => detectCarFromName(o.value).carId === car.carId || detectCarFromName(o.textContent || "").carId === car.carId,
      );
      if (matchOpt && nativeCarSelect.value !== matchOpt.value) {
        nativeCarSelect.value = matchOpt.value;
        nativeCarSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    const resolved = await resolveCarUvZonesCascade(car.carId);
    const zones = resolved.zones;
    // Apply discipline-adapted number plates when zones come from class-fallback
    const discSafe = DISCIPLINE_SAFE_ZONES[car.discipline];
    if (zones.source === "class-fallback" && discSafe) {
      zones.numberPlates = discSafe.numberPlates.map((p) => ({ ...p }));
    }
    updateCarHeaderMetadata(zones, resolved.badgeText, resolved.isPartial);
    if (autoPlaceOnCarChange) {
      const placed = autoPlaceDefaultSponsors(car.carId, zones, MMT_BRAND_ASSETS, liveryhausAssets, {
        existingLayers: layersStore.getState().present,
        multiLayer: allowMultipleInSlot,
      });
      layersStore.dispatch({ type: "INIT", layers: ensurePaintBaseLayer(placed.layers, currentPaintBase) });
      persistLayers();
      setSlotStatus(placed.summary);
    } else {
      layersStore.dispatch({ type: "INIT", layers: ensurePaintBaseLayer(layersStore.getState().present, currentPaintBase) });
    }
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    if (activeSource === "brand") renderAssetGrid();
    setTimeout(() => applySlotAutoContrast(activeSlotId, false), 140);
    triggerStudioRedraw();
  };

  const renderCarSelectorOptions = () => {
    if (!compactCarSelect) return;
    const extraRosterCars: IracingCarItem[] = (rosterData?.cars || []).map((rc) => ({
      carId: rc.carId,
      displayName: rc.displayName,
      brand: rc.displayName.split(" ")[0] || "Custom",
      discipline: rc.discipline,
      subcategory: rc.subcategory as IracingCarItem["subcategory"],
      popularity: rc.popularity,
      aliases: [rc.carId],
      dynamicNumbers: rc.dynamicNumbers,
      defaultResolution: 2048,
    }));
    const list = listCarsByDiscipline(activeDiscipline, {
      subcategory: activeSubcategory,
      query: carSearchInput?.value || "",
      extraCars: extraRosterCars,
    });

    compactCarSelect.innerHTML = "";
    const addGroup = (label: string, items: IracingCarItem[]) => {
      if (items.length === 0) return;
      const og = document.createElement("optgroup");
      og.label = label;
      for (const car of items) {
        const opt = document.createElement("option");
        opt.value = car.carId;
        const pop = popularityBadgeLabel(car.popularity);
        const favMark = favoriteCars.includes(car.carId) ? "★ " : "";
        opt.textContent = `${favMark}[${pop}] ${car.displayName}`;
        og.appendChild(opt);
      }
      compactCarSelect.appendChild(og);
    };

    const PRIORITY_CAR_ORDER = ["porsche_911_cup_992_2", "ferrari_296_gt3"];
    const priorityRank = (id: string) => {
      const idx = PRIORITY_CAR_ORDER.indexOf(id);
      return idx >= 0 ? idx : 99;
    };
    const pinned = list
      .filter((c) => PRIORITY_CAR_ORDER.includes(c.carId) || favoriteCars.includes(c.carId) || recentCars.includes(c.carId))
      .sort((a, b) => priorityRank(a.carId) - priorityRank(b.carId));
    const rest = list.filter((c) => !pinned.includes(c));
    addGroup("Prioritarios / Favoritos", pinned);
    addGroup("Por popularidad", rest);

    if (list.some((c) => c.carId === activeCarId)) {
      compactCarSelect.value = activeCarId;
    } else if (list.length > 0) {
      compactCarSelect.value = list[0].carId;
    }
  };

  // Sync when native #skCarSelect changes from left sidebar
  if (nativeCarSelect) {
    nativeCarSelect.addEventListener("change", () => {
      const detected = detectCarFromName(nativeCarSelect.value || nativeCarSelect.options[nativeCarSelect.selectedIndex]?.textContent || "");
      if (detected.carId !== activeCarId) {
        void selectStudioCar(detected.carId, false);
      }
    });
  }

  const applySlotAutoContrast = (slotId: string, silent = false) => {
    const meanLum = sampleSlotMeanLuminance(slotId);
    const recommended = classifySlotLuminanceToContrast(meanLum);
    const slotLabel = getSponsorSlotById(slotId).label;
    if (contrastFilter && (recommended === "dark-bg" || recommended === "light-bg")) {
      contrastFilter.value = recommended;
    }
    if (luminanceHint) {
      if (meanLum === null) {
        luminanceHint.textContent = `${slotLabel} · Contraste automático listo`;
      } else {
        const bgText = recommended === "dark-bg" ? "Para fondo oscuro (white/cream)" : "Para fondo claro (ink/ocean blue)";
        luminanceHint.textContent = `UV ${slotLabel} (L=${meanLum}) · ${bgText}`;
      }
    }
    if (!silent) renderAssetGrid();
  };

  const renderSlotsGrid = () => {
    if (!slotsGrid) return;
    const layers = layersStore.getState().present.filter((l) => l.kind === "sponsor" || l.kind === "decal");
    slotsGrid.innerHTML = "";
    for (const slot of SPONSOR_UV_SLOTS) {
      const slotLayers = layers.filter((l) => mapSlotFromUvToCad(l.slot) === slot.id);
      const occupied = slotLayers.length > 0;
      const topLayer = slotLayers[slotLayers.length - 1];
      const isActive = activeSlotId === slot.id;

      const card = document.createElement("div");
      card.className = `sk-cad-slot${isActive ? " is-active" : ""}${occupied ? " is-occupied" : ""}`;
      card.dataset.slotId = slot.id;

      const mainBtn = document.createElement("button");
      mainBtn.type = "button";
      mainBtn.className = "sk-cad-slot__btn";
      mainBtn.setAttribute("aria-pressed", isActive ? "true" : "false");

      const stateText = occupied
        ? slotLayers.length > 1
          ? `Ocupado (${slotLayers.length})`
          : "Ocupado"
        : "Vacío";
      const subText = occupied ? topLayer.name : "Sin insignia";

      const slotLabel = DISCIPLINE_SAFE_ZONES[activeDiscipline]?.slotLabels[slot.id] || slot.label;
      mainBtn.innerHTML = `
        <span class="sk-cad-slot__top">
          <strong>${slotLabel}</strong>
          <span class="sk-cad-dot ${occupied ? "is-busy" : "is-free"}">${stateText}</span>
        </span>
        <span class="sk-cad-slot__sub">${subText}</span>
      `;

      mainBtn.addEventListener("click", () => {
        activeSlotId = slot.id;
        if (occupied) {
          layersStore.dispatch({ type: "SELECT_LAYER", id: topLayer.id });
        }
        renderSlotsGrid();
        applySlotAutoContrast(slot.id, false);
        renderActiveLayerTab();
        triggerStudioRedraw();
      });

      card.appendChild(mainBtn);

      if (occupied) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "sk-cad-slot__edit";
        editBtn.title = `Editar capa en ${slot.label}`;
        editBtn.textContent = "Editar";
        editBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          activeSlotId = slot.id;
          layersStore.dispatch({ type: "SELECT_LAYER", id: topLayer.id });
          renderSlotsGrid();
          setTab("layer");
          triggerStudioRedraw();
        });
        card.appendChild(editBtn);
      }

      slotsGrid.appendChild(card);
    }
  };

  const getActiveSourceAssets = (): SponsorZipAsset[] => {
    if (activeSource === "mmt") return MMT_BRAND_ASSETS;
    if (activeSource === "imsa") return imsaAssets;
    if (activeSource === "brand") return buildBrandAssets(getActiveCarLabel());
    const deduped = deduplicateSponsorAssets(liveryhausAssets, { showAllFormats }) as SponsorZipAsset[];
    const lum = sampleSlotMeanLuminance(activeSlotId);
    if (lum !== null) {
      return recommendLiveryhausVariant(deduped, lum / 255).recommended;
    }
    return deduped;
  };

  const syncFamilyFilterOptions = (assets: SponsorZipAsset[]) => {
    if (!familyFilter) return;
    const prev = familyFilter.value || "all";
    const families = Array.from(new Set(assets.map((a) => a.groupLabel || a.group).filter(Boolean)));
    familyFilter.innerHTML = `<option value="all">Familia: Todas (${assets.length})</option>`;
    for (const fam of families) {
      const count = assets.filter((a) => (a.groupLabel || a.group) === fam).length;
      const opt = document.createElement("option");
      opt.value = fam;
      opt.textContent = `${fam} (${count})`;
      familyFilter.appendChild(opt);
    }
    familyFilter.value = families.includes(prev) ? prev : "all";
  };

  const placeAssetInActiveSlot = async (asset: SponsorZipAsset) => {
    let w = asset.width;
    let h = asset.height;
    let warnings = asset.warnings || [];

    if (w <= 0 || h <= 0 || (asset.source === "liveryhaus" && typeof asset.minMarginPct !== "number")) {
      try {
        const metrics = await inspectImageMetrics(asset.url, asset.file);
        w = metrics.width;
        h = metrics.height;
        asset.width = w;
        asset.height = h;
        asset.hasAlpha = metrics.hasAlpha;
        asset.edgeClipped = metrics.edgeClipped;
        asset.minMarginPct = metrics.minMarginPct;
        asset.warnings = metrics.warnings;
        warnings = metrics.warnings;
      } catch {
        w = asset.width || 1024;
        h = asset.height || 256;
      }
    }

    const slot = getSponsorSlotById(activeSlotId);
    const uvSlot = mapStudioSlotToUvSlot(slot.id);
    const lum = sampleSlotMeanLuminance(slot.id);
    const placement = placeSponsorSafely(
      activeCarZones,
      uvSlot,
      {
        id: asset.id,
        name: asset.name,
        file: asset.file,
        width: w,
        height: h,
        proportion: asset.proportion,
        requestedScale: 0.9,
        requestedMirrorX: false,
      },
      lum === null ? 0.15 : lum / 255,
    );

    // Also align through autoFitSponsorLayer so CAD 5-slot overlay & uvSafePlacer stay 100% green OK
    const fitted = autoFitSponsorLayer(
      {
        slotId: slot.id,
        assetWidth: w,
        assetHeight: h,
        scale: placement.scale,
        scaleY: placement.scale,
        offsetX: 0,
        offsetY: slot.defaultOffsetY || 0,
        rotationDeg: 0,
        lockRatio: true,
      },
      activeCarZones.numberPlates.length > 0 ? activeCarZones.numberPlates : DEFAULT_NUMBER_ZONES,
    );

    const layer: StudioLayer = {
      id: `sp-layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: asset.name,
      kind: "sponsor",
      slot: slot.id,
      blendMode: "source-over",
      opacity: 1,
      transform: {
        x: fitted.offsetX,
        y: fitted.offsetY,
        scaleX: fitted.scale,
        scaleY: fitted.scale,
        rotation: 0,
        mirrorX: false,
      },
      visible: true,
      locked: false,
      src: asset.url,
      assetWidth: w,
      assetHeight: h,
      assetFile: asset.file,
      sourceTag: asset.source,
    };

    layersStore.dispatch({
      type: "ADD_LAYER",
      layer,
      replaceSlot: !allowMultipleInSlot,
      insertAboveImportedBase: true,
    });

    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();

    const modeMsg = allowMultipleInSlot ? "Añadido" : "Aplicado";
    if (warnings.length > 0) {
      setSlotStatus(`${modeMsg} en ${slot.label} · Aviso: ${warnings[0].message}`);
    } else {
      setSlotStatus(`${modeMsg} en ${slot.label} (${asset.name}) · Safe-zone OK.`);
    }
  };

  const renderAssetGrid = () => {
    if (!assetGrid) return;
    const rawList = getActiveSourceAssets();

    if (liveryhausTools) {
      liveryhausTools.classList.toggle("sk-hidden", activeSource !== "liveryhaus");
    }
    syncFamilyFilterOptions(rawList);

    const cf = contrastFilter?.value || "all";
    const fam = familyFilter?.value || "all";
    const q = (searchInput?.value || "").trim().toLowerCase();

    const applyFilter = (ignoreContrast: boolean) =>
      rawList.filter((a) => {
        if (!ignoreContrast && cf !== "all" && a.contrast !== "neutral" && a.contrast !== cf) return false;
        const aFam = a.groupLabel || a.group;
        if (fam !== "all" && aFam !== fam) return false;
        if (q && !a.name.toLowerCase().includes(q) && !aFam.toLowerCase().includes(q)) return false;
        return true;
      });

    let filtered = applyFilter(false);
    if (filtered.length === 0 && cf !== "all") filtered = applyFilter(true);

    assetGrid.innerHTML = "";
    if (filtered.length === 0) {
      assetGrid.innerHTML = `<div class="sk-cad-empty-inline">Sin logos en este filtro.</div>`;
      return;
    }

    const grouped = new Map<string, SponsorZipAsset[]>();
    for (const item of filtered.slice(0, 120)) {
      const key = item.groupLabel || item.group || "General";
      const arr = grouped.get(key) || [];
      arr.push(item);
      grouped.set(key, arr);
    }

    for (const [groupName, items] of grouped.entries()) {
      const head = document.createElement("div");
      head.className = "sk-cad-group-head";
      head.innerHTML = `<span>${groupName}</span><span>${items.length}</span>`;
      assetGrid.appendChild(head);

      for (const asset of items) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "sk-cad-asset";
        card.dataset.assetId = asset.id;
        card.title = `${asset.name} (${asset.format.toUpperCase()})`;

        const thumbBg = asset.contrast === "light-bg" ? "#f8fafc" : "#090d12";
        const fmtTag =
          showAllFormats || !asset.availableFormats || asset.availableFormats.length <= 1
            ? asset.format.toUpperCase()
            : "SVG/PNG";

        card.innerHTML = `
          <span class="sk-cad-asset__thumb" style="background:${thumbBg};">
            <img src="${asset.url}" alt="${asset.name}" loading="lazy" />
          </span>
          <span class="sk-cad-asset__name">${asset.name}</span>
          <span class="sk-cad-asset__meta">${fmtTag}</span>
        `;

        card.addEventListener("click", () => {
          void placeAssetInActiveSlot(asset);
        });
        assetGrid.appendChild(card);
      }
    }
  };

  const renderActiveLayerTab = () => {
    if (!activeLayerHost) return;
    const storeState = layersStore.getState();
    const layer = storeState.present.find((l) => l.id === storeState.selectedLayerId) || null;

    if (!layer) {
      activeLayerHost.innerHTML = `<div class="sk-cad-empty" id="skCompactLayerEmpty">Selecciona una capa en el mapa UV o en Marca y Slots</div>`;
      return;
    }

    const numZones = activeCarZones.numberPlates.length > 0 ? activeCarZones.numberPlates : DEFAULT_NUMBER_ZONES;
    const isSponsorLayer = layer.kind === "sponsor" || layer.kind === "decal";
    const legacy = toLegacySponsorLayer(layer);
    const safety = isSponsorLayer
      ? evaluateSponsorLayerSafety(legacy, numZones)
      : { trafficLight: { level: "green", label: "OK", detail: "Capa base / gráfica lista" } };
    const tl = safety.trafficLight;
    const isWordmark = isSponsorLayer && isTextOrWordmarkAsset(layer.name, layer.assetFile || "");

    const slotOptions = SPONSOR_UV_SLOTS.map(
      (s) => `<option value="${s.id}" ${mapSlotFromUvToCad(layer.slot) === s.id ? "selected" : ""}>${s.label}</option>`,
    ).join("");

    const rotButtons = [0, -90, 90, 180]
      .map((deg) => {
        const label = deg === 90 ? "+90°" : `${deg}°`;
        const isCurrent = Math.round(layer.transform.rotation || 0) === deg;
        return `<button type="button" class="sk-cad-rot-btn${isCurrent ? " is-active" : ""}" data-layer-rot="${deg}">${label}</button>`;
      })
      .join("");

    const mirrorWarnHtml = isWordmark
      ? `<div class="sk-cad-mirror-warn${layer.transform.mirrorX ? " is-danger" : ""}" id="skMirrorWordmarkWarn">${
          layer.transform.mirrorX
            ? "Aviso: esta capa es texto/wordmark y está espejada en X (puede verse invertida o ilegible)."
            : "Texto/wordmark detectado (MUNTRUME / liveryhaus): mantén Espejar X desactivado para lectura correcta."
        }</div>`
      : "";

    const blendOptions: Array<{ v: StudioBlendMode; l: string }> = [
      { v: "source-over", l: "Normal" },
      { v: "multiply", l: "Multiply" },
      { v: "screen", l: "Screen" },
      { v: "overlay", l: "Overlay" },
      { v: "soft-light", l: "Soft Light" },
    ];
    const blendHtml = blendOptions
      .map((b) => `<option value="${b.v}" ${layer.blendMode === b.v ? "selected" : ""}>${b.l}</option>`)
      .join("");

    const ghostControlHtml =
      layer.kind === "base" && layer.sourceTag === "imported"
        ? `<label class="sk-cad-check" style="margin-top:2px;">
            <input type="checkbox" id="skLayerGhostChk" ${layer.ghostReference ? "checked" : ""} />
            <span>Usar como referencia fantasma (opacidad baja debajo)</span>
          </label>`
        : "";

    // Compact drag-and-drop layer stack list (topmost rendered first with explicit zIndex)
    const stackItemsHtml = [...storeState.present]
      .reverse()
      .map((item, revIdx) => {
        const realIdx = storeState.present.length - 1 - revIdx;
        const activeCls = item.id === storeState.selectedLayerId ? " is-active" : "";
        const soloCls = item.id === storeState.soloLayerId ? " is-solo" : "";
        const isPaintBase = item.id === PAINT_BASE_LAYER_ID || item.sourceTag === "paint_base";
        const metaLabel = isPaintBase
          ? `Z${realIdx} · ${currentPaintBase.primary} · ${currentPaintBase.finish}`
          : `Z${realIdx} · ${item.kind}${item.ghostReference ? " · fantasma 30%" : item.tintColor ? ` · tint ${item.tintColor}` : ""}`;
        return `
          <div class="sk-cad-stack-item${activeCls}${soloCls}" draggable="${isPaintBase ? "false" : "true"}" data-stack-idx="${realIdx}" data-stack-id="${item.id}">
            <button type="button" class="sk-cad-stack-sel" data-stack-select="${item.id}">
              <strong>${item.name}</strong>
              <span>${metaLabel}</span>
            </button>
            <div class="sk-cad-stack-ops">
              ${
                isPaintBase
                  ? `<button type="button" data-stack-act="paint" data-id="${item.id}" title="Editar colores de paint_base">Color</button>`
                  : `<button type="button" data-stack-act="up" data-id="${item.id}" title="Subir">↑</button>
                     <button type="button" data-stack-act="down" data-id="${item.id}" title="Bajar">↓</button>
                     <button type="button" data-stack-act="dup" data-id="${item.id}" title="Duplicar">Dup</button>
                     <button type="button" data-stack-act="solo" data-id="${item.id}" class="${item.id === storeState.soloLayerId ? "is-on" : ""}" title="Aislar capa (Solo)">Solo</button>
                     <button type="button" data-stack-act="del" data-id="${item.id}" title="Borrar capa">Borrar</button>`
              }
            </div>
          </div>
        `;
      })
      .join("");

    const isRatioLocked = layerLockRatioMap.has(layer.id)
      ? Boolean(layerLockRatioMap.get(layer.id))
      : Math.abs((layer.transform.scaleX || 1) - (layer.transform.scaleY || 1)) < 0.001;
    const isPaintBaseSelected = layer.id === PAINT_BASE_LAYER_ID || layer.sourceTag === "paint_base";
    const isSymmetryOn =
      typeof layer.mirrorSymmetry === "boolean"
        ? layer.mirrorSymmetry
        : layer.slot === "sides_lr" || !layer.slot;
    const isFlipTextOn = Boolean(layer.flipText ?? layer.transform.mirrorX);
    const activeTintVal = layer.tintColor || "#ffffff";
    const layerZ = storeState.present.findIndex((l) => l.id === layer.id);

    activeLayerHost.innerHTML = `
      <div class="sk-cad-layer-panel" data-active-layer-id="${layer.id}">
        <div class="sk-cad-layer-head">
          <strong class="sk-cad-layer-name" title="${layer.name}">${layer.name} (Z${Math.max(0, layerZ)})</strong>
          <div class="sk-cad-layer-actions">
            <label class="sk-cad-toggle">
              <input type="checkbox" id="skLayerVisibleChk" data-control-id="layers.active.visible" ${layer.visible ? "checked" : ""} />
              <span>Visible</span>
            </label>
            <button type="button" id="skLayerRemoveBtn" data-control-id="layers.active.remove" class="sk-cad-btn sk-cad-btn--danger" ${isPaintBaseSelected ? "disabled" : ""}>Quitar</button>
          </div>
        </div>

        ${
          isSponsorLayer
            ? `<label class="sk-cad-field">
                <span>Slot</span>
                <select id="skLayerSlotSelect" class="sk-cad-select" aria-label="Slot de la capa activa">${slotOptions}</select>
              </label>
              <div class="sk-cad-field">
                <span>Color / Tint (SVG / monogramas)</span>
                <div class="sk-cad-tint-row">
                  <input type="color" id="skLayerTintColor" data-control-id="layers.active.tint" value="${activeTintVal}" aria-label="Color o tinte de la capa" />
                  <input type="text" id="skLayerTintHex" class="sk-cad-input sk-cad-hex-input" style="flex:1;" value="${layer.tintColor || "ORIGINAL"}" maxlength="8" aria-label="HEX de tinte" />
                  <button type="button" id="skLayerTintResetBtn" class="sk-cad-btn sk-cad-btn--xs">Orig.</button>
                </div>
              </div>`
            : ""
        }

        <div class="sk-cad-sliders">
          <label class="sk-cad-slider">
            <span>Escala</span>
            <input type="range" id="skLayerScaleRange" data-control-id="layers.active.scale" min="0.2" max="2.2" step="0.05" value="${layer.transform.scaleX}" />
            <output id="skLayerScaleVal">${layer.transform.scaleX.toFixed(2)}x</output>
          </label>
          ${
            !isRatioLocked
              ? `<label class="sk-cad-slider">
                  <span>Esc. Y</span>
                  <input type="range" id="skLayerScaleYRange" min="0.2" max="2.2" step="0.05" value="${layer.transform.scaleY}" />
                  <output id="skLayerScaleYVal">${layer.transform.scaleY.toFixed(2)}x</output>
                </label>`
              : ""
          }
          <label class="sk-cad-slider">
            <span>Pos X</span>
            <input type="range" id="skLayerPosXRange" data-control-id="layers.active.pos_x" min="-0.45" max="0.45" step="0.005" value="${layer.transform.x}" />
            <output id="skLayerPosXVal">${Math.round(layer.transform.x * 100)}%</output>
          </label>
          <label class="sk-cad-slider">
            <span>Pos Y</span>
            <input type="range" id="skLayerPosYRange" data-control-id="layers.active.pos_y" min="-0.45" max="0.45" step="0.005" value="${layer.transform.y}" />
            <output id="skLayerPosYVal">${Math.round(layer.transform.y * 100)}%</output>
          </label>
          <label class="sk-cad-slider">
            <span>Opac.</span>
            <input type="range" id="skLayerOpacityRange" min="0.05" max="1" step="0.05" value="${layer.opacity}" />
            <output id="skLayerOpacityVal">${Math.round(layer.opacity * 100)}%</output>
          </label>
        </div>

        <div class="sk-cad-row">
          <select id="skLayerBlendSelect" data-control-id="layers.active.blend" class="sk-cad-select" style="flex:1;" aria-label="Modo de fusión">${blendHtml}</select>
          <label class="sk-cad-check" title="Mantener proporción al escalar">
            <input type="checkbox" id="skLayerLockRatioChk" data-control-id="layers.active.lock_ratio" ${isRatioLocked ? "checked" : ""} />
            <span>Bloquear ratio</span>
          </label>
        </div>

        <div class="sk-cad-zorder-row">
          <button type="button" id="skLayerBringFrontBtn" data-control-id="layers.active.bring_front" class="sk-cad-btn sk-cad-btn--xs" ${isPaintBaseSelected ? "disabled" : ""}>Traer al frente</button>
          <button type="button" id="skLayerSendBackBtn" data-control-id="layers.active.send_back" class="sk-cad-btn sk-cad-btn--xs" ${isPaintBaseSelected ? "disabled" : ""}>Enviar atrás</button>
        </div>
        ${ghostControlHtml}

        <div class="sk-cad-field">
          <span>Rotación (${Math.round(layer.transform.rotation || 0)}°)</span>
          <div class="sk-cad-rot-group" role="group" aria-label="Rotación de capa">${rotButtons}</div>
          <input type="range" id="skLayerRotRange" min="-180" max="180" step="1" value="${Math.round(layer.transform.rotation || 0)}" aria-label="Rotación fina en grados" />
        </div>

        <div class="sk-cad-mirror-box">
          <label class="sk-cad-check" title="Replica el decal en el lado opuesto del coche sin invertir las letras">
            <input type="checkbox" id="skLayerMirrorSymChk" data-control-id="layers.active.mirror_sym" ${isSymmetryOn ? "checked" : ""} />
            <span>Simetría coche L/R (mirrorX · slot opuesto sin voltear texto)</span>
          </label>
          <label class="sk-cad-check">
            <input type="checkbox" id="skLayerFlipXChk" data-control-id="layers.active.flip_x" ${isFlipTextOn ? "checked" : ""} ${isWordmark && !wordmarkMirrorOverride && !isFlipTextOn ? "disabled" : ""} />
            <span>Voltear texto/gráfico (flipText)${isWordmark && !wordmarkMirrorOverride ? " · bloqueado en wordmark" : ""}</span>
          </label>
          ${
            isWordmark
              ? `<label class="sk-cad-check">
                  <input type="checkbox" id="skAllowWordmarkMirrorOverrideChk" ${wordmarkMirrorOverride ? "checked" : ""} />
                  <span>Override explícito (permitir voltear texto)</span>
                </label>`
              : ""
          }
          ${mirrorWarnHtml}
        </div>

        <div class="sk-cad-traffic is-${tl.level}" id="skCollisionTrafficLight" data-control-id="layers.active.traffic" role="status">
          <div class="sk-cad-traffic__info">
            <span class="sk-cad-traffic__dot" aria-hidden="true"></span>
            <div class="sk-cad-traffic__text">
              <strong id="skCollisionTrafficLabel">${tl.label}</strong>
              <span>${tl.detail}</span>
            </div>
          </div>
          <button type="button" id="skLayerAutoFitBtn" class="sk-cad-btn sk-cad-btn--accent">Auto-encajar UV</button>
        </div>

        <details class="sk-cad-adv" open>
          <summary>Pila de capas (${storeState.present.length}) · Arrastrar para reordenar</summary>
          <div class="sk-cad-stack-list" id="skCompactLayerStackList">${stackItemsHtml}</div>
        </details>
      </div>
    `;

    // Bind layer controls
    activeLayerHost.querySelector<HTMLInputElement>("#skLayerVisibleChk")?.addEventListener("change", (ev) => {
      layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { visible: (ev.target as HTMLInputElement).checked } });
      persistLayers();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skLayerRemoveBtn")?.addEventListener("click", () => {
      layersStore.dispatch({ type: "REMOVE_LAYER", id: layer.id });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLSelectElement>("#skLayerSlotSelect")?.addEventListener("change", (ev) => {
      const nextSlot = normalizeSponsorSlotId((ev.target as HTMLSelectElement).value);
      const fitted = autoFitSponsorLayer(
        { ...toLegacySponsorLayer(layer), slotId: nextSlot },
        numZones,
      );
      layersStore.dispatch({
        type: "UPDATE_LAYER",
        id: layer.id,
        patch: {
          slot: nextSlot,
          transform: {
            ...layer.transform,
            x: fitted.offsetX,
            y: fitted.offsetY,
            scaleX: fitted.scale,
            scaleY: fitted.scale,
          },
        },
      });
      activeSlotId = nextSlot;
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    const refreshTrafficInPlace = () => {
      const cur = layersStore.getState().present.find((l) => l.id === layer.id);
      if (!cur || !isSponsorLayer) return;
      const nextTl = evaluateSponsorLayerSafety(toLegacySponsorLayer(cur), numZones).trafficLight;
      const box = activeLayerHost.querySelector<HTMLElement>("#skCollisionTrafficLight");
      const lbl = activeLayerHost.querySelector<HTMLElement>("#skCollisionTrafficLabel");
      const det = box?.querySelector<HTMLElement>(".sk-cad-traffic__text span");
      if (box) {
        box.classList.remove("is-green", "is-amber", "is-red");
        box.classList.add(`is-${nextTl.level}`);
      }
      if (lbl) lbl.textContent = nextTl.label;
      if (det) det.textContent = nextTl.detail;
    };

    const patchCurrentTransform = (tPatch: Partial<StudioLayer["transform"]>) => {
      const cur = layersStore.getState().present.find((l) => l.id === layer.id);
      if (!cur) return;
      layersStore.dispatch({
        type: "UPDATE_LAYER",
        id: layer.id,
        patch: { transform: { ...cur.transform, ...tPatch } },
      });
    };

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerScaleRange")?.addEventListener("input", (ev) => {
      const val = Number((ev.target as HTMLInputElement).value) || 1;
      const locked = layerLockRatioMap.has(layer.id) ? Boolean(layerLockRatioMap.get(layer.id)) : true;
      patchCurrentTransform(locked ? { scaleX: val, scaleY: val } : { scaleX: val });
      const out = activeLayerHost.querySelector("#skLayerScaleVal");
      if (out) out.textContent = `${val.toFixed(2)}x`;
      persistLayers();
      refreshTrafficInPlace();
      syncTopUvStatusBadge();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerScaleYRange")?.addEventListener("input", (ev) => {
      const val = Number((ev.target as HTMLInputElement).value) || 1;
      patchCurrentTransform({ scaleY: val });
      const out = activeLayerHost.querySelector("#skLayerScaleYVal");
      if (out) out.textContent = `${val.toFixed(2)}x`;
      persistLayers();
      refreshTrafficInPlace();
      syncTopUvStatusBadge();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerLockRatioChk")?.addEventListener("change", (ev) => {
      const locked = Boolean((ev.target as HTMLInputElement).checked);
      layerLockRatioMap.set(layer.id, locked);
      if (locked) {
        const cur = layersStore.getState().present.find((l) => l.id === layer.id);
        if (cur) patchCurrentTransform({ scaleY: cur.transform.scaleX });
        persistLayers();
        triggerStudioRedraw();
      }
      renderActiveLayerTab();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerPosXRange")?.addEventListener("input", (ev) => {
      const val = Number((ev.target as HTMLInputElement).value) || 0;
      patchCurrentTransform({ x: val });
      const out = activeLayerHost.querySelector("#skLayerPosXVal");
      if (out) out.textContent = `${Math.round(val * 100)}%`;
      persistLayers();
      refreshTrafficInPlace();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerPosYRange")?.addEventListener("input", (ev) => {
      const val = Number((ev.target as HTMLInputElement).value) || 0;
      patchCurrentTransform({ y: val });
      const out = activeLayerHost.querySelector("#skLayerPosYVal");
      if (out) out.textContent = `${Math.round(val * 100)}%`;
      persistLayers();
      refreshTrafficInPlace();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerOpacityRange")?.addEventListener("input", (ev) => {
      const val = Number((ev.target as HTMLInputElement).value) || 1;
      layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { opacity: val } });
      const out = activeLayerHost.querySelector("#skLayerOpacityVal");
      if (out) out.textContent = `${Math.round(val * 100)}%`;
      persistLayers();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLSelectElement>("#skLayerBlendSelect")?.addEventListener("change", (ev) => {
      const val = (ev.target as HTMLSelectElement).value as StudioBlendMode;
      layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { blendMode: val } });
      persistLayers();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerGhostChk")?.addEventListener("change", (ev) => {
      layersStore.dispatch({
        type: "SET_GHOST_REFERENCE",
        id: layer.id,
        enabled: (ev.target as HTMLInputElement).checked,
      });
      persistLayers();
      renderActiveLayerTab();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skStackUndoBtn")?.addEventListener("click", () => {
      layersStore.dispatch({ type: "UNDO" });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skStackRedoBtn")?.addEventListener("click", () => {
      layersStore.dispatch({ type: "REDO" });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerTintColor")?.addEventListener("input", (ev) => {
      const hex = normalizeHexColor((ev.target as HTMLInputElement).value, "#ffffff");
      layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { tintColor: hex } });
      const hexEl = activeLayerHost.querySelector<HTMLInputElement>("#skLayerTintHex");
      if (hexEl) hexEl.value = hex.toUpperCase();
      persistLayers();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerTintHex")?.addEventListener("change", (ev) => {
      const raw = (ev.target as HTMLInputElement).value.trim();
      if (!raw || raw.toUpperCase() === "ORIGINAL") {
        layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { tintColor: null } });
      } else {
        const hex = normalizeHexColor(raw, "#ffffff");
        layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { tintColor: hex } });
        const picker = activeLayerHost.querySelector<HTMLInputElement>("#skLayerTintColor");
        if (picker) picker.value = hex;
      }
      persistLayers();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skLayerTintResetBtn")?.addEventListener("click", () => {
      layersStore.dispatch({ type: "UPDATE_LAYER", id: layer.id, patch: { tintColor: null } });
      persistLayers();
      renderActiveLayerTab();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skLayerBringFrontBtn")?.addEventListener("click", () => {
      layersStore.dispatch({ type: "BRING_TO_FRONT", id: layer.id });
      persistLayers();
      renderActiveLayerTab();
      triggerStudioRedraw();
      const zIdx = layersStore.getState().present.findIndex((l) => l.id === layer.id);
      console.info("[MMT-Skins] decal_zorder", { id: layer.id, action: "bring_to_front", zIndex: zIdx });
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skLayerSendBackBtn")?.addEventListener("click", () => {
      layersStore.dispatch({ type: "SEND_TO_BACK", id: layer.id });
      persistLayers();
      renderActiveLayerTab();
      triggerStudioRedraw();
      const zIdx = layersStore.getState().present.findIndex((l) => l.id === layer.id);
      console.info("[MMT-Skins] decal_zorder", { id: layer.id, action: "send_to_back", zIndex: zIdx });
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerRotRange")?.addEventListener("input", (ev) => {
      const deg = Number((ev.target as HTMLInputElement).value) || 0;
      patchCurrentTransform({ rotation: deg });
      persistLayers();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerMirrorSymChk")?.addEventListener("change", (ev) => {
      const symOn = Boolean((ev.target as HTMLInputElement).checked);
      layersStore.dispatch({
        type: "UPDATE_LAYER",
        id: layer.id,
        patch: {
          mirrorSymmetry: symOn,
          slot: symOn && (layer.slot === "side_l" || layer.slot === "side_r") ? "sides_lr" : layer.slot,
        },
      });
      persistLayers();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelectorAll<HTMLButtonElement>("[data-layer-rot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        layersStore.dispatch({
          type: "UPDATE_LAYER",
          id: layer.id,
          patch: { transform: { ...layer.transform, rotation: Number(btn.dataset.layerRot) || 0 } },
        });
        persistLayers();
        renderActiveLayerTab();
        triggerStudioRedraw();
      });
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skAllowWordmarkMirrorOverrideChk")?.addEventListener("change", (ev) => {
      wordmarkMirrorOverride = Boolean((ev.target as HTMLInputElement).checked);
      if (!wordmarkMirrorOverride && (layer.flipText || layer.transform.mirrorX)) {
        layersStore.dispatch({
          type: "UPDATE_LAYER",
          id: layer.id,
          patch: { flipText: false, transform: { ...layer.transform, mirrorX: false } },
        });
        persistLayers();
        triggerStudioRedraw();
      }
      renderActiveLayerTab();
    });

    activeLayerHost.querySelector<HTMLInputElement>("#skLayerFlipXChk")?.addEventListener("change", (ev) => {
      const wantFlip = Boolean((ev.target as HTMLInputElement).checked);
      if (isWordmark && wantFlip && !wordmarkMirrorOverride) {
        (ev.target as HTMLInputElement).checked = false;
        return;
      }
      layersStore.dispatch({
        type: "UPDATE_LAYER",
        id: layer.id,
        patch: { flipText: wantFlip, transform: { ...layer.transform, mirrorX: wantFlip } },
      });
      persistLayers();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    activeLayerHost.querySelector<HTMLButtonElement>("#skLayerAutoFitBtn")?.addEventListener("click", () => {
      if (!isSponsorLayer) return;
      const slot = getSponsorSlotById(mapSlotFromUvToCad(layer.slot));
      const uvSlot = mapStudioSlotToUvSlot(slot.id);
      const lum = sampleSlotMeanLuminance(slot.id);
      const safePlaced = placeSponsorSafely(
        activeCarZones,
        uvSlot,
        {
          id: layer.id,
          name: layer.name,
          file: layer.assetFile || layer.name,
          width: layer.assetWidth || 1024,
          height: layer.assetHeight || 256,
          proportion: "wordmark",
          requestedScale: 0.9,
          requestedMirrorX: false,
        },
        lum === null ? 0.15 : lum / 255,
      );
      const fitted = autoFitSponsorLayer(
        {
          ...toLegacySponsorLayer(layer),
          slotId: slot.id,
          scale: safePlaced.scale,
          scaleY: safePlaced.scale,
        },
        numZones,
      );
      layersStore.dispatch({
        type: "UPDATE_LAYER",
        id: layer.id,
        patch: {
          flipText: false,
          transform: {
            ...layer.transform,
            x: fitted.offsetX,
            y: fitted.offsetY,
            scaleX: fitted.scale,
            scaleY: fitted.scale,
            mirrorX: false,
          },
        },
      });
      persistLayers();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    });

    // Stack list actions + drag-and-drop reordering
    activeLayerHost.querySelectorAll<HTMLButtonElement>("[data-stack-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.stackSelect || null;
        layersStore.dispatch({ type: "SELECT_LAYER", id: targetId });
        if (targetId === PAINT_BASE_LAYER_ID) {
          document.getElementById("skSecPaintBase")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
        renderActiveLayerTab();
        triggerStudioRedraw();
      });
    });

    activeLayerHost.querySelectorAll<HTMLButtonElement>("[data-stack-act]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const act = btn.dataset.stackAct;
        const id = btn.dataset.id || "";
        if (act === "paint") {
          document.getElementById("skSecPaintBase")?.scrollIntoView({ behavior: "smooth", block: "start" });
          document.getElementById("skColorPrimary")?.focus();
          return;
        }
        if (act === "up") layersStore.dispatch({ type: "MOVE_UP", id });
        else if (act === "down") layersStore.dispatch({ type: "MOVE_DOWN", id });
        else if (act === "dup") layersStore.dispatch({ type: "DUPLICATE_LAYER", id });
        else if (act === "merge") layersStore.dispatch({ type: "MERGE_DOWN", id });
        else if (act === "solo") layersStore.dispatch({ type: "TOGGLE_SOLO", id });
        else if (act === "del") layersStore.dispatch({ type: "REMOVE_LAYER", id });
        persistLayers();
        renderSlotsGrid();
        renderActiveLayerTab();
        renderPreExportAudit();
        triggerStudioRedraw();
      });
    });

    let dragFromIdx = -1;
    activeLayerHost.querySelectorAll<HTMLElement>("[data-stack-idx]").forEach((el) => {
      el.addEventListener("dragstart", () => {
        dragFromIdx = Number(el.dataset.stackIdx);
      });
      el.addEventListener("dragover", (ev) => {
        ev.preventDefault();
      });
      el.addEventListener("drop", (ev) => {
        ev.preventDefault();
        const toIdx = Number(el.dataset.stackIdx);
        if (dragFromIdx >= 0 && toIdx >= 0 && dragFromIdx !== toIdx) {
          layersStore.dispatch({ type: "REORDER_LAYER", fromIndex: dragFromIdx, toIndex: toIdx });
          persistLayers();
          renderActiveLayerTab();
          triggerStudioRedraw();
        }
        dragFromIdx = -1;
      });
    });
  };

  // 1-Click Trading Paints Validator + Auto-corregir todo (with 1-line fix logs)
  const autoFixAllExportIssues = (): string[] => {
    const lum = sampleSlotMeanLuminance(activeSlotId);
    const res = autoFixAllLayers(layersStore.getState().present, activeCarZones, lum === null ? 0.15 : lum / 255);
    layersStore.dispatch({ type: "INIT", layers: res.layers });
    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    if (autoFixLogBox) {
      autoFixLogBox.classList.remove("sk-hidden");
      autoFixLogBox.textContent = res.logs.join(" · ");
    }
    return res.logs;
  };

  const renderPreExportAudit = () => {
    syncTopUvStatusBadge();
    if (!preExportBar) return;
    const report = validateTradingPaintsReadiness(layersStore.getState().present, activeCarZones);
    if (report.ok) {
      preExportBar.className = "sk-cad-traffic is-green";
      preExportBar.innerHTML = `
        <div class="sk-cad-traffic__info">
          <span class="sk-cad-traffic__dot" aria-hidden="true"></span>
          <div class="sk-cad-traffic__text">
            <strong>Trading Paints OK</strong>
            <span>${report.summary}</span>
          </div>
        </div>
      `;
    } else {
      preExportBar.className = "sk-cad-traffic is-amber";
      preExportBar.innerHTML = `
        <div class="sk-cad-traffic__info">
          <span class="sk-cad-traffic__dot" aria-hidden="true"></span>
          <div class="sk-cad-traffic__text">
            <strong>${report.issues.length} aviso(s)</strong>
            <span>${report.issues[0].message}</span>
          </div>
        </div>
        <button type="button" id="skAutoFixAndExportBtn" class="sk-cad-btn sk-cad-btn--accent">Auto-corregir</button>
      `;
      preExportBar.querySelector("#skAutoFixAndExportBtn")?.addEventListener("click", () => {
        autoFixAllExportIssues();
      });
    }

    if (exportUvChecklist) {
      const targetRes = Number(exportResSel?.value) >= 4096 ? 4096 : 2048;
      const gate = evaluateTradingPaintsExportGate(layersStore.getState().present, activeCarZones, targetRes);
      const specOn = includeSpecChk ? includeSpecChk.checked : true;
      exportUvChecklist.innerHTML = [
        ...gate.checks.map((c) => `<li class="${c.pass ? "is-ok" : c.blocking ? "is-fail" : "is-warn"}">${c.label}</li>`),
        `<li class="${specOn ? "is-ok" : "is-warn"}">${specOn ? "car_spec PBR incluido + TGA 24-bit" : "car_spec desactivado (solo diffuse TGA)"}</li>`,
      ].join("");

      if (exportTgaBtn) {
        exportTgaBtn.disabled = !gate.canExport;
        exportTgaBtn.title = gate.canExport
          ? "Aplanar y exportar TGA listo para Trading Paints"
          : `Bloqueado hasta corregir: ${gate.blockingReason} (usa Auto-fix UV)`;
      }
      if (exportTpZipBtn) {
        exportTpZipBtn.disabled = !gate.canExport;
        exportTpZipBtn.title = gate.canExport
          ? "Descargar ZIP completo Trading Paints"
          : `Bloqueado hasta corregir: ${gate.blockingReason}`;
      }
    }
  };

  // Unified UV Map Hit-Test Selection + Smooth Capture-Phase Dragging (x, y, zIndex -> IndexedDB)
  const uvCanvas = document.getElementById("skUvCanvas") as HTMLCanvasElement | null;
  onLayerSelectedFromCanvas = (layerId: string) => {
    layersStore.dispatch({ type: "SELECT_LAYER", id: layerId });
    const found = layersStore.getState().present.find((l) => l.id === layerId);
    if (found?.slot) activeSlotId = mapSlotFromUvToCad(found.slot);
    renderSlotsGrid();
    setTab("layers");
    triggerStudioRedraw();
  };

  let uvDragState: {
    pointerId: number;
    layerId: string;
    side: "primary" | "paired";
    startU: number;
    startV: number;
    origX: number;
    origY: number;
    snapshotBeforeDrag: StudioLayer[];
    moved: boolean;
  } | null = null;

  const getUvPointFromPointer = (ev: PointerEvent): { u: number; v: number } | null => {
    if (!uvCanvas) return null;
    const rect = uvCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      u: Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width)),
      v: Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height)),
    };
  };

  uvCanvas?.addEventListener(
    "pointerdown",
    (ev) => {
      if (ev.button !== 0) return;
      const pt = getUvPointFromPointer(ev);
      if (!pt) return;
      const hit = hitTestLayerAtUv(pt.u, pt.v);
      if (!hit) return;

      ev.stopImmediatePropagation();
      ev.preventDefault();

      layersStore.dispatch({ type: "SELECT_LAYER", id: hit.layer.id });
      if (hit.layer.slot) activeSlotId = mapSlotFromUvToCad(hit.layer.slot);

      uvDragState = {
        pointerId: ev.pointerId,
        layerId: hit.layer.id,
        side: hit.side,
        startU: pt.u,
        startV: pt.v,
        origX: hit.layer.transform.x || 0,
        origY: hit.layer.transform.y || 0,
        snapshotBeforeDrag: layersStore.getState().present.map((l) => ({ ...l, transform: { ...l.transform } })),
        moved: false,
      };
      try {
        uvCanvas.setPointerCapture(ev.pointerId);
      } catch {
        /* headless synthetic pointer events */
      }
      uvCanvas.style.cursor = "grabbing";
      renderSlotsGrid();
      setTab("layers");
      triggerStudioRedraw();
    },
    { capture: true },
  );

  uvCanvas?.addEventListener(
    "pointermove",
    (ev) => {
      if (!uvDragState || ev.pointerId !== uvDragState.pointerId) return;
      const pt = getUvPointFromPointer(ev);
      if (!pt) return;

      ev.stopImmediatePropagation();
      ev.preventDefault();

      const du = pt.u - uvDragState.startU;
      const dv = pt.v - uvDragState.startV;
      const dx = uvDragState.side === "paired" ? -du : du;
      const dy = dv;
      const clampUv = (val: number) => Math.max(-0.45, Math.min(0.45, Number(val.toFixed(4))));
      const nextX = clampUv(uvDragState.origX + dx);
      const nextY = clampUv(uvDragState.origY + dy);

      if (Math.abs(du) > 0.001 || Math.abs(dv) > 0.001) uvDragState.moved = true;

      layersStore.dispatch({
        type: "UPDATE_LAYER_SILENT",
        id: uvDragState.layerId,
        patch: { transform: { x: nextX, y: nextY } as StudioLayer["transform"] },
      });

      const posXRange = document.getElementById("skLayerPosXRange") as HTMLInputElement | null;
      const posYRange = document.getElementById("skLayerPosYRange") as HTMLInputElement | null;
      const posXOut = document.getElementById("skLayerPosXVal");
      const posYOut = document.getElementById("skLayerPosYVal");
      if (posXRange) posXRange.value = String(nextX);
      if (posYRange) posYRange.value = String(nextY);
      if (posXOut) posXOut.textContent = `${Math.round(nextX * 100)}%`;
      if (posYOut) posYOut.textContent = `${Math.round(nextY * 100)}%`;
      triggerStudioRedraw();
    },
    { capture: true },
  );

  const finishUvDrag = (ev: PointerEvent) => {
    if (!uvDragState || ev.pointerId !== uvDragState.pointerId) return;
    ev.stopImmediatePropagation();
    const ended = uvDragState;
    uvDragState = null;
    if (uvCanvas) {
      uvCanvas.style.cursor = "";
      try {
        uvCanvas.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    }
    if (ended.moved) {
      layersStore.dispatch({ type: "COMMIT_HISTORY_SNAPSHOT", previousLayers: ended.snapshotBeforeDrag });
      const curList = layersStore.getState().present;
      const curIdx = curList.findIndex((l) => l.id === ended.layerId);
      const curLayer = curIdx >= 0 ? curList[curIdx] : null;
      persistLayers();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
      if (curLayer) {
        console.info("[MMT-Skins] decal_drag_commit", {
          id: curLayer.id,
          x: curLayer.transform.x,
          y: curLayer.transform.y,
          zIndex: curIdx,
          storage: "IndexedDB",
        });
      }
    }
  };

  uvCanvas?.addEventListener("pointerup", finishUvDrag, { capture: true });
  uvCanvas?.addEventListener("pointercancel", finishUvDrag, { capture: true });

  // Global Ctrl+Z / Ctrl+Y keyboard Undo/Redo
  window.addEventListener("keydown", (ev) => {
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
      if (layersStore.canUndo()) {
        ev.preventDefault();
        layersStore.dispatch({ type: "UNDO" });
        persistLayers();
        renderSlotsGrid();
        renderActiveLayerTab();
        renderPreExportAudit();
        triggerStudioRedraw();
      }
    } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") {
      if (layersStore.canRedo()) {
        ev.preventDefault();
        layersStore.dispatch({ type: "REDO" });
        persistLayers();
        renderSlotsGrid();
        renderActiveLayerTab();
        renderPreExportAudit();
        triggerStudioRedraw();
      }
    }
  });

  // AI Livery Assistant (structured LiveryPlanJSON + cross-car migration)
  const buildAiCatalog = (): LiveryCatalogEntry[] => [
    ...MMT_BRAND_ASSETS.map((a) => ({
      id: a.id,
      name: a.name,
      file: a.file,
      url: a.url,
      brand: "muntrume" as const,
      contrast: a.contrast,
      format: a.format,
      width: a.width,
      height: a.height,
      proportion: a.proportion,
    })),
    ...liveryhausAssets.map((a) => ({
      id: a.id,
      name: a.name,
      file: a.file,
      url: a.url,
      brand: "liveryhaus" as const,
      contrast: a.contrast,
      format: a.format,
      width: a.width || 3000,
      height: a.height || 394,
      proportion: a.proportion,
    })),
  ];

  const renderAiCardSummary = (card: { paletteAndFinish: string; zonesLine: string; collisionLine: string }) => {
    if (!aiSummaryEl) return;
    aiSummaryEl.innerHTML = `
      <span>${card.paletteAndFinish}</span>
      <span>${card.zonesLine}</span>
      <span>${card.collisionLine}</span>
    `;
  };

  const applyCompiledPlanV2 = async (plan: LiveryPlanV2) => {
    lastAiPlanV2 = plan;
    const targetId = plan.action === "migrate_car" && plan.targetCarId ? plan.targetCarId : plan.carId;
    const zones = await loadCarUvZones(targetId);
    const lum = sampleSlotMeanLuminance(activeSlotId);
    const compiled = compileLiveryPlanV2(plan, zones, buildAiCatalog(), {
      existingLayers: layersStore.getState().present,
      baseLuminance01: lum === null ? undefined : lum / 255,
    });

    if (plan.action === "migrate_car" && plan.targetCarId) {
      await selectStudioCar(plan.targetCarId, true);
      layersStore.dispatch({ type: "INIT", layers: compiled.layers });
    } else if (plan.action === "apply_on_top") {
      layersStore.dispatch({ type: "REPLACE_GENERATED_LAYERS", layers: compiled.layers, keepExistingBase: true });
    } else {
      layersStore.dispatch({ type: "REPLACE_GENERATED_LAYERS", layers: compiled.layers, keepExistingBase: false });
    }

    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    renderAiCardSummary(compiled.cardSummary);
    aiActionsRow?.classList.remove("sk-hidden");
  };

  aiGenerateBtn?.addEventListener("click", () => {
    const prompt = aiPromptInput?.value.trim() || "";
    if (!prompt) return;
    const plan = parsePromptToLiveryPlanV2(prompt, activeCarId);
    void applyCompiledPlanV2(plan);
  });

  aiApplyTopBtn?.addEventListener("click", () => {
    if (lastAiPlanV2) void applyCompiledPlanV2({ ...lastAiPlanV2, action: "apply_on_top" });
  });
  aiReplaceGenBtn?.addEventListener("click", () => {
    if (lastAiPlanV2) void applyCompiledPlanV2({ ...lastAiPlanV2, action: "replace_generated" });
  });
  aiMigrateCarBtn?.addEventListener("click", () => {
    const nextTarget = activeCarId === "porsche_911_cup_992_2" ? "ferrari_296_gt3" : "porsche_911_cup_992_2";
    const base = lastAiPlanV2 || parsePromptToLiveryPlanV2("endurance verde mate", activeCarId);
    void applyCompiledPlanV2({ ...base, carId: activeCarId, targetCarId: nextTarget, action: "migrate_car" });
  });
  aiDupVariantBtn?.addEventListener("click", () => {
    try {
      const prev = JSON.parse(localStorage.getItem(STORAGE_VARIANTS_KEY) || "[]");
      const next = [
        {
          id: `var-${Date.now()}`,
          carId: activeCarId,
          createdAt: new Date().toISOString(),
          layers: layersStore.getState().present.filter((l) => !(l.src && l.src.startsWith("blob:"))),
        },
        ...(Array.isArray(prev) ? prev : []),
      ].slice(0, 12);
      localStorage.setItem(STORAGE_VARIANTS_KEY, JSON.stringify(next));
      renderAiCardSummary({
        paletteAndFinish: `Variante duplicada en IndexedDB/local (${next.length})`,
        zonesLine: `Coche: ${getActiveCarLabel()}`,
        collisionLine: "Sin sobrescribir el diseño actual",
      });
    } catch {
      /* ignore */
    }
  });

  // Load /assets/uv-roster.json (X/Y listos per discipline)
  const loadUvRoster = async () => {
    try {
      const res = await fetch("/assets/uv-roster.json", { cache: "no-cache" });
      if (!res.ok) return;
      rosterData = await res.json();
      renderSubcategoryChips();
      renderCarSelectorOptions();
    } catch {
      /* fallback cleanly */
    }
  };

  const loadLiveryhausOfficial = async () => {
    setZipStatus("Cargando catálogo oficial /assets/sponsors/liveryhaus/...");
    try {
      const res = await fetch(LIVERYHAUS_MANIFEST_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const catalog = buildSponsorCatalogFromEntries({
        sponsorName: "Liveryhaus",
        manifestJson: json,
        zipFiles: [],
      });
      liveryhausAssets = (catalog.assets as SponsorZipAsset[]).map((a) => ({
        ...a,
        source: "liveryhaus",
      }));
      const uniqueCount = deduplicateSponsorAssets(liveryhausAssets, { showAllFormats: false }).length;
      setZipStatus(`${catalog.sponsor}: ${uniqueCount} diseños base (${liveryhausAssets.length} archivos PNG/SVG intactos).`);
      applySlotAutoContrast(activeSlotId, false);
    } catch (err) {
      setZipStatus(`Error cargando Liveryhaus: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  const handleZipImport = async (file: File) => {
    setZipStatus(`Leyendo ZIP local "${file.name}" en navegador (sin subir)...`);
    try {
      const zip = await JSZip.loadAsync(file);
      let manifestJson: unknown = null;
      const manifestEntry = Object.keys(zip.files).find((k) => /(^|\/)manifest\.json$/i.test(k) && !zip.files[k].dir);
      if (manifestEntry) {
        try {
          manifestJson = JSON.parse(await zip.file(manifestEntry)!.async("string"));
        } catch {
          manifestJson = null;
        }
      }

      const rawNames = Object.keys(zip.files).filter((k) => !zip.files[k].dir);
      const catalog = buildSponsorCatalogFromEntries({
        sponsorName: file.name.replace(/\.zip$/i, ""),
        manifestJson,
        zipFiles: rawNames,
      });

      revokeObjectUrls();
      const built: SponsorZipAsset[] = [];
      let warnCount = 0;

      const slice = catalog.assets.slice(0, 120);
      for (let i = 0; i < slice.length; i++) {
        const entry = slice[i];
        const zipFile =
          zip.file(entry.file) ||
          zip.file(rawNames.find((n) => n.endsWith("/" + entry.file) || n === entry.file) || "");
        if (!zipFile) continue;

        const blobBytes = await zipFile.async("arraybuffer");
        const mime = entry.format === "svg" ? "image/svg+xml" : "image/png";
        const url = URL.createObjectURL(new Blob([blobBytes], { type: mime }));
        activeObjectUrls.push(url);

        const item: SponsorZipAsset = {
          ...(entry as SponsorZipAsset),
          url,
          warnings: [],
          source: "liveryhaus",
        };

        if (i < 24) {
          try {
            const metrics = await inspectImageMetrics(url, entry.file);
            item.width = metrics.width;
            item.height = metrics.height;
            item.hasAlpha = metrics.hasAlpha;
            item.edgeClipped = metrics.edgeClipped;
            item.minMarginPct = metrics.minMarginPct;
            item.contrast = metrics.contrast;
            item.proportion = metrics.proportion;
            item.recommendedSlot = suggestSlotFromAsset(entry.file, metrics.proportion);
            item.warnings = metrics.warnings;
            if (metrics.warnings.length > 0) warnCount++;
          } catch {
            /* defer */
          }
        }
        built.push(item);
      }

      liveryhausAssets = built;
      const uniqueCount = deduplicateSponsorAssets(built, { showAllFormats: false }).length;
      setZipStatus(`${file.name}: ${uniqueCount} diseños agrupados (${built.length} archivos, ${warnCount} avisos).`);
      activeSource = "liveryhaus";
      sourceBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.assetSource === "liveryhaus"));
      renderAssetGrid();
    } catch (err) {
      setZipStatus(`Error leyendo ZIP: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  // Wire 4 discipline tabs, car search, hover preloading & team presets (#16/#1/#22 + clone)
  disciplineBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const d = (btn.dataset.carDiscipline || "sports_car") as IracingDiscipline;
      activeDiscipline = d;
      activeSubcategory = "all";
      disciplineBtns.forEach((b) => {
        const on = b === btn;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      renderSubcategoryChips();
      renderCarSelectorOptions();
      renderSlotsGrid();
      if (compactCarSelect?.value) void selectStudioCar(compactCarSelect.value, true);
    });
  });

  carSearchInput?.addEventListener("input", renderCarSelectorOptions);

  compactCarSelect?.addEventListener("pointerenter", () => {
    if (compactCarSelect.value) void loadCarUvZones(compactCarSelect.value);
  });

  compactCarSelect?.addEventListener("change", () => {
    if (compactCarSelect.value) void selectStudioCar(compactCarSelect.value, true);
  });

  teamPresetBtns.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.teamPreset;
      const preset = loadTeamPresets().find((p) => p.id === id);
      if (!preset) return;
      lastActivePreset = preset;
      await selectStudioCar(preset.carId, true);
      layersStore.dispatch({ type: "INIT", layers: preset.layers.map((l) => ({ ...l })) });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
      setSlotStatus(`Preset cargado: ${preset.label} (dorsales dinámicos sin quemar).`);
    });
  });

  cloneTeamPresetBtn?.addEventListener("click", async () => {
    const zones = await loadCarUvZones(activeCarId);
    const cloned = cloneTeamPresetToCar(lastActivePreset, activeCarId, zones);
    saveTeamPreset(cloned.preset);
    layersStore.dispatch({ type: "INIT", layers: cloned.preset.layers });
    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    setSlotStatus(cloned.summary);
  });

  carFavBtn?.addEventListener("click", () => {
    favoriteCars = toggleFavoriteCarId(activeCarId);
    renderCarSelectorOptions();
    updateCarHeaderMetadata(activeCarZones);
  });

  regenManifestBtn?.addEventListener("click", () => {
    const miss = activeCarZones.mapCompleteness?.missing || [];
    const missText = miss.length > 0 ? `Faltan: ${miss.join(", ")}.` : "Todos los mapas presentes (6/6).";
    setSlotStatus(`${activeCarZones.displayName}: ${missText} Ejecuta "npm run uv:manifest" para reindexar plantillas locales.`);
  });

  useGenericUvBtn?.addEventListener("click", () => {
    missingKitBar?.classList.add("sk-hidden");
    setSlotStatus(`Plantilla base / UV genérico activa para ${activeCarZones.displayName} (${activeCarZones.source}).`);
    triggerStudioRedraw();
  });

  // Wire Exact 3 Fixed Tabs
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.compactTab as CompactTabId | undefined;
      if (next === "logos" || next === "layers" || next === "cars_export") {
        setTab(next);
      }
    });
  });

  // Wire Quick-Jump Sub-Chips (smooth scroll inside active tab + auto-switch source when present)
  jumpSubchips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const nav = chip.closest(".sk-cad-subchips");
      nav?.querySelectorAll(".sk-cad-subchip").forEach((c) => c.classList.toggle("is-active", c === chip));

      const jumpSrc = chip.dataset.jumpSource as AssetSourceId | undefined;
      if (jumpSrc) {
        activeSource = jumpSrc;
        sourceBtns.forEach((b) => {
          const on = b.dataset.assetSource === jumpSrc;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        if (familyFilter) familyFilter.value = "all";
        renderAssetGrid();
      }

      const targetId = chip.dataset.jumpTarget;
      if (targetId) {
        const targetEl = document.getElementById(targetId);
        if (targetEl instanceof HTMLDetailsElement) targetEl.open = true;
        const pane = targetEl?.closest(".sk-cad-pane") as HTMLElement | null;
        if (targetEl && pane) {
          const paneRect = pane.getBoundingClientRect();
          const elRect = targetEl.getBoundingClientRect();
          const nextTop = pane.scrollTop + (elRect.top - paneRect.top) - 36;
          pane.scrollTo({ top: Math.max(0, nextTop), behavior: "smooth" });
        }
      }
    });
  });

  showSafeGuidesChk?.addEventListener("change", () => {
    showAllSafeGuides = Boolean(showSafeGuidesChk.checked);
    triggerStudioRedraw();
    setSlotStatus(showAllSafeGuides ? "Guías safe-zone >= 15 % visibles en 2D UV." : "Guías safe-zone ocultas (la validación de exportación sigue activa).");
  });

  jumpToCarsTabBtn?.addEventListener("click", () => {
    setTab("cars_export");
    document.getElementById("skSecCars")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // Wire Global Quick Actions Bar (Undo, Redo, Reubicar libre, Auto-fix UV)
  quickUndoBtn?.addEventListener("click", () => {
    if (layersStore.canUndo()) {
      layersStore.dispatch({ type: "UNDO" });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    } else {
      (document.getElementById("skUndoBtn") as HTMLButtonElement | null)?.click();
    }
  });

  quickRedoBtn?.addEventListener("click", () => {
    if (layersStore.canRedo()) {
      layersStore.dispatch({ type: "REDO" });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    } else {
      (document.getElementById("skRedoBtn") as HTMLButtonElement | null)?.click();
    }
  });

  quickRelocateBtn?.addEventListener("click", () => {
    const st = layersStore.getState();
    const sel = st.present.find((l) => l.id === st.selectedLayerId && (l.kind === "sponsor" || l.kind === "decal"));
    if (!sel) return;
    const numZones = activeCarZones.numberPlates.length > 0 ? activeCarZones.numberPlates : DEFAULT_NUMBER_ZONES;
    const fitted = autoFitSponsorLayer(toLegacySponsorLayer(sel), numZones);
    layersStore.dispatch({
      type: "UPDATE_LAYER",
      id: sel.id,
      patch: {
        transform: {
          ...sel.transform,
          x: fitted.offsetX,
          y: fitted.offsetY,
          scaleX: fitted.scale,
          scaleY: fitted.scale,
        },
      },
    });
    persistLayers();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    setSlotStatus(`Capa "${sel.name}" reubicada en zona visible libre.`);
  });

  quickAutoFixUvBtn?.addEventListener("click", () => {
    const logs = autoFixAllExportIssues();
    setSlotStatus(`Auto-fix UV: ${logs[0] || "OK (safe-zone >= 15 %)"}`);
  });

  // Wire Safe Rotation & Safe Mirror buttons in Tab 2 to ALSO operate on active layersStore layer
  safeRotBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const st = layersStore.getState();
      const sel = st.present.find((l) => l.id === st.selectedLayerId);
      if (!sel) return;
      layersStore.dispatch({
        type: "UPDATE_LAYER",
        id: sel.id,
        patch: { transform: { ...sel.transform, rotation: Number(btn.dataset.safeRot) || 0 } },
      });
      persistLayers();
      renderActiveLayerTab();
      triggerStudioRedraw();
    });
  });

  safeMirrorLogoBtn?.addEventListener("click", () => {
    const st = layersStore.getState();
    const sel = st.present.find((l) => l.id === st.selectedLayerId);
    if (!sel) return;
    const isWordmark = isTextOrWordmarkAsset(sel.name, sel.assetFile || "");
    if (isWordmark && !wordmarkMirrorOverride) {
      setSlotStatus("Espejo seguro: bloqueado en wordmark para evitar texto invertido (activa Override en Capa y UV).");
      return;
    }
    layersStore.dispatch({
      type: "UPDATE_LAYER",
      id: sel.id,
      patch: { transform: { ...sel.transform, mirrorX: !sel.transform.mirrorX } },
    });
    persistLayers();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
  });

  exportSpecQuickBtn?.addEventListener("click", () => {
    (document.getElementById("skExportSpecBtn") as HTMLButtonElement | null)?.click();
  });
  includeSpecChk?.addEventListener("change", renderPreExportAudit);

  // Wire Global Instant Search across logos, sponsors, cars, layers, and actions
  const renderGlobalSearch = () => {
    if (!globalSearchInput || !globalSearchPop) return;
    const q = globalSearchInput.value.trim();
    if (!q) {
      globalSearchPop.classList.add("sk-hidden");
      globalSearchPop.innerHTML = "";
      return;
    }
    const allAssets = [
      ...deduplicateSponsorAssets(liveryhausAssets, { showAllFormats }).map((a: SponsorZipAsset) => ({
        id: a.id,
        name: a.name,
        group: a.groupLabel || a.group,
        source: "liveryhaus" as const,
      })),
      ...MMT_BRAND_ASSETS.map((a) => ({ id: a.id, name: a.name, group: a.group, source: "mmt" as const })),
      ...imsaAssets.map((a) => ({ id: a.id, name: a.name, group: a.group, source: "imsa" as const })),
      ...buildBrandAssets(getActiveCarLabel()).map((a) => ({ id: a.id, name: a.name, group: a.group, source: "brand" as const })),
    ];
    const allCars = [
      ...listCarsByDiscipline("sports_car"),
      ...listCarsByDiscipline("formula"),
      ...listCarsByDiscipline("oval"),
      ...listCarsByDiscipline("dirt"),
    ];
    const matches = searchStudioMenu(q, {
      assets: allAssets,
      cars: allCars,
      layers: layersStore.getState().present.map((l) => ({ id: l.id, name: l.name, kind: l.kind, slot: l.slot })),
    });
    if (matches.length === 0) {
      globalSearchPop.innerHTML = `<div class="sk-cad-empty-inline">Sin coincidencias para "${q}".</div>`;
      globalSearchPop.classList.remove("sk-hidden");
      return;
    }
    globalSearchPop.innerHTML = "";
    for (const m of matches) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sk-cad-gsearch-item";
      btn.setAttribute("role", "option");
      btn.innerHTML = `<span>${m.label}</span><small>${m.subtitle}</small>`;
      btn.addEventListener("click", () => {
        globalSearchPop.classList.add("sk-hidden");
        globalSearchInput.value = "";
        if (m.kind === "car" && m.carId) {
          setTab("cars_export");
          void selectStudioCar(m.carId, true);
          return;
        }
        if (m.kind === "layer" && m.layerId) {
          layersStore.dispatch({ type: "SELECT_LAYER", id: m.layerId });
          setTab("layers");
          return;
        }
        if (m.kind === "asset" && m.assetSource) {
          setTab("logos");
          activeSource = m.assetSource;
          sourceBtns.forEach((b) => {
            const on = b.dataset.assetSource === activeSource;
            b.classList.toggle("is-active", on);
            b.setAttribute("aria-pressed", on ? "true" : "false");
          });
          if (searchInput) searchInput.value = m.label;
          renderAssetGrid();
          return;
        }
        if (m.tab !== "global") setTab(m.tab);
        if (m.domId) {
          const targetEl = document.getElementById(m.domId);
          const parentDetails = targetEl?.closest("details");
          if (parentDetails) parentDetails.open = true;
          if (m.kind === "action" && targetEl instanceof HTMLButtonElement) {
            targetEl.click();
          } else {
            targetEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            if (targetEl instanceof HTMLElement) targetEl.focus();
          }
        }
      });
      globalSearchPop.appendChild(btn);
    }
    globalSearchPop.classList.remove("sk-hidden");
  };

  globalSearchInput?.addEventListener("input", renderGlobalSearch);
  globalSearchInput?.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      globalSearchInput.value = "";
      globalSearchPop?.classList.add("sk-hidden");
    }
  });
  document.addEventListener("click", (ev) => {
    if (!globalSearchPop || globalSearchPop.classList.contains("sk-hidden")) return;
    if (ev.target instanceof Element && !ev.target.closest(".sk-cad-gsearch-wrap")) {
      globalSearchPop.classList.add("sk-hidden");
    }
  });

  // Wire 1-Click Rapid Sponsor Auto-Layout (Clean/Factory · Team Endurance · Full Grid · Re-barajar · Restaurar anclaje)
  const getLiveLuminanceMap = () => {
    const hood = sampleSlotMeanLuminance("hood");
    const side = sampleSlotMeanLuminance("sides_lr");
    const wing = sampleSlotMeanLuminance("rear_wing");
    const bumper = sampleSlotMeanLuminance("bumpers");
    const windshield = sampleSlotMeanLuminance("windshield");
    return {
      ...(hood !== null ? { hood: hood / 255 } : {}),
      ...(side !== null ? { side_l: side / 255, side_r: side / 255 } : {}),
      ...(wing !== null ? { wing: wing / 255 } : {}),
      ...(bumper !== null ? { bumper: bumper / 255 } : {}),
      ...(windshield !== null ? { windshield: windshield / 255 } : {}),
    };
  };

  densityProfileBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const profile = (btn.dataset.densityProfile || "team_endurance") as SponsorDensityProfile;
      densityProfileBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      const res = generateSponsorAutoLayout(profile, activeCarZones, liveryhausAssets, {
        existingLayers: layersStore.getState().present,
        multiLayer: allowMultipleInSlot,
        liveLuminance: getLiveLuminanceMap(),
      });
      layersStore.dispatch({ type: "INIT", layers: res.layers });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
      setSlotStatus(res.summary);
    });
  });

  shuffleSponsorsBtn?.addEventListener("click", () => {
    shuffleStep++;
    const res = shuffleSponsorPositions(layersStore.getState().present, activeCarZones, shuffleStep);
    layersStore.dispatch({ type: "INIT", layers: res.layers });
    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    setSlotStatus(res.summary);
  });

  restoreAnchorsBtn?.addEventListener("click", () => {
    const res = restoreTemplateAnchors(layersStore.getState().present, activeCarZones);
    layersStore.dispatch({ type: "INIT", layers: res.layers });
    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    setSlotStatus(res.summary);
  });

  // Wire Parametric Base Layouts (Split Aero, Endurance Band, Heritage Stripes, Stealth Accent) strictly below sponsors
  const applyActiveParametricLayout = () => {
    const hasImportedBase = layersStore.getState().present.some((l) => l.kind === "base" && l.sourceTag === "imported");
    const angleDeg = Number(layoutAngleRange?.value ?? -16);
    const thickness = Number(layoutThicknessRange?.value ?? 0.14);
    const contrast = Number(layoutContrastRange?.value ?? 0.85);
    const finish = (layoutFinishSel?.value || "satin") as "matte" | "satin" | "gloss" | "metallic";
    const accentTone = (layoutAccentSel?.value || "emerald") as AccentTone;

    const aOut = document.getElementById("skLayoutAngleVal");
    const tOut = document.getElementById("skLayoutThicknessVal");
    const cOut = document.getElementById("skLayoutContrastVal");
    if (aOut) aOut.textContent = `${angleDeg}°`;
    if (tOut) tOut.textContent = `${Math.round(thickness * 100)}%`;
    if (cOut) cOut.textContent = `${Math.round(contrast * 100)}%`;

    const compiled = compileLayoutPresetToLayers(
      activeLayoutPreset,
      { angleDeg, thickness, contrast, finish, accentTone },
      activeCarZones,
      { preserveImportedBase: hasImportedBase },
    );
    const merged = mergeLayoutBelowSponsors(layersStore.getState().present, compiled.layers);
    layersStore.dispatch({ type: "INIT", layers: merged });
    persistLayers();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
  };

  layoutPresetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeLayoutPreset = (btn.dataset.layoutPreset || "split_aero") as LayoutPresetId;
      layoutPresetBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      applyActiveParametricLayout();
      setSlotStatus(`Layout base ${activeLayoutPreset} aplicado bajo las capas de sponsors.`);
    });
  });

  [layoutAngleRange, layoutThicknessRange, layoutContrastRange, layoutFinishSel, layoutAccentSel].forEach((el) => {
    el?.addEventListener("input", applyActiveParametricLayout);
    el?.addEventListener("change", applyActiveParametricLayout);
  });

  // Wire Prompt-to-Pack AI Chatbot (generates 3 coherent editable variants in IndexedDB)
  const renderPackVariantButtons = (pack: GeneratedLiveryPack, activeVariantId: string) => {
    if (!packVariantsGrid) return;
    packVariantsGrid.classList.remove("sk-hidden");
    packVariantsGrid.innerHTML = "";
    for (const v of pack.variants) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `sk-cad-chip${v.id === activeVariantId ? " is-active" : ""}`;
      b.dataset.packVariant = v.id;
      b.textContent = `${v.label} (${v.finish})`;
      b.addEventListener("click", () => {
        layersStore.dispatch({ type: "INIT", layers: v.layers.map((l) => ({ ...l })) });
        persistLayers();
        renderSlotsGrid();
        renderActiveLayerTab();
        renderPreExportAudit();
        triggerStudioRedraw();
        renderPackVariantButtons(pack, v.id);
        renderAiCardSummary({
          paletteAndFinish: `Pack #${pack.plan.teamNumber} · ${v.label} (${v.finish})`,
          zonesLine: `Layout: ${v.layoutId} · ${v.layers.length} capas editables (IndexedDB)`,
          collisionLine: v.validation.ok ? "Trading Paints OK · safe-zone >= 15 %" : `Avisos: ${v.validation.issues.length}`,
        });
      });
      packVariantsGrid.appendChild(b);
    }
  };

  generatePack3Btn?.addEventListener("click", async () => {
    const prompt = aiPromptInput?.value.trim() || `#16 endurance ${activeCarZones.displayName} con MUNTRUME y liveryhaus`;
    const pack = generateLiveryPack(prompt, activeCarZones, liveryhausAssets);
    await saveLiveryPackToIndexedDb(pack);
    if (pack.plan.carId !== activeCarId) {
      await selectStudioCar(pack.plan.carId, true);
    }
    const primary = pack.variants[0];
    layersStore.dispatch({ type: "INIT", layers: primary.layers.map((l) => ({ ...l })) });
    persistLayers();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    renderPackVariantButtons(pack, primary.id);
    renderAiCardSummary({
      paletteAndFinish: `Pack 3 variantes guardado en IndexedDB (#${pack.plan.teamNumber} · ${pack.plan.style})`,
      zonesLine: `Variantes: Principal · Oscura/Nocturna · Limpia/Media (${primary.layers.length} capas editables)`,
      collisionLine: primary.validation.ok ? "Trading Paints OK · safe-zone >= 15 % · mirrorX OFF" : primary.validation.summary,
    });
  });

  // Wire Auto-colocar al cambiar coche toggle (ON by default)
  autoPlaceToggleChk?.addEventListener("change", () => {
    autoPlaceOnCarChange = Boolean(autoPlaceToggleChk.checked);
    setSlotStatus(
      autoPlaceOnCarChange
        ? "Auto-colocador activo: al cambiar coche o importar plantilla se colocan MUNTRUME, Liveryhaus, serie y marca."
        : "Auto-colocador en modo manual.",
    );
  });

  // Wire 1-click Finish Presets (Mate / Satinado / Brillo / Metálico -> preview + car_spec)
  quickFinishBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = (btn.dataset.quickFinish || "satin") as "matte" | "satin" | "gloss" | "metallic";
      activeQuickFinish = f;
      quickFinishBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      if (layoutFinishSel) layoutFinishSel.value = f;
      // Sync to native studio-app.ts finish preset button so 3D PBR + car_spec stay in sync
      const nativePresetBtn = document.querySelector<HTMLButtonElement>(`[data-finish-preset="${f}"]`);
      nativePresetBtn?.click();
      // Update any base/stripe layers finish metadata
      const cur = layersStore.getState().present.map((l) =>
        l.kind === "base" || l.kind === "stripe" ? { ...l, finish: f } : l,
      );
      layersStore.dispatch({ type: "INIT", layers: cur });
      persistLayers();
      triggerStudioRedraw();
      if (layerAutoFixNotice) {
        layerAutoFixNotice.textContent = `Acabado ${f} activo (preview + car_spec_${activeCarZones.carId}.tga sincronizado).`;
      }
    });
  });

  // Wire Auto-corregir solapes button in Tab 2 with 1-line summary
  autoFixOverlapsBtn?.addEventListener("click", () => {
    const logs = autoFixAllExportIssues();
    const oneLine = logs[0] || "Todas las capas respetan safe-zone >= 15 % y dorsales.";
    if (layerAutoFixNotice) layerAutoFixNotice.textContent = `Auto-corregir solapes: ${oneLine}`;
    setSlotStatus(`Auto-corregir solapes: ${oneLine}`);
  });

  // Index local templates with hash dedup when folder input changes (preserves saved skins!)
  localKitsFolderInput?.addEventListener("change", async () => {
    const files = Array.from(localKitsFolderInput.files || []);
    if (files.length === 0) return;
    const res = await indexLocalTemplateFiles(files);
    if (localKitsBadge) localKitsBadge.textContent = res.summary;
    const resolved = await resolveCarUvZonesCascade(activeCarId);
    updateCarHeaderMetadata(resolved.zones, resolved.badgeText, resolved.isPartial);
    if (autoPlaceOnCarChange) {
      const placed = autoPlaceDefaultSponsors(activeCarId, resolved.zones, MMT_BRAND_ASSETS, liveryhausAssets, {
        existingLayers: layersStore.getState().present,
        multiLayer: allowMultipleInSlot,
        liveLuminance: getLiveLuminanceMap(),
      });
      layersStore.dispatch({ type: "INIT", layers: placed.layers });
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
    }
  });

  // Wire Tab 1 controls
  clearBadgesBtn?.addEventListener("click", () => {
    layersStore.dispatch({ type: "CLEAR_SPONSORS" });
    persistLayers();
    const nativeClear = document.getElementById("skClearAllDecalsBtn") as HTMLButtonElement | null;
    nativeClear?.click();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
    setSlotStatus("Insignias vaciadas en todos los slots.");
  });

  allowMultiChk?.addEventListener("change", () => {
    allowMultipleInSlot = Boolean(allowMultiChk.checked);
    setSlotStatus(
      allowMultipleInSlot
        ? "Modo múltiple activo: los nuevos logos se apilarán en el slot."
        : "Modo reemplazo activo: elegir un logo sustituye el anterior del slot.",
    );
  });

  sourceBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const src = btn.dataset.assetSource as AssetSourceId | undefined;
      if (!src) return;
      activeSource = src;
      sourceBtns.forEach((b) => {
        const on = b.dataset.assetSource === src;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      if (familyFilter) familyFilter.value = "all";
      renderAssetGrid();
    });
  });

  showAllFormatsChk?.addEventListener("change", () => {
    showAllFormats = Boolean(showAllFormatsChk.checked);
    renderAssetGrid();
  });

  contrastFilter?.addEventListener("change", renderAssetGrid);
  familyFilter?.addEventListener("change", renderAssetGrid);
  searchInput?.addEventListener("input", renderAssetGrid);

  // Wire Tab 3 controls (Exportar + Avanzado)
  const syncResolutionToStudio = (res: string) => {
    const resBtn = document.querySelector<HTMLButtonElement>(`[data-res-mode="${res}"]`);
    resBtn?.click();
  };

  exportResSel?.addEventListener("change", () => {
    syncResolutionToStudio(exportResSel.value || "2048");
  });

  document.querySelectorAll<HTMLButtonElement>("[data-res-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (exportResSel && (btn.dataset.resMode === "2048" || btn.dataset.resMode === "4096")) {
        exportResSel.value = btn.dataset.resMode;
      }
    });
  });

  const runFlattenedExport = (targetBtnId: string, formatLabel: string) => {
    const targetRes = exportResSel?.value || "2048";
    syncResolutionToStudio(targetRes);
    const nativeBtn = document.getElementById(targetBtnId) as HTMLButtonElement | null;
    if (nativeBtn) {
      nativeBtn.click();
      if (exportStatusEl) {
        exportStatusEl.textContent = `Aplanando ${formatLabel} (${targetRes}×${targetRes}) · compatible con Trading Paints.`;
      }
    }
  };

  exportPngBtn?.addEventListener("click", () => runFlattenedExport("skExportPngBtn", "PNG"));
  exportTgaBtn?.addEventListener("click", () => runFlattenedExport("skExportTgaBtn", "TGA"));

  exportTpZipBtn?.addEventListener("click", async () => {
    const canvas = document.getElementById("skUvCanvas") as HTMLCanvasElement | null;
    if (!canvas) return;
    const res = Number(exportResSel?.value) >= 4096 ? 4096 : 2048;
    const finish = inferBaseFinishFromLayers(layersStore.getState().present, activeQuickFinish);
    const custId = (document.getElementById("skCustomerId") as HTMLInputElement | null)?.value || "994512";
    if (exportStatusEl) exportStatusEl.textContent = `Empaquetando ZIP Trading Paints (${res}×${res}) en Worker...`;
    try {
      const { diffuseBlob, specBlob } = await exportCanvasOffThread(canvas, {
        format: "tga",
        resolution: res,
        includeSpecMap: Boolean(includeSpecChk?.checked),
        finish,
      });
      const validation = validateTradingPaintsReadiness(layersStore.getState().present, activeCarZones);
      const pack = await buildTradingPaintsZip({
        carId: activeCarZones.carId,
        displayName: activeCarZones.displayName,
        customerId: custId,
        format: "tga",
        resolution: res,
        finish,
        diffuseBlob,
        specBlob,
        layers: layersStore.getState().present,
        validation,
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(pack.blob);
      a.download = pack.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      if (exportStatusEl) exportStatusEl.textContent = `ZIP listo: ${pack.filename} (${res}px${specBlob ? " + car_spec" : ""}).`;
    } catch (err) {
      if (exportStatusEl) exportStatusEl.textContent = `Error ZIP: ${err instanceof Error ? err.message : String(err)}`;
    }
  });

  // ─── Visible Paint Base Layer (paint_base) Controls + Imported Base Mode Selector ───
  const primaryPicker = document.getElementById("skColorPrimary") as HTMLInputElement | null;
  const secondaryPicker = document.getElementById("skColorSecondary") as HTMLInputElement | null;
  const accentPicker = document.getElementById("skColorAccent") as HTMLInputElement | null;
  const primaryHexInput = document.getElementById("skPaintPrimaryHex") as HTMLInputElement | null;
  const secondaryHexInput = document.getElementById("skPaintSecondaryHex") as HTMLInputElement | null;
  const accentHexInput = document.getElementById("skPaintAccentHex") as HTMLInputElement | null;
  const quickPrimaryPicker = document.getElementById("skQuickPaintPrimary") as HTMLInputElement | null;
  const quickSecondaryPicker = document.getElementById("skQuickPaintSecondary") as HTMLInputElement | null;
  const quickAccentPicker = document.getElementById("skQuickPaintAccent") as HTMLInputElement | null;
  const quickPaintOpenBtn = document.getElementById("skQuickPaintOpenBtn") as HTMLButtonElement | null;
  const paintChannelBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-paint-channel]"));
  const paintSwatchBtns = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-paint-swatch]"));
  const importedBaseModeSel = document.getElementById("skImportedBaseModeSelect") as HTMLSelectElement | null;
  let activePaintChannel: "primary" | "secondary" | "accent" = "primary";

  const syncPaintInputsFromState = () => {
    if (primaryPicker) primaryPicker.value = currentPaintBase.primary;
    if (secondaryPicker) secondaryPicker.value = currentPaintBase.secondary;
    if (accentPicker) accentPicker.value = currentPaintBase.accent;
    if (primaryHexInput) primaryHexInput.value = currentPaintBase.primary.toUpperCase();
    if (secondaryHexInput) secondaryHexInput.value = currentPaintBase.secondary.toUpperCase();
    if (accentHexInput) accentHexInput.value = currentPaintBase.accent.toUpperCase();
    if (quickPrimaryPicker) quickPrimaryPicker.value = currentPaintBase.primary;
    if (quickSecondaryPicker) quickSecondaryPicker.value = currentPaintBase.secondary;
    if (quickAccentPicker) quickAccentPicker.value = currentPaintBase.accent;
    if (importedBaseModeSel) importedBaseModeSel.value = currentImportedBaseMode;
  };

  const applyPaintBasePatch = (patch: Partial<PaintBaseConfig>, notifyNative = true) => {
    paintBaseTouched = true;
    currentPaintBase = {
      primary: patch.primary ? normalizeHexColor(patch.primary, currentPaintBase.primary) : currentPaintBase.primary,
      secondary: patch.secondary ? normalizeHexColor(patch.secondary, currentPaintBase.secondary) : currentPaintBase.secondary,
      accent: patch.accent ? normalizeHexColor(patch.accent, currentPaintBase.accent) : currentPaintBase.accent,
      finish: (patch.finish || currentPaintBase.finish) as PaintBaseFinish,
    };
    activeQuickFinish = currentPaintBase.finish;
    layersStore.dispatch({ type: "SET_PAINT_BASE", patch: currentPaintBase });
    syncPaintInputsFromState();

    if (notifyNative) {
      suppressNativeColorSync = true;
      try {
        if (patch.primary && primaryPicker) primaryPicker.dispatchEvent(new Event("input", { bubbles: true }));
        if (patch.secondary && secondaryPicker) secondaryPicker.dispatchEvent(new Event("input", { bubbles: true }));
        if (patch.accent && accentPicker) accentPicker.dispatchEvent(new Event("input", { bubbles: true }));
        if (!patch.primary && !patch.secondary && !patch.accent && primaryPicker) {
          primaryPicker.dispatchEvent(new Event("input", { bubbles: true }));
        }
      } finally {
        suppressNativeColorSync = false;
      }
    }

    if (patch.finish) {
      quickFinishBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.quickFinish === patch.finish));
      if (layoutFinishSel) layoutFinishSel.value = patch.finish;
      document.querySelector<HTMLButtonElement>(`[data-finish-preset="${patch.finish}"]`)?.click();
    }

    persistLayers();
    renderActiveLayerTab();
    console.info("[MMT-Skins] paint_base", {
      primary: currentPaintBase.primary,
      secondary: currentPaintBase.secondary,
      accent: currentPaintBase.accent,
      finish: currentPaintBase.finish,
      importedBaseMode: currentImportedBaseMode,
      fillStyle: currentPaintBase.primary,
    });
  };

  primaryPicker?.addEventListener("input", () => {
    if (suppressNativeColorSync) return;
    applyPaintBasePatch({ primary: primaryPicker.value }, false);
  });
  secondaryPicker?.addEventListener("input", () => {
    if (suppressNativeColorSync) return;
    applyPaintBasePatch({ secondary: secondaryPicker.value }, false);
  });
  accentPicker?.addEventListener("input", () => {
    if (suppressNativeColorSync) return;
    applyPaintBasePatch({ accent: accentPicker.value }, false);
  });

  quickPrimaryPicker?.addEventListener("input", () => applyPaintBasePatch({ primary: quickPrimaryPicker.value }, true));
  quickSecondaryPicker?.addEventListener("input", () => applyPaintBasePatch({ secondary: quickSecondaryPicker.value }, true));
  quickAccentPicker?.addEventListener("input", () => applyPaintBasePatch({ accent: quickAccentPicker.value }, true));

  primaryHexInput?.addEventListener("change", () => applyPaintBasePatch({ primary: primaryHexInput.value }, true));
  secondaryHexInput?.addEventListener("change", () => applyPaintBasePatch({ secondary: secondaryHexInput.value }, true));
  accentHexInput?.addEventListener("change", () => applyPaintBasePatch({ accent: accentHexInput.value }, true));

  paintChannelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const ch = btn.dataset.paintChannel as "primary" | "secondary" | "accent" | undefined;
      if (!ch) return;
      activePaintChannel = ch;
      paintChannelBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
    });
  });

  paintSwatchBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const hex = btn.dataset.paintSwatch;
      if (!hex) return;
      applyPaintBasePatch({ [activePaintChannel]: hex }, true);
    });
  });

  quickPaintOpenBtn?.addEventListener("click", () => {
    setTab("layers");
    const pane = tabPanels.layers;
    if (pane) pane.scrollTo({ top: 0, behavior: "smooth" });
  });

  importedBaseModeSel?.addEventListener("change", () => {
    const mode = (importedBaseModeSel.value || "paint_plus_decals") as ImportedBaseMode;
    currentImportedBaseMode = mode;
    paintBaseTouched = true;
    layersStore.dispatch({ type: "SET_IMPORTED_BASE_MODE", mode });
    if (importGhostChk) importGhostChk.checked = mode === "ghost_30";
    persistLayers();
    renderActiveLayerTab();
    triggerStudioRedraw();
    console.info("[MMT-Skins] imported_base_mode", { mode, fillStyle: currentPaintBase.primary });
  });

  // Unified Capture-Phase Placement for + Texto and + Subir PNG/SVG (all decals in single layersStore!)
  const addTextDecalBtn = document.getElementById("skAddTextDecal") as HTMLButtonElement | null;
  const uploadLogoFileInput = document.getElementById("skUploadLogoInput") as HTMLInputElement | null;

  addTextDecalBtn?.addEventListener(
    "click",
    (ev) => {
      ev.stopImmediatePropagation();
      ev.preventDefault();
      const txtEl = document.getElementById("skCustomTextInput") as HTMLInputElement | null;
      const colorEl = document.getElementById("skCustomTextColor") as HTMLInputElement | null;
      const zoneEl = document.getElementById("skCustomZoneSelect") as HTMLSelectElement | null;
      const txt = txtEl?.value.trim() || "MUNTRUME";
      const color = normalizeHexColor(colorEl?.value || "#ffffff", "#ffffff");
      const slotId = mapCustomZoneChoiceToSlot(zoneEl?.value || "auto", activeSlotId);
      const slot = getSponsorSlotById(slotId);
      const uvSlot = mapStudioSlotToUvSlot(slot.id);
      const safePlaced = placeSponsorSafely(activeCarZones, uvSlot, {
        id: `txt-${Date.now()}`,
        name: `Texto: ${txt}`,
        file: `${txt}.svg`,
        width: 1200,
        height: 220,
        proportion: "wordmark",
        requestedScale: 0.9,
        requestedMirrorX: false,
      });
      const fitted = autoFitSponsorLayer(
        {
          slotId: slot.id,
          assetWidth: 1200,
          assetHeight: 220,
          scale: safePlaced.scale,
          scaleY: safePlaced.scale,
          offsetX: 0,
          offsetY: slot.defaultOffsetY || 0,
          rotationDeg: 0,
          lockRatio: true,
        },
        activeCarZones.numberPlates.length > 0 ? activeCarZones.numberPlates : DEFAULT_NUMBER_ZONES,
      );
      const newLayer: StudioLayer = {
        id: `decal-txt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Texto: ${txt}`,
        kind: "decal",
        slot: slot.id,
        blendMode: "source-over",
        opacity: 1,
        transform: {
          x: fitted.offsetX,
          y: fitted.offsetY,
          scaleX: fitted.scale,
          scaleY: fitted.scale,
          rotation: 0,
          mirrorX: false,
        },
        visible: true,
        locked: false,
        src: makeVectorTextDecalSvg(txt, color),
        tintColor: color,
        textContent: txt,
        mirrorSymmetry: slot.id === "sides_lr",
        flipText: false,
        assetWidth: 1200,
        assetHeight: 220,
        assetFile: `${txt}-wordmark.svg`,
        sourceTag: "mmt",
      };
      layersStore.dispatch({ type: "ADD_LAYER", layer: newLayer, replaceSlot: false, insertAboveImportedBase: true });
      activeSlotId = slot.id;
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
      setSlotStatus(`Texto "${txt}" colocado en ${slot.label} (editable y arrastrable en UV).`);
    },
    { capture: true },
  );

  uploadLogoFileInput?.addEventListener(
    "change",
    (ev) => {
      const file = uploadLogoFileInput.files && uploadLogoFileInput.files[0];
      if (!file) return;
      ev.stopImmediatePropagation();
      const zoneEl = document.getElementById("skCustomZoneSelect") as HTMLSelectElement | null;
      const slotId = mapCustomZoneChoiceToSlot(zoneEl?.value || "auto", activeSlotId);
      const slot = getSponsorSlotById(slotId);
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || "");
        if (!dataUrl) return;
        let w = 1024;
        let h = 256;
        try {
          const img = await loadImage(dataUrl);
          w = img.naturalWidth || w;
          h = img.naturalHeight || h;
        } catch {
          /* fallback dimensions */
        }
        const fitted = autoFitSponsorLayer(
          {
            slotId: slot.id,
            assetWidth: w,
            assetHeight: h,
            scale: 0.9,
            scaleY: 0.9,
            offsetX: 0,
            offsetY: slot.defaultOffsetY || 0,
            rotationDeg: 0,
            lockRatio: true,
          },
          activeCarZones.numberPlates.length > 0 ? activeCarZones.numberPlates : DEFAULT_NUMBER_ZONES,
        );
        const newLayer: StudioLayer = {
          id: `decal-up-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: file.name.replace(/\.[^.]+$/, ""),
          kind: "decal",
          slot: slot.id,
          blendMode: "source-over",
          opacity: 1,
          transform: {
            x: fitted.offsetX,
            y: fitted.offsetY,
            scaleX: fitted.scale,
            scaleY: fitted.scale,
            rotation: 0,
            mirrorX: false,
          },
          visible: true,
          locked: false,
          src: dataUrl,
          mirrorSymmetry: slot.id === "sides_lr",
          flipText: false,
          assetWidth: w,
          assetHeight: h,
          assetFile: file.name,
          sourceTag: "imported",
        };
        layersStore.dispatch({ type: "ADD_LAYER", layer: newLayer, replaceSlot: false, insertAboveImportedBase: true });
        activeSlotId = slot.id;
        persistLayers();
        renderSlotsGrid();
        renderActiveLayerTab();
        renderPreExportAudit();
        triggerStudioRedraw();
        setSlotStatus(`Logo "${newLayer.name}" colocado en ${slot.label} (arrastrable en UV).`);
      };
      reader.readAsDataURL(file);
      uploadLogoFileInput.value = "";
    },
    { capture: true },
  );

  // Sync quickFinishBtns to paint_base
  quickFinishBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = (btn.dataset.quickFinish || "satin") as PaintBaseFinish;
      applyPaintBasePatch({ finish: f }, false);
    });
  });

  importSkinInput?.addEventListener("change", async () => {
    const file = importSkinInput.files && importSkinInput.files[0];
    if (!file) return;
    if (importSkinStatus) importSkinStatus.textContent = `Importando ${file.name} en local...`;
    try {
      const wantGhost = Boolean(importGhostChk?.checked);
      const imported = await importExistingSkinFile(file, {
        asGhostReference: wantGhost,
      });
      currentImportedBaseMode = wantGhost ? "ghost_30" : "paint_plus_decals";
      const taggedImported: StudioLayer = {
        ...imported.layer,
        importedBaseMode: currentImportedBaseMode,
        blendMode: currentImportedBaseMode === "paint_plus_decals" ? "multiply" : "source-over",
        opacity: currentImportedBaseMode === "ghost_30" ? 0.3 : 1,
      };
      layersStore.dispatch({ type: "ADD_LAYER", layer: taggedImported, insertAboveImportedBase: false });
      if (autoPlaceOnCarChange) {
        const placed = autoPlaceDefaultSponsors(activeCarId, activeCarZones, MMT_BRAND_ASSETS, liveryhausAssets, {
          existingLayers: layersStore.getState().present,
          multiLayer: allowMultipleInSlot,
          liveLuminance: getLiveLuminanceMap(),
        });
        layersStore.dispatch({ type: "INIT", layers: ensurePaintBaseLayer(placed.layers, currentPaintBase) });
      }
      syncPaintInputsFromState();
      persistLayers();
      renderSlotsGrid();
      renderActiveLayerTab();
      renderPreExportAudit();
      triggerStudioRedraw();
      if (importSkinStatus) {
        importSkinStatus.textContent = `Capa editable creada (${imported.width}×${imported.height}, ${imported.sourceFormat.toUpperCase()}) · modo ${currentImportedBaseMode}.`;
      }
    } catch (err) {
      if (importSkinStatus) {
        importSkinStatus.textContent = `Error importando skin: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    importSkinInput.value = "";
  });

  fileInput?.addEventListener("change", () => {
    const f = fileInput.files && fileInput.files[0];
    if (f) {
      void handleZipImport(f);
      fileInput.value = "";
    }
  });

  loadLiveryhausBtn?.addEventListener("click", () => {
    void loadLiveryhausOfficial();
  });

  clearLocalDataProxyBtn?.addEventListener("click", () => {
    currentPaintBase = { ...DEFAULT_PAINT_BASE };
    currentImportedBaseMode = "paint_plus_decals";
    layersStore.dispatch({ type: "INIT", layers: ensurePaintBaseLayer([], currentPaintBase), selectedLayerId: null });
    void clearStudioStateInIndexedDb();
    try {
      localStorage.removeItem(STORAGE_LAYERS_KEY);
      localStorage.removeItem(STORAGE_VARIANTS_KEY);
    } catch {
      /* ignore */
    }
    const footerClearBtn = document.getElementById("skClearLocalDataBtn") as HTMLButtonElement | null;
    footerClearBtn?.click();
    syncPaintInputsFromState();
    renderSlotsGrid();
    renderActiveLayerTab();
    renderPreExportAudit();
    triggerStudioRedraw();
  });

  // Expose read-only dev verification hook for IndexedDB & canvas state checks
  (window as unknown as Record<string, unknown>).__mmtSkinsDebug = {
    getState: () => layersStore.getState(),
    getPaintBase: () => getPaintBaseRenderState(),
    loadIndexedDb: (carId?: string) => loadStudioStateFromIndexedDb(carId || activeCarIdForPersistence),
  };

  // Respect ?sponsor=liveryhaus deep-link from muntru.me/sponsors
  try {
    const spParam = new URLSearchParams(window.location.search).get("sponsor");
    if (spParam === "liveryhaus") {
      activeSource = "liveryhaus";
    }
  } catch {
    /* ignore */
  }

  // Boot initial state
  syncPaintInputsFromState();
  renderSubcategoryChips();
  renderCarSelectorOptions();
  setTab("slots");
  renderSlotsGrid();
  renderActiveLayerTab();
  renderPreExportAudit();
  void loadUvRoster();
  void selectStudioCar(activeCarId, false);
  void loadLiveryhausOfficial();
  setTimeout(() => applySlotAutoContrast(activeSlotId, false), 550);
}
