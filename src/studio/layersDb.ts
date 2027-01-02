/**
 * Muntrume Motorsport · IndexedDB Persistence for Skins Studio Layers & Paint Base.
 * 100% local-first in browser with lightweight localStorage fallback and Node-safe memory fallback.
 */
import type { ImportedBaseMode, PaintBaseConfig, StudioLayer } from "./layersStore";

export interface PersistedStudioState {
  carId: string;
  updatedAt: string;
  activeLayerId: string | null;
  paintBase: PaintBaseConfig;
  importedBaseMode: ImportedBaseMode;
  layers: StudioLayer[];
}

const DB_NAME = "mmt_skins_studio_layers_v4";
const DB_VERSION = 1;
const STORE_NAME = "car_states";
const LS_PREFIX = "mmt_skins_studio_state_v4:";

const memoryFallback = new Map<string, PersistedStudioState>();

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && typeof indexedDB.open === "function";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "carId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

function sanitizeLayersForStorage(layers: StudioLayer[]): StudioLayer[] {
  return layers
    .filter((l) => !(l.src && l.src.startsWith("blob:")))
    .map((l, idx) => ({
      ...l,
      zIndex: idx,
      transform: { ...l.transform },
    }));
}

export async function saveStudioStateToIndexedDb(state: PersistedStudioState): Promise<PersistedStudioState> {
  const payload: PersistedStudioState = {
    carId: state.carId || "default",
    updatedAt: new Date().toISOString(),
    activeLayerId: state.activeLayerId,
    paintBase: { ...state.paintBase },
    importedBaseMode: state.importedBaseMode,
    layers: sanitizeLayersForStorage(state.layers),
  };

  memoryFallback.set(payload.carId, payload);

  try {
    if (typeof localStorage !== "undefined") {
      // Keep localStorage lightweight (omit giant data-URL imported base images that belong in IndexedDB)
      const lsSafe: PersistedStudioState = {
        ...payload,
        layers: payload.layers.map((l) =>
          l.src && l.src.length > 120_000 ? { ...l, src: undefined } : l,
        ),
      };
      localStorage.setItem(`${LS_PREFIX}${payload.carId}`, JSON.stringify(lsSafe));
    }
  } catch {
    /* quota fallback: IndexedDB holds full payload */
  }

  if (!canUseIndexedDb()) return payload;

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
    });
    db.close();
  } catch {
    /* non-fatal fallback */
  }

  return payload;
}

export async function loadStudioStateFromIndexedDb(carId: string): Promise<PersistedStudioState | null> {
  const key = carId || "default";

  if (canUseIndexedDb()) {
    try {
      const db = await openDb();
      const record = await new Promise<PersistedStudioState | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result as PersistedStudioState | undefined);
        req.onerror = () => reject(req.error || new Error("IndexedDB read failed"));
      });
      db.close();
      if (record && Array.isArray(record.layers)) {
        memoryFallback.set(key, record);
        return record;
      }
    } catch {
      /* fallback below */
    }
  }

  if (memoryFallback.has(key)) {
    return memoryFallback.get(key) || null;
  }

  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem(`${LS_PREFIX}${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedStudioState;
        if (parsed && Array.isArray(parsed.layers)) return parsed;
      }
    }
  } catch {
    /* ignore */
  }

  return null;
}

export async function clearStudioStateInIndexedDb(carId?: string): Promise<void> {
  if (carId) memoryFallback.delete(carId);
  else memoryFallback.clear();

  try {
    if (typeof localStorage !== "undefined") {
      if (carId) {
        localStorage.removeItem(`${LS_PREFIX}${carId}`);
      } else {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.startsWith(LS_PREFIX)) localStorage.removeItem(k);
        }
      }
    }
  } catch {
    /* ignore */
  }

  if (!canUseIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      if (carId) store.delete(carId);
      else store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB clear failed"));
    });
    db.close();
  } catch {
    /* ignore */
  }
}
