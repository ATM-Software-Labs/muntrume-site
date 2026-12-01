/**
 * 100% Local-First & Zero-Cost Megavault Collector by Car (IndexedDB)
 *
 * Scans user-selected local folders/files (.tga, .png, .psd, .mmtskin.json),
 * auto-groups by iRacing car_slug (e.g. paint/fordmustanggt3/car_994512.tga),
 * detects iRacing Customer ID & native 2K/4K resolution, stores compact
 * thumbnails + style recipes in IndexedDB (never uploading to servers),
 * and lets users mark Top picks per car, compare thumbnails, back up Top
 * selections as JSON, and synthesize original vector recipes.
 */

import { readPsd } from "ag-psd";
import { normalizeCarSlug } from "./local-kits-idb";
import { analyzeLocalSkinFile } from "./local-pattern-analyzer";
import type { PatternRecipe116 } from "./patterns-110-catalog";
import { decodeTgaToImageData } from "./tga-codec";
import type { ZoneKey, ZoneRect } from "./types";

export interface MegavaultDesignItem {
  id: string;
  carSlug: string;
  fileName: string;
  fileType: "tga" | "png" | "psd" | "mmtskin";
  iracingCustomerId?: string;
  width?: number;
  height?: number;
  isSpecMap?: boolean;
  isCustomNumber?: boolean;
  isTop: boolean;
  uses?: number;
  thumbDataUrl: string;
  recipe?: PatternRecipe116;
  mmtskinJson?: string;
  updatedAt: number;
}

export interface IracingPaintFolderAudit {
  carSlug: string;
  detectedCustomerId: string | null;
  hasDiffuse: boolean;
  hasSpec: boolean;
  hasCustomNum: boolean;
  detectedResolution: 2048 | 4096 | null;
  files: string[];
}

const DB_NAME = "mmt_skins_megavault_v1";
const STORE_NAME = "designs";
const DB_VERSION = 1;
const THUMB_SIZE = 160;
const SUPPORTED_RE = /\.(tga|png|psd|webp|jpg|jpeg|json)$/i;

function openMegaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Error abriendo Megavault IndexedDB"));
  });
}

export async function loadAllMegavaultItems(): Promise<MegavaultDesignItem[]> {
  try {
    const db = await openMegaDb();
    return await new Promise<MegavaultDesignItem[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as MegavaultDesignItem[]) : [];
        list.sort((a, b) => Number(b.isTop) - Number(a.isTop) || b.updatedAt - a.updatedAt);
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function upsertMegavaultItem(item: MegavaultDesignItem): Promise<void> {
  try {
    const db = await openMegaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

export async function deleteMegavaultItem(id: string): Promise<void> {
  try {
    const db = await openMegaDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

export function inferCarSlugFromPath(relPath: string, fallbackSlug: string): string {
  const parts = String(relPath || "")
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean);
  // Look from parent directory upwards (e.g. por_coche/fordmustanggt3/car_994512.tga -> fordmustanggt3)
  const SKIP_DIRS = new Set([
    "paint", "cars", "skins", "liveries", "templates", "iracing", "documents",
    "descargas", "downloads", "iracing-skins-plantillas", "car_3d_kits", "decals",
    "extras_piloto", "iracing-ai-skins-dataset", "mis_skins_994512", "mis_skins_reales_993381",
    "plantillas_cascaron", "plantillas_png", "plantillas_psd", "por_coche",
  ]);
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i].toLowerCase();
    if (SKIP_DIRS.has(seg)) continue;
    const normalized = normalizeCarSlug(seg);
    if (normalized && normalized.length >= 3) return normalized;
  }
  // Check filename prefix (e.g. fordmustanggt3_enduro.tga)
  const fileBase = (parts[parts.length - 1] || "").toLowerCase().replace(/\.[^.]+$/, "");
  const m = fileBase.match(/^([a-z0-9]{4,24})(?:_|-)/);
  if (m && m[1] !== "car" && m[1] !== "helmet" && m[1] !== "suit") {
    return normalizeCarSlug(m[1]);
  }
  return normalizeCarSlug(fallbackSlug || "generic");
}

export function parseIracingFileMeta(fileName: string): {
  customerId?: string;
  isSpecMap: boolean;
  isCustomNumber: boolean;
} {
  const lower = fileName.toLowerCase();
  const specMatch = lower.match(/^car_spec_(\d{3,10})\./);
  if (specMatch) return { customerId: specMatch[1], isSpecMap: true, isCustomNumber: false };
  const numMatch = lower.match(/^car_num_(\d{3,10})\./);
  if (numMatch) return { customerId: numMatch[1], isSpecMap: false, isCustomNumber: true };
  const diffMatch = lower.match(/^car_(\d{3,10})\./);
  if (diffMatch) return { customerId: diffMatch[1], isSpecMap: false, isCustomNumber: false };
  return { isSpecMap: /spec/i.test(lower), isCustomNumber: /num/i.test(lower) };
}

async function createThumbFromFile(
  file: File,
): Promise<{ thumbDataUrl: string; width?: number; height?: number } | null> {
  const lower = file.name.toLowerCase();
  const canvas = document.createElement("canvas");
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  try {
    let width: number | undefined;
    let height: number | undefined;

    if (lower.endsWith(".tga")) {
      const imgData = decodeTgaToImageData(await file.arrayBuffer());
      width = imgData.width;
      height = imgData.height;
      const tmp = document.createElement("canvas");
      tmp.width = imgData.width;
      tmp.height = imgData.height;
      tmp.getContext("2d")?.putImageData(imgData, 0, 0);
      ctx.drawImage(tmp, 0, 0, THUMB_SIZE, THUMB_SIZE);
      tmp.width = 1;
      tmp.height = 1;
    } else if (lower.endsWith(".psd")) {
      const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true });
      width = psd.width;
      height = psd.height;
      if (psd.canvas) {
        ctx.drawImage(psd.canvas, 0, 0, THUMB_SIZE, THUMB_SIZE);
      } else {
        ctx.fillStyle = "#121722";
        ctx.fillRect(0, 0, THUMB_SIZE, THUMB_SIZE);
      }
    } else if (lower.endsWith(".json")) {
      return { thumbDataUrl: "" };
    } else {
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("img load failed"));
          el.src = url;
        });
        width = img.naturalWidth;
        height = img.naturalHeight;
        ctx.drawImage(img, 0, 0, THUMB_SIZE, THUMB_SIZE);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    return { thumbDataUrl: canvas.toDataURL("image/jpeg", 0.78), width, height };
  } catch {
    return null;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
  }
}

