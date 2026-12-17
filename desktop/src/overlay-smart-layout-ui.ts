/**
 * MMT Sync — Estudio de overlays: Auto-colocar inteligente, Modo OBS y Zonas seguras (EM-40).
 * Solo ventana principal (estudio). Nunca se monta en el HUD ?overlay=1.
 */
import { isHudOverlayWindow } from "./env";
import { setStudioSolo } from "./mmt-redesign";
import { readDisabledWidgets } from "./overlay-demand";
import {
  computeSmartOverlayLayout,
  getProtectedZones,
  type SmartWidget,
  type WebcamCorner,
} from "./overlay-smart-layout";

const OBS_KEY = "mmt_overlay_obs_mode";
const OBS_CORNER_KEY = "mmt_overlay_obs_webcam_corner";
const GUIDES_KEY = "mmt_studio_safe_zones";
const STUDIO_POS_KEY = "mmt_studio_positions_v2";
const STUDIO_SCALE_KEY = "mmt_studio_smart_scale_v1";
const FLOAT_POS_KEY = "mmt_float_hud_positions";

const STAGE_WIDGETS: Record<string, string> = {
  standings: "widgetStandings",
  relative: "widgetRelative",
  trackmap: "widgetTrackMap",
  fuel: "widgetFuel",
  cluster: "widgetCluster",
  radar: "widgetRadar",
  pit: "widgetPitStrategy",
  tires: "widgetTireMonitor",
  flatmap: "widgetFlatMap",
  traffic: "widgetTraffic",
  weather: "widgetWeather",
  spotter: "widgetSpotter",
  sessionBar: "widgetSessionBar",
  electronics: "widgetElectronics",
  flagMatrix: "widgetFlagMatrix",
  tachometer: "widgetTachometer",
  lapTimer: "widgetLapTimer",
  delta: "mmtStageDeltaPreview",
};

/** Clave con la que el HUD flotante (?overlay=1) guarda la posición de cada widget. */
const STAGE_TO_FLOAT: Record<string, string> = {
  standings: "standings",
  relative: "relative",
  trackmap: "trackmap",
  fuel: "fuel",
  cluster: "inputs",
  radar: "radar",
  pit: "pit",
  tires: "tires",
  flatmap: "flatmap",
  traffic: "traffic",
  weather: "weather",
  spotter: "spotter",
  sessionBar: "sessionBar",
  electronics: "electronics",
  flagMatrix: "flagMatrix",
  tachometer: "tachometer",
  lapTimer: "lapTimer",
  delta: "delta",
};

const STUDIO_POS_KEY_FOR: Record<string, string> = { ...STAGE_TO_FLOAT };

export function readObsMode(): boolean {
  try {
    return localStorage.getItem(OBS_KEY) === "1";
  } catch {
    return false;
  }
}

function writeObsMode(on: boolean): void {
  try {
    localStorage.setItem(OBS_KEY, on ? "1" : "0");
  } catch {
    // storage blocked
  }
}

function readCorner(): WebcamCorner {
  try {
    const v = localStorage.getItem(OBS_CORNER_KEY);
    if (v === "bottom-right" || v === "top-right" || v === "bottom-left") return v;
  } catch {
    // default
  }
  return "bottom-left";
}

function readGuides(): boolean {
  try {
    return localStorage.getItem(GUIDES_KEY) === "1";
  } catch {
    return false;
  }
}

let layoutView = false;
let guideLayer: HTMLElement | null = null;

function stage(): HTMLElement | null {
  return document.getElementById("overlayStage");
}

function ensureDeltaPreview(st: HTMLElement): void {
  if (document.getElementById("mmtStageDeltaPreview")) return;
  const el = document.createElement("div");
  el.id = "mmtStageDeltaPreview";
  el.dataset.widget = "delta";
  el.className = "mmt-hud-widget absolute left-3 top-3";
  const canvas = document.createElement("canvas");
  canvas.id = "mmtStageDeltaCanvas";
  canvas.width = 260;
  canvas.height = 26;
  canvas.style.cssText = "width:260px;height:26px;display:block;border-radius:3px;background:rgba(10,14,20,.86);";
  el.appendChild(canvas);
  st.appendChild(el);
}

function stageWidgets(st: HTMLElement): Array<{ key: string; el: HTMLElement }> {
  const out: Array<{ key: string; el: HTMLElement }> = [];
  for (const [key, id] of Object.entries(STAGE_WIDGETS)) {
    const el = document.getElementById(id);
    if (el && el.parentElement === st) out.push({ key, el });
  }
  return out;
}

