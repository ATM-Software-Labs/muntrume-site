/**
 * 100% Local-First Skin Style Analyzer (.tga, .png, .psd, .webp, .jpg)
 *
 * Reads user-selected local skin files in the browser, extracts dominant
 * color palettes, panel symmetry, edge orientation (Sobel), and stripe density,
 * and synthesizes ORIGINAL vector recipes (PatternRecipe116) without ever
 * storing, copying, or redistributing proprietary pixel/PSD data.
 */

import { readPsd } from "ag-psd";
import { validateUploadFile } from "./file-security";
import type { PatternRecipe116 } from "./patterns-110-catalog";
import { decodeTgaToImageData } from "./tga-codec";
import type { FinishType, PaletteConfig, PatternStyle } from "./types";

const SUPPORTED_RE = /\.(tga|png|psd|webp|jpg|jpeg)$/i;
const SAMPLE_SIZE = 128;

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function colorDist(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

async function decodeFileToSamplePixels(file: File): Promise<Uint8ClampedArray | null> {
  const lower = file.name.toLowerCase();
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  try {
    if (lower.endsWith(".tga")) {
      await validateUploadFile(file, "template");
      const imgData = decodeTgaToImageData(await file.arrayBuffer());
      const tmp = document.createElement("canvas");
      tmp.width = imgData.width;
      tmp.height = imgData.height;
      tmp.getContext("2d")?.putImageData(imgData, 0, 0);
      ctx.drawImage(tmp, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      tmp.width = 1;
      tmp.height = 1;
    } else if (lower.endsWith(".psd")) {
      await validateUploadFile(file, "template");
      const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true });
      if (psd.canvas) {
        ctx.drawImage(psd.canvas, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      } else {
        return null;
      }
    } else {
      await validateUploadFile(file, "template");
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("decode failed"));
          el.src = url;
        });
        ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    const out = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
    return out;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}

function extractPaletteAndLayout(pixels: Uint8ClampedArray): {
  palette: Pick<PaletteConfig, "primary" | "secondary" | "accent" | "detail">;
  cutAngle: number;
  asymSplit: number;
  stripeWidth: number;
  pinstripeCount: 0 | 1 | 2 | 3;
  carbonHood: boolean;
  rearContrast: boolean;
  basePattern: PatternStyle;
  finish: FinishType;
} {
  // 1. Quantized color histogram (32-step buckets)
  const buckets = new Map<string, { r: number; g: number; b: number; count: number; score: number }>();
  let leftDiffSum = 0;
  let symPairs = 0;
  let hoodLumaSum = 0;
  let hoodCount = 0;
  let rearLumaSum = 0;
  let rearCount = 0;
  let bodyLumaSum = 0;
  let bodyCount = 0;
  let gxSum = 0;
  let gySum = 0;
  let edgeTransitions = 0;

  const pxAt = (x: number, y: number): [number, number, number] => {
    const i = (y * SAMPLE_SIZE + x) * 4;
    return [pixels[i], pixels[i + 1], pixels[i + 2]];
  };

  for (let y = 1; y < SAMPLE_SIZE - 1; y++) {
    for (let x = 1; x < SAMPLE_SIZE - 1; x++) {
      const idx = (y * SAMPLE_SIZE + x) * 4;
      if (pixels[idx + 3] < 32) continue;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];

      const br = r >> 5;
      const bg = g >> 5;
      const bb = b >> 5;
      const key = `${br}_${bg}_${bb}`;
      const sat = saturation(r, g, b);
      const cur = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0 };
      cur.r += r;
      cur.g += g;
      cur.b += b;
      cur.count += 1;
      cur.score += 1 + sat * 1.4;
      buckets.set(key, cur);

      const lum = luma(r, g, b);
      bodyLumaSum += lum;
      bodyCount++;
      if (y < SAMPLE_SIZE * 0.3 && x > SAMPLE_SIZE * 0.25 && x < SAMPLE_SIZE * 0.75) {
        hoodLumaSum += lum;
        hoodCount++;
      }
      if (y > SAMPLE_SIZE * 0.72) {
        rearLumaSum += lum;
        rearCount++;
      }

      if (x < SAMPLE_SIZE / 2) {
        const mirror = pxAt(SAMPLE_SIZE - 1 - x, y);
        leftDiffSum += colorDist([r, g, b], mirror);
        symPairs++;
      }

      // Lightweight Sobel orientation + color-change density
      const pL = luma(...pxAt(x - 1, y));
      const pR = luma(...pxAt(x + 1, y));
      const pU = luma(...pxAt(x, y - 1));
      const pD = luma(...pxAt(x, y + 1));
      const gx = pR - pL;
      const gy = pD - pU;
      const mag = Math.hypot(gx, gy);
      if (mag > 28) {
        edgeTransitions++;
        gxSum += Math.abs(gx) * (gx >= 0 ? 1 : -1);
        gySum += Math.abs(gy);
      }
    }
  }

  const ranked = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .map((b) => [Math.round(b.r / b.count), Math.round(b.g / b.count), Math.round(b.b / b.count)] as [number, number, number]);

  const distinct: Array<[number, number, number]> = [];
  for (const c of ranked) {
    if (distinct.every((d) => colorDist(d, c) >= 44)) {
      distinct.push(c);
    }
    if (distinct.length >= 4) break;
  }

  // Also check highest-saturation cluster for vivid accent
  const vivid = Array.from(buckets.values())
    .sort((a, b) => b.score - a.score)
    .map((b) => [Math.round(b.r / b.count), Math.round(b.g / b.count), Math.round(b.b / b.count)] as [number, number, number]);
  for (const c of vivid) {
    if (distinct.length >= 4) break;
    if (distinct.every((d) => colorDist(d, c) >= 32)) {
      distinct.push(c);
    }
  }

  const p0 = distinct[0] || [18, 24, 34];
  const p1 = distinct[1] || [36, 48, 68];
  const p2 = distinct[2] || [0, 230, 153];
  const p3 = distinct[3] || [248, 250, 252];

  const avgMirrorDiff = symPairs > 0 ? leftDiffSum / symPairs : 0;
  const asymSplit = avgMirrorDiff > 34 ? Number(Math.min(0.65, Math.max(0.36, avgMirrorDiff / 160)).toFixed(2)) : 0;

  const rawAngle = Math.round((Math.atan2(gxSum, Math.max(1, gySum)) * 180) / Math.PI);
  const cutAngle = Math.max(-55, Math.min(55, rawAngle));
  const edgeRatio = edgeTransitions / (SAMPLE_SIZE * SAMPLE_SIZE);
  const stripeWidth = Number(Math.min(0.16, Math.max(0.05, 0.05 + edgeRatio * 0.45)).toFixed(3));
  const pinstripeCount: 0 | 1 | 2 | 3 = edgeRatio > 0.14 ? 3 : edgeRatio > 0.06 ? 2 : 1;

  const avgBody = bodyCount > 0 ? bodyLumaSum / bodyCount : 100;
  const avgHood = hoodCount > 0 ? hoodLumaSum / hoodCount : avgBody;
  const avgRear = rearCount > 0 ? rearLumaSum / rearCount : avgBody;
  const carbonHood = avgHood < 42 && avgHood < avgBody - 18;
  const rearContrast = Math.abs(avgRear - avgBody) > 26;

  let basePattern: PatternStyle = "solid-factory";
  if (asymSplit > 0.42) basePattern = "endurance-split";
  else if (Math.abs(cutAngle) <= 8 && edgeRatio > 0.05) basePattern = "racing-stripes";
  else if (edgeRatio > 0.16) basePattern = "apex-shards";
  else if (Math.abs(cutAngle) >= 24) basePattern = "chevron-works";
  else if (carbonHood) basePattern = "carbon-hood-roof";

  const finish: FinishType = avgBody < 45 ? "satin" : edgeRatio > 0.15 ? "metallic" : "gloss";

  return {
    palette: {
      primary: rgbToHex(...p0),
      secondary: rgbToHex(...p1),
      accent: rgbToHex(...p2),
      detail: rgbToHex(...p3),
    },
    cutAngle,
    asymSplit,
    stripeWidth,
    pinstripeCount,
    carbonHood,
    rearContrast,
    basePattern,
    finish,
  };
}

