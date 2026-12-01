/**
 * MMT Skins Studio — Pro PBR Texture, Ambient Occlusion (AO), Micro-Textures,
 * Endurance Grime, and UV Edge Padding / Bleed Engine (100% Local-First).
 */

import * as THREE from "three";
import type { ZoneKey, ZoneRect } from "./types";

export type PbrMicroTexture = "none" | "carbon2x2" | "metalFlake" | "brushed";

export interface PbrStudioFxSettings {
  /** Ambient Occlusion & Panel Lines intensity (0..0.40 -> 0–40%) */
  aoIntensity: number;
  /** Whether to use procedural panel lines when no custom AO map is uploaded for this car */
  aoAutoPanelLines: boolean;
  /** High-precision PBR micro-texture */
  microTexture: PbrMicroTexture;
  /** Optional endurance dirt / rubber marbles intensity (0..1 -> 0–100%, default 0 clean) */
  grimeIntensity: number;
  /** Apply 10px UV edge padding/bleed when exporting .TGA to prevent mipmap seams in iRacing */
  edgeBleedEnabled: boolean;
  /** Edge padding radius in pixels (8..12, default 10) */
  edgeBleedPx: number;
}

export const DEFAULT_PBR_STUDIO_FX: PbrStudioFxSettings = {
  aoIntensity: 0.18,
  aoAutoPanelLines: true,
  microTexture: "none",
  grimeIntensity: 0,
  edgeBleedEnabled: true,
  edgeBleedPx: 10,
};

// ─── 1. Per-Car Ambient Occlusion (AO) Map Storage in IndexedDB ──────────────
const AO_DB_NAME = "mmt_pbr_ao_v1";
const AO_STORE = "car_ao_maps";
const aoImageCache = new Map<string, HTMLImageElement | null>();

function openAoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(AO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(AO_STORE)) {
        req.result.createObjectStore(AO_STORE, { keyPath: "carSlug" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("AO IndexedDB error"));
  });
}

