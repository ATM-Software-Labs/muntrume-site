/**
 * Muntrume Motorsport · 3-Tier Cascading UV Zone Resolver & Hashed IndexedDB Template Indexer
 *
 * Guarantees visible UV zones ALWAYS resolve without blocking the studio:
 * - Priority 1: Calibrated local uv-zones saved in IndexedDB (from iRacing-Skins-Plantillas / drag-drop)
 * - Priority 2: Static `/assets/uv-zones/<carId>.json` from repository (zero 404 via index.json)
 * - Priority 3: Discipline/class fallback (Cup -> porsche_911_cup_992_2, GT3 -> ferrari_296_gt3,
 *               GT4 -> mclaren_570s_gt4, Formula, Oval, Dirt)
 *
 * Uses file metadata/content hashes to skip unchanged files on re-index while NEVER deleting saved skins.
 */
import {
  buildFallbackCarUvZones,
  loadCarUvZones,
  type CarUvZonesManifest,
} from "../lib/uvSafePlacer";
import { detectCarFromName, getFallbackCarIdForClass } from "./carsCatalog";
import { DISCIPLINE_SAFE_ZONES, getIracingCarOrCustom } from "./iracingCars";

export type UvResolutionTier = "indexeddb_local" | "repo_manifest" | "discipline_fallback";

export interface ResolvedUvResult {
  zones: CarUvZonesManifest;
  tier: UvResolutionTier;
  isPartial: boolean;
  badgeText: string;
}

export interface LocalFileFingerprint {
  relPath: string;
  size: number;
  lastModified: number;
  hash: string;
}

export interface LocalIndexedCarUvEntry {
  carId: string;
  displayName: string;
  filesHash: string;
  fileCount: number;
  hasUvGuide: boolean;
  hasDecal: boolean;
  hasTemplate: boolean;
  hasReferenceSkin: boolean;
  zones: CarUvZonesManifest;
  updatedAt: number;
}

const UV_IDB_NAME = "mmt_skins_uv_resolver_v1";
const UV_IDB_STORE = "car_uv_zones";
const UV_LS_FALLBACK = "mmt_skins_uv_resolver_ls_v1";
const memoryFallbackStore = new Map<string, LocalIndexedCarUvEntry>();

function openUvDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(UV_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(UV_IDB_STORE)) {
          req.result.createObjectStore(UV_IDB_STORE, { keyPath: "carId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLsEntries(): Record<string, LocalIndexedCarUvEntry> {
  const fromMem = Object.fromEntries(memoryFallbackStore.entries());
  try {
    if (typeof localStorage === "undefined" || typeof localStorage.getItem !== "function") return fromMem;
    const raw = localStorage.getItem(UV_LS_FALLBACK);
    return raw ? { ...fromMem, ...JSON.parse(raw) } : fromMem;
  } catch {
    return fromMem;
  }
}

function writeLsEntries(map: Record<string, LocalIndexedCarUvEntry>): void {
  for (const [k, v] of Object.entries(map)) memoryFallbackStore.set(k, v);
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.setItem === "function") {
      localStorage.setItem(UV_LS_FALLBACK, JSON.stringify(map));
    }
  } catch {
    /* ignore quota */
  }
}

export async function getLocalUvEntry(carId: string): Promise<LocalIndexedCarUvEntry | null> {
  const normId = detectCarFromName(carId).carId;
  const db = await openUvDb();
  if (!db) return readLsEntries()[normId] || null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(UV_IDB_STORE, "readonly");
      const req = tx.objectStore(UV_IDB_STORE).get(normId);
      req.onsuccess = () => resolve((req.result as LocalIndexedCarUvEntry) || null);
      req.onerror = () => resolve(readLsEntries()[normId] || null);
    } catch {
      resolve(readLsEntries()[normId] || null);
    }
  });
}

export async function putLocalUvEntry(entry: LocalIndexedCarUvEntry): Promise<void> {
  const db = await openUvDb();
  if (!db) {
    const map = readLsEntries();
    map[entry.carId] = entry;
    writeLsEntries(map);
    return;
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(UV_IDB_STORE, "readwrite");
      tx.objectStore(UV_IDB_STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const map = readLsEntries();
        map[entry.carId] = entry;
        writeLsEntries(map);
        resolve();
      };
    } catch {
      resolve();
    }
  });
}

/**
 * Deterministic fast hash for file lists so re-indexing skips unchanged folders/files.
 */