function isShown(el: HTMLElement): boolean {
  if (el.hidden) return false;
  const cs = getComputedStyle(el);
  if (cs.display === "none" && !el.closest(".mmt-solo")) return false;
  return el.offsetWidth > 4 && el.offsetHeight > 4;
}

function placeStageWidget(el: HTMLElement, x: number, y: number): void {
  // Con zoom CSS (auto-escala suave) left/top se multiplican por el zoom: compensar.
  const z = Number.parseFloat((el.style as ZoomStyle).zoom || "");
  const zoom = Number.isFinite(z) && z > 0 ? z : 1;
  el.style.left = (Math.round(x) / zoom).toFixed(2) + "px";
  el.style.top = (Math.round(y) / zoom).toFixed(2) + "px";
  el.style.right = "auto";
  el.style.bottom = "auto";
  el.style.transform = el.style.transform.replace(/translateX\([^)]*\)/g, "").trim();
}

type ZoomStyle = CSSStyleDeclaration & { zoom?: string };

function readStudioScales(): Record<string, number> {
  try {
    const m = JSON.parse(localStorage.getItem(STUDIO_SCALE_KEY) || "{}") as Record<string, number>;
    return m && typeof m === "object" ? m : {};
  } catch {
    return {};
  }
}

/** Escala suave aplicada por Auto-colocar en el estudio (zoom CSS; offsetWidth no la incluye). */
function applyStudioScale(key: string, el: HTMLElement, scale: number): void {
  const st = el.style as ZoomStyle;
  if (scale < 0.999) {
    st.zoom = String(scale);
    el.style.transformOrigin = "top left";
  } else if (el.dataset.smartScale) {
    st.zoom = "";
  }
  if (scale < 0.999) el.dataset.smartScale = String(scale);
  else delete el.dataset.smartScale;
  try {
    const map = readStudioScales();
    if (scale < 0.999) map[key] = scale;
    else delete map[key];
    localStorage.setItem(STUDIO_SCALE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function restoreStudioScales(): void {
  const st = stage();
  if (!st) return;
  const map = readStudioScales();
  for (const { key, el } of stageWidgets(st)) {
    const s = Number(map[key]);
    if (Number.isFinite(s) && s > 0 && s < 0.999) {
      const left = Number.parseFloat(el.style.left);
      const top = Number.parseFloat(el.style.top);
      (el.style as ZoomStyle).zoom = String(s);
      el.dataset.smartScale = String(s);
      // El script inline restaura left/top visuales; con zoom hay que compensar.
      if (Number.isFinite(left)) el.style.left = (left / s).toFixed(2) + "px";
      if (Number.isFinite(top)) el.style.top = (top / s).toFixed(2) + "px";
    }
  }
}

function saveStudioPos(key: string, x: number, y: number): void {
  try {
    const map = JSON.parse(localStorage.getItem(STUDIO_POS_KEY) || "{}") as Record<string, { x: number; y: number }>;
    map[STUDIO_POS_KEY_FOR[key] ?? key] = { x: Math.round(x), y: Math.round(y) };
    localStorage.setItem(STUDIO_POS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

/** Guarda también para el HUD real: se aplica al abrirlo (o al siguiente arranque). */
function saveFloatPositionsForHud(placed: Array<{ key: string; x: number; y: number; scale: number }>): void {
  try {
    const map = JSON.parse(localStorage.getItem(FLOAT_POS_KEY) || "{}") as Record<string, Record<string, unknown>>;
    for (const p of placed) {
      const id = STAGE_TO_FLOAT[p.key];
      if (!id) continue;
      const next: Record<string, unknown> = { ...(map[id] ?? {}), left: Math.round(p.x) + "px", top: Math.round(p.y) + "px", v: 2 };
      if (p.scale < 0.999) next.scale = p.scale;
      else delete next.scale;
      map[id] = next;
    }
    localStorage.setItem(FLOAT_POS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function syncInspector(): void {
  const mod = (window as Window & { __mmtActiveMod?: string }).__mmtActiveMod || "standings";
  const key = mod === "inputs" ? "cluster" : mod;
  const id = STAGE_WIDGETS[key];
  const el = id ? document.getElementById(id) : null;
  const st = stage();
  if (!el || !st) return;
  const ix = document.getElementById("mmtInspX");
  const iy = document.getElementById("mmtInspY");
  const x = Number.parseFloat(el.style.left);
  const y = Number.parseFloat(el.style.top);
  const zz = Number.parseFloat((el.style as ZoomStyle).zoom || "");
  const zoom = Number.isFinite(zz) && zz > 0 ? zz : 1;
  if (ix) ix.textContent = Math.round((Number.isFinite(x) ? x : el.offsetLeft) * zoom) + "px";
  if (iy) iy.textContent = Math.round((Number.isFinite(y) ? y : el.offsetTop) * zoom) + "px";
}

function paintGuides(): void {
  const st = stage();
  if (!st) return;
  if (isHudOverlayWindow() || document.documentElement.classList.contains("overlay-mode")) {
    guideLayer?.remove();
    guideLayer = null;
    return;
  }
  const show = readGuides() && layoutView;
  if (!show) {
    if (guideLayer) guideLayer.hidden = true;
    return;
  }
  if (!guideLayer || guideLayer.parentElement !== st) {
    guideLayer = document.createElement("div");
    guideLayer.id = "mmtSafeZonesLayer";
    guideLayer.setAttribute("aria-hidden", "true");
    st.insertBefore(guideLayer, st.firstChild?.nextSibling ?? null);
  }
  guideLayer.hidden = false;
  const w = st.clientWidth || 1920;
  const h = st.clientHeight || 1080;
  const zones = getProtectedZones({ w, h }, { streamerMode: readObsMode(), webcamCorner: readCorner() });
  guideLayer.innerHTML = "";
  for (const z of zones) {
    const box = document.createElement("div");
    box.className = "mmt-safe-zone mmt-safe-zone--" + z.id;
    box.dataset.zone = z.id;
    box.style.left = (z.x / w) * 100 + "%";
    box.style.top = (z.y / h) * 100 + "%";
    box.style.width = (z.w / w) * 100 + "%";
    box.style.height = (z.h / h) * 100 + "%";
    const label = document.createElement("span");
    label.textContent = z.label;
    box.appendChild(label);
    guideLayer.appendChild(box);
  }
}

/**
 * En el estudio algunos módulos activos (Relative, Fuel…) solo se pintan al abrirlos y,
 * vacíos, quedan ocultos por CSS. Para la vista de layout se pide a extra.ts que pinte
 * todos los widgets de demo (evento), sin cambiar el módulo seleccionado.
 */
function ensureActiveRendered(st: HTMLElement): void {
  const disabled = readDisabledWidgets();
  const pending = stageWidgets(st).some(
    ({ key, el }) => !disabled.has(key) && key !== "delta" && el.querySelector(":scope > div:empty"),
  );
  if (!pending) return;
  window.dispatchEvent(new CustomEvent("mmt-studio-render-standby"));
}

function enterLayoutView(): void {
  const st = stage();
  if (!st) return;
  layoutView = true;
  ensureActiveRendered(st);
  const disabled = readDisabledWidgets();
  if (!disabled.has("delta")) ensureDeltaPreview(st);
  setStudioSolo(null);
  st.classList.add("mmt-layout-view");
  // Los widgets desactivados montados solo para vista previa no forman parte del layout.
  st.querySelectorAll<HTMLElement>(":scope > [data-mmt-preview]").forEach((el) => {
    if (disabled.has(el.dataset.widget || "")) el.hidden = true;
  });
  requestAnimationFrame(() => {
    paintGuides();
    syncInspector();
  });
  // La vista previa individual puede reactivarse en la siguiente tarea: mantener el layout.
  for (const delay of [0, 80, 200]) {
    window.setTimeout(() => {
      if (layoutView && st.classList.contains("mmt-solo")) {
        setStudioSolo(null);
        paintGuides();
      }
    }, delay);
  }
}

function leaveLayoutView(): void {
  if (!layoutView) return;
  layoutView = false;
  stage()?.classList.remove("mmt-layout-view");
  if (guideLayer) guideLayer.hidden = true;
}

function setStatus(text: string): void {
  const el = document.getElementById("mmtSmartLayoutStatus");
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

export function applyStudioSmartLayout(
  reason: "button" | "obs",
  pass = 0,
): { moved: number; total: number; forced: number } {
  const st = stage();
  if (!st) return { moved: 0, total: 0, forced: 0 };
  const beforeCount = stageWidgets(st).filter(({ el }) => el.offsetWidth > 4).length;
  enterLayoutView();
  if (pass === 0) {
    // Los módulos recién abiertos se pintan en la siguiente tarea: recolocar una vez más.
    window.setTimeout(() => {
      const now = stage();
      if (now && stageWidgets(now).filter(({ el }) => el.offsetWidth > 4).length !== beforeCount) {
        applyStudioSmartLayout(reason, 1);
      }
    }, 60);
  }
  const disabled = readDisabledWidgets();
  const items = stageWidgets(st).filter(({ key, el }) => {
    if (disabled.has(key)) return false;
    if (key === "cluster" && document.documentElement.classList.contains("mmt-pedals-off")) return false;
    return isShown(el) || el.offsetWidth > 4;
  });
  const widgets: SmartWidget[] = items.map(({ key, el }) => ({
    id: key,
    w: el.offsetWidth || 200,
    h: el.offsetHeight || 60,
  }));
  const vp = { w: st.clientWidth || 1920, h: st.clientHeight || 1080 };
  const obs = readObsMode();
  const result = computeSmartOverlayLayout(widgets, vp, { streamerMode: obs, webcamCorner: readCorner() });
  let moved = 0;
  let forced = 0;
  let scaled = 0;
  const placed: Array<{ key: string; x: number; y: number; scale: number }> = [];
  result.forEach((p, i) => {
    const it = items[i];
    if (!it) return;
    const before = { x: it.el.offsetLeft, y: it.el.offsetTop };
    applyStudioScale(it.key, it.el, p.scale);
    placeStageWidget(it.el, p.x, p.y);
    saveStudioPos(it.key, p.x, p.y);
    placed.push({ key: it.key, x: p.x, y: p.y, scale: p.scale });
    if (p.scale < 0.999) scaled += 1;
    if (Math.abs(before.x - p.x) > 1 || Math.abs(before.y - p.y) > 1) moved += 1;
    if (p.forced) forced += 1;
  });
  saveFloatPositionsForHud(placed);
  try {
    localStorage.removeItem("mmt_auto_place_pending");
  } catch {
    // ignore
  }
  void import("@tauri-apps/api/event")
    .then(({ emitTo }) => emitTo("overlay", "mmt-auto-place"))
    .catch(() => {});
  syncInspector();
  paintGuides();
  const guard = obs ? "pista, retrovisor y OBS" : "pista y retrovisor";
  const prefix = reason === "obs" ? (obs ? "Modo OBS activado: " : "Modo OBS desactivado: ") : "";
  setStatus(
    prefix +
      moved +
      " de " +
      items.length +
      " overlays recolocados respetando " +
      guard +
      (scaled ? " · " + scaled + " con escala suave para caber" : "") +
      (forced ? " · " + forced + " sin hueco libre" : ""),
  );
  return { moved, total: items.length, forced };
}

function paintToggles(): void {
  const obs = document.getElementById("mmtObsModeBtn");
  const guides = document.getElementById("mmtSafeZonesBtn");
  const obsOn = readObsMode();
  if (obs) {
    obs.setAttribute("aria-pressed", obsOn ? "true" : "false");
    obs.classList.toggle("is-on", obsOn);
  }
  const gOn = readGuides();
  if (guides) {
    guides.setAttribute("aria-pressed", gOn ? "true" : "false");
    guides.classList.toggle("is-on", gOn);
  }
}

function injectControls(): boolean {
  if (document.getElementById("mmtSmartAutoPlace")) return true;
  const anchor = document.getElementById("btnShellLockHud")?.parentElement;
  if (!anchor) return false;
  const wrap = document.createElement("div");
  wrap.id = "mmtSmartLayoutControls";
  wrap.className = "inline-flex items-center gap-1.5";
  wrap.innerHTML =
    '<button type="button" id="mmtSmartAutoPlace" class="mmt-compact-btn mmt-smart-btn" title="Coloca cada overlay activo en su mejor sitio sin tapar la pista, el retrovisor virtual ni OBS">⊞ Auto-colocar</button>' +
    '<button type="button" id="mmtObsModeBtn" class="mmt-compact-btn mmt-smart-btn" aria-pressed="false" title="Modo Streamer / OBS: reserva la webcam y las alertas de OBS">Modo OBS</button>' +
    '<button type="button" id="mmtSafeZonesBtn" class="mmt-compact-btn mmt-smart-btn" aria-pressed="false" title="Muestra en la vista previa las zonas protegidas (solo estudio)">Zonas seguras</button>' +
    '<span id="mmtSmartLayoutStatus" class="mmt-smart-status" role="status" hidden></span>';
  anchor.insertBefore(wrap, anchor.firstChild);

  wrap.querySelector("#mmtSmartAutoPlace")?.addEventListener("click", () => {
    applyStudioSmartLayout("button");
  });
  wrap.querySelector("#mmtObsModeBtn")?.addEventListener("click", () => {
    writeObsMode(!readObsMode());
    paintToggles();
    applyStudioSmartLayout("obs");
  });
  wrap.querySelector("#mmtSafeZonesBtn")?.addEventListener("click", () => {
    const next = !readGuides();
    try {
      localStorage.setItem(GUIDES_KEY, next ? "1" : "0");
    } catch {
      // ignore
    }
    paintToggles();
    if (next) enterLayoutView();
    paintGuides();
  });
  paintToggles();
  return true;
}

const CSS = `
#mmtSmartLayoutControls .mmt-smart-btn{height:24px;padding:0 8px;border-radius:6px;border:1px solid rgba(255,255,255,.10);background:#121722;color:rgba(255,255,255,.85);font-size:10.5px;font-weight:600;cursor:pointer;white-space:nowrap;transition:border-color .14s,color .14s}
#mmtSmartLayoutControls .mmt-smart-btn:hover{border-color:rgba(16,185,129,.5)}
#mmtSmartLayoutControls .mmt-smart-btn.is-on{border-color:rgba(16,185,129,.45);background:rgba(16,185,129,.15);color:#6ee7b7}
#mmtSmartLayoutControls .mmt-smart-status{font:500 10px/1.2 ui-monospace,Menlo,monospace;color:rgba(255,255,255,.55);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mmtSafeZonesLayer{position:absolute;inset:0;pointer-events:none;z-index:1}
#mmtSafeZonesLayer[hidden]{display:none!important}
.mmt-safe-zone{position:absolute;box-sizing:border-box;border:1.5px dashed rgba(255,255,255,.28);border-radius:6px;display:flex;align-items:flex-start;justify-content:center;padding-top:6px}
.mmt-safe-zone>span{font:700 15px/1 ui-sans-serif,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:4px 8px;border-radius:4px;background:rgba(5,8,14,.72);color:rgba(255,255,255,.82);white-space:nowrap}
.mmt-safe-zone--track_sightline{background:rgba(56,189,248,.07);border-color:rgba(56,189,248,.45)}
.mmt-safe-zone--track_sightline>span{color:#7dd3fc}
.mmt-safe-zone--virtual_mirror{background:rgba(251,191,36,.10);border-color:rgba(251,191,36,.55)}
.mmt-safe-zone--virtual_mirror>span{color:#fcd34d}
.mmt-safe-zone--obs_webcam,.mmt-safe-zone--obs_alerts{background:rgba(244,63,94,.10);border-color:rgba(244,63,94,.55)}
.mmt-safe-zone--obs_webcam>span,.mmt-safe-zone--obs_alerts>span{color:#fda4af}
html.overlay-mode #mmtSafeZonesLayer,html.overlay-mode #mmtSmartLayoutControls{display:none!important}
#overlayStage.mmt-layout-view > .mmt-hud-widget{outline:1px solid rgba(255,255,255,.10);outline-offset:2px}
`;

export function initOverlaySmartLayoutStudio(): void {
  if (isHudOverlayWindow() || typeof document === "undefined") return;
  if (document.documentElement.dataset.smartLayoutWired === "1") return;
  document.documentElement.dataset.smartLayoutWired = "1";
  const style = document.createElement("style");
  style.id = "mmtSmartLayoutStyle";
  style.textContent = CSS;
  document.head.appendChild(style);

  let tries = 0;
  const tryInject = () => {
    if (injectControls() || tries > 40) return;
    tries += 1;
    window.setTimeout(tryInject, 250);
  };
  tryInject();
  window.setTimeout(restoreStudioScales, 400);

  // Al elegir un módulo de la lista se vuelve a la vista previa individual (auto-fit EM-38).
  document.addEventListener(
    "click",
    (ev) => {
      const t = ev.target as HTMLElement | null;
      if (!t) return;
      if (t.closest("#mmtSmartLayoutControls")) return;
      if (t.closest("#mmtCompactWidgetList [data-compact-mod], [data-cust-toggle], #btnRestoreHudV2")) {
        window.setTimeout(() => leaveLayoutView(), 0);
      }
    },
    true,
  );
  window.addEventListener("storage", (e) => {
    if (e.key === OBS_KEY || e.key === GUIDES_KEY) {
      paintToggles();
      paintGuides();
    }
  });
}
