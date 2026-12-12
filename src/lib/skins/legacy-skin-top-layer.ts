/**
 * Legacy skins, automatic car detection, full JSON project Export/Import routing,
 * and "my layers on top" for the skins studio (skins.muntru.me).
 *
 * Runs next to studio-app.ts WITHOUT touching it. It hooks through:
 *  - the "mmt:skin-legacy-loaded" window event that template-analyzer.ts emits when a skin without a detected
 *    layer structure (flat PNG/TGA, PSD without layers / without iRacing groups) is decoded as a clean base layer;
 *  - capture-phase listeners on #skPatExportJsonBtn, #skPatImportJsonInput, #skLoadRealPaintInput, and #skImportSkinInput;
 *  - the DOM of the layer list (#skDecalList) and #skCarSelect so the studio's private state stays the single source of truth.
 *
 * Stack model: state.decals[0] is the bottom, the last item is the topmost layer. Official kit layers have ids
 * "official-uv-*"; every other layer (logos, texts, MMT / team web, sponsors, patches, real-paint-*) is the user's own group.
 * No network access, no Cloudflare D1.
 */
import { LEGACY_SKIN_EVENT } from "./template-analyzer";
import { detectCarFromFiles, selectCarInStudioUi } from "./car-autodetect";
import { MMTSKIN_FORMAT } from "./project-share";

type Vars = Record<string, string | number>;

const ES: Record<string, string> = {
  "skn.legacy.loaded": "Skin antigua cargada como capa base limpia (sin estructura de capas detectada).",
  "skn.legacy.top": "Tus capas ({n}) quedan arriba del todo.",
  "skn.legacy.topNone": "Tus capas nuevas quedarán arriba del todo.",
  "skn.legacy.carDetected": "Coche detectado automáticamente: {car}.",
  "skn.tga.carDetected": "TGA real cargado · Coche detectado: {car}. Tu capa queda arriba del todo.",
  "skn.tga.loadedTop": "TGA real cargado sin errores. Tu capa queda arriba del todo.",
  "skn.project.restored": "Proyecto restaurado con coche ({car}), capas y orden exacto.",
  "skn.kit.noFile": "(sin archivo)",
  "skn.kit.carDecal": "Decal Coche (1:1)",
  "skn.kit.series": "Placas iRacing (1:1)",
  "skn.kit.wire": "Cascarón UV (1:1)",
  "skn.kit.shell": "Guía UV (1:1)",
  "skn.kit.readyPrefix": "Capas reales de iRacing 1:1 listas:",
  "skn.kit.emptyHint": "Carga tu carpeta local de plantillas iRacing para asignar capas 1:1 reales.",
};

const OFFICIAL_PREFIX = "official-uv-";

