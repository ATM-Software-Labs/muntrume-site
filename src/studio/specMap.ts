/**
 * Muntrume Motorsport · iRacing Spec Map Generator (`car_spec_<id>.tga`).
 * Maps per-layer paint finishes (matte, satin, gloss, metallic, chrome) into iRacing RGB channels:
 *   R = Metallic  (0..255)
 *   G = Roughness (0..255)
 *   B = Clearcoat (0..255)
 */
import { encodeTgaFromImageData } from "../lib/skins/tga-codec";
import type { StudioLayer } from "./layersStore";

export type SpecFinishType = "matte" | "satin" | "gloss" | "metallic" | "chrome";

export interface SpecChannelRgb {
  r: number; // Metallic
  g: number; // Roughness
  b: number; // Clearcoat
}

export const SPEC_FINISH_CHANNELS: Record<SpecFinishType, SpecChannelRgb> = {
  matte: { r: 16, g: 218, b: 18 },
  satin: { r: 44, g: 122, b: 118 },
  gloss: { r: 22, g: 28, b: 242 },
  metallic: { r: 196, g: 52, b: 234 },
  chrome: { r: 248, g: 14, b: 255 },
};

export function finishToSpecRgb(finish: SpecFinishType | string | undefined): SpecChannelRgb {
  const key = String(finish || "gloss").toLowerCase() as SpecFinishType;
  return SPEC_FINISH_CHANNELS[key] || SPEC_FINISH_CHANNELS.gloss;
}

/**
 * Generates an RGBA ImageData buffer representing the iRacing RGB Spec Map derived from
 * base finish and per-layer finish overrides. Works in both Window and Web Worker contexts.
 */
export function buildSpecMapBuffer(
  size: 2048 | 4096,
  baseFinish: SpecFinishType,
  layerFinishes: Array<{ finish: SpecFinishType; rect?: { x: number; y: number; w: number; h: number } }> = [],
): { width: number; height: number; data: Uint8ClampedArray } {
  const data = new Uint8ClampedArray(size * size * 4);
  const baseRgb = finishToSpecRgb(baseFinish);

  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    data[idx] = baseRgb.r;
    data[idx + 1] = baseRgb.g;
    data[idx + 2] = baseRgb.b;
    data[idx + 3] = 255;
  }

  for (const lf of layerFinishes) {
    if (!lf.rect) continue;
    const rgb = finishToSpecRgb(lf.finish);
    const x0 = Math.max(0, Math.floor(lf.rect.x * size));
    const y0 = Math.max(0, Math.floor(lf.rect.y * size));
    const x1 = Math.min(size, Math.ceil((lf.rect.x + lf.rect.w) * size));
    const y1 = Math.min(size, Math.ceil((lf.rect.y + lf.rect.h) * size));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * size + x) * 4;
        data[idx] = rgb.r;
        data[idx + 1] = rgb.g;
        data[idx + 2] = rgb.b;
        data[idx + 3] = 255;
      }
    }
  }

  return { width: size, height: size, data };
}

export function encodeSpecMapTga(
  size: 2048 | 4096,
  baseFinish: SpecFinishType,
  layerFinishes: Array<{ finish: SpecFinishType; rect?: { x: number; y: number; w: number; h: number } }> = [],
): Uint8Array {
  const buf = buildSpecMapBuffer(size, baseFinish, layerFinishes);
  return encodeTgaFromImageData(buf as unknown as ImageData, false);
}

export function inferBaseFinishFromLayers(layers: StudioLayer[], fallback: SpecFinishType = "gloss"): SpecFinishType {
  const base = layers.find((l) => l.kind === "base" && l.visible);
  if (!base) return fallback;
  const n = base.name.toLowerCase();
  if (n.includes("chrome") || n.includes("crom")) return "chrome";
  if (n.includes("metallic") || n.includes("metálic")) return "metallic";
  if (n.includes("satin")) return "satin";
  if (n.includes("matte") || n.includes("mate")) return "matte";
  return fallback;
}
