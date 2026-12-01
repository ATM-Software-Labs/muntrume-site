/**
 * 100% Local-First IndexedDB Folder Indexer for Real iRacing Templates & 1:1 UV Decals.
 * Indexes a user's local folder (e.g. `iRacing-Skins-Plantillas/`) via `webkitdirectory` or
 * folder Drag & Drop without uploading anything to GitHub or external servers.
 *
 * Automatically maps:
 *  - `car_3d_kits/<car_folder>/brand_decals.png`        -> `brand_decals`
 *  - `car_3d_kits/<car_folder>/imsa_decals.png`         -> `imsa_decals`
 *  - `car_3d_kits/<car_folder>/series_number_blocks.png`-> `series_blocks`
 *  - `car_3d_kits/<car_folder>/wireframe.png`           -> `wireframe`
 *  - `car_3d_kits/<car_folder>/shell_guide.png`         -> `shell_guide`
 *  - `car_3d_kits/<car_folder>/car_mandatory.png`       -> `car_mandatory`
 *  - `car_3d_kits/<car_folder>/carbon_fiber.png`        -> `carbon_fiber`
 *  - `decals/iracing_car_decals/<slug>_car_decal*.png`  -> `car_decal`
 */

import { sanitizeSvgMarkup } from "./file-security";
import { decodeTgaToImageData } from "./tga-codec";

export type LocalKitLayerKey =
  | "brand_decals"
  | "car_decal"
  | "imsa_decals"
  | "series_blocks"
  | "wireframe"
  | "shell_guide"
  | "car_mandatory"
  | "carbon_fiber";

export interface LocalKitRecord {
  key: string; // `${carSlug}::${layerKey}`
  carSlug: string;
  layerKey: LocalKitLayerKey;
  fileName: string;
  blob: Blob;
  updatedAt: number;
}

const DB_NAME = "mmt_local_kits_v1";
const STORE_NAME = "kit_layers";
const DB_VERSION = 1;

const objectUrlCache = new Map<string, string>();

// Maps common folder names from iRacing-Skins-Plantillas/car_3d_kits/* to canonical studio car slugs
const SLUG_ALIAS_MAP: Record<string, string> = {
  acuraarx06gtp: "acuraarx06gtp",
  acuransxevo22gt3: "acuransxevo22gt3",
  astonmartinvantageevogt3: "astonmartinvantagegt3",
  astonmartinvantagegt3: "astonmartinvantagegt3",
  amvantageevogt3: "astonmartinvantagegt3",
  astonmartinvantagegt4: "amvantagegt4",
  amvantagegt4: "amvantagegt4",
  astonmartinvalkyriegtp: "amvalkyriegtp",
  audir8lmsevoiigt3: "audir8lmsevo2gt3",
  audir8lmsevo2gt3: "audir8lmsevo2gt3",
  audir8lmsgt3: "audir8lmsevo2gt3",
  audirs3lmsgen2: "audirs3lmsgen2",
  bmwm4gt3: "bmwm4gt3",
  bmwm4evogt4: "bmwm4g82gt4",
  bmwm4gt4: "bmwm4g82gt4",
  bmwm2racingg87: "bmwm2g87",
  bmwm2csracing: "bmwm2g87",
  bmwmhybridv8: "bmwlmdh",
  bmwlmdh: "bmwlmdh",
  cadillacvseriesrgtp: "cadillacvseriesrgtp",
  chevroletcorvettez06gt3r: "chevyvettez06rgt3",
  chevyvettez06rgt3: "chevyvettez06rgt3",
  corvettec8gt3: "chevyvettez06rgt3",
  dallaraf312f3: "dallaraf3",
  dallaraf3: "dallaraf3",
  dallarap217: "dallarap217",
  dallarair18: "dallarair18",
  dallarair01: "formulair01",
  ferrari296gt3: "ferrari296gt3",
  ferrari296challenge: "ferrari296challenge",
  ferrari499p: "ferrari499p",
  fordmustanggt3: "fordmustanggt3",
  fordmustanggt4: "fordmustanggt4",
  fordmustangnextgen: "nascar-nextgen",
  formulair04: "formulair04",
  fiaf4: "formulair04",
  formulavee: "formulavee",
  hondacivictyper: "hondacivictyper",
  hyundaielantrantc: "hyundaielantrantc",
  lamborghinihuracangt3evo2: "lamborghinievogt3",
  lamborghinihuracangt3evo: "lamborghinievogt3",
  lamborghinievogt3: "lamborghinievogt3",
  ligierjsp320: "ligierjsp320",
  mclaren720sgt3evo: "mclaren720sgt3",
  mclaren720sevogt3: "mclaren720sgt3",
  mclaren720sgt3: "mclaren720sgt3",
  mclaren570sgt4: "mclaren570sgt4",
  mercedesamggt3: "mercedesamgevogt3",
  mercedesamggt32020: "mercedesamgevogt3",
  mercedesamggt3evo: "mercedesamgevogt3",
  mercedesamgevogt3: "mercedesamgevogt3",
  mercedesamggt4: "mercedesamggt4",
  mx5mx52016: "mx5",
  mazdamx5cup: "mx5",
  porsche911gt3r992: "porsche992rgt3",
  porsche911rgt3: "porsche992rgt3",
  porsche992rgt3: "porsche992rgt3",
  porsche992gt3r: "porsche992rgt3",
  porsche911gt3cup992: "porsche992cup",
  porsche9922cup: "porsche992cup",
  porsche992cup: "porsche992cup",
  porsche963gtp: "porsche963gtp",
  porsche718caymangt4: "porsche718gt4",
  porsche718gt4: "porsche718gt4",
  rayff1600: "raygr22",
  raygr22: "raygr22",
  superformulalights324: "superformulalights324",
  superformulasf23: "superformulasf23",
  toyotagr86: "toyotagr86",
};

