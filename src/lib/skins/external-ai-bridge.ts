/**
 * skins.muntru.me · External AI export / re-import bridge.
 * Does not modify studio-app.ts. Hooks the existing template + import inputs,
 * localStorage design snapshot, and the UV canvas after the studio composites.
 */
import JSZip from "jszip";
import { loadTemplateFile } from "./template-analyzer";
import { decodeTgaToImageData } from "./tga-codec";
import { bringUserLayersToTop } from "./legacy-skin-top-layer";
import { getArchetypeZones } from "./uv-archetypes";
import { getLocalUvMap } from "./uv-maps-loader";
import {
  alignToTemplateOutline,
  buildExternalAiPrompt,
  buildZoneDefinitionFromRects,
  buildZoneDefinitionFromUvMap,
  detectEmptyZones,
  generateSampleAiPaint,
  maskExcludedZones,
  planSizeNormalization,
  reapplyDecalOrientation,
  resizePixelBuffer,
  zoneRectsFromDefinition,
} from "./external-ai-core.mjs";

type PixelBuf = { width: number; height: number; data: Uint8ClampedArray };
type ZoneDef = ReturnType<typeof buildZoneDefinitionFromUvMap>;

const STATE_KEY = "mmt-skins-active-design-v2";

const ES: Record<string, string> = {
  "skn.ai.copied": "Prompt copiado.",
  "skn.ai.exported": "Paquete descargado: plantilla, mapa de zonas y prompt.",
  "skn.ai.resized": "Imagen redimensionada a {w}×{h}.",
  "skn.ai.aspect": "El aspecto no coincide con la plantilla; se ajustó al lienzo UV.",
  "skn.ai.aligned": "Alineada con el contorno de la plantilla ({dx}, {dy} px).",
  "skn.ai.applied": "Pintura base colocada. Capas del proyecto reaplicadas ({n}).",
  "skn.ai.missingNone": "Ninguna zona de pintura quedó vacía.",
  "skn.ai.needStudio": "Abre el estudio y elige un coche antes de exportar.",
  "skn.ai.importFail": "No se pudo leer la imagen de la IA.",
  "skn.ai.working": "Procesando en local…",
};

function tr(key: string, vars?: Record<string, string | number>): string {
  let out = ES[key] || key;
  try {
    const i18n = (window as unknown as { muntruI18n?: { lang?: string; t?: (k: string) => string | null } }).muntruI18n;
    if (i18n && i18n.lang && i18n.lang !== "es" && typeof i18n.t === "function") {
      const hit = i18n.t(key);
      if (typeof hit === "string" && hit) out = hit;
    }
  } catch {
    /* keep Spanish */
  }
  if (vars) for (const k of Object.keys(vars)) out = out.split("{" + k + "}").join(String(vars[k]));
  return out;
}

function currentCar(): { id: string; name: string; category: string } {
  const sel = document.getElementById("skCarSelect") as HTMLSelectElement | null;
  const id = (sel?.value || "bmwm4gt3").toLowerCase();
  const name = sel?.selectedOptions?.[0]?.textContent?.trim() || id;
  return { id, name, category: "" };
}

function currentSize(): number {
  const active = document.querySelector<HTMLButtonElement>("[data-res-mode].is-active");
  const n = Number(active?.dataset.resMode || 2048);
  return n === 4096 ? 4096 : 2048;
}

function resolveZoneDef(carId: string, carName: string, size: number): ZoneDef {
  const uv = getLocalUvMap(carId);
  if (uv) {
    const def = buildZoneDefinitionFromUvMap(uv, { size, carSlug: carId, carName }) as ZoneDef;
    return { ...def, width: size, height: size, nativeResolution: `${size}x${size}` };
  }
  const rects = getArchetypeZones("", carId);
  return buildZoneDefinitionFromRects(carId, carName, rects, size) as ZoneDef;
}

function canvasToBuffer(canvas: HTMLCanvasElement): PixelBuf {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { width: canvas.width, height: canvas.height, data: new Uint8ClampedArray(canvas.width * canvas.height * 4) };
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: img.width, height: img.height, data: img.data };
}

function bufferToCanvas(buf: PixelBuf): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = buf.width;
  canvas.height = buf.height;
  const ctx = canvas.getContext("2d");
  if (ctx) ctx.putImageData(new ImageData(new Uint8ClampedArray(buf.data), buf.width, buf.height), 0, 0);
  return canvas;
}

