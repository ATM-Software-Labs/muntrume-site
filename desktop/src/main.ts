import "./sync-picker";
﻿import { inTauri, isHudOverlayWindow } from "./env";
import { I18nManager } from "./i18n/i18n-manager";
import { initTelemetrySessionView, paintTelemetrySessionView } from "./telemetry/session-view-ui";
import { initCareerModePanel } from "./career-mode";
import { initQuickPalette } from "./quick-palette";
if (!isHudOverlayWindow()) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initCareerModePanel();
      initQuickPalette();
    });
  } else {
    initCareerModePanel();
    initQuickPalette();
  }
}
import { createMock } from "./mock";
import { createTauriBackend } from "./tauri-backend";
import type { Backend, LibraryItem, LiveSample, Settings, Snapshot, StagedFile } from "./types";
import { getCalendarContentStatus, initPrompts48To50 } from "./features-48-50";
import { initLightPerf, maybeSuggestLightPerf } from "./light-perf";
import { initFloatingOverlayController } from "./overlay-controller";
import { markFloatMountReady, startOverlayDemand } from "./overlay-demand";
import { initWelcomeGuide } from "./welcome-guide";
import { initLegalTerms } from "./legal-terms";
// Capa visual "telemetría pro" (solo ventana principal; nunca en el HUD ?overlay=1).
if (!isHudOverlayWindow()) void import("./telemetry-pro.css");
// EM-40: Auto-colocar inteligente + Modo OBS + Zonas seguras (solo estudio; nunca en ?overlay=1).
if (!isHudOverlayWindow()) {
  void import("./overlay-smart-layout-ui").then((m) => m.initOverlaySmartLayoutStudio()).catch(() => {});
}

type ExtraModule = typeof import("./extra");
let extraMod: ExtraModule | null = null;
let extraPromise: Promise<ExtraModule> | null = null;
function loadExtra(): Promise<ExtraModule> {
  if (extraMod) return Promise.resolve(extraMod);
  if (!extraPromise) {
    extraPromise = import("./extra").then((m) => {
      extraMod = m;
      return m;
    });
  }
  return extraPromise;
}
import { getSetupProfile } from "./setup-intelligence";
import { SyncCoordinator } from "./sync/sync-coordinator";
import { resolveCarMetadata } from "./cars/catalog";
import { createBrandLogoBadge } from "./brand-logos";

const syncCoordinator = new SyncCoordinator<Awaited<ReturnType<Backend["syncNow"]>>>();

interface ScheduleDoc {
  current_week?: number;
  series?: Array<{
    name?: string;
    cars?: string[];
    weeks?: Array<{ week_num: number; track_name: string }>;
  }>;
}

// The 2026 S4 schedule (~0.7 MB JSON) is loaded off the startup path: the shell paints first
// and the library repaints once with week/series context as soon as the chunk is parsed.
let sched: ScheduleDoc = {};
void import("./season_schedule_2026_s4.json")
  .then((mod) => {
    sched = mod.default as unknown as ScheduleDoc;
    trackWeekCache.clear();
    if (snapshot) paintLibrary();
  })
  .catch(() => {});

/**
 * Computes the current 2026 Season 4 week (1..12) from its official start date (2026-09-15 UTC).
 */
export function getCurrentSeasonWeek(nowMs = Date.now()): number {
  const seasonStartMs = Date.UTC(2026, 8, 15, 0, 0, 0);
  const diffWeeks = Math.floor((nowMs - seasonStartMs) / (7 * 86_400_000)) + 1;
  if (!Number.isFinite(diffWeeks)) return sched.current_week || 9;
  return Math.max(1, Math.min(12, diffWeeks));
}

export interface TrackWeekInfo {
  week: number;
  isCurrent: boolean;
  seriesContext: string;
  isFixed?: boolean;
}

const CAR_FOLDER_KEYWORDS: Record<string, readonly string[]> = {
  ferrari296gt3: ["ferrari 296 gt3", "gt3"],
  porsche992rgt3: ["porsche 911 gt3 r", "992", "gt3"],
  bmwm4gt3: ["bmw m4 gt3", "gt3"],
  mercedesamggt3: ["mercedes-amg gt3", "gt3"],
  mercedesamgevogt3: ["mercedes-amg gt3", "gt3"],
  audir8lmsevo2gt3: ["audi r8 lms", "gt3"],
  mclaren720sgt3: ["mclaren 720s gt3", "gt3"],
  chevyvettez06rgt3: ["corvette z06 gt3", "gt3"],
  corvettez06gt3r: ["corvette z06 gt3", "gt3"],
  fordmustanggt3: ["ford mustang gt3", "gt3"],
  lamborghinievogt3: ["lamborghini huracan gt3", "gt3"],
  amvantageevogt3: ["aston martin vantage gt3", "gt3"],
  acuransxevo22gt3: ["acura nsx gt3", "gt3"],
  porsche963: ["porsche 963", "gtp", "imsa"],
  porsche963gtp: ["porsche 963", "gtp", "imsa"],
  ferrari499p: ["ferrari 499p", "gtp", "imsa"],
  bmwmhybridv8: ["bmw m hybrid v8", "gtp", "imsa"],
  bmwlmdh: ["bmw m hybrid v8", "gtp", "imsa"],
  cadillacvseriesr: ["cadillac v-series", "gtp", "imsa"],
  cadillacvseriesrgtp: ["cadillac v-series", "gtp", "imsa"],
  acuraarx06gtp: ["acura arx-06", "gtp", "imsa"],
  amvalkyriegtp: ["aston martin valkyrie", "gtp", "imsa"],
  dallarap217: ["dallara p217", "lmp2", "imsa"],
  ligierjsp320: ["ligier js p320", "lmp3"],
  porsche992cup: ["porsche 911 gt3 cup", "porsche cup"],
  porsche9922cup: ["porsche 911 cup", "992.2", "porsche cup"],
  amvantagegt4: ["aston martin vantage gt4", "gt4"],
  bmwm4gt4: ["bmw m4", "gt4"],
  bmwm4evogt4: ["bmw m4", "gt4"],
  fordmustanggt4: ["ford mustang gt4", "gt4"],
  mclaren570sgt4: ["mclaren 570s gt4", "gt4"],
  mercedesamggt4: ["mercedes-amg gt4", "gt4"],
  porsche718gt4: ["porsche 718 cayman gt4", "gt4"],
  formulair04: ["fia formula 4", "fia f4", "formula 4"],
  superformulalights324: ["super formula lights"],
  dallaraf3: ["dallara f3"],
  dallarair18: ["dallara ir18", "indycar"],
  toyotagr86: ["toyota gr86"],
  mx5cup: ["mazda mx-5"],
  bmwm2csr: ["bmw m2 cs"],
  bmwm2g87: ["bmw m2"],
  radicalsr8: ["radical sr8"],
  specracer: ["spec racer ford"],
  renaultcliocup: ["renault clio"],
  raygr22: ["ray ff1600"],
  formulavee: ["formula vee"],
};

const TRACK_NORM_ALIASES: Record<string, string> = {
  cota: "circuitoftheamericas",
  bathurst: "mountpanoramacircuit",
  imola: "autodromointernazionaleenzoedinoferrari",
  interlagos: "autodromojosecarlospace",
  montreal: "circuitgillesvilleneuve",
  lemans: "circuitdes24heuresdumans",
  mexico: "autodromohermanosrodriguez",
  gateway: "worldwidetechnologyraceway",
  echopark: "echoparkspeedway",
  ledenon: "circuitdeledenon",
  deledenon: "circuitdeledenon",
  fujispeedway: "fujiinternationalspeedway",
  fujigp: "fujiinternationalspeedway",
  fujigrandprix: "fujiinternationalspeedway",
};