export function normalizeCarSlug(raw: string): string {
  const clean = String(raw || "")
    .toLowerCase()
    .replace(/\.(png|tga|webp|svg|psd|jpg|jpeg)$/i, "")
    .replace(/[^a-z0-9]/g, "");
  return SLUG_ALIAS_MAP[clean] || clean;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("by_car", "carSlug", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB error"));
  });
}

function classifyFile(file: File): { carSlug: string; layerKey: LocalKitLayerKey } | null {
  const relPath = String((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, "/");
  const lowerPath = relPath.toLowerCase();
  const baseName = (lowerPath.split("/").pop() || "").trim();
  const ext = (baseName.split(".").pop() || "").toLowerCase();
  if (!["png", "webp", "svg", "tga"].includes(ext)) return null;

  // Skip cropped sub-logos in logos_recortados (we want 1:1 full-UV sheets here)
  if (lowerPath.includes("/logos_recortados/")) return null;

  // Case 1: `<slug>_car_decal*.png/.tga` (e.g. `decals/iracing_car_decals/fordmustanggt3_car_decal_team_319984.png`)
  const carDecalMatch = baseName.match(/^([a-z0-9_-]+?)_car_decal/i);
  if (carDecalMatch) {
    // Prefer PNG over TGA if both exist in the same folder
    if (ext === "tga" && lowerPath.includes("iracing_car_decals")) {
      return { carSlug: normalizeCarSlug(carDecalMatch[1]), layerKey: "car_decal" };
    }
    return { carSlug: normalizeCarSlug(carDecalMatch[1]), layerKey: "car_decal" };
  }

  // Case 2: `car_3d_kits/<car_folder>/<layer_name>.png` (or any `<car_folder>/<layer_name>.png`)
  const parts = lowerPath.split("/").filter(Boolean);
  const parentFolder = parts.length >= 2 ? parts[parts.length - 2] : "";
  if (!parentFolder || ["decals", "plantillas_psd", "extras_piloto"].includes(parentFolder)) return null;

  let layerKey: LocalKitLayerKey | null = null;
  if (baseName.startsWith("brand_decals.")) layerKey = "brand_decals";
  else if (baseName.startsWith("imsa_decals.")) layerKey = "imsa_decals";
  else if (baseName.startsWith("series_number_blocks.") || baseName.startsWith("series_blocks.")) layerKey = "series_blocks";
  else if (baseName.startsWith("wireframe.")) layerKey = "wireframe";
  else if (baseName.startsWith("shell_guide.")) layerKey = "shell_guide";
  else if (baseName.startsWith("car_mandatory.")) layerKey = "car_mandatory";
  else if (baseName.startsWith("carbon_fiber.")) layerKey = "carbon_fiber";

  if (!layerKey) return null;
  const carSlug = normalizeCarSlug(parentFolder);
  if (!carSlug) return null;
  return { carSlug, layerKey };
}

async function normalizeFileToBlob(file: File): Promise<Blob> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".svg")) {
    const rawText = await file.text();
    const safeSvg = sanitizeSvgMarkup(rawText);
    return new Blob([safeSvg], { type: "image/svg+xml" });
  }
  if (lower.endsWith(".tga")) {
    const buf = await file.arrayBuffer();
    const imgData = decodeTgaToImageData(buf);
    const canvas = document.createElement("canvas");
    canvas.width = imgData.width;
    canvas.height = imgData.height;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.putImageData(imgData, 0, 0);
      const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (pngBlob) return pngBlob;
    }
  }
  return file;
}