function drawLabeledZoneMap(def: ZoneDef, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#111413";
  ctx.fillRect(0, 0, size, size);
  ctx.font = `${Math.max(14, Math.round(size / 64))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const z of def.zones) {
    const x = z.x * size;
    const y = z.y * size;
    const w = z.w * size;
    const h = z.h * size;
    ctx.fillStyle = z.color;
    ctx.globalAlpha = z.excluded ? 0.85 : 0.92;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#0a0d0c";
    ctx.lineWidth = Math.max(2, size / 512);
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#0a0d0c";
    const label = z.excluded ? `${z.id} · EXCL` : z.id;
    ctx.fillText(label, x + w / 2, y + h / 2, Math.max(24, w - 8));
  }
  ctx.fillStyle = "#f2f5f4";
  ctx.font = `bold ${Math.max(18, Math.round(size / 42))}px sans-serif`;
  ctx.fillText("THIS SIDE UP", size * 0.5, size * 0.035);
  ctx.fillText("FRONT ←", size * 0.12, size * 0.5);
  ctx.fillText("→ REAR", size * 0.88, size * 0.5);
  ctx.fillText("RIGHT", size * 0.5, size * 0.08);
  ctx.fillText("LEFT", size * 0.5, size * 0.94);
  ctx.font = `${Math.max(12, Math.round(size / 80))}px sans-serif`;
  ctx.fillStyle = "#a3b0ac";
  ctx.fillText("Left-side text/logos are mirrored in UV · do not paint them", size * 0.5, size * 0.975);
  return canvas;
}

function drawPaintTemplate(def: ZoneDef, size: number, source?: HTMLCanvasElement | null): HTMLCanvasElement {
  if (source && source.width > 8 && source.height > 8) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx?.drawImage(source, 0, 0, size, size);
    return canvas;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#1c201f";
  ctx.fillRect(0, 0, size, size);
  for (const z of def.zones) {
    ctx.fillStyle = z.excluded ? "#121413" : "#2e3432";
    ctx.fillRect(z.x * size, z.y * size, z.w * size, z.h * size);
    ctx.strokeStyle = z.excluded ? "#6c757d" : "#8aa399";
    ctx.lineWidth = Math.max(2, size / 512);
    ctx.strokeRect(z.x * size, z.y * size, z.w * size, z.h * size);
  }
  ctx.fillStyle = "#d7e3de";
  ctx.font = `${Math.max(16, Math.round(size / 48))}px sans-serif`;
  ctx.fillText("THIS SIDE UP · FRONT LEFT · REAR RIGHT", 24, 36);
  return canvas;
}

async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG encode failed");
  return blob;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function readDesignSnapshot(): { decals: Array<Record<string, unknown>>; zones?: Record<string, unknown> } {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return { decals: [] };
    const parsed = JSON.parse(raw) as { decals?: Array<Record<string, unknown>>; zones?: Record<string, unknown> };
    return { decals: Array.isArray(parsed.decals) ? parsed.decals : [], zones: parsed.zones };
  } catch {
    return { decals: [] };
  }
}

async function decodeUpload(file: File): Promise<HTMLCanvasElement> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".tga")) {
    const image = decodeTgaToImageData(await file.arrayBuffer());
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")?.putImageData(image, 0, 0);
    return canvas;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode"));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    canvas.getContext("2d")?.drawImage(img, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function forwardPngToStudio(file: File): boolean {
  const input = document.getElementById("skImportSkinInput") as HTMLInputElement | null;
  if (!input || typeof DataTransfer === "undefined") return false;
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function paintPreview(canvasId: string, source: HTMLCanvasElement): void {
  const dest = document.getElementById(canvasId) as HTMLCanvasElement | null;
  if (!dest) return;
  const ctx = dest.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, dest.width, dest.height);
  ctx.drawImage(source, 0, 0, dest.width, dest.height);
}

function setStatus(text: string): void {
  const el = document.getElementById("skAiStatus");
  if (el) el.textContent = text;
}

function renderMissing(empty: Array<{ id: string; label: string }>): void {
  const box = document.getElementById("skAiMissingBox");
  const list = document.getElementById("skAiMissingList");
  if (!box || !list) return;
  if (!empty.length) {
    box.hidden = true;
    list.innerHTML = "";
    return;
  }
  box.hidden = false;
  list.innerHTML = empty.map((z) => `<li>${z.label || z.id}</li>`).join("");
}

let cachedTemplate: HTMLCanvasElement | null = null;
let started = false;

export function initExternalAiBridge(): void {
  if (started || typeof document === "undefined") return;
  const panel = document.getElementById("skExternalAiPanel");
  if (!panel) return;
  started = true;

  const promptOut = document.getElementById("skAiPromptOut") as HTMLTextAreaElement | null;
  const styleInput = document.getElementById("skAiStyleInput") as HTMLTextAreaElement | null;

  const refreshPrompt = () => {
    const car = currentCar();
    const size = currentSize();
    const def = resolveZoneDef(car.id, car.name, size);
    const prompt = buildExternalAiPrompt({
      style: styleInput?.value || "",
      carName: car.name,
      carSlug: car.id,
      width: size,
      height: size,
      zones: def.zones,
    });
    if (promptOut) promptOut.value = prompt;
    const zoneCanvas = drawLabeledZoneMap(def, Math.min(size, 1024));
    paintPreview("skAiZonePreview", zoneCanvas);
    return { car, size, def, prompt, zoneCanvas };
  };

  document.getElementById("skTemplateInput")?.addEventListener("change", () => {
    const input = document.getElementById("skTemplateInput") as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    void loadTemplateFile(file)
      .then((loaded) => {
        cachedTemplate = loaded.wireframeCanvas || loaded.maskCanvas || loaded.canvas;
      })
      .catch(() => {
        cachedTemplate = null;
      });
  });

  document.getElementById("skCarSelect")?.addEventListener("change", () => refreshPrompt());
  document.querySelectorAll("[data-res-mode]").forEach((btn) => btn.addEventListener("click", () => setTimeout(refreshPrompt, 0)));
  styleInput?.addEventListener("input", () => refreshPrompt());

  document.getElementById("skAiCopyPromptBtn")?.addEventListener("click", async () => {
    const { prompt } = refreshPrompt();
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus(tr("skn.ai.copied"));
    } catch {
      promptOut?.select();
      setStatus(tr("skn.ai.copied"));
    }
  });

  document.getElementById("skAiExportBtn")?.addEventListener("click", async () => {
    const studio = document.getElementById("skStudioShell");
    if (studio?.classList.contains("sk-hidden") && !document.getElementById("skUvCanvas")) {
      setStatus(tr("skn.ai.needStudio"));
      return;
    }
    setStatus(tr("skn.ai.working"));
    const { car, size, def, prompt, zoneCanvas } = refreshPrompt();
    const template = drawPaintTemplate(def, size, cachedTemplate);
    const zip = new JSZip();
    zip.file(`${car.id}-template-${size}.png`, await canvasToPngBlob(template));
    zip.file(`${car.id}-zone-map-${size}.png`, await canvasToPngBlob(drawLabeledZoneMap(def, size)));
    zip.file(`${car.id}-prompt.txt`, prompt);
    zip.file(
      `${car.id}-zones.json`,
      JSON.stringify({ ...def, width: size, height: size, nativeResolution: `${size}x${size}` }, null, 2),
    );
    const blob = await zip.generateAsync({ type: "blob" });
    downloadBlob(blob, `${car.id}-external-ai-${size}.zip`);
    paintPreview("skAiZonePreview", zoneCanvas);
    setStatus(tr("skn.ai.exported"));
  });

  document.getElementById("skAiImportInput")?.addEventListener("change", async () => {
    const input = document.getElementById("skAiImportInput") as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    setStatus(tr("skn.ai.working"));
    try {
      const car = currentCar();
      const size = currentSize();
      const def = resolveZoneDef(car.id, car.name, size);
      const snapshot = readDesignSnapshot();
      const decoded = await decodeUpload(file);
      const plan = planSizeNormalization(decoded.width, decoded.height, size, size);
      let buf = canvasToBuffer(decoded);
      if (plan.resized) buf = resizePixelBuffer(buf, size, size).buffer;
      const templateCanvas = drawPaintTemplate(def, size, cachedTemplate);
      const templateBuf = canvasToBuffer(templateCanvas);
      const aligned = alignToTemplateOutline(buf, templateBuf);
      buf = aligned.buffer;
      const masked = maskExcludedZones(buf, templateBuf, def);
      buf = masked.buffer;
      const empty = detectEmptyZones(buf, templateBuf, def);
      const zoneRects = snapshot.zones && Object.keys(snapshot.zones).length
        ? (snapshot.zones as Record<string, { x: number; y: number; w: number; h: number }>)
        : zoneRectsFromDefinition(def);
      const oriented = reapplyDecalOrientation(snapshot.decals, zoneRects);
      const previewBuf = buf;
      const resultCanvas = bufferToCanvas(previewBuf);
      paintPreview("skAiResultPreview", resultCanvas);

      const png = await canvasToPngBlob(resultCanvas);
      const outFile = new File([png], `${car.id}-ai-base-${size}.png`, { type: "image/png" });
      const forwarded = forwardPngToStudio(outFile);
      if (!forwarded) throw new Error("studio-import");

      window.setTimeout(() => {
        const host = document.getElementById("skDecalList");
        if (host) bringUserLayersToTop(host);
        const uv = document.getElementById("skUvCanvas") as HTMLCanvasElement | null;
        if (uv) paintPreview("skAiResultPreview", uv);
      }, 280);

      const notes = [tr("skn.ai.applied", { n: oriented.length })];
      if (plan.resized) notes.push(tr("skn.ai.resized", { w: size, h: size }));
      if (plan.aspectDiffers) notes.push(tr("skn.ai.aspect"));
      if (aligned.aligned) notes.push(tr("skn.ai.aligned", { dx: aligned.dx, dy: aligned.dy }));
      if (!empty.length) notes.push(tr("skn.ai.missingNone"));
      setStatus(notes.join(" "));
      renderMissing(empty);
    } catch {
      setStatus(tr("skn.ai.importFail"));
    } finally {
      if (input) input.value = "";
    }
  });

  refreshPrompt();
  document.addEventListener("muntru:i18n", () => refreshPrompt());
}

/** Test/demo helper: builds a local AI-like PNG without calling any model. */
export async function buildSampleAiPaintFile(carId = "bmwm4gt3", size = 2048): Promise<File> {
  const def = resolveZoneDef(carId, carId, size);
  const canvas = bufferToCanvas(generateSampleAiPaint(def, size, { skip: ["roof"] }));
  const blob = await canvasToPngBlob(canvas);
  return new File([blob], `${carId}-sample-ai.png`, { type: "image/png" });
}
