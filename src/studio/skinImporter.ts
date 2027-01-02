/**
 * Muntrume Motorsport · Local-First Skin Importer (.png / .tga / .zip) & Crisp 2K/4K Unpremultiplied Exporter.
 * Reuses pure client-side TGA codec (no uploads, zero server calls).
 */
import JSZip from "jszip";
import { decodeTgaToImageData, encodeTgaFromImageData } from "../lib/skins/tga-codec";
import type { StudioLayer } from "./layersStore";

export interface ImportedSkinMeta {
  carId?: string;
  designName?: string;
  author?: string;
  resolution?: number;
  [key: string]: unknown;
}

export interface ImportedSkinResult {
  layer: StudioLayer;
  width: number;
  height: number;
  sourceFormat: "png" | "tga" | "zip";
  filename: string;
  meta: ImportedSkinMeta | null;
}

function imageDataToPngDataUrl(imgData: ImageData): string {
  const canvas = document.createElement("canvas");
  canvas.width = imgData.width;
  canvas.height = imgData.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo inicializar Canvas 2D para decodificar TGA.");
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL("image/png");
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen importada."));
    reader.readAsDataURL(blob);
  });
}

function measureImageDataUrl(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 2048, height: img.naturalHeight || 2048 });
    img.onerror = () => reject(new Error("No se pudo decodificar la imagen."));
    img.src = dataUrl;
  });
}

export function createEditableImportedBaseLayer(opts: {
  filename: string;
  dataUrl: string;
  width: number;
  height: number;
  ghostReference?: boolean;
}): StudioLayer {
  return {
    id: `imported_base_${Date.now().toString(36)}`,
    name: `Base importada (${opts.filename})`,
    kind: "base",
    slot: null,
    blendMode: "source-over",
    opacity: opts.ghostReference ? 0.32 : 1,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
    visible: true,
    locked: false, // Never force-locked: fully movable, scalable, deletable & blendable
    ghostReference: Boolean(opts.ghostReference),
    src: opts.dataUrl,
    assetWidth: opts.width,
    assetHeight: opts.height,
    assetFile: opts.filename,
    sourceTag: "imported",
  };
}

/**
 * Imports an existing skin locally from `.png`, `.tga` (client TGA decoder), or `.zip` (`car*.tga`/`car*.png` + `meta.json`).
 */
export async function importExistingSkinFile(file: File, opts: { asGhostReference?: boolean } = {}): Promise<ImportedSkinResult> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".tga")) {
    const buf = await file.arrayBuffer();
    const imgData = decodeTgaToImageData(buf);
    const dataUrl = imageDataToPngDataUrl(imgData);
    return {
      layer: createEditableImportedBaseLayer({
        filename: file.name,
        dataUrl,
        width: imgData.width,
        height: imgData.height,
        ghostReference: opts.asGhostReference,
      }),
      width: imgData.width,
      height: imgData.height,
      sourceFormat: "tga",
      filename: file.name,
      meta: null,
    };
  }

  if (lower.endsWith(".zip")) {
    const zip = await JSZip.loadAsync(file);
    const names = Object.keys(zip.files).filter((k) => !zip.files[k].dir && !/(^|\/)(__MACOSX|\.)/i.test(k));

    let meta: ImportedSkinMeta | null = null;
    const metaEntry = names.find((n) => /(^|\/)meta\.json$/i.test(n));
    if (metaEntry) {
      try {
        meta = JSON.parse(await zip.file(metaEntry)!.async("string")) as ImportedSkinMeta;
      } catch {
        meta = null;
      }
    }

    const skinEntry =
      names.find((n) => /(^|\/)car(?:_[^/]+)?\.(tga|png)$/i.test(n) && !/spec|num|decal/i.test(n)) ||
      names.find((n) => /\.(tga|png)$/i.test(n) && !/spec/i.test(n));

    if (!skinEntry) {
      throw new Error("El archivo .zip no contiene ninguna skin car.tga o car.png válida.");
    }

    const arrBuf = await zip.file(skinEntry)!.async("arraybuffer");
    if (skinEntry.toLowerCase().endsWith(".tga")) {
      const imgData = decodeTgaToImageData(arrBuf);
      const dataUrl = imageDataToPngDataUrl(imgData);
      return {
        layer: createEditableImportedBaseLayer({
          filename: skinEntry.split("/").pop() || file.name,
          dataUrl,
          width: imgData.width,
          height: imgData.height,
          ghostReference: opts.asGhostReference,
        }),
        width: imgData.width,
        height: imgData.height,
        sourceFormat: "zip",
        filename: skinEntry.split("/").pop() || file.name,
        meta,
      };
    }

    const pngBlob = new Blob([arrBuf], { type: "image/png" });
    const dataUrl = await blobToDataUrl(pngBlob);
    const dims = await measureImageDataUrl(dataUrl);
    return {
      layer: createEditableImportedBaseLayer({
        filename: skinEntry.split("/").pop() || file.name,
        dataUrl,
        width: dims.width,
        height: dims.height,
        ghostReference: opts.asGhostReference,
      }),
      width: dims.width,
      height: dims.height,
      sourceFormat: "zip",
      filename: skinEntry.split("/").pop() || file.name,
      meta,
    };
  }

  // Standard PNG / WebP / JPG
  const dataUrl = await blobToDataUrl(file);
  const dims = await measureImageDataUrl(dataUrl);
  return {
    layer: createEditableImportedBaseLayer({
      filename: file.name,
      dataUrl,
      width: dims.width,
      height: dims.height,
      ghostReference: opts.asGhostReference,
    }),
    width: dims.width,
    height: dims.height,
    sourceFormat: "png",
    filename: file.name,
    meta: null,
  };
}

/**
 * Unpremultiplies RGB edge pixels against a clean matte color (prevents dark halos in TGA/PNG mipmaps)
 * and encodes into 2048x2048 or 4096x4096 uncompressed 24-bit TGA (Trading Paints standard) or PNG Blob.
 */
export function unpremultiplyEdgesInPlace(imageData: ImageData, fallbackRgb: [number, number, number] = [15, 23, 34]): ImageData {
  const { data } = imageData;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    if (a === 0) {
      data[i] = fallbackRgb[0];
      data[i + 1] = fallbackRgb[1];
      data[i + 2] = fallbackRgb[2];
      data[i + 3] = 255;
    } else {
      const inv = 255 / a;
      data[i] = Math.min(255, Math.round(data[i] * inv));
      data[i + 1] = Math.min(255, Math.round(data[i + 1] * inv));
      data[i + 2] = Math.min(255, Math.round(data[i + 2] * inv));
      data[i + 3] = 255;
    }
  }
  return imageData;
}

export async function exportCanvasClean(
  sourceCanvas: HTMLCanvasElement,
  format: "png" | "tga",
  resolution: 2048 | 4096 = 2048,
): Promise<Blob> {
  const out = document.createElement("canvas");
  out.width = resolution;
  out.height = resolution;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No se pudo crear el lienzo de exportación.");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, 0, 0, resolution, resolution);

  if (format === "tga") {
    const imgData = ctx.getImageData(0, 0, resolution, resolution);
    unpremultiplyEdgesInPlace(imgData);
    const bytes = encodeTgaFromImageData(imgData, false);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return new Blob([copy.buffer], { type: "image/x-tga" });
  }

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("No se pudo generar el PNG."));
    }, "image/png");
  });
}

export { decodeTgaToImageData, encodeTgaFromImageData };
