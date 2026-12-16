import {
  CAR_CATEGORY_ORDER,
  CAR_PROFILES,
  DRIVER_PROFILES,
  SKIN_PRESETS,
  cloneZones,
  createInitialDesign,
  getCarById,
  getDriverById,
} from "./catalog";
import { SKINS_KITS_MANIFEST_URL, edgeAssetUrl } from "./assets-config";
import { applyOfficialKitFallbacks, isSameOriginKitFallbackUrl } from "./official-kit-fallbacks";
import { decodeTgaToImageData } from "./tga-codec";
import {
  renderPatternThumbnail,
  renderSkinToCanvas,
  renderSpecMapToCanvas,
  sampleSurroundingPaintColor,
  setImportedBaseSkin,
  setKitCarMandatoryCanvas,
  type ReservedGuideBox,
} from "./compositor";
import { renderShowroomCarView, type ShowroomAngle } from "./car-showroom-view";
import { BRAND_DECALS, SERIES_DECALS, TEAM_DECALS, type LibraryDecalItem } from "./decals-library";
import {
  clearAllLocalSkinsData,
  readFileAsSafeDataUrl,
  validateUploadFile,
} from "./file-security";
import {
  PATTERNS_116_CATALOG,
  cloneOrMutatePatternRecipe,
  computePatternPopularityScore,
  computePatternQualityScore,
  loadPatternFeedbackState,
  renderPattern116Thumbnail,
  savePatternFeedbackState,
  type Pattern116Category,
  type PatternFeedbackState,
  type PatternRecipe116,
  type PatternSortMode,
} from "./patterns-110-catalog";
import { scanLocalSkinFiles } from "./local-pattern-analyzer";
import {
  auditIracingPaintFolder,
  calibrateUvAndAeroFromHistory,
  loadAllMegavaultItems,
  scanMegavaultFiles,
  upsertMegavaultItem,
  type MegavaultDesignItem,
} from "./megavault-idb";
import {
  generateFreeformRecipeFromPrompt,
  type FreeformVectorRecipe,
} from "./vector-ai-engine";
import {
  IRACING_SPONSORS_40,
  deleteSponsorLogoFromIdb,
  loadAllSponsorLogosFromIdb,
  saveSponsorLogoToIdb,
  type IracingSponsor40Item,
  type SponsorSeriesOrigin,
} from "../../data/iracing-sponsors-40";
import {
  MMT_TEAM_PRESETS,
  QUICK_SLOT_ASSETS,
  SLOT_DECAL_PREFIX,
  TEAM_SLOT_META,
  TEAM_SLOT_ORDER,
  buildCategoryAwareTeamSlots,
  buildDecalsForSlot,
  deleteFleetPreset,
  extractCurrentSlotsFromDecals,
  getSlotAssetById,
  loadSavedFleetPresets,
  makeSlotDecalId,
  resolveTeamLayoutForCar,
  saveFleetPreset,
  type MmtBrandStyle,
  type PortableTeamPreset,
  type SlotAssignment,
  type TeamSlotId,
} from "./team-presets";
import { buildChampionshipKitLayers, getCarSeriesProfile } from "./series-kits";
import {
  collectFilesFromDirectoryHandle,
  getLocalKitForCar,
  getLocalKitsSummary,
  indexLocalFolderFiles,
  loadLocalKitsDirHandle,
  normalizeCarSlug,
  saveLocalKitsDirHandle,
  saveManualKitLayerForCar,
  type LocalKitLayerKey,
} from "./local-kits-idb";
import {
  DEFAULT_PBR_STUDIO_FX,
  loadCarAoMapFromIdb,
  saveCarAoMapToIdb,
  type PbrMicroTexture,
} from "./pbr-studio-fx";
import { DEFAULT_STAMPS } from "./stamps-library";
import {
  exportDirectToIracingFolder,
  exportIracingZipBundle,
  exportPresetJson,
  exportSingleCustomNumberTga,
  exportSingleDiffusePng,
  exportSingleDiffuseTga,
  exportSingleSpecPng,
  exportSingleSpecTga,
  sanitizeCustomerId,
} from "./exporter";
import { buildDefaultPhotoGuide, contrastRatio } from "./photo-guide";
import {
  buildShareableDesignUrl,
  computeStateFingerprint,
  decodeDesignFromHash,
  downloadMmtSkinProject,
  loadAutosaveSlots,
  parseMmtSkinProject,
  recordAutosaveSlot,
} from "./project-share";
import { getRealLiveriesForCar, type RealLiveryPreset } from "./real-liveries";
import { MODEL_VER, WebGLPreviewEngine, hasVerifiedOwn3dModel, mapCategoryStringToBody, type LightingPreset, type UvMappingMode } from "./preview-3d";
import {
  deleteCarModel,
  invalidateModelCacheIfVersionChanged,
  loadCarModel,
  saveCarModel,
} from "../model-store";
import { getLocalUvMap } from "./uv-maps-loader";
import { analyzeTemplateZones, loadTemplateFile, type LoadedTemplate } from "./template-analyzer";
import { getArchetypeZones, lazyLoadCarUv, saveLocalCalibration } from "./uv-archetypes";
import carsIndexData from "../../data/cars-index.json";
import {
  SkinsApiError,
  clearVaultSession,
  fetchWorkerAiAssist,
  fetchWorkerCars,
  fetchWorkerUvMap,
  getCachedVaultUserLabel,
  getVaultToken,
  loginWithVaultCredentials,
  mapWorkerPhotoGuideToShots,
  mapWorkerUvToZones,
  setVaultToken,
  type WorkerUvResponse,
} from "./vault-client";
import type {
  DecalLayer,
  FinishType,
  NumberPlateMode,
  PatternStyle,
  PhotoGuideShot,
  ResolutionMode,
  SkinDesignState,
  SurfaceTexture,
  ZoneKey,
} from "./types";

const STATE_STORAGE_KEY = "mmt-skins-active-design-v2";
const LIBRARY_STORAGE_KEY = "mmt-skins-saved-presets-v1";
const LEGACY_STATE_KEYS = [
  STATE_STORAGE_KEY,
  "mmt-skins-active-design-v1",
  "mmt-skins-active-design",
  "mmt_skins_active_design",
];

function resolveLocalKnownLogoUrl(idOrUrl: string): string | null {
  const s = String(idOrUrl || "").toLowerCase();
  if (!s) return null;
  const findLib = (id: string) =>
    [...SERIES_DECALS, ...BRAND_DECALS, ...TEAM_DECALS].find((item) => item.id === id)?.src || null;
  if (/imsa[-_]?gtp/.test(s)) return findLib("ser-imsa-gtp");
  if (/imsa[-_]?gtd[-_]?pro/.test(s)) return findLib("ser-imsa-gtd-pro");
  if (/imsa[-_]?gtd/.test(s)) return findLib("ser-imsa-gtd");
  if (/imsa[-_]?(emerald|dark)/.test(s)) return findLib("ser-imsa-emerald");
  if (/imsa/.test(s)) return findLib("ser-imsa");
  if (/temerario/.test(s)) return findLib("brand-lamborghini-temerario");
  if (/brand-lamborghini|logo-lambo/.test(s)) return findLib("brand-lamborghini");
  if (/brand-chevrolet|corvette.*gt3|logo-chevy/.test(s)) return findLib("brand-chevrolet");
  if (/etoro/.test(s)) return findLib("mmt-etoro-clean");
  if (/atm[-_]?software|atm[-_]?labs/.test(s)) return findLib("mmt-atm-software-labs");
  return null;
}

type ViewMode = "showroom" | "uv" | "3d" | "spec";
type RightTab = "design" | "decals" | "finish" | "team" | "export" | "gemini";

function byId<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function finishDefaults(finish: FinishType): { metallic: number; roughness: number; clearcoat: number; carbonAccent: boolean } {
  switch (finish) {
    case "gloss":
      return { metallic: 12, roughness: 14, clearcoat: 92, carbonAccent: false };
    case "satin":
      return { metallic: 26, roughness: 36, clearcoat: 70, carbonAccent: false };
    case "matte":
      return { metallic: 8, roughness: 82, clearcoat: 15, carbonAccent: false };
    case "metallic":
      return { metallic: 74, roughness: 24, clearcoat: 88, carbonAccent: false };
    case "chrome":
      return { metallic: 96, roughness: 10, clearcoat: 98, carbonAccent: false };
    case "carbon":
      return { metallic: 42, roughness: 48, clearcoat: 55, carbonAccent: true };
  }
}

export function initSkinsStudio(): void {
  const root = byId<HTMLElement>("mmtSkinsStudio");
  if (!root) return;

  let state: SkinDesignState = loadActiveDesign();
  const customUploaded3dSlugs = new Set<string>();
  const carHas3dAvailable = (carSlug: string): boolean =>
    hasVerifiedOwn3dModel(carSlug) || customUploaded3dSlugs.has(carSlug);
  let viewMode: ViewMode = "uv";
  let showroomAngle: ShowroomAngle = "side";
  let rightTab: RightTab = "design";
  let loadedTemplate: LoadedTemplate | null = null;
  let workerWireframeCanvas: HTMLCanvasElement | null = null;
  let kitWireframeCanvas: HTMLCanvasElement | null = null;
  let kitWireframeSlug = "";
  let workerSponsorBlocks: Array<{ id: string; cx: number; cy: number; nw: number; nh: number }> = [];
  let workerRestrictedPlates: ReservedGuideBox[] = [];
  let workerSeriesSlots: ReservedGuideBox[] = [];
  let workerCarsCatalog: Array<{ car_slug: string; name: string; brand: string; category?: string; iracing_folder: string; uv_status: string }> = [];
  let showTemplateOverlay = true;
  let templateOpacity = 0.96;
  let showZonesOverlay = true;
  let showNumberZonesOverlay = true;
  let selectedZone: ZoneKey | null = "hood";
  let selectedDecalId: string | null = state.decals[0]?.id ?? null;
  let customPhotoShots: PhotoGuideShot[] | null = null;
  const GUEST_MODE_KEY = "mmt_skins_guest_mode";
  let vaultAuthenticated = false;
  let guestSessionActive = false;
  let landingShowcaseEngine: WebGLPreviewEngine | null = null;
  let landingShowcaseRenderSeq = 0;
  let activeLandingShowcaseIdx = 0;
  let startLanding3dShowcaseFn: (() => void) | null = null;

  function isGuestModeStored(): boolean {
    try {
      return localStorage.getItem(GUEST_MODE_KEY) === "1";
    } catch {
      return false;
    }
  }

  function disposeLanding3dShowcase(): void {
    landingShowcaseRenderSeq += 1;
    if (landingShowcaseEngine) {
      try {
        landingShowcaseEngine.dispose();
      } catch {
        // Ignore cleanup errors
      }
      landingShowcaseEngine = null;
    }
  }

  const authGate = byId<HTMLElement>("skAuthGate");
  const authErrorBox = byId<HTMLElement>("skAuthError");
  const authTokenInput = byId<HTMLInputElement>("skAuthTokenInput");
  const studioShell = byId<HTMLElement>("skStudioShell");

  function lockStudio(reason: string): void {
    vaultAuthenticated = false;
    guestSessionActive = false;
    authGate?.classList.remove("sk-hidden");
    studioShell?.classList.add("sk-hidden");
    if (authErrorBox) authErrorBox.textContent = reason;
    startLanding3dShowcaseFn?.();
  }

  function unlockStudio(asGuest = false): void {
    disposeLanding3dShowcase();
    vaultAuthenticated = true;
    guestSessionActive = asGuest;
    authGate?.classList.add("sk-hidden");
    studioShell?.classList.remove("sk-hidden");
    const tk = asGuest ? "" : getVaultToken();
    if (tk) setVaultToken(tk);
    const pill = byId<HTMLElement>("skSessionUserPill");
    const userLabel = asGuest ? "" : getCachedVaultUserLabel();
    if (pill) {
      pill.textContent = asGuest ? "Modo Local" : userLabel ? `${userLabel} ✓` : "Piloto MMT ✓";
      pill.title = asGuest
        ? "Sesión local sin cuenta (todos tus diseños se guardan en tu navegador)"
        : "Sesión sincronizada con muntru.me";
    }
    if (Object.keys(officialKits).length === 0) {
      void fetchOfficialKitsAuthenticated();
    }
  }

  function renderSvgStringToCanvas(svgMarkup: string): Promise<HTMLCanvasElement | null> {
    if (!svgMarkup || !svgMarkup.trim().startsWith("<svg")) return Promise.resolve(null);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = 1024;
        c.height = 1024;
        const ctx = c.getContext("2d");
        if (ctx) ctx.drawImage(img, 0, 0, 1024, 1024);
        resolve(c);
      };
      img.onerror = () => resolve(null);
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
    });
  }

  const CURATED_MODERN_ROSTER: Array<{
    car_slug: string;
    name: string;
    brand: string;
    category: string;
    iracing_folder: string;
    uv_status: string;
  }> = [
    // GT3 Actuales iRacing (12)
    { car_slug: "porsche992rgt3", name: "Porsche 911 GT3 R (992)", brand: "Porsche", category: "GT3", iracing_folder: "porsche992rgt3", uv_status: "extracted" },
    { car_slug: "ferrari296gt3", name: "Ferrari 296 GT3", brand: "Ferrari", category: "GT3", iracing_folder: "ferrari296gt3", uv_status: "extracted" },
    { car_slug: "bmwm4gt3", name: "BMW M4 GT3 EVO", brand: "BMW", category: "GT3", iracing_folder: "bmwm4gt3", uv_status: "extracted" },
    { car_slug: "mercedesamgevogt3", name: "Mercedes-AMG GT3 2020", brand: "Mercedes-AMG", category: "GT3", iracing_folder: "mercedesamgevogt3", uv_status: "extracted" },
    { car_slug: "lamborghinitemerariogt3", name: "Lamborghini Temerario GT3", brand: "Lamborghini", category: "GT3", iracing_folder: "lamborghinitemerariogt3", uv_status: "extracted" },
    { car_slug: "lamborghinievogt3", name: "Lamborghini Huracán GT3 EVO", brand: "Lamborghini", category: "GT3", iracing_folder: "lamborghinievogt3", uv_status: "extracted" },
    { car_slug: "mclaren720sgt3", name: "McLaren 720S GT3 EVO", brand: "McLaren", category: "GT3", iracing_folder: "mclaren720sgt3", uv_status: "extracted" },
    { car_slug: "fordmustanggt3", name: "Ford Mustang GT3", brand: "Ford", category: "GT3", iracing_folder: "fordmustanggt3", uv_status: "extracted" },
    { car_slug: "chevyvettez06rgt3", name: "Chevrolet Corvette Z06 GT3.R", brand: "Chevrolet", category: "GT3", iracing_folder: "chevyvettez06rgt3", uv_status: "extracted" },
    { car_slug: "audir8lmsevo2gt3", name: "Audi R8 LMS EVO II GT3", brand: "Audi", category: "GT3", iracing_folder: "audir8lmsevo2gt3", uv_status: "extracted" },
    { car_slug: "amvantageevogt3", name: "Aston Martin Vantage GT3 EVO", brand: "Aston Martin", category: "GT3", iracing_folder: "amvantageevogt3", uv_status: "extracted" },
    { car_slug: "acuransxevo22gt3", name: "Acura NSX GT3 EVO 22", brand: "Acura", category: "GT3", iracing_folder: "acuransxevo22gt3", uv_status: "extracted" },
    // GTP / Hypercar Actuales iRacing (6)
    { car_slug: "porsche963gtp", name: "Porsche 963 GTP", brand: "Porsche", category: "GTP / Hypercar", iracing_folder: "porsche963gtp", uv_status: "extracted" },
    { car_slug: "ferrari499p", name: "Ferrari 499P", brand: "Ferrari", category: "GTP / Hypercar", iracing_folder: "ferrari499p", uv_status: "extracted" },
    { car_slug: "bmwlmdh", name: "BMW M Hybrid V8", brand: "BMW", category: "GTP / Hypercar", iracing_folder: "bmwlmdh", uv_status: "extracted" },
    { car_slug: "cadillacvseriesrgtp", name: "Cadillac V-Series.R GTP", brand: "Cadillac", category: "GTP / Hypercar", iracing_folder: "cadillacvseriesrgtp", uv_status: "extracted" },
    { car_slug: "acuraarx06gtp", name: "Acura ARX-06 GTP", brand: "Acura", category: "GTP / Hypercar", iracing_folder: "acuraarx06gtp", uv_status: "extracted" },
    { car_slug: "amvalkyriegtp", name: "Aston Martin Valkyrie GTP", brand: "Aston Martin", category: "GTP / Hypercar", iracing_folder: "amvalkyriegtp", uv_status: "extracted" },
    // LMP2 / LMP3 (2)
    { car_slug: "dallarap217", name: "Dallara P217 LMP2", brand: "Dallara", category: "LMP2 / LMP3", iracing_folder: "dallarap217", uv_status: "extracted" },
    { car_slug: "ligierjsp320", name: "Ligier JS P320 LMP3", brand: "Ligier", category: "LMP2 / LMP3", iracing_folder: "ligierjsp320", uv_status: "extracted" },
    // GT4 & Cup Actuales (8)
    { car_slug: "porsche992cup", name: "Porsche 911 GT3 Cup (992)", brand: "Porsche", category: "GT4 & Cup", iracing_folder: "porsche992cup", uv_status: "extracted" },
    { car_slug: "ferrari296challenge", name: "Ferrari 296 Challenge", brand: "Ferrari", category: "GT4 & Cup", iracing_folder: "ferrari296challenge", uv_status: "extracted" },
    { car_slug: "bmwm4g82gt4", name: "BMW M4 G82 GT4 EVO", brand: "BMW", category: "GT4 & Cup", iracing_folder: "bmwm4g82gt4", uv_status: "extracted" },
    { car_slug: "porsche718gt4", name: "Porsche 718 Cayman GT4", brand: "Porsche", category: "GT4 & Cup", iracing_folder: "porsche718gt4", uv_status: "extracted" },
    { car_slug: "mercedesamggt4", name: "Mercedes-AMG GT4", brand: "Mercedes-AMG", category: "GT4 & Cup", iracing_folder: "mercedesamggt4", uv_status: "extracted" },
    { car_slug: "amvantagegt4", name: "Aston Martin Vantage GT4", brand: "Aston Martin", category: "GT4 & Cup", iracing_folder: "amvantagegt4", uv_status: "extracted" },
    { car_slug: "mclaren570sgt4", name: "McLaren 570S GT4", brand: "McLaren", category: "GT4 & Cup", iracing_folder: "mclaren570sgt4", uv_status: "extracted" },
    { car_slug: "fordmustanggt4", name: "Ford Mustang GT4", brand: "Ford", category: "GT4 & Cup", iracing_folder: "fordmustanggt4", uv_status: "extracted" },
    // Fórmula Actuales (6)
    { car_slug: "formulair04", name: "FIA F4 (iR-04)", brand: "FIA", category: "Fórmula", iracing_folder: "formulair04", uv_status: "extracted" },
    { car_slug: "superformulalights324", name: "Super Formula Lights 324", brand: "Dallara", category: "Fórmula", iracing_folder: "superformulalights324", uv_status: "extracted" },
    { car_slug: "superformulasf23", name: "Super Formula SF23", brand: "Dallara", category: "Fórmula", iracing_folder: "superformulasf23", uv_status: "extracted" },
    { car_slug: "dallaraf3", name: "Dallara F3", brand: "Dallara", category: "Fórmula", iracing_folder: "dallaraf3", uv_status: "extracted" },
    { car_slug: "raygr22", name: "Ray FF1600", brand: "Ray", category: "Fórmula", iracing_folder: "raygr22", uv_status: "extracted" },
    { car_slug: "formulavee", name: "Formula Vee", brand: "Formula Vee", category: "Fórmula", iracing_folder: "formulavee", uv_status: "extracted" },
    // TCR & Producción Actuales (6)
    { car_slug: "mx5", name: "Global Mazda MX-5 Cup", brand: "Mazda", category: "TCR & Producción", iracing_folder: "mx5", uv_status: "extracted" },
    { car_slug: "toyotagr86", name: "Toyota GR86", brand: "Toyota", category: "TCR & Producción", iracing_folder: "toyotagr86", uv_status: "extracted" },
    { car_slug: "bmwm2g87", name: "BMW M2 CS Racing (G87)", brand: "BMW", category: "TCR & Producción", iracing_folder: "bmwm2g87", uv_status: "extracted" },
    { car_slug: "hyundaielantrantc", name: "Hyundai Elantra N TCR", brand: "Hyundai", category: "TCR & Producción", iracing_folder: "hyundaielantrantc", uv_status: "extracted" },
    { car_slug: "audirs3lmsgen2", name: "Audi RS 3 LMS Gen 2 TCR", brand: "Audi", category: "TCR & Producción", iracing_folder: "audirs3lmsgen2", uv_status: "extracted" },
    { car_slug: "hondacivictyper", name: "Honda Civic Type R TCR", brand: "Honda", category: "TCR & Producción", iracing_folder: "hondacivictyper", uv_status: "extracted" },
  ];

  function populateCarSelectorFromWorker(): void {
    const sel = byId<HTMLSelectElement>("skCarSelect");
    if (!sel) return;
    const order = [
      "GT3",
      "GTP / Hypercar",
      "LMP2 / LMP3",
      "GT4 & Cup",
      "Fórmula",
      "TCR & Producción",
      "NASCAR / Oval",
      "Piloto (Casco y Mono)",
    ];
    const searchQ = (byId<HTMLInputElement>("skCarSearch")?.value || "").trim().toLowerCase();
    const mergedMap = new Map<
      string,
      { car_slug: string; name: string; brand: string; category: string; iracing_folder: string; uv_status: string }
    >();
    // Always start with the clean, zero-duplicate curated roster of the 39 current most-used iRacing cars
    for (const c of CURATED_MODERN_ROSTER) {
      mergedMap.set(c.car_slug, c);
    }
    // Only include legacy/extra cars from cars-index/worker when the user actively searches for them
    if (searchQ.length >= 2) {
      for (const c of (carsIndexData?.cars || []) as Array<{
        car_slug: string;
        name: string;
        brand?: string;
        category?: string;
        uv_status?: string;
      }>) {
        if (!mergedMap.has(c.car_slug)) {
          mergedMap.set(c.car_slug, {
            car_slug: c.car_slug,
            name: c.name,
            brand: c.brand || "iRacing",
            category: c.category || "TCR & Producción",
            iracing_folder: c.car_slug,
            uv_status: c.uv_status || "archetype",
          });
        }
      }
      for (const w of workerCarsCatalog) {
        if (!mergedMap.has(w.car_slug)) {
          mergedMap.set(w.car_slug, {
            ...w,
            category: w.category || "TCR & Producción",
          });
        }
      }
    }
    const items = Array.from(mergedMap.values()).filter((item) => {
      if (!searchQ) return true;
      return `${item.name} ${item.car_slug} ${item.brand} ${item.category}`.toLowerCase().includes(searchQ);
    });

    const groups = new Map<string, typeof items>();
    for (const item of items) {
      const cat =
        item.car_slug === "helmet" || item.car_slug === "suit"
          ? "Piloto (Casco y Mono)"
          : item.category || "TCR / Turismo / Dirt";
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat)!.push(item);
    }

    const orderedCats = [...order.filter((c) => groups.has(c)), ...Array.from(groups.keys()).filter((c) => !order.includes(c))];
    sel.innerHTML = orderedCats
      .map((cat) => {
        const list = (groups.get(cat) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
        const opts = list
          .map((c) => {
            const has3d = carHas3dAvailable(c.car_slug);
            const label = has3d
              ? `${c.name} · 3D HD`
              : `🔒 ${c.name} · Solo UV 2D`;
            return `<option value="${escapeHtml(c.car_slug)}">${escapeHtml(label)}</option>`;
          })
          .join("");
        return `<optgroup label="${escapeHtml(cat)} (${list.length})">${opts}</optgroup>`;
      })
      .join("");
    if (state.carId && Array.from(sel.options).some((o) => o.value === state.carId)) {
      sel.value = state.carId;
    }
    if (items.some((i) => i.car_slug === state.carId)) {
      sel.value = state.carId;
    }
  }

  function applyUvResponseToState(carSlug: string, uv: WorkerUvResponse): void {
    const car = getCarById(carSlug);
    state.zones = mapWorkerUvToZones(uv, car.defaultZones);
    const rawZones = uv.zones as Record<string, unknown>;
    const rawSponsors = Array.isArray(rawZones?.sponsor_blocks) ? rawZones.sponsor_blocks : [];
    workerSponsorBlocks = rawSponsors.map((b: Record<string, unknown>, i: number) => {
      if (typeof b.cx === "number" && typeof b.cy === "number") {
        return { id: String(b.id || `sp_${i}`), cx: b.cx, cy: b.cy, nw: Number(b.nw || 0.12), nh: Number(b.nh || 0.08) };
      }
      const x = Number(b.x || 0);
      const y = Number(b.y || 0);
      const w = Number(b.width || b.w || 160);
      const h = Number(b.height || b.h || 100);
      const nw = w > 1 ? w / 2048 : w;
      const nh = h > 1 ? h / 2048 : h;
      const nx = x > 1 ? x / 2048 : x;
      const ny = y > 1 ? y / 2048 : y;
      return { id: String(b.id || `sp_${i}`), cx: nx + nw * 0.5, cy: ny + nh * 0.5, nw, nh };
    });
    const rawPlates = Array.isArray(uv.restricted_number_plates) ? uv.restricted_number_plates : [];
    workerRestrictedPlates = rawPlates.map((p, i) => ({
      x: (p.x > 1 ? p.x / 2048 : p.x),
      y: (p.y > 1 ? p.y / 2048 : p.y),
      w: (p.width > 1 ? p.width / 2048 : p.width),
      h: (p.height > 1 ? p.height / 2048 : p.height),
      label: p.label || `DORSAL #${i + 1} (iRacing)`,
    }));

    // Coordenadas verificadas para dorsales oficiales iRacing (cero bloques blancos IMSA)
    if (carSlug === "acuransxevo22gt3" && workerRestrictedPlates.length === 0) {
      workerRestrictedPlates = [
        { x: 0.325, y: 0.31, w: 0.075, h: 0.095, label: "DORSAL IZQ. (iRacing)" },
        { x: 0.295, y: 0.59, w: 0.06, h: 0.09, label: "DORSAL CAPÓ (iRacing)" },
        { x: 0.325, y: 0.87, w: 0.075, h: 0.095, label: "DORSAL DER. (iRacing)" },
      ];
    }
    workerSeriesSlots = [];
  }

  function syncLocalModelOption(savedFilename: string | null): void {
    const glSel = byId<HTMLSelectElement>("skGlModelSelect");
    if (!glSel) return;
    let localOpt = glSel.querySelector<HTMLOptionElement>('option[value="local-idb"]');
    if (savedFilename) {
      if (!localOpt) {
        localOpt = document.createElement("option");
        localOpt.value = "local-idb";
        glSel.insertBefore(localOpt, glSel.firstChild);
      }
      localOpt.textContent = `★ Guardado en local (${savedFilename})`;
      glSel.value = "local-idb";
    } else {
      localOpt?.remove();
      if (glSel.value === "local-idb") glSel.value = "auto";
    }
  }

  let autoSwitchedToGt = false;
  let lastBlockedReason = "";
  let modelCacheVersionChecked = false;

  function sync3dLockUi(): void {
    const locked = !carHas3dAvailable(state.carId);
    const btn3d = document.querySelector<HTMLButtonElement>('[data-view-mode="3d"]');
    if (btn3d) {
      btn3d.textContent = locked ? "🔒 3D" : "3D";
      btn3d.classList.toggle("is-locked", locked);
      btn3d.title = locked
        ? "🔒 Sin 3D propio — solo UV 2D (sube un .GLB con 'Subir .GLB' para activar 3D)"
        : "Vista 3D PBR validada";
    }
    if (locked) {
      lastBlockedReason = "🔒 Sin 3D propio — solo UV 2D";
      const bannerTxt = byId<HTMLElement>("skGtFallbackText");
      if (bannerTxt) {
        bannerTxt.textContent = "🔒 Sin 3D propio — solo UV 2D · Sube un .GLB propio con 'Subir .GLB' para activar el visor 3D.";
      }
      if (viewMode === "3d") {
        autoSwitchedToGt = true;
        viewMode = "uv";
      }
    } else if (lastBlockedReason.includes("Sin 3D propio")) {
      lastBlockedReason = "";
    }
  }

  async function restoreSaved3dModelForCar(carSlug: string): Promise<void> {
    if (!modelCacheVersionChecked) {
      modelCacheVersionChecked = true;
      await invalidateModelCacheIfVersionChanged(MODEL_VER);
    }
    glEngine.setDefectiveFallbackHandler((_filename, reason) => {
      lastBlockedReason = reason || "🔒 Sin 3D propio — solo UV 2D";
      const banner = byId<HTMLElement>("skGtFallbackBanner");
      const bannerTxt = byId<HTMLElement>("skGtFallbackText");
      if (bannerTxt) {
        bannerTxt.textContent = `${lastBlockedReason} · Sube un .GLB propio con 'Subir .GLB' para activar el visor 3D.`;
      }
      banner?.classList.remove("sk-hidden");
      if (viewMode === "3d") {
        autoSwitchedToGt = true;
        viewMode = "uv";
        updateViewModeUI();
      }
    });
    const car = getCarById(carSlug);
    const indexed = (carsIndexData?.cars || []).find((c) => c.car_slug === carSlug);
    const effectiveCategory = indexed?.category || car.category;
    lastBlockedReason = "";
    byId<HTMLElement>("skGtFallbackBanner")?.classList.add("sk-hidden");
    try {
      const saved = await loadCarModel(carSlug);
      if (state.carId !== carSlug) return;
      if (saved && saved.buffer.byteLength > 0) {
        customUploaded3dSlugs.add(carSlug);
        populateCarSelectorFromWorker();
        syncLocalModelOption(saved.filename);
        await glEngine.loadGltfBuffer(saved.buffer, saved.filename, true);
        sync3dLockUi();
        if (!lastBlockedReason && autoSwitchedToGt) {
          autoSwitchedToGt = false;
          viewMode = "3d";
          updateViewModeUI();
        }
        glEngine.updateZones(state.zones);
        scheduleRender();
        return;
      }
      syncLocalModelOption(null);
    } catch {
      syncLocalModelOption(null);
    }
    if (state.carId !== carSlug) return;
    if (!hasVerifiedOwn3dModel(carSlug)) {
      // STRICT ANTI-POTATO GATE: No own verified CAD HD .GLB -> lock 3D (🔒) and route straight to UV 2D!
      await glEngine.tryLoadCategoryBaseModel(mapCategoryStringToBody(effectiveCategory), carSlug);
      sync3dLockUi();
      if (viewMode === "3d") {
        autoSwitchedToGt = true;
        viewMode = "uv";
      }
      updateViewModeUI();
      glEngine.updateZones(state.zones);
      scheduleRender();
      return;
    }
    const loadedHd = await glEngine.tryLoadCategoryBaseModel(mapCategoryStringToBody(effectiveCategory), carSlug);
    sync3dLockUi();
    if (loadedHd && !lastBlockedReason && autoSwitchedToGt) {
      autoSwitchedToGt = false;
      viewMode = "3d";
      updateViewModeUI();
    }
    glEngine.updateZones(state.zones);
    if (viewMode === "3d") {
      void safeRenderAll();
    } else {
      scheduleRender();
    }
  }

  function resolveCarMeta(carSlug: string): { name: string; category: string; iracingFolder: string } {
    const fallback = getCarById(carSlug);
    const indexed = (carsIndexData?.cars || []).find((c) => c.car_slug.toLowerCase() === carSlug.toLowerCase());
    const fromWorker = workerCarsCatalog.find((c) => c.car_slug.toLowerCase() === carSlug.toLowerCase());
    return {
      name: fromWorker?.name || indexed?.name || (fallback.id === carSlug ? fallback.name : carSlug),
      category: fromWorker?.category || indexed?.category || fallback.category,
      iracingFolder: fromWorker?.iracing_folder || carSlug,
    };
  }

  async function syncCarUvFromWorker(carSlug: string): Promise<void> {
    const meta = resolveCarMeta(carSlug);
    const infoEl = byId<HTMLElement>("skTemplateSummary");
    const notesEl = byId<HTMLElement>("skCarNotes");

    // 1. Always resolve immediately from localStorage / bundled src/data/uv-maps/ / clean category archetype
    const localUv = getLocalUvMap(carSlug);
    if (localUv) {
      applyUvResponseToState(carSlug, localUv);
      if (infoEl) {
        infoEl.textContent = `Plantilla UV limpia cargada automáticamente (${localUv.car_name} · ${localUv.native_resolution}). Cambia colores, patrón y sponsors encima.`;
      }
      if (notesEl) {
        const lockBadge = carHas3dAvailable(carSlug) ? "3D HD validado ✓" : "🔒 Sin 3D propio — solo UV 2D";
        notesEl.textContent = `${lockBadge} · paint/${localUv.iracing_folder}/`;
      }
      renderZoneList();
      glEngine.setCategory(mapCategoryStringToBody(meta.category));
      glEngine.updateZones(state.zones);
      scheduleRender();
      setStatus(`Plantilla UV lista (${localUv.car_name})`, "ok");
    } else {
      const resolved = await lazyLoadCarUv(carSlug, meta.category);
      if (state.carId !== carSlug) return;
      state.zones = resolved.zones;
      workerWireframeCanvas = null;
      workerSponsorBlocks = [];
      workerRestrictedPlates = [];
      workerSeriesSlots = [];
      const archLabels: Record<string, string> = {
        open_wheel: "Fórmula / Open-Wheel",
        gt3_gt4: "GT3 / GT4",
        prototype_gtp: "GTP / Prototipo",
        stock_nascar: "Oval / Stock Car",
        tcr_touring: "Touring / Producción",
      };
      const archLabel = archLabels[resolved.archetype] || resolved.archetype;
      if (infoEl) {
        infoEl.textContent = `Plantilla UV limpia cargada automáticamente (${meta.name} · Arquetipo ${archLabel} · ${state.resolution}×${state.resolution}). Cambia colores, patrón y sponsors encima.`;
      }
      if (notesEl) {
        notesEl.textContent = `Carpeta iRacing: paint/${meta.iracingFolder}/ · Arquetipo ${archLabel} listo ✓`;
      }
      renderZoneList();
      glEngine.setCategory(mapCategoryStringToBody(meta.category));
      glEngine.updateZones(state.zones);
      scheduleRender();
      setStatus(`Plantilla UV lista (${meta.name})`, "ok");
    }

    // 2. Optionally enrich with Worker wireframe SVG & official plates if available in D1 (never overwrite calibrated horizontal localUv zones!)
    if (!vaultAuthenticated) return;
    try {
      const uv = await fetchWorkerUvMap(carSlug);
      if (state.carId !== carSlug) return;
      if (localUv) {
        // Keep our pixel-calibrated horizontal localUv zones; only take wireframe SVG & official plates from Worker
        const rawPlates = Array.isArray(uv.restricted_number_plates) ? uv.restricted_number_plates : [];
        if (rawPlates.length > 0) {
          workerRestrictedPlates = rawPlates.map((p, i) => ({
            x: p.x > 1 ? p.x / 2048 : p.x,
            y: p.y > 1 ? p.y / 2048 : p.y,
            w: p.width > 1 ? p.width / 2048 : p.width,
            h: p.height > 1 ? p.height / 2048 : p.height,
            label: p.label || `DORSAL #${i + 1} (iRacing)`,
          }));
        }
      } else {
        // Only take Worker plates/wireframe; preserve horizontal archetype zones so boxes never revert to vertical
        const rawPlates = Array.isArray(uv.restricted_number_plates) ? uv.restricted_number_plates : [];
        if (rawPlates.length > 0) {
          workerRestrictedPlates = rawPlates.map((p, i) => ({
            x: p.x > 1 ? p.x / 2048 : p.x,
            y: p.y > 1 ? p.y / 2048 : p.y,
            w: p.width > 1 ? p.width / 2048 : p.width,
            h: p.height > 1 ? p.height / 2048 : p.height,
            label: p.label || `DORSAL #${i + 1} (iRacing)`,
          }));
        }
      }
      workerWireframeCanvas = await renderSvgStringToCanvas(uv.wireframe_svg || "");
      if (infoEl) {
        infoEl.textContent = `Plantilla UV limpia cargada automáticamente (${uv.car_name} · ${uv.native_resolution}). Cambia colores, patrón y sponsors encima.`;
      }
      if (notesEl) {
        notesEl.textContent = `Carpeta iRacing: paint/${uv.iracing_folder}/ · Zonas horizontales iRacing calibradas ✓`;
      }
      renderZoneList();
      glEngine.setCategory(mapCategoryStringToBody(meta.category));
      glEngine.updateZones(state.zones);
      scheduleRender();
      setStatus(`Plantilla UV lista (${uv.car_name})`, "ok");
    } catch (err) {
      if (err instanceof SkinsApiError && err.status === 401) {
        lockStudio(err.message);
        return;
      }
      // Keep the clean local UV map / archetype active without showing a red error
      setStatus(`Plantilla UV lista (${localUv?.car_name || meta.name})`, "ok");
    }
  }

  async function enterGuestLocalMode(statusMsg?: string): Promise<void> {
    try {
      localStorage.setItem(GUEST_MODE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    workerCarsCatalog = [];
    unlockStudio(true);
    populateCarSelectorFromWorker();
    syncControlsFromState();
    renderSavedLibrary();
    updateViewModeUI();
    updateRightTabUI();
    setStatus(statusMsg || "Modo Local activo · Diseños guardados en tu navegador", "ok");
    await syncCarUvFromWorker(state.carId);
    void restoreSaved3dModelForCar(state.carId);
  }

  async function verifyVaultSession(): Promise<void> {
    const currentTk = getVaultToken();
    if (!currentTk) {
      if (isGuestModeStored()) {
        await enterGuestLocalMode();
        return;
      }
      lockStudio("Inicia sesión con tu cuenta muntru.me o entra en Modo Local / Invitado para diseñar sin bloqueos.");
      return;
    }
    try {
      localStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      // Ignore storage errors
    }
    if (authErrorBox) authErrorBox.textContent = "Verificando tu sesión activa de muntru.me...";
    try {
      const cars = await fetchWorkerCars();
      workerCarsCatalog = cars;
      unlockStudio();
      populateCarSelectorFromWorker();
      syncControlsFromState();
      renderSavedLibrary();
      updateViewModeUI();
      updateRightTabUI();
      setStatus(`Sesión Vault verificada · ${cars.length} plantillas UV disponibles`, "ok");
      await syncCarUvFromWorker(state.carId);
      void restoreSaved3dModelForCar(state.carId);
    } catch (err) {
      if (
        err instanceof SkinsApiError &&
        (err.status === 401 || err.status === 403) &&
        err.code !== "cloudflare_challenge"
      ) {
        if (err.status === 401) {
          clearVaultSession();
          if (authTokenInput) authTokenInput.value = "";
        }
        lockStudio(err.message);
      } else {
        workerCarsCatalog = [];
        unlockStudio();
        populateCarSelectorFromWorker();
        syncControlsFromState();
        renderSavedLibrary();
        updateViewModeUI();
        updateRightTabUI();
        const reason = err instanceof Error ? err.message : "Error de red/CORS";
        setStatus(`Sin conexión con api.muntru.me (${reason}) · Modo 100% local activo`, "neutral");
      }
    }
  }

  document.getElementById("skRandomLiveryBtn")?.addEventListener("click", () => {
    const preset = MMT_TEAM_PRESETS[Math.floor(Math.random() * MMT_TEAM_PRESETS.length)];
    if (!preset) return;
    const qSel = document.getElementById("skQuickKitSelect") as HTMLSelectElement | null;
    if (qSel) qSel.value = preset.id;
    applyTeamPresetConfig(preset, false);
    setStatus(`Variación aleatoria: ${preset.name}`, "ok");
  });

  if (authTokenInput) authTokenInput.value = getVaultToken();
  byId<HTMLButtonElement>("skAuthVerifyBtn")?.addEventListener("click", async () => {
    const val = authTokenInput?.value.trim() || "";
    if (val) setVaultToken(val);
    await verifyVaultSession();
  });

  // Inline synchronized login form on skins.muntru.me
  const inlineLoginForm = byId<HTMLFormElement>("skInlineLoginForm");
  inlineLoginForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const emailEl = byId<HTMLInputElement>("skLoginEmail");
    const passEl = byId<HTMLInputElement>("skLoginPass");
    const btn = byId<HTMLButtonElement>("skInlineLoginBtn");
    const email = (emailEl?.value || "").trim();
    const password = passEl?.value || "";
    if (!email || !password) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Verificando acceso...";
    }
    if (authErrorBox) authErrorBox.textContent = "Iniciando sesión en muntru.me...";
    try {
      await loginWithVaultCredentials(email, password);
      if (passEl) passEl.value = "";
      await verifyVaultSession();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Credenciales no válidas.";
      if (authErrorBox) authErrorBox.textContent = msg;
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Entrar al Estudio →";
      }
    }
  });

  // Guest / 100% Local Mode entry button (never locked out by Cloudflare WAF or offline)
  byId<HTMLButtonElement>("skGuestModeBtn")?.addEventListener("click", () => {
    void enterGuestLocalMode();
  });

  // Synchronized logout (clears localStorage + .muntru.me SSO cookie + guest flag)
  byId<HTMLButtonElement>("skLogoutBtn")?.addEventListener("click", () => {
    try {
      localStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      // Ignore storage errors
    }
    clearVaultSession();
    lockStudio("Sesión cerrada correctamente. Puedes iniciar sesión de nuevo o entrar en Modo Local.");
  });

  // Cross-tab & SSO auto-sync: if user logs in/out on muntru.me in another tab, sync automatically
  window.addEventListener("storage", (ev) => {
    if (ev.key === "mrt_vault_token" || ev.key === "mm_token") {
      if (!ev.newValue) {
        if (!guestSessionActive && !isGuestModeStored()) {
          lockStudio("Tu sesión de muntru.me se cerró en otra pestaña.");
        }
      } else if (!vaultAuthenticated || guestSessionActive) {
        void verifyVaultSession();
      }
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !vaultAuthenticated && getVaultToken()) {
      void verifyVaultSession();
    }
  });

  // UV Pan/Zoom state
  let uvZoom = 1;
  let uvPanX = 0;
  let uvPanY = 0;

  const showroomCanvas = byId<HTMLCanvasElement>("skShowroomCanvas")!;
  const uvCanvas = byId<HTMLCanvasElement>("skUvCanvas")!;
  const glCanvas = byId<HTMLCanvasElement>("skGlCanvas")!;
  const offscreenTexture = document.createElement("canvas");
  offscreenTexture.width = 2048;
  offscreenTexture.height = 2048;

  const glEngine = new WebGLPreviewEngine(glCanvas);
  const statusPill = byId<HTMLElement>("skStatusPill");

  function setStatus(msg: string, tone: "neutral" | "ok" | "err" = "neutral"): void {
    if (!statusPill) return;
    statusPill.textContent = msg;
    statusPill.classList.remove("is-ok", "is-err");
    if (tone === "ok") statusPill.classList.add("is-ok");
    if (tone === "err") statusPill.classList.add("is-err");
  }

  // Full-state Undo / Redo history + 5-Slot LocalStorage Autosave
  const undoStack: string[] = [];
  const redoStack: string[] = [];
  let lastRecordedFingerprint = "";
  let isApplyingHistory = false;

  function syncUndoRedoButtonsUI(): void {
    const uBtn = byId<HTMLButtonElement>("skUndoBtn");
    const rBtn = byId<HTMLButtonElement>("skRedoBtn");
    const lbl = byId<HTMLElement>("skHistoryCountLabel");
    if (uBtn) uBtn.disabled = undoStack.length <= 1;
    if (rBtn) rBtn.disabled = redoStack.length === 0;
    if (lbl) lbl.textContent = `Undo ${Math.max(0, undoStack.length - 1)} · Redo ${redoStack.length}`;
  }

  function recordHistorySnapshot(current: SkinDesignState): void {
    if (isApplyingHistory) return;
    try {
      const fp = computeStateFingerprint(current);
      if (fp === lastRecordedFingerprint) return;
      lastRecordedFingerprint = fp;
      undoStack.push(JSON.stringify(current));
      if (undoStack.length > 30) undoStack.shift();
      redoStack.length = 0;
      syncUndoRedoButtonsUI();
    } catch {}
  }
  const pushUndoSnapshot = () => recordHistorySnapshot(state);

  function renderAutosaveSlotsUI(): void {
    const host = byId<HTMLElement>("skAutosaveSlotsList");
    if (!host) return;
    const slots = loadAutosaveSlots();
    if (slots.length === 0) {
      host.innerHTML = `<span class="sk-help" style="font-size:10px;">Los últimos 5 estados se guardan automáticamente aquí.</span>`;
      return;
    }
    host.innerHTML = slots
      .map((slot, idx) => {
        const dt = new Date(slot.savedAt);
        const hhmm = Number.isNaN(dt.getTime())
          ? ""
          : dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        return `<button type="button" class="sk-btn sk-btn-sm" data-autosave-idx="${idx}" title="Restaurar estado #${idx + 1} (${escapeHtml(slot.carName)} · ${hhmm})" style="justify-content:space-between;padding:4px 7px;width:100%;font-size:10px;">
          <span class="sk-row" style="gap:5px;min-width:0;overflow:hidden;">
            <span class="sk-pal-dots"><i style="background:${escapeHtml(slot.primary)}"></i><i style="background:${escapeHtml(slot.accent)}"></i></span>
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">#${idx + 1} · #${escapeHtml(slot.number)} ${escapeHtml(slot.carName)}</span>
          </span>
          <span style="font-family:monospace;font-size:9.5px;color:var(--sk-muted);flex-shrink:0;">${escapeHtml(hhmm)}</span>
        </button>`;
      })
      .join("");

    host.querySelectorAll<HTMLButtonElement>("[data-autosave-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.autosaveIdx || 0);
        const chosen = slots[idx];
        if (!chosen?.state) return;
        applyFullProjectState(JSON.parse(JSON.stringify(chosen.state)) as SkinDesignState, `Autoguardado #${idx + 1} restaurado (${chosen.carName})`);
      });
    });
  }

  function applyFullProjectState(nextState: SkinDesignState, statusMsg: string, skipHistory = false): void {
    const prevCarId = state.carId;
    isApplyingHistory = skipHistory;
    state = nextState;
    selectedDecalId = state.decals[0]?.id ?? null;

    if (prevCarId !== state.carId) {
      const car = getCarById(state.carId);
      const localUv = getLocalUvMap(state.carId);
      if (!nextState.zones && localUv) {
        applyUvResponseToState(state.carId, localUv);
      } else if (!nextState.zones) {
        state.zones = getArchetypeZones(car.category, state.carId);
      }
      loadKitWireframeForCar(state.carId);
      syncOfficialKitUiForCar(state.carId);
      renderSeriesDecalsForActiveCar();
      renderBrandDecalsForActiveCar();
      renderRealLiveriesForActiveCar();
      syncRealLiveryDropdown();
      glEngine.disposeDynamicTextures();
      glEngine.setCategory(mapCategoryStringToBody(car.category));
      glEngine.updateZones(state.zones);
      void restoreSaved3dModelForCar(state.carId);
      void syncCarUvFromWorker(state.carId);
    } else {
      glEngine.updateZones(state.zones);
    }

    populateCarSelectorFromWorker();
    syncControlsFromState();
    renderQuickDriverPills();
    renderSmartSlotsUI();
    isApplyingHistory = false;
    if (!skipHistory) {
      recordHistorySnapshot(state);
    }
    scheduleRender();
    setStatus(statusMsg, "ok");
  }

  function persistState(): void {
    state.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
    recordHistorySnapshot(state);
    recordAutosaveSlot(state);
    renderAutosaveSlotsUI();
  }

  function migrateDesignState(rawParsed: Partial<SkinDesignState> | null | undefined): SkinDesignState {
    const base = createInitialDesign();
    if (!rawParsed || typeof rawParsed !== "object") return base;
    const car = getCarById(rawParsed.carId || base.carId);
    const localUv = getLocalUvMap(car.id);
    const mergedZones =
      rawParsed.zones && typeof rawParsed.zones === "object"
        ? { ...car.defaultZones, ...rawParsed.zones }
        : localUv
          ? mapWorkerUvToZones(localUv, car.defaultZones)
          : cloneZones(car.defaultZones);

    const rawDecals = Array.isArray(rawParsed.decals) ? rawParsed.decals : [];
    const migratedDecals: DecalLayer[] = rawDecals
      .filter((d): d is DecalLayer => Boolean(d && typeof d === "object"))
      .map((d, idx) => {
        const next: DecalLayer = {
          ...d,
          id: d.id || `migrated-decal-${idx}-${Date.now()}`,
          name: d.name || "Logo guardado",
          kind: d.kind || (d.dataUrl ? "custom" : "builtin"),
          color: d.color || "#ffffff",
          x: typeof d.x === "number" && Number.isFinite(d.x) ? d.x : 0.5,
          y: typeof d.y === "number" && Number.isFinite(d.y) ? d.y : 0.5,
          scale: typeof d.scale === "number" && Number.isFinite(d.scale) && d.scale > 0 ? d.scale : 0.14,
          rotation: typeof d.rotation === "number" && Number.isFinite(d.rotation) ? d.rotation : 0,
          opacity: typeof d.opacity === "number" && Number.isFinite(d.opacity) && d.opacity > 0 ? d.opacity : 1,
          mirrorX: Boolean(d.mirrorX),
        };
        // Repair broken remote Worker sponsor URLs or corrupted HTML-in-SVG dataUrls from Cloudflare challenges
        if (next.dataUrl) {
          const isCorruptedHtml =
            next.dataUrl.startsWith("data:image/svg+xml") &&
            /%3c!doctype|%3chtml|<html|<!doctype/i.test(next.dataUrl);
          const isWorkerSponsor = next.dataUrl.includes("/api/skins/sponsor-logo/");
          if (isCorruptedHtml || isWorkerSponsor) {
            const repaired = resolveLocalKnownLogoUrl(`${next.dataUrl} ${next.id} ${next.name}`);
            if (repaired) next.dataUrl = repaired;
          }
        } else if (next.kind === "builtin" && next.assetId) {
          const legacyIdMap: Record<string, string> = {
            "slot-etoro": "etoro-wordmark",
            "slot-etoro-badge": "etoro-badge",
            "mmt-etoro-clean": "etoro-badge",
            "slot-atm-labs": "atm-labs",
            "slot-atm-labs-dark": "atm-labs",
            "mmt-atm-software-labs": "atm-labs",
            "slot-imsa-light": "imsa-badge-light",
            "slot-imsa-emerald": "imsa-badge-emerald",
            "imsa-official": "imsa-badge-light",
            "ser-imsa": "imsa-badge-light",
            "ser-imsa-emerald": "imsa-badge-emerald",
          };
          if (legacyIdMap[next.assetId]) {
            next.assetId = legacyIdMap[next.assetId];
          }
        }
        return next;
      });

    return {
      ...base,
      ...rawParsed,
      version: 2,
      carId: car.id,
      palette: { ...base.palette, ...(rawParsed.palette || {}) },
      spec: { ...base.spec, ...(rawParsed.spec || {}) },
      zones: mergedZones,
      decals: migratedDecals,
      strokes: Array.isArray(rawParsed.strokes) ? rawParsed.strokes : [],
      layerVisibility: {
        base: true,
        stripes: true,
        accents: true,
        specMap: true,
        numbers: true,
        sponsors: true,
        ...(rawParsed.layerVisibility || {}),
      },
    };
  }

  function loadActiveDesign(): SkinDesignState {
    for (const key of LEGACY_STATE_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<SkinDesignState>;
        if (parsed && (parsed.carId || parsed.palette || Array.isArray(parsed.decals))) {
          return migrateDesignState(parsed);
        }
      } catch {
        // Try next legacy key without deleting user storage
      }
    }
    return createInitialDesign();
  }

  function loadSavedLibrary(): SkinDesignState[] {
    const keys = [LIBRARY_STORAGE_KEY, "mmt-skins-saved-presets"];
    const merged: SkinDesignState[] = [];
    const seen = new Set<string>();
    for (const key of keys) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as Partial<SkinDesignState>[];
        if (!Array.isArray(parsed)) continue;
        for (const item of parsed) {
          const migrated = migrateDesignState(item);
          const dedup = `${migrated.name}::${migrated.carId}`;
          if (!seen.has(dedup)) {
            seen.add(dedup);
            merged.push(migrated);
          }
        }
      } catch {
        // Non-destructive read
      }
    }
    return merged;
  }

  function saveToLibrary(design: SkinDesignState): void {
    const lib = loadSavedLibrary();
    const copy: SkinDesignState = JSON.parse(JSON.stringify(design));
    copy.updatedAt = new Date().toISOString();
    const existingIdx = lib.findIndex((item) => item.name === copy.name);
    if (existingIdx >= 0) lib[existingIdx] = copy;
    else lib.unshift(copy);
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(lib.slice(0, 16)));
    } catch {
      // Ignore quota
    }
    renderSavedLibrary();
  }

  function getActivePsdPatternCanvas(): HTMLCanvasElement | null {
    if (!state.psdPatternName || !loadedTemplate?.carPatterns?.length) return null;
    return loadedTemplate.carPatterns.find((p) => p.name === state.psdPatternName)?.canvas ?? null;
  }

  const isLowPowerDevice =
    window.matchMedia("(max-width: 900px)").matches ||
    (navigator.hardwareConcurrency || 4) <= 4 ||
    (typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === "number" &&
      ((navigator as unknown as { deviceMemory?: number }).deviceMemory || 8) <= 4) ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  let renderTimer: number | null = null;
  let isRendering = false;
  let renderQueued = false;
  let persistTimer: number | null = null;
  const sharedOffscreenSpec = document.createElement("canvas");
  const liveSpecDim = isLowPowerDevice ? 128 : 256;
  sharedOffscreenSpec.width = liveSpecDim;
  sharedOffscreenSpec.height = liveSpecDim;

  function schedulePersistState(): void {
    if (persistTimer !== null) window.clearTimeout(persistTimer);
    persistTimer = window.setTimeout(() => {
      persistTimer = null;
      persistState();
    }, 600);
  }

  async function safeRenderAll(): Promise<void> {
    if (isRendering) {
      renderQueued = true;
      return;
    }
    isRendering = true;
    try {
      let psdPatCanvas: HTMLCanvasElement | null = null;
      try {
        psdPatCanvas = getActivePsdPatternCanvas();
      } catch {
        psdPatCanvas = null;
      }

      if (viewMode === "showroom") {
        await renderShowroomCarView(showroomCanvas, state, showroomAngle);
      } else if (viewMode === "uv") {
        await renderSkinToCanvas(uvCanvas, state, {
          size: isLowPowerDevice ? 512 : 1024,
          templateCanvas: loadedTemplate?.wireframeCanvas ?? loadedTemplate?.canvas ?? kitWireframeCanvas ?? workerWireframeCanvas,
          partsOverlayCanvas: loadedTemplate?.partsOverlayCanvas ?? null,
          psdPatternCanvas: psdPatCanvas,
          restrictedPlates: workerRestrictedPlates,
          seriesSlots: workerSeriesSlots,
          showTemplateOverlay,
          templateOpacity,
          showZonesOverlay,
          showNumberZonesOverlay,
          selectedZone,
          selectedDecalId,
          forExport: false,
        });
        applyUvTransform();
      } else if (viewMode === "spec") {
        renderSpecMapToCanvas(uvCanvas, state, isLowPowerDevice ? 256 : 512);
        applyUvTransform();
      } else if (viewMode === "3d") {
        await renderSkinToCanvas(offscreenTexture, state, {
          size: isLowPowerDevice ? 512 : 1024,
          partsOverlayCanvas: null,
          psdPatternCanvas: psdPatCanvas,
          forExport: true,
          for3dPreview: true,
        });
        try {
          renderSpecMapToCanvas(sharedOffscreenSpec, state, liveSpecDim);
        } catch {
          // Non-fatal Spec Map failure — keep diffuse paint 100% responsive
        }
        try {
          glEngine.updateTexture(
            offscreenTexture,
            state.spec.metallic,
            state.spec.roughness,
            sharedOffscreenSpec,
            state.spec.clearcoat,
            state.spec.carbonAccent || state.spec.finish === "carbon",
          );
          const notice = byId<HTMLElement>("skGlNotice");
          if (notice) notice.textContent = glEngine.getMeshLabel();
        } catch {
          const notice = byId<HTMLElement>("skGlNotice");
          if (notice) {
            notice.textContent = "Visor 3D en respaldo seguro · UV 2D, GT, Spec, colores y exportación .TGA siguen 100 % operativos.";
          }
        }
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error al renderizar lienzo", "err");
    } finally {
      isRendering = false;
      if (renderQueued) {
        renderQueued = false;
        requestAnimationFrame(() => void safeRenderAll());
      }
    }
  }

  function scheduleRender(): void {
    try {
      schedulePersistState();
    } catch {
      // Never block render if storage quota is full
    }
    if (renderTimer !== null) return;
    renderTimer = window.setTimeout(() => {
      renderTimer = null;
      requestAnimationFrame(() => void safeRenderAll());
    }, isLowPowerDevice ? 95 : 16);
  }

  function applyUvTransform(): void {
    const wrap = byId<HTMLElement>("skCanvasWrap");
    if (!wrap) return;
    const minSide = Math.max(320, Math.min(wrap.clientWidth - 36, wrap.clientHeight - 36));
    uvCanvas.style.width = `${Math.round(minSide * uvZoom)}px`;
    uvCanvas.style.height = `${Math.round(minSide * uvZoom)}px`;
    uvCanvas.style.transform = `translate(${Math.round(uvPanX)}px, ${Math.round(uvPanY)}px)`;
    const zoomLabel = byId<HTMLElement>("skZoomLabel");
    if (zoomLabel) zoomLabel.textContent = `${Math.round(uvZoom * 100)}%`;
  }

  function updateViewModeUI(): void {
    sync3dLockUi();
    document.querySelectorAll<HTMLButtonElement>("[data-view-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.viewMode === viewMode);
    });
    const isShowroom = viewMode === "showroom";
    const isGl = viewMode === "3d";
    const isUvOrSpec = viewMode === "uv" || viewMode === "spec";
    showroomCanvas.classList.toggle("sk-hidden", !isShowroom);
    uvCanvas.classList.toggle("sk-hidden", !isUvOrSpec);
    glCanvas.classList.toggle("sk-hidden", !isGl);
    byId<HTMLElement>("sk3dBarControls")?.classList.toggle("sk-hidden", !isGl);
    byId<HTMLElement>("skShowroomControls")?.classList.toggle("sk-hidden", !isShowroom);
    byId<HTMLElement>("skGtFallbackBanner")?.classList.toggle("sk-hidden", viewMode !== "uv" || !lastBlockedReason);
    byId<HTMLElement>("skGlOverlay")?.classList.toggle("sk-hidden", !isGl);
    byId<HTMLElement>("skUvControls")?.classList.toggle("sk-hidden", !isUvOrSpec);
    if (isGl) {
      requestAnimationFrame(() => glEngine.render());
    }
    scheduleRender();
  }

  function updateRightTabUI(): void {
    document.querySelectorAll<HTMLButtonElement>("[data-right-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.rightTab === rightTab);
    });
    (["design", "decals", "finish", "team", "export", "gemini"] as RightTab[]).forEach((t) => {
      byId<HTMLElement>(`skTab-${t}`)?.classList.toggle("sk-hidden", rightTab !== t);
    });
    if (rightTab === "export") {
      renderPhotoGuide();
      updateExportValidation();
    }
  }

  function syncControlsFromState(): void {
    const carSel = byId<HTMLSelectElement>("skCarSelect");
    if (carSel) carSel.value = state.carId;
    const car = getCarById(state.carId);
    const carNotes = byId<HTMLElement>("skCarNotes");
    if (carNotes) {
      const lockBadge = carHas3dAvailable(state.carId) ? "3D HD validado ✓" : "🔒 Sin 3D propio — solo UV 2D";
      carNotes.textContent = `${lockBadge} · paint/${car.iracingFolder}/`;
    }

    const drvSel = byId<HTMLSelectElement>("skDriverSelect");
    if (drvSel) drvSel.value = state.driverId;
    const numIn = byId<HTMLInputElement>("skDriverNumber");
    if (numIn) numIn.value = state.customNumber;
    const cidIn = byId<HTMLInputElement>("skCustomerId");
    if (cidIn) cidIn.value = state.customerId;
    const drvNameIn = byId<HTMLInputElement>("skDriverName");
    if (drvNameIn) drvNameIn.value = state.customDriverName;
    const nameIn = byId<HTMLInputElement>("skDesignName");
    if (nameIn) nameIn.value = state.name;

    const activeNumMode: NumberPlateMode = state.numberMode || "sim-stamped";
    document.querySelectorAll<HTMLButtonElement>("[data-number-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.numberMode === activeNumMode);
    });
    const numModeHelp = byId<HTMLElement>("skNumberModeHelp");
    if (numModeHelp) {
      numModeHelp.textContent =
        activeNumMode === "custom-number"
          ? `Estampa el dorsal #${state.customNumber || "16"} en placas laterales, techo y capó (car_num_${sanitizeCustomerId(state.customerId)}.tga) + base limpia car_${sanitizeCustomerId(state.customerId)}.tga.`
          : "Protege las placas laterales reglamentarias (zona reservada por iRacing) para que el número oficial nunca se solape.";
    }

    const setVal = (id: string, val: string) => {
      const el = byId<HTMLInputElement | HTMLSelectElement>(id);
      if (el) el.value = val;
    };
    setVal("skColorPrimary", state.palette.primary);
    setVal("skColorSecondary", state.palette.secondary);
    setVal("skColorAccent", state.palette.accent);
    setVal("skColorDetail", state.palette.detail);
    setVal("skColorNum", state.palette.numberColor);
    setVal("skColorNumBg", state.palette.numberBg);
    setVal("skPatternSelect", state.pattern);
    setVal("skSurfaceTexture", state.surfaceTexture || "none");
    setVal("skFontSelect", state.fontStyle);
    setVal("skFinishSelect", state.spec.finish);
    setVal("skSpecMetallic", String(state.spec.metallic));
    setVal("skSpecRoughness", String(state.spec.roughness));
    setVal("skSpecClearcoat", String(state.spec.clearcoat));

    const showNum = byId<HTMLInputElement>("skShowNumber");
    if (showNum) showNum.checked = state.showNumberOnCar;
    const carbonChk = byId<HTMLInputElement>("skCarbonWeave");
    if (carbonChk) carbonChk.checked = state.spec.carbonAccent;

    document.querySelectorAll<HTMLButtonElement>("[data-res-mode]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.resMode) === state.resolution);
    });

    renderPatternGallery();
    renderPsdPatternSelector();
    renderZoneList();
    renderDecalList();
    renderDecalEditor();
    renderPhotoGuide();
    updateExportValidation();
    renderMegavaultGrid();
    void refreshIracingPaintAudit();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 116+ Real Motorsport Pattern Gallery (Lazy IntersectionObserver + IndexedDB Continuous Feedback)
  // ───────────────────────────────────────────────────────────────────────────
  let activePatternCategory: "all" | Pattern116Category | "favs" = "all";
  let patFeedback: PatternFeedbackState = { favorites: [], usageCounts: {}, customRecipes: [] };
  let patThumbObserver: IntersectionObserver | null = null;
  const patByIdMap = new Map<string, PatternRecipe116>();

  const getAllPatterns116 = (): PatternRecipe116[] => {
    const merged = [...patFeedback.customRecipes, ...PATTERNS_116_CATALOG];
    patByIdMap.clear();
    for (const p of merged) patByIdMap.set(p.id, p);
    return merged;
  };

  void loadPatternFeedbackState().then((loaded) => {
    patFeedback = loaded;
    renderPatternGallery();
  });

  function applyPattern116(pat: PatternRecipe116): void {
    // Strict rule: ONLY apply paint/pattern/finish — NEVER insert or alter logos/decals!
    state.activePattern116 = pat;
    state.freeformRecipe = null;
    state.pattern = pat.basePattern;
    state.psdPatternName = null;
    state.spec = { finish: pat.finish, ...finishDefaults(pat.finish) };
    if (pat.suggestedPalette) {
      state.palette = {
        ...state.palette,
        primary: pat.suggestedPalette.primary,
        secondary: pat.suggestedPalette.secondary,
        accent: pat.suggestedPalette.accent,
        detail: pat.suggestedPalette.detail,
      };
    }
    patFeedback.usageCounts[pat.id] = (patFeedback.usageCounts[pat.id] || 0) + 1;
    if (!patFeedback.lastUsedAt) patFeedback.lastUsedAt = {};
    patFeedback.lastUsedAt[pat.id] = Date.now();
    void savePatternFeedbackState(patFeedback);

    const sel = byId<HTMLSelectElement>("skPatternSelect");
    if (sel) sel.value = pat.basePattern;
    pushUndoSnapshot();
    syncControlsFromState();
    scheduleRender();
    setStatus(`Patrón real aplicado: ${pat.label} (${pat.inspiration}) · Sin logos automáticos.`, "ok");
  }

  let activePatternSort: PatternSortMode = "all";
  document.querySelectorAll<HTMLButtonElement>("[data-pat-sort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activePatternSort = (btn.dataset.patSort || "all") as PatternSortMode;
      document.querySelectorAll<HTMLButtonElement>("[data-pat-sort]").forEach((b) =>
        b.classList.toggle("is-active", b === btn),
      );
      renderPatternGallery();
    });
  });

  function buildMegaStyleCounts(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const item of megavaultItems) {
      if (item.recipe?.basePattern) {
        counts[item.recipe.basePattern] = (counts[item.recipe.basePattern] || 0) + (item.isTop ? 2 : 1);
      }
      if (item.recipe?.finish) {
        counts[item.recipe.finish] = (counts[item.recipe.finish] || 0) + 1;
      }
    }
    return counts;
  }

  function renderPatternGallery(): void {
    const host = byId<HTMLElement>("skPatternGallery");
    if (!host || host.classList.contains("sk-hidden")) return;
    const allPats = getAllPatterns116();
    const activeCarCat = getCarById(state.carId)?.category || "";
    const megaStyleCounts = buildMegaStyleCounts();

    const q = (byId<HTMLInputElement>("skPatternSearchInput")?.value || "").trim().toLowerCase();
    const favSet = new Set(patFeedback.favorites);
    let filtered = allPats.filter((p) => {
      if (activePatternCategory === "favs") {
        if (!favSet.has(p.id) && p.cat !== "custom") return false;
      } else if (activePatternCategory !== "all" && p.cat !== activePatternCategory) {
        return false;
      }
      if (q && !`${p.label} ${p.inspiration} ${p.cat}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const qScore = (p: PatternRecipe116) => computePatternQualityScore(p, activeCarCat, favSet.has(p.id));
    const pScore = (p: PatternRecipe116) => computePatternPopularityScore(p, patFeedback, megaStyleCounts);

    if (activePatternSort === "best") {
      const topOnly = filtered.filter((p) => favSet.has(p.id) || qScore(p) >= 78);
      filtered = (topOnly.length > 0 ? topOnly : filtered).sort((a, b) => qScore(b) - qScore(a));
    } else if (activePatternSort === "popular") {
      filtered.sort((a, b) => {
        const diff = pScore(b) - pScore(a);
        return diff !== 0 ? diff : qScore(b) - qScore(a);
      });
    } else if (activePatternSort === "recent") {
      filtered.sort((a, b) => {
        const ta = (patFeedback.lastUsedAt?.[a.id] || 0) + (a.cat === "custom" ? 1e12 : 0);
        const tb = (patFeedback.lastUsedAt?.[b.id] || 0) + (b.cat === "custom" ? 1e12 : 0);
        return tb - ta;
      });
    } else if (activePatternCategory === "favs") {
      filtered.sort((a, b) => (patFeedback.usageCounts[b.id] || 0) - (patFeedback.usageCounts[a.id] || 0));
    }

    const countLbl = byId<HTMLElement>("skPat116CountLabel");
    if (countLbl) {
      countLbl.textContent =
        activePatternSort === "best"
          ? `${filtered.length} Mejores (de ${allPats.length})`
          : activePatternSort === "popular"
            ? `${filtered.length} Populares (de ${allPats.length})`
            : `${filtered.length}/${allPats.length} Patrones`;
    }

    if (patThumbObserver) {
      patThumbObserver.disconnect();
    }
    host.innerHTML = "";
    const usingPsdPattern = Boolean(getActivePsdPatternCanvas());
    const activeId = state.activePattern116?.id || "";

    const favBtn = byId<HTMLButtonElement>("skPatFavBtn");
    if (favBtn) {
      const isFav = Boolean(activeId && favSet.has(activeId));
      favBtn.classList.toggle("sk-btn-primary", isFav);
      favBtn.textContent = isFav ? "★ Guardado" : "★ Fav";
    }

    if (typeof IntersectionObserver !== "undefined") {
      patThumbObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const btn = entry.target as HTMLButtonElement;
            const pid = btn.dataset.pat116Id || "";
            const pat = patByIdMap.get(pid);
            const canvas = btn.querySelector("canvas");
            if (pat && canvas && !btn.dataset.thumbRendered) {
              btn.dataset.thumbRendered = "1";
              renderPattern116Thumbnail(canvas, pat, state.palette);
            }
            patThumbObserver?.unobserve(btn);
          }
        },
        { root: host, rootMargin: "90px" },
      );
    }

    for (const p of filtered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `sk-pattern-card${!usingPsdPattern && activeId === p.id ? " is-active" : ""}`;
      btn.dataset.pat116Id = p.id;
      const qs = qScore(p);
      const ps = pScore(p);
      const uses = patFeedback.usageCounts[p.id] || 0;
      btn.title = `${p.label} · Ref: ${p.inspiration} (${p.finish}) · Calidad ${qs}/100 · Popularidad ${ps} (${uses} usos)`;
      const starPrefix = favSet.has(p.id) ? "★ " : activePatternSort === "best" ? `★${qs} ` : activePatternSort === "popular" && ps > 0 ? `🔥${ps} ` : "";
      const c = document.createElement("canvas");
      c.width = 80;
      c.height = 44;
      const sp = document.createElement("span");
      sp.textContent = `${starPrefix}${p.label}`;
      btn.append(c, sp);
      btn.addEventListener("click", () => applyPattern116(p));
      host.appendChild(btn);
      if (patThumbObserver) {
        patThumbObserver.observe(btn);
      } else {
        renderPattern116Thumbnail(c, p, state.palette);
      }
    }
  }

  byId<HTMLInputElement>("skPatternSearchInput")?.addEventListener("input", () => renderPatternGallery());

  document.querySelectorAll<HTMLButtonElement>("[data-pat-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cat = (btn.dataset.patCat || "all") as "all" | Pattern116Category | "favs";
      activePatternCategory = cat;
      document.querySelectorAll<HTMLButtonElement>("[data-pat-cat]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.patCat === activePatternCategory);
      });
      renderPatternGallery();
    });
  });

  byId<HTMLButtonElement>("skPatFavBtn")?.addEventListener("click", () => {
    const cur = state.activePattern116 || PATTERNS_116_CATALOG[0];
    const idx = patFeedback.favorites.indexOf(cur.id);
    if (idx >= 0) {
      patFeedback.favorites.splice(idx, 1);
      setStatus(`Quitado de favoritos: ${cur.label}`, "neutral");
    } else {
      patFeedback.favorites.push(cur.id);
      setStatus(`Guardado en favoritos locales (IndexedDB): ${cur.label}`, "ok");
    }
    void savePatternFeedbackState(patFeedback);
    renderPatternGallery();
  });

  byId<HTMLButtonElement>("skPatCloneBtn")?.addEventListener("click", () => {
    const base = state.activePattern116 || PATTERNS_116_CATALOG[0];
    const cloned = cloneOrMutatePatternRecipe(base, false, patFeedback.customRecipes.length);
    patFeedback.customRecipes.unshift(cloned);
    void savePatternFeedbackState(patFeedback);
    applyPattern116(cloned);
  });

  byId<HTMLButtonElement>("skPatMutateBtn")?.addEventListener("click", () => {
    const base = state.activePattern116 || PATTERNS_116_CATALOG[Math.floor(Math.random() * PATTERNS_116_CATALOG.length)];
    const mutated = cloneOrMutatePatternRecipe(base, true, patFeedback.customRecipes.length);
    patFeedback.customRecipes.unshift(mutated);
    void savePatternFeedbackState(patFeedback);
    applyPattern116(mutated);
  });

  // 100% Local-First Skin Folder / Files Analyzer (.tga / .png / .psd) -> Original Vector Recipes in IndexedDB
  async function handleLocalSkinStyleScan(files: File[]): Promise<void> {
    if (!files.length) return;
    setStatus(`Analizando estilos de ${files.length} diseño(s) en local (sin copiar archivos)...`);
    const generated = await scanLocalSkinFiles(files, patFeedback.customRecipes.length, (done, total) => {
      if (done === 1 || done % 5 === 0 || done === total) {
        setStatus(`Extrayendo paletas y trazos vectoriales (${done}/${total})...`);
      }
    });
    if (generated.length === 0) {
      setStatus("No se encontraron archivos .tga, .png o .psd válidos en la selección.", "err");
      return;
    }
    const existingInsp = new Set(patFeedback.customRecipes.map((r) => r.inspiration));
    const uniqueNew = generated.filter((r) => !existingInsp.has(r.inspiration));
    patFeedback.customRecipes = [...uniqueNew, ...patFeedback.customRecipes];
    await savePatternFeedbackState(patFeedback);
    activePatternCategory = "favs";
    document.querySelectorAll<HTMLButtonElement>("[data-pat-cat]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.patCat === "favs");
    });
    applyPattern116(uniqueNew[0] || generated[0]);
    setStatus(
      `${uniqueNew.length} nueva(s) recetas vectoriales originales guardadas en IndexedDB (0 archivos copiados).`,
      "ok",
    );
  }

  byId<HTMLButtonElement>("skPatAnalyzeFolderBtn")?.addEventListener("click", async () => {
    const picker = (window as unknown as { showDirectoryPicker?: (o?: { mode?: string }) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker;
    if (typeof picker === "function") {
      try {
        const dir = await picker({ mode: "read" });
        const collected: File[] = [];
        const walkDir = async (handle: FileSystemDirectoryHandle, depth = 0) => {
          if (depth > 3 || collected.length >= 80) return;
          for await (const [, entry] of (handle as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
            if (entry.kind === "file" && /\.(tga|png|psd|webp|jpg|jpeg)$/i.test(entry.name)) {
              collected.push(await (entry as FileSystemFileHandle).getFile());
              if (collected.length >= 80) break;
            } else if (entry.kind === "directory") {
              await walkDir(entry as FileSystemDirectoryHandle, depth + 1);
            }
          }
        };
        await walkDir(dir);
        await handleLocalSkinStyleScan(collected);
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    byId<HTMLInputElement>("skPatAnalyzeInput")?.click();
  });

  byId<HTMLInputElement>("skPatAnalyzeInput")?.addEventListener("change", async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = "";
    await handleLocalSkinStyleScan(files);
  });

  async function handleLoadRealPaintFiles(files: File[]): Promise<void> {
    const valid = files.filter((f) => /\.(tga|png|webp|jpe?g)$/i.test(f.name));
    if (valid.length === 0) {
      setStatus("No se encontró ningún archivo .tga/.png válido en disco (los .mip compilados por iRacing no son editables directamente).", "err");
      return;
    }
    setStatus(`Cargando ${valid.length} archivo(s) real(es) de pintura/decals...`);
    let loaded = 0;
    for (const file of valid) {
      try {
        let dataUrl = "";
        if (/\.tga$/i.test(file.name)) {
          const imgData = decodeTgaToImageData(await file.arrayBuffer());
          const c = document.createElement("canvas");
          c.width = imgData.width;
          c.height = imgData.height;
          const ctx = c.getContext("2d");
          if (!ctx) continue;
          ctx.putImageData(imgData, 0, 0);
          dataUrl = c.toDataURL("image/png");
        } else {
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
        }
        if (!dataUrl) continue;
        state.decals.push({
          id: `real-paint-${Date.now()}-${loaded}`,
          kind: "custom",
          name: file.name,
          dataUrl,
          color: "#ffffff",
          x: 0.5,
          y: 0.5,
          scale: 1.0,
          rotation: 0,
          opacity: 1.0,
          mirrorX: false,
        });
        loaded++;
      } catch (err) {
        console.warn("No se pudo decodificar archivo de pintura:", file.name, err);
      }
    }
    if (loaded === 0) {
      setStatus("No se pudo decodificar ningún archivo .tga/.png válido.", "err");
      return;
    }
    pushUndoSnapshot();
    scheduleRender();
    setStatus(`Cargado(s) ${loaded} archivo(s) real(es) en vista 1:1 (sin datos inventados).`, "ok");
  }

  byId<HTMLButtonElement>("skLoadRealPaintBtn")?.addEventListener("click", () => {
    byId<HTMLInputElement>("skLoadRealPaintInput")?.click();
  });

  byId<HTMLInputElement>("skLoadRealPaintInput")?.addEventListener("change", async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = "";
    await handleLoadRealPaintFiles(files);
  });

  // Mis últimas skins (IndexedDB local, 100% navegador)
  interface RecentSkinEntry {
    id: string;
    name: string;
    carId: string;
    updatedAt: number;
    primary: string;
    secondary: string;
    decalsCount: number;
    state: SkinDesignState;
  }

  function openRecentSkinsDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open("mmt-skins-recent-db", 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("skins")) {
          db.createObjectStore("skins", { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function listRecentSkins(): Promise<RecentSkinEntry[]> {
    const db = await openRecentSkinsDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("skins", "readonly");
      const req = tx.objectStore("skins").getAll();
      req.onsuccess = () => {
        const rows = (req.result as RecentSkinEntry[]) || [];
        rows.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(rows.slice(0, 12));
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function saveCurrentToRecentSkins(customName?: string): Promise<void> {
    const db = await openRecentSkinsDb();
    const car = getCarById(state.carId);
    const entry: RecentSkinEntry = {
      id: `${state.carId}-${Date.now()}`,
      name: customName || `${car.name} · ${new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`,
      carId: state.carId,
      updatedAt: Date.now(),
      primary: state.palette.primary,
      secondary: state.palette.secondary,
      decalsCount: state.decals.length,
      state: JSON.parse(JSON.stringify(state)) as SkinDesignState,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("skins", "readwrite");
      tx.objectStore("skins").put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await renderRecentSkinsList();
    setStatus("Diseño guardado en Mis últimas skins (IndexedDB).", "ok");
  }

  async function renderRecentSkinsList(): Promise<void> {
    const host = byId<HTMLElement>("skRecentSkinsList");
    if (!host) return;
    try {
      const items = await listRecentSkins();
      if (items.length === 0) {
        host.innerHTML = `<p class="sk-help" style="margin:0;">Aún no tienes skins recientes guardadas en IndexedDB.</p>`;
        return;
      }
      host.innerHTML = items.map((item) => `
        <div class="sk-row" style="justify-content:space-between;gap:4px;padding:4px 6px;border:1px solid rgba(148,163,184,.18);border-radius:6px;background:rgba(15,23,42,.55);">
          <div style="display:flex;align-items:center;gap:6px;min-width:0;">
            <span style="width:12px;height:12px;border-radius:3px;background:linear-gradient(135deg,${item.primary} 50%,${item.secondary} 50%);flex-shrink:0;"></span>
            <div style="min-width:0;">
              <div style="font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.name)}</div>
              <div style="font-size:9.5px;color:#94a3b8;">${item.decalsCount} capa(s)</div>
            </div>
          </div>
          <div class="sk-row" style="gap:3px;flex-shrink:0;">
            <button type="button" data-recent-open="${item.id}" class="sk-btn sk-btn-sm" style="padding:2px 6px;font-size:9.5px;" title="Reabrir diseño completo">Reabrir</button>
            <button type="button" data-recent-reuse="${item.id}" class="sk-btn sk-btn-sm" style="padding:2px 6px;font-size:9.5px;" title="Reutilizar colores y logos en el coche actual">Reutilizar</button>
          </div>
        </div>
      `).join("");

      host.querySelectorAll<HTMLButtonElement>("[data-recent-open]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = items.find((i) => i.id === btn.dataset.recentOpen);
          if (!found) return;
          pushUndoSnapshot();
          Object.assign(state, JSON.parse(JSON.stringify(found.state)));
          scheduleRender();
          setStatus(`Reabierta skin "${found.name}".`, "ok");
        });
      });
      host.querySelectorAll<HTMLButtonElement>("[data-recent-reuse]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = items.find((i) => i.id === btn.dataset.recentReuse);
          if (!found) return;
          pushUndoSnapshot();
          state.palette = { ...found.state.palette };
          const clonedDecals = (found.state.decals || []).map((d, i) => ({ ...d, id: `reuse-${Date.now()}-${i}` }));
          state.decals = [...state.decals, ...clonedDecals];
          scheduleRender();
          setStatus(`Reutilizados colores y ${clonedDecals.length} logo(s) de "${found.name}".`, "ok");
        });
      });
    } catch {
      host.innerHTML = `<p class="sk-help" style="margin:0;">IndexedDB no disponible en este navegador.</p>`;
    }
  }

  byId<HTMLButtonElement>("skSaveRecentSkinBtn")?.addEventListener("click", () => {
    void saveCurrentToRecentSkins();
  });
  void renderRecentSkinsList();

  byId<HTMLButtonElement>("skPatExportJsonBtn")?.addEventListener("click", () => {
    const payload = {
      schema: "mmt-patterns-feedback-v1",
      exportedAt: new Date().toISOString(),
      favorites: patFeedback.favorites,
      usageCounts: patFeedback.usageCounts,
      customRecipes: patFeedback.customRecipes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mmt-patterns-pack-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatus(`Paquete JSON exportado (${patFeedback.customRecipes.length} recetas propias · ${patFeedback.favorites.length} favoritos).`, "ok");
  });

  byId<HTMLInputElement>("skPatImportJsonInput")?.addEventListener("change", async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      await validateUploadFile(file, "project");
      const raw = JSON.parse(await file.text()) as Partial<PatternFeedbackState>;
      let added = 0;
      if (Array.isArray(raw.customRecipes)) {
        const existingIds = new Set(patFeedback.customRecipes.map((r) => r.id));
        for (const r of raw.customRecipes) {
          if (r && typeof r.id === "string" && typeof r.label === "string" && !existingIds.has(r.id)) {
            patFeedback.customRecipes.push(r);
            existingIds.add(r.id);
            added++;
          }
        }
      }
      if (Array.isArray(raw.favorites)) {
        for (const f of raw.favorites) {
          if (typeof f === "string" && !patFeedback.favorites.includes(f)) patFeedback.favorites.push(f);
        }
      }
      await savePatternFeedbackState(patFeedback);
      renderPatternGallery();
      setStatus(`Paquete JSON importado en IndexedDB: ${added} nueva(s) recetas añadidas.`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error importando paquete JSON de patrones.", "err");
    }
  });

  function renderPsdPatternSelector(): void {
    const box = byId<HTMLElement>("skPsdPatternsBox");
    const sel = byId<HTMLSelectElement>("skPsdPatternSelect");
    if (!box || !sel) return;
    const patterns = loadedTemplate?.carPatterns;
    if (!patterns || patterns.length === 0) {
      box.classList.add("sk-hidden");
      return;
    }
    box.classList.remove("sk-hidden");
    const opts = [
      `<option value="">— Usar patrones MMT (${state.pattern}) —</option>`,
      ...patterns.map((p) => `<option value="${escapeHtml(p.name)}">${escapeHtml(p.label)}</option>`),
    ];
    sel.innerHTML = opts.join("");
    sel.value = state.psdPatternName || "";
  }

  const ZONE_DOT_COLORS: Record<ZoneKey, string> = {
    hood: "#38bdf8",
    roof: "#818cf8",
    leftSide: "#10b981",
    rightSide: "#10b981",
    rearWing: "#c084fc",
    frontBumper: "#fb923c",
    rearBumper: "#f472b6",
    mirrors: "#fbbf24",
    numberPlateLeft: "#ef4444",
    numberPlateRight: "#ef4444",
  };

  function syncZonePaintBox(): void {
    const box = byId<HTMLElement>("skZonePaintBox");
    const title = byId<HTMLElement>("skZonePaintTitle");
    const colIn = byId<HTMLInputElement>("skZonePaintColor");
    const finSel = byId<HTMLSelectElement>("skZonePaintFinish");
    const mirrorBtn = byId<HTMLButtonElement>("skZoneMirrorBtn");
    if (!box || !title || !colIn || !finSel) return;

    const zk = selectedZone && !state.zones[selectedZone]?.restricted ? selectedZone : "hood";
    const z = state.zones[zk];
    if (!z) return;
    const ov = state.zoneOverrides?.[zk];
    title.textContent = `Pieza: ${z.label}`;
    colIn.value = ov?.color || state.palette.primary;
    finSel.value = ov?.finish || "";
    if (mirrorBtn) {
      mirrorBtn.classList.toggle("sk-hidden", zk !== "leftSide" && zk !== "rightSide");
    }
  }

  function renderZoneList(): void {
    const host = byId<HTMLElement>("skZoneList");
    if (!host) return;
    host.innerHTML = Object.values(state.zones)
      .map((z) => {
        const active = selectedZone === z.key ? " is-active" : "";
        const rest = z.restricted ? " is-restricted" : "";
        const dotCol = ZONE_DOT_COLORS[z.key] || "#38bdf8";
        const ov = state.zoneOverrides?.[z.key];
        const swatch = ov?.color
          ? `<span style="width:11px;height:11px;border-radius:3px;background:${ov.color};border:1px solid rgba(255,255,255,0.45);display:inline-block;"></span>`
          : "";
        const badge = z.restricted
          ? `<span class="sk-tag sk-tag-warn">Fija</span>`
          : ov?.finish
            ? `<span class="sk-tag sk-tag-ok">${ov.finish}</span>`
            : z.detectedConfidence
              ? `<span class="sk-tag sk-tag-ok">${Math.round(z.detectedConfidence * 100)}%</span>`
              : `<span class="sk-tag">${Math.round(z.w * 100)}×${Math.round(z.h * 100)}</span>`;
        return `<div class="sk-list-item${active}${rest}" data-select-zone="${z.key}"><span style="display:inline-flex;align-items:center;gap:6px;"><i style="width:8px;height:8px;border-radius:99px;background:${dotCol};display:inline-block;flex-shrink:0;"></i>${escapeHtml(z.label)}</span><span style="display:inline-flex;align-items:center;gap:5px;">${swatch}${badge}</span></div>`;
      })
      .join("");

    host.querySelectorAll<HTMLElement>("[data-select-zone]").forEach((el) => {
      el.addEventListener("click", () => {
        selectedZone = el.dataset.selectZone as ZoneKey;
        selectedDecalId = null;
        renderZoneList();
        syncZonePaintBox();
        renderDecalList();
        scheduleRender();
      });
    });
    syncZonePaintBox();
  }

  function renderDecalList(): void {
    const host = byId<HTMLElement>("skDecalList");
    if (!host) return;
    if (state.decals.length === 0) {
      host.innerHTML = `<p class="sk-help">No hay capas activas. Añade un Default Stamp, capa oficial iRacing o logo.</p>`;
      return;
    }
    host.innerHTML = state.decals
      .map((d, idx) => {
        const active = selectedDecalId === d.id ? " is-active" : "";
        const hidden = d.opacity <= 0.001;
        const sym = d.mirrorX ? `<span class="sk-tag sk-tag-ok">L↔R</span>` : `<span class="sk-tag">1×</span>`;
        return `<div class="sk-list-item${active}" data-select-decal="${d.id}" style="gap:6px;${hidden ? "opacity:0.48;" : ""}">
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(d.name)}</span>
          <span style="display:inline-flex;align-items:center;gap:3px;flex-shrink:0;">
            ${sym}
            <button type="button" class="sk-btn sk-btn-sm" data-decal-eye="${d.id}" title="${hidden ? "Mostrar capa" : "Ocultar capa"}" style="padding:1px 5px;font-size:11px;">${hidden ? "🙈" : "👁"}</button>
            <button type="button" class="sk-btn sk-btn-sm" data-decal-up="${idx}" title="Subir capa" style="padding:1px 4px;font-size:10px;" ${idx === state.decals.length - 1 ? "disabled" : ""}>▲</button>
            <button type="button" class="sk-btn sk-btn-sm" data-decal-dn="${idx}" title="Bajar capa" style="padding:1px 4px;font-size:10px;" ${idx === 0 ? "disabled" : ""}>▼</button>
          </span>
        </div>`;
      })
      .join("");

    host.querySelectorAll<HTMLElement>("[data-select-decal]").forEach((el) => {
      el.addEventListener("click", (ev) => {
        if ((ev.target as HTMLElement | null)?.closest("button")) return;
        selectedDecalId = el.dataset.selectDecal || null;
        selectedZone = null;
        renderZoneList();
        renderDecalList();
        renderDecalEditor();
        scheduleRender();
      });
    });

    host.querySelectorAll<HTMLButtonElement>("[data-decal-eye]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const d = state.decals.find((item) => item.id === btn.dataset.decalEye);
        if (!d) return;
        d.opacity = d.opacity <= 0.001 ? 1 : 0;
        renderDecalList();
        renderDecalEditor();
        scheduleRender();
      });
    });

    host.querySelectorAll<HTMLButtonElement>("[data-decal-up]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const idx = Number(btn.dataset.decalUp);
        if (idx >= 0 && idx < state.decals.length - 1) {
          const tmp = state.decals[idx];
          state.decals[idx] = state.decals[idx + 1];
          state.decals[idx + 1] = tmp;
          renderDecalList();
          scheduleRender();
        }
      });
    });

    host.querySelectorAll<HTMLButtonElement>("[data-decal-dn]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const idx = Number(btn.dataset.decalDn);
        if (idx > 0 && idx < state.decals.length) {
          const tmp = state.decals[idx];
          state.decals[idx] = state.decals[idx - 1];
          state.decals[idx - 1] = tmp;
          renderDecalList();
          scheduleRender();
        }
      });
    });
  }

  function renderDecalEditor(): void {
    const box = byId<HTMLElement>("skDecalEditor");
    if (!box) return;
    const decal = state.decals.find((d) => d.id === selectedDecalId);
    if (!decal) {
      box.innerHTML = `<p class="sk-help">Selecciona un logo de la lista (o haz clic sobre él en el mapa UV) para ajustar posición, escala, rotación y simetría.</p>`;
      return;
    }

    const VISIBLE_ZONES: Array<{ key: ZoneKey; label: string }> = [
      { key: "hood", label: "Capó" },
      { key: "roof", label: "Techo" },
      { key: "leftSide", label: "Lateral Izq." },
      { key: "rightSide", label: "Lateral Der." },
      { key: "rearWing", label: "Alerón Trasero" },
      { key: "frontBumper", label: "Parachoques Delantero" },
      { key: "rearBumper", label: "Parachoques Trasero" },
    ];
    const currentZoneEntry = VISIBLE_ZONES.find(({ key }) => {
      const z = state.zones[key];
      return z && decal.x >= z.x && decal.x <= z.x + z.w && decal.y >= z.y && decal.y <= z.y + z.h;
    });
    const scaleUiPct = Math.max(10, Math.min(300, Math.round((decal.scale / 0.25) * 100)));

    box.innerHTML = `
      <div class="sk-row" style="gap:5px;margin-bottom:4px;">
        <select id="skDecZoneSelect" class="sk-select" style="flex:1;font-size:11px;" aria-label="Zona visible del logo">
          <option value="">Zona libre (${Math.round(decal.x * 100)}%, ${Math.round(decal.y * 100)}%)</option>
          ${VISIBLE_ZONES.map((z) => `<option value="${z.key}" ${currentZoneEntry?.key === z.key ? "selected" : ""}>Zona: ${z.label}</option>`).join("")}
        </select>
      </div>
      <div class="sk-row" style="gap:5px;margin-bottom:4px;">
        <button type="button" id="skDecScaleDown" class="sk-btn sk-btn-sm" style="flex:1;" title="Hacer más pequeño (-)">− Más pequeño</button>
        <button type="button" id="skDecScaleUp" class="sk-btn sk-btn-sm sk-btn-primary" style="flex:1;" title="Hacer más grande (+)">+ Más grande</button>
      </div>
      <div class="sk-grid-2">
        <label class="sk-label">X (${Math.round(decal.x * 100)}%)<input id="skDecX" type="range" min="2" max="98" value="${Math.round(decal.x * 100)}" /></label>
        <label class="sk-label">Y (${Math.round(decal.y * 100)}%)<input id="skDecY" type="range" min="2" max="98" value="${Math.round(decal.y * 100)}" /></label>
        <label class="sk-label">Escala (${scaleUiPct}%)<input id="skDecScale" type="range" min="10" max="300" step="2" value="${scaleUiPct}" /></label>
        <label class="sk-label">Rotación (${Math.round(decal.rotation)}°)<input id="skDecRot" type="range" min="-180" max="180" value="${Math.round(decal.rotation)}" /></label>
        <label class="sk-label" style="grid-column:1 / -1;">Opacidad (${Math.round(decal.opacity * 100)}%)<input id="skDecOpacity" type="range" min="10" max="100" step="2" value="${Math.round(decal.opacity * 100)}" /></label>
      </div>
      <div class="sk-finish-grid" style="margin-top:4px;">
        <button type="button" id="skDecRotM90" class="sk-btn sk-btn-sm" title="Rotar -90°">↺ -90°</button>
        <button type="button" id="skDecRotP90" class="sk-btn sk-btn-sm" title="Rotar +90°">↻ +90°</button>
        <button type="button" id="skDecRot180" class="sk-btn sk-btn-sm" title="Girar 180°">⇅ 180°</button>
        <button type="button" id="skDecFlipBtn" class="sk-btn sk-btn-sm" title="Espejar horizontalmente">⇄ Espejo H</button>
        <button type="button" id="skDecFlipVBtn" class="sk-btn sk-btn-sm" title="Espejar verticalmente">⇵ Espejo V</button>
        <button type="button" id="skDecUpBtn" class="sk-btn sk-btn-sm" title="Subir orden de capa">▲ Subir</button>
        <button type="button" id="skDecDownBtn" class="sk-btn sk-btn-sm" title="Bajar orden de capa">▼ Bajar</button>
        <button type="button" id="skDecCenterBtn" class="sk-btn sk-btn-sm" title="Centrar en su zona UV">⌖ Centrar</button>
        <button type="button" id="skDecFitBtn" class="sk-btn sk-btn-sm" title="Auto-ajustar escala al 80% de la zona">⤢ Auto-Fit</button>
      </div>
      <div class="sk-row">
        <label class="sk-color-item" style="flex:1;"><span>Color</span><input id="skDecColor" type="color" value="${decal.color}" /></label>
        <label class="sk-row" style="font-size:11.5px;cursor:pointer;"><input id="skDecMirror" type="checkbox" ${decal.mirrorX ? "checked" : ""} /> Simetría L/R</label>
      </div>
      <div class="sk-row">
        <button type="button" id="skDecMirrorCopyBtn" class="sk-btn sk-btn-sm" style="flex:1;" title="Duplica en el lateral opuesto con lectura correcta">⇄ Lado opuesto</button>
        <button type="button" id="skDecDup" class="sk-btn sk-btn-sm" style="flex:1;">Clonar</button>
        <button type="button" id="skDecDel" class="sk-btn sk-btn-sm sk-btn-danger" style="flex:1;">Eliminar</button>
      </div>
    `;

    const normDeg = (deg: number) => {
      let a = ((deg + 180) % 360 + 360) % 360 - 180;
      if (a === -180) a = 180;
      return Math.round(a);
    };
    const commitDecalAdjust = () => {
      pushUndoSnapshot();
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
    };
    byId<HTMLButtonElement>("skDecRotM90")?.addEventListener("click", () => {
      decal.rotation = normDeg(decal.rotation - 90);
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecRotP90")?.addEventListener("click", () => {
      decal.rotation = normDeg(decal.rotation + 90);
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecRot180")?.addEventListener("click", () => {
      decal.rotation = normDeg(decal.rotation + 180);
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecFlipBtn")?.addEventListener("click", () => {
      decal.flipX = !decal.flipX;
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecFlipVBtn")?.addEventListener("click", () => {
      decal.flipY = !decal.flipY;
      commitDecalAdjust();
    });
    byId<HTMLInputElement>("skDecOpacity")?.addEventListener("input", (e) => {
      decal.opacity = Math.max(0.1, Math.min(1, Number((e.currentTarget as HTMLInputElement).value) / 100));
      scheduleRender();
      glEngine.requestRender();
    });
    byId<HTMLButtonElement>("skDecUpBtn")?.addEventListener("click", () => {
      const idx = state.decals.findIndex((d) => d.id === decal.id);
      if (idx >= 0 && idx < state.decals.length - 1) {
        [state.decals[idx], state.decals[idx + 1]] = [state.decals[idx + 1], state.decals[idx]];
        renderDecalList();
        commitDecalAdjust();
      }
    });
    byId<HTMLButtonElement>("skDecDownBtn")?.addEventListener("click", () => {
      const idx = state.decals.findIndex((d) => d.id === decal.id);
      if (idx > 0) {
        [state.decals[idx - 1], state.decals[idx]] = [state.decals[idx], state.decals[idx - 1]];
        renderDecalList();
        commitDecalAdjust();
      }
    });
    byId<HTMLButtonElement>("skDecCenterBtn")?.addEventListener("click", () => {
      const hitZone = Object.values(state.zones).find(
        (z) => decal.x >= z.x && decal.x <= z.x + z.w && decal.y >= z.y && decal.y <= z.y + z.h,
      );
      if (hitZone) {
        decal.x = hitZone.x + hitZone.w * 0.5;
        decal.y = hitZone.y + hitZone.h * 0.5;
      } else {
        decal.x = 0.5;
        decal.y = 0.5;
      }
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecFitBtn")?.addEventListener("click", () => {
      const hitZone = Object.values(state.zones).find(
        (z) => decal.x >= z.x && decal.x <= z.x + z.w && decal.y >= z.y && decal.y <= z.y + z.h,
      );
      if (hitZone) {
        decal.scale = Math.max(0.06, Math.min(0.42, Math.min(hitZone.w, hitZone.h) * 0.78));
      } else {
        decal.scale = 0.14;
      }
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecMirrorCopyBtn")?.addEventListener("click", () => {
      const lz = state.zones.leftSide;
      const rz = state.zones.rightSide;
      const inLeft = decal.x >= lz.x && decal.x <= lz.x + lz.w && decal.y >= lz.y && decal.y <= lz.y + lz.h;
      const inRight = decal.x >= rz.x && decal.x <= rz.x + rz.w && decal.y >= rz.y && decal.y <= rz.y + rz.h;
      let tx = 1 - decal.x;
      let ty = decal.y;
      let trot = normDeg(decal.rotation + 180);
      if (inLeft) {
        const relX = (decal.x - lz.x) / Math.max(0.01, lz.w);
        const relY = (decal.y - lz.y) / Math.max(0.01, lz.h);
        tx = rz.x + (1 - relX) * rz.w;
        ty = rz.y + (1 - relY) * rz.h;
        trot = normDeg(decal.rotation + 180);
      } else if (inRight) {
        const relX = (decal.x - rz.x) / Math.max(0.01, rz.w);
        const relY = (decal.y - rz.y) / Math.max(0.01, rz.h);
        tx = lz.x + (1 - relX) * lz.w;
        ty = lz.y + (1 - relY) * lz.h;
        trot = normDeg(decal.rotation + 180);
      }
      const copy: DecalLayer = {
        ...decal,
        id: `decal-opp-${Date.now()}`,
        name: `${decal.name} (opuesto)`,
        x: Math.max(0.03, Math.min(0.97, tx)),
        y: Math.max(0.03, Math.min(0.97, ty)),
        rotation: trot,
        mirrorX: false,
      };
      state.decals.push(copy);
      selectedDecalId = copy.id;
      pushUndoSnapshot();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
      setStatus("Capa duplicada en el lado opuesto con lectura natural.", "ok");
    });

    byId<HTMLSelectElement>("skDecZoneSelect")?.addEventListener("change", (e) => {
      const zKey = (e.target as HTMLSelectElement).value as ZoneKey | "";
      if (!zKey || !state.zones[zKey]) return;
      const z = state.zones[zKey];
      decal.x = z.x + z.w * 0.5;
      decal.y = z.y + z.h * 0.5;
      decal.rotation = zKey === "rightSide" ? 180 : 0;
      decal.scale = Math.max(0.05, Math.min(decal.scale, Math.max(z.w, z.h) * 0.78));
      commitDecalAdjust();
      setStatus(`Logo colocado dentro de la zona visible: ${z.label}.`, "ok");
    });
    byId<HTMLButtonElement>("skDecScaleDown")?.addEventListener("click", () => {
      decal.scale = Math.max(0.025, Number((decal.scale * 0.85).toFixed(4)));
      commitDecalAdjust();
    });
    byId<HTMLButtonElement>("skDecScaleUp")?.addEventListener("click", () => {
      decal.scale = Math.min(0.75, Number((decal.scale * 1.18).toFixed(4)));
      commitDecalAdjust();
    });

    const clampToActiveZone = () => {
      if (!currentZoneEntry) return;
      const z = state.zones[currentZoneEntry.key];
      if (!z) return;
      const padX = Math.min(z.w * 0.12, 0.02);
      const padY = Math.min(z.h * 0.12, 0.02);
      decal.x = Math.max(z.x + padX, Math.min(z.x + z.w - padX, decal.x));
      decal.y = Math.max(z.y + padY, Math.min(z.y + z.h - padY, decal.y));
    };

    byId<HTMLInputElement>("skDecX")?.addEventListener("input", (e) => {
      decal.x = Number((e.target as HTMLInputElement).value) / 100;
      clampToActiveZone();
      scheduleRender();
      glEngine.requestRender();
    });
    byId<HTMLInputElement>("skDecY")?.addEventListener("input", (e) => {
      decal.y = Number((e.target as HTMLInputElement).value) / 100;
      clampToActiveZone();
      scheduleRender();
      glEngine.requestRender();
    });
    byId<HTMLInputElement>("skDecScale")?.addEventListener("input", (e) => {
      const uiPct = Number((e.target as HTMLInputElement).value);
      decal.scale = Math.max(0.025, Math.min(0.75, (uiPct / 100) * 0.25));
      scheduleRender();
      glEngine.requestRender();
    });
    byId<HTMLInputElement>("skDecRot")?.addEventListener("input", (e) => {
      decal.rotation = Number((e.target as HTMLInputElement).value);
      scheduleRender();
    });
    byId<HTMLInputElement>("skDecColor")?.addEventListener("input", (e) => {
      decal.color = (e.target as HTMLInputElement).value;
      scheduleRender();
    });
    byId<HTMLInputElement>("skDecMirror")?.addEventListener("change", (e) => {
      decal.mirrorX = (e.target as HTMLInputElement).checked;
      renderDecalList();
      scheduleRender();
    });
    byId<HTMLButtonElement>("skDecDup")?.addEventListener("click", () => {
      const clone: DecalLayer = {
        ...decal,
        id: `decal-${Date.now()}`,
        name: `${decal.name} (copia)`,
        y: Math.min(0.92, decal.y + 0.05),
      };
      state.decals.push(clone);
      selectedDecalId = clone.id;
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
    });
    byId<HTMLButtonElement>("skDecDel")?.addEventListener("click", () => {
      state.decals = state.decals.filter((d) => d.id !== decal.id);
      selectedDecalId = state.decals[0]?.id ?? null;
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
    });
  }

  function renderSavedLibrary(): void {
    const host = byId<HTMLElement>("skSavedLibrary");
    if (!host) return;
    const lib = loadSavedLibrary();
    if (lib.length === 0) {
      host.innerHTML = `<p class="sk-help">Guarda tu diseño actual para reutilizarlo o adaptarlo a otros coches.</p>`;
      return;
    }
    host.innerHTML = lib
      .map(
        (item, idx) => `
        <div class="sk-list-item">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(item.name)}</span>
          <div class="sk-row">
            <button type="button" class="sk-btn sk-btn-sm" data-load-lib="${idx}">Cargar</button>
            <button type="button" class="sk-btn sk-btn-sm sk-btn-danger" data-del-lib="${idx}">×</button>
          </div>
        </div>`,
      )
      .join("");

    host.querySelectorAll<HTMLButtonElement>("[data-load-lib]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.loadLib);
        const target = lib[idx];
        if (!target) return;
        state = JSON.parse(JSON.stringify(target));
        selectedDecalId = state.decals[0]?.id ?? null;
        customPhotoShots = null;
        syncControlsFromState();
        scheduleRender();
        setStatus(`Diseño cargado: ${state.name}`, "ok");
      });
    });

    host.querySelectorAll<HTMLButtonElement>("[data-del-lib]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.delLib);
        lib.splice(idx, 1);
        localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(lib));
        renderSavedLibrary();
      });
    });
  }

  function renderPhotoGuide(): void {
    const host = byId<HTMLElement>("skPhotoGuideList");
    if (!host) return;
    const car = getCarById(state.carId);
    const shots = customPhotoShots ?? buildDefaultPhotoGuide(car, state);
    host.innerHTML = shots
      .map(
        (s) => `
        <div class="sk-shot-card">
          <strong>${escapeHtml(s.title)}</strong>
          <div>Archivo: <code>${escapeHtml(s.filename)}</code></div>
          <div><span style="color:var(--sk-muted)">Circuito:</span> ${escapeHtml(s.circuit)}</div>
          <div><span style="color:var(--sk-muted)">Luz/Clima:</span> ${escapeHtml(s.timeAndWeather)}</div>
          <div><span style="color:var(--sk-muted)">Cámara:</span> ${escapeHtml(s.cameraSetup)}</div>
          <ul>${s.checklist.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
        </div>`,
      )
      .join("");
  }

  function updateExportValidation(): void {
    const box = byId<HTMLElement>("skExportValidation");
    const car = getCarById(state.carId);
    const cid = sanitizeCustomerId(state.customerId);
    const isCustomNum = (state.numberMode || "sim-stamped") === "custom-number";

    const diffName = byId<HTMLElement>("skExportDiffuseName");
    if (diffName) diffName.textContent = `car_${cid}.tga`;
    const customNumName = byId<HTMLElement>("skExportCustomNumName");
    if (customNumName) customNumName.textContent = `car_num_${cid}.tga`;
    const specName = byId<HTMLElement>("skExportSpecName");
    if (specName) specName.textContent = `car_spec_${cid}.tga`;

    const customNumCard = byId<HTMLElement>("skExportCustomNumCard");
    if (customNumCard) customNumCard.classList.toggle("sk-hidden", !isCustomNum);

    const zipBtn = byId<HTMLButtonElement>("skExportZipBtn");
    if (zipBtn) {
      zipBtn.textContent = isCustomNum
        ? `Descargar Pack .ZIP (car_${cid} + car_num_${cid} + car_spec_${cid})`
        : `Descargar Pack .ZIP (car_${cid} + car_spec_${cid} + Carpeta iRacing)`;
    }

    const tpGuide = byId<HTMLElement>("skTradingPaintsGuide");
    if (tpGuide) {
      tpGuide.innerHTML = isCustomNum
        ? `
          <strong>Trading Paints · Dónde subir cada archivo (Modo Custom Number)</strong>
          <ul>
            <li>1. <strong>Sim-Stamped Number Paint:</strong> sube <code>car_${escapeHtml(cid)}.tga</code> (base limpia sin solapes).</li>
            <li>2. <strong>Custom Number Paint:</strong> sube <code>car_num_${escapeHtml(cid)}.tga</code> (con dorsal <strong>#${escapeHtml(state.customNumber)}</strong> estampado) y marca <em>"Hide car numbers"</em> en Trading Paints Downloader.</li>
            <li>3. <strong>Add spec map or decal layer:</strong> copia <code>car_spec_${escapeHtml(cid)}.tga</code> en <code>Documents\\iRacing\\paint\\${escapeHtml(car.iracingFolder)}\\</code>, abre el coche en iRacing y sube el <code>car_spec_${escapeHtml(cid)}.mip</code> generado.</li>
          </ul>
        `
        : `
          <strong>Trading Paints · Dónde subir cada archivo (Modo Oficial Sim-Stamped)</strong>
          <ul>
            <li>1. <strong>Sim-Stamped Number Paint:</strong> sube <code>car_${escapeHtml(cid)}.tga</code> en <a href="https://www.tradingpaints.com/my-paints" target="_blank" rel="noopener noreferrer" style="color:var(--sk-accent);">Trading Paints → Upload a paint</a> (placas laterales libres para iRacing).</li>
            <li>2. <strong>Add spec map or decal layer:</strong> copia <code>car_spec_${escapeHtml(cid)}.tga</code> en <code>Documents\\iRacing\\paint\\${escapeHtml(car.iracingFolder)}\\</code>, abre el coche en iRacing para generar <code>car_spec_${escapeHtml(cid)}.mip</code> y sube ese <code>.mip</code>.</li>
          </ul>
        `;
    }

    // Render live export previews so the user sees EXACTLY what Trading Paints will receive
    const diffPrev = byId<HTMLCanvasElement>("skExportDiffusePreview");
    if (diffPrev) {
      void renderSkinToCanvas(diffPrev, state, {
        size: 128,
        partsOverlayCanvas: loadedTemplate?.partsOverlayCanvas ?? null,
        psdPatternCanvas: getActivePsdPatternCanvas(),
        forExport: true,
        numberModeOverride: "sim-stamped",
      });
    }
    const customNumPrev = byId<HTMLCanvasElement>("skExportCustomNumPreview");
    if (customNumPrev && isCustomNum) {
      void renderSkinToCanvas(customNumPrev, state, {
        size: 128,
        partsOverlayCanvas: loadedTemplate?.partsOverlayCanvas ?? null,
        psdPatternCanvas: getActivePsdPatternCanvas(),
        forExport: true,
        numberModeOverride: "custom-number",
      });
    }
    const specPrev = byId<HTMLCanvasElement>("skExportSpecPreview");
    if (specPrev) {
      renderSpecMapToCanvas(specPrev, state, 128);
    }

    if (!box) return;
    const mbEstimate = state.resolution === 4096 ? "~48 MB por TGA (4K)" : "~12 MB por TGA (2K)";
    const cAccent = contrastRatio(state.palette.accent, state.palette.primary);
    const isSolidOnly =
      state.pattern === "freeform" &&
      state.decals.length === 0 &&
      (!state.strokes || state.strokes.length === 0);
    box.innerHTML = `
      <div>Ruta iRacing: <code style="color:var(--sk-accent)">Documents\\iRacing\\paint\\${escapeHtml(car.iracingFolder)}\\</code></div>
      <div>Resolución: <strong>${state.resolution}×${state.resolution}px</strong> (${mbEstimate}) · Contraste: <strong style="color:${cAccent >= 3 ? "#00e699" : "#fbbf24"}">${cAccent}:1</strong></div>
      ${isSolidOnly ? `<div style="margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(245,158,11,0.14);border:1px solid rgba(245,158,11,0.4);color:#fcd34d;">Aviso: el lienzo está en color sólido sin patrón ni decals. Elige un patrón en <strong>Diseño</strong> o pulsa <strong>Muntrume AI</strong> para pintar el coche completo antes de subirlo.</div>` : ""}
    `;
  }

  // Interactive UV canvas drag for selected zone / decal / pan / freeform brush
  let brushMode = false;
  let brushColor = "#00e699";
  let brushSize = 0.022;
  let brushMirror = true;
  let activeStroke: { color: string; size: number; mirrorX: boolean; points: Array<{ x: number; y: number }> } | null = null;

  let dragMode: "none" | "pan" | "zone-move" | "zone-resize" | "decal-move" | "decal-resize" | "brush" | "patch" = "none";
  let patchMode = false;
  let activePatchDecal: DecalLayer | null = null;
  let patchStartU = 0;
  let patchStartV = 0;
  let lastPatchCenter: { x: number; y: number } | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let origPanX = 0;
  let origPanY = 0;
  let origRect = { x: 0, y: 0, w: 0, h: 0 };

  function canvasUvCoords(e: PointerEvent): { u: number; v: number } {
    const rect = uvCanvas.getBoundingClientRect();
    return {
      u: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      v: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  uvCanvas.addEventListener("pointerdown", (e) => {
    if (viewMode !== "uv") return;
    const { u, v } = canvasUvCoords(e);
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    origPanX = uvPanX;
    origPanY = uvPanY;

    // 0a. Smart Logo Cover-Up Patch mode (drag a box over an old logo/text to cover it with sampled paint color)
    if (patchMode) {
      patchStartU = u;
      patchStartV = v;
      const sampleColor = sampleSurroundingPaintColor(u, v, 0.05, 0.04, state.palette.primary);
      activePatchDecal = {
        id: `patch-${Date.now()}`,
        name: "Parche tapa-logo",
        kind: "patch",
        color: sampleColor,
        x: u,
        y: v,
        scale: 0.04,
        patchH: 0.03,
        rotation: 0,
        opacity: 1,
        mirrorX: false,
      };
      state.decals.push(activePatchDecal);
      selectedDecalId = activePatchDecal.id;
      dragMode = "patch";
      uvCanvas.setPointerCapture(e.pointerId);
      scheduleRender();
      return;
    }

    // 0. Freeform Brush mode
    if (brushMode) {
      if (!Array.isArray(state.strokes)) state.strokes = [];
      activeStroke = { color: brushColor, size: brushSize, mirrorX: brushMirror, points: [{ x: u, y: v }] };
      state.strokes.push(activeStroke);
      dragMode = "brush";
      uvCanvas.setPointerCapture(e.pointerId);
      scheduleRender();
      return;
    }

    // 1. Check resize handle of selected decal first (so resizing never gets stolen by zone/pan)
    if (selectedDecalId) {
      const selD = state.decals.find((item) => item.id === selectedDecalId);
      if (selD && selD.scale < 0.95) {
        const halfW = selD.scale * 0.5;
        const halfH = Math.max(0.035, selD.scale * 0.35);
        const rad = (selD.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const hx = selD.x + halfW * cos - halfH * sin;
        const hy = selD.y + halfW * sin + halfH * cos;
        if (Math.hypot(u - hx, v - hy) < 0.038) {
          dragMode = "decal-resize" as typeof dragMode;
          origRect = { x: selD.x, y: selD.y, w: selD.scale, h: selD.scale };
          uvCanvas.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // 1b. Check resize handle of selected zone
    if (showZonesOverlay && selectedZone) {
      const z = state.zones[selectedZone];
      if (Math.hypot(u - (z.x + z.w), v - (z.y + z.h)) < 0.03) {
        dragMode = "zone-resize";
        origRect = { x: z.x, y: z.y, w: z.w, h: z.h };
        uvCanvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 2. Check decal hit (supports rotation, mirrorX copy, and generous clickable box for small logos)
    for (let i = state.decals.length - 1; i >= 0; i--) {
      const d = state.decals[i];
      if (d.scale >= 0.95) continue; // Full-UV official overlay layers stay locked in place
      const halfW = Math.max(0.045, d.scale * 0.55);
      const halfH = Math.max(0.045, d.scale * 0.55);
      const candidates = d.mirrorX
        ? [
            { x: d.x, y: d.y, rot: d.rotation, mirrored: false },
            { x: 1 - d.x, y: d.y, rot: -d.rotation, mirrored: true },
          ]
        : [{ x: d.x, y: d.y, rot: d.rotation, mirrored: false }];
      let hit = false;
      for (const c of candidates) {
        const rad = (-c.rot * Math.PI) / 180;
        const dx = u - c.x;
        const dy = v - c.y;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
        if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfH) {
          hit = true;
          break;
        }
      }
      if (hit) {
        selectedDecalId = d.id;
        selectedZone = null;
        dragMode = "decal-move";
        origRect = { x: d.x, y: d.y, w: d.scale, h: 0 };
        renderZoneList();
        renderDecalList();
        renderDecalEditor();
        uvCanvas.setPointerCapture(e.pointerId);
        scheduleRender();
        return;
      }
    }

    // 3. Check zone hit
    if (showZonesOverlay) {
      for (const z of Object.values(state.zones)) {
        if (u >= z.x && u <= z.x + z.w && v >= z.y && v <= z.y + z.h) {
          selectedZone = z.key;
          selectedDecalId = null;
          dragMode = "zone-move";
          origRect = { x: z.x, y: z.y, w: z.w, h: z.h };
          renderZoneList();
          renderDecalList();
          renderDecalEditor();
          uvCanvas.setPointerCapture(e.pointerId);
          scheduleRender();
          return;
        }
      }
    }

    dragMode = "pan";
    uvCanvas.setPointerCapture(e.pointerId);
  });

  uvCanvas.addEventListener("pointermove", (e) => {
    if (dragMode === "none") return;
    const rect = uvCanvas.getBoundingClientRect();
    const du = (e.clientX - dragStartX) / rect.width;
    const dv = (e.clientY - dragStartY) / rect.height;

    if (dragMode === "patch" && activePatchDecal) {
      const { u, v } = canvasUvCoords(e);
      const pw = Math.max(0.025, Math.abs(u - patchStartU));
      const ph = Math.max(0.02, Math.abs(v - patchStartV));
      activePatchDecal.x = (u + patchStartU) / 2;
      activePatchDecal.y = (v + patchStartV) / 2;
      activePatchDecal.scale = Math.min(0.85, pw);
      activePatchDecal.patchH = Math.min(0.85, ph);
      activePatchDecal.color = sampleSurroundingPaintColor(activePatchDecal.x, activePatchDecal.y, pw, ph, state.palette.primary);
      lastPatchCenter = { x: activePatchDecal.x, y: activePatchDecal.y };
      scheduleRender();
    } else if (dragMode === "brush" && activeStroke) {
      const { u, v } = canvasUvCoords(e);
      activeStroke.points.push({ x: u, y: v });
      scheduleRender();
    } else if (dragMode === "pan") {
      uvPanX = origPanX + (e.clientX - dragStartX);
      uvPanY = origPanY + (e.clientY - dragStartY);
      applyUvTransform();
    } else if (dragMode === "zone-move" && selectedZone) {
      const z = state.zones[selectedZone];
      z.x = Math.max(0, Math.min(1 - z.w, origRect.x + du));
      z.y = Math.max(0, Math.min(1 - z.h, origRect.y + dv));
      scheduleRender();
    } else if (dragMode === "zone-resize" && selectedZone) {
      const z = state.zones[selectedZone];
      z.w = Math.max(0.05, Math.min(1 - z.x, origRect.w + du));
      z.h = Math.max(0.04, Math.min(1 - z.y, origRect.h + dv));
      scheduleRender();
    } else if (dragMode === "decal-move" && selectedDecalId) {
      const d = state.decals.find((item) => item.id === selectedDecalId);
      if (d) {
        d.x = Math.max(0.02, Math.min(0.98, origRect.x + du));
        d.y = Math.max(0.02, Math.min(0.98, origRect.y + dv));
        scheduleRender();
      }
    } else if (dragMode === "decal-resize" && selectedDecalId) {
      const d = state.decals.find((item) => item.id === selectedDecalId);
      if (d) {
        const delta = Math.max(du, dv) * 1.8;
        d.scale = Math.max(0.04, Math.min(0.85, origRect.w + delta));
        scheduleRender();
      }
    }
  });

  function getEffectiveNumberPlateBoxes(): Array<{ x: number; y: number; w: number; h: number }> {
    if (workerRestrictedPlates.length > 0) return workerRestrictedPlates;
    const boxes: Array<{ x: number; y: number; w: number; h: number }> = [];
    const l = state.zones.leftSide;
    const r = state.zones.rightSide;
    const h = state.zones.hood;
    if (l) boxes.push({ x: l.x + l.w * 0.34, y: l.y + l.h * 0.16, w: l.w * 0.24, h: l.h * 0.56 });
    if (r) boxes.push({ x: r.x + r.w * 0.34, y: r.y + r.h * 0.16, w: r.w * 0.24, h: r.h * 0.56 });
    if (h) boxes.push({ x: h.x + h.w * 0.32, y: h.y + h.h * 0.14, w: h.w * 0.36, h: h.h * 0.24 });
    return boxes;
  }

  // Anti-overlap collision check so logos/decals NEVER stack on top of each other or official iRacing number plates
  function doesDecalCollide(x: number, y: number, scale: number, excludeId?: string): boolean {
    const hw = Math.max(0.028, scale * 0.38);
    const hh = Math.max(0.022, scale * 0.28);
    for (const other of state.decals) {
      if (other.id === excludeId || other.scale >= 0.95 || other.kind === "patch") continue;
      const ohw = Math.max(0.028, other.scale * 0.38);
      const ohh = Math.max(0.022, other.scale * 0.28);
      if (Math.abs(x - other.x) < hw + ohw && Math.abs(y - other.y) < hh + ohh) return true;
      if (other.mirrorX) {
        const mx = 1 - other.x;
        if (Math.abs(x - mx) < hw + ohw && Math.abs(y - other.y) < hh + ohh) return true;
      }
    }
    const plates = getEffectiveNumberPlateBoxes();
    for (const plate of plates) {
      const pcx = plate.x + plate.w * 0.5;
      const pcy = plate.y + plate.h * 0.5;
      if (Math.abs(x - pcx) < hw + plate.w * 0.52 && Math.abs(y - pcy) < hh + plate.h * 0.52) return true;
    }
    return false;
  }

  function resolveRaceSafePlacement(
    choice: string,
    scaleHint?: number,
    excludeId?: string,
  ): { x: number; y: number; scale: number; rotation: number; mirrorX: boolean; zoneHint: ZoneKey; zoneLabel: string } {
    const zoneLabels: Partial<Record<ZoneKey, string>> = {
      hood: "Capó",
      roof: "Techo",
      leftSide: "Laterales L/R",
      rightSide: "Lateral Der.",
      rearWing: "Alerón Trasero",
      frontBumper: "Morro / Paragolpes Del.",
      rearBumper: "Paragolpes Trasero",
      mirrors: "Retrovisores",
    };
    const hoodCx = state.zones.hood.x + state.zones.hood.w * 0.5;
    const roofCx = state.zones.roof.x + state.zones.roof.w * 0.5;
    const topRot = hoodCx < roofCx - 0.04 ? 90 : hoodCx > roofCx + 0.04 ? -90 : 0;
    const rightInv =
      state.zones.rightSide.y + state.zones.rightSide.h * 0.5 <
      state.zones.leftSide.y + state.zones.leftSide.h * 0.5;

    const order: ZoneKey[] =
      choice === "sides"
        ? ["leftSide", "hood", "rearWing", "roof"]
        : choice === "hood" || choice === "roof" || choice === "rearWing" || choice === "frontBumper" || choice === "rearBumper"
          ? [choice, "hood", "leftSide", "rearWing", "roof", "frontBumper", "rearBumper"]
          : ["hood", "leftSide", "rearWing", "roof", "frontBumper", "rearBumper"];

    const uniqueOrder = Array.from(new Set(order));
    for (const zk of uniqueOrder) {
      const zRect = state.zones[zk];
      if (!zRect || zRect.restricted) continue;
      const rot =
        zk === "hood" || zk === "roof"
          ? topRot
          : zk === "rightSide" && rightInv
            ? 180
            : (zk === "frontBumper" || zk === "rearBumper") && zRect.h > zRect.w * 1.25
              ? topRot || 90
              : 0;
      const spanAxis = Math.abs(Math.sin((rot * Math.PI) / 180)) > 0.7 ? zRect.h : zRect.w;
      const safeScale = Number(
        Math.min(0.22, Math.max(0.085, scaleHint ?? spanAxis * 0.58)).toFixed(3),
      );
      const mirrorX = zk === "leftSide";

      // Candidate anchors tuned for race-camera visibility (avoiding center-door number plate on leftSide and upper-hood plate on hood)
      const anchors: Array<[number, number]> =
        zk === "leftSide"
          ? [
              [zRect.x + zRect.w * 0.72, zRect.y + zRect.h * 0.48],
              [zRect.x + zRect.w * 0.2, zRect.y + zRect.h * 0.5],
              [zRect.x + zRect.w * 0.78, zRect.y + zRect.h * 0.3],
              [zRect.x + zRect.w * 0.5, zRect.y + zRect.h * 0.78],
            ]
          : zk === "hood"
            ? [
                [zRect.x + zRect.w * 0.5, zRect.y + zRect.h * 0.64],
                [zRect.x + zRect.w * 0.5, zRect.y + zRect.h * 0.45],
                [zRect.x + zRect.w * 0.28, zRect.y + zRect.h * 0.62],
                [zRect.x + zRect.w * 0.72, zRect.y + zRect.h * 0.62],
              ]
            : [
                [zRect.x + zRect.w * 0.5, zRect.y + zRect.h * 0.5],
                [zRect.x + zRect.w * 0.32, zRect.y + zRect.h * 0.5],
                [zRect.x + zRect.w * 0.68, zRect.y + zRect.h * 0.5],
                [zRect.x + zRect.w * 0.5, zRect.y + zRect.h * 0.32],
                [zRect.x + zRect.w * 0.5, zRect.y + zRect.h * 0.68],
              ];

      for (const [ax, ay] of anchors) {
        const spot = findFreeDecalSpot(ax, ay, safeScale, zRect, excludeId);
        if (!doesDecalCollide(spot.x, spot.y, safeScale, excludeId)) {
          return {
            x: spot.x,
            y: spot.y,
            scale: safeScale,
            rotation: rot,
            mirrorX,
            zoneHint: zk,
            zoneLabel: zoneLabels[zk] || zk,
          };
        }
      }
    }

    const fallbackRect = state.zones.hood;
    return {
      x: Number((fallbackRect.x + fallbackRect.w * 0.5).toFixed(3)),
      y: Number((fallbackRect.y + fallbackRect.h * 0.65).toFixed(3)),
      scale: 0.13,
      rotation: topRot,
      mirrorX: false,
      zoneHint: "hood",
      zoneLabel: "Capó",
    };
  }

  function findFreeDecalSpot(
    baseX: number,
    baseY: number,
    scale: number,
    rect?: { x: number; y: number; w: number; h: number },
    excludeId?: string,
  ): { x: number; y: number; shifted: boolean } {
    if (!doesDecalCollide(baseX, baseY, scale, excludeId)) {
      return { x: Number(baseX.toFixed(3)), y: Number(baseY.toFixed(3)), shifted: false };
    }
    const minX = rect ? rect.x + 0.02 : 0.04;
    const maxX = rect ? rect.x + rect.w - 0.02 : 0.96;
    const minY = rect ? rect.y + 0.02 : 0.04;
    const maxY = rect ? rect.y + rect.h - 0.02 : 0.96;
    const step = Math.max(0.035, scale * 0.45);
    const offsets: Array<[number, number]> = [
      [step, 0], [-step, 0], [0, step], [0, -step],
      [step, step], [-step, step], [step, -step], [-step, -step],
      [step * 2, 0], [-step * 2, 0], [0, step * 2], [0, -step * 2],
    ];
    for (const [dx, dy] of offsets) {
      const cx = Math.max(minX, Math.min(maxX, baseX + dx));
      const cy = Math.max(minY, Math.min(maxY, baseY + dy));
      if (!doesDecalCollide(cx, cy, scale, excludeId)) {
        return { x: Number(cx.toFixed(3)), y: Number(cy.toFixed(3)), shifted: true };
      }
    }
    return { x: Number(baseX.toFixed(3)), y: Number(baseY.toFixed(3)), shifted: true };
  }

  const endUvDrag = () => {
    if (dragMode === "zone-move" || dragMode === "zone-resize") renderZoneList();
    if (dragMode === "decal-move" && selectedDecalId) {
      const d = state.decals.find((item) => item.id === selectedDecalId);
      if (d && d.scale < 0.95 && doesDecalCollide(d.x, d.y, d.scale, d.id)) {
        const free = findFreeDecalSpot(d.x, d.y, d.scale, undefined, d.id);
        if (!doesDecalCollide(free.x, free.y, d.scale, d.id)) {
          d.x = free.x;
          d.y = free.y;
        } else {
          d.x = origRect.x;
          d.y = origRect.y;
        }
        scheduleRender();
        setStatus("Anti-solapamiento: no se permite tapar otro logo ni la placa de dorsal.", "neutral");
      }
      renderDecalEditor();
    } else if (dragMode === "decal-resize") {
      renderDecalEditor();
    } else if (dragMode === "patch" && activePatchDecal) {
      activePatchDecal = null;
      patchMode = false;
      const pmBtn = byId<HTMLButtonElement>("skPatchModeBtn");
      if (pmBtn) {
        pmBtn.classList.remove("is-active");
        pmBtn.textContent = "🩹 Tapar logo / texto";
      }
      uvCanvas.style.cursor = "";
      renderDecalList();
      renderDecalEditor();
      setStatus("Parche tapa-logo creado · Ahora puedes colocar un logo o texto nuevo encima (o ajustar su color a la derecha)", "ok");
    }
    activeStroke = null;
    dragMode = "none";
  };
  uvCanvas.addEventListener("pointerup", endUvDrag);
  uvCanvas.addEventListener("pointercancel", endUvDrag);

  // Precision keyboard nudge for selected decal (Arrows + Shift, Delete to remove)
  window.addEventListener("keydown", (e) => {
    if (!selectedDecalId) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const d = state.decals.find((item) => item.id === selectedDecalId);
    if (!d || d.scale >= 0.95) return;
    const step = e.shiftKey ? 0.02 : 0.005;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      d.x = Math.max(0.02, d.x - step);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      d.x = Math.min(0.98, d.x + step);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      d.y = Math.max(0.02, d.y - step);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      d.y = Math.min(0.98, d.y + step);
    } else if (e.key === "Delete") {
      e.preventDefault();
      state.decals = state.decals.filter((item) => item.id !== d.id);
      selectedDecalId = null;
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      return;
    } else {
      return;
    }
    renderDecalEditor();
    scheduleRender();
  });

  byId<HTMLElement>("skCanvasWrap")?.addEventListener(
    "wheel",
    (e) => {
      if (viewMode === "3d") return;
      e.preventDefault();
      uvZoom = Math.max(0.5, Math.min(3.0, uvZoom * (e.deltaY < 0 ? 1.1 : 0.91)));
      applyUvTransform();
    },
    { passive: false },
  );

  // Bind Top & Stage Controls
  document.querySelectorAll<HTMLButtonElement>("[data-view-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const requested = (btn.dataset.viewMode as ViewMode) || "uv";
      if (requested === "3d" && !carHas3dAvailable(state.carId)) {
        viewMode = "uv";
        updateViewModeUI();
        setStatus("🔒 Sin 3D propio — solo UV 2D. Sube un .GLB con 'Subir .GLB' para activar 3D en este coche.", "neutral");
        return;
      }
      viewMode = requested;
      updateViewModeUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-showroom-angle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showroomAngle = (btn.dataset.showroomAngle as ShowroomAngle) || "side";
      document.querySelectorAll<HTMLButtonElement>("[data-showroom-angle]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.showroomAngle === showroomAngle);
      });
      scheduleRender();
    });
  });

  // 1-Click GT-style sponsor placement onto exact horizontal iRacing car zones (correct rotation for hood/roof/both doors)
  document.querySelectorAll<HTMLButtonElement>("[data-quick-zone]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const zk = btn.dataset.quickZone as ZoneKey;
      const rect = state.zones[zk];
      if (!rect) return;
      const isSide = zk === "leftSide" || zk === "rightSide";
      const now = Date.now();
      if (isSide) {
        // Real iRacing horizontal layout: Left Side (bottom door, 0°) + Right Side (top door, 180° inverted)
        const leftRect = state.zones.leftSide;
        const rightRect = state.zones.rightSide;
        const sideScale = Number(Math.min(0.24, Math.max(0.11, leftRect.w * 0.42)).toFixed(3));
        const posL = findFreeDecalSpot(leftRect.x + leftRect.w * 0.56, leftRect.y + leftRect.h * 0.52, sideScale, leftRect);
        const posR = findFreeDecalSpot(rightRect.x + rightRect.w * 0.56, rightRect.y + rightRect.h * 0.48, sideScale, rightRect);
        const leftLayer: DecalLayer = {
          id: `decal-q-l-${now}`,
          name: `MUNTRUME (${leftRect.label})`,
          kind: "builtin",
          assetId: "mmt-wordmark",
          color: "#ffffff",
          x: posL.x,
          y: posL.y,
          scale: sideScale,
          rotation: 0,
          opacity: 1,
          mirrorX: false,
          zoneHint: "leftSide",
        };
        const rightLayer: DecalLayer = {
          id: `decal-q-r-${now + 1}`,
          name: `MUNTRUME (${rightRect.label})`,
          kind: "builtin",
          assetId: "mmt-wordmark",
          color: "#ffffff",
          x: posR.x,
          y: posR.y,
          scale: sideScale,
          rotation: 180,
          opacity: 1,
          mirrorX: false,
          zoneHint: "rightSide",
        };
        state.decals.push(leftLayer, rightLayer);
        selectedDecalId = leftLayer.id;
      } else {
        const hoodCx = state.zones.hood.x + state.zones.hood.w * 0.5;
        const roofCx = state.zones.roof.x + state.zones.roof.w * 0.5;
        const autoTopRot = hoodCx < roofCx - 0.04 ? 90 : hoodCx > roofCx + 0.04 ? -90 : 0;
        const isTopPanel = zk === "hood" || zk === "roof" || zk === "rearBumper";
        const isWebZone = zk === "rearWing" || zk === "frontBumper" || zk === "rearBumper";
        const sc = Number(Math.min(0.21, Math.max(0.08, Math.min(rect.w, rect.h) * 0.55)).toFixed(3));
        const spot = findFreeDecalSpot(rect.x + rect.w * 0.5, rect.y + rect.h * 0.5, sc, rect);
        const layer: DecalLayer = {
          id: `decal-q-${now}`,
          name: `${isWebZone ? "MUNTRU.ME" : "MUNTRUME"} (${rect.label})`,
          kind: "builtin",
          assetId: zk === "hood" || zk === "mirrors" ? "mmt-crest" : isWebZone ? "muntru-url" : "mmt-wordmark",
          color: zk === "rearWing" ? "#090b0f" : "#ffffff",
          x: spot.x,
          y: spot.y,
          scale: sc,
          rotation: isTopPanel ? autoTopRot : 0,
          opacity: 1,
          mirrorX: false,
          zoneHint: zk,
        };
        state.decals.push(layer);
        selectedDecalId = layer.id;
      }
      rightTab = "decals";
      if (zk === "hood" || zk === "roof") showroomAngle = "top";
      else if (zk === "rearWing" || zk === "rearBumper") showroomAngle = "rear";
      else if (zk === "frontBumper") showroomAngle = "front";
      else showroomAngle = "side";
      document.querySelectorAll<HTMLButtonElement>("[data-showroom-angle]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.showroomAngle === showroomAngle);
      });
      updateRightTabUI();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      setStatus(`Colocado en ${rect.label} sin solapamientos${isSide ? " (0° izq. y 180° der.)" : ""}.`, "ok");
    });
  });

  // 1-Click Complete Muntrume Team + Website Kit using pixel-calibrated TEAM_LAYOUT_ZONES
  byId<HTMLButtonElement>("skApplyTeamKitBtn")?.addEventListener("click", () => {
    const qSel = byId<HTMLSelectElement>("skQuickKitSelect");
    const tSel = byId<HTMLSelectElement>("skTeamPresetSelect");
    const chosenId = qSel?.value || tSel?.value || MMT_TEAM_PRESETS[0].id;
    const preset = MMT_TEAM_PRESETS.find((p) => p.id === chosenId) ?? MMT_TEAM_PRESETS[0];
    applyTeamPresetConfig(preset, false);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-right-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rightTab = (btn.dataset.rightTab as RightTab) || "design";
      updateRightTabUI();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-res-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.resolution = (Number(btn.dataset.resMode) === 4096 ? 4096 : 2048) as ResolutionMode;
      glEngine.disposeDynamicTextures();
      syncControlsFromState();
      scheduleRender();
      setStatus(
        state.resolution === 4096
          ? "Modo 4096×4096px activado (exportación Ultra HD — usa más memoria al exportar)"
          : "Modo estándar 2048×2048px (rápido y óptimo para iRacing)",
        "ok",
      );
    });
  });

  byId<HTMLButtonElement>("skZoomIn")?.addEventListener("click", () => {
    uvZoom = Math.min(3.0, uvZoom + 0.2);
    applyUvTransform();
  });
  byId<HTMLButtonElement>("skZoomOut")?.addEventListener("click", () => {
    uvZoom = Math.max(0.5, uvZoom - 0.2);
    applyUvTransform();
  });
  byId<HTMLButtonElement>("skZoomReset")?.addEventListener("click", () => {
    uvZoom = 1;
    uvPanX = 0;
    uvPanY = 0;
    applyUvTransform();
  });

  byId<HTMLInputElement>("skToggleZones")?.addEventListener("change", (e) => {
    showZonesOverlay = (e.target as HTMLInputElement).checked;
    scheduleRender();
  });
  byId<HTMLInputElement>("skToggleNumberZones")?.addEventListener("change", (e) => {
    showNumberZonesOverlay = (e.target as HTMLInputElement).checked;
    scheduleRender();
  });
  byId<HTMLInputElement>("skToggleWireframe")?.addEventListener("change", (e) => {
    showTemplateOverlay = (e.target as HTMLInputElement).checked;
    scheduleRender();
  });
  byId<HTMLInputElement>("skWireOpacity")?.addEventListener("input", (e) => {
    templateOpacity = Number((e.target as HTMLInputElement).value) / 100;
    scheduleRender();
  });

  // 3D camera presets, lighting presets, UV mapping mode & local .GLB/.GLTF/.OBJ loader (with IndexedDB persistence)
  document.querySelectorAll<HTMLButtonElement>("[data-gl-cam]").forEach((btn) => {
    btn.addEventListener("click", () => {
      glEngine.setCameraPreset(btn.dataset.glCam as "front34" | "side" | "rear34" | "top");
    });
  });
  let activeLightIdx = 0;
  const lightCycle: Array<{ id: LightingPreset; label: string }> = [
    { id: "noon", label: "Día" },
    { id: "sunset", label: "Tarde" },
    { id: "night", label: "Noche / Focos" },
    { id: "overcast", label: "Boxes" },
  ];
  byId<HTMLButtonElement>("skGlCycleLightBtn")?.addEventListener("click", (e) => {
    activeLightIdx = (activeLightIdx + 1) % lightCycle.length;
    const next = lightCycle[activeLightIdx];
    glEngine.setLightingPreset(next.id);
    (e.currentTarget as HTMLButtonElement).textContent = next.label;
  });

  document.querySelectorAll<HTMLButtonElement>("[data-gl-light]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = (btn.dataset.glLight || "noon") as LightingPreset;
      glEngine.setLightingPreset(preset);
      document.querySelectorAll<HTMLButtonElement>("[data-gl-light]").forEach((b) =>
        b.classList.toggle("is-active", b === btn),
      );
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-gl-uv]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = (btn.dataset.glUv === "native" ? "native" : "autofit") as UvMappingMode;
      glEngine.setUvMappingMode(mode);
      document.querySelectorAll<HTMLButtonElement>("[data-gl-uv]").forEach((b) =>
        b.classList.toggle("is-active", b === btn),
      );
      setStatus(
        mode === "autofit"
          ? "Proyección 3D: Auto-Fit Zonas iRacing (capó, techo, laterales, paragolpes y alerón calibrados)."
          : "Proyección 3D: UV Nativo del modelo .GLB.",
        "ok",
      );
    });
  });

  const glReflRange = byId<HTMLInputElement>("skGlReflectionRange");
  const glReflVal = byId<HTMLElement>("skGlReflectionVal");
  glReflRange?.addEventListener("input", () => {
    const v = Number(glReflRange.value) || 1.45;
    glEngine.setReflectionIntensity(v);
    if (glReflVal) glReflVal.textContent = `${v.toFixed(2)}×`;
  });

  // ───────────────────────────────────────────────────────────────────────────
  // 40 Official Sponsors (GTWC · iRacing · IMSA · FIA WEC) + Local IndexedDB Logos
  // Zero fake generated squares/monograms — clean slot for user PNG/SVG/WEBP
  // ───────────────────────────────────────────────────────────────────────────
  const sponsorsModal = byId<HTMLElement>("skSponsorsModal");
  const sponsorsGrid = byId<HTMLElement>("skSponsorsCheckGrid");
  const sponsorsSearch = byId<HTMLInputElement>("skSponsorsSearch");
  const sponsorsCountBadge = byId<HTMLElement>("skSponsorsCountBadge");
  let activeSponsorSeries: SponsorSeriesOrigin | "all" = "all";
  let sponsorLogoMap: Record<string, string> = {};
  let sponsorLogosLoaded = false;

  const ZONE_FRIENDLY_NAME: Record<string, string> = {
    hood: "Capó",
    roof: "Techo",
    leftSide: "Laterales L/R",
    rightSide: "Lateral Der.",
    rearWing: "Alerón Trasero",
    frontBumper: "Paragolpes Del.",
    rearBumper: "Paragolpes Tras.",
  };

  const sponsorDecalIdPrefix = (spId: string) => `irsp_${spId}_`;

  const isSponsorChecked = (spId: string): boolean =>
    state.decals.some((d) => d.id.startsWith(sponsorDecalIdPrefix(spId)));

  const readFileAsDataUrl = (file: File): Promise<string> => readFileAsSafeDataUrl(file);

  const WORKER_SPONSOR_LOGO_BASE = "https://api.muntru.me/api/skins/sponsor-logo";
  const getWorkerSponsorUrl = (id: string) => `${WORKER_SPONSOR_LOGO_BASE}/${encodeURIComponent(id)}`;

  const ensureSponsorDataUrl = async (sp: IracingSponsor40Item): Promise<string> => {
    const cached = sponsorLogoMap[sp.id];
    const isCorruptedCached =
      Boolean(cached) && cached.startsWith("data:image/svg+xml") && /%3c!doctype|%3chtml|<html|<!doctype/i.test(cached);
    if (cached && !isCorruptedCached) return cached;
    const localKnown = resolveLocalKnownLogoUrl(`${sp.id} ${sp.name}`);
    if (localKnown) {
      sponsorLogoMap[sp.id] = localKnown;
      return localKnown;
    }
    try {
      const res = await fetch(getWorkerSponsorUrl(sp.id), { mode: "cors", cache: "force-cache" });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && !ct.includes("text/html")) {
        const svgText = await res.text();
        if (svgText.trim().startsWith("<svg")) {
          const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
          sponsorLogoMap[sp.id] = dataUrl;
          await saveSponsorLogoToIdb(sp.id, dataUrl).catch(() => {});
          return dataUrl;
        }
      }
    } catch {
      // Fallback to crisp local vector badge below when Worker is under Cloudflare challenge
    }
    const cleanSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 96"><rect x="4" y="8" width="352" height="80" rx="12" fill="#090d14" stroke="#00e699" stroke-width="3"/><text x="180" y="60" text-anchor="middle" fill="#ffffff" font-family="Arial Black,Inter,Arial,sans-serif" font-weight="900" font-size="34" letter-spacing="2">${escapeHtml(sp.name.toUpperCase())}</text></svg>`;
    const fallbackUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`;
    sponsorLogoMap[sp.id] = fallbackUrl;
    return fallbackUrl;
  };

  const toggleSponsorOnSkin = async (sp: IracingSponsor40Item, checked: boolean) => {
    const prefix = sponsorDecalIdPrefix(sp.id);
    if (!checked) {
      state.decals = state.decals.filter((d) => !d.id.startsWith(prefix));
      pushUndoSnapshot();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      setStatus(`Sponsor ${sp.name} quitado del diseño.`, "neutral");
      return;
    }
    let dataUrl = sponsorLogoMap[sp.id];
    if (!dataUrl) {
      try {
        dataUrl = await ensureSponsorDataUrl(sp);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : `No se pudo cargar el logo de ${sp.name}.`, "err");
        return;
      }
    }
    state.decals = state.decals.filter((d) => !d.id.startsWith(prefix));

    let lastPlacedId = "";
    const isNearRestrictedOrExisting = (cx: number, cy: number): boolean => {
      for (const rk of ["numberPlateLeft", "numberPlateRight"] as ZoneKey[]) {
        const rz = state.zones[rk];
        if (rz && cx >= rz.x - 0.015 && cx <= rz.x + rz.w + 0.015 && cy >= rz.y - 0.015 && cy <= rz.y + rz.h + 0.015) {
          return true;
        }
      }
      for (const rp of workerRestrictedPlates) {
        if (cx >= rp.x - 0.015 && cx <= rp.x + rp.w + 0.015 && cy >= rp.y - 0.015 && cy <= rp.y + rp.h + 0.015) {
          return true;
        }
      }
      return state.decals.some((d) => Math.hypot(d.x - cx, d.y - cy) < 0.055);
    };

    const isRightSideInverted =
      (state.zones.rightSide?.y ?? 0) + (state.zones.rightSide?.h ?? 0) * 0.5 <
      (state.zones.leftSide?.y ?? 1) + (state.zones.leftSide?.h ?? 0) * 0.5;

    const placeZone = (zoneKey: ZoneKey, suffix: string, extraOffsetY = 0) => {
      const z = state.zones[zoneKey] || state.zones.hood;
      const safeXMin = z.x + z.w * 0.16;
      const safeXMax = z.x + z.w * 0.84;
      const safeYMin = z.y + z.h * 0.16;
      const safeYMax = z.y + z.h * 0.84;
      let tx = Math.max(safeXMin, Math.min(safeXMax, z.x + z.w * 0.5));
      let ty = Math.max(safeYMin, Math.min(safeYMax, z.y + z.h * (0.5 + extraOffsetY)));

      // Smart collision-avoidance: nudge inside safe zone margins if another logo or number plate occupies this spot
      const candidates: Array<[number, number]> = [
        [0, 0], [0, -0.22], [0, 0.22], [-0.20, 0], [0.20, 0], [-0.20, -0.22], [0.20, 0.22], [0.28, 0], [-0.28, 0],
      ];
      for (const [dx, dy] of candidates) {
        const cx = Math.max(safeXMin, Math.min(safeXMax, tx + z.w * dx));
        const cy = Math.max(safeYMin, Math.min(safeYMax, ty + z.h * dy));
        if (!isNearRestrictedOrExisting(cx, cy)) {
          tx = cx;
          ty = cy;
          break;
        }
      }

      const id = `${prefix}${suffix}`;
      lastPlacedId = id;
      const sideRotation = zoneKey === "rightSide" && isRightSideInverted ? 180 : 0;
      const decal: DecalLayer = {
        id,
        name: `${sp.name} (${ZONE_FRIENDLY_NAME[zoneKey] || zoneKey})`,
        kind: "custom",
        dataUrl,
        color: "#ffffff",
        x: Math.max(0.05, Math.min(0.95, tx)),
        y: Math.max(0.05, Math.min(0.95, ty)),
        scale: sp.defaultScale,
        rotation: sideRotation,
        opacity: 1,
        mirrorX: false,
        zoneHint: zoneKey,
      };
      state.decals.push(decal);
    };

    const existingCount = state.decals.filter((d) => d.id.startsWith("irsp_")).length;
    const slotOffset = ((existingCount % 3) - 1) * 0.16;

    if (sp.mirrorSides && (sp.suggestedZone === "leftSide" || sp.suggestedZone === "frontBumper")) {
      placeZone("leftSide", "L", slotOffset);
      placeZone("rightSide", "R", slotOffset);
    } else {
      placeZone(sp.suggestedZone, "main", slotOffset * 0.6);
    }

    if (lastPlacedId) {
      selectedDecalId = lastPlacedId;
    }

    pushUndoSnapshot();
    renderDecalList();
    renderDecalEditor();
    scheduleRender();
    setStatus(`Logo de ${sp.name} (${sp.seriesOrigin}) aplicado en zona segura de ${ZONE_FRIENDLY_NAME[sp.suggestedZone] || sp.suggestedZone}.`, "ok");
  };

  const assignLogoFileToSponsor = async (sp: IracingSponsor40Item, file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      sponsorLogoMap[sp.id] = dataUrl;
      await saveSponsorLogoToIdb(sp.id, dataUrl);
      renderSponsorsCheckboxGrid();
      setStatus(`Logo de ${sp.name} guardado en local (IndexedDB). Pulsa "Aplicar" para ponerlo en el coche.`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error cargando archivo de logo.", "err");
    }
  };

  const renderSponsorsCheckboxGrid = () => {
    if (!sponsorsGrid) return;
    const q = (sponsorsSearch?.value || "").trim().toLowerCase();
    const activeTotal = IRACING_SPONSORS_40.filter((sp) => isSponsorChecked(sp.id)).length;
    const uploadedTotal = Object.keys(sponsorLogoMap).length;
    if (sponsorsCountBadge) {
      sponsorsCountBadge.textContent = `${activeTotal} en coche · ${IRACING_SPONSORS_40.length} listos (${uploadedTotal} en caché local)`;
    }
    const items = IRACING_SPONSORS_40.filter((sp) => {
      if (activeSponsorSeries !== "all" && sp.seriesOrigin !== activeSponsorSeries) return false;
      if (q && !`${sp.name} ${sp.seriesOrigin}`.toLowerCase().includes(q)) return false;
      return true;
    });
    sponsorsGrid.innerHTML = "";
    for (const sp of items) {
      const checked = isSponsorChecked(sp.id);
      const savedUrl = sponsorLogoMap[sp.id] || "";
      const card = document.createElement("div");
      card.className = `sk-sponsor-card${checked ? " is-checked" : ""}`;

      // Drag & Drop PNG/SVG/WEBP directly onto any sponsor card
      card.addEventListener("dragover", (e) => {
        e.preventDefault();
        card.style.borderColor = "#00e699";
      });
      card.addEventListener("dragleave", () => {
        card.style.borderColor = "";
      });
      card.addEventListener("drop", (e) => {
        e.preventDefault();
        card.style.borderColor = "";
        const file = e.dataTransfer?.files?.[0];
        if (file) void assignLogoFileToSponsor(sp, file);
      });

      const head = document.createElement("div");
      head.className = "sk-sponsor-card__foot";
      const titleEl = document.createElement("strong");
      titleEl.style.fontSize = "12px";
      titleEl.style.color = "#f1f5f9";
      titleEl.textContent = sp.name;
      const badge = document.createElement("span");
      badge.className = "sk-sponsor-origin";
      badge.textContent = sp.seriesOrigin;
      head.append(titleEl, badge);

      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = ".png,.svg,.webp,image/png,image/svg+xml,image/webp";
      fileInput.className = "sk-hidden";
      fileInput.addEventListener("change", () => {
        const file = fileInput.files?.[0];
        if (file) void assignLogoFileToSponsor(sp, file);
      });

      const previewWrap = document.createElement("div");
      previewWrap.className = "sk-sponsor-thumb";
      const img = document.createElement("img");
      const localPreview = resolveLocalKnownLogoUrl(`${sp.id} ${sp.name}`);
      img.src = localPreview || savedUrl || getWorkerSponsorUrl(sp.id);
      img.alt = sp.name;
      img.loading = "lazy";
      img.decoding = "async";
      img.crossOrigin = "anonymous";
      previewWrap.appendChild(img);

      const foot = document.createElement("div");
      foot.className = "sk-sponsor-card__foot";
      const actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = `sk-btn sk-btn-sm ${checked ? "sk-btn-primary" : ""}`;
      actBtn.style.flex = "1";
      actBtn.textContent = checked ? "✓ En coche" : "Aplicar";
      actBtn.addEventListener("click", async () => {
        const nextState = !isSponsorChecked(sp.id);
        await toggleSponsorOnSkin(sp, nextState);
        renderSponsorsCheckboxGrid();
      });
      const swapBtn = document.createElement("button");
      swapBtn.type = "button";
      swapBtn.className = "sk-btn sk-btn-sm";
      swapBtn.title = "Sustituir por tu propio archivo PNG/SVG/WEBP en IndexedDB";
      swapBtn.textContent = "↻";
      swapBtn.addEventListener("click", () => fileInput.click());
      foot.append(actBtn, swapBtn);
      if (savedUrl) {
        const rmBtn = document.createElement("button");
        rmBtn.type = "button";
        rmBtn.className = "sk-btn sk-btn-sm sk-btn-danger";
        rmBtn.title = "Restaurar logo del Cloudflare Worker";
        rmBtn.textContent = "✕";
        rmBtn.addEventListener("click", async () => {
          delete sponsorLogoMap[sp.id];
          await deleteSponsorLogoFromIdb(sp.id).catch(() => {});
          renderSponsorsCheckboxGrid();
        });
        foot.appendChild(rmBtn);
      }

      card.append(head, previewWrap, foot, fileInput);
      sponsorsGrid.appendChild(card);
    }
  };

  const openSponsorsModalWithCategory = async (cat: SponsorSeriesOrigin | "all") => {
    if (!sponsorLogosLoaded) {
      sponsorLogoMap = await loadAllSponsorLogosFromIdb();
      sponsorLogosLoaded = true;
    }
    activeSponsorSeries = cat;
    document.querySelectorAll<HTMLButtonElement>("[data-sponsor-cat]").forEach((b) =>
      b.classList.toggle("sk-btn-primary", (b.dataset.sponsorCat || "all") === cat),
    );
    renderSponsorsCheckboxGrid();
    sponsorsModal?.classList.remove("sk-hidden");
  };

  byId<HTMLButtonElement>("skOpenSponsorsModalBtn")?.addEventListener("click", () => {
    void openSponsorsModalWithCategory("all");
  });
  byId<HTMLButtonElement>("skOpenImsaLogosBtn")?.addEventListener("click", () => {
    void openSponsorsModalWithCategory("IMSA");
  });
  byId<HTMLButtonElement>("skCloseSponsorsModalBtn")?.addEventListener("click", () => {
    sponsorsModal?.classList.add("sk-hidden");
  });
  sponsorsModal?.addEventListener("click", (e) => {
    if (e.target === sponsorsModal) sponsorsModal.classList.add("sk-hidden");
  });
  sponsorsSearch?.addEventListener("input", renderSponsorsCheckboxGrid);
  document.querySelectorAll<HTMLButtonElement>("[data-sponsor-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeSponsorSeries = (btn.dataset.sponsorCat || "all") as SponsorSeriesOrigin | "all";
      document.querySelectorAll<HTMLButtonElement>("[data-sponsor-cat]").forEach((b) =>
        b.classList.toggle("sk-btn-primary", b === btn),
      );
      renderSponsorsCheckboxGrid();
    });
  });
  const pendingSponsorFiles: Array<{ name: string; dataUrl: string }> = [];
  const pendingBox = byId<HTMLElement>("skSponsorsPendingBox");

  const renderPendingSponsorFiles = () => {
    if (!pendingBox) return;
    if (pendingSponsorFiles.length === 0) {
      pendingBox.classList.add("sk-hidden");
      pendingBox.innerHTML = "";
      return;
    }
    pendingBox.classList.remove("sk-hidden");
    pendingBox.innerHTML = "";
    const title = document.createElement("div");
    title.style.cssText = "font-size:11px;font-weight:700;color:#6ee7b7;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;";
    title.innerHTML = `<span>Archivos sin coincidencia automática (${pendingSponsorFiles.length}) — asigna cada logo con 1 clic:</span>`;
    const clearAll = document.createElement("button");
    clearAll.type = "button";
    clearAll.className = "sk-btn sk-btn-sm";
    clearAll.textContent = "Descartar";
    clearAll.addEventListener("click", () => {
      pendingSponsorFiles.length = 0;
      renderPendingSponsorFiles();
    });
    title.appendChild(clearAll);
    pendingBox.appendChild(title);

    for (let idx = 0; idx < pendingSponsorFiles.length; idx++) {
      const item = pendingSponsorFiles[idx];
      const row = document.createElement("div");
      row.className = "sk-row";
      row.style.cssText = "gap:6px;margin-bottom:5px;align-items:center;";
      const thumb = document.createElement("img");
      thumb.src = item.dataUrl;
      thumb.alt = item.name;
      thumb.style.cssText = "width:38px;height:24px;object-fit:contain;background:rgba(255,255,255,0.06);border-radius:4px;padding:2px;";
      const nameSpan = document.createElement("span");
      nameSpan.style.cssText = "font-size:11px;color:#cbd5e1;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
      nameSpan.textContent = item.name;
      const sel = document.createElement("select");
      sel.className = "sk-select";
      sel.style.cssText = "flex:1;padding:3px 6px;font-size:11px;";
      for (const sp of IRACING_SPONSORS_40) {
        const opt = document.createElement("option");
        opt.value = sp.id;
        opt.textContent = `${sp.name} (${sp.seriesOrigin})${sponsorLogoMap[sp.id] ? " ✓" : ""}`;
        sel.appendChild(opt);
      }
      const assignBtn = document.createElement("button");
      assignBtn.type = "button";
      assignBtn.className = "sk-btn sk-btn-sm sk-btn-primary";
      assignBtn.textContent = "Asignar";
      assignBtn.addEventListener("click", async () => {
        const targetId = sel.value;
        sponsorLogoMap[targetId] = item.dataUrl;
        await saveSponsorLogoToIdb(targetId, item.dataUrl).catch(() => {});
        pendingSponsorFiles.splice(idx, 1);
        renderPendingSponsorFiles();
        renderSponsorsCheckboxGrid();
        const sp = IRACING_SPONSORS_40.find((s) => s.id === targetId);
        setStatus(`Logo asignado a ${sp?.name || targetId} y guardado en IndexedDB.`, "ok");
      });
      row.append(thumb, nameSpan, sel, assignBtn);
      pendingBox.appendChild(row);
    }
  };

  const processBatchSponsorFiles = async (files: File[]) => {
    const imgFiles = files.filter((f) => /\.(png|svg|webp)$/i.test(f.name) || /^image\/(png|svg\+xml|webp)$/i.test(f.type));
    if (!imgFiles.length) return;
    const norm = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/i, "").replace(/[^a-z0-9]+/g, "");
    let matched = 0;
    let queued = 0;
    for (const file of imgFiles) {
      let dataUrl = "";
      try {
        dataUrl = await readFileAsDataUrl(file);
      } catch {
        continue;
      }
      const fKey = norm(file.name);
      const target = fKey
        ? IRACING_SPONSORS_40.find((sp) => {
            const nameKey = norm(sp.name);
            const idSuffix = norm(sp.id.replace(/^[a-z]+-/, ""));
            return (
              fKey === nameKey ||
              fKey === idSuffix ||
              (nameKey.length >= 3 && fKey.includes(nameKey)) ||
              (idSuffix.length >= 3 && fKey.includes(idSuffix)) ||
              (fKey.length >= 3 && nameKey.includes(fKey))
            );
          })
        : undefined;
      if (target) {
        sponsorLogoMap[target.id] = dataUrl;
        await saveSponsorLogoToIdb(target.id, dataUrl).catch(() => {});
        matched++;
      } else {
        pendingSponsorFiles.push({ name: file.name, dataUrl });
        queued++;
      }
    }
    renderPendingSponsorFiles();
    renderSponsorsCheckboxGrid();
    if (matched > 0) {
      const extra = queued > 0 ? ` · ${queued} listo(s) arriba para asignar en 1 clic` : "";
      setStatus(`${matched} logo(s) asignados en lote en IndexedDB${extra}.`, "ok");
    } else if (queued > 0) {
      setStatus(`${queued} archivo(s) cargados. Elige la marca en el desplegable superior para asignarlos en 1 clic.`, "neutral");
    }
  };

  byId<HTMLInputElement>("skSponsorsBatchUpload")?.addEventListener("change", async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = "";
    await processBatchSponsorFiles(files);
  });

  // Allow dropping a batch/folder of PNG/SVG/WEBP logos anywhere onto the 40-sponsors modal
  sponsorsModal?.addEventListener("dragover", (e) => {
    e.preventDefault();
  });
  sponsorsModal?.addEventListener("drop", (e) => {
    if (e.target instanceof HTMLElement && e.target.closest(".sk-sponsor-card")) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) void processBatchSponsorFiles(files);
  });
  byId<HTMLInputElement>("skSponsorsUploadProxy")?.addEventListener("change", (e) => {
    const proxyInput = e.currentTarget as HTMLInputElement;
    const realInput = byId<HTMLInputElement>("skUploadLogoInput");
    if (proxyInput.files && proxyInput.files.length > 0 && realInput) {
      const dt = new DataTransfer();
      dt.items.add(proxyInput.files[0]);
      realInput.files = dt.files;
      realInput.dispatchEvent(new Event("change"));
      sponsorsModal?.classList.add("sk-hidden");
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Parametric Seed Generator (MMT-XXXXX) + "Sacar 4 variantes"
  // ───────────────────────────────────────────────────────────────────────────
  const seedInput = byId<HTMLInputElement>("skSeedInput");
  const seedVariantsGrid = byId<HTMLElement>("skSeedVariantsGrid");

  const hashSeed = (str: string): number => {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  const mulberry32 = (seed: number) => {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const SEED_PALETTES = [
    { primary: "#0a1019", secondary: "#0f241c", accent: "#00e699", detail: "#ffffff" },
    { primary: "#0f172a", secondary: "#1e293b", accent: "#38bdf8", detail: "#f8fafc" },
    { primary: "#18181b", secondary: "#27272a", accent: "#f59e0b", detail: "#ffffff" },
    { primary: "#7f1d1d", secondary: "#1c1917", accent: "#facc15", detail: "#ffffff" },
    { primary: "#064e3b", secondary: "#090d14", accent: "#34d399", detail: "#e2e8f0" },
    { primary: "#1e3a8a", secondary: "#0f172a", accent: "#ef4444", detail: "#ffffff" },
    { primary: "#f8fafc", secondary: "#0f172a", accent: "#00e699", detail: "#111827" },
    { primary: "#111827", secondary: "#312e81", accent: "#22d3ee", detail: "#ffffff" },
  ];
  const SEED_PATTERNS: PatternStyle[] = [
    "iracing-works-01", "iracing-gt-02", "iracing-enduro-03", "iracing-apex-04", "iracing-sprint-05",
    "iracing-blade-06", "iracing-rally-07", "iracing-factory-08", "tricolor-works", "apex-shards",
    "speed-gradient", "grid-circuit", "martini-heritage", "gulf-classic", "jps-pinstripe",
    "chevron-works", "endurance-split", "neon-vector", "night-spec-24h", "carbon-hood-roof",
  ];
  const SEED_FINISHES: FinishType[] = ["gloss", "satin", "metallic", "matte", "carbon"];

  const makeSeedCode = () => `MMT-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

  const computeSeedVariant = (code: string) => {
    const rng = mulberry32(hashSeed(code.trim().toUpperCase()));
    const pal = SEED_PALETTES[Math.floor(rng() * SEED_PALETTES.length)];
    const pattern = SEED_PATTERNS[Math.floor(rng() * SEED_PATTERNS.length)];
    const finish = SEED_FINISHES[Math.floor(rng() * SEED_FINISHES.length)];
    return { code: code.trim().toUpperCase(), palette: pal, pattern, finish };
  };

  const applySeedVariant = (v: ReturnType<typeof computeSeedVariant>) => {
    state.pattern = v.pattern;
    state.palette.primary = v.palette.primary;
    state.palette.secondary = v.palette.secondary;
    state.palette.accent = v.palette.accent;
    state.palette.detail = v.palette.detail;
    state.spec.finish = v.finish;
    if (seedInput) seedInput.value = v.code;
    const finSel = byId<HTMLSelectElement>("skFinishSelect");
    if (finSel) {
      finSel.value = v.finish;
      finSel.dispatchEvent(new Event("change"));
    }
    pushUndoSnapshot();
    syncControlsFromState();
    scheduleRender();
    glEngine.requestRender();
    setStatus(`Seed ${v.code} aplicada (${v.pattern} · ${v.finish}).`, "ok");
  };

  byId<HTMLButtonElement>("skApplySeedBtn")?.addEventListener("click", () => {
    const code = (seedInput?.value || "").trim() || makeSeedCode();
    applySeedVariant(computeSeedVariant(code));
  });

  const renderSeedVariants = (count: number) => {
    if (!seedVariantsGrid) return;
    seedVariantsGrid.innerHTML = "";
    const base = makeSeedCode();
    const variants = Array.from({ length: count }, (_, idx) => computeSeedVariant(`${base.slice(0, 7)}${idx + 1}`));
    for (const v of variants) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sk-seed-card";
      const thumb = document.createElement("canvas");
      thumb.width = 112;
      thumb.height = 64;
      renderPatternThumbnail(thumb, v.pattern, {
        ...state.palette,
        ...v.palette,
      });
      const cap = document.createElement("span");
      cap.textContent = `${v.code} · ${v.finish}`;
      btn.append(thumb, cap);
      btn.addEventListener("click", () => applySeedVariant(v));
      seedVariantsGrid.appendChild(btn);
    }
    setStatus(`${count} variantes paramétricas listas (0 cuota). Haz clic para aplicar.`, "ok");
  };

  byId<HTMLButtonElement>("skGen1VariantBtn")?.addEventListener("click", () => {
    applySeedVariant(computeSeedVariant(makeSeedCode()));
  });
  byId<HTMLButtonElement>("skGen4VariantsBtn")?.addEventListener("click", () => renderSeedVariants(4));
  byId<HTMLButtonElement>("skGen10VariantsBtn")?.addEventListener("click", () => renderSeedVariants(10));

  // ───────────────────────────────────────────────────────────────────────────
  // GT7-Style 3D Raycasting Stamp Mode ("Estampar 3D" + "Simetría L/R")
  // ───────────────────────────────────────────────────────────────────────────
  let stamp3dActive = false;
  let stamp3dSymmetry = true;
  const stampBtn = byId<HTMLButtonElement>("skGlStampModeBtn");
  const stampSymBtn = byId<HTMLButtonElement>("skGlStampSymBtn");

  stampSymBtn?.addEventListener("click", () => {
    stamp3dSymmetry = !stamp3dSymmetry;
    stampSymBtn.classList.toggle("is-active", stamp3dSymmetry);
    stampSymBtn.classList.toggle("sk-btn-primary", stamp3dSymmetry);
  });

  stampBtn?.addEventListener("click", () => {
    stamp3dActive = !stamp3dActive;
    stampBtn.classList.toggle("is-active", stamp3dActive);
    stampBtn.classList.toggle("sk-btn-primary", stamp3dActive);
    glEngine.setStampMode(stamp3dActive, ({ u, v }) => {
      const rz = state.zones.rightSide;
      const lz = state.zones.leftSide;
      const onRight = u >= rz.x && u <= rz.x + rz.w && v >= rz.y && v <= rz.y + rz.h;
      const onLeft = u >= lz.x && u <= lz.x + lz.w && v >= lz.y && v <= lz.y + lz.h;
      const autoRot = onRight ? 180 : 0;

      let target = state.decals.find((d) => d.id === selectedDecalId);
      if (target) {
        target.x = u;
        target.y = v;
        target.rotation = autoRot;
      } else {
        target = {
          id: `stamp3d-${Date.now()}`,
          name: "Escudo MMT (3D)",
          kind: "builtin",
          assetId: "mmt-shield",
          color: "#00e699",
          x: u,
          y: v,
          scale: 0.14,
          rotation: autoRot,
          opacity: 1,
          mirrorX: false,
        };
        state.decals.push(target);
        selectedDecalId = target.id;
      }

      if (stamp3dSymmetry && (onLeft || onRight)) {
        const oppId = `${target.id}_sym`;
        state.decals = state.decals.filter((d) => d.id !== oppId);
        const srcZ = onLeft ? lz : rz;
        const dstZ = onLeft ? rz : lz;
        const relX = (u - srcZ.x) / Math.max(0.01, srcZ.w);
        const relY = (v - srcZ.y) / Math.max(0.01, srcZ.h);
        state.decals.push({
          ...target,
          id: oppId,
          name: `${target.name} (Simetría)`,
          x: Math.max(0.03, Math.min(0.97, dstZ.x + (1 - relX) * dstZ.w)),
          y: Math.max(0.03, Math.min(0.97, dstZ.y + (1 - relY) * dstZ.h)),
          rotation: onLeft ? 180 : 0,
          mirrorX: false,
        });
      }

      pushUndoSnapshot();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
      setStatus(`Estampado en 3D en UV (${Math.round(u * 100)}%, ${Math.round(v * 100)}%)${stamp3dSymmetry && (onLeft || onRight) ? " + simetría L/R" : ""}.`, "ok");
    });
    setStatus(
      stamp3dActive
        ? "Modo Estampar 3D activo: haz clic en cualquier punto del coche para colocar o mover el logo seleccionado."
        : "Modo Estampar 3D desactivado.",
      "ok",
    );
  });

  // ───────────────────────────────────────────────────────────────────────────
  // Figma / Photopea Keyboard Shortcuts (Arrows 1px / Shift 10px, Delete)
  // ───────────────────────────────────────────────────────────────────────────
  window.addEventListener("keydown", (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement | null)?.isContentEditable) return;
    if (!selectedDecalId) return;
    const decal = state.decals.find((d) => d.id === selectedDecalId);
    if (!decal) return;

    const step = (e.shiftKey ? 10 : 1) / 2048;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      decal.x = Math.max(0.01, decal.x - step);
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      decal.x = Math.min(0.99, decal.x + step);
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      decal.y = Math.max(0.01, decal.y - step);
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      decal.y = Math.min(0.99, decal.y + step);
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      state.decals = state.decals.filter((d) => d.id !== decal.id);
      selectedDecalId = state.decals[0]?.id ?? null;
      pushUndoSnapshot();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      glEngine.requestRender();
      setStatus("Capa eliminada (Ctrl+Z para deshacer).", "neutral");
    }
  });
  async function handleLocal3dModelFile(file: File): Promise<void> {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".glb") || lower.endsWith(".gltf")) {
      await glEngine.loadGltfFile(file);
      glEngine.updateZones(state.zones);
      customUploaded3dSlugs.add(state.carId);
      populateCarSelectorFromWorker();
      try {
        await saveCarModel(state.carId, file);
        syncLocalModelOption(file.name);
      } catch {
        // Non-fatal if IndexedDB quota is full
      }
      lastBlockedReason = "";
      viewMode = "3d";
      updateViewModeUI();
      scheduleRender();
      setStatus(`Modelo 3D propio desbloqueado y guardado en local (${state.carId}): ${file.name}.`, "ok");
    } else if (lower.endsWith(".obj")) {
      const text = await file.text();
      glEngine.loadObjMesh(text, file.name);
      glEngine.updateZones(state.zones);
      customUploaded3dSlugs.add(state.carId);
      populateCarSelectorFromWorker();
      lastBlockedReason = "";
      viewMode = "3d";
      updateViewModeUI();
      scheduleRender();
      setStatus(`Modelo .OBJ local cargado: ${file.name} (solo en tu navegador)`, "ok");
    } else {
      throw new Error("Formato no soportado. Arrastra un archivo .GLB, .GLTF o .OBJ.");
    }
  }

  byId<HTMLSelectElement>("skGlModelSelect")?.addEventListener("change", async (e) => {
    const val = (e.target as HTMLSelectElement).value;
    if (val === "auto" || val === "local-idb") {
      await restoreSaved3dModelForCar(state.carId);
      setStatus("Modelo 3D sincronizado con el coche seleccionado.", "ok");
      return;
    }
    setStatus("Cargando modelo 3D seleccionado...");
    const ok = await glEngine.loadGlbFromUrl(val);
    if (ok) {
      glEngine.updateZones(state.zones);
      scheduleRender();
      setStatus(`Modelo 3D cargado: ${(e.target as HTMLSelectElement).selectedOptions[0]?.textContent || val}`, "ok");
    } else {
      setStatus("No se pudo cargar ese modelo 3D. Intenta recargar con Ctrl+F5.", "err");
    }
  });
  byId<HTMLInputElement>("skGlBatchUpload")?.addEventListener("change", async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []).filter((f) => /\.(glb|gltf)$/i.test(f.name));
    input.value = "";
    if (!files.length) return;
    const norm = (s: string) => s.toLowerCase().replace(/\.(glb|gltf)$/i, "").replace(/[^a-z0-9]+/g, "");
    let saved = 0;
    let activeFile: File | null = null;
    for (const file of files) {
      try {
        await validateUploadFile(file, "model");
      } catch {
        continue;
      }
      const fKey = norm(file.name);
      const carMatch = CAR_PROFILES.find((c) => {
        const idKey = norm(c.id);
        const folderKey = norm(c.iracingFolder.replace(/^paint\//, ""));
        const nameKey = norm(c.name);
        return fKey === idKey || fKey === folderKey || fKey.includes(idKey) || idKey.includes(fKey) || nameKey.includes(fKey);
      });
      const slug = carMatch?.id || fKey || state.carId;
      try {
        await saveCarModel(slug, file);
        saved++;
        if (slug === state.carId) activeFile = file;
      } catch {
        // Non-fatal IndexedDB failure
      }
    }
    if (activeFile) {
      try {
        await glEngine.loadGltfFile(activeFile);
        syncLocalModelOption(activeFile.name);
        scheduleRender();
      } catch {
        // Non-fatal preview reload error
      }
    }
    setStatus(
      saved > 0
        ? `Lote .GLB: ${saved} modelo(s) guardados en IndexedDB local por car_slug.`
        : "No se pudieron guardar los archivos .GLB en IndexedDB.",
      saved > 0 ? "ok" : "err",
    );
  });

  byId<HTMLButtonElement>("skClearLocalDataBtn")?.addEventListener("click", async () => {
    const ok = window.confirm(
      "¿Borrar todos los datos locales de Skins Studio (modelos .GLB en IndexedDB, logos de los 40 sponsors, calibraciones y autoguardados)? Tu cuenta y sesión no se verán afectadas.",
    );
    if (!ok) return;
    try {
      await clearAllLocalSkinsData();
      sponsorLogoMap = {};
      renderSponsorsCheckboxGrid();
      setStatus("Datos locales (IndexedDB y localStorage de Skins Studio) borrados con éxito.", "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "No se pudieron borrar los datos locales.", "err");
    }
  });

  byId<HTMLInputElement>("skObjInput")?.addEventListener("change", async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await validateUploadFile(file, "model");
    } catch (err) {
      input.value = "";
      setStatus(err instanceof Error ? err.message : "Archivo 3D no válido.", "err");
      return;
    }
    try {
      await handleLocal3dModelFile(file);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error cargando modelo 3D (.GLB / .GLTF / .OBJ)", "err");
    } finally {
      input.value = "";
    }
  });

  // Drag & Drop .GLB / .GLTF directly onto the 3D / UV stage with IndexedDB persistence per car_slug
  const stageDropZone = byId<HTMLElement>("skCanvasWrap");
  const dropBanner = byId<HTMLElement>("skGlDropBanner");
  let dragDepth = 0;
  stageDropZone?.addEventListener("dragenter", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepth++;
    dropBanner?.classList.remove("sk-hidden");
  });
  stageDropZone?.addEventListener("dragover", (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  stageDropZone?.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dropBanner?.classList.add("sk-hidden");
  });
  stageDropZone?.addEventListener("drop", async (e) => {
    dragDepth = 0;
    dropBanner?.classList.add("sk-hidden");
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".glb") || lower.endsWith(".gltf") || lower.endsWith(".obj")) {
      e.preventDefault();
      try {
        await handleLocal3dModelFile(file);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : "Error al soltar modelo 3D", "err");
      }
    } else if (lower.endsWith(".json")) {
      e.preventDefault();
      try {
        const imported = parseMmtSkinProject(await file.text());
        applyFullProjectState(imported, `Proyecto cargado: ${file.name}`);
      } catch (err) {
        setStatus(err instanceof Error ? err.message : "Archivo .mmtskin.json inválido", "err");
      }
    }
  });

  byId<HTMLButtonElement>("skGlResetMesh")?.addEventListener("click", async () => {
    try {
      await deleteCarModel(state.carId);
      customUploaded3dSlugs.delete(state.carId);
      populateCarSelectorFromWorker();
      syncLocalModelOption(null);
    } catch {
      // Ignore IndexedDB error
    }
    await restoreSaved3dModelForCar(state.carId);
    setStatus(
      carHas3dAvailable(state.carId)
        ? `Modelo local eliminado para ${state.carId}. Restaurado el modelo 3D HD del coche.`
        : `Modelo local eliminado para ${state.carId}. 🔒 Sin 3D propio — vista cambiada a UV 2D.`,
      "neutral",
    );
  });

  // Populate Car select grouped cleanly by class (GT3 > GTP > LMP2/LMP3 > GT4 & Cup > Fórmula > TCR)
  const carSelect = byId<HTMLSelectElement>("skCarSelect");
  const carSearchInput = byId<HTMLInputElement>("skCarSearch");
  carSearchInput?.addEventListener("input", () => {
    populateCarSelectorFromWorker();
  });
  byId<HTMLButtonElement>("skSaveCalibLocalBtn")?.addEventListener("click", () => {
    saveLocalCalibration(state.carId, state.zones);
    setStatus(`Calibración UV guardada en localStorage para ${state.carId}`, "ok");
  });
  if (carSelect) {
    populateCarSelectorFromWorker();
    carSelect.addEventListener("change", () => {
      const nextSlug = carSelect.value;
      const nextCar = getCarById(nextSlug);
      const indexed = (carsIndexData?.cars || []).find((c) => c.car_slug === nextSlug);
      const effectiveCategory = indexed?.category || nextCar.category;
      const effectiveName = indexed?.name || nextCar.name;
      state.carId = nextSlug;
      if (!state.name || state.name.startsWith("MMT ")) {
        state.name = `MMT · ${effectiveName} #${state.customNumber}`;
      }
      // Limpiar capas oficiales UV del coche anterior y actualizar automáticamente los logos de marca al coche nuevo
      const hadBrandUvLayer = state.decals.some((d) => /^official-uv-.*-brand_decals$/.test(d.id));
      state.decals = state.decals.filter((d) => !d.id.startsWith("official-uv-") || d.id.startsWith(`official-uv-${nextSlug}-`));
      const nextBrandDecal = BRAND_DECALS.find(
        (b) =>
          b.label.toLowerCase().includes(nextCar.brand.toLowerCase()) ||
          nextCar.brand.toLowerCase().includes(b.label.toLowerCase()),
      );
      if (nextBrandDecal) {
        for (const d of state.decals) {
          if (d.dataUrl && (d.dataUrl.includes("/assets/brand/logos/") || d.dataUrl.includes("/assets/skins/brands/"))) {
            d.dataUrl = nextBrandDecal.src;
            d.name = `Logo ${nextBrandDecal.label}`;
          }
        }
      }
      const localUv = getLocalUvMap(nextSlug);
      workerWireframeCanvas = null;
      workerSponsorBlocks = [];
      workerRestrictedPlates = [];
      workerSeriesSlots = [];
      if (localUv) {
        applyUvResponseToState(nextSlug, localUv);
      } else {
        state.zones = getArchetypeZones(effectiveCategory, nextSlug);
      }
      loadKitWireframeForCar(nextSlug);
      // Regla estricta: nunca añadir logos ni capas de sponsors automáticamente al cambiar de coche
      if (hadBrandUvLayer) {
        ensureCarOfficialBrandDecals(nextSlug);
      }
      syncOfficialKitUiForCar(nextSlug);
      renderSeriesDecalsForActiveCar();
      renderBrandDecalsForActiveCar();
      loadedTemplate = null;
      customPhotoShots = null;
      const bodyCat = mapCategoryStringToBody(effectiveCategory);
      glEngine.disposeDynamicTextures();
      glEngine.setCategory(bodyCat);
      glEngine.updateZones(state.zones);
      const glSel = byId<HTMLSelectElement>("skGlModelSelect");
      if (glSel) glSel.value = "auto";
      syncControlsFromState();
      scheduleRender();

      // Auto-restore cached .GLB / .GLTF for this car_slug from IndexedDB (or brand/category real .GLB)
      void restoreSaved3dModelForCar(nextSlug);
      void syncCarUvFromWorker(nextSlug);
    });
  }

  const DRIVER_PREFS_KEY = "mmt_skins_driver_prefs_v1";
  type SavedDriverPref = { customerId: string; number: string; name: string };
  function loadDriverPrefs(): Record<string, SavedDriverPref> {
    try {
      const raw = localStorage.getItem(DRIVER_PREFS_KEY);
      return raw ? (JSON.parse(raw) as Record<string, SavedDriverPref>) : {};
    } catch {
      return {};
    }
  }
  function saveCurrentDriverPref(): void {
    try {
      const prefs = loadDriverPrefs();
      prefs[state.driverId] = {
        customerId: state.customerId,
        number: state.customNumber,
        name: state.customDriverName,
      };
      localStorage.setItem(DRIVER_PREFS_KEY, JSON.stringify(prefs));
    } catch {}
  }

  const drvSelect = byId<HTMLSelectElement>("skDriverSelect");
  if (drvSelect) {
    drvSelect.innerHTML = DRIVER_PROFILES.map(
      (d) => `<option value="${d.id}">#${escapeHtml(d.number)} · ${escapeHtml(d.name)}</option>`,
    ).join("");
    drvSelect.addEventListener("change", () => {
      const drv = getDriverById(drvSelect.value);
      const saved = loadDriverPrefs()[drv.id];
      state.driverId = drv.id;
      state.customDriverName = saved?.name || drv.name;
      state.customNumber = saved?.number || drv.number;
      state.customerId = saved?.customerId || drv.customerId;
      customPhotoShots = null;
      syncControlsFromState();
      scheduleRender();
    });
  }

  byId<HTMLInputElement>("skDriverNumber")?.addEventListener("input", (e) => {
    state.customNumber = (e.target as HTMLInputElement).value.slice(0, 4);
    saveCurrentDriverPref();
    updateExportValidation();
    scheduleRender();
  });
  byId<HTMLInputElement>("skDriverName")?.addEventListener("input", (e) => {
    state.customDriverName = (e.target as HTMLInputElement).value.slice(0, 28);
    saveCurrentDriverPref();
    scheduleRender();
  });
  byId<HTMLInputElement>("skCustomerId")?.addEventListener("input", (e) => {
    state.customerId = (e.target as HTMLInputElement).value;
    saveCurrentDriverPref();
    updateExportValidation();
    persistState();
  });
  byId<HTMLInputElement>("skDesignName")?.addEventListener("input", (e) => {
    state.name = (e.target as HTMLInputElement).value;
    persistState();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-number-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = (btn.dataset.numberMode === "custom-number" ? "custom-number" : "sim-stamped") as NumberPlateMode;
      state.numberMode = mode;
      syncControlsFromState();
      scheduleRender();
      setStatus(
        mode === "custom-number"
          ? `Modo Dorsal Fijo activo: se exportarán car_${sanitizeCustomerId(state.customerId)}.tga y car_num_${sanitizeCustomerId(state.customerId)}.tga`
          : "Modo Oficial Sim-Stamped activo: placas laterales protegidas para iRacing.",
        "ok",
      );
    });
  });

  // Template Upload & Assisted Zone Detection
  byId<HTMLInputElement>("skTemplateInput")?.addEventListener("change", async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    setStatus(`Analizando plantilla ${file.name}...`);
    try {
      loadedTemplate = await loadTemplateFile(file);
      const car = getCarById(state.carId);
      const analysis = analyzeTemplateZones(loadedTemplate, car.defaultZones);
      for (const [key, rect] of Object.entries(analysis.detectedZones)) {
        if (rect) state.zones[key as ZoneKey] = rect;
      }
      showTemplateOverlay = true;
      showZonesOverlay = true;
      const wfChk = byId<HTMLInputElement>("skToggleWireframe");
      if (wfChk) wfChk.checked = true;
      const zChk = byId<HTMLInputElement>("skToggleZones");
      if (zChk) zChk.checked = true;
      const infoEl = byId<HTMLElement>("skTemplateSummary");
      if (infoEl) {
        const patInfo = loadedTemplate.carPatterns?.length
          ? ` + ${loadedTemplate.carPatterns.length} Car Patterns RGB listos en Diseño`
          : "";
        const extra = loadedTemplate.format === "PSD"
          ? ` · PSD nativo (${loadedTemplate.layerCount ?? 0} capas; ${loadedTemplate.partsOverlayCanvas ? "piezas/stickers oficiales preservados" : "guía wireframe lista"}${patInfo})`
          : "";
        infoEl.textContent = analysis.summary + extra;
      }
      state.psdPatternName = null;
      renderPsdPatternSelector();
      viewMode = "uv";
      updateViewModeUI();
      renderZoneList();
      glEngine.setCategory(mapCategoryStringToBody(car.category));
      glEngine.updateZones(state.zones);
      scheduleRender();
      setStatus(`Plantilla real de iRacing cargada (${analysis.width}×${analysis.height} ${analysis.format})`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error cargando plantilla", "err");
    }
  });

  byId<HTMLButtonElement>("skResetZones")?.addEventListener("click", () => {
    const car = getCarById(state.carId);
    state.zones = cloneZones(car.defaultZones);
    state.zoneOverrides = {};
    renderZoneList();
    scheduleRender();
    setStatus("Zonas y colores por pieza restaurados al mapa base del coche.", "ok");
  });

  // Modo "Ajustar cajas de zona" + Exportar JSON calibrado UV del coche actual
  let zoneEditMode = false;
  const editZonesBtn = byId<HTMLButtonElement>("skEditZonesBtn");
  editZonesBtn?.addEventListener("click", () => {
    zoneEditMode = !zoneEditMode;
    showZonesOverlay = true;
    const zChk = byId<HTMLInputElement>("skToggleZones");
    if (zChk) zChk.checked = true;
    if (zoneEditMode) {
      brushMode = false;
      const bBtn = byId<HTMLButtonElement>("skBrushToggle");
      if (bBtn) {
        bBtn.textContent = "Pincel libre: OFF";
        bBtn.classList.remove("sk-btn-primary");
      }
      if (viewMode !== "uv") {
        viewMode = "uv";
        updateViewModeUI();
      }
    }
    editZonesBtn.classList.toggle("sk-btn-primary", zoneEditMode);
    editZonesBtn.textContent = zoneEditMode ? "Ajustando cajas: ON" : "Ajustar cajas de zona";
    scheduleRender();
    setStatus(
      zoneEditMode
        ? "Modo ajuste activo: arrastra cualquier pieza o su esquina inferior derecha para calibrarla sobre el wireframe."
        : "Modo ajuste de cajas desactivado.",
      "ok",
    );
  });

  byId<HTMLButtonElement>("skExportCalibratedUvBtn")?.addEventListener("click", () => {
    const car = getCarById(state.carId);
    const toPx = (z: { x: number; y: number; w: number; h: number }) => ({
      x: Math.round(z.x * 2048),
      y: Math.round(z.y * 2048),
      width: Math.round(z.w * 2048),
      height: Math.round(z.h * 2048),
    });
    const payload = {
      car_slug: state.carId,
      car_name: car.name,
      native_resolution: "2048x2048",
      exported_at: new Date().toISOString(),
      zones: {
        hood: toPx(state.zones.hood),
        roof: toPx(state.zones.roof),
        left_side: { ...toPx(state.zones.leftSide), mirror_x: false },
        right_side: { ...toPx(state.zones.rightSide), mirror_x: true },
        rear_wing: { top_plane: toPx(state.zones.rearWing) },
        front_bumper: toPx(state.zones.frontBumper),
        rear_bumper: toPx(state.zones.rearBumper),
        mirrors: toPx(state.zones.mirrors),
      },
      restricted_number_plates: [
        { id: "left_plate", label: "Placa Dorsal Izq.", ...toPx(state.zones.numberPlateLeft) },
        { id: "right_plate", label: "Placa Dorsal Der.", ...toPx(state.zones.numberPlateRight) },
      ],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `uv_${state.carId}_calibrated.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`JSON UV calibrado descargado: uv_${state.carId}_calibrated.json`, "ok");
  });

  // Per-part car paint & Spec Map override bindings
  byId<HTMLInputElement>("skZonePaintColor")?.addEventListener("input", (e) => {
    const zk = selectedZone && !state.zones[selectedZone]?.restricted ? selectedZone : "hood";
    if (!state.zoneOverrides) state.zoneOverrides = {};
    state.zoneOverrides[zk] = { ...(state.zoneOverrides[zk] || {}), color: (e.target as HTMLInputElement).value };
    renderZoneList();
    scheduleRender();
  });
  byId<HTMLSelectElement>("skZonePaintFinish")?.addEventListener("change", (e) => {
    const zk = selectedZone && !state.zones[selectedZone]?.restricted ? selectedZone : "hood";
    const val = (e.target as HTMLSelectElement).value as FinishType | "";
    if (!state.zoneOverrides) state.zoneOverrides = {};
    state.zoneOverrides[zk] = { ...(state.zoneOverrides[zk] || {}), finish: val || undefined };
    renderZoneList();
    scheduleRender();
  });
  byId<HTMLButtonElement>("skZoneMirrorBtn")?.addEventListener("click", () => {
    if (selectedZone !== "leftSide" && selectedZone !== "rightSide") return;
    const other: ZoneKey = selectedZone === "leftSide" ? "rightSide" : "leftSide";
    const src = state.zoneOverrides?.[selectedZone];
    if (!state.zoneOverrides) state.zoneOverrides = {};
    state.zoneOverrides[other] = src ? { ...src } : undefined;
    renderZoneList();
    scheduleRender();
    setStatus("Color y acabado copiados al lateral simétrico (L ↔ R).", "ok");
  });
  byId<HTMLButtonElement>("skZonePaintReset")?.addEventListener("click", () => {
    const zk = selectedZone && !state.zones[selectedZone]?.restricted ? selectedZone : "hood";
    if (state.zoneOverrides) delete state.zoneOverrides[zk];
    renderZoneList();
    scheduleRender();
    setStatus(`Pieza ${state.zones[zk]?.label || zk} restaurada al color base.`, "neutral");
  });

  // Presets & Save/Load JSON
  const presetHost = byId<HTMLElement>("skPresetList");
  if (presetHost) {
    presetHost.innerHTML = SKIN_PRESETS.map(
      (p) => `
      <div class="sk-list-item" data-apply-preset="${p.id}">
        <div>
          <strong style="display:block;font-size:11.5px;">${escapeHtml(p.name)}</strong>
          <span style="font-size:10px;color:var(--sk-muted);">${escapeHtml(p.tagline)}</span>
        </div>
        <span style="width:14px;height:14px;border-radius:3px;background:${p.palette.accent};border:1px solid rgba(255,255,255,0.25);flex-shrink:0;"></span>
      </div>`,
    ).join("");
    presetHost.querySelectorAll<HTMLElement>("[data-apply-preset]").forEach((el) => {
      el.addEventListener("click", () => {
        const preset = SKIN_PRESETS.find((p) => p.id === el.dataset.applyPreset);
        if (!preset) return;
        state.pattern = preset.id;
        state.palette = { ...preset.palette };
        state.spec = { ...preset.spec };
        state.fontStyle = preset.fontStyle;
        customPhotoShots = null;
        syncControlsFromState();
        scheduleRender();
        setStatus(`Preset aplicado: ${preset.name}`, "ok");
      });
    });
  }

  byId<HTMLButtonElement>("skCleanCanvasBtn")?.addEventListener("click", () => {
    state.pattern = "freeform";
    state.surfaceTexture = "none";
    state.psdPatternName = null;
    state.zoneOverrides = {};
    state.decals = [];
    state.strokes = [];
    selectedDecalId = null;
    syncControlsFromState();
    scheduleRender();
    setStatus("Lienzo limpio en modo Diseño Libre listo para pintar o usar Muntrume AI.", "ok");
  });

  byId<HTMLButtonElement>("skSaveLocalBtn")?.addEventListener("click", () => {
    saveToLibrary(state);
    setStatus(`Guardado en biblioteca local: ${state.name}`, "ok");
  });

  byId<HTMLButtonElement>("skExportJsonBtn")?.addEventListener("click", () => {
    const fn = exportPresetJson(state);
    setStatus(`Preset exportado: ${fn}`, "ok");
  });

  byId<HTMLInputElement>("skImportJsonInput")?.addEventListener("change", async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as SkinDesignState;
      if (!parsed.carId || !parsed.palette || !parsed.zones) {
        throw new Error("El archivo JSON no corresponde a un preset válido de skins.muntru.me.");
      }
      state = parsed;
      selectedDecalId = state.decals[0]?.id ?? null;
      syncControlsFromState();
      scheduleRender();
      setStatus(`Preset importado: ${state.name}`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error importando JSON", "err");
    }
  });

  // Design Tab Bindings
  const bindColor = (id: string, key: keyof SkinDesignState["palette"]) => {
    byId<HTMLInputElement>(id)?.addEventListener("input", (e) => {
      state.palette[key] = (e.target as HTMLInputElement).value;
      renderPatternGallery();
      updateExportValidation();
      scheduleRender();
    });
  };
  bindColor("skColorPrimary", "primary");
  bindColor("skColorSecondary", "secondary");
  bindColor("skColorAccent", "accent");
  bindColor("skColorDetail", "detail");
  bindColor("skColorNum", "numberColor");
  bindColor("skColorNumBg", "numberBg");

  byId<HTMLButtonElement>("skMonoColorBtn")?.addEventListener("click", () => {
    state.palette.secondary = state.palette.primary;
    syncControlsFromState();
    scheduleRender();
    setStatus("Base monocolor activada (Secundario = Primario con contraste tonal automático).", "ok");
  });

  byId<HTMLButtonElement>("skClearAllDecalsBtn")?.addEventListener("click", () => {
    state.decals = [];
    selectedDecalId = null;
    renderDecalList();
    renderDecalEditor();
    scheduleRender();
    setStatus("Todos los logos/decals eliminados del coche.", "ok");
  });

  byId<HTMLSelectElement>("skPatternSelect")?.addEventListener("change", (e) => {
    state.pattern = (e.target as HTMLSelectElement).value as SkinDesignState["pattern"];
    state.activePattern116 = null;
    state.freeformRecipe = null;
    state.psdPatternName = null;
    renderPatternGallery();
    renderPsdPatternSelector();
    scheduleRender();
  });
  byId<HTMLSelectElement>("skSurfaceTexture")?.addEventListener("change", (e) => {
    state.surfaceTexture = (e.target as HTMLSelectElement).value as SurfaceTexture;
    renderPatternGallery();
    scheduleRender();
  });
  byId<HTMLSelectElement>("skPsdPatternSelect")?.addEventListener("change", (e) => {
    const val = (e.target as HTMLSelectElement).value;
    state.psdPatternName = val || null;
    renderPatternGallery();
    scheduleRender();
    if (val) setStatus(`Patrón oficial del .PSD activado (${val}) — recoloreado con tu paleta`, "ok");
  });
  byId<HTMLButtonElement>("skPsdPatternClear")?.addEventListener("click", () => {
    state.psdPatternName = null;
    renderPsdPatternSelector();
    renderPatternGallery();
    scheduleRender();
    setStatus("Volviendo a los patrones MMT del estudio.", "neutral");
  });
  document.querySelectorAll<HTMLButtonElement>("[data-quick-pal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parts = (btn.dataset.quickPal || "").split(",");
      if (parts.length < 4) return;
      state.palette.primary = parts[0];
      state.palette.secondary = parts[1];
      state.palette.accent = parts[2];
      state.palette.detail = parts[3];
      if (parts[4]) {
        state.pattern = parts[4] as PatternStyle;
        state.psdPatternName = null;
      }
      syncControlsFromState();
      scheduleRender();
      setStatus(`Paleta aplicada: ${btn.textContent?.trim() || "MMT"}`, "ok");
    });
  });

  // Motorsport Color Dictionary (applies clicked swatch to active channel: 1º / 2º / Ac. / Det.)
  let dictColorTarget: "primary" | "secondary" | "accent" | "detail" = "primary";
  document.querySelectorAll<HTMLButtonElement>("[data-dict-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.dictTarget;
      if (t === "primary" || t === "secondary" || t === "accent" || t === "detail") {
        dictColorTarget = t;
        document.querySelectorAll<HTMLButtonElement>("[data-dict-target]").forEach((b) => {
          b.classList.toggle("is-active", b.dataset.dictTarget === dictColorTarget);
        });
      }
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-dict-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hex = btn.dataset.dictColor;
      if (!hex) return;
      state.palette[dictColorTarget] = hex;
      syncControlsFromState();
      scheduleRender();
      const chName = dictColorTarget === "primary" ? "Primario" : dictColorTarget === "secondary" ? "Secundario" : dictColorTarget === "accent" ? "Acento" : "Detalles";
      setStatus(`Color ${chName}: ${btn.title || hex}`, "ok");
    });
  });

  // 1-Click Color Swap (1º ↔ 2º) & 3-Color Rotate (1º → 2º → Accent → 1º)
  byId<HTMLButtonElement>("skSwapColorsBtn")?.addEventListener("click", () => {
    const prevPrimary = state.palette.primary;
    state.palette.primary = state.palette.secondary;
    state.palette.secondary = prevPrimary;
    syncControlsFromState();
    scheduleRender();
    setStatus("Colores Primario y Secundario intercambiados.", "ok");
  });
  byId<HTMLButtonElement>("skRotateColorsBtn")?.addEventListener("click", () => {
    const p = state.palette.primary;
    const s = state.palette.secondary;
    const a = state.palette.accent;
    state.palette.primary = s;
    state.palette.secondary = a;
    state.palette.accent = p;
    syncControlsFromState();
    scheduleRender();
    setStatus("Combinación de colores rotada (1º → 2º → Acento).", "ok");
  });
  byId<HTMLSelectElement>("skFontSelect")?.addEventListener("change", (e) => {
    state.fontStyle = (e.target as HTMLSelectElement).value as SkinDesignState["fontStyle"];
    scheduleRender();
  });
  byId<HTMLInputElement>("skShowNumber")?.addEventListener("change", (e) => {
    state.showNumberOnCar = (e.target as HTMLInputElement).checked;
    scheduleRender();
  });
  byId<HTMLSelectElement>("skFinishSelect")?.addEventListener("change", (e) => {
    const finish = (e.target as HTMLSelectElement).value as FinishType;
    const defs = finishDefaults(finish);
    state.spec = { finish, ...defs };
    syncControlsFromState();
    scheduleRender();
  });
  byId<HTMLInputElement>("skSpecMetallic")?.addEventListener("input", (e) => {
    state.spec.metallic = Number((e.target as HTMLInputElement).value);
    scheduleRender();
  });
  byId<HTMLInputElement>("skSpecRoughness")?.addEventListener("input", (e) => {
    state.spec.roughness = Number((e.target as HTMLInputElement).value);
    scheduleRender();
  });
  byId<HTMLInputElement>("skSpecClearcoat")?.addEventListener("input", (e) => {
    state.spec.clearcoat = Number((e.target as HTMLInputElement).value);
    scheduleRender();
  });
  byId<HTMLInputElement>("skCarbonWeave")?.addEventListener("change", (e) => {
    state.spec.carbonAccent = (e.target as HTMLInputElement).checked;
    scheduleRender();
  });

  // Pro PBR Studio FX: Micro-Texture, Ambient Occlusion (0-40%), Custom AO Upload (IndexedDB), Endurance Grime (0-100%) & UV Edge Bleed
  const ensurePbrFx = () => {
    if (!state.pbrFx) state.pbrFx = { ...DEFAULT_PBR_STUDIO_FX };
    return state.pbrFx;
  };
  void loadCarAoMapFromIdb(state.carId).then((img) => {
    if (img) scheduleRender();
  });

  byId<HTMLSelectElement>("skPbrMicroSelect")?.addEventListener("change", (e) => {
    const kind = ((e.target as HTMLSelectElement).value || "none") as PbrMicroTexture;
    ensurePbrFx().microTexture = kind;
    glEngine.setMicroTexture(kind);
    scheduleRender();
    setStatus(`Micro-textura PBR aplicada: ${kind === "none" ? "Lisa" : kind}`, "ok");
  });
  byId<HTMLInputElement>("skPbrAoRange")?.addEventListener("input", (e) => {
    const pct = Number((e.target as HTMLInputElement).value) || 0;
    ensurePbrFx().aoIntensity = Math.max(0, Math.min(0.4, pct / 100));
    const lbl = byId<HTMLElement>("skPbrAoVal");
    if (lbl) lbl.textContent = `${pct} %`;
    scheduleRender();
  });
  byId<HTMLInputElement>("skPbrAutoAo")?.addEventListener("change", (e) => {
    ensurePbrFx().aoAutoPanelLines = (e.target as HTMLInputElement).checked;
    scheduleRender();
  });
  const aoUploadInput = byId<HTMLInputElement>("skUploadAoInput");
  byId<HTMLButtonElement>("skUploadAoBtn")?.addEventListener("click", () => aoUploadInput?.click());
  aoUploadInput?.addEventListener("change", async () => {
    const file = aoUploadInput.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      await saveCarAoMapToIdb(state.carId, dataUrl);
      if (ensurePbrFx().aoIntensity < 0.05) {
        ensurePbrFx().aoIntensity = 0.25;
        const r = byId<HTMLInputElement>("skPbrAoRange");
        const l = byId<HTMLElement>("skPbrAoVal");
        if (r) r.value = "25";
        if (l) l.textContent = "25 %";
      }
      scheduleRender();
      setStatus(`Mapa AO real cargado en IndexedDB para ${getCarById(state.carId).name} (modo Multiply).`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "No se pudo cargar el mapa AO.", "err");
    } finally {
      aoUploadInput.value = "";
    }
  });
  byId<HTMLInputElement>("skPbrGrimeRange")?.addEventListener("input", (e) => {
    const pct = Number((e.target as HTMLInputElement).value) || 0;
    ensurePbrFx().grimeIntensity = Math.max(0, Math.min(1, pct / 100));
    const lbl = byId<HTMLElement>("skPbrGrimeVal");
    if (lbl) lbl.textContent = `${pct} %`;
    scheduleRender();
  });
  byId<HTMLInputElement>("skPbrEdgeBleed")?.addEventListener("change", (e) => {
    ensurePbrFx().edgeBleedEnabled = (e.target as HTMLInputElement).checked;
    setStatus(
      ensurePbrFx().edgeBleedEnabled
        ? "Sangrado UV (Edge Padding 10 px) activo al exportar .TGA."
        : "Sangrado UV desactivado en exportación .TGA.",
      "neutral",
    );
  });

  // Freeform Brush & Shape Controls
  const brushToggleBtn = byId<HTMLButtonElement>("skBrushToggle");
  brushToggleBtn?.addEventListener("click", () => {
    brushMode = !brushMode;
    brushToggleBtn.textContent = brushMode ? "Pincel libre: ON (dibuja en el mapa)" : "Pincel libre: OFF";
    brushToggleBtn.classList.toggle("sk-btn-primary", brushMode);
    uvCanvas.style.cursor = brushMode ? "crosshair" : "grab";
    if (brushMode && viewMode !== "uv") {
      viewMode = "uv";
      updateViewModeUI();
    }
  });
  byId<HTMLInputElement>("skBrushColor")?.addEventListener("input", (e) => {
    brushColor = (e.target as HTMLInputElement).value;
  });
  byId<HTMLInputElement>("skBrushSize")?.addEventListener("input", (e) => {
    brushSize = Number((e.target as HTMLInputElement).value) * 0.007;
  });
  byId<HTMLInputElement>("skBrushMirror")?.addEventListener("change", (e) => {
    brushMirror = (e.target as HTMLInputElement).checked;
  });
  byId<HTMLButtonElement>("skBrushUndo")?.addEventListener("click", () => {
    if (Array.isArray(state.strokes) && state.strokes.length > 0) {
      state.strokes.pop();
      scheduleRender();
    }
  });
  byId<HTMLButtonElement>("skBrushClear")?.addEventListener("click", () => {
    state.strokes = [];
    scheduleRender();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-add-shape]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const shapeType = (btn.dataset.addShape as "stripe" | "triangle" | "circle") || "stripe";
      const label = shapeType === "stripe" ? "Franja libre" : shapeType === "triangle" ? "Triángulo" : "Círculo";
      const layer: DecalLayer = {
        id: `shape-${Date.now()}`,
        name: label,
        kind: "shape",
        shapeType,
        color: state.palette.accent,
        x: 0.5,
        y: 0.5,
        scale: shapeType === "stripe" ? 0.34 : 0.16,
        rotation: 0,
        opacity: 1,
        mirrorX: false,
      };
      state.decals.push(layer);
      selectedDecalId = layer.id;
      rightTab = "decals";
      updateRightTabUI();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      setStatus(`${label} añadida: arrástrala y rótala libremente sobre el mapa UV.`, "ok");
    });
  });

  // Decals Tab Bindings (Escudería MMT + Series iRacing/Trading Paints/IMSA/GT3 + Marcas por coche)
  const mountLibraryDecals = (containerId: string, items: LibraryDecalItem[], defaultMirror = false) => {
    const host = byId<HTMLElement>(containerId);
    if (!host) return;
    host.innerHTML = items
      .map(
        (item) =>
          `<button type="button" class="sk-btn sk-btn-sm" data-lib-decal="${item.id}" style="gap:5px;padding:3px 6px;font-size:10px;"><img src="${item.src}" alt="" width="18" height="12" crossorigin="anonymous" loading="lazy" style="object-fit:contain;" /><span>${escapeHtml(item.label)}</span></button>`,
      )
      .join("");
    host.querySelectorAll<HTMLButtonElement>("[data-lib-decal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = items.find((i) => i.id === btn.dataset.libDecal);
        if (!item) return;
        const targetZoneKey: ZoneKey =
          selectedZone ??
          (item.group === "series" ? "leftSide" : item.group === "brand" ? "hood" : "hood");
        const z = state.zones[targetZoneKey] || state.zones.hood;
        const realSlot =
          workerSponsorBlocks.length > 0
            ? workerSponsorBlocks[state.decals.length % workerSponsorBlocks.length]
            : null;
        const autoX = realSlot
          ? Math.max(0.05, Math.min(0.95, realSlot.cx))
          : Math.max(0.06, Math.min(0.94, z.x + z.w * 0.5));
        const autoY = realSlot
          ? Math.max(0.05, Math.min(0.95, realSlot.cy))
          : Math.max(
              0.06,
              Math.min(0.94, z.y + z.h * (item.group === "brand" && targetZoneKey === "hood" ? 0.34 : 0.5)),
            );
        const zoneCap = Math.max(0.055, Math.min(0.115, Math.min(z.w, z.h) * (item.group === "brand" ? 0.32 : 0.40)));
        const finalScale = Math.min(item.defaultScale ?? 0.085, zoneCap);
        const freeSpot = findFreeDecalSpot(autoX, autoY, finalScale, z);
        if (state.layerVisibility && state.layerVisibility.sponsors === false) {
          state.layerVisibility.sponsors = true;
        }
        const isRightSideInv =
          (state.zones.rightSide?.y ?? 0) + (state.zones.rightSide?.h ?? 0) * 0.5 <
          (state.zones.leftSide?.y ?? 1) + (state.zones.leftSide?.h ?? 0) * 0.5;
        const primaryRot = targetZoneKey === "rightSide" && isRightSideInv ? 180 : 0;
        const layer: DecalLayer = {
          id: `decal-lib-${Date.now()}`,
          name: `${item.label} (${ZONE_FRIENDLY_NAME[targetZoneKey] || targetZoneKey})`,
          kind: "custom",
          dataUrl: item.src,
          color: "#ffffff",
          x: freeSpot.x,
          y: freeSpot.y,
          scale: finalScale,
          rotation: primaryRot,
          opacity: 1,
          mirrorX: false,
          zoneHint: targetZoneKey,
        };
        state.decals.push(layer);
        if (defaultMirror && (targetZoneKey === "leftSide" || targetZoneKey === "rightSide")) {
          const oppZoneKey: ZoneKey = targetZoneKey === "leftSide" ? "rightSide" : "leftSide";
          const oppZ = state.zones[oppZoneKey];
          if (oppZ) {
            const oppSpot = findFreeDecalSpot(oppZ.x + oppZ.w * 0.5, oppZ.y + oppZ.h * 0.5, finalScale, oppZ);
            state.decals.push({
              ...layer,
              id: `decal-lib-${Date.now()}-R`,
              name: `${item.label} (${ZONE_FRIENDLY_NAME[oppZoneKey] || oppZoneKey})`,
              x: oppSpot.x,
              y: oppSpot.y,
              rotation: oppZoneKey === "rightSide" && isRightSideInv ? 180 : 0,
              zoneHint: oppZoneKey,
            });
          }
        }
        selectedDecalId = layer.id;
        pushUndoSnapshot();
        renderDecalList();
        renderDecalEditor();
        scheduleRender();
        setStatus(`Decal "${item.label}" añadido manualmente en ${ZONE_FRIENDLY_NAME[targetZoneKey] || targetZoneKey} (3D, GT y UV 2D actualizados).`, "ok");
      });
    });
  };

  mountLibraryDecals("skTeamDecals", TEAM_DECALS, false);

  function renderSeriesDecalsForActiveCar(): void {
    const meta = resolveCarMeta(state.carId);
    const profile = getCarSeriesProfile(state.carId, meta.category);
    const merged: LibraryDecalItem[] = [...profile.seriesDecals];
    for (const s of SERIES_DECALS) {
      if (!merged.some((m) => m.id === s.id || m.label.toLowerCase() === s.label.toLowerCase())) {
        merged.push(s);
      }
    }
    mountLibraryDecals("skSeriesDecals", merged, true);
  }
  renderSeriesDecalsForActiveCar();

  function renderBrandDecalsForActiveCar(): void {
    const car = getCarById(state.carId);
    const brandLow = (car.brand || "").toLowerCase();
    const sorted = [...BRAND_DECALS].sort((a, b) => {
      const aMatch = brandLow && (a.label.toLowerCase().includes(brandLow) || brandLow.includes(a.label.toLowerCase())) ? 0 : 1;
      const bMatch = brandLow && (b.label.toLowerCase().includes(brandLow) || brandLow.includes(b.label.toLowerCase())) ? 0 : 1;
      return aMatch - bMatch;
    });
    mountLibraryDecals("skBrandDecals", sorted, false);
    const firstBtn = byId<HTMLElement>("skBrandDecals")?.querySelector<HTMLButtonElement>("button");
    if (firstBtn && brandLow && (sorted[0]?.label.toLowerCase().includes(brandLow) || brandLow.includes(sorted[0]?.label.toLowerCase() || ""))) {
      firstBtn.classList.add("sk-btn-primary");
    }
  }
  renderBrandDecalsForActiveCar();

  // Official iRacing 1-click UV layers (100% real 1:1 UV files from user's local IndexedDB folder or officialKits)
  type OfficialKitEntry = { sourceSlug: string; layers: Record<string, string> };
  type OfficialKitManifest = Record<string, OfficialKitEntry>;
  let officialKits: OfficialKitManifest = {};
  let activeLocalKitLayers: Partial<Record<LocalKitLayerKey, string>> = {};
  let activeLocalKitSlug = "";

  const updateLocalKitsBadge = async () => {
    const badge = byId<HTMLElement>("skLocalKitsBadge");
    if (!badge) return;
    const sum = await getLocalKitsSummary();
    if (sum.layers > 0) {
      badge.textContent = `✓ ${sum.cars} coches · ${sum.layers} capas UV 1:1 reales indexadas en local (IndexedDB)`;
      badge.style.color = "#6ee7b7";
    } else {
      badge.innerHTML = `Selecciona tu carpeta <code>iRacing-Skins-Plantillas</code> (o arrástrala aquí) · 100 % local en IndexedDB.`;
      badge.style.color = "";
    }
  };
  void updateLocalKitsBadge();

  function syncOfficialKitUiForCar(carSlug: string): void {
    const slug = (carSlug || "").toLowerCase();
    if (activeLocalKitSlug !== slug) {
      activeLocalKitSlug = slug;
      void getLocalKitForCar(slug).then((localMap) => {
        if (activeLocalKitSlug !== slug) return;
        activeLocalKitLayers = localMap;
        renderOfficialKitButtonsState(carSlug);
      });
    }
    renderOfficialKitButtonsState(carSlug);
  }

  function renderOfficialKitButtonsState(carSlug: string): void {
    const slug = (carSlug || "").toLowerCase();
    const kit = officialKits[slug];
    const remoteLayers = kit?.layers || {};
    const getLayerUrl = (k: LocalKitLayerKey): string | undefined =>
      activeLocalKitLayers[k] || remoteLayers[k];

    const car = getCarById(carSlug);
    const meta = resolveCarMeta(carSlug);

    const btnBrand = byId<HTMLButtonElement>("skKitAddBrand");
    const btnCarDecal = byId<HTMLButtonElement>("skKitAddCarDecal");
    const btnImsa = byId<HTMLButtonElement>("skKitAddImsa");
    const btnSeries = byId<HTMLButtonElement>("skKitAddSeries");
    const btnWire = byId<HTMLButtonElement>("skKitAddWire");
    const btnShell = byId<HTMLButtonElement>("skKitAddShell");
    const statusEl = byId<HTMLElement>("skOfficialKitStatus");

    const hasActive = (key: string) => state.decals.some((d) => d.id === `official-uv-${carSlug}-${key}`);
    const applyBtn = (btn: HTMLButtonElement | null, key: LocalKitLayerKey, label: string) => {
      if (!btn) return;
      const active = hasActive(key);
      const ready = Boolean(getLayerUrl(key));
      btn.classList.remove("sk-hidden");
      btn.textContent = active ? `✓ ${label}` : ready ? `+ ${label}` : `+ ${label} (sin archivo)`;
      btn.classList.toggle("sk-btn-primary", active);
      btn.style.opacity = active || ready ? "1" : "0.68";
      btn.title = ready
        ? `Superponer capa oficial real de iRacing (${key}) en su posición exacta 1:1`
        : `Sin archivo real de iRacing para ${car.name} (${key}). Haz clic para cargar tu archivo local.`;
    };

    applyBtn(btnBrand, "brand_decals", `Logos ${car.brand} (1:1)`);
    applyBtn(btnCarDecal, "car_decal", `Decal Coche (1:1)`);
    applyBtn(btnImsa, "imsa_decals", `IMSA (1:1)`);
    applyBtn(btnSeries, "series_blocks", `Placas iRacing (1:1)`);
    applyBtn(btnWire, "wireframe", `Cascarón UV (1:1)`);
    applyBtn(btnShell, "shell_guide", `Guía UV (1:1)`);

    if (statusEl) {
      const readyNames: string[] = [];
      if (getLayerUrl("brand_decals")) readyNames.push(`Logos ${car.brand}`);
      if (getLayerUrl("car_decal")) readyNames.push("Decal Coche");
      if (getLayerUrl("imsa_decals")) readyNames.push("IMSA");
      if (getLayerUrl("series_blocks")) readyNames.push("Placas");
      if (getLayerUrl("wireframe")) readyNames.push("Cascarón");
      if (getLayerUrl("shell_guide")) readyNames.push("Guía");
      statusEl.textContent = readyNames.length > 0
        ? `${meta.name} · Capas reales de iRacing 1:1 listas: ${readyNames.join(" · ")} ✓`
        : `${meta.name} · Carga tu carpeta local de plantillas iRacing para asignar capas 1:1 reales.`;
    }
  }

  async function ensureCarOfficialBrandDecals(carSlug: string): Promise<void> {
    const slug = (carSlug || "").toLowerCase();
    const rawUrl = officialKits[slug]?.layers?.brand_decals;
    if (!rawUrl) return;
    const layerId = `official-uv-${carSlug}-brand_decals`;
    if (state.decals.some((d) => d.id === layerId)) return;
    const resolvedUrl = await fetchOfficialAssetAsDataUrl(rawUrl);
    if (!resolvedUrl || (state.carId || "").toLowerCase() !== slug) return;
    const car = getCarById(carSlug);
    state.decals.push({
      id: layerId,
      name: `Logos ${car.brand} (${car.name})`,
      kind: "custom",
      dataUrl: resolvedUrl,
      color: "#ffffff",
      x: 0.5,
      y: 0.5,
      scale: 1.0,
      rotation: 0,
      opacity: 1,
      mirrorX: false,
    });
    renderDecalList();
    renderDecalEditor();
    void safeRenderAll();
  }

  const officialAssetDataUrlCache = new Map<string, string>();

  async function fetchOfficialAssetAsDataUrl(url: string): Promise<string> {
    if (!url) return "";
    if (url.startsWith("data:") || url.startsWith("blob:")) return url;
    const cached = officialAssetDataUrlCache.get(url);
    if (cached) return cached;

    const tk = getVaultToken();
    const authHeaders: Record<string, string> = {};
    if (tk) authHeaders.Authorization = `Bearer ${tk}`;

    const targetUrl = isSameOriginKitFallbackUrl(url) ? url : edgeAssetUrl(url);
    try {
      const isSameOrigin = targetUrl.startsWith("/");
      const res = await fetch(
        targetUrl,
        isSameOrigin
          ? { credentials: "include", headers: authHeaders }
          : { mode: "cors", headers: authHeaders },
      );
      if (!res.ok) return "";
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("text/html") || ct.includes("application/json")) return "";
      const blob = await res.blob();
      if (!blob.size) return "";
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => resolve("");
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        officialAssetDataUrlCache.set(url, dataUrl);
        return dataUrl;
      }
    } catch {
      // Edge kit unavailable -> user can always use local IndexedDB iRacing folder
    }
    return "";
  }

  function fetchOfficialKitsAuthenticated(): Promise<void> {
    const tk = getVaultToken();
    const headers: Record<string, string> = {};
    if (tk) headers.Authorization = `Bearer ${tk}`;
    const loadManifest = async (): Promise<OfficialKitManifest> => {
      const targetUrl = `${edgeAssetUrl(SKINS_KITS_MANIFEST_URL)}?v=2`;
      try {
        const isSameOrigin = targetUrl.startsWith("/");
        const r = await fetch(
          targetUrl,
          isSameOrigin ? { credentials: "include", headers, cache: "no-cache" } : { mode: "cors", headers, cache: "no-cache" },
        );
        if (r.ok) {
          const ct = (r.headers.get("content-type") || "").toLowerCase();
          if (ct.includes("json")) return (await r.json()) as OfficialKitManifest;
        }
      } catch {
        // Edge manifest unavailable -> local IndexedDB folder remains active
      }
      return {};
    };
    return loadManifest()
      .then((data: OfficialKitManifest) => {
        const indexed: OfficialKitManifest = { ...(data || {}) };
        for (const entry of Object.values(data || {})) {
          if (entry?.sourceSlug && !indexed[entry.sourceSlug]) {
            indexed[entry.sourceSlug] = entry;
          }
        }
        if (indexed.astonmartinvantagegt3 && !indexed.amvantageevogt3) {
          indexed.amvantageevogt3 = indexed.astonmartinvantagegt3;
        }
        if (indexed.mercedesamggt3 && !indexed.mercedesamgevogt3) {
          indexed.mercedesamgevogt3 = indexed.mercedesamggt3;
        }
        applyOfficialKitFallbacks(indexed);
        officialKits = indexed;
        void loadKitWireframeForCar(state.carId);
        // Regla estricta: no inyectar logos automáticamente al arrancar; solo si el usuario los activa
        syncOfficialKitUiForCar(state.carId);
      })
      .catch(() => {});
  }
  void fetchOfficialKitsAuthenticated();

  const loadKitWireframeForCar = (carSlug: string): void => {
    const slug = (carSlug || "").toLowerCase();
    if (Object.keys(officialKits).length === 0) {
      void fetchOfficialKitsAuthenticated();
    }
    const layers = officialKits[slug]?.layers;
    const wireUrl = (activeLocalKitSlug === slug ? activeLocalKitLayers.wireframe : undefined) || layers?.wireframe;
    const mandatoryUrl = layers?.car_mandatory;

    if (!wireUrl) {
      kitWireframeCanvas = null;
      kitWireframeSlug = "";
    } else if (kitWireframeSlug !== slug || !kitWireframeCanvas) {
      kitWireframeSlug = slug;
      void fetchOfficialAssetAsDataUrl(wireUrl).then((resolvedWire) => {
        if (!resolvedWire || kitWireframeSlug !== slug) return;
        const img = new Image();
        img.onload = () => {
          if (kitWireframeSlug !== slug) return;
          const c = document.createElement("canvas");
          c.width = 2048;
          c.height = 2048;
          const cx = c.getContext("2d");
          if (cx) {
            cx.imageSmoothingEnabled = true;
            cx.imageSmoothingQuality = "high";
            cx.drawImage(img, 0, 0, 2048, 2048);
            kitWireframeCanvas = c;
            void safeRenderAll();
          }
        };
        img.onerror = () => {
          if (kitWireframeSlug === slug) kitWireframeCanvas = null;
        };
        img.src = resolvedWire;
      });
    }

    // Automatically load official iRacing Car_Mandatory layer (lights, grilles, vents, trim)
    // so both live preview and exported PNG/TGA look crisp, detailed & panel-separated!
    if (!mandatoryUrl) {
      setKitCarMandatoryCanvas(null);
    } else {
      void fetchOfficialAssetAsDataUrl(mandatoryUrl).then((resolvedMandatory) => {
        if (!resolvedMandatory || (state.carId || "").toLowerCase() !== slug) {
          if (!resolvedMandatory) setKitCarMandatoryCanvas(null);
          return;
        }
        const mImg = new Image();
        mImg.onload = () => {
          if ((state.carId || "").toLowerCase() !== slug) return;
          const c = document.createElement("canvas");
          c.width = 2048;
          c.height = 2048;
          const cx = c.getContext("2d");
          if (cx) {
            cx.imageSmoothingEnabled = true;
            cx.imageSmoothingQuality = "high";
            cx.drawImage(mImg, 0, 0, 2048, 2048);
            setKitCarMandatoryCanvas(c);
            void safeRenderAll();
          }
        };
        mImg.onerror = () => setKitCarMandatoryCanvas(null);
        mImg.src = resolvedMandatory;
      });
    }
  };

  const toggleOfficialUvLayer = async (layerKey: LocalKitLayerKey, label: string) => {
    const statusEl = byId<HTMLElement>("skOfficialKitStatus");
    try {
      const slug = (state.carId || "").toLowerCase();
      const car = getCarById(state.carId);
      const layerId = `official-uv-${state.carId}-${layerKey}`;
      const existingIdx = state.decals.findIndex((d) => d.id === layerId);
      if (existingIdx !== -1) {
        state.decals = state.decals.filter((d) => d.id !== layerId && !d.id.startsWith(`${layerId}-`));
        if (selectedDecalId === layerId || selectedDecalId?.startsWith(`${layerId}-`)) selectedDecalId = null;
        pushUndoSnapshot();
        renderDecalList();
        renderDecalEditor();
        syncOfficialKitUiForCar(state.carId);
        void safeRenderAll();
        const msg = `Capa UV 1:1 "${label}" quitada de ${car.name}.`;
        if (statusEl) statusEl.textContent = msg;
        setStatus(msg, "ok");
        return;
      }

      if (Object.keys(officialKits).length === 0) {
        await fetchOfficialKitsAuthenticated();
      }

      // Ensure local IndexedDB kit layers are loaded for this car (wrapped safely)
      if (activeLocalKitSlug !== slug) {
        activeLocalKitSlug = slug;
        try {
          activeLocalKitLayers = await getLocalKitForCar(slug);
        } catch {
          activeLocalKitLayers = {};
        }
      }

      const kit = officialKits[state.carId] || officialKits[slug];
      // Priority 1: Real 1:1 UV file from user's local IndexedDB folder (iRacing-Skins-Plantillas)
      // Priority 2: Real 1:1 UV kit layer from authenticated manifest
      // Strict rule: NEVER invent synthetic IMSA/GT3/brand decals when no real file exists.
      const localRealUrl = activeLocalKitLayers[layerKey];
      const remoteUrl = kit?.layers?.[layerKey] || `/assets/skins/kits/${slug}/${layerKey}.webp`;
      let verifiedRemoteUrl = "";
      if (!localRealUrl && remoteUrl) {
        verifiedRemoteUrl = await fetchOfficialAssetAsDataUrl(remoteUrl);
      }
      const resolvedUrl = localRealUrl || verifiedRemoteUrl;
      if (!resolvedUrl) {
        const missingMsg = `No hay archivo local "${label}" para ${car.name} en tu carpeta. Selecciona un archivo real (PNG/TGA/SVG) para asignarlo 1:1.`;
        if (statusEl) {
          statusEl.textContent = missingMsg;
          statusEl.style.color = "#fbbf24";
        }
        setStatus(missingMsg, "neutral");
        // Offer manual 1:1 file assignment without painting any invented decal
        const manualInput = document.createElement("input");
        manualInput.type = "file";
        manualInput.accept = ".png,.tga,.webp,.svg";
        manualInput.onchange = async () => {
          const picked = manualInput.files?.[0];
          if (!picked) return;
          try {
            const savedUrl = await saveManualKitLayerForCar(state.carId, layerKey, picked);
            activeLocalKitSlug = slug;
            activeLocalKitLayers = { ...activeLocalKitLayers, [layerKey]: savedUrl };
            syncOfficialKitUiForCar(state.carId);
            await toggleOfficialUvLayer(layerKey, label);
          } catch (saveErr) {
            const msg = saveErr instanceof Error ? saveErr.message : `No se pudo asignar "${picked.name}".`;
            if (statusEl) {
              statusEl.textContent = msg;
              statusEl.style.color = "#f87171";
            }
            setStatus(msg, "err");
          }
        };
        manualInput.click();
        return;
      }

      const layer: DecalLayer = {
        id: layerId,
        name: `${label} 1:1 (${car.name})`,
        kind: "custom",
        dataUrl: resolvedUrl,
        color: "#ffffff",
        x: 0.5,
        y: 0.5,
        scale: 1.0,
        rotation: 0,
        opacity: layerKey === "wireframe" || layerKey === "shell_guide" ? 0.55 : 1,
        mirrorX: false,
      };
      state.decals.push(layer);
      selectedDecalId = layer.id;

      pushUndoSnapshot();
      renderDecalList();
      renderDecalEditor();
      syncOfficialKitUiForCar(state.carId);
      scheduleRender();
      const okMsg = `✓ "${label}" (archivo 1:1 real) aplicado al milímetro sobre ${car.name}.`;
      if (statusEl) {
        statusEl.textContent = okMsg;
        statusEl.style.color = "#6ee7b7";
      }
      setStatus(okMsg, "ok");
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : `Error aplicando capa "${label}".`;
      if (statusEl) {
        statusEl.textContent = errMsg;
        statusEl.style.color = "#f87171";
      }
      setStatus(errMsg, "err");
    }
  };

  // Folder indexer button + webkitdirectory input + Drag & Drop folder support (100% local IndexedDB)
  const localKitsInput = byId<HTMLInputElement>("skLocalKitsFolderInput");
  if (localKitsInput) {
    localKitsInput.setAttribute("webkitdirectory", "");
    localKitsInput.setAttribute("directory", "");
  }
  const handleLocalKitsFiles = async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    const badge = byId<HTMLElement>("skLocalKitsBadge");
    if (badge) badge.textContent = `Indexando carpeta local (${files.length} archivos)...`;
    setStatus(`Indexando carpeta local de plantillas y decals (${files.length} archivos)...`, "neutral");
    const res = await indexLocalFolderFiles(files, (done, total) => {
      if (badge) badge.textContent = `Indexando capas UV 1:1 reales: ${done}/${total}...`;
    });
    await updateLocalKitsBadge();
    activeLocalKitSlug = ""; // force refresh for current car
    syncOfficialKitUiForCar(state.carId);
    setStatus(
      `Carpeta local indexada en IndexedDB: ${res.carsIndexed} coches y ${res.layersIndexed} capas UV 1:1 reales listas.`,
      res.layersIndexed > 0 ? "ok" : "neutral",
    );
  };

  // Restore saved FileSystemDirectoryHandle info on startup (zero re-selection friction!)
  void loadLocalKitsDirHandle().then(async (savedDir) => {
    if (!savedDir) return;
    const badge = byId<HTMLElement>("skLocalKitsBadge");
    const sum = await getLocalKitsSummary();
    if (badge && sum.layers > 0) {
      badge.textContent = `✓ Carpeta "${savedDir.name}" vinculada · ${sum.cars} coches · ${sum.layers} capas 1:1 en IndexedDB`;
      badge.style.color = "#6ee7b7";
    }
  });

  byId<HTMLButtonElement>("skLoadLocalKitsFolderBtn")?.addEventListener("click", async () => {
    const picker = (window as unknown as { showDirectoryPicker?: (o?: { mode?: string }) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker;
    if (typeof picker === "function") {
      try {
        const dirHandle = await picker({ mode: "read" });
        await saveLocalKitsDirHandle(dirHandle);
        setStatus(`Leyendo carpeta "${dirHandle.name}" y guardando permiso en IndexedDB...`, "neutral");
        const collected = await collectFilesFromDirectoryHandle(dirHandle);
        await handleLocalKitsFiles(collected);
        return;
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
      }
    }
    localKitsInput?.click();
  });
  localKitsInput?.addEventListener("change", () => {
    if (localKitsInput.files && localKitsInput.files.length > 0) {
      void handleLocalKitsFiles(localKitsInput.files);
      localKitsInput.value = "";
    }
  });

  const kitDropZone = byId<HTMLElement>("skOfficialKitDropZone");
  if (kitDropZone) {
    kitDropZone.addEventListener("dragover", (e) => {
      e.preventDefault();
      kitDropZone.style.borderColor = "#00e699";
    });
    kitDropZone.addEventListener("dragleave", () => {
      kitDropZone.style.borderColor = "rgba(0,230,153,0.35)";
    });
    kitDropZone.addEventListener("drop", async (e) => {
      e.preventDefault();
      kitDropZone.style.borderColor = "rgba(0,230,153,0.35)";
      const dt = e.dataTransfer;
      if (!dt) return;
      const collected: File[] = [];
      const readEntry = async (entry: FileSystemEntry, pathPrefix = ""): Promise<void> => {
        if (entry.isFile) {
          const f = await new Promise<File | null>((res) => (entry as FileSystemFileEntry).file(res, () => res(null)));
          if (f) {
            try {
              Object.defineProperty(f, "webkitRelativePath", { value: `${pathPrefix}${f.name}` });
            } catch {}
            collected.push(f);
          }
        } else if (entry.isDirectory) {
          const reader = (entry as FileSystemDirectoryEntry).createReader();
          let batch: FileSystemEntry[] = [];
          do {
            batch = await new Promise<FileSystemEntry[]>((res) => reader.readEntries(res, () => res([])));
            for (const child of batch) {
              await readEntry(child, `${pathPrefix}${entry.name}/`);
            }
          } while (batch.length > 0);
        }
      };
      if (dt.items && dt.items.length > 0) {
        for (const item of Array.from(dt.items)) {
          const entry = item.webkitGetAsEntry?.();
          if (entry) await readEntry(entry);
        }
      }
      if (collected.length > 0) {
        await handleLocalKitsFiles(collected);
      } else if (dt.files && dt.files.length > 0) {
        await handleLocalKitsFiles(dt.files);
      }
    });
  }

  const OFFICIAL_KIT_BUTTON_MAP: Record<string, { key: LocalKitLayerKey; label: string }> = {
    skKitAddBrand: { key: "brand_decals", label: "Logos Marca" },
    skKitAddCarDecal: { key: "car_decal", label: "Decal Coche" },
    skKitAddImsa: { key: "imsa_decals", label: "IMSA" },
    skKitAddSeries: { key: "series_blocks", label: "Placas Dorsales iRacing" },
    skKitAddWire: { key: "wireframe", label: "Cascarón UV" },
    skKitAddShell: { key: "shell_guide", label: "Guía UV" },
  };
  byId<HTMLElement>("skOfficialKitBar")?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button[id]");
    if (!btn) return;
    const entry = OFFICIAL_KIT_BUTTON_MAP[btn.id];
    if (!entry) return;
    e.preventDefault();
    void toggleOfficialUvLayer(entry.key, entry.label);
  });

  // 1-Click batch loader: adds ALL available real 1:1 official layers for the active car together
  byId<HTMLButtonElement>("skKitAddAll")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skKitAddAll");
    const statusEl = byId<HTMLElement>("skOfficialKitStatus");
    const slug = (state.carId || "").toLowerCase();
    const car = getCarById(state.carId);
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Cargando paquete oficial 1:1...";
    }
    try {
      if (Object.keys(officialKits).length === 0) {
        await fetchOfficialKitsAuthenticated();
      }
      if (activeLocalKitSlug !== slug) {
        activeLocalKitSlug = slug;
        try {
          activeLocalKitLayers = await getLocalKitForCar(slug);
        } catch {
          activeLocalKitLayers = {};
        }
      }
      const kit = officialKits[state.carId] || officialKits[slug];
      const packKeys: Array<{ key: LocalKitLayerKey; label: string }> = [
        { key: "brand_decals", label: `Logos ${car.brand}` },
        { key: "car_decal", label: "Decal Coche" },
        { key: "imsa_decals", label: "IMSA" },
        { key: "series_blocks", label: "Placas iRacing" },
      ];
      if (state.layerVisibility && state.layerVisibility.sponsors === false) {
        state.layerVisibility.sponsors = true;
      }
      const added: string[] = [];
      for (const item of packKeys) {
        const layerId = `official-uv-${state.carId}-${item.key}`;
        if (state.decals.some((d) => d.id === layerId)) {
          added.push(item.label);
          continue;
        }
        const localUrl = activeLocalKitLayers[item.key];
        const remoteUrl = kit?.layers?.[item.key] || `/assets/skins/kits/${slug}/${item.key}.webp`;
        const resolvedUrl = localUrl || (remoteUrl ? await fetchOfficialAssetAsDataUrl(remoteUrl) : "");
        if (!resolvedUrl) continue;
        state.decals.push({
          id: layerId,
          name: `${item.label} 1:1 (${car.name})`,
          kind: "custom",
          dataUrl: resolvedUrl,
          color: "#ffffff",
          x: 0.5,
          y: 0.5,
          scale: 1.0,
          rotation: 0,
          opacity: 1,
          mirrorX: false,
        });
        added.push(item.label);
      }
      if (added.length > 0) {
        pushUndoSnapshot();
        renderDecalList();
        renderDecalEditor();
        syncOfficialKitUiForCar(state.carId);
        void safeRenderAll();
        const msg = `✓ Paquete oficial 1:1 cargado en ${car.name}: ${added.join(" · ")}`;
        if (statusEl) {
          statusEl.textContent = msg;
          statusEl.style.color = "#6ee7b7";
        }
        setStatus(msg, "ok");
      } else {
        const msg = `No hay capas oficiales 1:1 disponibles en el servidor ni en tu carpeta local para ${car.name}.`;
        if (statusEl) {
          statusEl.textContent = msg;
          statusEl.style.color = "#fbbf24";
        }
        setStatus(msg, "neutral");
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "+ Añadir Paquete Oficial Completo (1:1)";
      }
    }
  });

  // Imported Finished Skin Editor (.TGA / .PNG / .PSD) — edit existing skins, cover/replace logos & add IMSA/brand decals
  const importSkinInput = byId<HTMLInputElement>("skImportSkinInput");
  const importSkinStatus = byId<HTMLElement>("skImportedSkinStatus");
  const importSkinTools = byId<HTMLElement>("skImportedSkinTools");
  const importClearBtn = byId<HTMLButtonElement>("skImpClearBtn");
  const patchModeBtn = byId<HTMLButtonElement>("skPatchModeBtn");

  const setPatchMode = (active: boolean) => {
    patchMode = active;
    if (active) brushMode = false;
    if (patchModeBtn) {
      patchModeBtn.classList.toggle("is-active", active);
      patchModeBtn.textContent = active ? "✓ Arrastra sobre el logo a tapar" : "🩹 Tapar logo / texto";
    }
    uvCanvas.style.cursor = active ? "crosshair" : "";
    if (active) {
      if (viewMode !== "uv") {
        viewMode = "uv";
        updateViewModeUI();
      }
      setStatus("Modo Tapar Logo activo: arrastra un recuadro sobre cualquier logo o texto viejo en el Mapa UV 2D", "ok");
    }
  };

  byId<HTMLButtonElement>("skQuickImportSkinBtn")?.addEventListener("click", () => {
    importSkinInput?.click();
  });

  importSkinInput?.addEventListener("change", async () => {
    const file = importSkinInput.files?.[0];
    if (!file) return;
    setStatus(`Importando skin "${file.name}"...`, "neutral");
    try {
      const loaded = await loadTemplateFile(file);
      setImportedBaseSkin(loaded.canvas, file.name);
      state.importedSkinFilter = { hue: 0, sat: 100, bright: 100 };
      if (importSkinStatus) {
        importSkinStatus.textContent = `✓ Skin cargada: ${file.name} (${loaded.width}×${loaded.height}). Usa "Tapar logo", añade nuevos logos/textos o aplica decals IMSA/Marca.`;
      }
      importSkinTools?.classList.remove("sk-hidden");
      importClearBtn?.classList.remove("sk-hidden");
      const hueEl = byId<HTMLInputElement>("skImpHue");
      const satEl = byId<HTMLInputElement>("skImpSat");
      const briEl = byId<HTMLInputElement>("skImpBright");
      if (hueEl) hueEl.value = "0";
      if (satEl) satEl.value = "100";
      if (briEl) briEl.value = "100";
      const hv = byId<HTMLElement>("skImpHueVal"); if (hv) hv.textContent = "0°";
      const sv = byId<HTMLElement>("skImpSatVal"); if (sv) sv.textContent = "100%";
      const bv = byId<HTMLElement>("skImpBrightVal"); if (bv) bv.textContent = "100%";
      scheduleRender();
      setStatus(`Skin "${file.name}" lista para editar en 2D y 3D · Exporta en .TGA / .PNG cuando acabes`, "ok");
    } catch (err) {
      setStatus(`Error importando skin: ${err instanceof Error ? err.message : "formato no soportado"}`, "err");
    } finally {
      importSkinInput.value = "";
    }
  });

  patchModeBtn?.addEventListener("click", () => setPatchMode(!patchMode));

  byId<HTMLButtonElement>("skImportReplaceTextBtn")?.addEventListener("click", () => {
    const raw = window.prompt("Texto, patrocinador o web a colocar sobre la skin:", "MUNTRU.ME");
    if (!raw || !raw.trim()) return;
    setPatchMode(false);
    const z = state.zones[selectedZone || "hood"] || state.zones.hood;
    const tx = lastPatchCenter ? lastPatchCenter.x : z.x + z.w * 0.5;
    const ty = lastPatchCenter ? lastPatchCenter.y : z.y + z.h * 0.5;
    const textLayer: DecalLayer = {
      id: `imp-txt-${Date.now()}`,
      name: raw.trim(),
      kind: "text",
      text: raw.trim(),
      color: "#ffffff",
      x: tx,
      y: ty,
      scale: 0.16,
      rotation: 0,
      opacity: 1,
      mirrorX: false,
      zoneHint: selectedZone || "hood",
    };
    state.decals.push(textLayer);
    selectedDecalId = textLayer.id;
    renderDecalList();
    renderDecalEditor();
    scheduleRender();
    setStatus(`Texto "${raw.trim()}" añadido · Muévelo o gíralo en el Mapa UV 2D`, "ok");
  });

  byId<HTMLButtonElement>("skImportAddBrandBtn")?.addEventListener("click", () => toggleOfficialUvLayer("brand_decals", "Logos Marca iRacing"));
  byId<HTMLButtonElement>("skImportAddImsaBtn")?.addEventListener("click", () => toggleOfficialUvLayer("imsa_decals", "Distintivo iRacing (Morro)"));
  byId<HTMLButtonElement>("skImportAddSeriesBtn")?.addEventListener("click", () => toggleOfficialUvLayer("series_blocks", "Placas Dorsales iRacing"));

  const syncImportedFilter = () => {
    const hue = Number(byId<HTMLInputElement>("skImpHue")?.value || 0);
    const sat = Number(byId<HTMLInputElement>("skImpSat")?.value || 100);
    const bright = Number(byId<HTMLInputElement>("skImpBright")?.value || 100);
    state.importedSkinFilter = { hue, sat, bright };
    const hv = byId<HTMLElement>("skImpHueVal"); if (hv) hv.textContent = `${hue}°`;
    const sv = byId<HTMLElement>("skImpSatVal"); if (sv) sv.textContent = `${sat}%`;
    const bv = byId<HTMLElement>("skImpBrightVal"); if (bv) bv.textContent = `${bright}%`;
    scheduleRender();
  };
  byId<HTMLInputElement>("skImpHue")?.addEventListener("input", syncImportedFilter);
  byId<HTMLInputElement>("skImpSat")?.addEventListener("input", syncImportedFilter);
  byId<HTMLInputElement>("skImpBright")?.addEventListener("input", syncImportedFilter);
  byId<HTMLButtonElement>("skImpResetFilterBtn")?.addEventListener("click", () => {
    const h = byId<HTMLInputElement>("skImpHue"); if (h) h.value = "0";
    const s = byId<HTMLInputElement>("skImpSat"); if (s) s.value = "100";
    const b = byId<HTMLInputElement>("skImpBright"); if (b) b.value = "100";
    syncImportedFilter();
  });

  importClearBtn?.addEventListener("click", () => {
    setImportedBaseSkin(null);
    setPatchMode(false);
    state.importedSkinFilter = undefined;
    importSkinTools?.classList.add("sk-hidden");
    importClearBtn.classList.add("sk-hidden");
    if (importSkinStatus) {
      importSkinStatus.textContent = "Sube cualquier skin de Trading Paints o iRacing para tapar/reemplazar logos, cambiar letras y poner decals IMSA o de marca.";
    }
    scheduleRender();
    setStatus("Skin importada quitada · Volviendo al modo de diseño de estudio", "ok");
  });

  // Default Stamps Gallery (Trading Paints Paint Builder Pro style)
  const renderDefaultStamps = () => {
    const grid = byId<HTMLElement>("skDefaultStampsGrid");
    if (!grid) return;
    const query = (byId<HTMLInputElement>("skStampSearch")?.value || "").trim().toLowerCase();
    const color = byId<HTMLInputElement>("skStampColor")?.value || state.palette.accent || "#00e699";
    const list = query
      ? DEFAULT_STAMPS.filter((s) => s.label.toLowerCase().includes(query) || s.category.includes(query))
      : DEFAULT_STAMPS;
    grid.innerHTML = list
      .map((s) => {
        const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg(color))}`;
        return `<button type="button" class="sk-btn sk-btn-sm" data-add-stamp="${s.id}" title="${escapeHtml(s.label)}" style="flex-direction:column;gap:4px;padding:6px 4px;height:auto;">
          <img src="${dataUri}" alt="" width="34" height="34" style="object-fit:contain;pointer-events:none;" />
          <span style="font-size:10px;line-height:1.1;text-align:center;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(s.label)}</span>
        </button>`;
      })
      .join("");

    grid.querySelectorAll<HTMLButtonElement>("[data-add-stamp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const stamp = DEFAULT_STAMPS.find((s) => s.id === btn.dataset.addStamp);
        if (!stamp) return;
        pushUndoSnapshot();
        const chosenColor = byId<HTMLInputElement>("skStampColor")?.value || state.palette.accent || "#00e699";
        const z = state.zones[selectedZone || "hood"] || state.zones.hood;
        const layer: DecalLayer = {
          id: `stamp-${Date.now()}`,
          name: `Stamp: ${stamp.label}`,
          kind: "builtin",
          assetId: stamp.id,
          color: chosenColor,
          x: Math.max(0.08, Math.min(0.92, z.x + z.w * 0.5)),
          y: Math.max(0.08, Math.min(0.92, z.y + z.h * 0.5)),
          scale: stamp.defaultScale,
          rotation: 0,
          opacity: 1,
          mirrorX: stamp.category === "stripes" || stamp.category === "racing",
          zoneHint: selectedZone || "hood",
        };
        state.decals.push(layer);
        selectedDecalId = layer.id;
        if (viewMode === "showroom") {
          viewMode = "uv";
          updateViewModeUI();
        }
        renderDecalList();
        renderDecalEditor();
        scheduleRender();
        setStatus(`Stamp "${stamp.label}" añadido · Arrástralo, escala desde la esquina verde o cambia su color`, "ok");
      });
    });
  };

  byId<HTMLInputElement>("skStampSearch")?.addEventListener("input", renderDefaultStamps);
  byId<HTMLInputElement>("skStampColor")?.addEventListener("input", renderDefaultStamps);
  renderDefaultStamps();

  // Undo / Redo stack (Ctrl+Z / Ctrl+Y) wired to full-state snapshots
  recordHistorySnapshot(state);
  const doUndo = () => {
    if (undoStack.length <= 1) return;
    const currentRaw = undoStack.pop();
    if (currentRaw) redoStack.push(currentRaw);
    const prevRaw = undoStack[undoStack.length - 1];
    if (prevRaw) {
      try {
        const parsed = JSON.parse(prevRaw) as SkinDesignState;
        lastRecordedFingerprint = computeStateFingerprint(parsed);
        applyFullProjectState(parsed, "Deshacer aplicado (Ctrl+Z).", true);
      } catch {}
    }
    syncUndoRedoButtonsUI();
  };
  const doRedo = () => {
    if (redoStack.length === 0) return;
    const nextRaw = redoStack.pop();
    if (!nextRaw) return;
    undoStack.push(nextRaw);
    try {
      const parsed = JSON.parse(nextRaw) as SkinDesignState;
      lastRecordedFingerprint = computeStateFingerprint(parsed);
      applyFullProjectState(parsed, "Rehacer aplicado (Ctrl+Y).", true);
    } catch {}
    syncUndoRedoButtonsUI();
  };
  byId<HTMLButtonElement>("skUndoBtn")?.addEventListener("click", doUndo);
  byId<HTMLButtonElement>("skRedoBtn")?.addEventListener("click", doRedo);
  window.addEventListener("keydown", (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
      e.preventDefault();
      doUndo();
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
      e.preventDefault();
      doRedo();
    }
  });

  byId<HTMLButtonElement>("skAddTextDecal")?.addEventListener("click", () => {
    const txtInput = byId<HTMLInputElement>("skCustomTextInput");
    const colorInput = byId<HTMLInputElement>("skCustomTextColor");
    const zoneSel = byId<HTMLSelectElement>("skCustomZoneSelect");
    const txt = txtInput?.value.trim() || "MUNTRUME";
    const choice = zoneSel?.value || "auto";
    const placed = resolveRaceSafePlacement(choice, 0.14);
    const layer: DecalLayer = {
      id: `decal-txt-${Date.now()}`,
      name: `Texto: ${txt}`,
      kind: "text",
      text: txt,
      color: colorInput?.value || state.palette.detail || "#ffffff",
      x: placed.x,
      y: placed.y,
      scale: placed.scale,
      rotation: placed.rotation,
      opacity: 1,
      mirrorX: placed.mirrorX,
      zoneHint: placed.zoneHint,
    };
    state.decals.push(layer);
    selectedDecalId = layer.id;
    pushUndoSnapshot();
    renderDecalList();
    renderDecalEditor();
    scheduleRender();
    setStatus(`Texto "${txt}" colocado en ${placed.zoneLabel} (zona visible sin solapes)`, "ok");
  });

  byId<HTMLInputElement>("skUploadLogoInput")?.addEventListener("change", (e) => {
    const inputEl = e.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (!file) return;
    const zoneSel = byId<HTMLSelectElement>("skCustomZoneSelect");
    const choice = zoneSel?.value || "auto";
    const reader = new FileReader();
    reader.onload = () => {
      const placed = resolveRaceSafePlacement(choice, 0.15);
      const layer: DecalLayer = {
        id: `decal-img-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ""),
        kind: "custom",
        dataUrl: String(reader.result || ""),
        color: "#ffffff",
        x: placed.x,
        y: placed.y,
        scale: placed.scale,
        rotation: placed.rotation,
        opacity: 1,
        mirrorX: placed.mirrorX,
        zoneHint: placed.zoneHint,
      };
      state.decals.push(layer);
      selectedDecalId = layer.id;
      pushUndoSnapshot();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      setStatus(`Logo "${layer.name}" colocado en ${placed.zoneLabel} (zona visible sin solapes)`, "ok");
    };
    reader.readAsDataURL(file);
    inputEl.value = "";
  });

  byId<HTMLButtonElement>("skAutoPlaceSelectedBtn")?.addEventListener("click", () => {
    const d = state.decals.find((item) => item.id === selectedDecalId);
    if (!d) {
      setStatus("Selecciona primero un logo o texto de tu lista de capas para reubicarlo.", "neutral");
      return;
    }
    if (d.scale >= 0.95) {
      setStatus("Las capas UV 1:1 completas de iRacing mantienen su alineación exacta.", "neutral");
      return;
    }
    const zoneSel = byId<HTMLSelectElement>("skCustomZoneSelect");
    const choice = zoneSel?.value || "auto";
    const placed = resolveRaceSafePlacement(choice, d.scale, d.id);
    d.x = placed.x;
    d.y = placed.y;
    d.rotation = placed.rotation;
    d.mirrorX = placed.mirrorX;
    d.zoneHint = placed.zoneHint;
    pushUndoSnapshot();
    renderDecalEditor();
    scheduleRender();
    setStatus(`"${d.name}" reubicado en ${placed.zoneLabel} sin tapar dorsales ni otros logos.`, "ok");
  });

  // 1-Click Pro Motorsport Palettes (inspired by dataset_manifest.json 4,483 iRacing skins)
  document.querySelectorAll<HTMLButtonElement>("[data-quick-pal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const parts = String(btn.dataset.quickPal || "").split(",");
      if (parts.length < 5) return;
      state.palette.primary = parts[0];
      state.palette.secondary = parts[1];
      state.palette.accent = parts[2];
      state.palette.detail = parts[3];
      state.pattern = parts[4] as SkinDesignState["pattern"];
      syncControlsFromState();
      scheduleRender();
      setStatus(`Paleta aplicada: ${btn.textContent?.trim() || "Motorsport"}`, "ok");
    });
  });

  // Muntrume AI Freeform Vector Livery Engine (unlimited procedural Canvas2D/Path2D designs)
  const applyFreeformVectorRecipe = (recipe: FreeformVectorRecipe) => {
    previousStateBeforeAi = JSON.parse(JSON.stringify(state)) as SkinDesignState;
    const keepColors = Boolean(byId<HTMLInputElement>("skAiKeepColors")?.checked);
    state.activePattern116 = null;
    state.freeformRecipe = recipe;
    state.pattern = "solid-factory";
    state.psdPatternName = null;
    state.name = `${recipe.title} · #${state.customNumber}`;
    if (!keepColors) {
      state.palette = { ...state.palette, ...recipe.palette };
    }
    state.spec = { finish: recipe.finish, ...finishDefaults(recipe.finish) };
    const badge = byId<HTMLElement>("skVectorRecipeBadge");
    if (badge) badge.textContent = `${recipe.shapes.length} formas`;
    const out = byId<HTMLElement>("skGeminiOutput");
    if (out) {
      const typesList = Array.from(new Set(recipe.shapes.map((s) => s.type))).join(", ");
      out.innerHTML = `<div class="sk-help" style="margin-top:6px;padding:8px;border-radius:8px;background:rgba(0,230,153,0.08);border:1px solid rgba(0,230,153,0.28);font-size:11px;">
        <strong style="color:#6ee7b7;">${recipe.title}</strong><br/>
        <span>${recipe.shapes.length} formas vectoriales libres (${typesList}) · Acabado: <b>${recipe.finish}</b> · Seed: <code>${recipe.seed.toString(36)}</code></span>
      </div>`;
    }
    pushUndoSnapshot();
    syncControlsFromState();
    scheduleRender();
    setStatus(`Diseño vectorial libre aplicado (${recipe.shapes.length} formas · ${recipe.finish}). Editable capa por capa.`, "ok");
  };

  const runLocalFreeformVector = (forceNewSeed = false) => {
    try {
      const promptText = byId<HTMLTextAreaElement>("skGeminiPrompt")?.value?.trim() || "Livery motorsport agresivo con curvas aerodinámicas";
      const keepColors = Boolean(byId<HTMLInputElement>("skAiKeepColors")?.checked);
      const nextSeed = forceNewSeed ? ((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0) : undefined;
      const recipe = generateFreeformRecipeFromPrompt(promptText, nextSeed, keepColors ? state.palette : undefined);
      applyFreeformVectorRecipe(recipe);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error generando diseño vectorial libre.", "err");
    }
  };

  byId<HTMLButtonElement>("skVectorFreeBtn")?.addEventListener("click", () => runLocalFreeformVector(false));
  byId<HTMLButtonElement>("skVectorRerollBtn")?.addEventListener("click", () => runLocalFreeformVector(true));
  byId<HTMLButtonElement>("skVectorClearBtn")?.addEventListener("click", () => {
    state.freeformRecipe = null;
    const badge = byId<HTMLElement>("skVectorRecipeBadge");
    if (badge) badge.textContent = "Sin límites";
    const out = byId<HTMLElement>("skGeminiOutput");
    if (out) out.innerHTML = "";
    pushUndoSnapshot();
    scheduleRender();
    setStatus("Capa vectorial libre eliminada. Vuelves al patrón estándar.", "neutral");
  });

  // Quick inspiration chips generate instant 0-token freeform vector liveries
  document.querySelectorAll<HTMLButtonElement>("[data-ai-quick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const promptEl = byId<HTMLTextAreaElement>("skGeminiPrompt");
      if (promptEl && btn.dataset.aiQuick) {
        promptEl.value = btn.dataset.aiQuick;
      }
      runLocalFreeformVector(true);
    });
  });

  function resolveAiDecalAsset(hint: string | undefined, kind: string | undefined, carBrand: string): { kind: DecalLayer["kind"]; dataUrl?: string; shapeType?: "stripe" | "triangle" | "circle"; label: string } {
    const h = String(hint || "").toLowerCase();
    if (kind === "shape" || h === "stripe" || h === "triangle" || h === "circle") {
      const st = h === "triangle" ? "triangle" : h === "circle" ? "circle" : "stripe";
      return { kind: "shape", shapeType: st, label: st === "stripe" ? "Franja Muntrume AI" : st === "triangle" ? "Acento Triangular" : "Círculo" };
    }
    const allLib = [...TEAM_DECALS, ...SERIES_DECALS, ...BRAND_DECALS];
    const exact = allLib.find((i) => i.id === h);
    if (exact) return { kind: "custom", dataUrl: exact.src, label: exact.label };
    if (kind === "brand") {
      const bMatch = BRAND_DECALS.find((b) => b.label.toLowerCase().includes(carBrand.toLowerCase()) || carBrand.toLowerCase().includes(b.label.toLowerCase()));
      if (bMatch) return { kind: "custom", dataUrl: bMatch.src, label: bMatch.label };
    }
    if (kind === "series") {
      return { kind: "custom", dataUrl: SERIES_DECALS[0].src, label: SERIES_DECALS[0].label };
    }
    return { kind: "custom", dataUrl: TEAM_DECALS[0].src, label: TEAM_DECALS[0].label };
  }

  let previousStateBeforeAi: SkinDesignState | null = null;

  byId<HTMLButtonElement>("skGeminiDesignBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skGeminiDesignBtn")!;
    const out = byId<HTMLElement>("skGeminiOutput")!;
    const promptText = byId<HTMLTextAreaElement>("skGeminiPrompt")?.value || "";
    const seriesVal = byId<HTMLSelectElement>("skAiSeriesSelect")?.value || "IMSA Endurance";
    btn.disabled = true;
    setStatus("Muntrume AI diseñando tu coche completo...");
    try {
      const aiRes = await fetchWorkerAiAssist({
        car_slug: state.carId,
        series: seriesVal,
        style: promptText || "MMT Endurance agresivo y limpio",
        driver_number: state.customNumber,
        finish: state.spec.finish,
        zones: state.zones,
        colors: {
          primary: state.palette.primary,
          secondary: state.palette.secondary,
          accent: state.palette.accent,
        },
      });
      const plan = aiRes.design_plan;
      const car = getCarById(state.carId);

      // Guardar instantánea previa para poder deshacer en 1 clic
      previousStateBeforeAi = JSON.parse(JSON.stringify(state)) as SkinDesignState;

      // AUTO-APLICAR TODO LIMPIO (aplica el patrón real de pintura + paleta + acabado + logos en Sponsor Blocks)
      state.name = `${plan.title} · #${state.customNumber}`;
      const allowedPatterns = new Set([
        "solid-factory",
        "pearl-shift",
        "carbon-exposed",
        "forged-carbon",
        "stealth-camo",
        "hex-stealth",
        "topo-flow",
        "halftone-pro",
        "brushed-metal",
        "freeform",
        "endurance",
        "sprint",
        "carbon-stealth",
        "tricolor",
        "clean-minimal",
        "geo-camo",
        "hex-tech",
        "apex-fade",
        "heritage-gulf",
        "factory-chevron",
        "lightning-drift",
      ]);
      const keepColors = Boolean(byId<HTMLInputElement>("skAiKeepColors")?.checked);
      const includeLogos = Boolean(byId<HTMLInputElement>("skAiIncludeLogos")?.checked);

      state.pattern = (allowedPatterns.has(plan.pattern) ? plan.pattern : "solid-factory") as SkinDesignState["pattern"];
      state.psdPatternName = null;
      state.strokes = [];
      if (!keepColors) {
        state.palette = {
          ...state.palette,
          primary: plan.palette.primary || state.palette.primary,
          secondary: plan.palette.secondary || state.palette.secondary,
          accent: plan.palette.accent || state.palette.accent,
          detail: plan.palette.detail || state.palette.detail,
        };
      }
      state.spec = { finish: plan.finish || "satin", ...finishDefaults(plan.finish || "satin") };
      // Synthesize unlimited freeform vector geometry on top of the AI palette & finish
      const aiVecRecipe = generateFreeformRecipeFromPrompt(
        `${promptText} ${plan.title || ""} ${plan.rationale || ""}`.trim(),
        undefined,
        state.palette,
      );
      aiVecRecipe.source = "ai-vector";
      aiVecRecipe.title = plan.title || aiVecRecipe.title;
      aiVecRecipe.finish = state.spec.finish;
      state.freeformRecipe = aiVecRecipe;
      const vecBadge = byId<HTMLElement>("skVectorRecipeBadge");
      if (vecBadge) vecBadge.textContent = `IA · ${aiVecRecipe.shapes.length} formas`;

      const newDecals: DecalLayer[] = [];
      if (includeLogos) {
        // Nunca inyectar logos sueltos de fabricante (kind === "brand") porque iRacing ya los incluye en el modelo 3D
        const rawLayers = (Array.isArray(plan.layers) ? plan.layers : [])
          .filter((l) => l && l.kind !== "brand" && String(l.asset_hint || "").toLowerCase() !== "brand")
          .slice(0, 6);
        for (let i = 0; i < rawLayers.length; i++) {
          const l = rawLayers[i];
          const nx = l.x > 1 ? l.x / 2048 : l.x;
          const ny = l.y > 1 ? l.y / 2048 : l.y;
          const asset = resolveAiDecalAsset(l.asset_hint, l.kind, car.brand);
          newDecals.push({
            id: `ai-layer-${Date.now()}-${i}`,
            name: l.element || asset.label,
            kind: asset.kind,
            dataUrl: asset.dataUrl,
            shapeType: asset.shapeType,
            color: l.color || state.palette.accent,
            x: Math.max(0.06, Math.min(0.94, Number.isFinite(nx) ? nx : 0.5)),
            y: Math.max(0.06, Math.min(0.94, Number.isFinite(ny) ? ny : 0.5)),
            scale: Math.max(0.06, Math.min(0.38, Number.isFinite(l.scale) ? l.scale : 0.14)),
            rotation: Number.isFinite(l.rotation) ? l.rotation : 0,
            opacity: 1,
            mirrorX: Boolean(l.mirror_x),
          });
        }
      }

      // Si Muntrume AI no devolvió capas, colocar un kit limpio MMT + Marca + Serie automáticamente
      if (newDecals.length === 0) {
        const brandMatch = BRAND_DECALS.find((b) => car.brand.toLowerCase().includes(b.label.toLowerCase()));
        const seriesMatch = SERIES_DECALS.find((s) => s.label.toLowerCase().includes(seriesVal.toLowerCase().split(" ")[0])) || SERIES_DECALS[0];
        newDecals.push(
          { id: `ai-def-1-${Date.now()}`, name: "Escudo MMT", kind: "custom", dataUrl: TEAM_DECALS[0].src, color: "#ffffff", x: 0.5, y: 0.18, scale: 0.14, rotation: 0, opacity: 1, mirrorX: false },
          { id: `ai-def-2-${Date.now()}`, name: "Muntrume Lateral", kind: "custom", dataUrl: TEAM_DECALS[1].src, color: "#ffffff", x: 0.22, y: 0.56, scale: 0.22, rotation: 0, opacity: 1, mirrorX: true },
          { id: `ai-def-3-${Date.now()}`, name: seriesMatch.label, kind: "custom", dataUrl: seriesMatch.src, color: "#ffffff", x: 0.22, y: 0.42, scale: 0.13, rotation: 0, opacity: 1, mirrorX: true },
        );
        if (brandMatch) {
          newDecals.push({ id: `ai-def-4-${Date.now()}`, name: brandMatch.label, kind: "custom", dataUrl: brandMatch.src, color: "#ffffff", x: 0.5, y: 0.09, scale: 0.08, rotation: 0, opacity: 1, mirrorX: false });
        }
      }

      state.decals = newDecals;
      selectedDecalId = newDecals[0]?.id ?? null;
      customPhotoShots = mapWorkerPhotoGuideToShots(state.carId, state.customNumber, aiRes.photo_guide, state.customerId);
      syncControlsFromState();
      renderPhotoGuide();
      scheduleRender();

      out.innerHTML = `
        <div class="sk-shot-card">
          <strong>✓ Aplicado automáticamente: ${escapeHtml(plan.title)}</strong>
          <p class="sk-help">${escapeHtml(plan.rationale)}</p>
          <div class="sk-row">
            ${Object.values(plan.palette)
              .slice(0, 4)
              .map((hex) => `<span style="width:20px;height:20px;border-radius:4px;background:${hex};border:1px solid rgba(255,255,255,0.2);"></span>`)
              .join("")}
            <span class="sk-tag">${escapeHtml(plan.finish)} · ${newDecals.length} capas</span>
          </div>
          <div class="sk-row" style="margin-top:8px;">
            <button type="button" id="skAiUndoBtn" class="sk-btn sk-btn-sm">↩ Deshacer diseño IA</button>
          </div>
          <p class="sk-help" style="color:var(--sk-accent);margin-top:6px;">Ya está listo en el lienzo. Ve a <strong>Exportar</strong> para descargar tu <code>car_&lt;id&gt;.tga</code> y ver la guía de fotos Trading Paints.</p>
        </div>
      `;
      byId<HTMLButtonElement>("skAiUndoBtn")?.addEventListener("click", () => {
        if (!previousStateBeforeAi) return;
        state = JSON.parse(JSON.stringify(previousStateBeforeAi)) as SkinDesignState;
        previousStateBeforeAi = null;
        selectedDecalId = state.decals[0]?.id ?? null;
        syncControlsFromState();
        renderPhotoGuide();
        scheduleRender();
        out.innerHTML = `<p class="sk-help" style="color:var(--sk-muted);">↩ Cambios de Muntrume AI deshechos. Se restauró tu diseño anterior.</p>`;
        setStatus("Diseño anterior restaurado.", "neutral");
      });
      setStatus(`Muntrume AI aplicó "${plan.title}" (${newDecals.length} capas limpias).`, "ok");
    } catch (err) {
      if (err instanceof SkinsApiError && err.status === 401) {
        lockStudio(err.message);
        return;
      }
      // Resiliencia total ante 429 / límite temporal: aplicar motor local inteligente en lugar de bloquear al usuario
      const pLower = (promptText || "").toLowerCase();
      previousStateBeforeAi = JSON.parse(JSON.stringify(state)) as SkinDesignState;
      const keepColors = Boolean(byId<HTMLInputElement>("skAiKeepColors")?.checked);
      const localPat: PatternStyle = /forjad/.test(pLower)
        ? "forged-carbon"
        : /titanio|cepillad|metal/.test(pLower)
          ? "brushed-metal"
          : /camo|camuflaj|dtm/.test(pLower)
            ? "stealth-camo"
            : /hex|cyber/.test(pLower)
              ? "hex-stealth"
              : /topo|onda|curva/.test(pLower)
                ? "topo-flow"
                : /halftone|punto/.test(pLower)
                  ? "halftone-pro"
                  : /carbon/.test(pLower)
                    ? "carbon-exposed"
                    : /liso|solido|sólido|minimal|fabrica|fábrica/.test(pLower)
                      ? "solid-factory"
                      : "pearl-shift";
      const localFin: FinishType = /mate|matte/.test(pLower)
        ? "matte"
        : /crom|chrome/.test(pLower)
          ? "chrome"
          : /metal/.test(pLower)
            ? "metallic"
            : /carbon/.test(pLower)
              ? "carbon"
              : /brill|gloss/.test(pLower)
                ? "gloss"
                : "satin";
      state.pattern = localPat;
      state.psdPatternName = null;
      state.spec = { finish: localFin, ...finishDefaults(localFin) };
      if (!keepColors) {
        if (/rojo|ferrari|rosso/.test(pLower)) {
          state.palette = { ...state.palette, primary: "#b91c1c", secondary: "#7f1d1d", accent: "#facc15", detail: "#ffffff" };
        } else if (/blanco|white|sprint/.test(pLower)) {
          state.palette = { ...state.palette, primary: "#f1f5f9", secondary: "#cbd5e1", accent: "#00e699", detail: "#0f172a" };
        } else if (/azul|blue|gulf|shark/.test(pLower)) {
          state.palette = { ...state.palette, primary: "#0284c7", secondary: "#0f172a", accent: "#f97316", detail: "#ffffff" };
        } else if (/naranja|papaya|mclaren/.test(pLower)) {
          state.palette = { ...state.palette, primary: "#ea580c", secondary: "#0f172a", accent: "#38bdf8", detail: "#ffffff" };
        } else {
          state.palette = { ...state.palette, primary: "#0f1722", secondary: "#1a2c3a", accent: "#00e699", detail: "#f8fafc" };
        }
      }
      syncControlsFromState();
      scheduleRender();
      out.innerHTML = `<div class="sk-shot-card"><strong>✓ Diseño aplicado (motor rápido local)</strong><p class="sk-help">Límite temporal de API alcanzado; se aplicó <code>${localPat}</code> (${localFin}) al instante sin bloquear tu flujo.</p></div>`;
      setStatus(`Diseño aplicado en modo rápido local (${localPat} · ${localFin}).`, "ok");
    } finally {
      btn.disabled = false;
    }
  });

  // Guía de circuito, luz y ángulos Trading Paints generada con Muntrume AI desde Exportar
  byId<HTMLButtonElement>("skAiPhotoGuideBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skAiPhotoGuideBtn")!;
    btn.disabled = true;
    setStatus("Muntrume AI generando guía de circuito, luz y ángulos Ctrl+F12...");
    try {
      const seriesVal = byId<HTMLSelectElement>("skAiSeriesSelect")?.value || "IMSA Endurance";
      const aiRes = await fetchWorkerAiAssist({
        car_slug: state.carId,
        series: seriesVal,
        style: `Guía de fotografía Trading Paints para acabado ${state.spec.finish}, patrón ${state.pattern} y paleta actual`,
        driver_number: state.customNumber,
        finish: state.spec.finish,
        zones: state.zones,
        colors: {
          primary: state.palette.primary,
          secondary: state.palette.secondary,
          accent: state.palette.accent,
        },
      });
      customPhotoShots = mapWorkerPhotoGuideToShots(state.carId, state.customNumber, aiRes.photo_guide, state.customerId);
      renderPhotoGuide();
      setStatus(`Guía de fotos actualizada (${aiRes.photo_guide.circuit})`, "ok");
    } catch (err) {
      if (err instanceof SkinsApiError && err.status === 401) {
        lockStudio(err.message);
        return;
      }
      setStatus(err instanceof Error ? err.message : "Error generando guía de fotos con IA", "err");
    } finally {
      btn.disabled = false;
    }
  });

  // Export Bindings
  byId<HTMLButtonElement>("skExportTgaBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skExportTgaBtn")!;
    btn.disabled = true;
    try {
      const fn = await exportSingleDiffuseTga(state, (m) => setStatus(m), loadedTemplate?.partsOverlayCanvas, getActivePsdPatternCanvas());
      setStatus(`Exportado ${fn} (${state.resolution}px · base Sim-Stamped)`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error exportando TGA", "err");
    } finally {
      btn.disabled = false;
    }
  });

  byId<HTMLButtonElement>("skExportCustomNumBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skExportCustomNumBtn")!;
    btn.disabled = true;
    try {
      const fn = await exportSingleCustomNumberTga(state, (m) => setStatus(m), loadedTemplate?.partsOverlayCanvas, getActivePsdPatternCanvas());
      setStatus(`Exportado ${fn} (${state.resolution}px · dorsal #${state.customNumber})`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error exportando car_num TGA", "err");
    } finally {
      btn.disabled = false;
    }
  });

  byId<HTMLButtonElement>("skExportSpecBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skExportSpecBtn")!;
    btn.disabled = true;
    try {
      const fn = await exportSingleSpecTga(state, (m) => setStatus(m));
      setStatus(`Exportado ${fn} (${state.resolution}px)`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error exportando Spec Map", "err");
    } finally {
      btn.disabled = false;
    }
  });

  // PNG Export (Diffuse + Spec Map) & Quick Beginner Actions
  const runExportDiffusePng = async (btn?: HTMLButtonElement | null) => {
    if (btn) btn.disabled = true;
    try {
      const fn = await exportSingleDiffusePng(state, (m) => setStatus(m), loadedTemplate?.partsOverlayCanvas, getActivePsdPatternCanvas());
      setStatus(`Exportado ${fn} (${state.resolution}px · PNG listo)`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error exportando PNG", "err");
    } finally {
      if (btn) btn.disabled = false;
    }
  };
  byId<HTMLButtonElement>("skExportPngBtn")?.addEventListener("click", () => {
    void runExportDiffusePng(byId<HTMLButtonElement>("skExportPngBtn"));
  });
  byId<HTMLButtonElement>("skQuickExportPngBtn")?.addEventListener("click", () => {
    void runExportDiffusePng(byId<HTMLButtonElement>("skQuickExportPngBtn"));
  });
  byId<HTMLButtonElement>("skExportSpecPngBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skExportSpecPngBtn")!;
    btn.disabled = true;
    try {
      const fn = await exportSingleSpecPng(state, (m) => setStatus(m));
      setStatus(`Exportado ${fn} (${state.resolution}px · Spec PNG)`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error exportando Spec PNG", "err");
    } finally {
      btn.disabled = false;
    }
  });

  // 1-Click Fullscreen / Expanded 3D & UV Stage
  const workspaceEl = byId<HTMLElement>("skWorkspace");
  const expandBtn = byId<HTMLButtonElement>("skExpandStageBtn");
  const setStageExpanded = (expanded: boolean) => {
    workspaceEl?.classList.toggle("is-expanded", expanded);
    if (expandBtn) {
      expandBtn.classList.toggle("is-active", expanded);
      expandBtn.textContent = expanded ? "↙ Volver a normal" : "⛶ Visor grande";
    }
    requestAnimationFrame(() => {
      if (viewMode === "3d") glEngine.render();
      else applyUvTransform();
    });
  };
  expandBtn?.addEventListener("click", () => {
    setStageExpanded(!workspaceEl?.classList.contains("is-expanded"));
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && workspaceEl?.classList.contains("is-expanded")) {
      setStageExpanded(false);
    }
  });

  // 3D Showroom Auto-Rotate & 1-Click 3D PNG Screenshot
  let glAutoRotate = false;
  byId<HTMLButtonElement>("skGlAutoRotateBtn")?.addEventListener("click", (e) => {
    glAutoRotate = !glAutoRotate;
    glEngine.setAutoRotate(glAutoRotate);
    (e.currentTarget as HTMLButtonElement).classList.toggle("is-active", glAutoRotate);
  });
  byId<HTMLButtonElement>("skGlScreenshotBtn")?.addEventListener("click", () => {
    const car = getCarById(state.carId);
    const fn = `MMT_${car.iracingFolder}_3D_${sanitizeCustomerId(state.customerId)}.png`;
    glEngine.captureScreenshotPng(fn);
    setStatus(`Foto 3D guardada: ${fn}`, "ok");
  });

  // 1-2-3 Beginner Guide Strip Actions
  byId<HTMLButtonElement>("skQuickAutoDesignBtn")?.addEventListener("click", () => {
    byId<HTMLButtonElement>("skAutoRealLiveryBtn")?.click();
  });
  byId<HTMLButtonElement>("skCloseGuideBtn")?.addEventListener("click", () => {
    byId<HTMLElement>("skGuideStrip")?.classList.add("sk-hidden");
  });

  byId<HTMLButtonElement>("skExportZipBtn")?.addEventListener("click", async () => {
    const btn = byId<HTMLButtonElement>("skExportZipBtn")!;
    btn.disabled = true;
    try {
      const car = getCarById(state.carId);
      const shots = customPhotoShots ?? buildDefaultPhotoGuide(car, state);
      const fn = await exportIracingZipBundle(car, state, shots, (m) => setStatus(m), loadedTemplate?.partsOverlayCanvas, getActivePsdPatternCanvas());
      setStatus(`Paquete listo: ${fn}`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error generando ZIP", "err");
    } finally {
      btn.disabled = false;
    }
  });

  // Dynamic per-car real-world & historic motorsport liveries (WEC · IMSA · GTWC · Le Mans · DTM · F1)
  let realLiveryCycleIdx = 0;
  function applyRealLiveryPreset(preset: RealLiveryPreset, carName: string): void {
    state.palette.primary = preset.primary;
    state.palette.secondary = preset.secondary;
    state.palette.accent = preset.accent;
    state.palette.detail = preset.detail;
    state.pattern = preset.pattern;
    state.spec = { finish: preset.finish, ...finishDefaults(preset.finish) };
    state.name = `${preset.label} · ${carName} #${state.customNumber}`;
    state.activePattern116 = null;
    state.freeformRecipe = null;
    syncOfficialKitUiForCar(state.carId);
    syncControlsFromState();
    scheduleRender();
    setStatus(`Livery real aplicada (${carName}): ${preset.label} · ${preset.era}`, "ok");
  }

  function renderRealLiveriesForActiveCar(): void {
    const grid = byId<HTMLElement>("skCarRealLiveriesGrid");
    if (!grid) return;
    const car = getCarById(state.carId);
    const list = getRealLiveriesForCar(car.id, car.brand, car.name, car.category);
    grid.innerHTML = list
      .map(
        (p, idx) =>
          `<button type="button" class="sk-pattern-card" data-car-real-idx="${idx}" title="${escapeHtml(p.label)} (${escapeHtml(p.era)} · ${escapeHtml(p.finish)})" style="padding:4px;gap:3px;">
            <canvas width="84" height="34" style="height:30px;"></canvas>
            <span style="font-size:9.5px;text-align:left;width:100%;">${escapeHtml(p.label)}</span>
          </button>`,
      )
      .join("");
    grid.querySelectorAll<HTMLButtonElement>("[data-car-real-idx]").forEach((btn) => {
      const idx = Number(btn.dataset.carRealIdx || 0);
      const preset = list[idx];
      const canvas = btn.querySelector("canvas");
      if (canvas && preset) {
        renderPatternThumbnail(canvas, preset.pattern, {
          primary: preset.primary,
          secondary: preset.secondary,
          accent: preset.accent,
          detail: preset.detail,
          numberColor: "#ffffff",
          numberBg: "#090b0f",
        });
      }
      btn.addEventListener("click", () => {
        if (!preset) return;
        realLiveryCycleIdx = (idx + 1) % list.length;
        // Regla estricta: aplicar solo pintura, patrón y acabado PBR — cero inserción automática de logos
        applyRealLiveryPreset(preset, car.name);
        scheduleRender();
        grid.querySelectorAll<HTMLButtonElement>("[data-car-real-idx]").forEach((b) => {
          b.classList.toggle("is-active", b === btn);
        });
      });
    });
  }

  byId<HTMLButtonElement>("skAutoRealLiveryBtn")?.addEventListener("click", () => {
    const car = getCarById(state.carId);
    const list = getRealLiveriesForCar(car.id, car.brand, car.name, car.category);
    const preset = list[realLiveryCycleIdx % list.length];
    realLiveryCycleIdx = (realLiveryCycleIdx + 1) % list.length;
    if (preset) applyRealLiveryPreset(preset, car.name);
  });
  renderRealLiveriesForActiveCar();
  carSelect?.addEventListener("change", () => {
    realLiveryCycleIdx = 0;
    renderRealLiveriesForActiveCar();
  });

  // Direct Live Bridge to Documents\iRacing\paint\<car>\ for instant Ctrl+R 3D preview in iRacing
  let iracingPaintDirHandle: FileSystemDirectoryHandle | null = null;
  const linkDirBtn = byId<HTMLButtonElement>("skLinkIracingDirBtn");
  const sendLiveBtn = byId<HTMLButtonElement>("skSendLiveIracingBtn");
  const dirStatusEl = byId<HTMLElement>("skIracingDirStatus");

  async function refreshIracingPaintAudit(): Promise<void> {
    if (!iracingPaintDirHandle || !dirStatusEl) return;
    const car = getCarById(state.carId);
    const audit = await auditIracingPaintFolder(iracingPaintDirHandle, car.iracingFolder);
    const parts: string[] = [`Carpeta: <strong>${escapeHtml(iracingPaintDirHandle.name)}/${escapeHtml(audit.carSlug)}/</strong>`];
    if (audit.detectedCustomerId) {
      parts.push(`ID: <strong>${escapeHtml(audit.detectedCustomerId)}</strong>`);
      if (!state.customerId || state.customerId === "994512" || state.customerId === "123456") {
        state.customerId = audit.detectedCustomerId;
        const cidIn = byId<HTMLInputElement>("skCustomerId");
        if (cidIn) cidIn.value = audit.detectedCustomerId;
        updateExportValidation();
      }
    }
    if (audit.detectedResolution) {
      parts.push(`Res: <strong>${audit.detectedResolution}px</strong>`);
      if (state.resolution !== audit.detectedResolution) {
        parts.push(`(sugerido ${audit.detectedResolution === 4096 ? "4K" : "2K"})`);
      }
    }
    if (audit.hasDiffuse || audit.hasSpec) {
      parts.push(`${audit.hasDiffuse ? "TGA✓" : ""} ${audit.hasSpec ? "Spec✓" : ""}`.trim());
    }
    dirStatusEl.innerHTML = `${parts.join(" · ")} — Pulsa <strong>Enviar</strong> y <strong>Ctrl+R</strong> en iRacing.`;
  }

  linkDirBtn?.addEventListener("click", async () => {
    const picker = (window as unknown as { showDirectoryPicker?: (o?: { mode?: string }) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker;
    if (typeof picker !== "function") {
      setStatus("Tu navegador no soporta File System Access API: 'Enviar / Descargar' usará descarga directa.", "neutral");
      return;
    }
    try {
      iracingPaintDirHandle = await picker({ mode: "readwrite" });
      await refreshIracingPaintAudit();
      setStatus(`Carpeta iRacing vinculada (${iracingPaintDirHandle.name}). Listo para Ctrl+R en vivo.`, "ok");
    } catch {}
  });

  sendLiveBtn?.addEventListener("click", async () => {
    sendLiveBtn.disabled = true;
    try {
      const car = getCarById(state.carId);
      if (iracingPaintDirHandle) {
        const written = await exportDirectToIracingFolder(
          iracingPaintDirHandle,
          car,
          state,
          (m) => setStatus(m),
          loadedTemplate?.partsOverlayCanvas,
          getActivePsdPatternCanvas(),
        );
        await refreshIracingPaintAudit();
        setStatus(`Guardados ${written.join(", ")} en paint\\${car.iracingFolder}\\ — ¡Pulsa Ctrl+R en iRacing!`, "ok");
      } else {
        const fn = await exportSingleDiffuseTga(state, (m) => setStatus(m), loadedTemplate?.partsOverlayCanvas, getActivePsdPatternCanvas());
        setStatus(`Descarga directa completada: ${fn} (cópialo a paint\\${car.iracingFolder}\\ y pulsa Ctrl+R).`, "ok");
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error escribiendo en carpeta iRacing", "err");
    } finally {
      sendLiveBtn.disabled = false;
    }
  });

  // ─── Megacarpeta de Recolección por Coche (100% Local-First en IndexedDB) ───
  let megavaultItems: MegavaultDesignItem[] = [];

  function renderMegavaultGrid(): void {
    const grid = byId<HTMLElement>("skMegaGrid");
    const countLbl = byId<HTMLElement>("skMegaCountLabel");
    const filterVal = byId<HTMLSelectElement>("skMegaCarFilter")?.value || "all";
    const sortVal = (byId<HTMLSelectElement>("skMegaSortSelect")?.value || "all") as PatternSortMode;
    if (!grid) return;

    const activeSlug = getCarById(state.carId).iracingFolder.toLowerCase();
    const carFreq: Record<string, number> = {};
    const styleFreq: Record<string, number> = {};
    for (const it of megavaultItems) {
      const cs = it.carSlug.toLowerCase();
      carFreq[cs] = (carFreq[cs] || 0) + 1;
      if (it.recipe?.basePattern) styleFreq[it.recipe.basePattern] = (styleFreq[it.recipe.basePattern] || 0) + 1;
    }

    const megaQuality = (it: MegavaultDesignItem): number => {
      let s = 55;
      if (it.isTop) s += 28;
      if ((it.width || 0) >= 2048) s += 10;
      if (it.recipe) s += 8;
      if (it.carSlug.toLowerCase() === activeSlug) s += 6;
      return Math.min(100, s);
    };
    const megaPopularity = (it: MegavaultDesignItem): number => {
      const cf = carFreq[it.carSlug.toLowerCase()] || 0;
      const sf = it.recipe?.basePattern ? (styleFreq[it.recipe.basePattern] || 0) : 0;
      const patUse = it.recipe?.id ? (patFeedback.usageCounts[it.recipe.id] || 0) : 0;
      return (it.uses || 0) * 15 + (it.isTop ? 25 : 0) + cf * 3 + sf * 5 + patUse * 12;
    };

    const visible = megavaultItems.filter((item) => {
      if (filterVal === "top") return item.isTop || megaQuality(item) >= 75;
      if (filterVal === "active") return item.carSlug.toLowerCase() === activeSlug;
      return true;
    });

    if (sortVal === "best") {
      visible.sort((a, b) => megaQuality(b) - megaQuality(a));
    } else if (sortVal === "popular" || filterVal === "popular") {
      visible.sort((a, b) => megaPopularity(b) - megaPopularity(a) || megaQuality(b) - megaQuality(a));
    } else if (sortVal === "recent") {
      visible.sort((a, b) => String(b.id || "").localeCompare(String(a.id || "")));
    }

    if (countLbl) {
      countLbl.textContent = `${visible.length}/${megavaultItems.length} diseños`;
    }
    if (visible.length === 0) {
      grid.innerHTML = `<div class="sk-help" style="grid-column:1/-1;margin:0;font-size:10px;">Sin diseños indexados para este filtro. Pulsa <strong>Indexar Megacarpeta</strong> o arrastra una carpeta aquí.</div>`;
      return;
    }

    grid.innerHTML = visible
      .map(
        (item) => {
          const qs = megaQuality(item);
          const ps = megaPopularity(item);
          const badge = sortVal === "popular" ? `🔥 ${ps}` : `★ ${qs}`;
          return `
        <div class="sk-shot-card" style="padding:5px;display:flex;flex-direction:column;gap:4px;border-color:${item.isTop ? "rgba(250,204,21,0.55)" : "rgba(255,255,255,0.1)"};">
          ${item.thumbDataUrl ? `<img src="${item.thumbDataUrl}" alt="${escapeHtml(item.fileName)}" loading="lazy" decoding="async" style="width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:4px;background:#090d14;" />` : `<div style="width:100%;aspect-ratio:1/1;border-radius:4px;background:#090d14;display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--sk-accent);">.mmtskin</div>`}
          <div style="font-size:9.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(item.fileName)} · Calidad ${qs}/100 · Popularidad ${ps}">${escapeHtml(item.fileName)}</div>
          <div style="font-size:8.5px;color:var(--sk-muted);">${escapeHtml(item.carSlug)} · ${badge}${item.width ? ` · ${item.width}px` : ""}</div>
          <div class="sk-row" style="gap:3px;">
            <button type="button" data-mega-top="${escapeHtml(item.id)}" class="sk-btn sk-btn-sm" style="flex:1;padding:2px 4px;font-size:9px;${item.isTop ? "color:#fcd34d;border-color:rgba(250,204,21,0.5);" : ""}">${item.isTop ? "★ Top" : "☆ Top"}</button>
            ${item.recipe ? `<button type="button" data-mega-inspire="${escapeHtml(item.id)}" class="sk-btn sk-btn-sm sk-btn-primary" style="flex:1;padding:2px 4px;font-size:9px;">Inspirar</button>` : ""}
            ${item.mmtskinJson ? `<button type="button" data-mega-load="${escapeHtml(item.id)}" class="sk-btn sk-btn-sm" style="flex:1;padding:2px 4px;font-size:9px;">Cargar</button>` : ""}
          </div>
        </div>`;
        },
      )
      .join("");
  }

  void loadAllMegavaultItems().then((items) => {
    megavaultItems = items;
    renderMegavaultGrid();
    renderPatternGallery();
  });

  byId<HTMLSelectElement>("skMegaCarFilter")?.addEventListener("change", () => renderMegavaultGrid());
  byId<HTMLSelectElement>("skMegaSortSelect")?.addEventListener("change", () => renderMegavaultGrid());

  async function processMegavaultBatch(files: File[]): Promise<void> {
    if (!files.length) return;
    setStatus(`Indexando ${files.length} archivo(s) en Megacarpeta local...`);
    const added = await scanMegavaultFiles(files, state.carId, patFeedback.customRecipes.length, (done, total) => {
      if (done === 1 || done % 8 === 0 || done === total) {
        setStatus(`Indexando Megacarpeta por coche (${done}/${total})...`);
      }
    });
    megavaultItems = await loadAllMegavaultItems();
    renderMegavaultGrid();
    setStatus(`Megacarpeta actualizada: ${added.length} diseño(s) indexados en IndexedDB (0 subidas externas).`, "ok");
  }

  byId<HTMLButtonElement>("skMegaScanBtn")?.addEventListener("click", async () => {
    const picker = (window as unknown as { showDirectoryPicker?: (o?: { mode?: string }) => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker;
    if (typeof picker === "function") {
      try {
        const dir = await picker({ mode: "read" });
        const collected: File[] = [];
        const walk = async (handle: FileSystemDirectoryHandle, relPrefix = "", depth = 0) => {
          if (depth > 4 || collected.length >= 120) return;
          for await (const [, entry] of (handle as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
            const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
            if (entry.kind === "file" && /\.(tga|png|psd|webp|jpg|jpeg|json)$/i.test(entry.name)) {
              const f = await (entry as FileSystemFileHandle).getFile();
              Object.defineProperty(f, "webkitRelativePath", { value: rel, configurable: true });
              collected.push(f);
              if (collected.length >= 120) break;
            } else if (entry.kind === "directory") {
              await walk(entry as FileSystemDirectoryHandle, rel, depth + 1);
            }
          }
        };
        await walk(dir, dir.name);
        await processMegavaultBatch(collected);
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    byId<HTMLInputElement>("skMegaScanInput")?.click();
  });

  byId<HTMLInputElement>("skMegaScanInput")?.addEventListener("change", async (e) => {
    const input = e.currentTarget as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = "";
    await processMegavaultBatch(files);
  });

  const megaDrop = byId<HTMLElement>("skMegaDropZone");
  megaDrop?.addEventListener("dragover", (e) => {
    e.preventDefault();
  });
  megaDrop?.addEventListener("drop", async (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) await processMegavaultBatch(files);
  });

  byId<HTMLElement>("skMegaGrid")?.addEventListener("click", async (e) => {
    const target = e.target as HTMLElement;
    const topBtn = target.closest<HTMLButtonElement>("[data-mega-top]");
    if (topBtn) {
      const item = megavaultItems.find((i) => i.id === topBtn.dataset.megaTop);
      if (item) {
        item.isTop = !item.isTop;
        await upsertMegavaultItem(item);
        renderMegavaultGrid();
      }
      return;
    }
    const inspireBtn = target.closest<HTMLButtonElement>("[data-mega-inspire]");
    if (inspireBtn) {
      const item = megavaultItems.find((i) => i.id === inspireBtn.dataset.megaInspire);
      if (item?.recipe) {
        item.uses = (item.uses || 0) + 1;
        await upsertMegavaultItem(item);
        const exists = patFeedback.customRecipes.some((r) => r.id === item.recipe!.id);
        if (!exists) {
          patFeedback.customRecipes.unshift(item.recipe);
          await savePatternFeedbackState(patFeedback);
        }
        applyPattern116(item.recipe);
        renderMegavaultGrid();
        setStatus(`Receta vectorial original generada desde ${item.fileName} (${item.carSlug}).`, "ok");
      }
      return;
    }
    const loadBtn = target.closest<HTMLButtonElement>("[data-mega-load]");
    if (loadBtn) {
      const item = megavaultItems.find((i) => i.id === loadBtn.dataset.megaLoad);
      if (item?.mmtskinJson) {
        try {
          const parsed = JSON.parse(item.mmtskinJson);
          if (parsed && parsed.palette && parsed.zones) {
            item.uses = (item.uses || 0) + 1;
            await upsertMegavaultItem(item);
            state = parsed;
            syncControlsFromState();
            scheduleRender();
            setStatus(`Proyecto cargado desde Megacarpeta: ${item.fileName}`, "ok");
          }
        } catch {}
      }
    }
  });

  byId<HTMLButtonElement>("skMegaExportTopBtn")?.addEventListener("click", () => {
    const tops = megavaultItems.filter((i) => i.isTop);
    const list = tops.length > 0 ? tops : megavaultItems;
    const grouped: Record<string, Array<{ fileName: string; fileType: string; width?: number; iracingCustomerId?: string; recipe?: PatternRecipe116 }>> = {};
    for (const item of list) {
      if (!grouped[item.carSlug]) grouped[item.carSlug] = [];
      grouped[item.carSlug].push({
        fileName: item.fileName,
        fileType: item.fileType,
        width: item.width,
        iracingCustomerId: item.iracingCustomerId,
        recipe: item.recipe,
      });
    }
    const blob = new Blob([JSON.stringify({ schema: "mmt-megavault-top-v1", exportedAt: new Date().toISOString(), cars: grouped }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mmt-megavault-top-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatus(`Respaldo Top exportado (${list.length} diseños en ${Object.keys(grouped).length} coche(s)).`, "ok");
  });

  byId<HTMLButtonElement>("skMegaCalibrateUvBtn")?.addEventListener("click", async () => {
    const car = getCarById(state.carId);
    const { calibratedZones, masterRecipe, sampleCount } = calibrateUvAndAeroFromHistory(
      megavaultItems,
      car.iracingFolder,
      state.zones,
    );
    state.zones = calibratedZones;
    saveLocalCalibration(car.iracingFolder, state.zones);
    glEngine.setCategory(mapCategoryStringToBody(car.category));
    glEngine.updateZones(state.zones);

    if (masterRecipe) {
      patFeedback.customRecipes = [
        masterRecipe,
        ...patFeedback.customRecipes.filter((r) => !r.id.startsWith(`p116-hist-${car.iracingFolder}`)),
      ];
      await savePatternFeedbackState(patFeedback);
      applyPattern116(masterRecipe);
    } else {
      syncControlsFromState();
      scheduleRender();
    }

    const diag = glEngine.verifyUvAndAeroCalibration();
    setStatus(
      `Calibración UV + 3D (${diag.category.toUpperCase()} · TEXCOORD_0 ${diag.texcoordValid ? "OK" : "Speedform"} · ratio ${diag.aspectRatio}:1) · ${sampleCount} skin(s) históricas analizadas.`,
      "ok",
    );
  });

  // ─── Muntrume Motorsport (MMT) Team Presets, Click-to-Slot Sponsors & Fleet JSON ───
  let activeTeamSlot: TeamSlotId = "hood_main";
  let activeMmtBrandStyle: MmtBrandStyle = "modern";

  function applySlotAsset(slotId: TeamSlotId, assetId: string | null, colorOverride?: string, silent = false): void {
    const mainId = makeSlotDecalId(slotId, "main");
    const pairId = makeSlotDecalId(slotId, "pair");
    state.decals = state.decals.filter((d) => d.id !== mainId && d.id !== pairId);

    if (assetId) {
      const asset = getSlotAssetById(assetId);
      if (asset) {
        const layout = resolveTeamLayoutForCar(state.carId, state.zones);
        const created = buildDecalsForSlot(slotId, asset, layout, colorOverride, workerRestrictedPlates);
        state.decals.push(...created);
        selectedDecalId = created[0]?.id ?? null;
        if (!silent) {
          setStatus(
            `Slot "${TEAM_SLOT_META[slotId].label}" → ${asset.label}${created.length > 1 ? " (Izq 0° + Der 180°)" : ""}.`,
            "ok",
          );
        }
      }
    } else if (!silent) {
      setStatus(`Slot "${TEAM_SLOT_META[slotId].label}" vaciado.`, "ok");
    }

    if (!silent) {
      renderSmartSlotsUI();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
    }
  }

  function remapActiveSlotsToCurrentCar(): void {
    const currentSlots = extractCurrentSlotsFromDecals(state.decals);
    const slotIds = Object.keys(currentSlots) as TeamSlotId[];
    if (slotIds.length === 0) return;
    for (const slotId of slotIds) {
      const assignment = currentSlots[slotId];
      if (assignment) {
        applySlotAsset(slotId, assignment.assetId, assignment.color, true);
      }
    }
  }

  function applyTeamPresetConfig(
    cfg: {
      name: string;
      pattern: PatternStyle;
      palette: SkinDesignState["palette"];
      spec: SkinDesignState["spec"];
      fontStyle: SkinDesignState["fontStyle"];
      showNumberOnCar: boolean;
      defaultBrandStyle?: MmtBrandStyle;
      slots: Partial<Record<TeamSlotId, SlotAssignment>>;
    },
    keepBasePaint = false,
  ): void {
    const car = getCarById(state.carId);
    if (cfg.defaultBrandStyle) {
      activeMmtBrandStyle = cfg.defaultBrandStyle;
      document.querySelectorAll<HTMLButtonElement>("[data-mmt-logo-style]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.mmtLogoStyle === activeMmtBrandStyle);
      });
    }
    if (!keepBasePaint) {
      state.pattern = cfg.pattern;
      state.psdPatternName = null;
      state.palette = { ...cfg.palette };
      state.spec = { ...cfg.spec };
      state.fontStyle = cfg.fontStyle;
      state.showNumberOnCar = cfg.showNumberOnCar;
      state.name = `${cfg.name} · ${car.name} #${state.customNumber}`;
    }

    // Replace only slot-managed layers (preserve user's custom uploaded decals & official UV kits)
    state.decals = state.decals.filter((d) => !d.id.startsWith(SLOT_DECAL_PREFIX));
    const categorySlots = buildCategoryAwareTeamSlots(car.category, cfg.slots, activeMmtBrandStyle);
    for (const slotId of TEAM_SLOT_ORDER) {
      const assignment = categorySlots[slotId];
      if (assignment) {
        applySlotAsset(slotId, assignment.assetId, assignment.color, true);
      }
    }

    syncControlsFromState();
    renderSmartSlotsUI();
    renderDecalList();
    renderDecalEditor();
    scheduleRender();
    setStatus(
      `★ ${cfg.name} aplicada a ${car.name} (#${state.customNumber} ${state.customDriverName}) con slots MMT calibrados.`,
      "ok",
    );
  }

  function renderQuickDriverPills(): void {
    const host = byId<HTMLElement>("skQuickDriverBar");
    if (!host) return;
    host.innerHTML = DRIVER_PROFILES.map((d) => {
      const active = state.driverId === d.id;
      const first = d.id === "custom" ? "Custom" : d.name.split(" ")[0];
      return `<button type="button" class="sk-btn sk-btn-sm ${active ? "sk-btn-primary" : ""}" data-quick-drv="${escapeHtml(d.id)}" style="font-size:10.5px;padding:3px 7px;">#${escapeHtml(d.number)} ${escapeHtml(first)}</button>`;
    }).join("");

    host.querySelectorAll<HTMLButtonElement>("[data-quick-drv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const drv = getDriverById(btn.dataset.quickDrv || "albertot");
        const saved = loadDriverPrefs()[drv.id];
        state.driverId = drv.id;
        state.customDriverName = saved?.name || drv.name;
        state.customNumber = saved?.number || drv.number;
        state.customerId = saved?.customerId || drv.customerId;
        customPhotoShots = null;
        syncControlsFromState();
        renderQuickDriverPills();
        scheduleRender();
        setStatus(`Piloto activo: #${state.customNumber} ${state.customDriverName} (ID iRacing: ${state.customerId}).`, "ok");
      });
    });
  }

  function renderSmartSlotsUI(): void {
    const slotsGrid = byId<HTMLElement>("skSmartSlotsGrid");
    const header = byId<HTMLElement>("skSlotPickerHeader");
    const assetGrid = byId<HTMLElement>("skSlotAssetGrid");
    const colorInput = byId<HTMLInputElement>("skSlotColorInput");
    if (!slotsGrid || !assetGrid) return;

    const assigned = extractCurrentSlotsFromDecals(state.decals);
    slotsGrid.innerHTML = TEAM_SLOT_ORDER.map((slotId) => {
      const meta = TEAM_SLOT_META[slotId];
      const current = assigned[slotId];
      const asset = current ? getSlotAssetById(current.assetId) : null;
      const isSelected = slotId === activeTeamSlot;
      return `
        <button type="button" class="sk-btn sk-btn-sm" data-team-slot="${slotId}" style="flex-direction:column;align-items:flex-start;gap:2px;padding:6px 8px;text-align:left;${
          isSelected
            ? "border-color:rgba(0,230,153,0.75);background:rgba(0,230,153,0.16);color:#ecfdf5;"
            : "border-color:rgba(255,255,255,0.12);"
        }">
          <span style="font-size:10.5px;font-weight:800;">${escapeHtml(meta.shortLabel)}</span>
          <span style="font-size:9.5px;opacity:0.78;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;">${
            asset ? escapeHtml(asset.shortLabel) : "Vacío"
          }</span>
        </button>`;
    }).join("");

    slotsGrid.querySelectorAll<HTMLButtonElement>("[data-team-slot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTeamSlot = (btn.dataset.teamSlot as TeamSlotId) || "hood_main";
        const cur = assigned[activeTeamSlot];
        if (colorInput && cur?.color) colorInput.value = cur.color;
        renderSmartSlotsUI();
      });
    });

    const activeMeta = TEAM_SLOT_META[activeTeamSlot];
    if (header) header.textContent = `Slot activo: ${activeMeta.label}`;
    const activeAssigned = assigned[activeTeamSlot];
    if (colorInput && activeAssigned?.color) colorInput.value = activeAssigned.color;

    assetGrid.innerHTML = QUICK_SLOT_ASSETS.map((a) => {
      const isActiveAsset = activeAssigned?.assetId === a.id;
      const badgeColor = a.category === "mmt" ? "#00e699" : a.category === "web" ? "#38bdf8" : "#f59e0b";
      return `
        <button type="button" class="sk-btn sk-btn-sm" data-slot-asset="${escapeHtml(a.id)}" title="${escapeHtml(a.label)}" style="flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:6px 4px;min-height:46px;${
          isActiveAsset
            ? "border-color:rgba(0,230,153,0.85);background:rgba(0,230,153,0.2);"
            : ""
        }">
          <span style="width:100%;height:3px;border-radius:99px;background:${badgeColor};opacity:0.75;"></span>
          <span style="font-size:9.5px;font-weight:700;line-height:1.15;text-align:center;">${escapeHtml(a.shortLabel)}</span>
        </button>`;
    }).join("");

    assetGrid.querySelectorAll<HTMLButtonElement>("[data-slot-asset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const assetId = btn.dataset.slotAsset;
        if (!assetId) return;
        const asset = getSlotAssetById(assetId);
        if (!asset) return;
        const chosenColor = asset.kind === "builtin" && colorInput ? colorInput.value || asset.defaultColor : asset.defaultColor;
        applySlotAsset(activeTeamSlot, assetId, chosenColor);
      });
    });
  }

  function renderFleetPresetList(): void {
    const host = byId<HTMLElement>("skFleetPresetList");
    if (!host) return;
    const list = loadSavedFleetPresets();
    if (list.length === 0) {
      host.innerHTML = `<p class="sk-help" style="margin:0;">Guarda tu base de colores + sponsors para aplicarla a cualquier GT3/GTP en 1 clic.</p>`;
      return;
    }
    host.innerHTML = list
      .map(
        (p) => `
        <div class="sk-list-item">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;" title="Origen: ${escapeHtml(p.sourceCarId)}">${escapeHtml(p.name)}</span>
          <div class="sk-row" style="gap:4px;">
            <button type="button" class="sk-btn sk-btn-sm sk-btn-primary" data-apply-fleet="${escapeHtml(p.id)}">Aplicar</button>
            <button type="button" class="sk-btn sk-btn-sm sk-btn-danger" data-del-fleet="${escapeHtml(p.id)}">×</button>
          </div>
        </div>`,
      )
      .join("");

    host.querySelectorAll<HTMLButtonElement>("[data-apply-fleet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = list.find((item) => item.id === btn.dataset.applyFleet);
        if (!target) return;
        applyTeamPresetConfig(target, false);
      });
    });

    host.querySelectorAll<HTMLButtonElement>("[data-del-fleet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.delFleet;
        if (!id) return;
        deleteFleetPreset(id);
        renderFleetPresetList();
      });
    });
  }

  // Wire Official MMT Team Preset selector, visual cards & Topbar Quick Kit selector
  const teamPresetSel = byId<HTMLSelectElement>("skTeamPresetSelect");
  const quickKitSel = byId<HTMLSelectElement>("skQuickKitSelect");
  const teamPresetDesc = byId<HTMLElement>("skTeamPresetDesc");
  const teamPresetCardsHost = byId<HTMLElement>("skTeamPresetCards");
  let selectedKitId = MMT_TEAM_PRESETS[0].id;

  const syncSelectedKitUI = (kitId: string) => {
    selectedKitId = kitId;
    if (teamPresetSel) teamPresetSel.value = kitId;
    if (quickKitSel) quickKitSel.value = kitId;
    const found = MMT_TEAM_PRESETS.find((p) => p.id === kitId) ?? MMT_TEAM_PRESETS[0];
    if (teamPresetDesc && found) teamPresetDesc.textContent = found.tagline;
    teamPresetCardsHost?.querySelectorAll<HTMLButtonElement>("[data-kit-card]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.kitCard === kitId);
    });
  };

  const kitOptionsHtml = MMT_TEAM_PRESETS.map(
    (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`,
  ).join("");
  if (teamPresetSel) {
    teamPresetSel.innerHTML = kitOptionsHtml;
    teamPresetSel.addEventListener("change", () => syncSelectedKitUI(teamPresetSel.value));
  }
  if (quickKitSel) {
    quickKitSel.innerHTML = kitOptionsHtml;
    quickKitSel.addEventListener("change", () => {
      syncSelectedKitUI(quickKitSel.value);
      const preset = MMT_TEAM_PRESETS.find((p) => p.id === quickKitSel.value) ?? MMT_TEAM_PRESETS[0];
      applyTeamPresetConfig(preset, false);
    });
  }
  if (teamPresetCardsHost) {
    teamPresetCardsHost.innerHTML = MMT_TEAM_PRESETS.map(
      (p) =>
        `<button type="button" class="sk-pattern-card" data-kit-card="${escapeHtml(p.id)}" title="${escapeHtml(p.tagline)}" style="padding:4px;gap:3px;">
          <canvas width="84" height="34" style="height:30px;"></canvas>
          <span style="font-size:9.5px;text-align:left;width:100%;">${escapeHtml(p.name.replace("Muntrume Motorsport (MMT) ", "MMT "))}</span>
        </button>`,
    ).join("");
    teamPresetCardsHost.querySelectorAll<HTMLButtonElement>("[data-kit-card]").forEach((btn) => {
      const preset = MMT_TEAM_PRESETS.find((p) => p.id === btn.dataset.kitCard);
      const canvas = btn.querySelector("canvas");
      if (canvas && preset) {
        renderPatternThumbnail(canvas, preset.pattern, preset.palette);
      }
      btn.addEventListener("click", () => {
        if (!preset) return;
        syncSelectedKitUI(preset.id);
        applyTeamPresetConfig(preset, false);
      });
    });
  }
  syncSelectedKitUI(selectedKitId);

  byId<HTMLButtonElement>("skApplyMmtBaseBtn")?.addEventListener("click", () => {
    const id = selectedKitId || teamPresetSel?.value || MMT_TEAM_PRESETS[0].id;
    const preset = MMT_TEAM_PRESETS.find((p) => p.id === id) ?? MMT_TEAM_PRESETS[0];
    applyTeamPresetConfig(preset, false);
  });

  // Brand Style Toggle: Modern Vector vs Classic Original (paddock/marca)
  document.querySelectorAll<HTMLButtonElement>("[data-mmt-logo-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeMmtBrandStyle = (btn.dataset.mmtLogoStyle === "classic" ? "classic" : "modern") as MmtBrandStyle;
      document.querySelectorAll<HTMLButtonElement>("[data-mmt-logo-style]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.mmtLogoStyle === activeMmtBrandStyle);
      });
      // Immediately swap active hood & roof MMT logos in-place to Classic or Modern
      const hoodAsset = activeMmtBrandStyle === "classic" ? "slot-mmt-classic-logo" : "slot-mmt-escudo";
      const roofAsset = activeMmtBrandStyle === "classic" ? "slot-mmt-classic-icon" : "slot-mmt-monogram";
      applySlotAsset("hood_main", hoodAsset, "#ffffff", true);
      applySlotAsset("roof_banner", roofAsset, "#00e699", true);
      renderSmartSlotsUI();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      setStatus(
        activeMmtBrandStyle === "classic"
          ? "Estilo Logos Clásicos MMT (paddock/marca) aplicado en su sitio."
          : "Estilo Logos Actuales Vectoriales MMT aplicado en su sitio.",
        "ok",
      );
    });
  });

  // Upload custom local sponsor (.PNG/.SVG) directly into the active slot in the exact same position/orientation
  byId<HTMLInputElement>("skUploadToActiveSlotInput")?.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      const slotId = activeTeamSlot;
      const layout = resolveTeamLayoutForCar(state.carId, state.zones);
      const coord = layout[slotId];
      const meta = TEAM_SLOT_META[slotId];
      const mainId = makeSlotDecalId(slotId, "main");
      const pairId = makeSlotDecalId(slotId, "pair");
      state.decals = state.decals.filter((d) => d.id !== mainId && d.id !== pairId);
      const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 20);
      const created: DecalLayer[] = [
        {
          id: mainId,
          name: `${cleanName} · ${meta.shortLabel}${coord.pair ? " (Izq)" : ""}`,
          kind: "custom",
          dataUrl,
          color: "#ffffff",
          x: coord.u,
          y: coord.v,
          scale: coord.width,
          rotation: coord.rotation,
          opacity: 1,
          mirrorX: false,
          zoneHint: coord.zoneHint,
        },
      ];
      if (coord.pair) {
        created.push({
          id: pairId,
          name: `${cleanName} · ${meta.shortLabel} (Der)`,
          kind: "custom",
          dataUrl,
          color: "#ffffff",
          x: coord.pair.u,
          y: coord.pair.v,
          scale: coord.width,
          rotation: coord.pair.rotation,
          opacity: 1,
          mirrorX: false,
          zoneHint: coord.pair.zoneHint,
        });
      }
      state.decals.push(...created);
      selectedDecalId = mainId;
      renderSmartSlotsUI();
      renderDecalList();
      renderDecalEditor();
      scheduleRender();
      setStatus(`Sponsor "${cleanName}" colocado en "${meta.label}"${coord.pair ? " (ambos lados L/R)" : ""}.`, "ok");
    };
    reader.readAsDataURL(file);
    input.value = "";
  });

  // Custom Website URL placement (replaces stock manufacturer URLs like bmw-m.com with clean paint-matched backdrop)
  byId<HTMLButtonElement>("skApplyTeamWebBtn")?.addEventListener("click", () => {
    const rawUrl = (byId<HTMLInputElement>("skTeamWebUrlInput")?.value || "muntru.me").trim().toUpperCase();
    if (!rawUrl) return;
    const layout = resolveTeamLayoutForCar(state.carId, state.zones);
    const rear = layout.rear_bumper;
    const wing = layout.rear_wing;
    const textColor = state.palette.detail || "#ffffff";
    state.decals = state.decals.filter((d) => !d.id.startsWith("mmt-team-web-"));
    state.decals.push(
      {
        id: "mmt-team-web-rear",
        name: `Web Trasera (${rawUrl})`,
        kind: "text",
        text: rawUrl,
        color: textColor,
        x: rear.u,
        y: rear.v,
        scale: Math.max(0.11, rear.width),
        rotation: rear.rotation,
        opacity: 1,
        mirrorX: false,
        zoneHint: "rearBumper",
      },
      {
        id: "mmt-team-web-wing",
        name: `Web Alerón (${rawUrl})`,
        kind: "text",
        text: rawUrl,
        color: textColor,
        x: wing.u,
        y: wing.v,
        scale: Math.max(0.15, wing.width),
        rotation: wing.rotation,
        opacity: 1,
        mirrorX: false,
        zoneHint: "rearWing",
      },
    );
    selectedDecalId = "mmt-team-web-rear";
    renderDecalList();
    renderDecalEditor();
    scheduleRender();
    setStatus(`Web "${rawUrl}" aplicada en trasera y alerón con fondo limpio (sin líneas cruzadas).`, "ok");
  });

  byId<HTMLButtonElement>("skClearActiveSlotBtn")?.addEventListener("click", () => {
    applySlotAsset(activeTeamSlot, null);
  });

  byId<HTMLInputElement>("skSlotColorInput")?.addEventListener("input", (e) => {
    const nextColor = (e.target as HTMLInputElement).value;
    const assigned = extractCurrentSlotsFromDecals(state.decals)[activeTeamSlot];
    if (assigned) {
      applySlotAsset(activeTeamSlot, assigned.assetId, nextColor);
    }
  });

  const buildCurrentFleetPreset = (): PortableTeamPreset => ({
    kind: "mmt-team-preset-v1",
    id: `fleet-${Date.now()}`,
    name: (state.name || `MMT Flota ${new Date().toLocaleDateString("es-ES")}`).trim(),
    createdAt: new Date().toISOString(),
    sourceCarId: state.carId,
    pattern: state.pattern,
    palette: { ...state.palette },
    spec: { ...state.spec },
    fontStyle: state.fontStyle,
    showNumberOnCar: state.showNumberOnCar,
    slots: extractCurrentSlotsFromDecals(state.decals),
  });

  byId<HTMLButtonElement>("skSaveFleetPresetBtn")?.addEventListener("click", () => {
    const preset = buildCurrentFleetPreset();
    saveFleetPreset(preset);
    renderFleetPresetList();
    setStatus(`Preset de flota guardado: "${preset.name}" (listo para aplicar a cualquier coche).`, "ok");
  });

  byId<HTMLButtonElement>("skExportFleetJsonBtn")?.addEventListener("click", () => {
    const preset = buildCurrentFleetPreset();
    const slug = preset.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mmt-team-preset";
    const blob = new Blob([JSON.stringify(preset, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.mmt-preset.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatus(`Preset de flota exportado: ${slug}.mmt-preset.json`, "ok");
  });

  byId<HTMLInputElement>("skImportFleetJsonInput")?.addEventListener("change", async (e) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as PortableTeamPreset | SkinDesignState;
      if ((parsed as PortableTeamPreset).kind === "mmt-team-preset-v1") {
        const fleet = parsed as PortableTeamPreset;
        saveFleetPreset(fleet);
        renderFleetPresetList();
        applyTeamPresetConfig(fleet, false);
      } else if ((parsed as SkinDesignState).palette && (parsed as SkinDesignState).zones) {
        // Also gracefully accept standard skins.muntru.me JSON and remap its slots onto the current car
        const full = parsed as SkinDesignState;
        const converted: PortableTeamPreset = {
          kind: "mmt-team-preset-v1",
          id: `fleet-imp-${Date.now()}`,
          name: full.name || file.name.replace(/\.json$/i, ""),
          createdAt: new Date().toISOString(),
          sourceCarId: full.carId || state.carId,
          pattern: full.pattern,
          palette: { ...full.palette },
          spec: { ...full.spec },
          fontStyle: full.fontStyle,
          showNumberOnCar: full.showNumberOnCar,
          slots: extractCurrentSlotsFromDecals(full.decals || []),
        };
        saveFleetPreset(converted);
        renderFleetPresetList();
        applyTeamPresetConfig(converted, false);
      } else {
        throw new Error("El archivo JSON no es un preset de equipo válido.");
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error importando preset de equipo JSON", "err");
    } finally {
      input.value = "";
    }
  });

  // Automatically remap active MMT slots when switching cars and sync pilot pills on driver change
  carSelect?.addEventListener("change", () => {
    remapActiveSlotsToCurrentCar();
    renderSmartSlotsUI();
    renderDecalList();
    scheduleRender();
  });
  drvSelect?.addEventListener("change", () => {
    renderQuickDriverPills();
  });

  renderQuickDriverPills();
  renderSmartSlotsUI();
  renderFleetPresetList();

  // ─── Compact 100dvh Symmetrical UI Bindings ───
  // Left block switcher: Plantilla UV vs Editar .TGA
  document.querySelectorAll<HTMLButtonElement>("[data-left-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.leftTab || "template";
      document.querySelectorAll<HTMLButtonElement>("[data-left-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.leftTab === target);
      });
      byId<HTMLElement>("skLeftPanel-template")?.classList.toggle("sk-hidden", target !== "template");
      byId<HTMLElement>("skLeftPanel-import")?.classList.toggle("sk-hidden", target !== "import");
    });
  });

  // Topbar quick Exportar .TGA + Reset view + Muntrume AI switcher
  byId<HTMLButtonElement>("skHeaderExportTgaBtn")?.addEventListener("click", () => {
    byId<HTMLButtonElement>("skExportTgaBtn")?.click();
  });
  byId<HTMLButtonElement>("skTopResetCamBtn")?.addEventListener("click", () => {
    if (viewMode === "3d") {
      glEngine.setCameraPreset("front34");
    } else {
      byId<HTMLButtonElement>("skZoomReset")?.click();
    }
  });
  byId<HTMLButtonElement>("skOpenAiTabBtn")?.addEventListener("click", () => {
    rightTab = "design";
    updateRightTabUI();
    const aiDetails = byId<HTMLDetailsElement>("skInlineAiDetails");
    if (aiDetails) {
      aiDetails.open = !aiDetails.open;
      if (aiDetails.open) byId<HTMLTextAreaElement>("skGeminiPrompt")?.focus();
    }
  });

  // Compact Reference Livery Dropdown (replaces long open chip grid)
  function syncRealLiveryDropdown(): void {
    const sel = byId<HTMLSelectElement>("skRealLiverySelect");
    if (!sel) return;
    const car = getCarById(state.carId);
    const list = getRealLiveriesForCar(car.id, car.brand, car.name, car.category);
    sel.innerHTML = [
      `<option value="">— Seleccionar livery de referencia (${list.length}) —</option>`,
      ...list.map((p, idx) => `<option value="${idx}">${escapeHtml(p.label)} (${escapeHtml(p.era)})</option>`),
    ].join("");
  }
  byId<HTMLSelectElement>("skRealLiverySelect")?.addEventListener("change", (e) => {
    const val = (e.target as HTMLSelectElement).value;
    if (val === "") return;
    const idx = Number(val);
    const car = getCarById(state.carId);
    const list = getRealLiveriesForCar(car.id, car.brand, car.name, car.category);
    const preset = list[idx];
    if (preset) applyRealLiveryPreset(preset, car.name);
  });
  syncRealLiveryDropdown();
  carSelect?.addEventListener("change", () => syncRealLiveryDropdown());

  // 2x3 Symmetrical Finish Preset Buttons in Acabado tab
  const syncFinishPresetButtons = () => {
    document.querySelectorAll<HTMLButtonElement>("[data-finish-preset]").forEach((btn) => {
      btn.classList.toggle("sk-btn-primary", btn.dataset.finishPreset === state.spec.finish);
    });
  };
  document.querySelectorAll<HTMLButtonElement>("[data-finish-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = (btn.dataset.finishPreset || "gloss") as FinishType;
      const finSel = byId<HTMLSelectElement>("skFinishSelect");
      if (finSel) {
        finSel.value = f;
        finSel.dispatchEvent(new Event("change"));
      }
      syncFinishPresetButtons();
    });
  });
  syncFinishPresetButtons();

  // Quick Layer Action Row in Capas tab (+ Logo MMT, + muntru.me)
  byId<HTMLButtonElement>("skQuickAddMmtLogoBtn")?.addEventListener("click", () => {
    applySlotAsset("hood_main", "slot-mmt-escudo", "#ffffff");
  });
  byId<HTMLButtonElement>("skQuickAddWebBtn")?.addEventListener("click", () => {
    applySlotAsset("rear_bumper", "slot-muntru-url-white", "#ffffff");
  });

  // Compact iRacing Paint Shop 01-08 Pattern Strip
  const syncPaintShopStrip = () => {
    document.querySelectorAll<HTMLButtonElement>("[data-paintshop-pattern]").forEach((btn) => {
      btn.classList.toggle("sk-btn-primary", btn.dataset.paintshopPattern === state.pattern);
    });
  };
  document.querySelectorAll<HTMLButtonElement>("[data-paintshop-pattern]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pat = btn.dataset.paintshopPattern as PatternStyle | undefined;
      if (!pat) return;
      state.pattern = pat;
      state.psdPatternName = null;
      const pSel = byId<HTMLSelectElement>("skPatternSelect");
      if (pSel) pSel.value = pat;
      syncPaintShopStrip();
      scheduleRender();
      setStatus(`Diseño aplicado: ${btn.title || pat}`, "ok");
    });
  });
  syncPaintShopStrip();

  // Separated 6-Layer Group Toggles (Base, Franjas, Acentos, Spec Map, Dorsales, Sponsors)
  const syncLayerGroupButtons = () => {
    const vis = state.layerVisibility || {};
    document.querySelectorAll<HTMLButtonElement>("[data-layer-group]").forEach((btn) => {
      const grp = btn.dataset.layerGroup as keyof NonNullable<SkinDesignState["layerVisibility"]> | undefined;
      if (!grp) return;
      const enabled = vis[grp] !== false;
      btn.classList.toggle("sk-btn-primary", enabled);
      const rawName =
        grp === "base"
          ? "Base"
          : grp === "stripes"
            ? "Franjas"
            : grp === "accents"
              ? "Acentos"
              : grp === "specMap"
                ? "Spec Map"
                : grp === "numbers"
                  ? "Dorsales"
                  : "Sponsors";
      btn.textContent = `${enabled ? "✓" : "○"} ${rawName}`;
    });
  };
  document.querySelectorAll<HTMLButtonElement>("[data-layer-group]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const grp = btn.dataset.layerGroup as keyof NonNullable<SkinDesignState["layerVisibility"]> | undefined;
      if (!grp) return;
      state.layerVisibility = { ...(state.layerVisibility || {}) };
      state.layerVisibility[grp] = state.layerVisibility[grp] === false;
      syncLayerGroupButtons();
      scheduleRender();
    });
  });
  syncLayerGroupButtons();

  // Full 1 Hz WebGL Telemetry HUD (isolated try/catch so metrics never block main thread)
  const telemetryHud = byId<HTMLElement>("skGlTelemetryHud");
  if (telemetryHud) {
    window.setInterval(() => {
      if (!vaultAuthenticated || viewMode !== "3d") return;
      try {
        const snap = glEngine.getTelemetrySnapshot(state.resolution);
        const stateTag = snap.isIdle ? "Idle GPU" : `${snap.fps} FPS`;
        const ramPart = snap.ramMb !== null ? ` · RAM ${snap.ramMb} MB` : "";
        telemetryHud.textContent = `${stateTag} · ${snap.frameTimeMs}ms (CPU ${snap.cpuMs}ms · ${snap.cores}c) · ${snap.drawCalls}dc/${Math.round(snap.triangles / 1000)}k△ · VRAM ${snap.vramMb} MB${ramPart}`;
        telemetryHud.title = `GPU: ${snap.gpu} · ${snap.cores} hilos · ${snap.drawCalls} draw calls · ${snap.triangles.toLocaleString()} triángulos`;
      } catch {
        // Non-fatal telemetry failure
      }
    }, 1000);
  }

  // Track Light Sweep ("Rotar Luz de Pista") & 15s Automated 3-Phase Benchmark
  const rotateLightBtn = byId<HTMLButtonElement>("skGlRotateLightBtn");
  rotateLightBtn?.addEventListener("click", () => {
    const on = glEngine.toggleLightSweep();
    rotateLightBtn.classList.toggle("is-active", on);
    rotateLightBtn.classList.toggle("sk-btn-primary", on);
    setStatus(on ? "Rotación de luz de pista activa (inspección Spec Map / Clearcoat)." : "Luz de pista fijada.", "ok");
  });

  const benchBtn = byId<HTMLButtonElement>("skGlBenchmarkBtn");
  const benchCard = byId<HTMLElement>("skGlBenchCard");
  const benchText = byId<HTMLElement>("skGlBenchText");
  const benchCopyBtn = byId<HTMLButtonElement>("skGlBenchCopyBtn");
  let lastBenchSummary = "";

  byId<HTMLButtonElement>("skGlAuditBtn")?.addEventListener("click", () => {
    if (!benchCard || !benchText) return;
    const report = glEngine.getLastAuditReport();
    benchCard.classList.remove("sk-hidden");
    if (!report) {
      benchText.textContent = "Sin modelo .GLB cargado aún. Carga o arrastra un .GLB para auditarlo.";
      benchCopyBtn?.classList.add("sk-hidden");
      return;
    }
    lastBenchSummary = report.summary;
    benchText.textContent = report.summary;
    benchCopyBtn?.classList.remove("sk-hidden");
    setStatus(
      report.status === "ready"
        ? `Auditoría 3D OK: ${report.filename} (${report.triangleCount.toLocaleString()} tris · ${report.glassMeshes} cristales)`
        : `Auditoría 3D: ${report.issues.join(" · ") || report.status}`,
      report.status === "defective" ? "err" : "ok",
    );
  });

  byId<HTMLButtonElement>("skGlBenchCloseBtn")?.addEventListener("click", () => {
    benchCard?.classList.add("sk-hidden");
  });
  benchCopyBtn?.addEventListener("click", async () => {
    if (!lastBenchSummary) return;
    try {
      await navigator.clipboard.writeText(lastBenchSummary);
      setStatus("Resultado del benchmark copiado al portapapeles.", "ok");
    } catch {
      setStatus("No se pudo copiar automáticamente.", "neutral");
    }
  });
  benchBtn?.addEventListener("click", async () => {
    if (!benchBtn || !benchCard || !benchText) return;
    benchBtn.disabled = true;
    benchCard.classList.remove("sk-hidden");
    benchCopyBtn?.classList.add("sk-hidden");
    benchText.textContent = "Iniciando Test de Rendimiento (15s)...";
    try {
      const res = await glEngine.runBenchmark15s(
        (phase, pct) => {
          benchText.textContent = `${phase} · ${pct}%`;
        },
        () => {
          scheduleRender();
        },
      );
      lastBenchSummary = `MMT Skins Studio Benchmark (15s) | FPS Medios: ${res.avgFps} | 1% Low: ${res.low1PctFps} | Frametime: ${res.avgFrameMs} ms | CPU: ${res.avgCpuMs} ms | GPU: ${res.gpu} (${res.cores} hilos) | ${res.drawCalls} dc / ${res.triangles} tris | VRAM ~${res.vramMb} MB | ${res.verdict}`;
      benchText.textContent = `${res.avgFps} FPS (1% Low: ${res.low1PctFps}) · ${res.avgFrameMs}ms · CPU ${res.avgCpuMs}ms · ${res.gpu} · ${res.verdict}`;
      benchCopyBtn?.classList.remove("sk-hidden");
      setStatus(`Benchmark 15s finalizado: ${res.avgFps} FPS medios · ${res.verdict}`, "ok");
    } catch (err) {
      benchText.textContent = err instanceof Error ? err.message : "Error en benchmark.";
    } finally {
      benchBtn.disabled = false;
    }
  });

  // Auto-Improve Contrast (100% client-side WCAG luminance optimizer, 0 quota)
  byId<HTMLButtonElement>("skAutoContrastBtn")?.addEventListener("click", () => {
    const hex = (state.palette.primary || "#0f172a").replace("#", "");
    const r = parseInt(hex.slice(0, 2), 16) || 15;
    const g = parseInt(hex.slice(2, 4), 16) || 23;
    const b = parseInt(hex.slice(4, 6), 16) || 42;
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const isLight = lum > 0.56;
    const idealInk = isLight ? "#090d14" : "#ffffff";
    state.palette.detail = idealInk;
    state.palette.numberColor = idealInk;
    state.palette.numberBg = isLight ? "#ffffff" : "#090d14";
    for (const d of state.decals) {
      if (d.kind === "text" || d.kind === "builtin") {
        d.color = idealInk;
      }
    }
    pushUndoSnapshot();
    syncControlsFromState();
    scheduleRender();
    glEngine.requestRender();
    setStatus(`Contraste optimizado automáticamente para base ${isLight ? "clara (tinta oscura)" : "oscura (tinta blanca)"}.`, "ok");
  });

  // Zero-Cost Project (.mmtskin.json) Export/Import & Compressed URL Sharing (#design=...)
  const handleExportMmtSkin = () => {
    const { filename, sizeKb } = downloadMmtSkinProject(state);
    setStatus(`Proyecto guardado: ${filename} (${sizeKb} KB · listo para compartir)`, "ok");
  };
  byId<HTMLButtonElement>("skExportMmtSkinBtn")?.addEventListener("click", handleExportMmtSkin);
  byId<HTMLButtonElement>("skExportMmtSkinTeamBtn")?.addEventListener("click", handleExportMmtSkin);

  const handleImportMmtSkinInput = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const rawObj = JSON.parse(text) as PortableTeamPreset;
      if (rawObj && rawObj.kind === "mmt-team-preset-v1") {
        saveFleetPreset(rawObj);
        renderFleetPresetList();
        applyTeamPresetConfig(rawObj, false);
      } else {
        const importedState = parseMmtSkinProject(text);
        applyFullProjectState(importedState, `Proyecto .mmtskin.json cargado: ${importedState.name}`);
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Error al cargar el archivo .mmtskin.json", "err");
    } finally {
      input.value = "";
    }
  };
  byId<HTMLInputElement>("skImportMmtSkinInput")?.addEventListener("change", handleImportMmtSkinInput);
  byId<HTMLInputElement>("skImportMmtSkinTeamInput")?.addEventListener("change", handleImportMmtSkinInput);

  const handleCopyShareUrl = async () => {
    try {
      const shareUrl = await buildShareableDesignUrl(state);
      const hashIdx = shareUrl.indexOf("#");
      if (hashIdx >= 0) {
        window.history.replaceState(null, "", shareUrl.slice(hashIdx));
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const ta = document.createElement("textarea");
        ta.value = shareUrl;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      setStatus(`Enlace comprimido copiado (${shareUrl.length} car.) · Pégalo en Discord o WhatsApp.`, "ok");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "No se pudo copiar el enlace de diseño", "err");
    }
  };
  byId<HTMLButtonElement>("skCopyShareUrlBtn")?.addEventListener("click", () => void handleCopyShareUrl());
  byId<HTMLButtonElement>("skCopyShareUrlTeamBtn")?.addEventListener("click", () => void handleCopyShareUrl());

  const tryApplyDesignFromUrlHash = async () => {
    if (!window.location.hash || !window.location.hash.includes("design=")) return;
    const decoded = await decodeDesignFromHash(window.location.hash);
    if (!decoded) return;
    const localUv = getLocalUvMap(decoded.carId);
    if (localUv) {
      const car = getCarById(decoded.carId);
      decoded.zones = mapWorkerUvToZones(localUv, car.defaultZones);
    }
    applyFullProjectState(decoded, `Diseño compartido cargado desde enlace (${getCarById(decoded.carId).name} #${decoded.customNumber})`);
  };
  window.addEventListener("hashchange", () => {
    void tryApplyDesignFromUrlHash();
  });
  renderAutosaveSlotsUI();
  syncUndoRedoButtonsUI();

  const tryApplyCarFromQuery = () => {
    try {
      if (window.location.hash && window.location.hash.includes("design=")) return;
      const params = new URLSearchParams(window.location.search);
      const rawCar = (params.get("car") || "").trim();
      const rawQ = (params.get("q") || "").trim();
      const searchInput = byId<HTMLInputElement>("skCarSearch");
      if (rawCar) {
        const normalized = normalizeCarSlug(rawCar);
        const resolved = getCarById(normalized || rawCar);
        if (resolved && resolved.id) {
          state.carId = resolved.id;
          state.name = `MMT · ${resolved.name} #${state.customNumber}`;
          const localUv = getLocalUvMap(resolved.id);
          state.zones = localUv
            ? mapWorkerUvToZones(localUv, resolved.defaultZones)
            : getArchetypeZones(resolved.category, resolved.id);
          if (searchInput && !CURATED_MODERN_ROSTER.some((c) => c.car_slug === resolved.id)) {
            searchInput.value = resolved.name;
          }
          populateCarSelectorFromWorker();
          const sel = byId<HTMLSelectElement>("skCarSelect");
          if (sel && Array.from(sel.options).some((o) => o.value === resolved.id)) {
            sel.value = resolved.id;
          }
          syncControlsFromState();
          setStatus(`Coche cargado desde MMT Companion: ${resolved.name}`, "ok");
          return;
        }
      }
      if (rawQ && searchInput) {
        searchInput.value = rawQ;
        populateCarSelectorFromWorker();
        setStatus(`Filtro aplicado desde MMT Companion: "${rawQ}"`, "ok");
      }
    } catch {}
  };

  // ── Real Dark / Light Theme Synchronization (CSS + 3D WebGL Viewers) ────────
  const getCurrentThemeMode = (): "dark" | "light" => {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light") return "light";
    if (attr === "dark") return "dark";
    if (document.documentElement.classList.contains("light")) return "light";
    try {
      const saved = localStorage.getItem("muntrume_theme");
      if (saved === "light" || saved === "dark") return saved;
    } catch {
      // Ignore storage errors
    }
    return "dark";
  };

  const syncStudioThemeUI = (mode: "dark" | "light"): void => {
    const topBtn = byId<HTMLButtonElement>("skThemeToggleBtn");
    const landBtn = byId<HTMLButtonElement>("skLandingThemeBtn");
    if (topBtn) {
      topBtn.textContent = mode === "light" ? "☾" : "☀";
      topBtn.title = mode === "light" ? "Cambiar a tema oscuro" : "Cambiar a tema claro";
    }
    if (landBtn) {
      landBtn.textContent = mode === "light" ? "☾ Oscuro" : "☀ Claro";
    }
    glEngine.setThemeMode(mode);
    landingShowcaseEngine?.setThemeMode(mode);
  };

  const toggleStudioTheme = (): void => {
    const next: "dark" | "light" = getCurrentThemeMode() === "light" ? "dark" : "light";
    try {
      localStorage.setItem("muntrume_theme", next);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.classList.toggle("light", next === "light");
    document.documentElement.classList.toggle("dark", next === "dark");
    syncStudioThemeUI(next);
  };

  byId<HTMLButtonElement>("skThemeToggleBtn")?.addEventListener("click", toggleStudioTheme);
  byId<HTMLButtonElement>("skLandingThemeBtn")?.addEventListener("click", toggleStudioTheme);
  syncStudioThemeUI(getCurrentThemeMode());

  const themeObserver = new MutationObserver(() => {
    syncStudioThemeUI(getCurrentThemeMode());
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "class"],
  });
  window.addEventListener("storage", (ev) => {
    if (ev.key === "muntrume_theme" && (ev.newValue === "light" || ev.newValue === "dark")) {
      document.documentElement.setAttribute("data-theme", ev.newValue);
      document.documentElement.classList.toggle("light", ev.newValue === "light");
      document.documentElement.classList.toggle("dark", ev.newValue === "dark");
      syncStudioThemeUI(ev.newValue);
    }
  });

  // ── Interactive 3D Skins Showcase on the Landing (#skAuthGate) ──────────────
  const LANDING_SHOWCASE_ITEMS: ReadonlyArray<{
    carSlug: string;
    carName: string;
    presetId: string;
    label: string;
    driverNumber: string;
    driverName: string;
  }> = [
    {
      carSlug: "lamborghinievogt3",
      carName: "Lamborghini Huracán GT3 EVO",
      presetId: "etoro-atm-endurance",
      label: "eToro × ATM Software Labs · #16",
      driverNumber: "16",
      driverName: "Alberto Trujillo",
    },
    {
      carSlug: "chevyvettez06rgt3",
      carName: "Chevrolet Corvette Z06 GT3.R",
      presetId: "mmt-imsa-endurance",
      label: "MMT IMSA Endurance · #16",
      driverNumber: "16",
      driverName: "Alberto Trujillo",
    },
    {
      carSlug: "porsche992rgt3",
      carName: "Porsche 911 GT3 R (992)",
      presetId: "mmt-endurance-minimalist",
      label: "Endurance Minimalist · #1",
      driverNumber: "1",
      driverName: "Mateo",
    },
    {
      carSlug: "mclaren720sgt3",
      carName: "McLaren 720S GT3 EVO",
      presetId: "mmt-emerald-carbon",
      label: "Emerald Carbon · #22",
      driverNumber: "22",
      driverName: "Eduardo",
    },
  ];

  const renderLandingShowcaseItem = async (idx: number): Promise<void> => {
    const item = LANDING_SHOWCASE_ITEMS[idx] || LANDING_SHOWCASE_ITEMS[0];
    if (!item || !landingShowcaseEngine) return;
    activeLandingShowcaseIdx = idx;
    const seq = ++landingShowcaseRenderSeq;

    const titleEl = byId<HTMLElement>("skShowcaseCarTitle");
    const labelEl = byId<HTMLElement>("skShowcasePresetLabel");
    const statusEl = byId<HTMLElement>("skShowcaseStatus");
    if (titleEl) titleEl.textContent = item.carName;
    if (labelEl) labelEl.textContent = item.label;
    if (statusEl) statusEl.textContent = "Cargando 3D...";

    document.querySelectorAll<HTMLButtonElement>("#skShowcasePills .sk-showcase-pill").forEach((btn, i) => {
      const active = i === idx;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const preset = MMT_TEAM_PRESETS.find((p) => p.id === item.presetId) || MMT_TEAM_PRESETS[0];
    const car = getCarById(item.carSlug);
    const localUv = getLocalUvMap(item.carSlug);
    const demoState = createInitialDesign(item.carSlug, "alberto");
    demoState.customNumber = item.driverNumber;
    demoState.customDriverName = item.driverName;
    demoState.zones = localUv
      ? mapWorkerUvToZones(localUv, car.defaultZones)
      : getArchetypeZones(car.category, item.carSlug);

    if (preset) {
      demoState.pattern = preset.pattern;
      demoState.palette = { ...preset.palette };
      demoState.spec = { ...preset.spec };
      demoState.fontStyle = preset.fontStyle;
      demoState.showNumberOnCar = preset.showNumberOnCar;
    }

    const texCanvas = document.createElement("canvas");
    texCanvas.width = 1024;
    texCanvas.height = 1024;
    const specCanvas = document.createElement("canvas");
    specCanvas.width = 512;
    specCanvas.height = 512;

    try {
      await renderSkinToCanvas(texCanvas, demoState, {
        size: isLowPowerDevice ? 512 : 1024,
        partsOverlayCanvas: null,
        psdPatternCanvas: null,
        forExport: true,
        for3dPreview: true,
      });
      if (seq !== landingShowcaseRenderSeq || !landingShowcaseEngine) return;
      renderSpecMapToCanvas(specCanvas, demoState, 512);
      landingShowcaseEngine.updateZones(demoState.zones);
      landingShowcaseEngine.setThemeMode(getCurrentThemeMode());
      await landingShowcaseEngine.tryLoadCategoryBaseModel("gt3", item.carSlug);
      if (seq !== landingShowcaseRenderSeq || !landingShowcaseEngine) return;
      landingShowcaseEngine.updateTexture(
        texCanvas,
        demoState.spec.metallic,
        demoState.spec.roughness,
        specCanvas,
        demoState.spec.clearcoat,
        demoState.spec.finish === "carbon",
      );
      landingShowcaseEngine.setCameraPreset("front34");
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      landingShowcaseEngine.setAutoRotate(!reducedMotion);
      if (statusEl) statusEl.textContent = "3D en vivo";
    } catch {
      if (statusEl) statusEl.textContent = "Vista 3D lista";
    }
  };

  startLanding3dShowcaseFn = () => {
    if (vaultAuthenticated) return;
    const canvas = byId<HTMLCanvasElement>("skLanding3dCanvas");
    if (!canvas) return;
    if (!landingShowcaseEngine) {
      try {
        landingShowcaseEngine = new WebGLPreviewEngine(canvas);
        landingShowcaseEngine.setThemeMode(getCurrentThemeMode());
      } catch {
        return;
      }
    }
    void renderLandingShowcaseItem(activeLandingShowcaseIdx);
  };

  document.querySelectorAll<HTMLButtonElement>("#skShowcasePills .sk-showcase-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.showcaseIdx || 0);
      if (!landingShowcaseEngine) startLanding3dShowcaseFn?.();
      else void renderLandingShowcaseItem(idx);
    });
  });

  byId<HTMLButtonElement>("skLandingEditSkinBtn")?.addEventListener("click", async () => {
    const item = LANDING_SHOWCASE_ITEMS[activeLandingShowcaseIdx] || LANDING_SHOWCASE_ITEMS[0];
    if (!item) return;
    const car = getCarById(item.carSlug);
    state.carId = car.id;
    state.customNumber = item.driverNumber;
    state.customDriverName = item.driverName;
    const localUv = getLocalUvMap(car.id);
    state.zones = localUv
      ? mapWorkerUvToZones(localUv, car.defaultZones)
      : getArchetypeZones(car.category, car.id);

    if (getVaultToken()) {
      await verifyVaultSession();
    } else {
      await enterGuestLocalMode(`Editando ${item.carName} (${item.label}) en Modo Local`);
    }

    const sel = byId<HTMLSelectElement>("skCarSelect");
    if (sel && Array.from(sel.options).some((o) => o.value === car.id)) {
      sel.value = car.id;
    }
    const preset = MMT_TEAM_PRESETS.find((p) => p.id === item.presetId);
    if (preset) {
      applyTeamPresetConfig(preset, false);
    } else {
      syncControlsFromState();
      scheduleRender();
    }
  });

  // Init: apply #design=... URL or ?car=/?q= from Companion, then verify active muntru.me Vault session
  void tryApplyDesignFromUrlHash().finally(() => {
    tryApplyCarFromQuery();
    void verifyVaultSession();
  });
  window.addEventListener("resize", () => {
    if (!vaultAuthenticated) return;
    if (viewMode === "3d") glEngine.render();
    else applyUvTransform();
  });
}