export async function saveCarAoMapToIdb(carSlug: string, dataUrl: string): Promise<HTMLImageElement | null> {
  const key = (carSlug || "").toLowerCase();
  const db = await openAoDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AO_STORE, "readwrite");
    tx.objectStore(AO_STORE).put({ carSlug: key, dataUrl, updatedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  const img = await loadImageFromUrl(dataUrl);
  aoImageCache.set(key, img);
  return img;
}

export async function loadCarAoMapFromIdb(carSlug: string): Promise<HTMLImageElement | null> {
  const key = (carSlug || "").toLowerCase();
  if (aoImageCache.has(key)) return aoImageCache.get(key) ?? null;
  try {
    const db = await openAoDb();
    const rec = await new Promise<{ dataUrl?: string } | undefined>((resolve, reject) => {
      const tx = db.transaction(AO_STORE, "readonly");
      const req = tx.objectStore(AO_STORE).get(key);
      req.onsuccess = () => resolve(req.result as { dataUrl?: string } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (rec?.dataUrl) {
      const img = await loadImageFromUrl(rec.dataUrl);
      aoImageCache.set(key, img);
      return img;
    }
  } catch {
    // Non-fatal
  }
  aoImageCache.set(key, null);
  return null;
}

export async function deleteCarAoMapFromIdb(carSlug: string): Promise<void> {
  const key = (carSlug || "").toLowerCase();
  aoImageCache.delete(key);
  try {
    const db = await openAoDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(AO_STORE, "readwrite");
      tx.objectStore(AO_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {}
}

export function getCachedCarAoImage(carSlug: string): HTMLImageElement | null {
  return aoImageCache.get((carSlug || "").toLowerCase()) ?? null;
}

function loadImageFromUrl(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// ─── 2. AO & Panel Lines Multiply Overlay ────────────────────────────────────
export function renderAoAndPanelLinesOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  zones: Record<ZoneKey, ZoneRect>,
  settings: PbrStudioFxSettings,
  customAoImg: HTMLImageElement | null,
): void {
  const intensity = Math.max(0, Math.min(0.4, settings.aoIntensity));
  if (intensity <= 0.005) return;

  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = intensity;

  if (customAoImg) {
    // User's real per-car AO texture in exact 1:1 UV Multiply mode
    ctx.drawImage(customAoImg, 0, 0, size, size);
    ctx.restore();
    return;
  }

  if (!settings.aoAutoPanelLines) {
    ctx.restore();
    return;
  }

  // Calibrated procedural AO shading + crisp motorsport panel shutlines
  const panelKeys: ZoneKey[] = ["hood", "roof", "leftSide", "rightSide", "frontBumper", "rearBumper", "rearWing"];
  for (const k of panelKeys) {
    const z = zones[k];
    if (!z) continue;
    const x = z.x * size;
    const y = z.y * size;
    const w = z.w * size;
    const h = z.h * size;

    // Soft inner edge ambient occlusion vignette (wheel arches, door sills, vents)
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, "rgba(18, 22, 30, 0.42)");
    grad.addColorStop(0.12, "rgba(255, 255, 255, 0)");
    grad.addColorStop(0.86, "rgba(255, 255, 255, 0)");
    grad.addColorStop(1, "rgba(12, 16, 22, 0.58)");
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Crisp panel shutline border (hood seam, door shutline, bumper split)
    ctx.strokeStyle = "rgba(10, 14, 20, 0.72)";
    ctx.lineWidth = Math.max(1.2, size * 0.0011);
    ctx.strokeRect(x + 2, y + 2, Math.max(2, w - 4), Math.max(2, h - 4));

    // Door vertical shutline & vent recess on left/right sides
    if (k === "leftSide" || k === "rightSide") {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.34, y + h * 0.08);
      ctx.lineTo(x + w * 0.34, y + h * 0.92);
      ctx.moveTo(x + w * 0.72, y + h * 0.08);
      ctx.lineTo(x + w * 0.72, y + h * 0.92);
      ctx.stroke();
    }
    // Hood aero extractor louvre AO recess
    if (k === "hood") {
      const vg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.48, w * 0.04, x + w * 0.5, y + h * 0.48, w * 0.28);
      vg.addColorStop(0, "rgba(15, 20, 28, 0.50)");
      vg.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = vg;
      ctx.fillRect(x, y, w, h);
    }
  }

  ctx.restore();
}

// ─── 3. Procedural Micro-Textures (Carbon 2x2, Metal Flake, Brushed) ─────────
const tileCache = new Map<string, HTMLCanvasElement>();

function getMicroTile(kind: PbrMicroTexture): HTMLCanvasElement | null {
  if (kind === "none") return null;
  if (tileCache.has(kind)) return tileCache.get(kind)!;

  const c = document.createElement("canvas");
  if (kind === "carbon2x2") {
    c.width = 32;
    c.height = 32;
    const cx = c.getContext("2d")!;
    cx.fillStyle = "#181b20";
    cx.fillRect(0, 0, 32, 32);
    // True 2x2 twill carbon weave
    for (let y = 0; y < 32; y += 4) {
      for (let x = 0; x < 32; x += 4) {
        const phase = ((x / 4 + y / 4) % 4 + 4) % 4;
        const g = cx.createLinearGradient(x, y, x + 4, y + 4);
        if (phase < 2) {
          g.addColorStop(0, "rgba(255,255,255,0.22)");
          g.addColorStop(1, "rgba(0,0,0,0.28)");
        } else {
          g.addColorStop(0, "rgba(0,0,0,0.34)");
          g.addColorStop(1, "rgba(255,255,255,0.10)");
        }
        cx.fillStyle = g;
        cx.fillRect(x, y, 4, 4);
      }
    }
  } else if (kind === "metalFlake") {
    c.width = 128;
    c.height = 128;
    const cx = c.getContext("2d")!;
    cx.clearRect(0, 0, 128, 128);
    // Deterministic high-frequency metallic sparkle particles
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 680; i++) {
      const x = rand() * 128;
      const y = rand() * 128;
      const bright = rand() > 0.45 ? 255 : 20;
      const alpha = 0.08 + rand() * 0.22;
      cx.fillStyle = `rgba(${bright},${bright},${bright},${alpha.toFixed(2)})`;
      cx.fillRect(x, y, 1.5, 1.5);
    }
  } else if (kind === "brushed") {
    c.width = 128;
    c.height = 128;
    const cx = c.getContext("2d")!;
    cx.clearRect(0, 0, 128, 128);
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < 128; y++) {
      const v = rand() > 0.5 ? 255 : 0;
      const a = 0.04 + rand() * 0.14;
      cx.fillStyle = `rgba(${v},${v},${v},${a.toFixed(2)})`;
      cx.fillRect(0, y, 128, 1);
    }
  }

  tileCache.set(kind, c);
  return c;
}

export function renderMicroTextureAlbedo(
  ctx: CanvasRenderingContext2D,
  size: number,
  kind: PbrMicroTexture,
): void {
  const tile = getMicroTile(kind);
  if (!tile) return;
  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  ctx.globalCompositeOperation = kind === "carbon2x2" ? "overlay" : "soft-light";
  ctx.globalAlpha = kind === "carbon2x2" ? 0.34 : kind === "metalFlake" ? 0.38 : 0.30;
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

export function renderMicroTextureSpecMap(
  ctx: CanvasRenderingContext2D,
  size: number,
  kind: PbrMicroTexture,
): void {
  const tile = getMicroTile(kind);
  if (!tile) return;
  const pat = ctx.createPattern(tile, "repeat");
  if (!pat) return;
  ctx.save();
  // Modulates iRacing Spec Map channels (R=metallic, G=roughness, B=clearcoat)
  ctx.globalCompositeOperation = "overlay";
  ctx.globalAlpha = kind === "carbon2x2" ? 0.28 : kind === "metalFlake" ? 0.32 : 0.26;
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}

export function createThreeMicroTextureMaps(
  kind: PbrMicroTexture,
): { bumpMap: THREE.CanvasTexture | null; bumpScale: number; roughnessDelta: number; metalnessDelta: number } {
  const tile = getMicroTile(kind);
  if (!tile) return { bumpMap: null, bumpScale: 0, roughnessDelta: 0, metalnessDelta: 0 };
  const tex = new THREE.CanvasTexture(tile);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === "carbon2x2" ? 44 : 18, kind === "carbon2x2" ? 44 : 18);
  tex.needsUpdate = true;
  if (kind === "carbon2x2") {
    return { bumpMap: tex, bumpScale: 0.014, roughnessDelta: 0.08, metalnessDelta: 0.05 };
  }
  if (kind === "metalFlake") {
    return { bumpMap: tex, bumpScale: 0.006, roughnessDelta: -0.05, metalnessDelta: 0.22 };
  }
  return { bumpMap: tex, bumpScale: 0.009, roughnessDelta: 0.10, metalnessDelta: 0.18 };
}

// ─── 4. Optional Endurance Race Grime / Rubber Marbles (0–100%) ──────────────
export function renderEnduranceGrimeOverlay(
  ctx: CanvasRenderingContext2D,
  size: number,
  zones: Record<ZoneKey, ZoneRect>,
  grimeIntensity: number,
): void {
  const level = Math.max(0, Math.min(1, grimeIntensity));
  if (level <= 0.005) return;

  ctx.save();
  let seed = 994512;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Target endurance wear zones: front bumper/nose, lower side skirts, rear diffuser/bumper
  const wearZones: Array<{ key: ZoneKey; weight: number; bottomBias: boolean }> = [
    { key: "frontBumper", weight: 1.0, bottomBias: false },
    { key: "hood", weight: 0.45, bottomBias: true },
    { key: "leftSide", weight: 0.85, bottomBias: true },
    { key: "rightSide", weight: 0.85, bottomBias: true },
    { key: "rearBumper", weight: 0.75, bottomBias: true },
  ];

  for (const wz of wearZones) {
    const z = zones[wz.key];
    if (!z) continue;
    const x = z.x * size;
    const y = z.y * size;
    const w = z.w * size;
    const h = z.h * size;

    // Subtle brake dust / road film gradient near lower edge or nose
    const dustGrad = ctx.createLinearGradient(x, y, x, y + h);
    if (wz.bottomBias) {
      dustGrad.addColorStop(0, "rgba(28, 24, 20, 0)");
      dustGrad.addColorStop(0.55, "rgba(28, 24, 20, 0)");
      dustGrad.addColorStop(1, `rgba(24, 20, 16, ${(0.42 * level * wz.weight).toFixed(3)})`);
    } else {
      dustGrad.addColorStop(0, `rgba(22, 19, 16, ${(0.38 * level * wz.weight).toFixed(3)})`);
      dustGrad.addColorStop(1, `rgba(22, 19, 16, ${(0.18 * level * wz.weight).toFixed(3)})`);
    }
    ctx.fillStyle = dustGrad;
    ctx.fillRect(x, y, w, h);

    // Rubber marbles & aerodynamic streak specks
    const speckCount = Math.round(90 * level * wz.weight);
    for (let i = 0; i < speckCount; i++) {
      const sx = x + rand() * w;
      const sy = wz.bottomBias ? y + h * (0.52 + rand() * 0.48) : y + rand() * h;
      const sr = (0.0012 + rand() * 0.0038) * size;
      const alpha = (0.18 + rand() * 0.45) * level;
      ctx.fillStyle = `rgba(18, 16, 15, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr * (1.2 + rand() * 1.8), sr * 0.7, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

// ─── 5. UV Edge Padding / Bleed (8–12 px) for .TGA Export ────────────────────
/**
 * Dilates opaque UV island border pixels outward by `padPx` pixels (8–12 px)
 * over any transparent/seam pixels so iRacing mipmap downsampling never produces
 * white or dark seam lines across UV island boundaries.
 */
export function applyUvEdgePaddingBleed(canvas: HTMLCanvasElement, padPx = 10): void {
  const radius = Math.max(1, Math.min(16, Math.round(padPx)));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const src = img.data;

  // Quick check: if every pixel is already fully opaque (alpha == 255), nothing needs dilation
  let hasTransparent = false;
  for (let i = 3; i < src.length; i += 64) {
    if (src[i] < 250) {
      hasTransparent = true;
      break;
    }
  }
  if (!hasTransparent) return;

  let cur = new Uint8ClampedArray(src);
  let nxt = new Uint8ClampedArray(src);
  const offsets = [-4, 4, -w * 4, w * 4];

  for (let pass = 0; pass < radius; pass++) {
    let changed = false;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w * 4;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x * 4;
        if (cur[idx + 3] >= 250) continue;
        let r = 0, g = 0, b = 0, cnt = 0;
        for (let k = 0; k < 4; k++) {
          const nIdx = idx + offsets[k];
          if (cur[nIdx + 3] >= 250) {
            r += cur[nIdx];
            g += cur[nIdx + 1];
            b += cur[nIdx + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          nxt[idx] = Math.round(r / cnt);
          nxt[idx + 1] = Math.round(g / cnt);
          nxt[idx + 2] = Math.round(b / cnt);
          nxt[idx + 3] = 255;
          changed = true;
        }
      }
    }
    if (!changed) break;
    cur.set(nxt);
  }

  img.data.set(cur);
  ctx.putImageData(img, 0, 0);
}