export async function indexLocalFolderFiles(
  files: FileList | File[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ carsIndexed: number; layersIndexed: number }> {
  const list = Array.from(files);
  // Deduplicate: if both .png and .tga exist for same (carSlug, layerKey), prefer .png
  const chosen = new Map<string, { file: File; carSlug: string; layerKey: LocalKitLayerKey }>();
  for (const file of list) {
    const cls = classifyFile(file);
    if (!cls) continue;
    const key = `${cls.carSlug}::${cls.layerKey}`;
    const existing = chosen.get(key);
    if (!existing || (existing.file.name.toLowerCase().endsWith(".tga") && file.name.toLowerCase().endsWith(".png"))) {
      chosen.set(key, { file, ...cls });
    }
  }

  const entries = Array.from(chosen.entries());
  const db = await openDb();
  const cars = new Set<string>();
  let done = 0;

  for (const [key, item] of entries) {
    try {
      const blob = await normalizeFileToBlob(item.file);
      const record: LocalKitRecord = {
        key,
        carSlug: item.carSlug,
        layerKey: item.layerKey,
        fileName: item.file.name,
        blob,
        updatedAt: Date.now(),
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      // Invalidate any stale objectURL
      const prevUrl = objectUrlCache.get(key);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        objectUrlCache.delete(key);
      }
      cars.add(item.carSlug);
    } catch {
      // Skip unreadable file cleanly
    }
    done++;
    if (onProgress && (done % 12 === 0 || done === entries.length)) {
      onProgress(done, entries.length);
    }
  }
  db.close();
  return { carsIndexed: cars.size, layersIndexed: done };
}

export async function getLocalKitForCar(carSlug: string): Promise<Partial<Record<LocalKitLayerKey, string>>> {
  const norm = normalizeCarSlug(carSlug);
  const result: Partial<Record<LocalKitLayerKey, string>> = {};
  try {
    const db = await openDb();
    const records = await new Promise<LocalKitRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const idx = tx.objectStore(STORE_NAME).index("by_car");
      const req = idx.getAll(norm);
      req.onsuccess = () => resolve((req.result as LocalKitRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const rec of records) {
      let url = objectUrlCache.get(rec.key);
      if (!url) {
        url = URL.createObjectURL(rec.blob);
        objectUrlCache.set(rec.key, url);
      }
      result[rec.layerKey] = url;
    }
  } catch {
    // IndexedDB unavailable
  }
  return result;
}

export async function getLocalKitsSummary(): Promise<{ cars: number; layers: number }> {
  try {
    const db = await openDb();
    const records = await new Promise<LocalKitRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as LocalKitRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const cars = new Set(records.map((r) => r.carSlug));
    return { cars: cars.size, layers: records.length };
  } catch {
    return { cars: 0, layers: 0 };
  }
}

export async function clearLocalKitsIdb(): Promise<void> {
  for (const url of objectUrlCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {}
  }
  objectUrlCache.clear();
  try {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  } catch {}
}