function tr(key: string, vars?: Vars): string {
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

function layerIds(host: HTMLElement): string[] {
  return Array.from(host.querySelectorAll<HTMLElement>("[data-select-decal]")).map((el) => el.dataset.selectDecal || "");
}

export function isUserLayerId(id: string): boolean {
  return !!id && !id.startsWith(OFFICIAL_PREFIX);
}

/**
 * Moves every non-official layer above all official ones, keeping the relative order inside each group.
 * Returns how many user layers the list holds and how many "up" steps were needed.
 */
export function bringUserLayersToTop(host: HTMLElement): { userLayers: number; steps: number } {
  let steps = 0;
  const first = layerIds(host);
  const n = first.length;
  const userLayers = first.filter(isUserLayerId).length;
  if (userLayers === 0 || userLayers === n) return { userLayers, steps };
  const guard = n * n + 8;
  // The topmost user layer goes to the last slot, the next one just below it, and so on (relative order is kept).
  for (let placed = 0; placed < userLayers && steps <= guard; placed++) {
    const target = n - 1 - placed;
    const ids = layerIds(host);
    let from = -1;
    for (let i = target; i >= 0; i--) {
      if (isUserLayerId(ids[i])) {
        from = i;
        break;
      }
    }
    if (from < 0) break;
    for (let idx = from; idx < target && steps <= guard; idx++) {
      const btn = host.querySelector<HTMLButtonElement>('[data-decal-up="' + idx + '"]');
      if (!btn || btn.disabled) break;
      btn.click(); // the studio swaps the layer with the one above it and re-renders the list
      steps++;
    }
  }
  return { userLayers, steps };
}

function isFullSkinProjectJson(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  if (obj.schema === "mmt-patterns-feedback-v1") return false;
  if (obj.format === MMTSKIN_FORMAT && obj.design && typeof obj.design === "object") return true;
  if (typeof obj.carId === "string" && (obj.palette || Array.isArray(obj.decals))) return true;
  if (typeof obj.carSlug === "string" && obj.design && typeof obj.design === "object") return true;
  return false;
}

function forwardFileToInput(targetInput: HTMLInputElement, file: File): boolean {
  if (typeof DataTransfer === "undefined") return false;
  const dt = new DataTransfer();
  dt.items.add(file);
  targetInput.files = dt.files;
  targetInput.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

let started = false;

export function initLegacySkinTopLayer(): void {
  if (started || typeof document === "undefined") return;
  const host = document.getElementById("skDecalList");
  const importInput = document.getElementById("skImportSkinInput") as HTMLInputElement | null;
  if (!host || !importInput) return;
  started = true;

  let armed = false; // a file was just picked in the "import finished skin" input
  let legacyActive = false; // the current imported base skin is a legacy skin
  let lastDetectedCarName = "";
  let busy = false;
  let lastCount = layerIds(host).length;
  let note: { key: string; vars?: Vars }[] = [];

  const status = document.getElementById("skImportedSkinStatus");
  const noteEl = document.createElement("p");
  noteEl.id = "skLegacyNote";
  noteEl.className = "sk-help";
  noteEl.setAttribute("role", "status");
  noteEl.setAttribute("data-no-translate", "");
  noteEl.style.cssText = "margin:2px 0 0;font-size:10.5px;";
  noteEl.hidden = true;
  if (status && status.parentElement) status.insertAdjacentElement("afterend", noteEl);
  else host.insertAdjacentElement("beforebegin", noteEl);

  const paint = () => {
    noteEl.hidden = note.length === 0;
    noteEl.textContent = note.map((n) => tr(n.key, n.vars)).join(" ");
  };

  const enforce = (announce: boolean, customNote?: { key: string; vars?: Vars }[]) => {
    if (busy) return;
    busy = true;
    try {
      const res = bringUserLayersToTop(host);
      if (customNote) {
        note = customNote;
        paint();
      } else if (announce) {
        const parts: { key: string; vars?: Vars }[] = [{ key: "skn.legacy.loaded" }];
        if (lastDetectedCarName) {
          parts.push({ key: "skn.legacy.carDetected", vars: { car: lastDetectedCarName } });
        }
        parts.push(res.userLayers > 0 ? { key: "skn.legacy.top", vars: { n: res.userLayers } } : { key: "skn.legacy.topNone" });
        note = parts;
        paint();
      }
    } catch (err) {
      console.warn("[MMT Skins] legacy top-layer placement skipped:", err);
    } finally {
      lastCount = layerIds(host).length;
      // MutationObserver callbacks of our own clicks are queued as microtasks: release the guard afterwards.
      setTimeout(() => {
        busy = false;
        lastCount = layerIds(host).length;
      }, 0);
    }
  };

  // 1. Export JSON button -> export FULL .mmtskin.json project (carId, model, pattern, colors, decals & exact stack order)
  const patExportBtn = document.getElementById("skPatExportJsonBtn") as HTMLButtonElement | null;
  const fullExportBtn = document.getElementById("skExportMmtSkinBtn") as HTMLButtonElement | null;
  if (patExportBtn && fullExportBtn) {
    patExportBtn.addEventListener(
      "click",
      (ev) => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        fullExportBtn.click();
      },
      true,
    );
  }

  // 2. Import JSON input -> route full skin projects (.mmtskin.json / SkinDesignState) to #skImportMmtSkinInput
  const patImportInput = document.getElementById("skPatImportJsonInput") as HTMLInputElement | null;
  const fullImportInput = document.getElementById("skImportMmtSkinInput") as HTMLInputElement | null;
  if (patImportInput && fullImportInput) {
    let bypassPatImport = false;
    patImportInput.addEventListener(
      "change",
      (ev) => {
        if (bypassPatImport) return;
        const file = patImportInput.files?.[0];
        if (!file) return;
        ev.stopImmediatePropagation();
        void file
          .text()
          .then((text) => {
            let parsed: unknown = null;
            try {
              parsed = JSON.parse(text);
            } catch {
              parsed = null;
            }
            if (isFullSkinProjectJson(parsed)) {
              patImportInput.value = "";
              forwardFileToInput(fullImportInput, file);
              const obj = parsed as { carName?: string; carId?: string; design?: { carId?: string } };
              const carLabel = obj.carName || obj.carId || obj.design?.carId || "";
              if (carLabel) {
                note = [{ key: "skn.project.restored", vars: { car: carLabel } }];
                paint();
              }
              return;
            }
            // Otherwise it's a pattern-only pack: re-dispatch to studio-app's own listener
            bypassPatImport = true;
            try {
              forwardFileToInput(patImportInput, file);
            } finally {
              bypassPatImport = false;
            }
          })
          .catch(() => {
            /* ignore read error */
          });
      },
      true,
    );
  }

  // 3. Cargar .TGA Real -> auto-detect car, switch #skCarSelect before decoding, and keep user layer on top
  const realPaintInput = document.getElementById("skLoadRealPaintInput") as HTMLInputElement | null;
  if (realPaintInput) {
    realPaintInput.addEventListener(
      "change",
      () => {
        const files = Array.from(realPaintInput.files || []);
        if (!files.length) return;
        const detected = detectCarFromFiles(files);
        if (detected) {
          selectCarInStudioUi(detected.carId);
        }
        legacyActive = true;
        setTimeout(() => {
          enforce(false, [
            detected
              ? { key: "skn.tga.carDetected", vars: { car: detected.carName } }
              : { key: "skn.tga.loadedTop" },
          ]);
        }, 120);
      },
      true,
    );
  }

  // 4. Legacy skin import (.TGA / .PNG / .PSD) -> auto-detect car before studio-app decodes + keep user layers on top
  importInput.addEventListener(
    "change",
    () => {
      const files = Array.from(importInput.files || []);
      armed = files.length > 0;
      lastDetectedCarName = "";
      if (files.length > 0) {
        const detected = detectCarFromFiles(files);
        if (detected) {
          lastDetectedCarName = detected.carName;
          selectCarInStudioUi(detected.carId);
        }
      }
    },
    true,
  );

  window.addEventListener(LEGACY_SKIN_EVENT, () => {
    if (!armed) return;
    armed = false;
    legacyActive = true;
    // let the studio finish setting the base skin and re-rendering before reordering
    setTimeout(() => enforce(true), 60);
  });

  document.getElementById("skImpClearBtn")?.addEventListener("click", () => {
    legacyActive = false;
    armed = false;
    lastDetectedCarName = "";
    note = [];
    paint();
  });

  // While a legacy skin or real TGA is active, layers the user adds later also land on top of the official ones.
  new MutationObserver(() => {
    if (busy) return;
    const count = layerIds(host).length;
    const grew = count > lastCount;
    lastCount = count;
    if (legacyActive && grew) enforce(false);
  }).observe(host, { childList: true });

  // 5. Localize Official Kit 1:1 buttons & status in ES / EN without touching studio-app.ts
  const kitBtnIds = [
    "skKitAddBrand",
    "skKitAddCarDecal",
    "skKitAddImsa",
    "skKitAddSeries",
    "skKitAddWire",
    "skKitAddShell",
  ];
  const kitStatusEl = document.getElementById("skOfficialKitStatus");
  let kitI18nBusy = false;

  const isEnglish = (): boolean => {
    try {
      const i18n = (window as unknown as { muntruI18n?: { lang?: string } }).muntruI18n;
      if (i18n?.lang) return i18n.lang === "en";
    } catch {}
    return document.documentElement.lang === "en";
  };

  const syncKitI18n = () => {
    if (kitI18nBusy || !isEnglish()) return;
    kitI18nBusy = true;
    try {
      const noFileLabel = tr("skn.kit.noFile");
      for (const id of kitBtnIds) {
        const btn = document.getElementById(id);
        if (!btn) continue;
        let txt = btn.textContent || "";
        txt = txt
          .replace(/\(sin archivo\)/g, noFileLabel)
          .replace(/\bDecal Coche \(1:1\)/g, tr("skn.kit.carDecal"))
          .replace(/\bPlacas iRacing \(1:1\)/g, tr("skn.kit.series"))
          .replace(/\bCascarón UV \(1:1\)/g, tr("skn.kit.wire"))
          .replace(/\bGuía UV \(1:1\)/g, tr("skn.kit.shell"))
          .replace(/\bLogos ([A-Za-z0-9 .-]+) \(1:1\)/g, "$1 Logos (1:1)");
        if (btn.textContent !== txt) btn.textContent = txt;
      }
      if (kitStatusEl) {
        let st = kitStatusEl.textContent || "";
        st = st
          .replace(/Capas reales de iRacing 1:1 listas:/g, tr("skn.kit.readyPrefix"))
          .replace(/Carga tu carpeta local de plantillas iRacing para asignar capas 1:1 reales\./g, tr("skn.kit.emptyHint"))
          .replace(/\bDecal Coche\b/g, "Car Decal")
          .replace(/\bPlacas\b/g, "Plates")
          .replace(/\bCascarón\b/g, "Wireframe")
          .replace(/\bGuía\b/g, "UV Guide");
        if (kitStatusEl.textContent !== st) kitStatusEl.textContent = st;
      }
    } finally {
      setTimeout(() => {
        kitI18nBusy = false;
      }, 0);
    }
  };

  if (kitStatusEl && kitStatusEl.parentElement) {
    new MutationObserver(syncKitI18n).observe(kitStatusEl.parentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  syncKitI18n();

  document.addEventListener("muntru:i18n", () => {
    paint();
    syncKitI18n();
  });
}