export async function scanMegavaultFiles(
  files: File[],
  fallbackCarSlug: string,
  existingRecipeCount: number,
  onProgress?: (done: number, total: number) => void,
): Promise<MegavaultDesignItem[]> {
  const valid = files
    .filter((f) => {
      if (!SUPPORTED_RE.test(f.name) || f.name.startsWith("._") || f.size <= 0 || f.size > 95 * 1024 * 1024) return false;
      const lower = f.name.toLowerCase();
      if (lower.endsWith(".json") && !lower.endsWith(".mmtskin.json")) return false;
      return true;
    })
    .slice(0, 240);

  const items: MegavaultDesignItem[] = [];
  for (let i = 0; i < valid.length; i++) {
    const file = valid[i];
    onProgress?.(i + 1, valid.length);
    const lower = file.name.toLowerCase();
    const relPath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const carSlug = inferCarSlugFromPath(relPath, fallbackCarSlug);
    const irMeta = parseIracingFileMeta(file.name);

    try {
      if (lower.endsWith(".json")) {
        const text = await file.text();
        const parsed = JSON.parse(text) as { carId?: string; customerId?: string; resolution?: number; name?: string };
        const jsonSlug = parsed.carId ? normalizeCarSlug(parsed.carId) : carSlug;
        const item: MegavaultDesignItem = {
          id: `mega::${jsonSlug}::${lower}`,
          carSlug: jsonSlug,
          fileName: file.name,
          fileType: "mmtskin",
          iracingCustomerId: parsed.customerId || irMeta.customerId,
          width: parsed.resolution || 2048,
          height: parsed.resolution || 2048,
          isTop: false,
          thumbDataUrl: "",
          mmtskinJson: text,
          updatedAt: Date.now(),
        };
        await upsertMegavaultItem(item);
        items.push(item);
        continue;
      }

      const thumb = await createThumbFromFile(file);
      if (!thumb) continue;
      const recipe = irMeta.isSpecMap ? undefined : (await analyzeLocalSkinFile(file, existingRecipeCount + items.length + 1)) || undefined;
      const fileType: MegavaultDesignItem["fileType"] = lower.endsWith(".psd")
        ? "psd"
        : lower.endsWith(".tga")
          ? "tga"
          : "png";

      const item: MegavaultDesignItem = {
        id: `mega::${carSlug}::${lower}`,
        carSlug,
        fileName: file.name,
        fileType,
        iracingCustomerId: irMeta.customerId,
        width: thumb.width,
        height: thumb.height,
        isSpecMap: irMeta.isSpecMap,
        isCustomNumber: irMeta.isCustomNumber,
        isTop: false,
        thumbDataUrl: thumb.thumbDataUrl,
        recipe,
        updatedAt: Date.now(),
      };
      await upsertMegavaultItem(item);
      items.push(item);
    } catch {
      // Skip unreadable file cleanly
    }
  }
  return items;
}

/**
 * Inspects a linked Documents\iRacing\paint\ directory handle for a specific carSlug
 * to detect existing car_<id>.tga / car_spec_<id>.tga, Customer ID, and 2K/4K resolution.
 */