export function computeFileListHash(files: Array<{ name: string; size?: number; lastModified?: number }>): string {
  const sorted = files
    .map((f) => `${f.name.toLowerCase()}|${f.size || 0}|${f.lastModified || 0}`)
    .sort()
    .join("\n");
  let h = 0x811c9dc5;
  for (let i = 0; i < sorted.length; i++) {
    h ^= sorted.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `uvh_${(h >>> 0).toString(16).padStart(8, "0")}_${files.length}`;
}

/**
 * Indexes a user-dropped or selected template folder into IndexedDB using hash deduplication:
 * - Maps aliases (porsche_911_cup_992_2, ferrari_296_gt3, ford_mustang_gt3, mclaren_720s_gt3_evo, bmw_m4_gt3)
 * - Auto-registers unknown folders as `custom_<slug>`
 * - Never wipes saved skins or previously indexed cars; supports merging a fallback folder (`mergeOnlyMissing`)
 */
export async function indexLocalTemplateFiles(
  files: Array<{ name: string; webkitRelativePath?: string; size?: number; lastModified?: number }>,
  options: { mergeOnlyMissing?: boolean } = {},
): Promise<{
  indexedCars: number;
  skippedUnchanged: number;
  partialCars: number;
  summary: string;
}> {
  const grouped = new Map<string, Array<{ name: string; size?: number; lastModified?: number }>>();
  for (const f of files) {
    const rel = f.webkitRelativePath || f.name;
    const segments = rel.replace(/\\/g, "/").split("/").filter(Boolean);
    const carHint = segments.length >= 2 ? segments[segments.length - 2] : segments[0];
    const detected = detectCarFromName(carHint);
    const arr = grouped.get(detected.carId) || [];
    arr.push({ name: rel, size: f.size, lastModified: f.lastModified });
    grouped.set(detected.carId, arr);
  }

  let indexedCars = 0;
  let skippedUnchanged = 0;
  let partialCars = 0;

  for (const [carId, carFiles] of grouped.entries()) {
    const filesHash = computeFileListHash(carFiles);
    const existing = await getLocalUvEntry(carId);
    if (existing && existing.filesHash === filesHash) {
      skippedUnchanged++;
      continue;
    }

    const namesLow = carFiles.map((x) => x.name.toLowerCase());
    const hasUvGuide = Boolean(namesLow.some((n) => /(wire|uv_guide|wireframe|shell)/.test(n)) || (options.mergeOnlyMissing && existing?.hasUvGuide));
    const hasDecal = Boolean(namesLow.some((n) => /decal/.test(n)) || (options.mergeOnlyMissing && existing?.hasDecal));
    const hasTemplate = Boolean(namesLow.some((n) => /\.(psd|xcf|png|tga)$/.test(n)) || (options.mergeOnlyMissing && existing?.hasTemplate));
    const hasReferenceSkin = Boolean(namesLow.some((n) => /car_.*\.(tga|png)$/.test(n)) || (options.mergeOnlyMissing && existing?.hasReferenceSkin));

    if (!hasUvGuide || !hasDecal) partialCars++;

    const baseZones = existing?.zones || buildFallbackCarUvZones(carId);
    const updatedZones: CarUvZonesManifest = {
      ...baseZones,
      source: hasUvGuide && hasDecal ? "extracted" : "hybrid",
      availableAssets: {
        ...baseZones.availableAssets,
        uvGuide: hasUvGuide,
        decal: hasDecal,
        template: hasTemplate,
        referenceSkins: hasReferenceSkin,
      },
    };

    await putLocalUvEntry({
      carId,
      displayName: updatedZones.displayName,
      filesHash,
      fileCount: carFiles.length,
      hasUvGuide,
      hasDecal,
      hasTemplate,
      hasReferenceSkin,
      zones: updatedZones,
      updatedAt: Date.now(),
    });
    indexedCars++;
  }

  return {
    indexedCars,
    skippedUnchanged,
    partialCars,
    summary: `IndexedDB actualizado: ${indexedCars} coches indexados, ${skippedUnchanged} sin cambios (hash), ${partialCars} parciales con fallback OK.`,
  };
}

/**
 * 3-Tier Cascading UV Zone Resolver (zero gaps, zero crashes on missing files):
 * Priority 1: Local IndexedDB entry -> Priority 2: Repo `/assets/uv-zones/<carId>.json` -> Priority 3: Discipline/Class fallback.
 */
export async function resolveCarUvZonesCascade(
  rawCarId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedUvResult> {
  const car = detectCarFromName(rawCarId);
  const irCar = getIracingCarOrCustom(car.carId);

  // Priority 1: Local IndexedDB entry
  const local = await getLocalUvEntry(car.carId);
  if (local && local.zones) {
    const partial = !local.hasUvGuide || !local.hasDecal;
    return {
      zones: local.zones,
      tier: "indexeddb_local",
      isPartial: partial,
      badgeText: partial ? "Parcial (fallback OK)" : "Calibrado (IndexedDB)",
    };
  }

  // Priority 2: Repository `/assets/uv-zones/<carId>.json` (automatically falls back to class JSON if absent)
  const repoZones = await loadCarUvZones(car.carId, undefined, fetchImpl);
  if (repoZones.source === "extracted" || repoZones.source === "hybrid") {
    const partial = !repoZones.availableAssets?.uvGuide || !repoZones.availableAssets?.decal;
    return {
      zones: repoZones,
      tier: "repo_manifest",
      isPartial: partial,
      badgeText: partial
        ? "Parcial (fallback OK)"
        : `OK · ${repoZones.mapCompleteness?.found ?? 6}/${repoZones.mapCompleteness?.total ?? 6} mapas`,
    };
  }

  // Priority 3: Discipline/class fallback (Cup -> porsche_911_cup_992_2, GT3 -> ferrari_296_gt3, GT4 -> mclaren_570s_gt4, Formula/Oval/Dirt)
  const fallbackCarId = getFallbackCarIdForClass(car.class);
  const classZones = repoZones.slots ? repoZones : buildFallbackCarUvZones(fallbackCarId);
  const discSafe = DISCIPLINE_SAFE_ZONES[irCar.discipline];
  const mergedZones: CarUvZonesManifest = {
    ...classZones,
    carId: car.carId,
    displayName: car.displayName,
    class: car.class,
    source: "class-fallback",
    anchorStatus: "class-fallback",
    numberPlates:
      classZones.numberPlates.length > 0
        ? classZones.numberPlates
        : discSafe.numberPlates.map((p) => ({ ...p })),
  };

  return {
    zones: mergedZones,
    tier: "discipline_fallback",
    isPartial: true,
    badgeText: "Parcial (fallback OK)",
  };
}