export async function analyzeLocalSkinFile(file: File, seqNum: number): Promise<PatternRecipe116 | null> {
  if (!SUPPORTED_RE.test(file.name)) return null;
  const pixels = await decodeFileToSamplePixels(file);
  if (!pixels) return null;

  const extracted = extractPaletteAndLayout(pixels);
  const baseTitle = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\bcar\s*\d+\b/gi, "")
    .trim()
    .slice(0, 22) || "Skin Local";

  const code = `#L${String(seqNum).padStart(2, "0")}`;
  return {
    id: `p116-loc-${Date.now().toString(36)}-${seqNum}`,
    code,
    label: `${code} · ${baseTitle}`,
    cat: "custom",
    inspiration: `Inspirado en local: ${file.name}`,
    basePattern: extracted.basePattern,
    finish: extracted.finish,
    cutAngle: extracted.cutAngle,
    stripeWidth: extracted.stripeWidth,
    pinstripeCount: extracted.pinstripeCount,
    asymSplit: extracted.asymSplit,
    flowCurvature: extracted.asymSplit > 0 ? 0.12 : 0.06,
    carbonHood: extracted.carbonHood,
    carbonWing: false,
    rearContrast: extracted.rearContrast,
    suggestedPalette: extracted.palette,
  };
}

export async function scanLocalSkinFiles(
  files: File[],
  existingCustomCount: number,
  onProgress?: (done: number, total: number) => void,
): Promise<PatternRecipe116[]> {
  const valid = files.filter((f) => SUPPORTED_RE.test(f.name) && !f.name.startsWith("._")).slice(0, 80);
  const results: PatternRecipe116[] = [];
  for (let i = 0; i < valid.length; i++) {
    onProgress?.(i + 1, valid.length);
    try {
      const recipe = await analyzeLocalSkinFile(valid[i], existingCustomCount + results.length + 1);
      if (recipe) results.push(recipe);
    } catch {
      // Skip unreadable/corrupted file without aborting batch scan
    }
  }
  return results;
}
