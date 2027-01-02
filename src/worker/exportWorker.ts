/**
 * Muntrume Motorsport · Non-Blocking OffscreenCanvas Export Worker (4K PNG / unpremultiplied TGA / Spec TGA).
 * Automatically falls back to the main thread when DedicatedWorker or OffscreenCanvas is unavailable.
 */
import { encodeTgaFromImageData } from "../lib/skins/tga-codec";
import { encodeSpecMapTga, type SpecFinishType } from "../studio/specMap";

export interface ExportWorkerRequest {
  id: string;
  format: "png" | "tga";
  resolution: 2048 | 4096;
  bitmap?: ImageBitmap;
  rgba?: Uint8ClampedArray;
  srcWidth?: number;
  srcHeight?: number;
  includeSpecMap?: boolean;
  finish?: SpecFinishType;
}

export interface ExportWorkerResponse {
  id: string;
  ok: boolean;
  diffuseBytes?: ArrayBuffer;
  specBytes?: ArrayBuffer;
  mime?: string;
  error?: string;
}

function unpremultiplyRgba(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a === 255) continue;
    if (a === 0) {
      data[i] = 15;
      data[i + 1] = 23;
      data[i + 2] = 34;
      data[i + 3] = 255;
    } else {
      const inv = 255 / a;
      data[i] = Math.min(255, Math.round(data[i] * inv));
      data[i + 1] = Math.min(255, Math.round(data[i + 1] * inv));
      data[i + 2] = Math.min(255, Math.round(data[i + 2] * inv));
      data[i + 3] = 255;
    }
  }
}

async function processExportRequest(req: ExportWorkerRequest): Promise<ExportWorkerResponse> {
  try {
    const res = req.resolution;
    let diffuseBytes: ArrayBuffer;
    let mime: string;

    if (req.format === "png" && typeof OffscreenCanvas !== "undefined" && req.bitmap) {
      const canvas = new OffscreenCanvas(res, res);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("OffscreenCanvas 2D no disponible.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(req.bitmap, 0, 0, res, res);
      req.bitmap.close();
      const blob = await canvas.convertToBlob({ type: "image/png" });
      diffuseBytes = await blob.arrayBuffer();
      mime = "image/png";
    } else if (req.bitmap && typeof OffscreenCanvas !== "undefined") {
      const canvas = new OffscreenCanvas(res, res);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("OffscreenCanvas 2D no disponible.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(req.bitmap, 0, 0, res, res);
      req.bitmap.close();
      const imgData = ctx.getImageData(0, 0, res, res);
      unpremultiplyRgba(imgData.data);
      const tga = encodeTgaFromImageData(imgData, false);
      const copy = new Uint8Array(tga.byteLength);
      copy.set(tga);
      diffuseBytes = copy.buffer;
      mime = "image/x-tga";
    } else if (req.rgba && req.srcWidth && req.srcHeight) {
      const copyPixels = new Uint8ClampedArray(req.rgba);
      unpremultiplyRgba(copyPixels);
      const tga = encodeTgaFromImageData(
        { width: req.srcWidth, height: req.srcHeight, data: copyPixels } as unknown as ImageData,
        false,
      );
      const out = new Uint8Array(tga.byteLength);
      out.set(tga);
      diffuseBytes = out.buffer;
      mime = "image/x-tga";
    } else {
      throw new Error("Falta fuente de imagen para exportar.");
    }

    let specBytes: ArrayBuffer | undefined;
    if (req.includeSpecMap) {
      const specTga = encodeSpecMapTga(res, req.finish || "gloss");
      const specCopy = new Uint8Array(specTga.byteLength);
      specCopy.set(specTga);
      specBytes = specCopy.buffer;
    }

    return { id: req.id, ok: true, diffuseBytes, specBytes, mime };
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// Worker runtime listener (only activates inside DedicatedWorkerGlobalScope)
const workerScope = typeof self !== "undefined" && typeof window === "undefined" ? self : null;
if (workerScope && typeof workerScope.addEventListener === "function") {
  workerScope.addEventListener("message", (ev: MessageEvent<ExportWorkerRequest>) => {
    void processExportRequest(ev.data).then((resp) => {
      const transfers: Transferable[] = [];
      if (resp.diffuseBytes) transfers.push(resp.diffuseBytes);
      if (resp.specBytes) transfers.push(resp.specBytes);
      (workerScope as unknown as { postMessage: (m: unknown, t?: Transferable[]) => void }).postMessage(resp, transfers);
    });
  });
}

/**
 * Main-thread helper that runs export in a Web Worker with automatic main-thread fallback.
 */
export async function exportCanvasOffThread(
  sourceCanvas: HTMLCanvasElement,
  opts: { format: "png" | "tga"; resolution: 2048 | 4096; includeSpecMap?: boolean; finish?: SpecFinishType },
): Promise<{ diffuseBlob: Blob; specBlob: Blob | null }> {
  const canUseWorker =
    typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function";

  if (canUseWorker) {
    try {
      const bitmap = await createImageBitmap(sourceCanvas);
      const worker = new Worker(new URL("./exportWorker.ts", import.meta.url), { type: "module" });
      const id = `exp-${Date.now()}`;
      const resp = await new Promise<ExportWorkerResponse>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<ExportWorkerResponse>) => {
          worker.terminate();
          resolve(e.data);
        };
        worker.onerror = (e) => {
          worker.terminate();
          reject(new Error(e.message || "Worker error"));
        };
        const msg: ExportWorkerRequest = {
          id,
          format: opts.format,
          resolution: opts.resolution,
          bitmap,
          includeSpecMap: opts.includeSpecMap,
          finish: opts.finish,
        };
        worker.postMessage(msg, [bitmap]);
      });
      if (resp.ok && resp.diffuseBytes) {
        return {
          diffuseBlob: new Blob([resp.diffuseBytes], { type: resp.mime || "application/octet-stream" }),
          specBlob: resp.specBytes ? new Blob([resp.specBytes], { type: "image/x-tga" }) : null,
        };
      }
    } catch {
      /* seamless fallback to main thread */
    }
  }

  // Main-thread fallback
  const out = document.createElement("canvas");
  out.width = opts.resolution;
  out.height = opts.resolution;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D no disponible.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, 0, 0, opts.resolution, opts.resolution);

  let diffuseBlob: Blob;
  if (opts.format === "tga") {
    const imgData = ctx.getImageData(0, 0, opts.resolution, opts.resolution);
    unpremultiplyRgba(imgData.data);
    const bytes = encodeTgaFromImageData(imgData, false);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    diffuseBlob = new Blob([copy.buffer], { type: "image/x-tga" });
  } else {
    diffuseBlob = await new Promise<Blob>((resolve, reject) => {
      out.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG fallido"))), "image/png");
    });
  }

  let specBlob: Blob | null = null;
  if (opts.includeSpecMap) {
    const specBytes = encodeSpecMapTga(opts.resolution, opts.finish || "gloss");
    const specCopy = new Uint8Array(specBytes.byteLength);
    specCopy.set(specBytes);
    specBlob = new Blob([specCopy.buffer], { type: "image/x-tga" });
  }
  return { diffuseBlob, specBlob };
}
