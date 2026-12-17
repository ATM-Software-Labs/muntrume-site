/**
 * skins.muntru.me · local template folders (client only, File System Access API, nothing is uploaded).
 *
 * Primary: the user's templates folder (suggested C:\\Users\\Alberto\\Descargas\\iRacing-Skins-Plantillas), handled by the
 * studio's own "Cargar Carpeta de Plantillas y Decals" button. This helper adds a secondary folder
 * (suggested C:\\Users\\Alberto\\Documents\\Iracing) that only fills the car/layer files still missing — it never
 * overwrites what the primary folder indexed. Existing logos are never modified.
 */
import {
  collectFilesFromDirectoryHandle,
  filterMissingKitFiles,
  indexLocalFolderFiles,
  listIndexedKitKeys,
  saveLocalKitsFallbackDirHandle,
} from "./local-kits-idb";
import { LOCAL_TEMPLATE_DIRS } from "./zone-decal-templates";

type DirPicker = (o?: { mode?: string; id?: string; startIn?: string }) => Promise<FileSystemDirectoryHandle>;

export async function completeFromFallbackFolder(handle: FileSystemDirectoryHandle): Promise<{ scanned: number; added: number; cars: number }> {
  await saveLocalKitsFallbackDirHandle(handle);
  const files = await collectFilesFromDirectoryHandle(handle);
  const missing = filterMissingKitFiles(files, await listIndexedKitKeys());
  if (!missing.length) return { scanned: files.length, added: 0, cars: 0 };
  const res = await indexLocalFolderFiles(missing);
  return { scanned: files.length, added: res.layersIndexed, cars: res.carsIndexed };
}

export function initLocalTemplateFolders(): void {
  if (typeof document === "undefined") return;
  const btn = document.getElementById("skLoadFallbackKitsFolderBtn") as HTMLButtonElement | null;
  const badge = document.getElementById("skFallbackKitsBadge");
  if (!btn || btn.dataset.bound === "1") return;
  btn.dataset.bound = "1";
  const picker = (window as unknown as { showDirectoryPicker?: DirPicker }).showDirectoryPicker;
  if (typeof picker !== "function") {
    btn.disabled = true;
    if (badge) badge.textContent = "Tu navegador no permite elegir carpetas; usa Chrome o Edge en escritorio.";
    return;
  }
  btn.addEventListener("click", async () => {
    try {
      const handle = await picker({ mode: "read", id: "mmt-iracing-docs", startIn: "documents" });
      btn.disabled = true;
      if (badge) badge.textContent = "Buscando plantillas que falten en \"" + handle.name + "\"…";
      const r = await completeFromFallbackFolder(handle);
      if (badge) badge.textContent = r.added
        ? "Completado: " + r.added + " capas nuevas en " + r.cars + " coches (de " + r.scanned + " archivos). Recarga el coche para verlas."
        : "No faltaba nada: " + r.scanned + " archivos revisados.";
    } catch (err) {
      if ((err as DOMException)?.name !== "AbortError" && badge) badge.textContent = "No se pudo leer la carpeta.";
    } finally {
      btn.disabled = false;
    }
  });
  if (badge && !badge.textContent?.trim()) badge.textContent = "Sugerida: " + LOCAL_TEMPLATE_DIRS.fallback;
}