function normTrackToken(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function seriesMatchesCar(seriesCars: readonly string[] | undefined, cleanCar: string): boolean {
  if (!cleanCar || !seriesCars || seriesCars.length === 0) return false;
  const hay = seriesCars.join(" ").toLowerCase();
  const hayClean = hay.replace(/[^a-z0-9]/g, "");
  if (hayClean.includes(cleanCar) || cleanCar.includes(hayClean)) return true;

  const aliases = CAR_FOLDER_KEYWORDS[cleanCar];
  if (aliases) {
    return aliases.some((a) => hay.includes(a));
  }
  return false;
}

// getTrackWeekInfo scans every series/week; paints call it several times per library item
// (filter, sort comparator, rows). Results depend only on the inputs, the current week and
// the loaded schedule, so they are memoized and the cache is dropped when either changes.
const trackWeekCache = new Map<string, TrackWeekInfo>();
let trackWeekCacheWeek = -1;

export function getTrackWeekInfo(track: string, filename?: string, carFolder?: string): TrackWeekInfo {
  const week = getCurrentSeasonWeek();
  if (week !== trackWeekCacheWeek) {
    trackWeekCache.clear();
    trackWeekCacheWeek = week;
  }
  const key = [track, filename ?? "", carFolder ?? ""].join("\u0000");
  const hit = trackWeekCache.get(key);
  if (hit) return { ...hit };
  const info = computeTrackWeekInfo(track, filename, carFolder);
  if (trackWeekCache.size > 4000) trackWeekCache.clear();
  trackWeekCache.set(key, info);
  return { ...info };
}

function computeTrackWeekInfo(track: string, filename?: string, carFolder?: string): TrackWeekInfo {
  const rawClean = normTrackToken(track);
  const clean = TRACK_NORM_ALIASES[rawClean] || rawClean;
  const cleanCar = normTrackToken(carFolder || "");
  const upperFile = String(filename || "").toUpperCase();
  const current = getCurrentSeasonWeek();

  if (upperFile.includes("FIXED")) {
    return {
      week: 0,
      isCurrent: false,
      isFixed: true,
      seriesContext: "Serie Fixed (Setup de serie obligatorio en iRacing)",
    };
  }

  if (clean && sched && Array.isArray(sched.series)) {
    const carMatches: Array<{ week: number; name: string; isFixed: boolean }> = [];
    const anyMatches: Array<{ week: number; name: string; isFixed: boolean }> = [];

    for (const s of sched.series) {
      const sName = s.name || "Calendario Oficial";
      const sLower = sName.toLowerCase();
      const isSeriesFixed = sLower.includes("fixed") || sLower.includes("gt3 regional tour");
      const matchesCar = seriesMatchesCar(s.cars, cleanCar);

      for (const w of s.weeks || []) {
        const token = normTrackToken(w.track_name || "");
        if (!token || (!token.includes(clean) && !clean.includes(token))) continue;
        const hit = { week: w.week_num, name: sName, isFixed: isSeriesFixed };
        if (matchesCar) carMatches.push(hit);
        anyMatches.push(hit);
      }
    }

    const pool = carMatches.length > 0 ? carMatches : anyMatches;
    if (pool.length > 0) {
      // Prefer Open series in the current week, then any Open series, then Fixed.
      const best =
        pool.find((m) => !m.isFixed && m.week === current) ??
        pool.find((m) => !m.isFixed) ??
        pool[0];
      const allFixed = pool.every((m) => m.isFixed);
      return {
        week: best.week,
        isCurrent: best.week === current,
        isFixed: allFixed,
        seriesContext: best.name,
      };
    }
  }

  return { week: current, isCurrent: true, seriesContext: "General" };
}

export function findWeekForTrack(track: string, filename?: string, carFolder?: string): number {
  return getTrackWeekInfo(track, filename, carFolder).week;
}

export function classifyCar(carFolder: string): "SPORTS CAR" | "FORMULA CAR" | "OVAL" | "DIRT" {
  const c = String(carFolder || "").toLowerCase();
  if (c.includes("dirt") || c.includes("rally") || c.includes("pro2") || c.includes("pro4") || c.includes("offroad") || c.includes("beetlerx")) {
    return "DIRT";
  }
  if (c.includes("formula") || c.includes("f3") || c.includes("f4") || c.includes("sf23") || c.includes("sflights") || c.includes("pm18") || c.includes("usf2000") || c.includes("ir01") || c.includes("ir18") || c.includes("dallarair") || c.includes("lotus") || c.includes("ff1600") || c.includes("skipbarber")) {
    return "FORMULA CAR";
  }
  if (c.includes("nascar") || c.includes("truck") || c.includes("arca") || c.includes("skmod") || c.includes("tourmod") || c.includes("legends") || c.includes("latemodel") || c.includes("superlate") || c.includes("srx") || c.includes("ministock") || c.includes("streetstock")) {
    return "OVAL";
  }
  return "SPORTS CAR";
}

const CAR_NAMES: Record<string, string> = {
  ferrari296gt3: "Ferrari 296 GT3",
  porsche992rgt3: "Porsche 911 GT3.R (992)",
  bmwm4gt3: "BMW M4 GT3",
  mercedesamggt3: "Mercedes-AMG GT3",
  audi97gt3: "Audi R8 LMS GT3",
  audir8lmsevo2gt3: "Audi R8 LMS EVO II GT3",
  mclaren720sgt3: "McLaren 720S GT3 EVO",
  corvettez06gt3r: "Chevrolet Corvette Z06 GT3.R",
  fordmustanggt3: "Ford Mustang GT3",
  lamborghinievogt3: "Lamborghini Huracán GT3 EVO2",
  acuraarx06gtp: "Acura ARX-06 GTP",
  bmwlmdh: "BMW M Hybrid V8 GTP",
  bmwmhybridv8: "BMW M Hybrid V8 GTP",
  cadillacvseriesr: "Cadillac V-Series.R GTP",
  porsche963: "Porsche 963 GTP",
  amvalkyriegtp: "Aston Martin Valkyrie AMR Pro GTP",
  dallarap217: "Dallara P217 LMP2",
  dallarair18: "Dallara IR-18 IndyCar",
  superformula_sf23: "Super Formula SF23",
  "superformula sf23": "Super Formula SF23",
  formulavee: "Formula Vee",
  rayff1600: "Ray FF1600",
  fiaf4: "FIA F4",
  f4: "FIA F4",
  dallaraf3: "Dallara F3",
  formularenault20: "Formula Renault 2.0",
  formularenault35: "Formula Renault 3.5",
  williamsfw31: "Williams-Toyota FW31 F1",
  mclarenmp430: "McLaren-Honda MP4-30 F1",
  mercedesw12: "Mercedes-AMG F1 W12 E",
  mercedesw13: "Mercedes-AMG F1 W13 E",
  "mx5 mx52016": "Global Mazda MX-5 Cup",
  toyotagr86: "Toyota GR86 Cup",
  bmwm2csr: "BMW M2 CS Racing",
  bmwm2g87: "BMW M2 (G87)",
  porsche992cup: "Porsche 911 GT3 Cup (992)",
  ferrari488gt3: "Ferrari 488 GT3 EVO",
  c8rvettegte: "Chevrolet Corvette C8.R GTE",
  porsche991rsr: "Porsche 911 RSR GTE",
  bmwm8gte: "BMW M8 GTE",
  ferrari488gte: "Ferrari 488 GTE",
  fordgt2017: "Ford GT GTE",
  astonmartin_vantage_gt4: "Aston Martin Vantage GT4",
  amvantagegt4: "Aston Martin Vantage GT4",
  amvantageevogt3: "Aston Martin Vantage GT3 EVO",
  bmwm4gt4: "BMW M4 GT4",
  bmwm4evogt4: "BMW M4 GT4 EVO",
  mclaren570sgt4: "McLaren 570S GT4",
  mercedesamggt4: "Mercedes-AMG GT4",
  porschecaymankt4: "Porsche 718 Cayman GT4",
  audirs3lms: "Audi RS 3 LMS TCR",
  audirs3lmsgen2: "Audi RS 3 LMS TCR Gen 2",
  hondacivic: "Honda Civic Type R TCR",
  hyundaielantra: "Hyundai Elantra N TCR",
  hyundaiveloster: "Hyundai Veloster N TCR",
  radicalsrf: "Radical SR10",
  radicalsr8: "Radical SR8",
  scca_spec_racer: "SCCA Spec Racer Ford",
  clio: "Renault Clio Cup",
};

export function formatCarName(folder: string): string {
  const clean = String(folder || "").trim();
  if (!clean) return "Coche";
  const lower = clean.toLowerCase();
  if (CAR_NAMES[lower]) return CAR_NAMES[lower];
  return clean
    .replace(/gt3/i, " GT3")
    .replace(/gt4/i, " GT4")
    .replace(/gtp/i, " GTP")
    .replace(/gte/i, " GTE")
    .replace(/lmp2/i, " LMP2")
    .replace(/evo/i, " EVO ")
    .replace(/(\d{4})/g, " $1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const params = new URLSearchParams(location.search);
const screen = params.get("screen");
const backend: Backend = inTauri() ? createTauriBackend() : createMock(screen);

const $ = <T extends HTMLElement>(id: string) => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Falta #${id}`);
  return node as T;
};

const viewLogin = $("viewLogin");
const viewApp = $("viewApp");
const viewLibrary = $("viewLibrary");
const viewUpload = $("viewUpload");
const viewSettings = $("viewSettings");
const libraryEl = $("library");
const notice = $("notice");

let snapshot: Snapshot | null = null;
let filter: "all" | "Race" | "Qualy" | "Wet" | "Fav" = "all";
let query = "";
let pollTimer = 0;
let view: "library" | "upload" | "settings" | "week" | "last_session" | "analysis" | "reference" | "strategy" | "overlays" | "performance" | "hardware" | "team" | "config" = "library";

type PerfModule = typeof import("./performance");
let perfMod: PerfModule | null = null;
function loadPerf(): Promise<PerfModule> {
  if (perfMod) return Promise.resolve(perfMod);
  return import("./performance").then((m) => {
    perfMod = m;
    return m;
  });
}

type HotlapModule = typeof import("./hotlap-studio");
let hotlapMod: HotlapModule | null = null;
function loadHotlap(): Promise<HotlapModule> {
  if (hotlapMod) return Promise.resolve(hotlapMod);
  return import("./hotlap-studio").then((m) => {
    hotlapMod = m;
    return m;
  });
}

let libraryGroupBy: "car" | "track" | "week" = (() => {
  try {
    const val = localStorage.getItem("mmt-library-groupby");
    if (val === "car" || val === "track" || val === "week") return val;
  } catch {}
  return "car";
})();

let libraryViewMode: "groups" | "list" | "grid" = (() => {
  try {
    const val = localStorage.getItem("mmt-library-viewmode");
    if (val === "groups" || val === "list" || val === "grid") return val;
  } catch {}
  return "groups";
})();

let librarySort: "active_week" | "favorites" | "count" | "alpha" = (() => {
  try {
    const val = localStorage.getItem("mmt-library-sort");
    if (val === "active_week" || val === "favorites" || val === "count" || val === "alpha") return val;
  } catch {}
  return "active_week";
})();

let activeCatFilter = (() => {
  try {
    return localStorage.getItem("mmt-active-cat-filter") || "all";
  } catch {}
  return "all";
})();

let garageMode: "my" | "all" = (() => {
  try {
    const val = localStorage.getItem("mmt-garage-mode");
    if (val === "my" || val === "all") return val;
  } catch {}
  return "my";
})();

let userMyCars: string[] = (() => {
  try {
    const raw = localStorage.getItem("mmt-user-my-cars");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return [
    "ferrari296gt3",
    "porsche992rgt3",
    "bmwm4gt3",
    "mercedesamggt3",
    "acuraarx06gtp",
    "dallarap217",
    "fiaf4",
  ];
})();

let userPreferences: string[] = (() => {
  try {
    const raw = localStorage.getItem("mmt-user-categories");
    if (raw) return JSON.parse(raw);
  } catch {}
  return ["SPORTS CAR", "FORMULA CAR", "OVAL", "DIRT"];
})();

// Last painted iRacing status: updateLiveStatus() runs on every telemetry sample, so we only touch the DOM when the state changes.
let lastIracingStatus = "";
let lastIracingLocale = "";
const trStatus = (key: string, fallback: string): string => {
  try {
    return I18nManager.getInstance().t(key, fallback);
  } catch {
    return fallback;
  }
};

function applyIracingStatus(status: string): void {
  const isActiveSession = status === "on_track" || status === "in_pits" || status === "replay";
  if (!isActiveSession && extraMod) extraMod.noteHudClosed();
  if (document.documentElement.classList.contains("overlay-mode")) return;
  let locale = "es";
  try {
    locale = I18nManager.getInstance().getLocale();
  } catch {}
  if (status === lastIracingStatus && locale === lastIracingLocale) return;
  const badge = document.getElementById("irBadge");
  const dot = document.getElementById("irDot");
  const text = document.getElementById("irText");
  if (!badge || !dot || !text) return;
  lastIracingStatus = status;
  lastIracingLocale = locale;
  badge.dataset.state = status || "disconnected";

  if (status === "on_track") {
    dot.className = "w-2 h-2 rounded-full bg-emerald-400 animate-pulse";
    text.textContent = trStatus("status.on_track", "iRacing · En pista");
    badge.className = "px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition";
  } else if (status === "in_pits") {
    dot.className = "w-2 h-2 rounded-full bg-amber-400";
    text.textContent = trStatus("status.in_pits", "iRacing · En boxes");
    badge.className = "px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border border-amber-500/40 bg-amber-500/10 text-amber-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition";
  } else if (status === "replay") {
    dot.className = "w-2 h-2 rounded-full bg-sky-400";
    text.textContent = trStatus("status.replay", "iRacing · Replay");
    badge.className = "px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border border-sky-500/40 bg-sky-500/10 text-sky-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition";
  } else if (status === "in_sim") {
    dot.className = "w-2 h-2 rounded-full bg-r-accent";
    text.textContent = trStatus("status.in_sim", "iRacing · Simulador");
    badge.className = "px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border border-r-accent/40 bg-r-accent/10 text-r-accent inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition";
  } else if (status === "ui_open") {
    dot.className = "w-2 h-2 rounded-full bg-amber-400";
    text.textContent = trStatus("status.ui_open", "iRacing UI abierto");
    badge.className = "px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border border-amber-500/40 bg-amber-500/10 text-amber-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition";
  } else {
    dot.className = "w-2 h-2 rounded-full bg-r-muted";
    text.textContent = trStatus("status.waiting", "Esperando iRacing");
    badge.className = "px-2.5 py-1 rounded-full text-[11px] font-mono border border-r-line text-r-muted inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition";
  }
}

try {
  I18nManager.getInstance().subscribe(() => {
    const prev = lastIracingStatus;
    lastIracingLocale = "";
    if (prev) applyIracingStatus(prev);
  });
} catch {}

// Robustness: never let a stray promise rejection (network blips, missing telemetry) surface as an app error.
if (typeof window !== "undefined" && !(window as Window & { __mmtRejectGuard?: boolean }).__mmtRejectGuard) {
  (window as Window & { __mmtRejectGuard?: boolean }).__mmtRejectGuard = true;
  window.addEventListener("unhandledrejection", (ev) => {
    console.warn("[MMT Sync] unhandled rejection", ev.reason);
    ev.preventDefault();
  });
}

function updateLiveStatus(sample: LiveSample): void {
  applyIracingStatus("on_track");
  if (extraMod) extraMod.updateLiveOverlay(sample);
}

function theme(): "dark" | "light" {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function applyTheme(next: "dark" | "light"): void {
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem("mmt-sync-theme", next);
  } catch {
    /* la preferencia visual no es un secreto */
  }
  const toggle = $("themeToggle");
  toggle.textContent = next === "light" ? "Tema oscuro" : "Tema claro";
  toggle.setAttribute("aria-pressed", next === "light" ? "true" : "false");
}

let noticeTimeout = 0;
function showNotice(message: string, isError = false): void {
  window.clearTimeout(noticeTimeout);
  if (!message) {
    notice.hidden = true;
    notice.textContent = "";
    return;
  }
  notice.hidden = false;
  notice.textContent = message;
  if (isError) {
    notice.className = "mx-5 mt-4 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 px-4 py-3 text-sm flex items-center justify-between";
  } else {
    notice.className = "mx-5 mt-4 rounded-xl border border-r-accent/40 bg-r-accent/10 text-r-accent px-4 py-3 text-sm flex items-center justify-between";
    noticeTimeout = window.setTimeout(() => {
      notice.hidden = true;
    }, 5000);
  }
}

function kindKey(kind: string): "Race" | "Qualy" | "Wet" | "other" {
  const value = kind.trim().toLowerCase();
  if (value === "race" || value === "carrera") return "Race";
  if (value === "qualy" || value === "quali" || value === "clasificacion" || value === "clasificación") return "Qualy";
  if (value === "wet" || value === "lluvia") return "Wet";
  return "other";
}

const KIND_LABEL: Record<string, string> = {
  Race: "Carrera",
  Qualy: "Clasificación",
  Wet: "Lluvia",
  other: "Otros",
};

const STATE_LABEL: Record<LibraryItem["state"], string> = {
  nuevo: "Nuevo",
  actualizado: "Actualizado",
  al_dia: "Al día",
};

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  return `${(size / 1024).toLocaleString("es-ES", { maximumFractionDigits: 0 })} KB`;
}

function formatWhen(iso: string | null): string {
  if (!iso) return "Todavía no se ha sincronizado.";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return `Última sincronización: ${iso}`;
  return `Última sincronización: ${date.toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" })}`;
}

function closeAppNavMore(): void {
  document.getElementById("appNavMore")?.removeAttribute("open");
  document.getElementById("hudMoreActions")?.removeAttribute("open");
}

function setNav(): void {
  // Sub-views are highlighted under their parent tab.
  const parent: Record<string, string> = { upload: "library" };
  const active = parent[view] ?? view;
  document.querySelectorAll<HTMLButtonElement>("#appNav [data-nav], #appNavMobile [data-nav]").forEach((button) => {
    const on = button.dataset.nav === active;
    button.classList.toggle("text-r-accent", on);
    button.classList.toggle("text-r-muted", !on);
    button.setAttribute("aria-current", on ? "page" : "false");
  });
  document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach((button) => {
    const on = button.dataset.filter === filter;
    button.classList.toggle("bg-r-accent", on);
    button.classList.toggle("text-r-ink", on);
    button.classList.toggle("border-r-accent", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

const starSvg = (filled: boolean) =>
  `<svg class="w-3.5 h-3.5 ${filled ? "fill-amber-400 text-amber-400" : "fill-none text-current"}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;

const compareSvg = `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>`;
const copySvg = `<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
const checkSvg = `<svg class="w-3.5 h-3.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`;
const mapPinSvg = `<svg class="w-3.5 h-3.5 text-r-accent shrink-0 inline-block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
const calendarSvg = `<svg class="w-3.5 h-3.5 text-r-muted shrink-0 inline-block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;

function paintLibrary(): void {
  const allItems = (snapshot?.library ?? []).filter((entry) => {
    return !getTrackWeekInfo(entry.track, entry.filename, entry.carFolder).isFixed;
  });

  // Filter items
  const items = allItems.filter((entry) => {
    // Kind filter
    const key = kindKey(entry.kind);
    if (filter === "Fav") {
      if (!snapshot?.settings.favourites.includes(entry.id)) return false;
    } else if (filter !== "all" && key !== filter) {
      return false;
    }

    // Category filter
    const carCat = classifyCar(entry.carFolder);
    if (activeCatFilter === "MY_CATS") {
      if (!userPreferences.includes(carCat)) return false;
    } else if (activeCatFilter !== "all" && carCat !== activeCatFilter) {
      return false;
    }

    // Garage Filter: Only show cars selected by the driver when garageMode is "my"
    if (garageMode === "my") {
      const folder = (entry.carFolder || "").toLowerCase().trim();
      const carKey = (entry.car || "").toLowerCase().trim();
      const match = userMyCars.some((c) => {
        const target = c.toLowerCase().trim();
        return target === folder || target === carKey || folder.includes(target) || target.includes(folder);
      });
      if (!match) return false;
    }

    // Search query
    if (query) {
      const q = query.trim().toLowerCase();
      const haystack = `${entry.car} ${entry.carFolder} ${entry.track} ${entry.filename} ${entry.season} ${entry.kind}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  // Update Stats and UI Badges
  const countText = document.getElementById("libCountText");
  const filterNote = document.getElementById("libFilterNote");
  if (countText) {
    countText.textContent = `${items.length} de ${allItems.length} setups disponibles`;
  }
  if (filterNote) {
    const parts: string[] = [];
    if (garageMode === "my") {
      parts.push(`Garaje: ${userMyCars.length} coches activos`);
    }
    if (activeCatFilter === "MY_CATS") {
      parts.push(`Categorías (${userPreferences.length} activas)`);
    } else if (activeCatFilter !== "all") {
      parts.push(`Categoría: ${activeCatFilter}`);
    }
    filterNote.textContent = parts.join(" · ");
  }

  // Update Garage button pills & badge
  const badgeMyCars = document.getElementById("myCarsBadgeCount");
  if (badgeMyCars) {
    badgeMyCars.textContent = String(userMyCars.length);
  }
  const btnGarageMy = document.getElementById("btnGarageMy");
  const btnGarageAll = document.getElementById("btnGarageAll");
  if (btnGarageMy && btnGarageAll) {
    const isMy = garageMode === "my";
    btnGarageMy.className = isMy
      ? "h-7 px-3 rounded-lg bg-r-surface text-r-accent font-semibold shadow-sm transition"
      : "h-7 px-3 rounded-lg text-r-muted hover:text-r-text transition";
    btnGarageAll.className = !isMy
      ? "h-7 px-3 rounded-lg bg-r-surface text-r-accent font-semibold shadow-sm transition"
      : "h-7 px-3 rounded-lg text-r-muted hover:text-r-text transition";
  }

  // Update pill active styling
  document.querySelectorAll<HTMLButtonElement>("[data-cat-toggle]").forEach((btn) => {
    const isAct = btn.dataset.catToggle === activeCatFilter;
    btn.className = isAct
      ? "h-8 px-3 rounded-lg border border-r-accent bg-r-accent/15 text-r-accent font-semibold transition"
      : "h-8 px-3 rounded-lg border border-r-line bg-r-bg text-r-muted hover:text-r-text transition";
  });

  document.querySelectorAll<HTMLButtonElement>("[data-group]").forEach((btn) => {
    const isAct = btn.dataset.group === libraryGroupBy;
    btn.className = isAct
      ? "h-8 px-2.5 rounded-lg bg-r-surface text-r-accent font-semibold shadow-sm transition"
      : "h-8 px-2.5 rounded-lg text-r-muted hover:text-r-text transition";
  });

  document.querySelectorAll<HTMLButtonElement>("[data-view-mode]").forEach((btn) => {
    const isAct = btn.dataset.viewMode === libraryViewMode;
    btn.className = isAct
      ? "h-8 px-2.5 rounded-lg bg-r-surface text-r-accent font-semibold shadow-sm transition"
      : "h-8 px-2.5 rounded-lg text-r-muted hover:text-r-text transition";
  });

  const groupByWrap = document.getElementById("groupByWrap");
  if (groupByWrap) groupByWrap.hidden = libraryViewMode !== "groups";
  const toggleAllBtnEl = document.getElementById("btnToggleAll");
  if (toggleAllBtnEl) toggleAllBtnEl.hidden = libraryViewMode !== "groups";

  const sortSel = document.getElementById("librarySortSelect") as HTMLSelectElement | null;
  if (sortSel && sortSel.value !== librarySort) sortSel.value = librarySort;

  libraryEl.replaceChildren();

  if (items.length === 0) {
    $("libraryEmpty").hidden = false;
    return;
  }
  $("libraryEmpty").hidden = true;

  if (libraryViewMode === "list") {
    paintListView(items);
  } else if (libraryViewMode === "grid") {
    paintGridView(items);
  } else if (libraryGroupBy === "car") {
    paintGroupedByCar(items);
  } else if (libraryGroupBy === "track") {
    paintGroupedByTrack(items);
  } else if (libraryGroupBy === "week") {
    paintGroupedByWeek(items);
  }
}

let collapsedState = new Set<string>();
let allExpanded = false;

let currentPreviewItem: LibraryItem | null = null;

function openSetupPreview(row: LibraryItem): void {
  currentPreviewItem = row;
  const profile = getSetupProfile(row);

  const seasonBadge = document.getElementById("previewSeasonBadge");
  if (seasonBadge) seasonBadge.textContent = row.season;

  const carTitle = document.getElementById("previewCarTitle");
  if (carTitle) carTitle.textContent = profile.carName;

  const trackName = document.getElementById("previewTrackName");
  if (trackName) trackName.textContent = row.track;

  const filename = document.getElementById("previewFilename");
  if (filename) filename.textContent = row.filename;

  const purpose = document.getElementById("previewPurpose");
  if (purpose) purpose.textContent = profile.purpose;

  const stabTag = document.getElementById("previewStabilityTag");
  if (stabTag) {
    if (profile.stability === "SAFE") {
      stabTag.className = "inline-block mt-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold text-[10px] uppercase border border-emerald-500/30";
      stabTag.textContent = "SAFE · Máxima Estabilidad y Consistencia";
    } else if (profile.stability === "AGGRESSIVE") {
      stabTag.className = "inline-block mt-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold text-[10px] uppercase border border-amber-500/30";
      stabTag.textContent = "AGRESIVO · Pico de Clasificación";
    } else if (profile.stability === "WET") {
      stabTag.className = "inline-block mt-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-bold text-[10px] uppercase border border-sky-500/30";
      stabTag.textContent = "LLUVIA · Máxima Evacuación y Tracción";
    } else {
      stabTag.className = "inline-block mt-1 px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 font-bold text-[10px] uppercase border border-purple-500/30";
      stabTag.textContent = "BALANCE COMPETITIVO";
    }
  }

  const downforce = document.getElementById("previewDownforce");
  if (downforce) downforce.textContent = profile.downforce;

  const tireTarget = document.getElementById("previewTireTarget");
  if (tireTarget) tireTarget.textContent = profile.tirePressureTarget;

  const fuelBrake = document.getElementById("previewFuelBrake");
  if (fuelBrake) fuelBrake.textContent = `${profile.fuelTarget.split("(")[0].trim()} · Bias ${profile.brakeBiasEst}`;

  const tipsList = document.getElementById("previewTipsList");
  if (tipsList) {
    tipsList.replaceChildren();
    for (const tip of profile.drivingTips) {
      const li = document.createElement("li");
      li.textContent = tip;
      tipsList.append(li);
    }
  }

  const favBtn = document.getElementById("previewFavToggle");
  if (favBtn && snapshot) {
    const isFav = snapshot.settings.favourites.includes(row.id);
    favBtn.textContent = isFav ? "Guardado en Favoritos" : "Marcar como Favorito";
    favBtn.className = isFav
      ? "h-10 px-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 font-bold text-xs uppercase tracking-wider transition"
      : "h-10 px-4 rounded-xl border border-r-line text-r-muted hover:text-amber-400 font-bold text-xs uppercase tracking-wider transition";
  }

  const modal = document.getElementById("modalSetupPreview");
  if (modal) modal.hidden = false;
}

function openSetupCompare(rowA: LibraryItem, rowB?: LibraryItem): void {
  const all = snapshot?.library ?? [];
  const candidates = all.filter((item) => item.car === rowA.car || item.carFolder === rowA.carFolder);
  const pool = candidates.length > 1 ? candidates : all;

  if (!rowB) {
    const sameTrack = pool.filter((item) => item.id !== rowA.id && item.track.toLowerCase() === rowA.track.toLowerCase());
    rowB = sameTrack[0] ?? pool.find((item) => item.id !== rowA.id) ?? rowA;
  }

  const selectA = document.getElementById("compareSelectA") as HTMLSelectElement | null;
  const selectB = document.getElementById("compareSelectB") as HTMLSelectElement | null;
  if (!selectA || !selectB) return;

  const populateSelect = (sel: HTMLSelectElement, selectedId: string) => {
    sel.replaceChildren();
    for (const item of pool) {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = `${item.track} · ${item.filename}`;
      if (item.id === selectedId) opt.selected = true;
      sel.append(opt);
    }
  };

  populateSelect(selectA, rowA.id);
  populateSelect(selectB, rowB.id);

  const renderComparison = () => {
    const itemA = all.find((i) => i.id === selectA.value) ?? rowA;
    const itemB = all.find((i) => i.id === selectB.value) ?? rowB!;
    const profA = getSetupProfile(itemA);
    const profB = getSetupProfile(itemB);

    const metaA = document.getElementById("compareMetaA");
    if (metaA) metaA.textContent = `${profA.carName} · ${itemA.track} (${itemA.season})`;
    const metaB = document.getElementById("compareMetaB");
    if (metaB) metaB.textContent = `${profB.carName} · ${itemB.track} (${itemB.season})`;

    const tbody = document.getElementById("compareTableBody");
    if (tbody) {
      tbody.replaceChildren();
      const rows: [string, string, string][] = [
        ["Propósito de Sesión", profA.purpose, profB.purpose],
        ["Nivel de Estabilidad", profA.stability, profB.stability],
        ["Carga Aerodinámica (Aero)", profA.downforce, profB.downforce],
        ["Presiones Hot Objetivo", profA.tirePressureTarget, profB.tirePressureTarget],
        ["Reparto de Frenada (Brake Bias)", profA.brakeBiasEst, profB.brakeBiasEst],
        ["Precarga Diferencial (Diff)", profA.diffPreloadEst, profB.diffPreloadEst],
        ["Combustible Recomendado", profA.fuelTarget, profB.fuelTarget],
      ];

      for (const [label, valA, valB] of rows) {
        const tr = document.createElement("tr");
        tr.className = "hover:bg-r-bg/40 transition";
        const tdLabel = document.createElement("td");
        tdLabel.className = "p-3 font-medium text-r-muted";
        tdLabel.textContent = label;

        const tdA = document.createElement("td");
        tdA.className = "p-3 font-mono text-r-text font-semibold";
        tdA.textContent = valA;

        const tdB = document.createElement("td");
        tdB.className = "p-3 font-mono text-r-accent font-semibold";
        tdB.textContent = valB;

        tr.append(tdLabel, tdA, tdB);
        tbody.append(tr);
      }
    }

    const verdict = document.getElementById("compareVerdictText");
    if (verdict) {
      if (profA.stability === "SAFE" && profB.stability !== "SAFE") {
        verdict.textContent = `El archivo .sto no incluye una medición de consistencia ni de iRating. Setup A: ${itemA.filename}. Setup B: ${itemB.filename}.`;
      } else if (profA.stability === profB.stability) {
        verdict.textContent = `Ambos setups comparten la misma filosofía de estabilidad (${profA.stability}). El Setup A está optimizado para ${profA.purpose}, mientras que el Setup B está configurado para ${profB.purpose}. Revisa las presiones de neumáticos según la temperatura en pista.`;
      } else {
        verdict.textContent = `Setup A ofrece configuración ${profA.stability} para ${profA.purpose}. Setup B presenta reglajes ${profB.stability} con mayor énfasis en ${profB.downforce}.`;
      }
    }
  };

  selectA.onchange = () => renderComparison();
  selectB.onchange = () => renderComparison();
  renderComparison();

  const modal = document.getElementById("modalSetupCompare");
  if (modal) modal.hidden = false;
}

function setupCardView(row: LibraryItem, showCar = false): HTMLElement {
  const card = document.createElement("div");
  card.className =
    "group rounded-xl border border-r-line bg-r-bg/80 p-3.5 flex flex-col justify-between gap-2.5 hover:border-r-accent/60 hover:bg-r-surface transition shadow-xs cursor-pointer";
  card.addEventListener("click", () => {
    openSetupPreview(row);
  });

  const top = document.createElement("div");
  top.className = "flex items-center justify-between gap-2";

  const kKey = kindKey(row.kind);
  const kindPill = document.createElement("span");
  kindPill.className =
    kKey === "Race"
      ? "px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold uppercase tracking-wider"
      : kKey === "Qualy"
        ? "px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold uppercase tracking-wider"
        : kKey === "Wet"
          ? "px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[11px] font-bold uppercase tracking-wider"
          : "px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[11px] font-bold uppercase tracking-wider";
  kindPill.textContent = KIND_LABEL[kKey] ?? row.kind;

  const right = document.createElement("div");
  right.className = "flex items-center gap-1.5";

  const favBtn = document.createElement("button");
  favBtn.type = "button";
  const isFav = snapshot?.settings.favourites.includes(row.id) ?? false;
  favBtn.className = isFav
    ? "p-1 rounded text-amber-400 hover:scale-110 transition leading-none flex items-center justify-center"
    : "p-1 rounded text-r-muted/40 hover:text-amber-400 hover:scale-110 transition leading-none flex items-center justify-center";
  favBtn.title = isFav ? "Quitar de favoritos" : "Marcar como favorito";
  favBtn.innerHTML = starSvg(isFav);
  favBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!snapshot) return;
    const favs = snapshot.settings.favourites;
    if (favs.includes(row.id)) {
      snapshot.settings.favourites = favs.filter((id) => id !== row.id);
    } else {
      snapshot.settings.favourites = [...favs, row.id];
    }
    void persistSettings().then(() => {
      paintLibrary();
    });
  });

  const stateBadge = document.createElement("span");
  const state = row.state;
  stateBadge.className =
    state === "nuevo"
      ? "px-2 py-0.5 rounded-full bg-r-accent text-r-ink font-mono text-[9px] uppercase font-bold"
      : state === "actualizado"
        ? "px-2 py-0.5 rounded-full border border-r-accent text-r-accent font-mono text-[9px] uppercase font-semibold"
        : "px-1.5 py-0.5 rounded text-emerald-400/80 font-mono text-[9px] uppercase border border-emerald-500/20";
  stateBadge.textContent = STATE_LABEL[state] ?? state;

  right.append(favBtn, stateBadge);
  top.append(kindPill, right);

  const mid = document.createElement("div");
  mid.className = "space-y-1";

  if (showCar) {
    const carTag = document.createElement("div");
    carTag.className = "text-xs font-semibold text-r-text flex items-center gap-2";
    const logo = createBrandLogoBadge(row.carFolder || row.car, "sm");
    const nameSpan = document.createElement("span");
    nameSpan.textContent = formatCarName(row.carFolder || row.car);
    carTag.append(logo, nameSpan);
    mid.append(carTag);
  }

  const filenameEl = document.createElement("div");
  filenameEl.className = "font-mono text-xs font-semibold text-r-text break-all select-all group-hover:text-r-accent transition";
  filenameEl.textContent = row.filename;
  mid.append(filenameEl);

  const bottom = document.createElement("div");
  bottom.className = "flex items-center justify-between text-[11px] text-r-muted font-mono pt-1.5 border-t border-r-line/40";

  const details = document.createElement("div");
  details.className = "flex flex-wrap items-center gap-1.5";

  const lowerName = row.filename.toLowerCase();
  if (lowerName.includes("safe")) {
    const safeTag = document.createElement("span");
    safeTag.className = "px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-300 text-[10px] font-semibold";
    safeTag.textContent = "SAFE";
    details.append(safeTag);
  }
  if (lowerName.includes("bop")) {
    const bopMatch = row.filename.match(/bop\d+/i);
    const bopTag = document.createElement("span");
    bopTag.className = "px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-300 text-[10px] font-semibold";
    bopTag.textContent = bopMatch ? bopMatch[0].toUpperCase() : "BoP";
    details.append(bopTag);
  }
  if (lowerName.includes("endu")) {
    const enduTag = document.createElement("span");
    enduTag.className = "px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-300 text-[10px] font-semibold";
    enduTag.textContent = "ENDU";
    details.append(enduTag);
  }

  const metaSpan = document.createElement("span");
  metaSpan.textContent = `${row.season} · ${formatBytes(row.size)}`;
  details.append(metaSpan);

  const quickActions = document.createElement("div");
  quickActions.className = "flex items-center gap-1 shrink-0";

  const compBtn = document.createElement("button");
  compBtn.type = "button";
  compBtn.className = "p-1.5 rounded-lg border border-r-line/60 bg-r-surface text-r-muted hover:text-r-accent hover:border-r-accent/60 transition flex items-center justify-center";
  compBtn.title = "Comparar setup";
  compBtn.innerHTML = compareSvg;
  compBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openSetupCompare(row);
  });

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "p-1.5 rounded-lg border border-r-line/60 bg-r-surface text-r-muted hover:text-r-text hover:border-r-accent/60 transition flex items-center justify-center";
  copyBtn.title = "Copiar nombre de archivo";
  copyBtn.innerHTML = copySvg;
  copyBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(row.filename);
      copyBtn.innerHTML = checkSvg;
      setTimeout(() => (copyBtn.innerHTML = copySvg), 1500);
    } catch {}
  });

  quickActions.append(compBtn, copyBtn);
  bottom.append(details, quickActions);
  card.append(top, mid, bottom);
  return card;
}

function sortItemsByMode(items: LibraryItem[]): LibraryItem[] {
  const favSet = new Set(snapshot?.settings.favourites ?? []);
  const myCarSet = new Set(userMyCars.map((c) => c.toLowerCase().trim()));
  return [...items].sort((a, b) => {
    if (librarySort === "alpha") {
      return formatCarName(a.carFolder || a.car).localeCompare(formatCarName(b.carFolder || b.car)) || a.track.localeCompare(b.track);
    }
    const aFav = favSet.has(a.id) ? 1 : 0;
    const bFav = favSet.has(b.id) ? 1 : 0;
    if (librarySort === "favorites" && aFav !== bFav) return bFav - aFav;

    const aWeek = getTrackWeekInfo(a.track, a.filename, a.carFolder || a.car).isCurrent ? 1 : 0;
    const bWeek = getTrackWeekInfo(b.track, b.filename, b.carFolder || b.car).isCurrent ? 1 : 0;
    if (aWeek !== bWeek) return bWeek - aWeek;
    if (aFav !== bFav) return bFav - aFav;

    const aMy = myCarSet.has((a.carFolder || a.car).toLowerCase().trim()) ? 1 : 0;
    const bMy = myCarSet.has((b.carFolder || b.car).toLowerCase().trim()) ? 1 : 0;
    if (aMy !== bMy) return bMy - aMy;

    return formatCarName(a.carFolder || a.car).localeCompare(formatCarName(b.carFolder || b.car)) || a.track.localeCompare(b.track);
  });
}

function paintListView(items: LibraryItem[]): void {
  const sorted = sortItemsByMode(items);
  const favSet = new Set(snapshot?.settings.favourites ?? []);
  const wrap = document.createElement("div");
  wrap.className = "rounded-2xl border border-r-line bg-r-surface divide-y divide-r-line/50 overflow-hidden";

  for (const row of sorted) {
    const line = document.createElement("div");
    line.className = "px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-r-bg/70 transition cursor-pointer";
    line.addEventListener("click", () => openSetupPreview(row));

    const left = document.createElement("div");
    left.className = "flex items-center gap-3 min-w-0 flex-1";

    const logo = createBrandLogoBadge(row.carFolder || row.car, "sm");

    const info = document.createElement("div");
    info.className = "min-w-0 flex-1";

    const topLine = document.createElement("div");
    topLine.className = "flex items-center gap-2 flex-wrap";

    const carSpan = document.createElement("span");
    carSpan.className = "text-xs font-bold text-r-text truncate";
    carSpan.textContent = formatCarName(row.carFolder || row.car);

    const sep = document.createElement("span");
    sep.className = "text-r-muted text-xs";
    sep.textContent = "·";

    const trackSpan = document.createElement("span");
    trackSpan.className = "text-xs font-medium text-r-accent truncate";
    trackSpan.textContent = row.track;

    topLine.append(carSpan, sep, trackSpan);

    const weekInfo = getTrackWeekInfo(row.track, row.filename, row.carFolder || row.car);
    if (weekInfo.isCurrent) {
      const wk = document.createElement("span");
      wk.className = "px-1.5 py-0.2 rounded bg-r-accent/15 text-r-accent font-mono text-[10px] font-bold uppercase";
      wk.textContent = `S${weekInfo.week} ACTUAL`;
      topLine.append(wk);
    }

    const fileLine = document.createElement("div");
    fileLine.className = "font-mono text-[11px] text-r-muted truncate";
    fileLine.textContent = `${row.filename} · ${row.season} · ${formatBytes(row.size)}`;

    info.append(topLine, fileLine);
    left.append(logo, info);

    const right = document.createElement("div");
    right.className = "flex items-center gap-2 shrink-0";

    const kKey = kindKey(row.kind);
    const kindPill = document.createElement("span");
    kindPill.className =
      kKey === "Race"
        ? "px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold uppercase"
        : kKey === "Qualy"
          ? "px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold uppercase"
          : "px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-bold uppercase";
    kindPill.textContent = KIND_LABEL[kKey] ?? row.kind;

    const isFav = favSet.has(row.id);
    const favBtn = document.createElement("button");
    favBtn.type = "button";
    favBtn.className = isFav ? "p-1 text-amber-400" : "p-1 text-r-muted/40 hover:text-amber-400";
    favBtn.innerHTML = starSvg(isFav);
    favBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!snapshot) return;
      const favs = snapshot.settings.favourites;
      snapshot.settings.favourites = favs.includes(row.id) ? favs.filter((id) => id !== row.id) : [...favs, row.id];
      void persistSettings().then(() => paintLibrary());
    });

    const compBtn = document.createElement("button");
    compBtn.type = "button";
    compBtn.className = "p-1.5 rounded-lg border border-r-line/60 bg-r-bg text-r-muted hover:text-r-accent transition";
    compBtn.title = "Comparar setup";
    compBtn.innerHTML = compareSvg;
    compBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openSetupCompare(row);
    });

    right.append(kindPill, favBtn, compBtn);
    line.append(left, right);
    wrap.append(line);
  }
  libraryEl.append(wrap);
}

function paintGridView(items: LibraryItem[]): void {
  const sorted = sortItemsByMode(items);
  const grid = document.createElement("div");
  grid.className = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3";
  for (const row of sorted) {
    grid.append(setupCardView(row, true));
  }
  libraryEl.append(grid);
}

function paintGroupedByCar(items: LibraryItem[]): void {
  const groups = new Map<string, LibraryItem[]>();
  for (const entry of items) {
    const list = groups.get(entry.car) ?? [];
    list.push(entry);
    groups.set(entry.car, list);
  }

  const favSet = new Set(snapshot?.settings.favourites ?? []);
  const myCarSet = new Set(userMyCars.map((c) => c.toLowerCase().trim()));

  const carStats = new Map<string, { hasCurrent: boolean; favCount: number; isMyCar: boolean; total: number }>();
  for (const [car, rows] of groups.entries()) {
    let hasCurrent = false;
    let favCount = 0;
    for (const r of rows) {
      if (favSet.has(r.id)) favCount++;
      if (!hasCurrent && getTrackWeekInfo(r.track, r.filename, r.carFolder || r.car).isCurrent) {
        hasCurrent = true;
      }
    }
    const carKey = (rows[0]?.carFolder || car).toLowerCase().trim();
    carStats.set(car, {
      hasCurrent,
      favCount,
      isMyCar: myCarSet.has(carKey) || myCarSet.has(car.toLowerCase().trim()),
      total: rows.length,
    });
  }

  const sortedCars = Array.from(groups.keys()).sort((a, b) => {
    if (librarySort === "alpha") return formatCarName(a).localeCompare(formatCarName(b));
    const sa = carStats.get(a)!;
    const sb = carStats.get(b)!;
    if (librarySort === "favorites" && sa.favCount !== sb.favCount) return sb.favCount - sa.favCount;
    if (librarySort === "count" && sa.total !== sb.total) return sb.total - sa.total;
    if (sa.hasCurrent !== sb.hasCurrent) return sa.hasCurrent ? -1 : 1;
    if ((sa.favCount > 0) !== (sb.favCount > 0)) return sa.favCount > 0 ? -1 : 1;
    if (sa.isMyCar !== sb.isMyCar) return sa.isMyCar ? -1 : 1;
    if (sa.total !== sb.total) return sb.total - sa.total;
    return formatCarName(a).localeCompare(formatCarName(b));
  });
  const isSearching = query.trim().length > 0;

  for (let carIndex = 0; carIndex < sortedCars.length; carIndex++) {
    const car = sortedCars[carIndex];
    const rows = groups.get(car) ?? [];
    const prettyCarName = formatCarName(car);
    const cat = classifyCar(rows[0]?.carFolder || car);

    // Group setups of this car by Circuit
    const circuitGroups = new Map<string, LibraryItem[]>();
    for (const r of rows) {
      const track = r.track.trim() || "Circuito general";
      const list = circuitGroups.get(track) ?? [];
      list.push(r);
      circuitGroups.set(track, list);
    }
    const sortedCircuits = Array.from(circuitGroups.keys()).sort((a, b) => a.localeCompare(b));

    let rCount = 0;
    let qCount = 0;
    let wCount = 0;
    for (const r of rows) {
      const k = kindKey(r.kind);
      if (k === "Race") rCount++;
      else if (k === "Qualy") qCount++;
      else if (k === "Wet") wCount++;
    }

    const section = document.createElement("section");
    section.className = "rounded-2xl border border-r-line bg-r-surface overflow-hidden shadow-sm hover:border-r-line-2 transition";

    const isCollapsed = allExpanded ? false : isSearching ? false : collapsedState.has(`car:${car}`) ? true : carIndex >= 4;

    // CAR HEADER BLOCK
    const header = document.createElement("div");
    header.className = "px-5 py-3.5 border-b border-r-line flex flex-wrap items-center justify-between gap-3 bg-r-bg/60 cursor-pointer select-none hover:bg-r-bg/80 transition";

    const left = document.createElement("div");
    left.className = "flex items-center gap-3";

    const chevron = document.createElement("span");
    chevron.className = "text-r-muted transition-transform duration-200 text-xs font-mono";
    chevron.textContent = isCollapsed ? "▶" : "▼";

    const brandLogo = createBrandLogoBadge(rows[0]?.carFolder || car, "md");

    const titleBlock = document.createElement("div");
    const heading = document.createElement("h2");
    heading.className = "text-base md:text-lg font-bold text-r-text tracking-wide flex items-center gap-2";
    heading.textContent = prettyCarName;

    const rawFolderPill = document.createElement("span");
    rawFolderPill.className = "font-mono text-[11px] font-normal px-2 py-0.5 rounded bg-r-line/40 text-r-muted";
    rawFolderPill.textContent = car;
    heading.append(rawFolderPill);

    const subText = document.createElement("div");
    subText.className = "text-xs text-r-muted flex items-center gap-2 mt-0.5";
    subText.textContent = `${sortedCircuits.length} circuitos cubiertos`;

    titleBlock.append(heading, subText);
    left.append(chevron, brandLogo, titleBlock);

    const right = document.createElement("div");
    right.className = "flex items-center gap-2 font-mono text-[11px]";

    const catBadge = document.createElement("span");
    catBadge.className = "px-2.5 py-1 rounded-lg border border-r-line bg-r-surface text-r-muted uppercase font-bold tracking-wider";
    catBadge.textContent = cat;

    const typePill = document.createElement("span");
    typePill.className = "hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-r-line bg-r-surface text-r-text text-[11px]";
    typePill.innerHTML = `<span class="text-emerald-400 font-bold">${rCount}R</span> · <span class="text-amber-400 font-bold">${qCount}Q</span> · <span class="text-sky-400 font-bold">${wCount}W</span>`;

    const countBadge = document.createElement("span");
    countBadge.className = "px-3 py-1 rounded-lg bg-r-accent/15 text-r-accent font-bold text-xs";
    countBadge.textContent = `${rows.length} setups`;

    right.append(catBadge, typePill, countBadge);
    header.append(left, right);
    section.append(header);

    // CAR BODY: Contains Circuit Sub-Blocks (Lazy Rendered)
    const body = document.createElement("div");
    body.className = "divide-y divide-r-line/40 bg-r-surface/40";
    body.hidden = isCollapsed;

    const renderCarCircuits = () => {
      if (body.children.length > 0) return;
      for (const track of sortedCircuits) {
        const circuitRows = circuitGroups.get(track) ?? [];
        const trackBlock = document.createElement("div");
        trackBlock.className = "p-4 space-y-2.5";

        // Circuit Sub-Header
        const trackHeader = document.createElement("div");
        trackHeader.className = "flex items-center justify-between gap-2 px-1";

        const trackLeft = document.createElement("div");
        trackLeft.className = "flex items-center gap-2";

        const trackPin = document.createElement("span");
        trackPin.className = "flex items-center text-r-accent";
        trackPin.innerHTML = mapPinSvg;

        const trackTitle = document.createElement("h3");
        trackTitle.className = "font-bold text-sm text-r-text";
        trackTitle.textContent = track;

        trackLeft.append(trackPin, trackTitle);

        const weekInfo = getTrackWeekInfo(track, circuitRows[0]?.filename, circuitRows[0]?.carFolder || circuitRows[0]?.car);
        if (weekInfo.isFixed) {
          const fixedBadge = document.createElement("span");
          fixedBadge.className = "px-2 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-300 text-[10px] font-mono";
          fixedBadge.textContent = "SERIE FIXED (Sin setup MMT)";
          trackLeft.append(fixedBadge);
        } else if (weekInfo.week) {
          const weekBadge = document.createElement("span");
          weekBadge.className = weekInfo.isCurrent
            ? "px-2 py-0.5 rounded-full bg-r-accent text-r-ink font-bold text-[10px] uppercase tracking-wider shadow-sm"
            : "px-2 py-0.5 rounded-full border border-r-line bg-r-bg text-r-muted text-[10px] font-mono";
          weekBadge.textContent = weekInfo.isCurrent
            ? `Semana ${weekInfo.week} · ACTUAL (${weekInfo.seriesContext})`
            : `Semana ${weekInfo.week}`;
          trackLeft.append(weekBadge);
        }

        const trackRight = document.createElement("span");
        trackRight.className = "text-xs font-mono text-r-muted";
        trackRight.textContent = `${circuitRows.length} ${circuitRows.length === 1 ? "setup" : "setups"}`;

        trackHeader.append(trackLeft, trackRight);
        trackBlock.append(trackHeader);

        // Setup Cards Grid inside Circuit!
        const grid = document.createElement("div");
        grid.className = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5";

        for (const row of circuitRows) {
          grid.append(setupCardView(row, false));
        }
        trackBlock.append(grid);
        body.append(trackBlock);
      }
    };

    if (!isCollapsed) {
      renderCarCircuits();
    }

    header.addEventListener("click", () => {
      body.hidden = !body.hidden;
      chevron.textContent = body.hidden ? "▶" : "▼";
      if (!body.hidden) {
        renderCarCircuits();
        collapsedState.delete(`car:${car}`);
      } else {
        collapsedState.add(`car:${car}`);
      }
    });

    section.append(body);
    libraryEl.append(section);
  }
}

function paintGroupedByTrack(items: LibraryItem[]): void {
  const groups = new Map<string, LibraryItem[]>();
  for (const entry of items) {
    const track = entry.track.trim() || "Circuito general";
    const list = groups.get(track) ?? [];
    list.push(entry);
    groups.set(track, list);
  }

  const sortedTracks = Array.from(groups.keys()).sort((a, b) => a.localeCompare(b));
  const isSearching = query.trim().length > 0;

  for (let trackIndex = 0; trackIndex < sortedTracks.length; trackIndex++) {
    const track = sortedTracks[trackIndex];
    const rows = groups.get(track) ?? [];

    // Group setups of this track by Car
    const carGroups = new Map<string, LibraryItem[]>();
    for (const r of rows) {
      const list = carGroups.get(r.car) ?? [];
      list.push(r);
      carGroups.set(r.car, list);
    }
    const sortedCars = Array.from(carGroups.keys()).sort((a, b) => a.localeCompare(b));

    const section = document.createElement("section");
    section.className = "rounded-2xl border border-r-line bg-r-surface overflow-hidden shadow-sm hover:border-r-line-2 transition";

    const isCollapsed = allExpanded ? false : isSearching ? false : collapsedState.has(`track:${track}`) ? true : trackIndex >= 4;

    const header = document.createElement("div");
    header.className = "px-5 py-3.5 border-b border-r-line flex flex-wrap items-center justify-between gap-3 bg-r-bg/60 cursor-pointer select-none hover:bg-r-bg/80 transition";

    const left = document.createElement("div");
    left.className = "flex items-center gap-3";

    const chevron = document.createElement("span");
    chevron.className = "text-r-muted transition-transform duration-200 text-xs font-mono";
    chevron.textContent = isCollapsed ? "▶" : "▼";

    const icon = document.createElement("span");
    icon.className = "flex items-center text-r-accent";
    icon.innerHTML = mapPinSvg;

    const titleBlock = document.createElement("div");
    const heading = document.createElement("h2");
    heading.className = "text-base md:text-lg font-bold text-r-text tracking-wide";
    heading.textContent = track;

    const subText = document.createElement("div");
    subText.className = "text-xs text-r-muted flex items-center gap-2 mt-0.5";
    subText.textContent = `${sortedCars.length} coches disponibles`;

    titleBlock.append(heading, subText);
    left.append(chevron, icon, titleBlock);

    const right = document.createElement("div");
    right.className = "flex items-center gap-2 font-mono text-[11px]";

    const weekInfo = getTrackWeekInfo(track, rows[0]?.filename, rows[0]?.carFolder || rows[0]?.car);
    if (weekInfo.isFixed) {
      const fixedBadge = document.createElement("span");
      fixedBadge.className = "px-2 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-300 uppercase tracking-wider";
      fixedBadge.textContent = "SERIE FIXED (Sin setup MMT)";
      right.append(fixedBadge);
    } else if (weekInfo.week) {
      const weekBadge = document.createElement("span");
      weekBadge.className = weekInfo.isCurrent
        ? "px-2 py-0.5 rounded-full bg-r-accent text-r-ink font-bold uppercase tracking-wider"
        : "px-2 py-0.5 rounded-full border border-r-line bg-r-surface text-r-muted uppercase tracking-wider";
      weekBadge.textContent = weekInfo.isCurrent
        ? `Semana ${weekInfo.week} · ACTUAL (${weekInfo.seriesContext})`
        : `Semana ${weekInfo.week}`;
      right.append(weekBadge);
    }

    const countBadge = document.createElement("span");
    countBadge.className = "px-3 py-1 rounded-lg bg-r-accent/15 text-r-accent font-bold text-xs";
    countBadge.textContent = `${rows.length} setups`;

    right.append(countBadge);
    header.append(left, right);
    section.append(header);

    const body = document.createElement("div");
    body.className = "divide-y divide-r-line/40 bg-r-surface/40";
    body.hidden = isCollapsed;

    const renderTrackCars = () => {
      if (body.children.length > 0) return;
      for (const car of sortedCars) {
        const carRows = carGroups.get(car) ?? [];
        const carBlock = document.createElement("div");
        carBlock.className = "p-4 space-y-2.5";

        const carHeader = document.createElement("div");
        carHeader.className = "flex items-center justify-between gap-2 px-1";

        const carLeft = document.createElement("div");
        carLeft.className = "flex items-center gap-2";

        const brandBadge = createBrandLogoBadge(carRows[0]?.carFolder || car, "sm");

        const meta = resolveCarMetadata(car);
        const carTag = document.createElement("span");
        carTag.className = meta
          ? "px-2 py-0.5 rounded bg-r-accent/15 border border-r-accent/40 font-mono text-[9px] uppercase text-r-accent font-bold tracking-wider"
          : "px-1.5 py-0.2 rounded bg-r-bg border border-r-line font-mono text-[9px] uppercase text-r-muted font-bold";
        carTag.textContent = meta ? `${meta.brand} · ${meta.carClass}` : classifyCar(car);

        const carTitle = document.createElement("h3");
        carTitle.className = "font-bold text-sm text-r-text";
        carTitle.textContent = meta ? `${meta.brand} ${meta.model}` : formatCarName(car);
        if (meta) carTitle.title = `${meta.category} · ${meta.specs}`;

        carLeft.append(brandBadge, carTag, carTitle);

        const carRightWrap = document.createElement("div");
        carRightWrap.className = "flex items-center gap-2";

        if (meta) {
          const mkInfoLink = (label: string, href: string, title: string): HTMLAnchorElement => {
            const a = document.createElement("a");
            a.href = href;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.title = title;
            a.textContent = label;
            a.className = "px-2 py-0.5 rounded bg-r-bg border border-r-line hover:border-r-accent text-[10px] font-mono text-r-muted hover:text-r-accent transition-colors";
            return a;
          };
          carRightWrap.append(
            mkInfoLink("Manual", meta.manualUrl, "iRacing Official User Manual"),
            mkInfoLink("Forum", meta.forumUrl, "iRacing Car Forum"),
          );
        }

        const carRight = document.createElement("span");
        carRight.className = "text-xs font-mono text-r-muted";
        carRight.textContent = `${carRows.length} ${carRows.length === 1 ? "setup" : "setups"}`;
        carRightWrap.append(carRight);

        carHeader.append(carLeft, carRightWrap);
        carBlock.append(carHeader);

        const grid = document.createElement("div");
        grid.className = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5";

        for (const row of carRows) {
          grid.append(setupCardView(row, false));
        }
        carBlock.append(grid);
        body.append(carBlock);
      }
    };

    if (!isCollapsed) {
      renderTrackCars();
    }

    header.addEventListener("click", () => {
      body.hidden = !body.hidden;
      chevron.textContent = body.hidden ? "▶" : "▼";
      if (!body.hidden) {
        renderTrackCars();
        collapsedState.delete(`track:${track}`);
      } else {
        collapsedState.add(`track:${track}`);
      }
    });

    section.append(body);
    libraryEl.append(section);
  }
}

function paintGroupedByWeek(items: LibraryItem[]): void {
  const weekDates: Record<number, string> = {
    1: "15 sep", 2: "22 sep", 3: "29 sep", 4: "06 oct",
    5: "13 oct", 6: "20 oct", 7: "27 oct", 8: "03 nov",
    9: "10 nov", 10: "17 nov", 11: "24 nov", 12: "01 dic",
  };

  const groups = new Map<number | string, LibraryItem[]>();
  for (const entry of items) {
    const w = findWeekForTrack(entry.track, entry.filename, entry.carFolder);
    const key = w > 0 ? w : "Otras semanas";
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }

  const cur = sched.current_week || 9;
  const orderedKeys: Array<number | string> = [];
  if (groups.has(cur)) orderedKeys.push(cur);
  for (let w = 1; w <= 13; w++) {
    if (w !== cur && groups.has(w)) orderedKeys.push(w);
  }
  if (groups.has("Otras semanas")) orderedKeys.push("Otras semanas");

  const isSearching = query.trim().length > 0;

  for (let weekIndex = 0; weekIndex < orderedKeys.length; weekIndex++) {
    const key = orderedKeys[weekIndex];
    const rows = groups.get(key) ?? [];
    const isCur = key === cur;

    // Group setups of this week by Track
    const trackGroups = new Map<string, LibraryItem[]>();
    for (const r of rows) {
      const track = r.track.trim() || "Circuito general";
      const list = trackGroups.get(track) ?? [];
      list.push(r);
      trackGroups.set(track, list);
    }
    const sortedTracks = Array.from(trackGroups.keys()).sort((a, b) => a.localeCompare(b));

    const section = document.createElement("section");
    section.className = isCur
      ? "rounded-2xl border-2 border-r-accent bg-r-surface overflow-hidden shadow-lg shadow-r-accent/5 transition"
      : "rounded-2xl border border-r-line bg-r-surface overflow-hidden shadow-sm transition";

    const isCollapsed = allExpanded ? false : isSearching ? false : isCur ? false : collapsedState.has(`week:${key}`) ? true : weekIndex >= 3;

    const header = document.createElement("div");
    header.className = isCur
      ? "px-5 py-3.5 border-b border-r-accent/30 flex flex-wrap items-center justify-between gap-3 bg-r-accent/10 cursor-pointer select-none hover:bg-r-accent/15 transition"
      : "px-5 py-3.5 border-b border-r-line flex flex-wrap items-center justify-between gap-3 bg-r-bg/60 cursor-pointer select-none hover:bg-r-bg/80 transition";

    const left = document.createElement("div");
    left.className = "flex items-center gap-3";

    const chevron = document.createElement("span");
    chevron.className = "text-r-muted transition-transform duration-200 text-xs font-mono";
    chevron.textContent = isCollapsed ? "▶" : "▼";

    const icon = document.createElement("span");
    icon.className = "flex items-center text-r-muted";
    icon.innerHTML = calendarSvg;

    const titleBlock = document.createElement("div");
    const heading = document.createElement("h2");
    heading.className = "text-base md:text-lg font-bold text-r-text tracking-wide";
    if (typeof key === "number") {
      heading.textContent = `Semana ${key} (${weekDates[key] ?? ""})${isCur ? " · SEMANA ACTUAL" : ""}`;
    } else {
      heading.textContent = "Otras semanas y eventos especiales";
    }

    const subText = document.createElement("div");
    subText.className = "text-xs text-r-muted flex items-center gap-2 mt-0.5";
    subText.textContent = `${sortedTracks.length} circuitos en calendario`;

    titleBlock.append(heading, subText);
    left.append(chevron, icon, titleBlock);

    const countBadge = document.createElement("span");
    countBadge.className = isCur
      ? "px-3 py-1 rounded-lg bg-r-accent text-r-ink font-mono text-xs font-extrabold uppercase shadow-sm"
      : "px-3 py-1 rounded-lg bg-r-accent/15 text-r-accent font-mono text-xs font-semibold";
    countBadge.textContent = `${rows.length} setups`;

    header.append(left, countBadge);
    section.append(header);

    const body = document.createElement("div");
    body.className = "divide-y divide-r-line/40 bg-r-surface/40";
    body.hidden = isCollapsed;

    const renderWeekTracks = () => {
      if (body.children.length > 0) return;
      for (const track of sortedTracks) {
        const trackRows = trackGroups.get(track) ?? [];
        const trackBlock = document.createElement("div");
        trackBlock.className = "p-4 space-y-2.5";

        const trackHeader = document.createElement("div");
        trackHeader.className = "flex items-center justify-between gap-2 px-1";

        const trackLeft = document.createElement("div");
        trackLeft.className = "flex items-center gap-2";

        const trackPin = document.createElement("span");
        trackPin.className = "flex items-center text-r-accent";
        trackPin.innerHTML = mapPinSvg;

        const trackTitle = document.createElement("h3");
        trackTitle.className = "font-bold text-sm text-r-text";
        trackTitle.textContent = track;

        trackLeft.append(trackPin, trackTitle);

        const trackRight = document.createElement("div");
        trackRight.className = "flex items-center gap-2";

        const contentStatus = getCalendarContentStatus(track, snapshot?.library ?? []);
        const statusBadge = document.createElement("span");
        statusBadge.className = contentStatus.installed
          ? "px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
          : "px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30";
        statusBadge.textContent = contentStatus.installed
          ? `Instalado (${trackRows.length} setups)`
          : "Falta contenido";

        trackRight.append(statusBadge);

        if (contentStatus.refTrackKey) {
          const loadBtn = document.createElement("button");
          loadBtn.type = "button";
          loadBtn.className = "h-7 px-2.5 rounded-lg border border-r-accent/40 bg-r-accent/15 text-r-accent font-mono text-[10px] font-bold hover:bg-r-accent/25 transition";
          loadBtn.textContent = "⚡ Cargar Ref + Setup";
          loadBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            const sel = document.getElementById("telemetryTrack") as HTMLSelectElement | null;
            if (sel && contentStatus.refTrackKey) {
              sel.value = contentStatus.refTrackKey;
              sel.dispatchEvent(new Event("change"));
            }
            showView("analysis");
          });
          trackRight.append(loadBtn);
        }

        trackHeader.append(trackLeft, trackRight);
        trackBlock.append(trackHeader);

        const grid = document.createElement("div");
        grid.className = "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5";

        for (const row of trackRows) {
          grid.append(setupCardView(row, true));
        }
        trackBlock.append(grid);
        body.append(trackBlock);
      }
    };

    if (!isCollapsed) {
      renderWeekTracks();
    }

    header.addEventListener("click", () => {
      body.hidden = !body.hidden;
      chevron.textContent = body.hidden ? "▶" : "▼";
      if (!body.hidden) {
        renderWeekTracks();
        collapsedState.delete(`week:${key}`);
      } else {
        collapsedState.add(`week:${key}`);
      }
    });

    section.append(body);
    libraryEl.append(section);
  }
}

function paint(data: Snapshot): void {
  snapshot = data;
  $("demoChip").hidden = !data.mock;
  $("offlineChip").hidden = !data.offline;
  const logged = Boolean(data.pilot);
  $("appNav").hidden = false;
  $("pilotLine").textContent = data.pilot ? `${data.pilot.name} · ${data.pilot.slug}` : "Muntrume Motorsport";
  applyTheme(themeFromSettings(data));
  const status = $( "syncStatus");
  status.textContent = formatWhen(data.lastSyncRfc3339);
  if (data.lastDownloaded > 0 && data.lastCars.length > 0) {
    status.textContent += ` · ${data.lastDownloaded} sincronizados: ${data.lastCars.join(", ")}`;
  }
  paintLibrary();
  if (view === "analysis" || view === "overlays" || view === "strategy" || view === "week" || view === "team" || view === "reference") {
    void loadExtra().then((m) => m.paintExtras(data));
  }
  // Wire the "Asistente 30s" button (and coach/profile helpers) with or without a linked account;
  // the first-run auto-open inside stays limited to signed-in pilots.
  setTimeout(() => initPrompts48To50(backend, data), 50);
  paintStaged(data.staged);
  paintSettings(data);
  if (data.updateVersion) {
    $("updateBar").hidden = false;
    $("updateText").textContent = `Hay una actualización: ${data.updateVersion}`;
    const updateBtn = document.getElementById("updateBtn") as HTMLButtonElement | null;
    const cleanVer = String(data.updateVersion || "").replace(/^v/i, "");
    if (updateBtn && cleanVer) {
      updateBtn.dataset.targetVersion = cleanVer;
      updateBtn.textContent = `Actualizar a v${cleanVer}`;
    }
  }
  if (!logged && !unlinkedNavChosen && !LOCAL_UNLINKED_VIEWS.has(view)) {
    viewLogin.hidden = false;
    viewApp.hidden = true;
    return;
  }
  showView(logged ? view : (LOCAL_UNLINKED_VIEWS.has(view) || (unlinkedNavChosen && LINK_GATED_VIEWS.has(view)) ? view : "library"));
}

function themeFromSettings(_data: Snapshot): "dark" | "light" {
  // Dark-only shell (the theme switch is hidden): a stored "light" setting must not mix light tokens
  // into the hard-coded dark header and panels.
  return theme();
}

function paintStaged(staged: StagedFile | null): void {
  $("stagedName").textContent = staged
    ? `${staged.filename} · ${formatBytes(staged.size)}`
    : "Como máximo 1 MB.";
}

function paintSettings(data: Snapshot): void {
  $("folderPath").textContent = data.settings.setupsDir || "Sin carpeta";
  $("folderWarn").hidden = data.folderExists || data.settings.setupsDir.length === 0;
  press("autoSync", data.settings.autoSync);
  press("deleteRetired", data.settings.deleteRetired);
  press("startWindows", data.settings.startWithWindows);
  ($("interval") as HTMLInputElement).value = String(data.settings.intervalMinutes);

  const container = document.getElementById("settingsCatToggles");
  if (container) {
    container.querySelectorAll<HTMLInputElement>("input[data-settings-cat]").forEach((cb) => {
      const cat = cb.dataset.settingsCat;
      if (cat) {
        cb.checked = userPreferences.includes(cat);
      }
    });
  }
}

function press(id: string, on: boolean): void {
  $(id).setAttribute("aria-pressed", on ? "true" : "false");
}

const LOCAL_UNLINKED_VIEWS = new Set<string>([
  "overlays",
  "performance",
  "hardware",
  "settings",
  "analysis",
  "strategy",
  "config",
]);

const LINK_GATED_VIEWS = new Set<string>(["library", "week"]);
let unlinkedNavChosen = false;

function paintLinkRequiredGates(logged: boolean, next: string): void {
  const libraryGate = document.getElementById("libraryUnlinkedGate");
  const libraryBody = document.getElementById("libraryLinkedBody");
  const weekGate = document.getElementById("weekUnlinkedGate");
  const weekBody = document.getElementById("weekLinkedBody");
  const libraryNeedsLink = !logged && next === "library";
  const weekNeedsLink = !logged && next === "week";
  if (libraryGate) libraryGate.hidden = !libraryNeedsLink;
  if (libraryBody) libraryBody.hidden = libraryNeedsLink;
  if (weekGate) weekGate.hidden = !weekNeedsLink;
  if (weekBody) weekBody.hidden = weekNeedsLink;
}

function showView(next: typeof view): void {
  view = next;
  if (next === "analysis") {
    try { paintTelemetrySessionView(); } catch {}
  }
  closeAppNavMore();
  const logged = Boolean(snapshot?.pilot);
  const gated = !logged && LINK_GATED_VIEWS.has(next) && unlinkedNavChosen;
  const showLoginGate = !logged && !LOCAL_UNLINKED_VIEWS.has(next) && !gated;
  viewLogin.hidden = !showLoginGate;
  viewApp.hidden = showLoginGate;
  const banner = document.getElementById("unlinkedBanner");
  if (banner) banner.hidden = logged || showLoginGate;
  paintLinkRequiredGates(logged, next);
  for (const id of ["viewLibrary", "viewUpload", "viewSettings", "viewWeek", "viewLastSession", "viewAnalysis", "viewReference", "viewStrategy", "viewOverlays", "viewHardware", "viewTeam"] as const) {
    const node = document.getElementById(id);
    if (node) node.hidden = id !== `view${next[0].toUpperCase()}${next.slice(1)}`;
  }
  viewLibrary.hidden = next !== "library";
  viewUpload.hidden = next !== "upload";
  viewSettings.hidden = next !== "settings";
  const extra: Record<string, string> = {
    week: "viewWeek",
    last_session: "viewLastSession",
    analysis: "viewAnalysis",
    reference: "viewReference",
    strategy: "viewStrategy",
    overlays: "viewOverlays",
    performance: "viewPerformance",
    hardware: "viewHardware",
    config: "viewConfig",
    team: "viewTeam",
  };
  for (const [name, id] of Object.entries(extra)) {
    const node = document.getElementById(id);
    if (node) node.hidden = next !== name;
  }
  if (next !== "overlays" && extraMod) {
    extraMod.stopOverlayDemoLoop();
  }
  if (backend.setMainTelemetry) {
    const needsMainTel = next === "overlays" || next === "analysis" || next === "strategy";
    void backend.setMainTelemetry(needsMainTel).catch(() => {});
  }
  if (next === "last_session") {
    void loadExtra().then((m) => {
      m.paintLastSession();
      void backend.readLatestIbt().then((report) => {
        m.paintLastSession(report);
      }).catch(() => {
        m.paintLastSession(null);
      });
    });
  }
  if (next === "analysis" || next === "overlays" || next === "strategy" || next === "week" || next === "team" || next === "reference") {
    if (snapshot) void loadExtra().then((m) => m.paintExtras(snapshot!));
  }
  if (next === "performance") {
    void loadPerf().then((m) => m.mountPerformanceDashboard());
  } else if (perfMod) {
    perfMod.unmountPerformanceDashboard();
  }
  if (next !== "analysis" && hotlapMod) {
    hotlapMod.unmountHotlapStudio();
  }
  if (next === "hardware") {
    void loadHardwareReport();
  }
  if (next === "config") {
    void loadConfigAnalysis();
  }
  setNav();
}

async function loadHardwareReport(): Promise<void> {
  const m = await loadExtra();
  try {
    const report = await backend.detectHardware();
    m.paintHardware(report);
  } catch (error) {
    console.error("Error al detectar hardware:", error);
    m.paintHardware();
  }
}

async function loadConfigAnalysis(): Promise<void> {
  const scoreNum = document.getElementById("configScoreNum");
  const scoreTitle = document.getElementById("configScoreTitle");
  const scoreDesc = document.getElementById("configScoreDesc");
  if (scoreTitle) scoreTitle.textContent = "Analizando configuración de iRacing…";
  try {
    const [m, analysis] = await Promise.all([loadExtra(), backend.inspectConfig()]);
    m.paintConfigAnalysis(analysis);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "No se pudo analizar la configuración de iRacing.";
    console.error("Error al analizar configuración de iRacing:", error);
    if (scoreNum) scoreNum.textContent = "!";
    if (scoreTitle) scoreTitle.textContent = "Error al leer archivos de iRacing";
    if (scoreDesc) scoreDesc.textContent = msg;
    showNotice(msg, true);
  }
}

let refreshInFlight: Promise<void> | null = null;
let refreshQueued = false;
let lastPaintKey = "";

/** Refresco único en vuelo: las peticiones que llegan mientras tanto se agrupan en una sola posterior. */
function refresh(): Promise<void> {
  if (refreshInFlight) {
    refreshQueued = true;
    return refreshInFlight;
  }
  refreshInFlight = doRefresh().finally(() => {
    refreshInFlight = null;
    if (refreshQueued) {
      refreshQueued = false;
      void refresh();
    }
  });
  return refreshInFlight;
}

async function doRefresh(): Promise<void> {
  const SNAP_CACHE_KEY = "mmt_last_snapshot_v1";
  try {
    const snap = await backend.snapshot();
    try {
      localStorage.setItem(SNAP_CACHE_KEY, JSON.stringify(snap));
    } catch {
      // ignore storage quota
    }
    // Sin cambios: no se repinta (evita parpadeos y saltos de scroll).
    const key = JSON.stringify(snap);
    if (key === lastPaintKey && snapshot) return;
    lastPaintKey = key;
    paint(snap);
  } catch (err) {
    console.warn("backend.snapshot() failed, falling back to local cache:", err);
    let restored: Snapshot | null = null;
    try {
      const raw = localStorage.getItem(SNAP_CACHE_KEY);
      if (raw) restored = JSON.parse(raw) as Snapshot;
    } catch {
      restored = null;
    }
    if (!restored) {
      restored = await createMock("synced").snapshot();
    }
    paint(restored);
    showNotice("Modo local / respaldo activo (API sin conexión o en pausa).");
  }
}

async function settingsPatch(): Promise<Settings> {
  const current = snapshot?.settings;
  const themeNow = theme();
  return backend.saveSettings({
    intervalMinutes: Number(($("interval") as HTMLInputElement).value) || current?.intervalMinutes || 30,
    autoSync: $("autoSync").getAttribute("aria-pressed") === "true",
    deleteRetired: $("deleteRetired").getAttribute("aria-pressed") === "true",
    startWithWindows: $("startWindows").getAttribute("aria-pressed") === "true",
    theme: themeNow,
    disabledCars: current?.disabledCars ?? [],
    favourites: current?.favourites ?? [],
    modules: current?.modules ?? {
      overlays: true,
      analysis: true,
      referenceLaps: false,
      weekly: true,
      strategy: true,
      team: false,
      reviewAlerts: false,
    },
    checklist: current?.checklist ?? [],
  });
}

async function persistSettings(): Promise<void> {
  try {
    const saved = await settingsPatch();
    if (snapshot) snapshot = { ...snapshot, settings: saved };
  } catch (error) {
    showNotice(error instanceof Error ? error.message : "No se pudieron guardar los ajustes.");
  }
}

let pollIntervalMs = 5000;
let pollFailures = 0;

function stopPoll(): void {
  window.clearTimeout(pollTimer);
  window.clearInterval(pollTimer);
  pollTimer = 0;
}

function schedulePoll(delayMs: number): void {
  window.clearTimeout(pollTimer);
  pollTimer = window.setTimeout(() => {
    void pollOnce();
  }, delayMs);
}

async function beginLink(): Promise<void> {
  showNotice("");
  const started = await backend.authStart();
  $("userCode").textContent = started.userCode;
  $("loginStart").hidden = true;
  $("loginPending").hidden = false;
  $("mockApprove").hidden = inTauri();
  $("pollStatus").textContent = "Esperando autorización…";
  try {
    await backend.openVerify();
  } catch (error) {
    showNotice(error instanceof Error ? error.message : "No pude abrir el navegador.");
  }
  stopPoll();
  pollIntervalMs = Math.max(1, started.interval) * 1000;
  pollFailures = 0;
  schedulePoll(pollIntervalMs);
}

async function pollOnce(): Promise<void> {
  try {
    const result = await backend.authPoll();
    pollFailures = 0;
    if (result.status === "pending") {
      $("pollStatus").textContent = "Esperando autorización…";
      schedulePoll(pollIntervalMs);
      return;
    }
    stopPoll();
    if (result.status === "expired") {
      $("pollStatus").textContent = "El código ha caducado. Empieza de nuevo.";
      return;
    }
    await refresh();
    showView("library");
  } catch (error) {
    // Network blips: retry with exponential backoff (max 5 attempts, capped at 30 s) before giving up.
    pollFailures += 1;
    if (pollFailures <= 5) {
      $("pollStatus").textContent = "Reintentando conexión…";
      schedulePoll(Math.min(30_000, pollIntervalMs * 2 ** pollFailures));
      return;
    }
    stopPoll();
    const detail = error instanceof Error ? error.message : "No se pudo completar la vinculación.";
    $("pollStatus").textContent = detail;
    showNotice(`${detail} Puedes seguir en modo local: Overlays, Rendimiento, Hardware y Ajustes.`, true);
    $("loginPending").hidden = true;
    $("loginStart").hidden = false;
  }
}

function readStoFile(file: File): void {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".sto") || file.size <= 0 || file.size > 1024 * 1024) {
    showNotice("El archivo tiene que ser .sto y pesar como máximo 1 MB.");
    return;
  }
  if (inTauri()) return;
  void backend.pickSto().then((staged) => {
    paintStaged(staged);
    showNotice("");
  });
}

function bind(): void {
  document.addEventListener("mmt-module", (event) => {
    const key = (event as CustomEvent<keyof Settings["modules"]>).detail;
    if (!snapshot) return;
    snapshot.settings.modules[key] = !snapshot.settings.modules[key];
    void persistSettings().then(() => {
      if (snapshot && extraMod) extraMod.paintExtras(snapshot);
    });
  });
  $("themeToggle").addEventListener("click", () => {
    applyTheme(theme() === "light" ? "dark" : "light");
    if (snapshot?.pilot) void persistSettings();
  });
  const overlayController = initFloatingOverlayController(backend, showNotice);
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "h") {
      event.preventDefault();
      void overlayController.toggle();
    }
  });
  document.getElementById("btnTopLaunchHud")?.addEventListener("click", () => {
    document.getElementById("btnToggleFloatingOverlay")?.click();
  });
  document.getElementById("btnTopEditPos")?.addEventListener("click", () => {
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("open_overlay_editing"))
      .then(() => showNotice("Modo edición del HUD (F9). Vuelve a pulsarlo o F9 para devolver el clic a iRacing."))
      .catch((err: unknown) =>
        showNotice(typeof err === "string" ? err : err instanceof Error ? err.message : "No se pudo abrir el modo edición"),
      );
  });
  document.getElementById("btnTopReset")?.addEventListener("click", () => {
    document.getElementById("btnResetLayout")?.click();
    document.getElementById("btnFloatResetLayout")?.click();
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("reset_overlay_positions"))
      .catch(() => {});
    showNotice("Posiciones del HUD restauradas.");
  });
  const openExternal = (url: string) => {
    if (!inTauri()) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("open_external", { url }))
      .catch((err: unknown) => showNotice(err instanceof Error ? err.message : "No pude abrir el navegador."));
  };
  document.querySelectorAll<HTMLElement>("[data-external-url]").forEach((el) => {
    el.addEventListener("click", (ev) => {
      ev.preventDefault();
      const url = el.dataset.externalUrl || "";
      if (url) openExternal(url);
      document.getElementById("appNavMore")?.removeAttribute("open");
    });
  });
  document.addEventListener("click", (ev) => {
    const anchor = (ev.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!anchor || !inTauri()) return;
    const href = anchor.getAttribute("href") || "";
    if (!/^https:\/\/([a-z0-9-]+\.)*muntru\.me(\/|$)/i.test(href)) return;
    ev.preventDefault();
    openExternal(href);
  });
  $("linkBtn").addEventListener("click", () => {
    void beginLink().catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : "No se pudo empezar la vinculación.";
      showNotice(`${detail} Puedes seguir en modo local: Overlays, Rendimiento, Hardware y Ajustes.`, true);
    });
  });
  $("openBrowser").addEventListener("click", () => {
    void backend.openVerify().catch((error: unknown) => {
      showNotice(error instanceof Error ? error.message : "No pude abrir el navegador.");
    });
  });
  $("cancelLink").addEventListener("click", () => {
    stopPoll();
    void backend.authCancel();
    $("loginPending").hidden = true;
    $("loginStart").hidden = false;
  });
  $("mockApprove").addEventListener("click", () => {
    void pollOnce();
  });
  document.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.nav;
      closeAppNavMore();
      if (!snapshot?.pilot && (next === "library" || next === "week")) unlinkedNavChosen = true;
      if (next === "library" || next === "upload" || next === "settings" || next === "week" || next === "last_session" || next === "analysis" || next === "reference" || next === "strategy" || next === "overlays" || next === "performance" || next === "hardware" || next === "team" || next === "config") showView(next);
    });
  });
  document.getElementById("appNavMore")?.addEventListener("click", (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest("button, a")) closeAppNavMore();
  });
  const startUnlinkedLink = () => {
    unlinkedNavChosen = false;
    viewLogin.hidden = false;
    viewApp.hidden = true;
    void beginLink().catch((error: unknown) => {
      showNotice(error instanceof Error ? error.message : "No se pudo empezar la vinculación.");
    });
  };
  document.getElementById("unlinkedBannerBtn")?.addEventListener("click", () => {
    startUnlinkedLink();
  });
  document.getElementById("libraryUnlinkedLinkBtn")?.addEventListener("click", () => {
    startUnlinkedLink();
  });
  document.getElementById("weekUnlinkedLinkBtn")?.addEventListener("click", () => {
    startUnlinkedLink();
  });
  const autoFuelEl = document.getElementById("toggleAutoFuelPit") as HTMLInputElement | null;
  if (autoFuelEl) {
    autoFuelEl.checked = localStorage.getItem("mmt-auto-fuel-pit") === "1";
    autoFuelEl.addEventListener("change", () => {
      localStorage.setItem("mmt-auto-fuel-pit", autoFuelEl.checked ? "1" : "0");
    });
  }
  const marginSel = document.getElementById("selectFuelMarginLaps") as HTMLSelectElement | null;
  if (marginSel) {
    marginSel.value = localStorage.getItem("mmt-fuel-margin-laps") || "0";
    marginSel.addEventListener("change", () => {
      localStorage.setItem("mmt-fuel-margin-laps", marginSel.value);
    });
  }
  const quickLastSession = document.getElementById("quickLastSessionBtn");
  if (quickLastSession) {
    quickLastSession.addEventListener("click", () => {
      showView("last_session");
    });
  }
  const openInAnalysis = document.getElementById("lsOpenInAnalysisBtn");
  if (openInAnalysis) {
    openInAnalysis.addEventListener("click", () => {
      showView("analysis");
    });
  }
  const btnRefreshHw = document.getElementById("btnRefreshHardware");
  if (btnRefreshHw) {
    btnRefreshHw.addEventListener("click", () => {
      void loadHardwareReport();
    });
  }
  const btnRefreshCfg = document.getElementById("btnRefreshConfig");
  if (btnRefreshCfg) {
    btnRefreshCfg.addEventListener("click", () => {
      void loadConfigAnalysis();
    });
  }
  $("syncBtn").addEventListener("click", () => {
    const button = $("syncBtn") as HTMLButtonElement;
    if (syncCoordinator.isSyncing || button.disabled) return;
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    const syncText = document.getElementById("syncText");
    const syncIcon = document.getElementById("syncIcon");
    if (syncText) syncText.textContent = "Sincronizando…";
    if (syncIcon) syncIcon.className = "animate-spin inline-block";
    showNotice("");

    const SYNC_UI_TIMEOUT_MS = 200_000;
    let timeoutId = 0;
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = window.setTimeout(() => reject(new Error("La sincronización tardó demasiado. Vuelve a intentarlo.")), SYNC_UI_TIMEOUT_MS);
    });
    void Promise.race([syncCoordinator.run(() => backend.syncNow()), timeout])
      .then(async (report) => {
        const isErr = report.message.toLowerCase().includes("incompleta") || report.message.toLowerCase().includes("error");
        showNotice(report.message, isErr);
        await refresh();
      })
      .catch((error: unknown) => {
        const msg = typeof error === "string" ? error : (error as { message?: string })?.message || "La sincronización no se completó.";
        showNotice(msg, true);
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        button.disabled = false;
          button.removeAttribute("aria-busy");
          if (syncText) syncText.textContent = "Sincronizar ahora";
          if (syncIcon) syncIcon.className = "";
      });
  });
  $("search").addEventListener("input", () => {
    query = ($("search") as HTMLInputElement).value;
    const clearBtn = document.getElementById("clearSearch");
    if (clearBtn) clearBtn.hidden = query.length === 0;
    paintLibrary();
  });
  const clearSearchBtn = document.getElementById("clearSearch");
  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      ($("search") as HTMLInputElement).value = "";
      query = "";
      clearSearchBtn.hidden = true;
      paintLibrary();
    });
  }
  const toggleAllBtn = document.getElementById("btnToggleAll");
  if (toggleAllBtn) {
    toggleAllBtn.addEventListener("click", () => {
      allExpanded = !allExpanded;
      collapsedState.clear();
      toggleAllBtn.textContent = allExpanded ? "Colapsar todo" : "Expandir todo";
      paintLibrary();
    });
  }
  document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      const value = button.dataset.filter;
      if (value === "all" || value === "Race" || value === "Qualy" || value === "Wet" || value === "Fav") {
        filter = value;
        setNav();
        paintLibrary();
      }
    });
  });
  const catPills = document.getElementById("userCategoryPills");
  if (catPills) {
    catPills.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn || !btn.dataset.catToggle) return;
      activeCatFilter = btn.dataset.catToggle;
      try {
        localStorage.setItem("mmt-active-cat-filter", activeCatFilter);
      } catch {}
      paintLibrary();
    });
  }
  const groupPills = document.getElementById("groupByPills");
  if (groupPills) {
    groupPills.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn || !btn.dataset.group) return;
      libraryGroupBy = btn.dataset.group as "car" | "track" | "week";
      try {
        localStorage.setItem("mmt-library-groupby", libraryGroupBy);
      } catch {}
      paintLibrary();
    });
  }
  const viewModePills = document.getElementById("viewModePills");
  if (viewModePills) {
    viewModePills.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest("button");
      if (!btn || !btn.dataset.viewMode) return;
      libraryViewMode = btn.dataset.viewMode as "groups" | "list" | "grid";
      try {
        localStorage.setItem("mmt-library-viewmode", libraryViewMode);
      } catch {}
      paintLibrary();
    });
  }
  const sortSelect = document.getElementById("librarySortSelect") as HTMLSelectElement | null;
  if (sortSelect) {
    sortSelect.addEventListener("change", () => {
      librarySort = sortSelect.value as "active_week" | "favorites" | "count" | "alpha";
      try {
        localStorage.setItem("mmt-library-sort", librarySort);
      } catch {}
      paintLibrary();
    });
  }
  const settingsCatToggles = document.getElementById("settingsCatToggles");
  if (settingsCatToggles) {
    settingsCatToggles.addEventListener("change", () => {
      const checkedBoxes = settingsCatToggles.querySelectorAll<HTMLInputElement>("input[data-settings-cat]:checked");
      userPreferences = Array.from(checkedBoxes).map((c) => c.dataset.settingsCat!);
      if (userPreferences.length === 0) {
        userPreferences = ["SPORTS CAR", "FORMULA CAR", "OVAL", "DIRT"];
      }
      try {
        localStorage.setItem("mmt-user-categories", JSON.stringify(userPreferences));
      } catch {}
      paintLibrary();
    });
  }
  const drop = $("dropZone");
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file) readStoFile(file);
  });
  $("pickSto").addEventListener("click", () => {
    if (inTauri()) {
      void backend.pickSto().then((staged) => {
        if (staged) paintStaged(staged);
      });
      return;
    }
    ($("stoInput") as HTMLInputElement).click();
  });
  $("stoInput").addEventListener("change", () => {
    const file = ($("stoInput") as HTMLInputElement).files?.[0];
    if (file) readStoFile(file);
  });
  $("notes").addEventListener("input", () => {
    const count = ($("notes") as HTMLTextAreaElement).value.length;
    $("notesCount").textContent = `${count} / 280`;
  });
  $("fuelForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const num = (id: string) => Number((document.getElementById(id) as HTMLInputElement).value);
    void loadExtra().then((m) => {
      $("fuelOut").textContent = m.fuelText(num("raceMin"), num("lapSec"), num("fuelLap"), num("tank"), num("fuelNow"));
    });
  });
  const refPackBtn = document.getElementById("refPack");
  const refResultEl = document.getElementById("refResult");
  if (refPackBtn && refResultEl) {
    refPackBtn.addEventListener("click", () => {
      refResultEl.textContent = "Paquete de demostración preparado en memoria. No se ha enviado: el endpoint no existe y el módulo sigue apagado por defecto.";
    });
  }
  $("uploadForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const carFolder = ($("carFolder") as HTMLInputElement).value.trim();
    const track = ($("track") as HTMLInputElement).value.trim();
    const kind = ($("kind") as HTMLSelectElement).value;
    const notes = ($("notes") as HTMLTextAreaElement).value;
    void backend
      .upload({ carFolder, track, kind, notes })
      .then((message) => {
        $("uploadForm").hidden = true;
        $("uploadDone").hidden = false;
        $("uploadDone").textContent = message;
        showNotice("");
      })
      .catch((error: unknown) => {
        showNotice(error instanceof Error ? error.message : "No se pudo enviar el setup.");
      });
  });
  for (const id of ["autoSync", "deleteRetired", "startWindows"] as const) {
    $(id).addEventListener("click", () => {
      const on = $(id).getAttribute("aria-pressed") === "true";
      press(id, !on);
      void persistSettings();
    });
  }
  $("interval").addEventListener("change", () => {
    void persistSettings();
  });
  $("pickFolder").addEventListener("click", () => {
    void backend.pickFolder().then((settings) => {
      if (settings && snapshot) {
        snapshot = { ...snapshot, settings, folderExists: true };
        paintSettings(snapshot);
      }
    }).catch((error: unknown) => showNotice(error instanceof Error ? error.message : "No se pudo cambiar la carpeta."));
  });
  $("detectFolder").addEventListener("click", () => {
    void backend.detectFolder().then((settings) => {
      if (snapshot) {
        snapshot = { ...snapshot, settings, folderExists: settings.setupsDir.length > 0 };
        paintSettings(snapshot);
      }
    }).catch((error: unknown) => showNotice(error instanceof Error ? error.message : "No pude detectar la carpeta."));
  });
  const showUpdateBanner = (ver: string, notes = "") => {
    const cleanVer = ver.replace(/^v/i, "");
    const banner = document.getElementById("updateBanner");
    const txt = document.getElementById("updateText");
    const notesDet = document.getElementById("updateNotesDetails");
    const notesBody = document.getElementById("updateNotesBody");
    if (txt) txt.textContent = `Nueva actualización v${cleanVer} disponible — Ver novedades · Actualizar a v${cleanVer}`;
    const updateBtn = document.getElementById("updateBtn");
    if (updateBtn) {
      (updateBtn as HTMLButtonElement).dataset.targetVersion = cleanVer;
      updateBtn.textContent = `Actualizar a v${cleanVer}`;
    }
    if (notes && notesDet && notesBody) {
      notesBody.textContent = notes;
      notesDet.hidden = false;
    }
    if (banner) banner.hidden = false;
  };

  const runUpdateCheck = async (manual: boolean) => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const ver = await invoke<string | null>("check_for_update");
      if (ver) {
        showUpdateBanner(ver);
        if (manual) showNotice(`Nueva versión disponible: v${ver.replace(/^v/i, "")}`);
        return;
      }
      if (manual) showNotice("Ya tienes la última versión de MMT Sync.");
    } catch {
      if (manual) showNotice("No se pudo comprobar actualizaciones ahora mismo.");
    }
  };

  const btnCheckUpdate = document.getElementById("btnCheckUpdate") as HTMLButtonElement | null;
  if (btnCheckUpdate) {
    btnCheckUpdate.addEventListener("click", () => {
      btnCheckUpdate.disabled = true;
      btnCheckUpdate.textContent = "Comprobando…";
      void runUpdateCheck(true).finally(() => {
        btnCheckUpdate.disabled = false;
        btnCheckUpdate.textContent = "Buscar actualizaciones";
      });
    });
  }
  window.setTimeout(() => void runUpdateCheck(false), 1800);
  $("logoutBtn").addEventListener("click", () => {
    void backend.logout().then(() => refresh());
  });
  $("quitBtn").addEventListener("click", () => {
    void backend.quit();
  });
  $("updateBtn").addEventListener("click", () => {
    const btn = $("updateBtn") as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = "Descargando…";
    const progWrap = document.getElementById("updateProgressWrap");
    if (progWrap) progWrap.hidden = false;
    void backend.installUpdate().catch((error: unknown) => {
      btn.disabled = false;
      btn.textContent = btn.dataset.targetVersion ? `Actualizar a v${btn.dataset.targetVersion}` : "Actualizar y Reiniciar";
      if (progWrap) progWrap.hidden = true;
      showNotice(error instanceof Error ? error.message : "No se pudo instalar la actualización.");
    });
  });
  let myCarsSearchTerm = "";

  const renderMyCarsList = () => {
    const container = document.getElementById("myCarsList");
    if (!container) return;

    const allItems = snapshot?.library ?? [];
    const carSetupCounts = new Map<string, number>();
    for (const item of allItems) {
      const key = (item.carFolder || item.car || "").toLowerCase().trim();
      carSetupCounts.set(key, (carSetupCounts.get(key) ?? 0) + 1);
    }

    const knownCarKeys = new Set<string>();
    for (const k of Object.keys(CAR_NAMES)) knownCarKeys.add(k.toLowerCase().trim());
    for (const item of allItems) {
      if (item.carFolder) knownCarKeys.add(item.carFolder.toLowerCase().trim());
      if (item.car) knownCarKeys.add(item.car.toLowerCase().trim());
    }

    const carList = Array.from(knownCarKeys).map((key) => {
      const name = formatCarName(key);
      const cat = classifyCar(key);
      const count = carSetupCounts.get(key) ?? 0;
      const isSelected = userMyCars.some((c) => c.toLowerCase().trim() === key);
      return { key, name, cat, count, isSelected };
    });

    carList.sort((a, b) => a.name.localeCompare(b.name));

    const filtered = carList.filter((c) => {
      if (!myCarsSearchTerm) return true;
      const term = myCarsSearchTerm.toLowerCase();
      return c.name.toLowerCase().includes(term) || c.key.toLowerCase().includes(term) || c.cat.toLowerCase().includes(term);
    });

    container.replaceChildren();

    const selectedCountEl = document.getElementById("myCarsSelectedCount");
    if (selectedCountEl) {
      selectedCountEl.textContent = `${userMyCars.length} coches activos en tu garaje`;
    }

    for (const car of filtered) {
      const card = document.createElement("label");
      card.className = car.isSelected
        ? "flex items-start gap-3 p-3 rounded-xl border border-r-accent bg-r-accent/10 cursor-pointer select-none transition"
        : "flex items-start gap-3 p-3 rounded-xl border border-r-line bg-r-bg hover:border-r-line-2 cursor-pointer select-none transition";

      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.className = "mt-0.5 w-4 h-4 rounded border-r-line text-r-accent focus:ring-r-accent";
      chk.checked = car.isSelected;
      chk.addEventListener("change", () => {
        if (chk.checked) {
          if (!userMyCars.includes(car.key)) userMyCars.push(car.key);
        } else {
          userMyCars = userMyCars.filter((k) => k !== car.key);
        }
        try {
          localStorage.setItem("mmt-user-my-cars", JSON.stringify(userMyCars));
        } catch {}
        renderMyCarsList();
        paintLibrary();
      });

      const info = document.createElement("div");
      info.className = "flex-1 min-w-0";

      const topRow = document.createElement("div");
      topRow.className = "flex items-center justify-between gap-2";

      const nameEl = document.createElement("div");
      nameEl.className = "text-xs font-bold text-r-text truncate";
      nameEl.textContent = car.name;

      const countPill = document.createElement("span");
      countPill.className = "font-mono text-[10px] text-r-muted shrink-0";
      countPill.textContent = car.count > 0 ? `${car.count} setups` : "";

      topRow.append(nameEl, countPill);

      const bottomRow = document.createElement("div");
      bottomRow.className = "flex items-center gap-1.5 mt-1";

      const catBadge = document.createElement("span");
      catBadge.className = "px-1.5 py-0.2 rounded bg-r-surface border border-r-line font-mono text-[9px] uppercase text-r-muted font-bold";
      catBadge.textContent = car.cat;

      const folderTag = document.createElement("span");
      folderTag.className = "font-mono text-[10px] text-r-muted/70 truncate";
      folderTag.textContent = car.key;

      bottomRow.append(catBadge, folderTag);
      info.append(topRow, bottomRow);

      card.append(chk, info);
      container.append(card);
    }
  };

  const openMyCarsModal = () => {
    const modal = document.getElementById("modalMyCars");
    if (!modal) return;
    myCarsSearchTerm = "";
    const searchInput = document.getElementById("myCarsSearch") as HTMLInputElement | null;
    if (searchInput) searchInput.value = "";
    renderMyCarsList();
    modal.hidden = false;
  };

  // Wire Garage Controls
  const btnGarageMy = document.getElementById("btnGarageMy");
  if (btnGarageMy) {
    btnGarageMy.addEventListener("click", () => {
      garageMode = "my";
      try { localStorage.setItem("mmt-garage-mode", "my"); } catch {}
      paintLibrary();
    });
  }

  const btnGarageAll = document.getElementById("btnGarageAll");
  if (btnGarageAll) {
    btnGarageAll.addEventListener("click", () => {
      garageMode = "all";
      try { localStorage.setItem("mmt-garage-mode", "all"); } catch {}
      paintLibrary();
    });
  }

  const btnOpenGarage = document.getElementById("btnOpenGarageModal");
  if (btnOpenGarage) {
    btnOpenGarage.addEventListener("click", () => {
      openMyCarsModal();
    });
  }

  const applyMyCarsBtn = document.getElementById("applyMyCarsBtn");
  if (applyMyCarsBtn) {
    applyMyCarsBtn.addEventListener("click", () => {
      const modal = document.getElementById("modalMyCars");
      if (modal) modal.hidden = true;
      paintLibrary();
    });
  }

  const myCarsSearch = document.getElementById("myCarsSearch") as HTMLInputElement | null;
  if (myCarsSearch) {
    myCarsSearch.addEventListener("input", () => {
      myCarsSearchTerm = myCarsSearch.value.trim();
      renderMyCarsList();
    });
  }

  const myCarsSelectGt3 = document.getElementById("myCarsSelectGt3");
  if (myCarsSelectGt3) {
    myCarsSelectGt3.addEventListener("click", () => {
      const gt3s = Object.keys(CAR_NAMES).filter((k) => k.includes("gt3") || CAR_NAMES[k]?.includes("GT3"));
      userMyCars = Array.from(new Set([...userMyCars, ...gt3s]));
      try { localStorage.setItem("mmt-user-my-cars", JSON.stringify(userMyCars)); } catch {}
      renderMyCarsList();
      paintLibrary();
    });
  }

  const myCarsSelectGtp = document.getElementById("myCarsSelectGtp");
  if (myCarsSelectGtp) {
    myCarsSelectGtp.addEventListener("click", () => {
      const gtps = Object.keys(CAR_NAMES).filter((k) => k.includes("gtp") || k.includes("lmdh") || CAR_NAMES[k]?.includes("GTP"));
      userMyCars = Array.from(new Set([...userMyCars, ...gtps]));
      try { localStorage.setItem("mmt-user-my-cars", JSON.stringify(userMyCars)); } catch {}
      renderMyCarsList();
      paintLibrary();
    });
  }

  const myCarsSelectFormula = document.getElementById("myCarsSelectFormula");
  if (myCarsSelectFormula) {
    myCarsSelectFormula.addEventListener("click", () => {
      const formulas = Object.keys(CAR_NAMES).filter((k) => classifyCar(k) === "FORMULA CAR");
      userMyCars = Array.from(new Set([...userMyCars, ...formulas]));
      try { localStorage.setItem("mmt-user-my-cars", JSON.stringify(userMyCars)); } catch {}
      renderMyCarsList();
      paintLibrary();
    });
  }

  const myCarsSelectAll = document.getElementById("myCarsSelectAll");
  if (myCarsSelectAll) {
    myCarsSelectAll.addEventListener("click", () => {
      const all = Object.keys(CAR_NAMES);
      userMyCars = [...all];
      try { localStorage.setItem("mmt-user-my-cars", JSON.stringify(userMyCars)); } catch {}
      renderMyCarsList();
      paintLibrary();
    });
  }

  const myCarsDeselectAll = document.getElementById("myCarsDeselectAll");
  if (myCarsDeselectAll) {
    myCarsDeselectAll.addEventListener("click", () => {
      userMyCars = [];
      try { localStorage.setItem("mmt-user-my-cars", JSON.stringify(userMyCars)); } catch {}
      renderMyCarsList();
      paintLibrary();
    });
  }

  // Wire Modals & Backdrop Dismissal
  const bindModalDismiss = (modalId: string, closeBtnId: string) => {
    const modal = document.getElementById(modalId);
    const btn = document.getElementById(closeBtnId);
    if (btn && modal) {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        modal.hidden = true;
      });
    }
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.hidden = true;
      });
    }
  };

  bindModalDismiss("modalSetupPreview", "closePreviewBtn");
  bindModalDismiss("modalSetupPreview", "previewCloseFooterBtn");
  bindModalDismiss("modalSetupCompare", "closeCompareBtn");
  bindModalDismiss("modalMyCars", "closeMyCarsBtn");

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    for (const id of ["modalSetupPreview", "modalSetupCompare", "modalMyCars"]) {
      const modal = document.getElementById(id);
      if (modal && !modal.hidden) modal.hidden = true;
    }
  });

  $("previewCopyBtn").addEventListener("click", async () => {
    if (!currentPreviewItem) return;
    try {
      await navigator.clipboard.writeText(currentPreviewItem.filename);
      $("previewCopyBtn").textContent = "Copiado";
      setTimeout(() => ($("previewCopyBtn").textContent = "Copiar"), 1500);
    } catch {}
  });

  $("previewCompareBtn").addEventListener("click", () => {
    if (currentPreviewItem) openSetupCompare(currentPreviewItem);
  });

  $("previewFavToggle").addEventListener("click", () => {
    if (!currentPreviewItem || !snapshot) return;
    const row = currentPreviewItem;
    const favs = snapshot.settings.favourites;
    if (favs.includes(row.id)) {
      snapshot.settings.favourites = favs.filter((id) => id !== row.id);
    } else {
      snapshot.settings.favourites = [...favs, row.id];
    }
    void persistSettings().then(() => {
      paintLibrary();
      openSetupPreview(row);
    });
  });

  backend.onRefresh(() => {
    void refresh();
  });
  backend.onStaged((file) => paintStaged(file));
  backend.onNotice((message) => showNotice(message));
  backend.onUpdate((version) => {
    $("updateBar").hidden = false;
    const cleanVer = String(version || "").replace(/^v/i, "");
    $("updateText").textContent = `Nueva versión disponible: v${cleanVer}`;
    const updateBtn = document.getElementById("updateBtn") as HTMLButtonElement | null;
    if (updateBtn && cleanVer) {
      updateBtn.dataset.targetVersion = cleanVer;
      updateBtn.textContent = `Actualizar a v${cleanVer}`;
    }
  });
  if (inTauri() && !isHudOverlayWindow()) {
    void import("@tauri-apps/api/event")
      .then(async ({ listen }) => {
        await listen<string>("mmt-update-notes", (ev) => {
          const notes = (ev.payload || "").trim();
          const details = document.getElementById("updateNotesDetails");
          const body = document.getElementById("updateNotesBody");
          if (details && body && notes) {
            body.textContent = notes;
            details.hidden = false;
          }
        });
        await listen<number>("mmt-update-progress", (ev) => {
          const pct = Math.max(0, Math.min(100, Number(ev.payload || 0)));
          const wrap = document.getElementById("updateProgressWrap");
          const bar = document.getElementById("updateProgressBar");
          const txt = document.getElementById("updateProgressPct");
          if (wrap) wrap.hidden = false;
          if (bar) bar.style.width = `${pct}%`;
          if (txt) txt.textContent = `${pct}%`;
        });
        await listen<any>("mmt-race-finished", async (ev) => {
          const f = ev.payload || {};
          const pMod = await loadPerf();
          const best = Number(f.lapBestLapTime || f.lapLastLapTime || 0);
          const avg = Number(f.lapLastLapTime || best || 0);
          const cons = avg > 0 && best > 0 ? Math.max(0, Math.min(100, 100 - (Math.abs(avg - best) * 0.5 / avg) * 100)) : 98.0;
          await pMod.showPostRaceRecapModal({
            subSessionId: Number(f.sessionNum || Date.now()),
            fecha: new Date().toISOString().slice(0, 10),
            circuito: String(f.trackDisplayName || "iRacing Circuit"),
            coche: String(f.carScreenName || "GT3"),
            tipoSesion: "Race",
            posSalida: Number(f.playerCarPosition || 1),
            posFinal: Number(f.playerCarPosition || 1),
            incidentes: Number(f.playerCarMyIncidentCount || 0),
            deltaIRating: 0,
            mejorVuelta: best,
            vueltaMedia: avg,
            consistenciaPct: Math.round(cons * 10) / 10,
            vueltasValidas: Math.max(1, Number(f.lap || 1)),
          });
        });
      })
      .catch(() => {});
  }
  document.getElementById("perfRefreshBtn")?.addEventListener("click", () => {
    void loadPerf().then((m) => m.mountPerformanceDashboard());
  });
  document.getElementById("openHotlapStudioBtn")?.addEventListener("click", () => {
    const videosDir = ((snapshot?.settings as unknown as { videosDir?: string })?.videosDir) || "";
    void Promise.all([loadHotlap(), loadExtra()]).then(([hotlap, extra]) => {
      const ctx = extra.getHotlapStudioContext();
      return hotlap.mountHotlapStudio({
        car: ctx.car,
        track: ctx.track,
        season: ctx.season,
        myBestLapStr: ctx.myBestLapStr,
        myBestLapSec: ctx.myBestLapSec,
        coachSummary: ctx.coachSummary,
        videosDir,
      });
    });
  });
  document.getElementById("pickVideosDirBtn")?.addEventListener("click", () => {
    if (!inTauri()) return;
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke<Settings | null>("pick_videos_folder"))
      .then((saved) => {
        if (saved && snapshot) {
          snapshot.settings = saved;
          const el = document.getElementById("videosDirPath");
          if (el) el.textContent = (saved as unknown as { videosDir?: string }).videosDir || "Sin carpeta configurada";
        }
      })
      .catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    document.documentElement.classList.toggle("mmt-perf-paused", document.hidden);
  });
  backend.onLive((sample) => updateLiveStatus(sample));
  if (backend.onIracingStatus) {
    backend.onIracingStatus((status) => applyIracingStatus(status));
  }
  void backend.checkIracing().then((status) => applyIracingStatus(status)).catch(() => {});
}

async function boot(): Promise<void> {
  initLightPerf();
  startOverlayDemand();
  const isOverlayMode = isHudOverlayWindow();
  if (!isOverlayMode) {
    initLegalTerms(() => {
      const guideScheduled = initWelcomeGuide({ onDone: () => maybeSuggestLightPerf() });
      if (!guideScheduled) maybeSuggestLightPerf();
    });
    const applyAppVersion = (version: string) => {
      const label = version.startsWith("v") ? version : `v${version}`;
      for (const el of document.querySelectorAll<HTMLElement>("[data-app-version]")) el.textContent = label;
    };
    applyAppVersion(__APP_VERSION__);
    if (inTauri()) {
      void import("@tauri-apps/api/app")
        .then(({ getVersion }) => getVersion())
        .then((version) => applyAppVersion(version))
        .catch(() => applyAppVersion(__APP_VERSION__));
    }
  }
  if (isOverlayMode) {
    document.documentElement.classList.add("overlay-mode");
    document.body.classList.remove("bg-r-bg");
    document.body.classList.add("bg-transparent");
    const mainWrap = document.getElementById("mainAppWrapper");
    if (mainWrap) mainWrap.hidden = true;
    const floatHost = document.getElementById("floatingOverlayHost");
    if (floatHost) floatHost.hidden = false;

    try {
      const m = await loadExtra();
      try {
        m.paintOverlays();
      } catch (err) {
        console.warn("paintOverlays fallback:", err);
      }
      try {
        m.initFloatingOverlayControls(() => {
          void backend.toggleOverlay(false);
        });
      } catch (err) {
        console.warn("initFloatingOverlayControls fallback:", err);
      }
    } catch (err) {
      console.warn("loadExtra overlay fallback:", err);
    } finally {
      markFloatMountReady();
    }

    try {
      backend.onLive((sample) => updateLiveStatus(sample));
      if (backend.onIracingStatus) {
        backend.onIracingStatus((status) => applyIracingStatus(status));
      }
      void backend.checkIracing().then((status) => applyIracingStatus(status)).catch(() => {});
    } catch (err) {
      console.warn("overlay live subscription fallback:", err);
    }
    return;
  }

  // t343: Auto-colocar from the main window → overlay window (or on its next open).
  document.getElementById("btnTopAutoPlace")?.addEventListener("click", () => {
    try {
      localStorage.setItem("mmt_auto_place_pending", "1");
    } catch {
      // storage blocked: the event below still reaches an open overlay
    }
    void import("@tauri-apps/api/event")
      .then(({ emitTo }) => emitTo("overlay", "mmt-auto-place"))
      .catch(() => {});
  });

  applyTheme(theme());
  bind();
  const localeSelect = document.getElementById("appLocaleSelect") as HTMLSelectElement | null;
  if (localeSelect) {
    localeSelect.value = I18nManager.getInstance().getLocale() === "custom" ? "es" : I18nManager.getInstance().getLocale();
    localeSelect.addEventListener("change", () => {
      const next = localeSelect.value;
      if (next === "es" || next === "ca" || next === "en" || next === "fr" || next === "pt" || next === "it" || next === "de") {
        I18nManager.getInstance().setLocale(next);
        I18nManager.getInstance().updateDomTranslations();
      }
    });
    I18nManager.getInstance().updateDomTranslations();
  }
  initTelemetrySessionView();
  if (screen === "upload") {
    ($("carFolder") as HTMLInputElement).value = "ferrari296gt3";
    ($("track") as HTMLInputElement).value = "Spa-Francorchamps";
    ($("kind") as HTMLSelectElement).value = "Race";
    ($("notes") as HTMLTextAreaElement).value = "Presiones para 20 °C. Revisar el rake.";
    $("notesCount").textContent = `${($("notes") as HTMLTextAreaElement).value.length} / 280`;
  }
  // Zero-blocking startup: paint UI immediately and hydrate snapshot/iRacing status after first paint
  setTimeout(() => {
    void refresh()
      .then(() => {
        if (!snapshot?.pilot && screen === "login") {
          $("userCode").textContent = "MMT-7K2Q";
          $("loginStart").hidden = true;
          $("loginPending").hidden = false;
          $("mockApprove").hidden = true;
        }
        if (snapshot?.pilot && (screen === "upload" || screen === "settings" || screen === "library" || screen === "week" || screen === "analysis" || screen === "reference" || screen === "strategy" || screen === "overlays" || screen === "team" || screen === "config")) {
          showView(screen);
        }
      })
      .catch((err: unknown) => {
        console.error("Error al cargar estado inicial:", err);
        showNotice(err instanceof Error ? err.message : "Error al iniciar conexión. Cargando datos locales.");
      });
  }, 0);
}

import { initStudioControls } from "./studio-controls";
import { initSetupFeedback } from "./setup-feedback";
import { initModalGuard } from "./modal-guard";

void boot().then(() => {
  initStudioControls();
  initSetupFeedback();
  initModalGuard();
}).catch((error: unknown) => {
  showNotice(error instanceof Error ? error.message : "MMT Sync no pudo arrancar.");
});


