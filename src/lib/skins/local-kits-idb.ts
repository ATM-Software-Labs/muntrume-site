/**
 * 100% Local-First IndexedDB Folder Indexer for Real iRacing Templates & 1:1 UV Decals.
 * - Supports persistent `FileSystemDirectoryHandle` storage in IndexedDB so returning users
 *   don't have to re-pick `iRacing-Skins-Plantillas` from scratch.
 * - Uses strict-first, alias-aware car-slug matching without cross-class false positives
 *   (e.g. Corvette Z06 GT3.R never collides with Corvette C6.R / C7 DP / C8.R GTE).
 * - NEVER invents or paints synthetic IMSA/GT3/brand decals when a real file is missing;
 *   supports explicit manual file assignment per car/layer via `saveManualKitLayerForCar`.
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
const HANDLE_STORE = "dir_handles";
const DB_VERSION = 2;

const objectUrlCache = new Map<string, string>();

// Maps common folder names & partial aliases from iRacing-Skins-Plantillas to canonical studio car slugs
const SLUG_ALIAS_MAP: Record<string, string> = {
  acuraarx06gtp: "acuraarx06gtp",
  arx06: "acuraarx06gtp",
  acuransxevo22gt3: "acuransxevo22gt3",
  nsxgt3: "acuransxevo22gt3",
  astonmartinvantageevogt3: "astonmartinvantagegt3",
  astonmartinvantagegt3: "astonmartinvantagegt3",
  amvantageevogt3: "astonmartinvantagegt3",
  vantagegt3: "astonmartinvantagegt3",
  astonmartinvantagegt4: "amvantagegt4",
  amvantagegt4: "amvantagegt4",
  astonmartinvalkyriegtp: "amvalkyriegtp",
  valkyriegtp: "amvalkyriegtp",
  audir8lmsevoiigt3: "audir8lmsevo2gt3",
  audir8lmsevo2gt3: "audir8lmsevo2gt3",
  audir8lmsgt3: "audir8lmsevo2gt3",
  r8lms: "audir8lmsevo2gt3",
  audirs3lmsgen2: "audirs3lmsgen2",
  rs3lms: "audirs3lmsgen2",
  bmwm4gt3: "bmwm4gt3",
  bmwm4gt3evo: "bmwm4gt3",
  bmwm4evogt3: "bmwm4gt3",
  m4gt3: "bmwm4gt3",
  m4gt3evo: "bmwm4gt3",
  bmwm4evogt4: "bmwm4g82gt4",
  bmwm4gt4: "bmwm4g82gt4",
  bmwm2racingg87: "bmwm2g87",
  bmwm2csracing: "bmwm2g87",
  bmwmhybridv8: "bmwlmdh",
  bmwlmdh: "bmwlmdh",
  cadillacvseriesrgtp: "cadillacvseriesrgtp",
  vseriesr: "cadillacvseriesrgtp",
  chevroletcorvettez06gt3r: "chevyvettez06rgt3",
  chevroletcorvettez06rgt3: "chevyvettez06rgt3",
  chevycorvettez06gt3r: "chevyvettez06rgt3",
  chevroletgt3: "chevyvettez06rgt3",
  chevyvettez06rgt3: "chevyvettez06rgt3",
  chevygt3: "chevyvettez06rgt3",
  corvettec8gt3: "chevyvettez06rgt3",
  corvettez06gt3r: "chevyvettez06rgt3",
  corvettez06rgt3: "chevyvettez06rgt3",
  corvettegt3: "chevyvettez06rgt3",
  vettez06gt3: "chevyvettez06rgt3",
  z06rgt3: "chevyvettez06rgt3",
  z06gt3r: "chevyvettez06rgt3",
  z06gt3: "chevyvettez06rgt3",
  c8gt3: "chevyvettez06rgt3",
  c8z06gt3: "chevyvettez06rgt3",
  dallaraf312f3: "dallaraf3",
  dallaraf3: "dallaraf3",
  dallarap217: "dallarap217",
  dallarair18: "dallarair18",
  dallarair01: "formulair01",
  ferrari296gt3: "ferrari296gt3",
  "296gt3": "ferrari296gt3",
  ferrari296challenge: "ferrari296challenge",
  ferrari499p: "ferrari499p",
  "499p": "ferrari499p",
  fordmustanggt3: "fordmustanggt3",
  mustanggt3: "fordmustanggt3",
  fordmustanggt4: "fordmustanggt4",
  mustanggt4: "fordmustanggt4",
  fordmustangnextgen: "nascar-nextgen",
  formulair04: "formulair04",
  fiaf4: "formulair04",
  formulavee: "formulavee",
  hondacivictyper: "hondacivictyper",
  hyundaielantrantc: "hyundaielantrantc",
  lamborghinitemerariogt3: "lamborghinitemerariogt3",
  lamborghinitemerario: "lamborghinitemerariogt3",
  lambotemerariogt3: "lamborghinitemerariogt3",
  lambotemerario: "lamborghinitemerariogt3",
  temerariogt3: "lamborghinitemerariogt3",
  temerario: "lamborghinitemerariogt3",
  lamborghinihuracangt3evo2: "lamborghinievogt3",
  lamborghinihuracangt3evo: "lamborghinievogt3",
  lamborghinievogt3: "lamborghinievogt3",
  huracangt3: "lamborghinievogt3",
  ligierjsp320: "ligierjsp320",
  mclaren720sgt3evo: "mclaren720sgt3",
  mclaren720sevogt3: "mclaren720sgt3",
  mclaren720sgt3: "mclaren720sgt3",
  "720sgt3": "mclaren720sgt3",
  mclaren570sgt4: "mclaren570sgt4",
  mercedesamggt3: "mercedesamgevogt3",
  mercedesamggt32020: "mercedesamgevogt3",
  mercedesamggt3evo: "mercedesamgevogt3",
  mercedesamgevogt3: "mercedesamgevogt3",
  amggt3: "mercedesamgevogt3",
  mercedesamggt4: "mercedesamggt4",
  mx5mx52016: "mx5",
  mazdamx52016: "mx5",
  mazdamx5cup: "mx5",
  mazdamx5: "mx5",
  porsche911gt3r992: "porsche992rgt3",
  porsche911rgt3: "porsche992rgt3",
  porsche992rgt3: "porsche992rgt3",
  porsche992gt3r: "porsche992rgt3",
  "992gt3r": "porsche992rgt3",
  porsche911gt3cup992: "porsche992cup",
  porsche9922cup: "porsche992cup",
  porsche992cup: "porsche992cup",
  porsche963gtp: "porsche963gtp",
  "963gtp": "porsche963gtp",
  porsche718caymangt4: "porsche718gt4",
  porsche718gt4: "porsche718gt4",
  rayff1600: "raygr22",
  raygr22: "raygr22",
  superformulalights324: "superformulalights324",
  superformulalightssf23: "superformulalights324",
  superformulasf23honda: "superformulasf23",
  superformulasf23toyota: "superformulasf23",
  superformulasf23: "superformulasf23",
  toyotagr86: "toyotagr86",
};

const SORTED_SLUG_ALIASES = Object.entries(SLUG_ALIAS_MAP).sort((a, b) => b[0].length - a[0].length);

export function normalizeCarSlug(raw: string): string {
  const clean = String(raw || "")
    .toLowerCase()
    .replace(/\.(png|tga|webp|svg|psd|jpg|jpeg)$/i, "")
    .replace(/[^a-z0-9]/g, "");
  if (SLUG_ALIAS_MAP[clean]) return SLUG_ALIAS_MAP[clean];
  // Match longest canonical alias first so specific models (gt4/gte/c6r/c7/arca/nextgen)
  // never collide with GT3 slugs.
  for (const [alias, canonical] of SORTED_SLUG_ALIASES) {
    if (alias.length >= 6 && clean.includes(alias)) return canonical;
  }
  return clean;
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
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB error"));
  });
}

// ─── Persistent FileSystemDirectoryHandle Storage ────────────────────────────
export async function saveLocalKitsDirHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readwrite");
      tx.objectStore(HANDLE_STORE).put({ id: "primary_kits_folder", handle, name: handle.name, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-fatal if browser doesn't support cloning FileSystemDirectoryHandle
  }
}

export async function loadLocalKitsDirHandle(): Promise<{ handle: FileSystemDirectoryHandle; name: string } | null> {
  try {
    const db = await openDb();
    const rec = await new Promise<{ handle?: FileSystemDirectoryHandle; name?: string } | undefined>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readonly");
      const req = tx.objectStore(HANDLE_STORE).get("primary_kits_folder");
      req.onsuccess = () => resolve(req.result as { handle?: FileSystemDirectoryHandle; name?: string } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (rec?.handle) return { handle: rec.handle, name: rec.name || rec.handle.name || "iRacing-Skins-Plantillas" };
  } catch {}
  return null;
}

/** Secondary folder (e.g. Documents\\Iracing) used only to complete layers missing from the primary templates folder. */
export async function saveLocalKitsFallbackDirHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readwrite");
      tx.objectStore(HANDLE_STORE).put({ id: "fallback_kits_folder", handle, name: handle.name, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
}

/** Keys (`carSlug::layerKey`) already indexed locally. */
export async function listIndexedKitKeys(): Promise<Set<string>> {
  try {
    const db = await openDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve((req.result as IDBValidKey[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return new Set(keys.map((k) => String(k)));
  } catch {
    return new Set();
  }
}

/** Files of the fallback folder whose car/layer is not indexed yet (never overwrites the primary templates). */
export function filterMissingKitFiles(files: File[], indexed: Set<string>): File[] {
  const seen = new Set<string>();
  const out: File[] = [];
  for (const f of files) {
    const cls = classifyFile(f);
    if (!cls) continue;
    const key = `${cls.carSlug}::${cls.layerKey}`;
    if (indexed.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

export async function collectFilesFromDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefix = "",
): Promise<File[]> {
  const out: File[] = [];
  const iter = (dirHandle as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries();
  for await (const [name, entry] of iter) {
    if (entry.kind === "file") {
      try {
        const f = await (entry as FileSystemFileHandle).getFile();
        try {
          Object.defineProperty(f, "webkitRelativePath", { value: `${prefix}${name}` });
        } catch {}
        out.push(f);
      } catch {}
    } else if (entry.kind === "directory") {
      const sub = await collectFilesFromDirectoryHandle(entry as FileSystemDirectoryHandle, `${prefix}${name}/`);
      out.push(...sub);
    }
  }
  return out;
}

function normalizeLayerToken(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\.(png|tga|webp|svg|psd|jpg|jpeg)$/i, "")
    .replace(/[\s\-]+/g, "_")
    .replace(/_+/g, "_")
    .trim();
}

function classifyLayerKeyFromName(baseName: string, parentDir = ""): LocalKitLayerKey | null {
  const n = normalizeLayerToken(baseName);
  const p = normalizeLayerToken(parentDir);
  const combo = p ? `${p}/${n}` : n;

  if (/\bimsa\b|imsa_|_imsa|weathertech/.test(combo)) return "imsa_decals";
  if (/car_decal|decal_coche|decal_team/.test(n)) return "car_decal";
  if (/brand_decal|brand_logo|logos?_marca|marca_logos?|logos?_(ford|ferrari|porsche|bmw|mercedes|audi|chevy|chevrolet|corvette|mclaren|lamborghini|aston|acura|cadillac|toyota|honda|hyundai|mazda|dallara|ligier)/.test(n)) {
    return "brand_decals";
  }
  if (/series_number|series_block|number_block|number_plate|series_plate|placas?_iracing|placas?_serie|^placas?$/.test(n)) {
    return "series_blocks";
  }
  if (/wireframe|\bwire\b|cascaron|uv_grid|malla_uv/.test(n)) return "wireframe";
  if (/shell_guide|\bshell\b|uv_guide|guia_uv/.test(n)) return "shell_guide";
  if (/car_mandatory|mandatory/.test(n)) return "car_mandatory";
  if (/carbon_fiber|\bcarbon\b/.test(n)) return "carbon_fiber";
  return null;
}

const SKIPPED_PATH_SEGMENTS = [
  "/logos_recortados/",
  "/marcas_svg/",
  "/muntrume_team/",
  "/decals/series/",
  "/por_coche/",
  "/mis_skins_",
  "/iracing-ai-skins-dataset/",
];

const IGNORED_PARENTS = new Set([
  "iracing_skins_plantillas",
  "decals",
  "plantillas_psd",
  "extras_piloto",
  "car_3d_kits",
  "iracing_car_decals",
  "plantillas_png",
  "plantillas_cascaron",
  "por_coche",
  "imsa",
  "logos",
  "placas",
  "wireframe",
  "cascaron",
  "guia",
  "guia_uv",
  "shell_guide",
]);

function classifyFile(file: File): { carSlug: string; layerKey: LocalKitLayerKey; priority: number } | null {
  const relPath = String((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, "/");
  const lowerPath = `/${relPath.toLowerCase().replace(/^\/+/, "")}`;
  const normPath = lowerPath
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const baseName = (lowerPath.split("/").pop() || "").trim();
  const ext = (baseName.split(".").pop() || "").toLowerCase();
  if (!["png", "webp", "svg", "tga"].includes(ext)) return null;

  // Never mis-classify cropped individual logos, finished car skins, or generic brand SVGs as 1:1 UV layers
  if (SKIPPED_PATH_SEGMENTS.some((seg) => normPath.includes(seg))) return null;

  const isCar3dKit = normPath.includes("/car_3d_kits/");
  const extBonus = ext === "png" ? 4 : ext === "webp" ? 3 : ext === "svg" ? 2 : 1;
  // Prefer latest active iRacing generation when two folders map to the same canonical car
  // (e.g. audi_r8_lms_evo_ii_gt3 > audi_r8_lms_gt3, mercedes_amg_gt3_2020 > mercedes_amg_gt3, porsche_992r_gt3 > porsche_911r_gt3)
  const latestGenBonus = /(evo_ii|evo_gt|_2020|992r|992_2|gen_2|_g87|mx5_2016)/.test(normPath) ? 5 : 0;

  // 1. Official iRacing car_decal file: `<slug>_car_decal*.png|.tga` (supports spaces/hyphens/underscores)
  const normBase = normalizeLayerToken(baseName);
  const carDecalMatch = normBase.match(/^([a-z0-9_]+?)_car_decal/);
  if (carDecalMatch) {
    return {
      carSlug: normalizeCarSlug(carDecalMatch[1]),
      layerKey: "car_decal",
      priority: (isCar3dKit ? 30 : 20) + extBonus + latestGenBonus,
    };
  }

  const parts = normPath.split("/").filter(Boolean);
  const immediateParent = parts.length >= 2 ? parts[parts.length - 2] : "";
  const layerKey = classifyLayerKeyFromName(baseName, immediateParent);
  if (!layerKey) return null;

  // 2. Infer car_slug from parent folders OR from filename prefix
  let carSlug = "";
  for (let i = parts.length - 2; i >= 0; i--) {
    const segNorm = normalizeLayerToken(parts[i]);
    if (!segNorm || IGNORED_PARENTS.has(segNorm)) continue;
    const candidate = normalizeCarSlug(parts[i]);
    if (candidate && candidate.length >= 3) {
      carSlug = candidate;
      break;
    }
  }
  if (!carSlug) {
    const fromName = normalizeCarSlug(baseName);
    if (fromName && fromName.length >= 3) carSlug = fromName;
  }
  if (!carSlug) return null;
  return {
    carSlug,
    layerKey,
    priority: (isCar3dKit ? 30 : 10) + extBonus + latestGenBonus,
  };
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

export async function saveManualKitLayerForCar(
  carSlug: string,
  layerKey: LocalKitLayerKey,
  file: File,
): Promise<string> {
  const norm = normalizeCarSlug(carSlug);
  const key = `${norm}::${layerKey}`;
  const blob = await normalizeFileToBlob(file);
  const db = await openDb();
  const record: LocalKitRecord = {
    key,
    carSlug: norm,
    layerKey,
    fileName: file.name,
    blob,
    updatedAt: Date.now(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  const prevUrl = objectUrlCache.get(key);
  if (prevUrl) URL.revokeObjectURL(prevUrl);
  const url = URL.createObjectURL(blob);
  objectUrlCache.set(key, url);
  return url;
}

export async function indexLocalFolderFiles(
  files: FileList | File[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ carsIndexed: number; layersIndexed: number }> {
  const list = Array.from(files);
  const chosen = new Map<string, { file: File; carSlug: string; layerKey: LocalKitLayerKey; priority: number }>();
  for (const file of list) {
    const cls = classifyFile(file);
    if (!cls) continue;
    const key = `${cls.carSlug}::${cls.layerKey}`;
    const existing = chosen.get(key);
    if (!existing || cls.priority > existing.priority) {
      chosen.set(key, { file, ...cls });
    }
  }

  const entries = Array.from(chosen.entries());
  const db = await openDb();
  const cars = new Set<string>();
  let done = 0;
  const BATCH_SIZE = 24;

  // Batched IndexedDB writes + event-loop yields so indexing 174+ cars never freezes the UI
  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const slice = entries.slice(i, i + BATCH_SIZE);
    const prepared: LocalKitRecord[] = [];
    for (const [key, item] of slice) {
      try {
        const blob = await normalizeFileToBlob(item.file);
        prepared.push({
          key,
          carSlug: item.carSlug,
          layerKey: item.layerKey,
          fileName: item.file.name,
          blob,
          updatedAt: Date.now(),
        });
        const prevUrl = objectUrlCache.get(key);
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
          objectUrlCache.delete(key);
        }
        cars.add(item.carSlug);
      } catch {}
    }
    if (prepared.length > 0) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          for (const rec of prepared) store.put(rec);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {}
    }
    done = Math.min(entries.length, i + slice.length);
    if (onProgress) onProgress(done, entries.length);
    // Yield to browser paint loop between batches
    await new Promise<void>((r) => setTimeout(r, 0));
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
    // Some official iRacing PSD kits (e.g. Ford Mustang GT3) store manufacturer brand logos
    // in `car_mandatory.png` rather than a separate `brand_decals.png` layer.
    if (!result.brand_decals && result.car_mandatory) {
      result.brand_decals = result.car_mandatory;
    }
  } catch {}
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
