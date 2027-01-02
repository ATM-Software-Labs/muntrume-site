/**
 * Muntrume Motorsport · Browser Sponsor ZIP Pack Manager & UV-Safe Layers (skins.muntru.me).
 * Strictly separated from Muntrume's own Brand Kit:
 * - Parses sponsor .zip archives 100% locally in the browser with JSZip (never modifies source ZIP)
 *   or loads untouched official partner manifests from /assets/sponsors/<partner>/manifest.json.
 * - Auto-classifies assets by contrast & proportion, validates alpha channels & edge margins.
 * - Renders UV-safe layers into compositor.ts for live 2D/3D previews and 2048/4096 PNG/TGA flattening.
 * - Never touches studio-app.ts, live.rs, or mmt-redesign.ts.
 */
import JSZip from "jszip";
import {
  DEFAULT_NUMBER_ZONES,
  SPONSOR_SAFE_MARGIN_RATIO,
  SPONSOR_UV_SLOTS,
  analyzeAlphaAndMargin,
  buildSponsorCatalogFromEntries,
  classifyContrast,
  classifyProportion,
  evaluateSponsorLayerSafety,
  getSponsorSlotById,
  resolveSponsorLayerBox,
  suggestSlotFromAsset,
} from "./sponsor-zip-core.mjs";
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
  file: string;
  url: string;
  format: "svg" | "png";
  width: number;
  height: number;
  proportion: string;
  contrast: "dark-bg" | "light-bg" | "neutral";
  recommendedSlot: string;
  hasAlpha: boolean;
  edgeClipped?: boolean;
  minMarginPct?: number;
  warnings: SponsorAssetWarning[];
}

export interface SponsorUvLayer {
  id: string;
  sponsor: string;
  assetId: string;
  assetName: string;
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

const STORAGE_LAYERS_KEY = "mmt_skins_sponsor_uv_layers_v1";
const LIVERYHAUS_MANIFEST_URL = "/assets/sponsors/liveryhaus/manifest.json";

const imageCache = new Map<string, HTMLImageElement>();
let activeSponsorLayers: SponsorUvLayer[] = [];
let showAllSafeGuides = true;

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
    img.onerror = () => reject(new Error("No se pudo decodificar la imagen del sponsor."));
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

