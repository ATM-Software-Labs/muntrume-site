/**
 * 100% Local-First IndexedDB Folder Indexer for Real iRacing Templates & 1:1 UV Decals.
 * - Supports persistent `FileSystemDirectoryHandle` storage in IndexedDB so returning users
 *   don't have to re-pick `iRacing-Skins-Plantillas` from scratch.
 * - Uses flexible car-slug alias matching (`fordmustanggt3`, `mustang_gt3`, `mustanggt3`, `mustang`)
 *   and flexible keyword matching (`imsa`, `decal`, `stamp`, `number`, `plate`, `wire`, `uv`, `logo`).
 * - Includes an integrated 1:1 calibrated vector fallback generator (`generateVector1To1KitDataUrl`)
 *   so official 1:1 buttons NEVER block with a missing-file error and seamlessly upgrade whenever
 *   the user indexes their own local `.png`/`.tga`/`.psd` files.
 */

import { sanitizeSvgMarkup } from "./file-security";
import { decodeTgaToImageData } from "./tga-codec";
import type { ZoneKey, ZoneRect } from "./types";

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
  m4gt3: "bmwm4gt3",
  bmwm4evogt4: "bmwm4g82gt4",
  bmwm4gt4: "bmwm4g82gt4",
  bmwm2racingg87: "bmwm2g87",
  bmwm2csracing: "bmwm2g87",
  bmwmhybridv8: "bmwlmdh",
  bmwlmdh: "bmwlmdh",
  cadillacvseriesrgtp: "cadillacvseriesrgtp",
  vseriesr: "cadillacvseriesrgtp",
  chevroletcorvettez06gt3r: "chevyvettez06rgt3",
  chevroletcorvette: "chevyvettez06rgt3",
  chevroletgt3: "chevyvettez06rgt3",
  chevyvettez06rgt3: "chevyvettez06rgt3",
  chevygt3: "chevyvettez06rgt3",
  corvettec8gt3: "chevyvettez06rgt3",
  corvettez06gt3r: "chevyvettez06rgt3",
  corvettegt3: "chevyvettez06rgt3",
  corvette: "chevyvettez06rgt3",
  vettez06: "chevyvettez06rgt3",
  z06rgt3: "chevyvettez06rgt3",
  z06gt3r: "chevyvettez06rgt3",
  z06gt3: "chevyvettez06rgt3",
  c8gt3: "chevyvettez06rgt3",
  c8z06: "chevyvettez06rgt3",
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
  mustang: "fordmustanggt3",
  fordmustanggt4: "fordmustanggt4",
  mustanggt4: "fordmustanggt4",
  fordmustangnextgen: "nascar-nextgen",
  formulair04: "formulair04",
  fiaf4: "formulair04",
  formulavee: "formulavee",
  hondacivictyper: "hondacivictyper",
  hyundaielantrantc: "hyundaielantrantc",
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
  mazdamx5cup: "mx5",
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
  superformulasf23: "superformulasf23",
  toyotagr86: "toyotagr86",
};

