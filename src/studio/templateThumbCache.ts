/**
 * Local IndexedDB Reference Thumbnail Cache (`mmt_skins_ref_thumbs_v1`)
 * Stores lightweight WebP/PNG reference thumbnails per carId strictly in the browser
 * (never uploaded to third-party servers or committed to git).
 */
const THUMB_DB = "mmt_skins_ref_thumbs_v1";
const THUMB_STORE = "thumbs";

export interface CachedRefThumb {
  carId: string;
  label: string;
  dataUrl: string;
  updatedAt: number;
}

function openThumbDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(THUMB_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(THUMB_STORE)) {
          req.result.createObjectStore(THUMB_STORE, { keyPath: "carId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveReferenceThumb(carId: string, label: string, dataUrl: string): Promise<void> {
  const db = await openThumbDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(THUMB_STORE, "readwrite");
      tx.objectStore(THUMB_STORE).put({ carId, label, dataUrl, updatedAt: Date.now() } satisfies CachedRefThumb);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadReferenceThumb(carId: string): Promise<CachedRefThumb | null> {
  const db = await openThumbDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(THUMB_STORE, "readonly");
      const req = tx.objectStore(THUMB_STORE).get(carId);
      req.onsuccess = () => resolve((req.result as CachedRefThumb) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