export async function auditIracingPaintFolder(
  paintRootHandle: FileSystemDirectoryHandle,
  carSlug: string,
): Promise<IracingPaintFolderAudit> {
  const folderName = carSlug.toLowerCase();
  const audit: IracingPaintFolderAudit = {
    carSlug: folderName,
    detectedCustomerId: null,
    hasDiffuse: false,
    hasSpec: false,
    hasCustomNum: false,
    detectedResolution: null,
    files: [],
  };

  try {
    let targetDir: FileSystemDirectoryHandle = paintRootHandle;
    if (paintRootHandle.name.toLowerCase() !== folderName) {
      targetDir = await paintRootHandle.getDirectoryHandle(folderName, { create: false });
    }
    for await (const [, entry] of (targetDir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (entry.kind !== "file" || !/\.(tga|mip)$/i.test(entry.name)) continue;
      audit.files.push(entry.name);
      const meta = parseIracingFileMeta(entry.name);
      if (meta.customerId && !audit.detectedCustomerId) audit.detectedCustomerId = meta.customerId;
      if (meta.isSpecMap) audit.hasSpec = true;
      else if (meta.isCustomNumber) audit.hasCustomNum = true;
      else if (/^car_\d+\.tga$/i.test(entry.name)) {
        audit.hasDiffuse = true;
        try {
          const f = await (entry as FileSystemFileHandle).getFile();
          const buf = await f.slice(0, 18).arrayBuffer();
          const b = new Uint8Array(buf);
          const w = b[12] | (b[13] << 8);
          if (w === 4096 || w === 2048) audit.detectedResolution = w;
        } catch {}
      }
    }
  } catch {
    // Subfolder paint/<carSlug> may not exist yet — non-fatal
  }
  return audit;
}

/**
 * Synthesizes an aggregated original "Historical DNA" vector recipe and refines
 * UV zone proportions (without copying any third-party textures or iRacing .dat files)
 * from the user's locally indexed historical skins for a given car_slug.
 */
export function calibrateUvAndAeroFromHistory(
  items: MegavaultDesignItem[],
  carSlug: string,
  currentZones: Record<ZoneKey, ZoneRect>,
): {
  calibratedZones: Record<ZoneKey, ZoneRect>;
  masterRecipe: PatternRecipe116 | null;
  sampleCount: number;
} {
  const slug = normalizeCarSlug(carSlug);
  const carItems = items.filter((i) => normalizeCarSlug(i.carSlug) === slug);
  const pool = carItems.filter((i) => i.isTop).length > 0 ? carItems.filter((i) => i.isTop) : carItems;

  const clonedZones = {} as Record<ZoneKey, ZoneRect>;
  for (const k of Object.keys(currentZones) as ZoneKey[]) {
    clonedZones[k] = { ...currentZones[k] };
  }

  // Extract any calibrated zones from local .mmtskin.json projects first
  const mmtskinItem = pool.find((i) => i.fileType === "mmtskin" && i.mmtskinJson);
  if (mmtskinItem?.mmtskinJson) {
    try {
      const parsed = JSON.parse(mmtskinItem.mmtskinJson) as { zones?: Partial<Record<ZoneKey, ZoneRect>> };
      if (parsed?.zones) {
        for (const k of Object.keys(clonedZones) as ZoneKey[]) {
          const z = parsed.zones[k];
          if (z && typeof z.x === "number" && typeof z.w === "number" && z.w > 0.02) {
            clonedZones[k] = { ...clonedZones[k], x: z.x, y: z.y, w: z.w, h: z.h };
          }
        }
      }
    } catch {}
  }

  const recipes = pool.map((i) => i.recipe).filter((r): r is PatternRecipe116 => Boolean(r));
  if (recipes.length === 0) {
    return { calibratedZones: clonedZones, masterRecipe: null, sampleCount: pool.length };
  }

  const avgAngle = Math.round(recipes.reduce((s, r) => s + r.cutAngle, 0) / recipes.length);
  const avgStripe = Number((recipes.reduce((s, r) => s + r.stripeWidth, 0) / recipes.length).toFixed(3));
  const avgAsym = Number((recipes.reduce((s, r) => s + r.asymSplit, 0) / recipes.length).toFixed(2));
  const avgCurv = Number((recipes.reduce((s, r) => s + r.flowCurvature, 0) / recipes.length).toFixed(2));
  const carbonHood = recipes.filter((r) => r.carbonHood).length >= recipes.length / 2;
  const rearContrast = recipes.filter((r) => r.rearContrast).length >= recipes.length / 2;
  const lead = recipes[0];

  const masterRecipe: PatternRecipe116 = {
    id: `p116-hist-${slug}-${Date.now().toString(36)}`,
    code: "#H01",
    label: `#H01 · ADN Histórico ${slug}`,
    cat: "custom",
    inspiration: `Síntesis estadística local (${pool.length} skins de ${slug})`,
    basePattern: lead.basePattern,
    finish: lead.finish,
    cutAngle: avgAngle,
    stripeWidth: avgStripe,
    pinstripeCount: lead.pinstripeCount,
    asymSplit: avgAsym,
    flowCurvature: avgCurv,
    carbonHood,
    carbonWing: lead.carbonWing,
    rearContrast,
    suggestedPalette: lead.suggestedPalette,
  };

  return { calibratedZones: clonedZones, masterRecipe, sampleCount: pool.length };
}