export function normalizeCarSlug(raw: string): string {
  const clean = String(raw || "")
    .toLowerCase()
    .replace(/\.(png|tga|webp|svg|psd|jpg|jpeg)$/i, "")
    .replace(/[^a-z0-9]/g, "");
  if (SLUG_ALIAS_MAP[clean]) return SLUG_ALIAS_MAP[clean];
  // Flexible substring match against known canonical car aliases
  for (const [alias, canonical] of Object.entries(SLUG_ALIAS_MAP)) {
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

function classifyLayerKeyFromName(baseName: string): LocalKitLayerKey | null {
  const n = baseName.toLowerCase();
  if (/imsa|weathertech/.test(n)) return "imsa_decals";
  if (/car_decal|decal_team/.test(n)) return "car_decal";
  if (/brand_decal|brand|emblem|logo/.test(n) && !/sponsor/.test(n)) return "brand_decals";
  if (/series_number|series_block|number_block|number_plate|plate|stamp|dorsal/.test(n)) return "series_blocks";
  if (/wireframe|wire|cascaron|uv_grid/.test(n)) return "wireframe";
  if (/shell_guide|shell|guide|guia|plantilla/.test(n)) return "shell_guide";
  if (/car_mandatory|mandatory/.test(n)) return "car_mandatory";
  if (/carbon_fiber|carbon/.test(n)) return "carbon_fiber";
  if (/decal/.test(n)) return "car_decal";
  return null;
}

function classifyFile(file: File): { carSlug: string; layerKey: LocalKitLayerKey } | null {
  const relPath = String((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, "/");
  const lowerPath = relPath.toLowerCase();
  const baseName = (lowerPath.split("/").pop() || "").trim();
  const ext = (baseName.split(".").pop() || "").toLowerCase();
  if (!["png", "webp", "svg", "tga"].includes(ext)) return null;

  if (lowerPath.includes("/logos_recortados/")) return null;

  // 1. Flexible filename match: `<slug>_car_decal*` or `<slug>_imsa*` etc.
  const carDecalMatch = baseName.match(/^([a-z0-9_-]+?)_car_decal/i);
  if (carDecalMatch) {
    return { carSlug: normalizeCarSlug(carDecalMatch[1]), layerKey: "car_decal" };
  }

  const layerKey = classifyLayerKeyFromName(baseName);
  if (!layerKey) return null;

  // 2. Infer car_slug from parent folder OR from filename prefix
  const parts = lowerPath.split("/").filter(Boolean);
  const ignoredParents = new Set(["decals", "plantillas_psd", "extras_piloto", "car_3d_kits", "iracing_car_decals", "plantillas_png", "plantillas_cascaron", "por_coche"]);
  let carSlug = "";
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i];
    if (ignoredParents.has(seg)) continue;
    const candidate = normalizeCarSlug(seg);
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
      const prevUrl = objectUrlCache.get(key);
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        objectUrlCache.delete(key);
      }
      cars.add(item.carSlug);
    } catch {}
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

// ─── Integrated 1:1 Vector Fallback Generator (Zero Blocking Errors) ─────────
/**
 * Generates a crisp, transparent 2048x2048 1:1 UV layer calibrated to the active car's
 * zones whenever no local file exists yet for that car/layer, so every 1:1 button
 * responds immediately with zero missing-file errors.
 */
export function generateVector1To1KitDataUrl(
  layerKey: LocalKitLayerKey,
  carName: string,
  carBrand: string,
  zones: Record<ZoneKey, ZoneRect>,
  categoryLabel = "GT3",
): string {
  const S = 2048;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  ctx.clearRect(0, 0, S, S);

  const drawPill = (
    cx: number,
    cy: number,
    w: number,
    h: number,
    text: string,
    accent: string,
    sub = "",
    rotDeg = 0,
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
    // Clean dark motorsport badge with accent left bar (ZERO white box!)
    ctx.fillStyle = "rgba(10, 14, 22, 0.90)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(4, h * 0.06);
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, Math.min(14, h * 0.18));
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.fillRect(-w * 0.5, -h * 0.5, Math.max(10, w * 0.05), h);

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const mainFs = Math.round(h * (sub ? 0.42 : 0.52));
    ctx.font = `900 italic ${mainFs}px Inter, system-ui, sans-serif`;
    ctx.fillText(text, w * 0.02, sub ? -h * 0.14 : 0, w * 0.84);
    if (sub) {
      ctx.fillStyle = accent;
      ctx.font = `800 ${Math.round(h * 0.22)}px Inter, system-ui, sans-serif`;
      ctx.fillText(sub, w * 0.02, h * 0.26, w * 0.84);
    }
    ctx.restore();
  };

  const drawChevyBowtie = (cx: number, cy: number, w: number, h: number, rotDeg = 0) => {
    ctx.save();
    ctx.translate(cx, cy);
    if (rotDeg) ctx.rotate((rotDeg * Math.PI) / 180);
    const bw = w * 0.46;
    const bh = h * 0.42;
    ctx.fillStyle = "#facc15";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(3, h * 0.05);
    ctx.beginPath();
    ctx.moveTo(-bw * 0.5, -bh * 0.18);
    ctx.lineTo(-bw * 0.16, -bh * 0.18);
    ctx.lineTo(-bw * 0.16, -bh * 0.5);
    ctx.lineTo(bw * 0.16, -bh * 0.5);
    ctx.lineTo(bw * 0.16, -bh * 0.18);
    ctx.lineTo(bw * 0.5, -bh * 0.18);
    ctx.lineTo(bw * 0.40, bh * 0.18);
    ctx.lineTo(bw * 0.16, bh * 0.18);
    ctx.lineTo(bw * 0.16, bh * 0.5);
    ctx.lineTo(-bw * 0.16, bh * 0.5);
    ctx.lineTo(-bw * 0.16, bh * 0.18);
    ctx.lineTo(-bw * 0.40, bh * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };

  type RotZone = ZoneRect & { rotation?: number };
  const hood = (zones.hood || { x: 0.30, y: 0.06, w: 0.40, h: 0.24, label: "Capó" }) as RotZone;
  const left = (zones.leftSide || { x: 0.03, y: 0.32, w: 0.27, h: 0.44, label: "Lat Izq" }) as RotZone;
  const right = (zones.rightSide || { x: 0.70, y: 0.32, w: 0.27, h: 0.44, label: "Lat Der" }) as RotZone;
  const rearB = (zones.rearBumper || { x: 0.26, y: 0.70, w: 0.48, h: 0.09, label: "Trasero" }) as RotZone;
  const npL = (zones.numberPlateLeft || { x: 0.10, y: 0.47, w: 0.12, h: 0.12, label: "Dorsal Izq" }) as RotZone;
  const npR = (zones.numberPlateRight || { x: 0.78, y: 0.47, w: 0.12, h: 0.12, label: "Dorsal Der" }) as RotZone;
  const isHorizontalIracingLayout = left.w > left.h * 1.4 && right.w > right.h * 1.4;
  const hoodRot = typeof hood.rotation === "number" ? hood.rotation : (isHorizontalIracingLayout ? 90 : 0);
  const leftRot = typeof left.rotation === "number" ? left.rotation : 0;
  const rightRot = typeof right.rotation === "number" ? right.rotation : (isHorizontalIracingLayout ? 180 : 0);
  const rearRot = typeof rearB.rotation === "number" ? rearB.rotation : (rearB.h > rearB.w * 1.5 ? 90 : 0);
  const isChevy = /chevrolet|chevy|corvette|z06/i.test(`${carBrand} ${carName}`);

  if (layerKey === "imsa_decals") {
    const cls = /gtp|lmdh|hyper/i.test(categoryLabel) ? "GTP" : /lmp/i.test(categoryLabel) ? "LMP2" : "GTD PRO";
    drawPill((left.x + left.w * 0.36) * S, (left.y + left.h * 0.34) * S, S * 0.105, S * 0.042, "IMSA", "#ef4444", cls, leftRot);
    drawPill((right.x + right.w * 0.64) * S, (right.y + right.h * 0.66) * S, S * 0.105, S * 0.042, "IMSA", "#ef4444", cls, rightRot);
    drawPill((hood.x + hood.w * 0.5) * S, (hood.y + hood.h * 0.74) * S, S * 0.12, S * 0.044, "IMSA", "#ef4444", "WEATHERTECH", hoodRot);
  } else if (layerKey === "series_blocks") {
    for (const np of [npL, npR]) {
      const x = np.x * S;
      const y = np.y * S;
      const w = np.w * S;
      const h = np.h * S;
      ctx.save();
      ctx.strokeStyle = "#00e699";
      ctx.lineWidth = 6;
      ctx.fillStyle = "rgba(10, 14, 22, 0.84)";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(x, y, w, h * 0.24);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 ${Math.round(h * 0.16)}px Inter, system-ui, sans-serif`;
      ctx.fillText("iRACING · GT3", x + w * 0.5, y + h * 0.12);
      ctx.restore();
    }
  } else if (layerKey === "brand_decals") {
    const brandUpper = isChevy ? "CHEVROLET" : (carBrand || carName || "MOTORSPORT").toUpperCase();
    const accent = isChevy ? "#facc15" : "#38bdf8";
    const sub = isChevy ? "CORVETTE Z06 GT3.R" : "MOTORSPORT";
    drawPill((hood.x + hood.w * 0.5) * S, (hood.y + hood.h * 0.30) * S, S * 0.15, S * 0.048, brandUpper, accent, sub, hoodRot);
    drawPill((rearB.x + rearB.w * 0.5) * S, (rearB.y + rearB.h * 0.5) * S, S * 0.135, S * 0.040, brandUpper, accent, "", rearRot);
    if (isChevy) {
      drawChevyBowtie((hood.x + hood.w * 0.5) * S, (hood.y + hood.h * 0.16) * S, S * 0.11, S * 0.052, hoodRot);
      drawPill((left.x + left.w * 0.68) * S, (left.y + left.h * 0.68) * S, S * 0.11, S * 0.036, "CORVETTE", "#facc15", "Z06 GT3.R", leftRot);
      drawPill((right.x + right.w * 0.32) * S, (right.y + right.h * 0.32) * S, S * 0.11, S * 0.036, "CORVETTE", "#facc15", "Z06 GT3.R", rightRot);
    }
  } else if (layerKey === "car_decal") {
    const cls = /gtp|lmdh|hyper/i.test(categoryLabel) ? "GTP" : /fórmula|formula/i.test(categoryLabel) ? "FORMULA" : "GT3";
    drawPill((hood.x + hood.w * 0.5) * S, (hood.y + hood.h * 0.52) * S, S * 0.12, S * 0.042, cls, "#00e699", "iRACING", hoodRot);
    drawPill((left.x + left.w * 0.62) * S, (left.y + left.h * 0.72) * S, S * 0.085, S * 0.034, cls, "#00e699", "", leftRot);
    drawPill((right.x + right.w * 0.38) * S, (right.y + right.h * 0.28) * S, S * 0.085, S * 0.034, cls, "#00e699", "", rightRot);
  } else if (layerKey === "wireframe" || layerKey === "shell_guide") {
    ctx.save();
    ctx.strokeStyle = layerKey === "wireframe" ? "rgba(56, 189, 248, 0.75)" : "rgba(0, 230, 153, 0.70)";
    ctx.lineWidth = 4;
    for (const z of Object.values(zones)) {
      const x = z.x * S;
      const y = z.y * S;
      const w = z.w * S;
      const h = z.h * S;
      ctx.strokeRect(x, y, w, h);
      if (layerKey === "wireframe") {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y + h);
        ctx.moveTo(x + w, y);
        ctx.lineTo(x, y + h);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(10, 14, 22, 0.80)";
      ctx.fillRect(x + 8, y + 8, Math.min(w - 16, 220), 34);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "800 20px Inter, system-ui, sans-serif";
      ctx.fillText(z.label.toUpperCase(), x + 16, y + 32);
    }
    ctx.restore();
  }

  return c.toDataURL("image/png");
}
