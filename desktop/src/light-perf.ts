import { inTauri, isHudOverlayWindow } from "./env";

const STORAGE_KEY = "mmt-light-perf";
const SUGGEST_KEY = "mmt-light-perf-suggest-v1";

/** Visual refresh while Modo Rendimiento is on. Telemetry ingestion is not tied to this. */
export const LIGHT_VISUAL_MS = 40;

let wired = false;
let suggestShown = false;

export function isLightPerf(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function applyLightPerf(on: boolean): void {
  document.documentElement.classList.toggle("mmt-light-perf", on);
  document.querySelectorAll<HTMLButtonElement>("[data-light-perf-toggle]").forEach((btn) => {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

async function broadcastLightPerf(on: boolean): Promise<void> {
  if (!inTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_light_perf", { enabled: on });
  } catch {
    // The class is already applied locally.
  }
}

export function setLightPerf(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
  } catch {
    // ignore
  }
  applyLightPerf(on);
  if (on) dismissLightPerfSuggest();
  void broadcastLightPerf(on);
}

function webglLooksBasic(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    let renderer = "";
    if (ext) renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
    const lose = gl.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    const name = renderer.toLowerCase();
    if (!name) return false;
    return /basic render|microsoft basic|swiftshader|llvmpipe|softpipe|gdi generic|intel\(r\) hd|intel\(r\) uhd|intel\(r\) iris|uhd graphics|hd graphics|radeon\(tm\) graphics|amd radeon\(tm\) graphics/.test(name);
  } catch {
    return false;
  }
}

export function hardwareLooksLight(): boolean {
  const cores = navigator.hardwareConcurrency || 8;
  if (cores <= 4) return true;
  return webglLooksBasic();
}

function suggestDismissed(): boolean {
  try {
    return localStorage.getItem(SUGGEST_KEY) === "dismissed";
  } catch {
    return true;
  }
}

export function dismissLightPerfSuggest(): void {
  try {
    localStorage.setItem(SUGGEST_KEY, "dismissed");
  } catch {
    // ignore
  }
  document.getElementById("lightPerfSuggest")?.remove();
  suggestShown = true;
}

export function maybeSuggestLightPerf(): void {
  if (suggestShown || isHudOverlayWindow() || isLightPerf() || suggestDismissed()) return;
  if (!hardwareLooksLight()) return;
  suggestShown = true;
  const host = document.getElementById("mainAppWrapper");
  if (!host) return;
  const banner = document.createElement("div");
  banner.id = "lightPerfSuggest";
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Sugerencia de Modo Rendimiento");
  banner.className = "mx-2.5 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-[#14180f] px-3 py-2 text-[12px] text-amber-50";
  banner.innerHTML = `
    <p class="min-w-0 flex-1 leading-snug" data-i18n="perf.banner">Este PC tiene pocos núcleos o una GPU básica. Modo Rendimiento (PC ligero) quita el desenfoque y baja el refresco visual. La telemetría no cambia.</p>
    <div class="flex items-center gap-1.5 shrink-0">
      <button type="button" data-suggest-dismiss class="h-7 px-2.5 rounded-md border border-white/15 text-white/80 font-semibold" data-i18n="perf.later">Ahora no</button>
      <button type="button" data-suggest-enable class="h-7 px-2.5 rounded-md bg-[#10b981] text-[#04130d] font-extrabold" data-i18n="perf.activate">Activar</button>
    </div>
  `;
  const header = host.querySelector("header");
  if (header?.nextSibling) host.insertBefore(banner, header.nextSibling);
  else host.prepend(banner);
  void import("./i18n/i18n-manager").then(({ I18nManager }) => I18nManager.getInstance().updateDomTranslations(banner));
  banner.querySelector("[data-suggest-dismiss]")?.addEventListener("click", () => dismissLightPerfSuggest());
  banner.querySelector("[data-suggest-enable]")?.addEventListener("click", () => {
    setLightPerf(true);
    dismissLightPerfSuggest();
  });
}

export function initLightPerf(): void {
  applyLightPerf(isLightPerf());
  if (wired) return;
  wired = true;
  document.querySelectorAll<HTMLButtonElement>("[data-light-perf-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => setLightPerf(!isLightPerf()));
  });
  if (!inTauri()) return;
  void import("@tauri-apps/api/event")
    .then(({ listen }) =>
      listen<boolean>("mmt-light-perf", (ev) => {
        const on = Boolean(ev.payload);
        try {
          localStorage.setItem(STORAGE_KEY, on ? "1" : "0");
        } catch {
          // ignore
        }
        applyLightPerf(on);
      }),
    )
    .catch(() => {});
}
