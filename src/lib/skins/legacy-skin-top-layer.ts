/**
 * Legacy skins + "my layers on top" for the skins studio (skins.muntru.me).
 *
 * Runs next to studio-app.ts WITHOUT touching it. It hooks through:
 *  - the "mmt:skin-legacy-loaded" window event that template-analyzer.ts emits when a skin without a detected
 *    layer structure (flat PNG/TGA, PSD without layers / without iRacing groups) is decoded as a clean base layer;
 *  - the DOM of the layer list (#skDecalList): the studio's own "▲ subir capa" buttons are used to reorder, so the
 *    studio's private state stays the single source of truth.
 *
 * Stack model: state.decals[0] is the bottom, the last item is the topmost layer. Official kit layers have ids
 * "official-uv-*"; every other layer (logos, texts, MMT / team web, sponsors, patches...) is the user's own group.
 * No network access, no Cloudflare D1.
 */
import { LEGACY_SKIN_EVENT } from "./template-analyzer";

type Vars = Record<string, string | number>;

const ES: Record<string, string> = {
  "skn.legacy.loaded": "Skin antigua cargada como capa base limpia (sin estructura de capas detectada).",
  "skn.legacy.top": "Tus capas ({n}) quedan arriba del todo.",
  "skn.legacy.topNone": "Tus capas nuevas quedarán arriba del todo.",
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
  const userLayers = first.filter(isUserLayerId).length;
  if (userLayers === 0 || userLayers === first.length) return { userLayers, steps };
  const guard = first.length * first.length + 8;
  // Process user layers from the topmost to the lowest; each one climbs until it meets the previous user layer.
  let target = first.length - 1;
  for (let pass = 0; pass < first.length && steps <= guard; pass++) {
    let ids = layerIds(host);
    // find the highest user layer that is not yet in its final slot
    let moved = false;
    for (let i = ids.length - 1; i >= 0; i--) {
      if (!isUserLayerId(ids[i])) continue;
      if (i === target) {
        target--;
        continue;
      }
      // climb layer i up to index "target"
      let idx = i;
      while (idx < target && steps <= guard) {
        const btn = host.querySelector<HTMLButtonElement>('[data-decal-up="' + idx + '"]');
        if (!btn || btn.disabled) break;
        btn.click(); // the studio swaps the layer with the one above it and re-renders the list
        steps++;
        idx++;
        ids = layerIds(host);
      }
      target--;
      moved = true;
      break;
    }
    if (!moved) break;
  }
  return { userLayers, steps };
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

  const enforce = (announce: boolean) => {
    if (busy) return;
    busy = true;
    try {
      const res = bringUserLayersToTop(host);
      if (announce) {
        note = [{ key: "skn.legacy.loaded" }, res.userLayers > 0 ? { key: "skn.legacy.top", vars: { n: res.userLayers } } : { key: "skn.legacy.topNone" }];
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

  // Capture phase: runs before the studio's own "change" listener on the same input.
  importInput.addEventListener(
    "change",
    () => {
      armed = !!importInput.files && importInput.files.length > 0;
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
    note = [];
    paint();
  });

  // While a legacy skin is the base, layers the user adds later also land on top of the official ones.
  new MutationObserver(() => {
    if (busy) return;
    const count = layerIds(host).length;
    const grew = count > lastCount;
    lastCount = count;
    if (legacyActive && grew) enforce(false);
  }).observe(host, { childList: true });

  document.addEventListener("muntru:i18n", paint);
}
