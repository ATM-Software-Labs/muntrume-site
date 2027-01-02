import { BUILTIN_DECALS } from "./catalog";
import { compilePattern116ToVectorRecipe } from "./patterns-110-catalog";
import { DEFAULT_STAMPS } from "./stamps-library";
import { renderFreeformVectorRecipe } from "./vector-ai-engine";
import { maxDecalSpanFactor, uprightTextRotation } from "./zone-decal-templates";
import { getPaintBaseRenderState, renderSponsorZipLayersToContext } from "./sponsor-zip-manager";
import {
  DEFAULT_PBR_STUDIO_FX,
  getCachedCarAoImage,
  renderAoAndPanelLinesOverlay,
  renderEnduranceGrimeOverlay,
  renderMicroTextureAlbedo,
  renderMicroTextureSpecMap,
} from "./pbr-studio-fx";
import type { DecalLayer, FinishType, NumberPlateMode, PaletteConfig, PatternStyle, SkinDesignState, SurfaceTexture, ZoneKey, ZoneRect } from "./types";

export interface ReservedGuideBox {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

export interface CompositeOptions {
  size: number;
  templateCanvas?: HTMLCanvasElement | null;
  partsOverlayCanvas?: HTMLCanvasElement | null;
  /** Optional official iRacing Car Pattern RGB layer from a locally loaded PSD */
  psdPatternCanvas?: HTMLCanvasElement | null;
  /** Optional imported finished skin (.TGA/.PNG/.PSD) edited as the base paint layer */
  importedSkinCanvas?: HTMLCanvasElement | null;
  restrictedPlates?: ReservedGuideBox[];
  seriesSlots?: ReservedGuideBox[];
  showTemplateOverlay?: boolean;
  templateOpacity?: number;
  showZonesOverlay?: boolean;
  showNumberZonesOverlay?: boolean;
  selectedZone?: ZoneKey | null;
  selectedDecalId?: string | null;
  forExport?: boolean;
  /** When true (3D WebGL preview), omits 2D iRacing Car_Mandatory & full-UV 2D sticker sheets so no stray lights/grilles/banners bleed onto approximate 3D panels */
  for3dPreview?: boolean;
  /** Override number rendering mode (used by exporter to generate both clean car_<id>.tga and stamped car_num_<id>.tga) */
  numberModeOverride?: NumberPlateMode;
}

const imageCache = new Map<string, HTMLImageElement>();

let activeImportedSkinCanvas: HTMLCanvasElement | null = null;
let activeImportedSkinName = "";
let activeKitMandatoryCanvas: HTMLCanvasElement | null = null;

export function setImportedBaseSkin(canvas: HTMLCanvasElement | null, filename = ""): void {
  activeImportedSkinCanvas = canvas;
  activeImportedSkinName = canvas ? filename : "";
}

export function setKitCarMandatoryCanvas(canvas: HTMLCanvasElement | null): void {
  activeKitMandatoryCanvas = canvas;
}

export function getImportedBaseSkin(): { canvas: HTMLCanvasElement | null; filename: string } {
  return { canvas: activeImportedSkinCanvas, filename: activeImportedSkinName };
}

/**
 * Samples the average paint color around the outer perimeter of a normalized UV box
 * so the smart "Tapar logo" patch tool blends seamlessly with the surrounding bodywork.
 */
export function sampleSurroundingPaintColor(
  u: number,
  v: number,
  w: number,
  h: number,
  fallback = "#111827",
): string {
  const src = activeImportedSkinCanvas;
  if (!src || src.width < 4 || src.height < 4) return fallback;
  const ctx = src.getContext("2d", { willReadFrequently: true });
  if (!ctx) return fallback;
  const W = src.width;
  const H = src.height;
  const x0 = Math.max(0, Math.min(W - 1, Math.round((u - w * 0.55) * W)));
  const x1 = Math.max(0, Math.min(W - 1, Math.round((u + w * 0.55) * W)));
  const y0 = Math.max(0, Math.min(H - 1, Math.round((v - h * 0.55) * H)));
  const y1 = Math.max(0, Math.min(H - 1, Math.round((v + h * 0.55) * H)));
  let rSum = 0, gSum = 0, bSum = 0, count = 0;
  const samplePt = (px: number, py: number) => {
    const d = ctx.getImageData(px, py, 1, 1).data;
    if (d[3] > 20) {
      rSum += d[0];
      gSum += d[1];
      bSum += d[2];
      count++;
    }
  };
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const sx = Math.round(x0 + (x1 - x0) * t);
    const sy = Math.round(y0 + (y1 - y0) * t);
    samplePt(sx, y0);
    samplePt(sx, y1);
    samplePt(x0, sy);
    samplePt(x1, sy);
  }
  if (!count) return fallback;
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(rSum / count)}${toHex(gSum / count)}${toHex(bSum / count)}`;
}

function loadRawImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadImageCached(key: string, src: string): Promise<HTMLImageElement | null> {
  const existing = imageCache.get(key);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return existing;
  }

  // Ensure external SVGs without explicit width/height render crisply on <canvas>
  if (/\.svg(?:[?#].*)?$/i.test(src) && !src.startsWith("data:")) {
    try {
      const resp = await fetch(src);
      if (resp.ok) {
        let svgText = await resp.text();
        // Unwrap <image href="...webp"/> wrappers directly to their real raster asset
        const wrappedRaster = svgText.match(/<image[^>]+href=["']([^"']+\.(?:webp|png|jpg|jpeg))["']/i);
        if (wrappedRaster && wrappedRaster[1]) {
          const baseDir = src.slice(0, src.lastIndexOf("/") + 1);
          const rasterUrl = wrappedRaster[1].startsWith("/") || /^https?:/.test(wrappedRaster[1])
            ? wrappedRaster[1]
            : `${baseDir}${wrappedRaster[1]}`;
          const rImg = await loadRawImage(rasterUrl);
          if (rImg && rImg.naturalWidth > 0) {
            imageCache.set(key, rImg);
            return rImg;
          }
        }
        // Inject explicit width/height from viewBox if missing so naturalWidth/Height are always exact
        if (!/\bwidth\s*=/i.test(svgText.slice(0, 260)) || !/\bheight\s*=/i.test(svgText.slice(0, 260))) {
          const vb = svgText.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
          const w = vb ? Math.max(64, Math.round(Number(vb[1]) * 4)) : 512;
          const h = vb ? Math.max(64, Math.round(Number(vb[2]) * 4)) : 512;
          svgText = svgText.replace(/<svg\b/i, `<svg width="${w}" height="${h}"`);
        }
        const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
        const sImg = await loadRawImage(dataUrl);
        if (sImg && sImg.naturalWidth > 0) {
          imageCache.set(key, sImg);
          return sImg;
        }
      }
    } catch {
      // Fall through to standard image load
    }
  }

  const img = await loadRawImage(src);
  if (img && img.naturalWidth > 0) {
    imageCache.set(key, img);
    return img;
  }
  return null;
}

function ensureCrispSvgSize(svg: string): string {
  if (/\bwidth\s*=/i.test(svg.slice(0, 260)) && /\bheight\s*=/i.test(svg.slice(0, 260))) {
    return svg;
  }
  const vb = svg.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  let w = vb ? Number(vb[1]) : 512;
  let h = vb ? Number(vb[2]) : 512;
  if (w > 0 && h > 0) {
    const targetMax = 1600;
    const scale = targetMax / Math.max(w, h);
    w = Math.max(128, Math.round(w * scale));
    h = Math.max(128, Math.round(h * scale));
  } else {
    w = 1024;
    h = 1024;
  }
  return svg.replace(/<svg\b/i, `<svg width="${w}" height="${h}"`);
}

const LEGACY_BUILTIN_ID_MAP: Record<string, string> = {
  "slot-etoro": "etoro-wordmark",
  "slot-etoro-badge": "etoro-badge",
  "mmt-etoro-clean": "etoro-badge",
  "slot-atm-labs": "atm-labs",
  "slot-atm-labs-dark": "atm-labs",
  "mmt-atm-software-labs": "atm-labs",
  "slot-imsa-light": "imsa-badge-light",
  "slot-imsa-emerald": "imsa-badge-emerald",
  "imsa-official": "imsa-badge-light",
  "ser-imsa": "imsa-badge-light",
  "ser-imsa-emerald": "imsa-badge-emerald",
  "ser-imsa-kit-light": "imsa-badge-light",
  "ser-imsa-kit-emerald": "imsa-badge-emerald",
  "ser-imsa-gtp": "imsa-badge-light",
  "ser-imsa-gtd-pro": "imsa-badge-light",
  "ser-imsa-gtd": "imsa-badge-emerald",
};

function getDecalSource(decal: DecalLayer): { key: string; src: string } | null {
  if (decal.kind === "custom" && decal.dataUrl) {
    return { key: `custom:${decal.id}:${decal.dataUrl.slice(0, 48)}`, src: decal.dataUrl };
  }
  if (decal.kind === "builtin" && decal.assetId) {
    const resolvedId = LEGACY_BUILTIN_ID_MAP[decal.assetId] || decal.assetId;
    const stamp = DEFAULT_STAMPS.find((s) => s.id === resolvedId);
    if (stamp) {
      const svg = ensureCrispSvgSize(stamp.svg(decal.color || "#00e699"));
      const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      return { key: `stamp:${stamp.id}:${decal.color}`, src: encoded };
    }
    const asset = BUILTIN_DECALS.find((b) => b.id === resolvedId);
    if (!asset) return null;
    const svg = ensureCrispSvgSize(asset.svg(decal.color || "#ffffff"));
    const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return { key: `builtin:${asset.id}:${decal.color}`, src: encoded };
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || "#000000").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const num = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return [16, 24, 36];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * If the user picks the same color for Primary & Secondary (monochrome livery),
 * derive a subtle tonal step so layered graphics remain sleek instead of vanishing.
 */
function resolveTonalSecondary(primary: string, secondary: string): string {
  const [r1, g1, b1] = hexToRgb(primary);
  const [r2, g2, b2] = hexToRgb(secondary);
  const diff = Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
  if (diff >= 18) return secondary;
  const lum = 0.299 * r1 + 0.587 * g1 + 0.114 * b1;
  const delta = lum > 140 ? -22 : 24;
  return rgbToHex(r1 + delta, g1 + delta, b1 + delta);
}

let psdPatternCacheKey = "";
let psdPatternCacheCanvas: HTMLCanvasElement | null = null;

/**
 * Recolors an official iRacing 3-channel RGB Car Pattern layer (Red = Primary, Green = Secondary, Blue = Accent)
 * purely client-side so local .PSD templates can use all 25 native car patterns with custom MMT palettes.
 */
function drawRecoloredPsdPattern(
  ctx: CanvasRenderingContext2D,
  patternCanvas: HTMLCanvasElement,
  palette: PaletteConfig,
  size: number,
  patternTag: string,
): void {
  const workSize = Math.min(size, 1024);
  const key = `${patternTag}:${workSize}:${palette.primary}:${palette.secondary}:${palette.accent}`;
  if (psdPatternCacheKey !== key || !psdPatternCacheCanvas) {
    const tmp = document.createElement("canvas");
    tmp.width = workSize;
    tmp.height = workSize;
    const tctx = tmp.getContext("2d", { willReadFrequently: true });
    if (!tctx) return;
    tctx.drawImage(patternCanvas, 0, 0, workSize, workSize);
    const img = tctx.getImageData(0, 0, workSize, workSize);
    const data = img.data;
    const [r1, g1, b1] = hexToRgb(palette.primary);
    const [r2, g2, b2] = hexToRgb(palette.secondary);
    const [r3, g3, b3] = hexToRgb(palette.accent);

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 8) {
        data[i] = r1;
        data[i + 1] = g1;
        data[i + 2] = b1;
        data[i + 3] = 255;
        continue;
      }
      const wR = data[i] / 255;
      const wG = data[i + 1] / 255;
      const wB = data[i + 2] / 255;
      const sum = wR + wG + wB;
      if (sum < 0.04) {
        data[i] = r1;
        data[i + 1] = g1;
        data[i + 2] = b1;
      } else {
        const inv = sum > 1 ? 1 / sum : 1;
        const nR = wR * inv;
        const nG = wG * inv;
        const nB = wB * inv;
        const rem = Math.max(0, 1 - (nR + nG + nB));
        data[i] = Math.min(255, Math.round(r1 * (nR + rem) + r2 * nG + r3 * nB));
        data[i + 1] = Math.min(255, Math.round(g1 * (nR + rem) + g2 * nG + g3 * nB));
        data[i + 2] = Math.min(255, Math.round(b1 * (nR + rem) + b2 * nG + b3 * nB));
      }
      data[i + 3] = 255;
    }
    tctx.putImageData(img, 0, 0);
    psdPatternCacheCanvas = tmp;
    psdPatternCacheKey = key;
  }

  ctx.save();
  ctx.drawImage(psdPatternCacheCanvas, 0, 0, size, size);
  ctx.restore();
}

/**
 * Authentic diagonal 2×2 twill carbon fiber weave (never looks like a transparency checkerboard).
 */
function drawCarbonPattern(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, scalePx: number): void {
  const tile = document.createElement("canvas");
  const s = Math.max(8, Math.min(16, Math.round(scalePx)));
  tile.width = s;
  tile.height = s;
  const tctx = tile.getContext("2d");
  if (!tctx) return;

  // Fine diagonal 2x2 twill weave lines instead of blocky 50% checkerboard squares
  tctx.strokeStyle = "rgba(0,0,0,0.11)";
  tctx.lineWidth = Math.max(1.2, s * 0.16);
  tctx.beginPath();
  tctx.moveTo(-s * 0.25, s * 0.75);
  tctx.lineTo(s * 0.75, -s * 0.25);
  tctx.moveTo(s * 0.25, s * 1.25);
  tctx.lineTo(s * 1.25, s * 0.25);
  tctx.stroke();

  tctx.strokeStyle = "rgba(255,255,255,0.045)";
  tctx.lineWidth = Math.max(1, s * 0.1);
  tctx.beginPath();
  tctx.moveTo(0, s * 0.5);
  tctx.lineTo(s * 0.5, 0);
  tctx.moveTo(s * 0.5, s);
  tctx.lineTo(s, s * 0.5);
  tctx.stroke();

  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawHalftoneDots(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: string,
  angleRad: number,
  density = 34,
): void {
  ctx.save();
  ctx.fillStyle = color;
  const step = size / density;
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  for (let gy = 0; gy <= density; gy++) {
    for (let gx = 0; gx <= density; gx++) {
      const u = gx / density;
      const v = gy / density;
      // Smooth diagonal wave intensity (0..1)
      const proj = (u - 0.5) * cos + (v - 0.5) * sin + 0.5;
      const t = Math.max(0, Math.min(1, (proj - 0.22) / 0.65));
      if (t <= 0.06) continue;
      const radius = step * 0.42 * Math.pow(t, 1.25);
      ctx.globalAlpha = 0.18 + t * 0.68;
      ctx.beginPath();
      ctx.arc(gx * step, gy * step, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawHexMeshTexture(ctx: CanvasRenderingContext2D, size: number, strokeColor: string, alpha = 0.16): void {
  const tile = document.createElement("canvas");
  const r = Math.max(7, Math.round(size / 88));
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  tile.width = Math.round(dx * 2);
  tile.height = Math.round(dy);
  const tctx = tile.getContext("2d");
  if (!tctx) return;

  tctx.strokeStyle = strokeColor;
  tctx.globalAlpha = alpha;
  tctx.lineWidth = Math.max(1, r * 0.14);

  const drawHex = (cx: number, cy: number) => {
    tctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i;
      const px = cx + r * Math.cos(ang);
      const py = cy + r * Math.sin(ang);
      if (i === 0) tctx.moveTo(px, py);
      else tctx.lineTo(px, py);
    }
    tctx.closePath();
    tctx.stroke();
  };

  drawHex(0, 0);
  drawHex(dx * 2, 0);
  drawHex(dx, dy / 2);
  drawHex(0, dy);
  drawHex(dx * 2, dy);

  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function drawSpeedLinesTexture(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  const tile = document.createElement("canvas");
  const s = Math.max(24, Math.round(size / 36));
  tile.width = s;
  tile.height = s;
  const tctx = tile.getContext("2d");
  if (!tctx) return;
  tctx.strokeStyle = color;
  tctx.globalAlpha = 0.11;
  tctx.lineWidth = Math.max(1.2, s * 0.07);
  tctx.beginPath();
  tctx.moveTo(-s * 0.25, s * 0.75);
  tctx.lineTo(s * 0.75, -s * 0.25);
  tctx.moveTo(s * 0.25, s * 1.25);
  tctx.lineTo(s * 1.25, s * 0.25);
  tctx.stroke();

  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function drawMetallicFlakeTexture(ctx: CanvasRenderingContext2D, size: number): void {
  const tile = document.createElement("canvas");
  const s = 64;
  tile.width = s;
  tile.height = s;
  const tctx = tile.getContext("2d");
  if (!tctx) return;
  // Deterministic fine metallic flake sparkle
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 140; i++) {
    const px = Math.floor(rand() * s);
    const py = Math.floor(rand() * s);
    const bright = rand() > 0.45;
    tctx.fillStyle = bright ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.09)";
    tctx.fillRect(px, py, 1.5, 1.5);
  }
  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function drawSurfaceTexture(ctx: CanvasRenderingContext2D, texture: SurfaceTexture | undefined, palette: PaletteConfig, size: number): void {
  if (!texture || texture === "none") return;
  if (texture === "carbon") {
    drawCarbonPattern(ctx, 0, 0, size, size, size / 112);
  } else if (texture === "hex-mesh") {
    drawHexMeshTexture(ctx, size, palette.detail || "#ffffff", 0.14);
  } else if (texture === "speed-lines") {
    drawSpeedLinesTexture(ctx, size, palette.detail || "#ffffff");
  } else if (texture === "metallic-flake") {
    drawMetallicFlakeTexture(ctx, size);
  }
}

function zonePx(z: ZoneRect, size: number): { x: number; y: number; w: number; h: number } {
  return { x: z.x * size, y: z.y * size, w: z.w * size, h: z.h * size };
}

function drawForgedCarbonTexture(ctx: CanvasRenderingContext2D, size: number, baseHex: string, accentHex: string): void {
  const tile = document.createElement("canvas");
  const s = 128;
  tile.width = s;
  tile.height = s;
  const tctx = tile.getContext("2d");
  if (!tctx) return;

  tctx.fillStyle = baseHex;
  tctx.fillRect(0, 0, s, s);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Organic Lamborghini-style forged carbon flakes (wraps seamlessly on any UV panel orientation)
  for (let i = 0; i < 85; i++) {
    const cx = rand() * s;
    const cy = rand() * s;
    const w = 10 + rand() * 20;
    const h = 5 + rand() * 11;
    const ang = rand() * Math.PI;
    const isLight = rand() > 0.45;
    tctx.save();
    tctx.translate(cx, cy);
    tctx.rotate(ang);
    tctx.fillStyle = isLight ? "rgba(255,255,255,0.085)" : "rgba(0,0,0,0.28)";
    tctx.beginPath();
    tctx.moveTo(-w * 0.5, -h * 0.3);
    tctx.lineTo(w * 0.45, -h * 0.5);
    tctx.lineTo(w * 0.5, h * 0.35);
    tctx.lineTo(-w * 0.35, h * 0.5);
    tctx.closePath();
    tctx.fill();
    tctx.restore();
  }

  // Subtle accent metallic flecks
  tctx.fillStyle = accentHex;
  tctx.globalAlpha = 0.08;
  for (let i = 0; i < 12; i++) {
    tctx.fillRect(rand() * s, rand() * s, 5 + rand() * 8, 2 + rand() * 3);
  }

  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function drawBrushedMetalTexture(ctx: CanvasRenderingContext2D, size: number): void {
  const tile = document.createElement("canvas");
  const s = 128;
  tile.width = s;
  tile.height = s;
  const tctx = tile.getContext("2d");
  if (!tctx) return;

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < s; y += 2) {
    const bright = rand() > 0.5;
    tctx.fillStyle = bright ? "rgba(255,255,255,0.055)" : "rgba(0,0,0,0.055)";
    tctx.fillRect(0, y, s, 1);
  }
  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

function normalizeUvSafePattern(p: PatternStyle): PatternStyle {
  switch (p) {
    case "endurance":
    case "apex-fade":
    case "clean-minimal":
    case "heritage-gulf":
      return "pearl-shift";
    case "carbon-stealth":
      return "carbon-exposed";
    case "geo-camo":
      return "stealth-camo";
    case "hex-tech":
      return "hex-stealth";
    case "sprint":
    case "tricolor":
    case "factory-chevron":
    case "lightning-drift":
      return "topo-flow";
    default:
      return p;
  }
}

function drawPatternCore(
  ctx: CanvasRenderingContext2D,
  rawPattern: PatternStyle,
  palette: PaletteConfig,
  size: number,
  carbonBase: boolean,
  surfaceTexture?: SurfaceTexture,
  psdPatternCanvas?: HTMLCanvasElement | null,
  psdPatternName?: string | null,
): void {
  // Base 100 % opaca y sólida sobre todo el lienzo
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.primary;
  ctx.fillRect(0, 0, size, size);

  // Si hay un Car Pattern RGB oficial del .PSD cargado en local, usarlo 1:1
  if (psdPatternCanvas) {
    drawRecoloredPsdPattern(ctx, psdPatternCanvas, palette, size, psdPatternName || "psd-pattern");
    if (carbonBase) drawCarbonPattern(ctx, 0, 0, size, size, size / 112);
    drawSurfaceTexture(ctx, surfaceTexture, palette, size);
    ctx.restore();
    return;
  }

  const pattern = normalizeUvSafePattern(rawPattern);
  const secColor = resolveTonalSecondary(palette.primary, palette.secondary);

  if (pattern === "solid-factory" || pattern === "freeform") {
    // Pintura pura de concesionario / equipo oficial (0 cortes en UV)
  } else if (pattern === "pearl-shift") {
    // Degradado perlado / camaleón ultra-suave (sin cortes bruscos en paneles rotados)
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.52, secColor);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    // Sutil velo iridiscente del color acento
    const sheen = ctx.createRadialGradient(size * 0.5, size * 0.45, size * 0.05, size * 0.5, size * 0.5, size * 0.72);
    sheen.addColorStop(0, palette.accent);
    sheen.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();
  } else if (pattern === "carbon-exposed") {
    // Carbono Expuesto 2x2 Twill fino sobre base oscura/tintada
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, palette.primary);
    g.addColorStop(1, secColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    drawCarbonPattern(ctx, 0, 0, size, size, size / 128);
  } else if (pattern === "forged-carbon") {
    // Carbono Forjado estilo Lamborghini Squadra Corse (100% seamless en cualquier orientación UV)
    drawForgedCarbonTexture(ctx, size, palette.primary, palette.accent);
  } else if (pattern === "stealth-camo") {
    // Camuflaje Prototipo Tonal (discreto, uniforme, sin líneas chillonas cortadas)
    const tile = document.createElement("canvas");
    const ts = 256;
    tile.width = ts;
    tile.height = ts;
    const tctx = tile.getContext("2d");
    if (tctx) {
      tctx.fillStyle = palette.primary;
      tctx.fillRect(0, 0, ts, ts);
      const drawTilePoly = (pts: Array<[number, number]>, col: string, alpha: number) => {
        tctx.save();
        tctx.fillStyle = col;
        tctx.globalAlpha = alpha;
        tctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? tctx.moveTo(x * ts, y * ts) : tctx.lineTo(x * ts, y * ts)));
        tctx.closePath();
        tctx.fill();
        tctx.restore();
      };
      drawTilePoly([[0, 0], [0.48, 0.08], [0.32, 0.44], [0, 0.36]], secColor, 0.78);
      drawTilePoly([[0.55, 0], [1, 0], [0.88, 0.38], [0.46, 0.28]], secColor, 0.62);
      drawTilePoly([[0.18, 0.48], [0.72, 0.36], [0.64, 0.78], [0.10, 0.72]], secColor, 0.85);
      drawTilePoly([[0.68, 0.56], [1, 0.44], [1, 0.92], [0.58, 0.86]], secColor, 0.7);
      drawTilePoly([[0.32, 0.22], [0.58, 0.14], [0.54, 0.28], [0.28, 0.34]], palette.accent, 0.22);
      drawTilePoly([[0.12, 0.78], [0.48, 0.68], [0.44, 0.84], [0.08, 0.92]], palette.accent, 0.18);
      const pat = ctx.createPattern(tile, "repeat");
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, size, size);
      }
    }
  } else if (pattern === "hex-stealth") {
    // Malla Hexagonal Tonal sobre degradado suave
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.55, secColor);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    drawHexMeshTexture(ctx, size, palette.accent, 0.24);
    drawHexMeshTexture(ctx, size, palette.detail, 0.08);
  } else if (pattern === "topo-flow") {
    // Curvas Topográficas Fluidas (uniformes y elegantes en cualquier panel rotado)
    const g = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.05, size * 0.5, size * 0.5, size * 0.75);
    g.addColorStop(0, secColor);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const rings = 16;
    for (let i = 0; i < rings; i++) {
      const t = i / rings;
      ctx.strokeStyle = i % 3 === 0 ? palette.accent : palette.detail;
      ctx.globalAlpha = i % 3 === 0 ? 0.42 : 0.14;
      ctx.lineWidth = Math.max(1.5, size * (i % 3 === 0 ? 0.004 : 0.0022));
      ctx.beginPath();
      const baseY = size * (0.03 + t * 0.96);
      const amp = size * (0.045 + Math.sin(t * Math.PI) * 0.06);
      ctx.moveTo(-size * 0.05, baseY);
      ctx.bezierCurveTo(size * 0.3, baseY - amp, size * 0.65, baseY + amp, size * 1.05, baseY - amp * 0.35);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (pattern === "halftone-pro") {
    // Degradado Halftone Suave sin líneas cortadas
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.55, secColor);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    drawHalftoneDots(ctx, size, palette.accent, Math.PI * 0.25, 36);
  } else if (pattern === "brushed-metal") {
    // Titanio / Aluminio Cepillado fino de fábrica
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.5, secColor);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    drawBrushedMetalTexture(ctx, size);
  } else if (pattern === "racing-stripes") {
    // Franjas Le Mans / GT horizontales alineadas al eje real de iRacing
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const cy = size * 0.59;
    const sw = size * 0.048;
    const gap = size * 0.016;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, cy - sw - gap * 0.5, size, sw);
    ctx.fillRect(0, cy + gap * 0.5, size, sw);
    ctx.fillStyle = palette.detail;
    ctx.fillRect(0, cy - sw - gap * 0.5 - size * 0.012, size, size * 0.008);
    ctx.fillRect(0, cy + sw + gap * 0.5 + size * 0.004, size, size * 0.008);
  } else if (pattern === "tricolor-works") {
    // Tricolor Escudería (Works: 3 bandas diagonales limpias)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(-0.38);
    ctx.fillStyle = secColor;
    ctx.fillRect(-size, -size * 0.24, size * 2, size * 0.22);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(-size, -size * 0.02, size * 2, size * 0.11);
    ctx.fillStyle = palette.detail;
    ctx.fillRect(-size, size * 0.09, size * 2, size * 0.04);
    ctx.restore();
  } else if (pattern === "checkered-flag") {
    // Bandera a Cuadros GT con degradado elegante
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0, palette.primary);
    g.addColorStop(1, secColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const cells = 24;
    const step = size / cells;
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        if ((gx + gy) % 2 !== 0) continue;
        const fade = Math.max(0, Math.min(1, (gx / cells - 0.15) * 1.15));
        if (fade <= 0.04) continue;
        ctx.fillStyle = (gx + gy) % 4 === 0 ? palette.accent : palette.detail;
        ctx.globalAlpha = fade * 0.26;
        ctx.fillRect(gx * step, gy * step, step, step);
      }
    }
    ctx.globalAlpha = 1;
  } else if (pattern === "apex-shards") {
    // Fragmentos Apex Racing (geometría agresiva de alto contraste)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const poly = (pts: Array<[number, number]>, col: string, alpha: number) => {
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * size, y * size) : ctx.lineTo(x * size, y * size)));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    poly([[0, 0.18], [0.58, 0], [0.42, 0.36], [0, 0.44]], secColor, 0.9);
    poly([[0.48, 0.32], [1, 0.12], [1, 0.56], [0.34, 0.62]], secColor, 0.78);
    poly([[0, 0.66], [0.72, 0.54], [0.56, 1], [0, 1]], secColor, 0.85);
    poly([[0.22, 0.28], [0.68, 0.18], [0.64, 0.25], [0.18, 0.35]], palette.accent, 0.85);
    poly([[0.36, 0.72], [0.88, 0.60], [0.84, 0.67], [0.32, 0.79]], palette.accent, 0.85);
    poly([[0.44, 0.26], [0.74, 0.19], [0.72, 0.22], [0.42, 0.29]], palette.detail, 0.7);
  } else if (pattern === "speed-gradient") {
    // Degradado Aero Racing tricolor fluido
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.5, secColor);
    g.addColorStop(0.85, palette.accent);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (pattern === "grid-circuit") {
    // Telemetría / Circuito Tech
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const step = Math.max(16, Math.round(size / 28));
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = Math.max(1, size * 0.0012);
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y <= size; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = palette.accent;
    for (let x = step; x < size; x += step * 4) {
      for (let y = step; y < size; y += step * 4) {
        ctx.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    ctx.globalAlpha = 1;
  } else if (pattern === "martini-heritage") {
    // Franjas clásicas Martini / Heritage de competición
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const cy = size * 0.5;
    const band = (offset: number, h: number, col: string) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, cy + offset * size, size, h * size);
    };
    band(-0.11, 0.042, secColor);
    band(-0.062, 0.026, palette.detail);
    band(-0.032, 0.064, palette.accent);
    band(0.036, 0.026, palette.detail);
    band(0.068, 0.042, secColor);
  } else if (pattern === "gulf-classic") {
    // Banda central clásica Le Mans / Gulf con filete fino
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const bw = size * 0.24;
    const bx = (size - bw) / 2;
    ctx.fillStyle = palette.detail;
    ctx.fillRect(bx - size * 0.012, 0, bw + size * 0.024, size);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(bx, 0, bw, size);
    ctx.fillStyle = secColor;
    ctx.fillRect(0, size * 0.78, size, size * 0.22);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.765, size, size * 0.015);
  } else if (pattern === "jps-pinstripe") {
    // Estilo JPS / Doble filete dorado de alta precisión
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = palette.accent;
    const pad = size * 0.035;
    ctx.lineWidth = Math.max(3, size * 0.008);
    ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
    ctx.lineWidth = Math.max(2, size * 0.004);
    ctx.strokeRect(pad * 1.7, pad * 1.7, size - pad * 3.4, size - pad * 3.4);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.492, size, size * 0.006);
    ctx.fillRect(0, size * 0.506, size, size * 0.006);
  } else if (pattern === "dazzle-test") {
    // Camuflaje Dazzle de test invernal F1 / GT3
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(-0.42);
    const stripeW = Math.max(14, size * 0.024);
    for (let i = -size; i < size; i += stripeW * 2.1) {
      ctx.fillStyle = i % 2 === 0 ? secColor : palette.detail;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(i, -size, stripeW * 0.9, size * 2);
    }
    ctx.rotate(0.84);
    for (let i = -size; i < size; i += stripeW * 4.5) {
      ctx.fillStyle = palette.accent;
      ctx.globalAlpha = 0.42;
      ctx.fillRect(i, -size, stripeW * 0.5, size * 2);
    }
    ctx.restore();
  } else if (pattern === "chevron-works") {
    // Chevrons angulados de equipo oficial de fábrica
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const drawChev = (xOff: number, w: number, col: string, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(size * xOff, 0);
      ctx.lineTo(size * (xOff + w), 0);
      ctx.lineTo(size * (xOff + w + 0.16), size * 0.5);
      ctx.lineTo(size * (xOff + w), size);
      ctx.lineTo(size * xOff, size);
      ctx.lineTo(size * (xOff + 0.16), size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawChev(0.14, 0.14, secColor, 0.92);
    drawChev(0.32, 0.08, palette.accent, 0.95);
    drawChev(0.44, 0.04, palette.detail, 0.85);
    drawChev(0.68, 0.12, secColor, 0.78);
  } else if (pattern === "endurance-split") {
    // Corte diagonal Endurance 24H (WEC / IMSA Pro)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.42, 0);
    ctx.lineTo(size, 0);
    ctx.lineTo(size, size);
    ctx.lineTo(size * 0.24, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(size * 0.39, 0);
    ctx.lineTo(size * 0.44, 0);
    ctx.lineTo(size * 0.26, size);
    ctx.lineTo(size * 0.21, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.detail;
    ctx.beginPath();
    ctx.moveTo(size * 0.46, 0);
    ctx.lineTo(size * 0.478, 0);
    ctx.lineTo(size * 0.298, size);
    ctx.lineTo(size * 0.28, size);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === "iracing-works-01") {
    // Paint Shop #01: Works Nose & Roof 3-Color Band
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.fillRect(0, 0, size * 0.36, size);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(size * 0.34, 0, size * 0.045, size);
    ctx.fillStyle = palette.detail;
    ctx.fillRect(size * 0.395, 0, size * 0.015, size);
  } else if (pattern === "iracing-gt-02") {
    // Paint Shop #02: GT Side-Sweep (dynamic sweeping motorsport diagonal)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.56);
    ctx.lineTo(size, size * 0.16);
    ctx.lineTo(size, size);
    ctx.lineTo(0, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.52);
    ctx.lineTo(size, size * 0.12);
    ctx.lineTo(size, size * 0.175);
    ctx.lineTo(0, size * 0.575);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.detail;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.495);
    ctx.lineTo(size, size * 0.095);
    ctx.lineTo(size, size * 0.112);
    ctx.lineTo(0, size * 0.512);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === "iracing-enduro-03") {
    // Paint Shop #03: Endurance Dual-Stripe + Lower Sill
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.fillRect(0, size * 0.74, size, size * 0.26);
    ctx.fillRect(0, 0, size, size * 0.18);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.45, size, size * 0.036);
    ctx.fillRect(0, size * 0.515, size, size * 0.036);
    ctx.fillStyle = palette.detail;
    ctx.fillRect(0, size * 0.73, size, size * 0.014);
    ctx.fillRect(0, size * 0.18, size, size * 0.014);
  } else if (pattern === "iracing-apex-04") {
    // Paint Shop #04: Apex Split-Body Front/Rear Contrast
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.55, 0);
    ctx.lineTo(size, 0);
    ctx.lineTo(size, size);
    ctx.lineTo(size * 0.35, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(size * 0.50, 0);
    ctx.lineTo(size * 0.56, 0);
    ctx.lineTo(size * 0.36, size);
    ctx.lineTo(size * 0.30, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.detail;
    ctx.beginPath();
    ctx.moveTo(size * 0.47, 0);
    ctx.lineTo(size * 0.49, 0);
    ctx.lineTo(size * 0.29, size);
    ctx.lineTo(size * 0.27, size);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === "iracing-sprint-05") {
    // Paint Shop #05: Sprint Rocker Wedge
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.80);
    ctx.lineTo(size * 0.65, size * 0.62);
    ctx.lineTo(size, size * 0.38);
    ctx.lineTo(size, size);
    ctx.lineTo(0, size);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.77);
    ctx.lineTo(size * 0.64, size * 0.59);
    ctx.lineTo(size, size * 0.34);
    ctx.lineTo(size, size * 0.39);
    ctx.lineTo(size * 0.65, size * 0.63);
    ctx.lineTo(0, size * 0.81);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === "iracing-blade-06") {
    // Paint Shop #06: Aero Side-Blade & Roof Trim
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(size * 0.12, size * 0.22);
    ctx.lineTo(size * 0.88, size * 0.22);
    ctx.lineTo(size * 0.78, size * 0.44);
    ctx.lineTo(size * 0.04, size * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(size * 0.12, size * 0.78);
    ctx.lineTo(size * 0.88, size * 0.78);
    ctx.lineTo(size * 0.78, size * 0.56);
    ctx.lineTo(size * 0.04, size * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.47, size, size * 0.06);
  } else if (pattern === "iracing-rally-07") {
    // Paint Shop #07: Motorsport Triple-Slash
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const slash = (x0: number, w: number, col: string) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(size * x0, 0);
      ctx.lineTo(size * (x0 + w), 0);
      ctx.lineTo(size * (x0 + w - 0.28), size);
      ctx.lineTo(size * (x0 - 0.28), size);
      ctx.closePath();
      ctx.fill();
    };
    slash(0.32, 0.16, secColor);
    slash(0.52, 0.09, palette.accent);
    slash(0.64, 0.045, palette.detail);
    slash(0.80, 0.14, secColor);
  } else if (pattern === "iracing-factory-08") {
    // Paint Shop #08: Clean Factory Works Trim
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.fillRect(0, size * 0.86, size, size * 0.14);
    ctx.fillRect(0, 0, size, size * 0.10);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.835, size, size * 0.028);
    ctx.fillRect(0, size * 0.10, size, size * 0.025);
    ctx.fillStyle = palette.detail;
    ctx.fillRect(0, size * 0.822, size, size * 0.01);
  } else if (pattern === "neon-vector") {
    // Esports #15: Neon Vector (geometric cyber vectors on dark/primary base)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.30);
    ctx.lineTo(size * 0.54, size * 0.50);
    ctx.lineTo(0, size * 0.70);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(2, size * 0.014);
    for (const off of [-0.14, 0, 0.14]) {
      ctx.beginPath();
      ctx.moveTo(size * 0.08, size * (0.24 + off));
      ctx.lineTo(size * 0.62, size * (0.50 + off * 0.5));
      ctx.lineTo(size * 0.96, size * (0.20 + off));
      ctx.stroke();
    }
    ctx.strokeStyle = palette.detail;
    ctx.lineWidth = Math.max(1.5, size * 0.006);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.50);
    ctx.lineTo(size, size * 0.50);
    ctx.stroke();
  } else if (pattern === "speed-lines-pro") {
    // Esports #18: Speed Lines (high-velocity parallel aero streaks)
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.7, secColor);
    g.addColorStop(1, palette.primary);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    let seed = 7331;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 38; i++) {
      const y = rand() * size;
      const x0 = rand() * size * 0.65;
      const len = size * (0.18 + rand() * 0.42);
      const h = Math.max(2, size * (0.004 + rand() * 0.012));
      ctx.fillStyle = i % 3 === 0 ? palette.detail : palette.accent;
      ctx.globalAlpha = 0.35 + rand() * 0.55;
      ctx.fillRect(x0, y, len, h);
    }
    ctx.globalAlpha = 1;
  } else if (pattern === "rothmans-classic") {
    // Heritage #25: Rothmans Classic (upper/lower two-tone separated by gold/red twin fillets)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.fillRect(0, size * 0.34, size, size * 0.32);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.312, size, size * 0.022);
    ctx.fillRect(0, size * 0.666, size, size * 0.022);
    ctx.fillStyle = palette.detail;
    ctx.fillRect(0, size * 0.296, size, size * 0.011);
    ctx.fillRect(0, size * 0.693, size, size * 0.011);
  } else if (pattern === "castrol-wave") {
    // Heritage #26: Castrol Wave (sweeping twin S-curves)
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    const drawWave = (yShift: number, thick: number, col: string) => {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = size * thick;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-size * 0.05, size * (0.62 + yShift));
      ctx.bezierCurveTo(
        size * 0.32,
        size * (0.20 + yShift),
        size * 0.66,
        size * (0.84 + yShift),
        size * 1.05,
        size * (0.34 + yShift),
      );
      ctx.stroke();
      ctx.restore();
    };
    drawWave(-0.045, 0.065, secColor);
    drawWave(0.035, 0.055, palette.accent);
    drawWave(0.09, 0.016, palette.detail);
  } else if (pattern === "marlboro-chevron") {
    // Heritage #27: Classic Formula / GT Sharp V-Chevron Nose & Tail
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = secColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 0.38, 0);
    ctx.lineTo(size * 0.62, size * 0.50);
    ctx.lineTo(size * 0.38, size);
    ctx.lineTo(0, size);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(3, size * 0.018);
    ctx.beginPath();
    ctx.moveTo(size * 0.40, 0);
    ctx.lineTo(size * 0.64, size * 0.50);
    ctx.lineTo(size * 0.40, size);
    ctx.stroke();
  } else if (pattern === "night-spec-24h") {
    // Endurance #28: 24h Night Spec (dark stealth base with high-vis reflective safety perimeter & diagonal beams)
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, palette.primary);
    g.addColorStop(1, secColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    drawCarbonPattern(ctx, 0, 0, size, size, size / 120);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(3, size * 0.014);
    ctx.strokeRect(size * 0.03, size * 0.03, size * 0.94, size * 0.94);
    ctx.fillStyle = palette.accent;
    for (let i = 0; i < 6; i++) {
      const x = size * (0.22 + i * 0.11);
      ctx.beginPath();
      ctx.moveTo(x, size * 0.14);
      ctx.lineTo(x + size * 0.045, size * 0.14);
      ctx.lineTo(x - size * 0.03, size * 0.86);
      ctx.lineTo(x - size * 0.075, size * 0.86);
      ctx.closePath();
      ctx.fill();
    }
  } else if (pattern === "rear-fade") {
    // Endurance #31: Rear Fade (smooth front-to-rear multi-stop fade with crisp micro-dots)
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0, palette.primary);
    g.addColorStop(0.46, palette.primary);
    g.addColorStop(0.76, palette.accent);
    g.addColorStop(1, secColor);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    drawHalftoneDots(ctx, size, secColor, 0, 32);
  } else if (pattern === "carbon-hood-roof") {
    // Pro #32: Full Carbon Hood & Roof over painted body + accent pinstripes
    ctx.fillStyle = palette.primary;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#11161f";
    ctx.fillRect(0, size * 0.36, size * 0.72, size * 0.30);
    drawCarbonPattern(ctx, 0, size * 0.36, size * 0.72, size * 0.30, Math.max(6, size / 128));
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, size * 0.348, size * 0.73, size * 0.012);
    ctx.fillRect(0, size * 0.66, size * 0.73, size * 0.012);
    ctx.fillRect(size * 0.72, size * 0.348, size * 0.012, size * 0.324);
  }

  if (carbonBase && pattern !== "carbon-exposed") {
    drawCarbonPattern(ctx, 0, 0, size, size, size / 128);
  }
  drawSurfaceTexture(ctx, surfaceTexture, palette, size);
  ctx.restore();
}

function drawPatternGeometry(
  ctx: CanvasRenderingContext2D,
  state: SkinDesignState,
  size: number,
  psdPatternCanvas?: HTMLCanvasElement | null,
): void {
  const vis = state.layerVisibility;
  if (vis?.base === false) {
    ctx.fillStyle = "#0b0f17";
    ctx.fillRect(0, 0, size, size);
    return;
  }
  const effectivePattern: PatternStyle = vis?.stripes === false ? "solid-factory" : state.pattern;
  const effectivePalette: PaletteConfig =
    vis?.accents === false
      ? {
          ...state.palette,
          accent: state.palette.secondary,
          detail: state.palette.secondary,
        }
      : state.palette;
  drawPatternCore(
    ctx,
    effectivePattern,
    effectivePalette,
    size,
    state.spec.finish === "carbon" || state.spec.carbonAccent,
    state.surfaceTexture,
    psdPatternCanvas,
    state.psdPatternName,
  );
  // On actual car renders with carbon-hood-roof, also stamp exact hood + roof UV zones in 2x2 twill carbon
  if (effectivePattern === "carbon-hood-roof") {
    for (const zk of ["hood", "roof"] as ZoneKey[]) {
      const z = state.zones[zk];
      if (!z) continue;
      const r = zonePx(z, size);
      ctx.save();
      ctx.fillStyle = "#10151e";
      ctx.fillRect(r.x, r.y, r.w, r.h);
      drawCarbonPattern(ctx, r.x, r.y, r.w, r.h, Math.max(6, size / 128));
      if (vis?.accents !== false) {
        ctx.strokeStyle = state.palette.accent;
        ctx.lineWidth = Math.max(2, size * 0.003);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
      }
      ctx.restore();
    }
  }
}

/**
 * Renders a crisp mini-preview thumbnail for the visual pattern gallery in the Design tab.
 */
export function renderPatternThumbnail(
  canvas: HTMLCanvasElement,
  pattern: PatternStyle,
  palette: PaletteConfig,
  surfaceTexture?: SurfaceTexture,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width || 80;
  const h = canvas.height || 48;
  const s = 96;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.scale(w / s, h / s);
  drawPatternCore(ctx, pattern, palette, s, pattern === "carbon-stealth", surfaceTexture, null, null);
  ctx.restore();
}

function getFontFamily(style: SkinDesignState["fontStyle"]): string {
  if (style === "condensed-gt") return "'Barlow Condensed', 'Impact', 'Arial Narrow', sans-serif";
  if (style === "mono-tech") return "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace";
  return "'Inter', 'Segoe UI', system-ui, sans-serif";
}

function drawDriverNumbers(
  ctx: CanvasRenderingContext2D,
  state: SkinDesignState,
  size: number,
  effectiveMode: NumberPlateMode,
): void {
  // Never paint synthetic driver names or roof/hood numbers by default.
  // In official Sim-Stamped mode iRacing renders numbers on the official IMSA/GT3 plates.
  // Only in explicit Custom Number mode do we stamp the number inside the exact IMSA/GT3 side plates.
  if (effectiveMode !== "custom-number" || state.layerVisibility?.numbers === false) {
    return;
  }

  const num = (state.customNumber || "16").trim();
  const fontFam = getFontFamily(state.fontStyle);

  ctx.save();
  const plateKeys: Array<"numberPlateLeft" | "numberPlateRight"> = ["numberPlateLeft", "numberPlateRight"];
  for (const key of plateKeys) {
    const z = state.zones[key];
    if (!z || z.w <= 0.01 || z.h <= 0.01) continue;
    const p = zonePx(z, size);
    const radius = Math.max(4, Math.min(p.w, p.h) * 0.08);
    const isRight = key === "numberPlateRight";

    ctx.save();
    ctx.translate(p.x + p.w * 0.5, p.y + p.h * 0.5);
    if (isRight) ctx.rotate(Math.PI);

    ctx.beginPath();
    ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, radius);
    ctx.fillStyle = state.palette.numberBg;
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, size * 0.003);
    ctx.strokeStyle = state.palette.accent;
    ctx.stroke();

    // Top accent strip inside IMSA/GT3 plate
    const barH = Math.max(4, p.h * 0.14);
    ctx.fillStyle = state.palette.accent;
    ctx.fillRect(-p.w / 2 + 2, -p.h / 2 + 2, Math.max(0, p.w - 4), barH);

    // Driver number centered strictly inside the official IMSA/GT3 plate
    const fontSize = Math.max(16, Math.round(Math.min(p.w * 0.62, p.h * 0.62)));
    ctx.font = `900 ${fontSize}px ${fontFam}`;
    ctx.fillStyle = state.palette.numberColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(num, 0, barH * 0.5);
    ctx.restore();
  }
  ctx.restore();
}

function sampleBackgroundRgb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
): [number, number, number] {
  try {
    const px = Math.max(0, Math.min(size - 1, Math.round(cx)));
    const py = Math.max(0, Math.min(size - 1, Math.round(cy)));
    const data = ctx.getImageData(px, py, 1, 1).data;
    return [data[0], data[1], data[2]];
  } catch {
    return [18, 24, 34];
  }
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Guarantees every logo/letter stays clearly readable against the actual painted panel underneath.
 * If the panel is green (or any color too close to the decal's color / low WCAG contrast),
 * automatically switches to crisp pure white (#ffffff) or deep carbon black (#090d14).
 */
function resolveVisibleDecalColor(
  desiredHex: string,
  bgRgb: [number, number, number],
): { color: string; bgLum: number; adjusted: boolean } {
  const [br, bg, bb] = bgRgb;
  const [fr, fg, fb] = hexToRgb(desiredHex || "#ffffff");
  const bgLum = relativeLuminance(br, bg, bb);
  const fgLum = relativeLuminance(fr, fg, fb);
  const contrast = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
  const colorDist = Math.hypot(br - fr, bg - fg, bb - fb);
  const bothGreenish = bg > br * 1.15 && bg > bb * 1.1 && fg > fr * 1.15 && fg > fb * 1.05;

  if (contrast < 3.4 || colorDist < 115 || bothGreenish) {
    return {
      color: bgLum < 0.44 ? "#ffffff" : "#090d14",
      bgLum,
      adjusted: true,
    };
  }
  return { color: desiredHex || "#ffffff", bgLum, adjusted: false };
}

function resolveZoneUsableSpanPx(
  state: SkinDesignState,
  posX: number,
  posY: number,
  rotDeg: number,
  size: number,
  zoneHint?: ZoneKey,
  official = true,
): { maxSpanPx: number; zone: ZoneRect | null } {
  let targetZone: ZoneRect | null = zoneHint ? state.zones[zoneHint] ?? null : null;
  if (!targetZone) {
    for (const z of Object.values(state.zones)) {
      if (z.restricted) continue;
      if (posX >= z.x && posX <= z.x + z.w && posY >= z.y && posY <= z.y + z.h) {
        targetZone = z;
        break;
      }
    }
  }
  if (!targetZone) {
    return { maxSpanPx: size * 0.85, zone: null };
  }
  const rad = (rotDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  // Effective usable axis along the decal's reading direction (85% strict ceiling)
  const rawPanelSpan = absSin > absCos ? targetZone.h * size : targetZone.w * size;
  // Official 1:1 kit decals keep the full panel; user / auto logos are capped per zone (no giant hood logos by default)
  const safetyFactor = maxDecalSpanFactor(targetZone.key, official);
  return {
    maxSpanPx: Math.max(size * 0.06, rawPanelSpan * safetyFactor),
    zone: targetZone,
  };
}

async function drawDecals(ctx: CanvasRenderingContext2D, state: SkinDesignState, size: number, selectedDecalId?: string | null, forExport?: boolean, for3dPreview = false): Promise<void> {
  if (state.layerVisibility?.sponsors === false) return;
  // Clean z-order: 0 = wireframe/shell guides, 1 = official 1:1 IMSA/Brand/Series decals, 2 = user logos/text
  const getDecalZOrder = (d: DecalLayer): number => {
    if (d.id.startsWith("official-uv-") && (d.id.includes("-wireframe") || d.id.includes("-shell_guide"))) return 0;
    if (d.id.startsWith("official-uv-")) return 1;
    return 2;
  };
  const orderedDecals = [...state.decals].sort((a, b) => getDecalZOrder(a) - getDecalZOrder(b));
  for (const decal of orderedDecals) {
    // Skip hidden layers (eye toggle), never bake wireframe guide into exported TGA,
    // and never project full-UV 2D iRacing sticker sheets onto approximate 3D preview meshes
    if (decal.opacity <= 0.001) continue;
    if ((forExport || for3dPreview) && (decal.id.includes("-wireframe") || decal.id.includes("-shell_guide"))) continue;
    let positions: Array<{ x: number; y: number; rot: number }>;
    if (decal.mirrorX) {
      const lZ = state.zones.leftSide;
      const rZ = state.zones.rightSide;
      const lCy = lZ.y + lZ.h * 0.5;
      const rCy = rZ.y + rZ.h * 0.5;
      const isHorizStackedSides = Math.abs(lCy - rCy) > 0.15;
      if (isHorizStackedSides) {
        const onLeft =
          decal.zoneHint === "leftSide" ||
          (decal.zoneHint !== "rightSide" && Math.abs(decal.y - lCy) <= Math.abs(decal.y - rCy));
        const srcZ = onLeft ? lZ : rZ;
        const dstZ = onLeft ? rZ : lZ;
        const relU = srcZ.w > 0.001 ? Math.max(0, Math.min(1, (decal.x - srcZ.x) / srcZ.w)) : 0.5;
        const relV = srcZ.h > 0.001 ? Math.max(0, Math.min(1, (decal.y - srcZ.y) / srcZ.h)) : 0.5;
        // On iRacing horizontal UVs, rightSide is rotated 180° relative to leftSide:
        // rotating +180° (without flipX) keeps text upright and forward-facing on both doors!
        positions = [
          { x: decal.x, y: decal.y, rot: decal.rotation },
          {
            x: dstZ.x + relU * dstZ.w,
            y: dstZ.y + (1 - relV) * dstZ.h,
            rot: (decal.rotation + 180) % 360,
          },
        ];
      } else {
        positions = [
          { x: decal.x, y: decal.y, rot: decal.rotation },
          { x: 1 - decal.x, y: decal.y, rot: -decal.rotation },
        ];
      }
    } else {
      positions = [{ x: decal.x, y: decal.y, rot: decal.rotation }];
    }

    const isFullUvSheet = decal.scale >= 0.95 && Math.abs(decal.x - 0.5) < 0.05 && Math.abs(decal.y - 0.5) < 0.05;
    const bgSample = isFullUvSheet
      ? ([18, 24, 34] as [number, number, number])
      : sampleBackgroundRgb(ctx, decal.x * size, decal.y * size, size);
    const vis = isFullUvSheet
      ? { color: decal.color || "#ffffff", bgLum: 0.05, adjusted: false }
      : resolveVisibleDecalColor(decal.color || "#ffffff", bgSample);

    let img: HTMLImageElement | null = null;
    if (decal.kind !== "text") {
      const effectiveDecal = decal.kind === "builtin" ? { ...decal, color: vis.color } : decal;
      const srcInfo = getDecalSource(effectiveDecal);
      if (srcInfo) {
        img = await loadImageCached(srcInfo.key, srcInfo.src);
      }
    }

    for (let idx = 0; idx < positions.length; idx++) {
      const pos = positions[idx];
      const { maxSpanPx, zone: activeZone } = isFullUvSheet
        ? { maxSpanPx: size, zone: null }
        : resolveZoneUsableSpanPx(state, pos.x, pos.y, pos.rot, size, idx === 0 ? decal.zoneHint : undefined, decal.id.startsWith("official-uv-"));
      const drawW = isFullUvSheet ? decal.scale * size : Math.min(decal.scale * size, maxSpanPx);

      // Keep center safely inside panel boundaries so first/last letters never clip at UV seams
      let cx = pos.x * size;
      let cy = pos.y * size;
      if (!isFullUvSheet && activeZone && decal.id.startsWith("mmt-slot-")) {
        const rad = (pos.rot * Math.PI) / 180;
        const halfHoriz = (Math.abs(Math.cos(rad)) * drawW * 0.5) + (Math.abs(Math.sin(rad)) * drawW * 0.16);
        const halfVert = (Math.abs(Math.sin(rad)) * drawW * 0.5) + (Math.abs(Math.cos(rad)) * drawW * 0.16);
        const zx0 = activeZone.x * size;
        const zx1 = (activeZone.x + activeZone.w) * size;
        const zy0 = activeZone.y * size;
        const zy1 = (activeZone.y + activeZone.h) * size;
        if (zx1 - zx0 > halfHoriz * 2) {
          cx = Math.max(zx0 + halfHoriz, Math.min(zx1 - halfHoriz, cx));
        }
        if (zy1 - zy0 > halfVert * 2) {
          cy = Math.max(zy0 + halfVert, Math.min(zy1 - halfVert, cy));
        }
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0.05, Math.min(1, decal.opacity));
      ctx.translate(cx, cy);
      // Texts always read forwards on the doors (never upside down); logos keep the user's rotation
      const drawRot = decal.kind === "text" && activeZone ? uprightTextRotation(activeZone.key, pos.rot) : pos.rot;
      ctx.rotate((drawRot * Math.PI) / 180);
      if (decal.flipX || decal.flipY) {
        ctx.scale(decal.flipX ? -1 : 1, decal.flipY ? -1 : 1);
      }

      let drawH = drawW * 0.35;
      if (decal.kind === "patch") {
        // Smart logo/text cover-up patch with soft feathered edges matching surrounding paint
        drawH = (decal.patchH ?? decal.scale * 0.52) * size;
        const rad = Math.min(drawW, drawH) * 0.16;
        ctx.fillStyle = decal.color || "#111827";
        ctx.shadowColor = decal.color || "#111827";
        ctx.shadowBlur = Math.max(4, Math.min(drawW, drawH) * 0.12);
        ctx.beginPath();
        ctx.roundRect(-drawW / 2, -drawH / 2, drawW, drawH, rad);
        ctx.fill();
        ctx.shadowBlur = 0;
      } else if (decal.kind === "shape") {
        ctx.fillStyle = decal.color || "#00e699";
        if (decal.shapeType === "circle") {
          drawH = drawW;
          ctx.beginPath();
          ctx.arc(0, 0, drawW / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (decal.shapeType === "triangle") {
          drawH = drawW * 0.85;
          ctx.beginPath();
          ctx.moveTo(0, -drawH / 2);
          ctx.lineTo(drawW / 2, drawH / 2);
          ctx.lineTo(-drawW / 2, drawH / 2);
          ctx.closePath();
          ctx.fill();
        } else {
          // Freeform stripe / rectangle
          drawH = drawW * 0.22;
          ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
        }
      } else if (decal.kind === "text") {
        const fontFam = getFontFamily(state.fontStyle);
        const labelText = decal.text || decal.name;
        const maxTextW = Math.min(drawW, maxSpanPx);
        let fontSize = Math.max(11, Math.round(drawW * 0.24));
        ctx.font = `800 ${fontSize}px ${fontFam}`;
        let measured = ctx.measureText(labelText).width;
        // Auto-fit font size via ctx.measureText so text NEVER exceeds 85% of usable panel width
        if (measured > maxTextW * 0.92 && measured > 1) {
          fontSize = Math.max(10, Math.floor(fontSize * ((maxTextW * 0.92) / measured)));
          ctx.font = `800 ${fontSize}px ${fontFam}`;
          measured = ctx.measureText(labelText).width;
        }
        drawH = fontSize * 1.28;
        // Seamless paint-matched backing strip for custom web URLs / rear bumper text
        // so racing stripes or stock manufacturer URLs (e.g. bmw-m.com) never strike through the text
        let textColor = vis.color;
        if (decal.id.includes("team-web") || decal.zoneHint === "rearBumper") {
          const padX = Math.max(8, fontSize * 0.48);
          const padY = Math.max(5, fontSize * 0.30);
          const boxW = Math.min(maxSpanPx, Math.max(drawW * 0.85, measured + padX * 2));
          const boxH = fontSize + padY * 2;
          const pillBg = state.palette.primary || "#0f1722";
          ctx.fillStyle = pillBg;
          ctx.beginPath();
          ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, Math.max(4, boxH * 0.18));
          ctx.fill();
          textColor = resolveVisibleDecalColor(decal.color || "#ffffff", hexToRgb(pillBg)).color;
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        // Crisp contrasting keyline stroke so every single letter remains 100% legible over stripes
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(2, fontSize * 0.09);
        ctx.strokeStyle = textColor === "#090d14" ? "rgba(255,255,255,0.65)" : "rgba(0,0,0,0.72)";
        ctx.strokeText(labelText, 0, 0);
        ctx.fillStyle = textColor;
        ctx.fillText(labelText, 0, 0);
      } else if (img) {
        const isFullUv = decal.scale >= 0.95 && Math.abs(pos.x - 0.5) < 0.05 && Math.abs(pos.y - 0.5) < 0.05;
        const aspect = isFullUv
          ? 1
          : img.naturalHeight > 0 && img.naturalWidth > 0
            ? img.naturalHeight / img.naturalWidth
            : 0.35;
        drawH = drawW * aspect;
        if (!isFullUv && !decal.id.startsWith("official-uv-")) {
          ctx.shadowColor = vis.bgLum < 0.44 ? "rgba(0,0,0,0.78)" : "rgba(255,255,255,0.75)";
          ctx.shadowBlur = Math.max(3, Math.round(size * 0.0035));
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
        }
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.shadowBlur = 0;
      }

      if (!forExport && idx === 0 && selectedDecalId === decal.id && decal.scale < 0.95) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = "#00ff9d";
        ctx.lineWidth = Math.max(2, size * 0.0025);
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(-drawW / 2 - 4, -drawH / 2 - 4, drawW + 8, drawH + 8);
        // Bottom-right resize handle
        ctx.setLineDash([]);
        const hs = Math.max(10, size * 0.014);
        ctx.fillStyle = "#00ff9d";
        ctx.fillRect(drawW / 2 + 4 - hs / 2, drawH / 2 + 4 - hs / 2, hs, hs);
        ctx.strokeStyle = "#061018";
        ctx.lineWidth = 2;
        ctx.strokeRect(drawW / 2 + 4 - hs / 2, drawH / 2 + 4 - hs / 2, hs, hs);
      }
      ctx.restore();
    }
  }
}

const ZONE_GUIDE_COLORS: Record<ZoneKey, { stroke: string; fill: string; badge: string; arrow?: string }> = {
  hood: { stroke: "#38bdf8", fill: "rgba(56, 189, 248, 0.11)", badge: "rgba(3, 105, 161, 0.92)", arrow: "▲ MORRO" },
  roof: { stroke: "#818cf8", fill: "rgba(129, 140, 248, 0.11)", badge: "rgba(67, 56, 202, 0.92)", arrow: "▲ FRENTE" },
  leftSide: { stroke: "#10b981", fill: "rgba(16, 185, 129, 0.10)", badge: "rgba(4, 120, 87, 0.92)" },
  rightSide: { stroke: "#10b981", fill: "rgba(16, 185, 129, 0.10)", badge: "rgba(4, 120, 87, 0.92)" },
  rearWing: { stroke: "#c084fc", fill: "rgba(192, 132, 252, 0.12)", badge: "rgba(126, 34, 206, 0.92)" },
  frontBumper: { stroke: "#fb923c", fill: "rgba(251, 146, 60, 0.12)", badge: "rgba(194, 65, 12, 0.92)" },
  rearBumper: { stroke: "#f472b6", fill: "rgba(244, 114, 182, 0.12)", badge: "rgba(190, 24, 93, 0.92)" },
  mirrors: { stroke: "#fbbf24", fill: "rgba(251, 191, 36, 0.13)", badge: "rgba(180, 83, 9, 0.92)" },
  numberPlateLeft: { stroke: "#ef4444", fill: "rgba(239, 68, 68, 0.16)", badge: "rgba(185, 28, 28, 0.94)" },
  numberPlateRight: { stroke: "#ef4444", fill: "rgba(239, 68, 68, 0.16)", badge: "rgba(185, 28, 28, 0.94)" },
};

function drawZonePaintOverrides(ctx: CanvasRenderingContext2D, state: SkinDesignState, size: number): void {
  const overrides = state.zoneOverrides;
  if (!overrides) return;
  for (const [k, ov] of Object.entries(overrides)) {
    if (!ov || (!ov.color && !ov.finish)) continue;
    const z = state.zones[k as ZoneKey];
    if (!z || z.restricted) continue;
    const r = zonePx(z, size);
    ctx.save();
    if (ov.color) {
      ctx.fillStyle = ov.color;
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    if (ov.finish === "carbon") {
      drawCarbonPattern(ctx, r.x, r.y, r.w, r.h, size / 128);
    }
    ctx.restore();
  }
}

function drawZonesOverlay(
  ctx: CanvasRenderingContext2D,
  state: SkinDesignState,
  size: number,
  selectedZone?: ZoneKey | null,
): void {
  ctx.save();
  const placedTags: Array<{ x: number; y: number; w: number; h: number }> = [];
  const seenLabels = new Set<string>();

  for (const z of Object.values(state.zones)) {
    if (z.restricted) continue; // Placas de dorsal ya se dibujan con drawReservedGuidesOverlay
    const r = zonePx(z, size);
    if (r.w < 8 || r.h < 8) continue;
    const isSel = selectedZone === z.key;
    const theme = ZONE_GUIDE_COLORS[z.key] || {
      stroke: "#38bdf8",
      fill: "rgba(56, 189, 248, 0.04)",
      badge: "rgba(9, 13, 20, 0.72)",
    };
    const ov = state.zoneOverrides?.[z.key];

    // 1. Relleno muy sutil para no tapar el diseño ni ensuciar las piezas
    ctx.fillStyle = isSel ? "rgba(0, 255, 157, 0.11)" : "rgba(148, 163, 184, 0.03)";
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // 2. Contorno fino y discreto
    ctx.strokeStyle = isSel ? "#00ff9d" : theme.stroke;
    ctx.globalAlpha = isSel ? 0.92 : 0.45;
    ctx.lineWidth = isSel ? Math.max(2, size * 0.0022) : Math.max(1, size * 0.0012);
    ctx.setLineDash(isSel ? [] : [5, 5]);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // 3. Etiqueta compacta en esquina superior izquierda (sin repetir ni solapar textos sobre las piezas)
    const baseLabel = z.label.replace(/\bGT3\b/gi, "").replace(/\s{2,}/g, " ").trim() || z.label;
    const customMark = ov && (ov.color || ov.finish) ? " ●" : "";
    const tag = `${baseLabel}${customMark}`;
    const fontSize = Math.max(9, Math.round(size * 0.0095));
    ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
    const tw = ctx.measureText(tag).width + 10;
    const th = fontSize + 6;
    const bx = r.x + 4;
    const by = r.y + 4;

    const fitsInZone = r.w >= tw + 6 && r.h >= th + 6;
    const collides = placedTags.some(
      (p) => bx < p.x + p.w + 3 && bx + tw + 3 > p.x && by < p.y + p.h + 3 && by + th + 3 > p.y,
    );
    const labelKey = baseLabel.toLowerCase();
    const isDuplicate = !isSel && seenLabels.has(labelKey);

    if ((isSel || (fitsInZone && !collides && !isDuplicate))) {
      placedTags.push({ x: bx, y: by, w: tw, h: th });
      seenLabels.add(labelKey);
      ctx.fillStyle = isSel ? "rgba(5, 150, 105, 0.90)" : "rgba(9, 13, 20, 0.68)";
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 3);
      ctx.fill();
      ctx.strokeStyle = isSel ? "rgba(0, 255, 157, 0.85)" : "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = isSel ? "#ffffff" : "rgba(226, 232, 240, 0.88)";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(tag, bx + 5, by + th / 2 + 0.5);
    }

    // 4. Tirador de redimensionado solo en la pieza seleccionada
    if (isSel) {
      const hs = Math.max(9, size * 0.011);
      ctx.fillStyle = "#00ff9d";
      ctx.fillRect(r.x + r.w - hs / 2, r.y + r.h - hs / 2, hs, hs);
      ctx.strokeStyle = "#061018";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(r.x + r.w - hs / 2, r.y + r.h - hs / 2, hs, hs);
    }
  }
  ctx.restore();
}

function drawBrushStrokes(ctx: CanvasRenderingContext2D, state: SkinDesignState, size: number): void {
  const strokes = state.strokes;
  if (!Array.isArray(strokes) || strokes.length === 0) return;

  const paintPath = (pts: Array<{ x: number; y: number }>, color: string, widthNorm: number, flipX: boolean) => {
    if (pts.length === 0) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(2, widthNorm * size);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (pts.length === 1) {
      const px = (flipX ? 1 - pts[0].x : pts[0].x) * size;
      const py = pts[0].y * size;
      ctx.beginPath();
      ctx.arc(px, py, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      pts.forEach((p, i) => {
        const px = (flipX ? 1 - p.x : p.x) * size;
        const py = p.y * size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    ctx.restore();
  };

  for (const st of strokes) {
    paintPath(st.points, st.color, st.size, false);
    if (st.mirrorX) paintPath(st.points, st.color, st.size, true);
  }
}

export async function renderSkinToCanvas(
  canvas: HTMLCanvasElement,
  state: SkinDesignState,
  opts: CompositeOptions,
): Promise<void> {
  const { size } = opts;
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No se pudo obtener contexto Canvas 2D.");

  const effectiveNumberMode: NumberPlateMode = opts.numberModeOverride ?? state.numberMode ?? "sim-stamped";
  const paintOverride = getPaintBaseRenderState();
  const effectiveState: SkinDesignState = paintOverride.active
    ? {
        ...state,
        palette: {
          ...state.palette,
          primary: paintOverride.paint.primary || state.palette.primary,
          secondary: paintOverride.paint.secondary || state.palette.secondary,
          accent: paintOverride.paint.accent || state.palette.accent,
        },
      }
    : state;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, size, size);

  // Always fill clean paint_base background under transparent layers so chosen color is never hidden
  const baseFill = effectiveState.palette.primary || "#0f1722";
  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, size, size);

  try {
    canvas.dataset.paintPrimary = effectiveState.palette.primary;
    canvas.dataset.paintSecondary = effectiveState.palette.secondary;
    canvas.dataset.paintAccent = effectiveState.palette.accent;
    canvas.dataset.paintFinish = paintOverride.paint.finish || state.spec.finish;
    canvas.dataset.importedBaseMode = paintOverride.importedBaseMode;
  } catch {
    /* headless canvas without dataset */
  }

  const importedBase = opts.importedSkinCanvas ?? activeImportedSkinCanvas;
  const baseMode = paintOverride.importedBaseMode;

  if (importedBase) {
    if (baseMode === "imported_only") {
      ctx.save();
      const flt = effectiveState.importedSkinFilter;
      if (flt && (flt.hue !== 0 || flt.sat !== 100 || flt.bright !== 100)) {
        ctx.filter = `hue-rotate(${flt.hue}deg) saturate(${flt.sat}%) brightness(${flt.bright}%)`;
      }
      ctx.drawImage(importedBase, 0, 0, size, size);
      ctx.restore();
    } else if (baseMode === "ghost_30") {
      drawPatternGeometry(ctx, effectiveState, size, opts.psdPatternCanvas);
      const activeVec = effectiveState.activePattern116
        ? compilePattern116ToVectorRecipe(effectiveState.activePattern116, effectiveState.palette)
        : effectiveState.freeformRecipe;
      if (activeVec && effectiveState.layerVisibility?.stripes !== false) {
        renderFreeformVectorRecipe(ctx, activeVec, size, effectiveState.zones);
      }
      if (!opts.forExport) {
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(importedBase, 0, 0, size, size);
        ctx.restore();
      }
    } else {
      // paint_plus_decals: paint_base filled cleanly underneath + imported shading multiplied on top
      drawPatternGeometry(ctx, effectiveState, size, opts.psdPatternCanvas);
      const activeVec = effectiveState.activePattern116
        ? compilePattern116ToVectorRecipe(effectiveState.activePattern116, effectiveState.palette)
        : effectiveState.freeformRecipe;
      if (activeVec && effectiveState.layerVisibility?.stripes !== false) {
        renderFreeformVectorRecipe(ctx, activeVec, size, effectiveState.zones);
      }
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(importedBase, 0, 0, size, size);
      ctx.restore();
    }
  } else {
    drawPatternGeometry(ctx, effectiveState, size, opts.psdPatternCanvas);
    const activeVec = effectiveState.activePattern116
      ? compilePattern116ToVectorRecipe(effectiveState.activePattern116, effectiveState.palette)
      : effectiveState.freeformRecipe;
    if (activeVec && effectiveState.layerVisibility?.stripes !== false) {
      renderFreeformVectorRecipe(ctx, activeVec, size, effectiveState.zones);
    }
  }
  drawZonePaintOverrides(ctx, effectiveState, size);
  drawBrushStrokes(ctx, effectiveState, size);
  drawDriverNumbers(ctx, effectiveState, size, effectiveNumberMode);
  await drawDecals(ctx, effectiveState, size, opts.selectedDecalId, opts.forExport, opts.for3dPreview);
  await renderSponsorZipLayersToContext(ctx, effectiveState, size, {
    forExport: opts.forExport,
    for3dPreview: opts.for3dPreview,
  });

  // Pro PBR Studio FX: Micro-Texture Albedo, Ambient Occlusion (AO) + Panel Lines (Multiply 0-40%), and Optional Endurance Grime (0-100%)
  const pbrFx = { ...DEFAULT_PBR_STUDIO_FX, ...(state.pbrFx || {}) };
  if (pbrFx.microTexture !== "none") {
    renderMicroTextureAlbedo(ctx, size, pbrFx.microTexture);
  }
  renderAoAndPanelLinesOverlay(ctx, size, state.zones, pbrFx, getCachedCarAoImage(state.carId));
  if (pbrFx.grimeIntensity > 0.005) {
    renderEnduranceGrimeOverlay(ctx, size, state.zones, pbrFx.grimeIntensity);
  }

  // Official iRacing Parts / Car_Mandatory layer (lights, grilles, vents, carbon trim — shown in 2D UV & PNG/TGA export, omitted in 3D preview so it never bleeds onto approximate 3D bodywork)
  const mandatoryLayer = opts.for3dPreview ? null : (opts.partsOverlayCanvas ?? activeKitMandatoryCanvas);
  if (mandatoryLayer) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mandatoryLayer, 0, 0, size, size);
    ctx.restore();
  }

  if (!opts.forExport && opts.showTemplateOverlay && opts.templateCanvas) {
    ctx.save();
    ctx.globalAlpha = opts.templateOpacity ?? 0.45;
    ctx.drawImage(opts.templateCanvas, 0, 0, size, size);
    ctx.restore();
  }

  // Guías discretas de zonas reservadas (solo en UV 2D cuando Zonas, Plantilla o Zonas de Dorsal están activas)
  if (!opts.forExport && !opts.for3dPreview && (opts.showNumberZonesOverlay || opts.showZonesOverlay || opts.showTemplateOverlay)) {
    drawReservedGuidesOverlay(
      ctx,
      state,
      size,
      opts.restrictedPlates,
      opts.showTemplateOverlay ? opts.seriesSlots : undefined,
      Boolean(opts.showNumberZonesOverlay) || effectiveNumberMode === "sim-stamped",
    );
  }

  if (!opts.forExport && opts.showZonesOverlay) {
    drawZonesOverlay(ctx, state, size, opts.selectedZone);
  }
}

function drawReservedGuidesOverlay(
  ctx: CanvasRenderingContext2D,
  state: SkinDesignState,
  size: number,
  restrictedPlates?: ReservedGuideBox[],
  seriesSlots?: ReservedGuideBox[],
  showSimStampedMask = true,
): void {
  const placedTags: Array<{ x: number; y: number; w: number; h: number }> = [];

  const drawBoxes = (
    boxes: ReservedGuideBox[],
    stroke: string,
    fill: string,
    badgeBg: string,
    shortPrefix: string,
  ) => {
    boxes.forEach((b, idx) => {
      if (!b || b.w <= 0.01 || b.h <= 0.01) return;
      const x = b.x * size;
      const y = b.y * size;
      const w = b.w * size;
      const h = b.h * size;

      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(1.2, size * 0.0014);
      ctx.setLineDash([Math.max(4, size * 0.005), Math.max(3, size * 0.004)]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);

      const label = boxes.length > 1 ? `${shortPrefix} ${idx + 1}` : shortPrefix;
      const fontSize = Math.max(8, Math.round(size * 0.0088));
      ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
      const textW = ctx.measureText(label).width;
      const padX = Math.max(4, size * 0.0035);
      const tagW = textW + padX * 2;
      const tagH = fontSize + 5;
      let tagY = Math.max(2, y - tagH - 2);
      const collides = placedTags.some(
        (prev) => x < prev.x + prev.w + 2 && x + tagW + 2 > prev.x && tagY < prev.y + prev.h + 2 && tagY + tagH + 2 > prev.y,
      );
      if (collides) tagY = y + h + 2;
      const stillCollides = placedTags.some(
        (prev) => x < prev.x + prev.w + 2 && x + tagW + 2 > prev.x && tagY < prev.y + prev.h + 2 && tagY + tagH + 2 > prev.y,
      );
      if (!stillCollides) {
        placedTags.push({ x, y: tagY, w: tagW, h: tagH });
        ctx.fillStyle = badgeBg;
        ctx.beginPath();
        ctx.roundRect(x, tagY, tagW, tagH, 3);
        ctx.fill();
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x + padX, tagY + tagH / 2 + 0.5);
      }
      ctx.restore();
    });
  };

  // 1. Huecos reservados de DORSAL iRacing (zonas exclusivas anti-solapamiento #16, #1, #22)
  if (showSimStampedMask) {
    const numBoxes: ReservedGuideBox[] =
      Array.isArray(restrictedPlates) && restrictedPlates.length > 0
        ? restrictedPlates
        : [
            {
              x: state.zones.numberPlateLeft.x,
              y: state.zones.numberPlateLeft.y,
              w: state.zones.numberPlateLeft.w,
              h: state.zones.numberPlateLeft.h,
            },
            {
              x: state.zones.numberPlateRight.x,
              y: state.zones.numberPlateRight.y,
              w: state.zones.numberPlateRight.w,
              h: state.zones.numberPlateRight.h,
            },
          ];

    drawBoxes(
      numBoxes,
      "rgba(239, 68, 68, 0.72)",
      "rgba(239, 68, 68, 0.11)",
      "rgba(153, 27, 27, 0.88)",
      "Dorsal iRacing",
    );
  }

  // 2. Huecos reservados de DECALS DE SERIE (ámbar discreto)
  if (Array.isArray(seriesSlots) && seriesSlots.length > 0) {
    drawBoxes(
      seriesSlots.slice(0, 3),
      "rgba(245, 158, 11, 0.52)",
      "rgba(245, 158, 11, 0.05)",
      "rgba(146, 64, 14, 0.78)",
      "Serie",
    );
  }
}

/**
 * Generates an iRacing-compatible Spec Map (car_spec_<id>.tga):
 * Red channel = Metallic (0..255)
 * Green channel = Roughness (0..255)
 * Blue channel = Clearcoat (0..255)
 */
export function renderSpecMapToCanvas(canvas: HTMLCanvasElement, state: SkinDesignState, size: number): void {
  if (canvas.width !== size || canvas.height !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No se pudo obtener contexto Canvas 2D para Spec Map.");

  if (state.layerVisibility?.specMap === false) {
    ctx.fillStyle = "rgb(30, 36, 235)";
    ctx.fillRect(0, 0, size, size);
    return;
  }

  const r = Math.max(0, Math.min(255, Math.round((state.spec.metallic / 100) * 255)));
  const g = Math.max(0, Math.min(255, Math.round((state.spec.roughness / 100) * 255)));
  const b = Math.max(0, Math.min(255, Math.round((state.spec.clearcoat / 100) * 255)));

  // Uniform base PBR Spec Map following iRacing standard: R=Metallic, G=Roughness, B=Clearcoat
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fillRect(0, 0, size, size);

  // Authentic 2x2 carbon twill micro-roughness modulation when Carbon finish is active
  if (state.spec.finish === "carbon") {
    const cell = Math.max(4, Math.round(size / 256));
    const altG = Math.min(255, g + 34);
    const altB = Math.max(20, Math.round(b * 0.65));
    ctx.fillStyle = `rgb(${Math.max(12, r - 10)}, ${altG}, ${altB})`;
    for (let y = 0; y < size; y += cell * 2) {
      for (let x = 0; x < size; x += cell * 2) {
        ctx.fillRect(x, y, cell, cell);
        ctx.fillRect(x + cell, y + cell, cell, cell);
      }
    }
  }

  // Explicit per-part Spec Map overrides (e.g. Carbon hood, Matte roof, Chrome mirrors) — zero random disconnected blocks
  if (state.zoneOverrides) {
    const finishToRgb = (f: FinishType): [number, number, number] => {
      switch (f) {
        case "gloss": return [26, 30, 240];
        case "satin": return [58, 112, 132];
        case "matte": return [18, 208, 28];
        case "metallic": return [192, 54, 232];
        case "chrome": return [248, 14, 255];
        case "carbon": return [34, 168, 56];
      }
    };
    for (const [k, ov] of Object.entries(state.zoneOverrides)) {
      if (!ov?.finish) continue;
      const z = state.zones[k as ZoneKey];
      if (!z || z.restricted) continue;
      const [zr, zg, zb] = finishToRgb(ov.finish);
      const px = zonePx(z, size);
      ctx.fillStyle = `rgb(${zr}, ${zg}, ${zb})`;
      ctx.fillRect(px.x, px.y, px.w, px.h);
    }
  }

  // Coherent carbon-weave Spec Map modulation when freeform vector AI or 116-pattern recipe places carbon zones (zero disconnected decal blocks)
  const specVec = state.activePattern116
    ? compilePattern116ToVectorRecipe(state.activePattern116, state.palette)
    : state.freeformRecipe;
  if (specVec && Array.isArray(specVec.shapes)) {
    for (const shape of specVec.shapes) {
      if (shape.type !== "carbonWeave" || shape.target === "full") continue;
      const z = state.zones[shape.target];
      if (!z || z.restricted) continue;
      const px = zonePx(z, size);
      ctx.fillStyle = "rgb(34, 168, 56)";
      ctx.fillRect(px.x, px.y, px.w, px.h);
    }
  }

  const pbrSpecFx = { ...DEFAULT_PBR_STUDIO_FX, ...(state.pbrFx || {}) };
  if (pbrSpecFx.microTexture !== "none") {
    renderMicroTextureSpecMap(ctx, size, pbrSpecFx.microTexture);
  }
}