  // Sample onto a bounded offscreen canvas (max 256px) for fast deterministic alpha & margin inspection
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

function getActiveNumberZones(state?: SkinDesignState): Array<{ id: string; label: string; x: number; y: number; w: number; h: number }> {
  const z = (state as unknown as { zones?: Record<string, { x: number; y: number; w: number; h: number }> })?.zones;
  if (!z) return DEFAULT_NUMBER_ZONES;
  const out: Array<{ id: string; label: string; x: number; y: number; w: number; h: number }> = [];
  if (z.leftDoor) {
    out.push({
      id: "num-door-l",
      label: "Dorsal Lateral Izq",
      x: z.leftDoor.x + z.leftDoor.w * 0.25,
      y: z.leftDoor.y + z.leftDoor.h * 0.2,
      w: z.leftDoor.w * 0.45,
      h: z.leftDoor.h * 0.45,
    });
  }
  if (z.rightDoor) {
    out.push({
      id: "num-door-r",
      label: "Dorsal Lateral Der",
      x: z.rightDoor.x + z.rightDoor.w * 0.25,
      y: z.rightDoor.y + z.rightDoor.h * 0.2,
      w: z.rightDoor.w * 0.45,
      h: z.rightDoor.h * 0.45,
    });
  }
  if (z.hood) {
    out.push({
      id: "num-hood",
      label: "Dorsal Capó",
      x: z.hood.x + z.hood.w * 0.3,
      y: z.hood.y + z.hood.h * 0.55,
      w: z.hood.w * 0.4,
      h: z.hood.h * 0.35,
    });
  }
  return out.length > 0 ? out : DEFAULT_NUMBER_ZONES;
}

function persistLayers(): void {
  try {
    // Only persist non-blob URLs so local static sponsor assets survive reload cleanly
    const serializable = activeSponsorLayers.filter((l) => !l.src.startsWith("blob:"));
    localStorage.setItem(STORAGE_LAYERS_KEY, JSON.stringify(serializable));
  } catch {
    /* ignore storage quota errors */
  }
}

function restorePersistedLayers(): void {
  try {
    const raw = localStorage.getItem(STORAGE_LAYERS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      activeSponsorLayers = parsed.filter((x) => x && typeof x.src === "string" && typeof x.slotId === "string");
    }
  } catch {
    /* ignore corrupt storage */
  }
}

export function getActiveSponsorUvLayers(): SponsorUvLayer[] {
  return activeSponsorLayers;
}

/**
 * Trigger studio-app.ts to re-render BOTH the 2D UV canvas and the 3D PBR texture
 * without modifying studio-app.ts (dispatches an idempotent input event on the current base color).
 */
function triggerStudioRedraw(): void {
  const baseColor = document.getElementById("skColorBase") as HTMLInputElement | null;
  if (baseColor) {
    baseColor.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  const anyRange = document.querySelector<HTMLInputElement>("#skStudioShell input[type='range']");
  if (anyRange) {
    anyRange.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/**
 * Called by compositor.ts -> renderSkinToCanvas() for BOTH live 2D/3D rendering AND 2048/4096 PNG/TGA export.
 * Flattens all visible sponsor UV layers cleanly onto the livery; draws >=15% safe-zone guides only in 2D editor mode.
 */
export async function renderSponsorZipLayersToContext(
  ctx: CanvasRenderingContext2D,
  state: SkinDesignState,
  size: number,
  opts: { forExport?: boolean; for3dPreview?: boolean } = {},
): Promise<void> {
  if (activeSponsorLayers.length === 0) return;
  const numZones = getActiveNumberZones(state);

  for (const layer of activeSponsorLayers) {
    if (!layer.visible) continue;
    let img: HTMLImageElement;
    try {
      img = await loadImage(layer.src);
    } catch {
      continue;
    }

    const box = resolveSponsorLayerBox(layer, size);
    const { px, flipX, rotationDeg } = box;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.translate(px.cx, px.cy);
    if (rotationDeg) {
      ctx.rotate((rotationDeg * Math.PI) / 180);
    }
    if (flipX) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, -px.w / 2, -px.h / 2, px.w, px.h);
    ctx.restore();

    // Draw safe-zone >= 15% and seam/number alerts ONLY in live 2D UV view (never baked into PNG/TGA or 3D)
    if (!opts.forExport && !opts.for3dPreview && (showAllSafeGuides || layer.showSafeGuide)) {
      const safety = evaluateSponsorLayerSafety(layer, numZones);
      const sb = safety.slotBox;
      const safeB = safety.safeBox;

      ctx.save();
      // Outer UV slot boundary (seam boundary)
      ctx.strokeStyle = safety.ok ? "rgba(16, 185, 129, 0.55)" : "rgba(239, 68, 68, 0.9)";
      ctx.lineWidth = Math.max(1.5, size * 0.0014);
      ctx.setLineDash([Math.max(4, size * 0.004), Math.max(4, size * 0.004)]);
      ctx.strokeRect(sb.x * size, sb.y * size, sb.w * size, sb.h * size);

      // Inner >= 15% safe-zone guide
      ctx.strokeStyle = safety.ok ? "rgba(52, 211, 153, 0.7)" : "rgba(245, 158, 11, 0.9)";
      ctx.setLineDash([Math.max(3, size * 0.003), Math.max(3, size * 0.003)]);
      ctx.strokeRect(safeB.x * size, safeB.y * size, safeB.w * size, safeB.h * size);

      // Compact tag
      ctx.setLineDash([]);
      const fontSize = Math.max(10, Math.round(size * 0.011));
      ctx.font = `700 ${fontSize}px ui-monospace, Consolas, monospace`;
      const tagText = safety.ok
        ? `${box.slot.label.toUpperCase()} · SAFE >=${Math.round(SPONSOR_SAFE_MARGIN_RATIO * 100)}%${flipX ? " · MIRROR X" : ""}`
        : `${box.slot.label.toUpperCase()} · ${safety.alerts[0]?.code || "ALERTA"}`;
      const tw = ctx.measureText(tagText).width + 10;
      const th = fontSize + 6;
      const tx = sb.x * size;
      const ty = Math.max(2, sb.y * size - th - 2);
      ctx.fillStyle = safety.ok ? "rgba(6, 78, 59, 0.88)" : "rgba(153, 27, 27, 0.92)";
      ctx.fillRect(tx, ty, tw, th);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(tagText, tx + 5, ty + fontSize + 1);
      ctx.restore();
    }
  }
}

let initialized = false;

export function initSponsorZipManager(): void {
  if (initialized || typeof document === "undefined") return;
  const host = document.getElementById("skSponsorZipManager");
  if (!host) return;
  initialized = true;

  restorePersistedLayers();

  const fileInput = document.getElementById("skSponsorZipInput") as HTMLInputElement | null;
  const loadLiveryhausBtn = document.getElementById("skLoadLiveryhausPackBtn") as HTMLButtonElement | null;
  const contrastFilter = document.getElementById("skSponsorZipContrast") as HTMLSelectElement | null;
  const slotSelect = document.getElementById("skSponsorZipSlotSelect") as HTMLSelectElement | null;
  const searchInput = document.getElementById("skSponsorZipSearch") as HTMLInputElement | null;
  const statusEl = document.getElementById("skSponsorZipStatus");
  const assetGrid = document.getElementById("skSponsorZipAssetGrid");
  const layerList = document.getElementById("skSponsorZipLayerList");
  const guidesChk = document.getElementById("skSponsorZipGuidesChk") as HTMLInputElement | null;
  const exportResSel = document.getElementById("skSponsorExportRes") as HTMLSelectElement | null;
  const exportPngBtn = document.getElementById("skSponsorExportPngBtn") as HTMLButtonElement | null;
  const exportTgaBtn = document.getElementById("skSponsorExportTgaBtn") as HTMLButtonElement | null;

  let currentSponsorName = "Liveryhaus";
  let currentAssets: SponsorZipAsset[] = [];
  const activeObjectUrls: string[] = [];

  const setStatus = (msg: string, isError = false) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.style.color = isError ? "#fca5a5" : "#94a3b8";
  };

  const revokeObjectUrls = () => {
    while (activeObjectUrls.length) {
      const u = activeObjectUrls.pop();
      if (u) URL.revokeObjectURL(u);
    }
  };

  const renderAssetGrid = () => {
    if (!assetGrid) return;
    const cf = contrastFilter?.value || "all";
    const q = (searchInput?.value || "").trim().toLowerCase();
    const filtered = currentAssets.filter((a) => {
      if (cf !== "all" && a.contrast !== cf) return false;
      if (q && !a.name.toLowerCase().includes(q) && !a.group.toLowerCase().includes(q)) return false;
      return true;
    });

    assetGrid.innerHTML = "";
    if (filtered.length === 0) {
      assetGrid.innerHTML = `<div style="grid-column:1/-1;font-size:11px;color:#94a3b8;padding:8px;">Sin logos en este filtro. Importa un ZIP de sponsor o carga el pack oficial de Liveryhaus.</div>`;
      return;
    }

    const visibleSlice = filtered.slice(0, 36);
    for (const asset of visibleSlice) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "sk-sz-card";
      card.title = `${asset.name} (${asset.format.toUpperCase()} · ${asset.contrast} · ${asset.proportion})`;

      const bg = asset.contrast === "light-bg" ? "#ffffff" : "#090d12";
      const warnBadge =
        asset.warnings.length > 0
          ? `<span class="sk-sz-warn" title="${asset.warnings.map((w) => w.message).join(" | ")}">${asset.warnings[0].code === "NO_ALPHA" ? "SIN ALPHA" : "MARGEN"}</span>`
          : `<span class="sk-sz-ok">ALPHA OK</span>`;

      card.innerHTML = `
        <span class="sk-sz-thumb" style="background:${bg};">
          <img src="${asset.url}" alt="${asset.name}" loading="lazy" />
        </span>
        <span class="sk-sz-name">${asset.name}</span>
        <span class="sk-sz-meta"><span>${asset.format.toUpperCase()} · ${asset.proportion}</span>${warnBadge}</span>
      `;

      card.addEventListener("click", async () => {
        const chosenSlot = slotSelect?.value || asset.recommendedSlot || "left_side";
        let w = asset.width;
        let h = asset.height;
        let warnings = asset.warnings;

        // Run pixel alpha & margin inspection on selection if not yet inspected
        if (w <= 0 || h <= 0 || typeof asset.minMarginPct !== "number") {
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
            renderAssetGrid();
          } catch {
            w = 1024;
            h = 256;
          }
        }

        const defaultOffsetY = chosenSlot === "left_side" || chosenSlot === "right_side" ? 0.058 : 0;
        const layer: SponsorUvLayer = {
          id: `sp-layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sponsor: currentSponsorName,
          assetId: asset.id,
          assetName: asset.name,
          src: asset.url,
          slotId: chosenSlot,
          assetWidth: w,
          assetHeight: h,
          scale: 0.9,
          scaleY: 0.9,
          offsetX: 0,
          offsetY: defaultOffsetY,
          rotationDeg: 0,
          flipX: false,
          lockRatio: true,
          visible: true,
          showSafeGuide: true,
        };
        activeSponsorLayers.push(layer);
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();

        const slotLabel = getSponsorSlotById(chosenSlot).label;
        if (warnings.length > 0) {
          setStatus(`Añadido a ${slotLabel} con aviso: ${warnings[0].message}`, false);
        } else {
          setStatus(`Capa añadida en ${slotLabel} (${w}×${h}, alpha OK, ratio bloqueado).`);
        }
      });

      assetGrid.appendChild(card);
    }
  };

  const renderLayerList = () => {
    if (!layerList) return;
    layerList.innerHTML = "";
    if (activeSponsorLayers.length === 0) {
      layerList.innerHTML = `<div style="font-size:11px;color:#94a3b8;padding:6px 2px;">Sin capas de sponsor activas. Pulsa cualquier logo arriba para añadirlo a un slot UV seguro.</div>`;
      return;
    }

    for (const layer of activeSponsorLayers) {
      const safety = evaluateSponsorLayerSafety(layer, DEFAULT_NUMBER_ZONES);
      const row = document.createElement("div");
      row.className = "sk-sz-layer";

      const slotOpts = SPONSOR_UV_SLOTS.map(
        (s) => `<option value="${s.id}" ${s.id === layer.slotId ? "selected" : ""}>${s.label}</option>`,
      ).join("");

      const alertsHtml =
        safety.alerts.length > 0
          ? `<div class="sk-sz-alerts">${safety.alerts.map((a) => `<span>${a.message}</span>`).join("")}</div>`
          : `<div class="sk-sz-safe">Safe-zone &gt;= 15 % · Sin solapes de costura ni dorsal</div>`;

      row.innerHTML = `
        <div class="sk-sz-layer-head">
          <strong class="sk-sz-layer-title">${layer.assetName}</strong>
          <div class="sk-sz-layer-actions">
            <button type="button" class="sk-sz-btn" data-act="vis">${layer.visible ? "Visible" : "Oculta"}</button>
            <button type="button" class="sk-sz-btn sk-sz-btn--danger" data-act="del">Quitar</button>
          </div>
        </div>
        <div class="sk-sz-layer-controls">
          <select class="sk-sz-select" data-act="slot" aria-label="Slot UV del sponsor">${slotOpts}</select>
          <button type="button" class="sk-sz-btn ${layer.flipX ? "is-on" : ""}" data-act="flipx" title="Compensa UVs invertidos sin rotar letras">Espejar X${layer.flipX ? " · ON" : ""}</button>
          <button type="button" class="sk-sz-btn ${layer.lockRatio ? "is-on" : ""}" data-act="ratio" title="Mantiene proporción original sin estirar">Bloquear ratio${layer.lockRatio ? " · ON" : ""}</button>
        </div>
        <div class="sk-sz-sliders">
          <label>Escala <input type="range" min="0.2" max="2.2" step="0.05" value="${layer.scale}" data-act="scale" /> <span>${layer.scale.toFixed(2)}x</span></label>
          ${!layer.lockRatio ? `<label>Alto Y <input type="range" min="0.2" max="2.2" step="0.05" value="${layer.scaleY}" data-act="scaley" /> <span>${layer.scaleY.toFixed(2)}x</span></label>` : ""}
          <label>Pos X <input type="range" min="-0.25" max="0.25" step="0.005" value="${layer.offsetX}" data-act="ox" /> <span>${Math.round(layer.offsetX * 100)}%</span></label>
          <label>Pos Y <input type="range" min="-0.25" max="0.25" step="0.005" value="${layer.offsetY}" data-act="oy" /> <span>${Math.round(layer.offsetY * 100)}%</span></label>
        </div>
        ${alertsHtml}
      `;

      row.querySelector('[data-act="vis"]')?.addEventListener("click", () => {
        layer.visible = !layer.visible;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector('[data-act="del"]')?.addEventListener("click", () => {
        activeSponsorLayers = activeSponsorLayers.filter((l) => l.id !== layer.id);
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector<HTMLSelectElement>('[data-act="slot"]')?.addEventListener("change", (ev) => {
        const val = (ev.target as HTMLSelectElement).value;
        layer.slotId = val;
        layer.offsetX = 0;
        layer.offsetY = val === "left_side" || val === "right_side" ? 0.058 : 0;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector('[data-act="flipx"]')?.addEventListener("click", () => {
        layer.flipX = !layer.flipX;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector('[data-act="ratio"]')?.addEventListener("click", () => {
        layer.lockRatio = !layer.lockRatio;
        if (layer.lockRatio) layer.scaleY = layer.scale;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector<HTMLInputElement>('[data-act="scale"]')?.addEventListener("input", (ev) => {
        layer.scale = Number((ev.target as HTMLInputElement).value) || 1;
        if (layer.lockRatio) layer.scaleY = layer.scale;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector<HTMLInputElement>('[data-act="scaley"]')?.addEventListener("input", (ev) => {
        layer.scaleY = Number((ev.target as HTMLInputElement).value) || 1;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector<HTMLInputElement>('[data-act="ox"]')?.addEventListener("input", (ev) => {
        layer.offsetX = Number((ev.target as HTMLInputElement).value) || 0;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      row.querySelector<HTMLInputElement>('[data-act="oy"]')?.addEventListener("input", (ev) => {
        layer.offsetY = Number((ev.target as HTMLInputElement).value) || 0;
        persistLayers();
        renderLayerList();
        triggerStudioRedraw();
      });

      layerList.appendChild(row);
    }
  };

  const loadLiveryhausOfficial = async () => {
    setStatus("Cargando catálogo oficial /assets/sponsors/liveryhaus/...");
    try {
      const res = await fetch(LIVERYHAUS_MANIFEST_URL, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const catalog = buildSponsorCatalogFromEntries({
        sponsorName: "Liveryhaus",
        manifestJson: json,
        zipFiles: [],
      });
      currentSponsorName = catalog.sponsor;
      currentAssets = catalog.assets as SponsorZipAsset[];
      setStatus(`${catalog.sponsor}: ${currentAssets.length} archivos oficiales intactos cargados (separados del Brand Kit MMT).`);
      renderAssetGrid();
    } catch (err) {
      setStatus(`No se pudo cargar Liveryhaus oficial: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

  const handleZipImport = async (file: File) => {
    setStatus(`Analizando ZIP local "${file.name}" en navegador (sin subir archivos)...`);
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

      // Decode up to 80 assets locally into object URLs, inspecting alpha/margin on first 24 PNG/SVG immediately
      const slice = catalog.assets.slice(0, 80);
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
            /* defer until selection */
          }
        }
        built.push(item);
      }

      currentSponsorName = catalog.sponsor;
      currentAssets = built;
      const modeTag = catalog.fromManifest ? "manifest.json" : "auto-indexado SVG/PNG";
      setStatus(
        `${file.name}: ${built.length} logos listos (${modeTag}, ${warnCount} con aviso de alpha/margen). ZIP original intacto.`,
      );
      renderAssetGrid();
    } catch (err) {
      setStatus(`Error leyendo ZIP de sponsor: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  };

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

  contrastFilter?.addEventListener("change", renderAssetGrid);
  searchInput?.addEventListener("input", renderAssetGrid);
  guidesChk?.addEventListener("change", () => {
    showAllSafeGuides = Boolean(guidesChk.checked);
    triggerStudioRedraw();
  });

  const applyExportResolutionAndClick = (targetBtnId: string) => {
    const targetRes = exportResSel?.value || "2048";
    const resBtn = document.querySelector<HTMLButtonElement>(`[data-resolution="${targetRes}"], [data-res="${targetRes}"]`);
    resBtn?.click();
    const resSelect = document.getElementById("skResolutionSelect") as HTMLSelectElement | null;
    if (resSelect && (targetRes === "2048" || targetRes === "4096")) {
      resSelect.value = targetRes;
      resSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const btn = document.getElementById(targetBtnId) as HTMLButtonElement | null;
    if (btn) {
      btn.click();
      setStatus(`Exportando livery aplanada con capas de sponsor (${targetRes}×${targetRes}) sin alterar el ZIP original.`);
    }
  };

  exportPngBtn?.addEventListener("click", () => applyExportResolutionAndClick("skExportPngBtn"));
  exportTgaBtn?.addEventListener("click", () => applyExportResolutionAndClick("skExportTgaBtn"));

  renderLayerList();
  // Auto-load untouched official Liveryhaus catalog in the background so it's ready in 1 click
  void loadLiveryhausOfficial();
}
