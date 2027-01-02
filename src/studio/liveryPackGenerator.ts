/**
 * Muntrume Motorsport · Prompt-to-Pack AI Livery Pack Generator (skins.muntru.me)
 *
 * Generates a coherent 3-variant editable pack (`Principal`, `Oscura/Nocturna`, `Limpia/Media`)
 * from a single prompt using calibrated car `uv-zones`, team car numbers (#16, #1, #22) as metadata
 * (never burned onto dynamic iRacing number plates), parametric layouts, and contrast-aware sponsors.
 * Persists packs in IndexedDB (`mmt_skins_packs_v1`, with localStorage fallback) as editable layers.
 */
import type { CarUvZonesManifest } from "../lib/uvSafePlacer";
import type { PaintFinishType, StudioLayer } from "./layersStore";
import { compileLayoutPresetToLayers, type LayoutPresetId } from "./layoutPresets";
import { generateSponsorAutoLayout, type AutoLayoutAssetCandidate } from "./sponsorAutoLayout";
import { detectCarFromName } from "./carsCatalog";
import { validateTradingPaintsReadiness } from "./uvValidator";

export type LiveryPackStyle = "endurance" | "sprint" | "retro";

export interface LiveryPackPlan {
  id: string;
  prompt: string;
  carId: string;
  displayName: string;
  style: LiveryPackStyle;
  teamNumber: "16" | "1" | "22";
  rules: {
    muntrumeWordmarkNoMirror: true;
    liveryhausNoMirror: true;
    preserveDynamicNumberPlates: true;
    minSafeMargin: 0.15;
  };
  createdAt: string;
}

export interface LiveryPackVariant {
  id: "principal" | "oscura_nocturna" | "limpia_media";
  label: "Principal" | "Oscura/Nocturna" | "Limpia/Media";
  layoutId: LayoutPresetId;
  finish: PaintFinishType;
  palette: { primary: string; secondary: string; accent: string };
  layers: StudioLayer[];
  validation: ReturnType<typeof validateTradingPaintsReadiness>;
}

export interface GeneratedLiveryPack {
  plan: LiveryPackPlan;
  variants: [LiveryPackVariant, LiveryPackVariant, LiveryPackVariant];
}

const IDB_PACKS_DB = "mmt_skins_packs_v1";
const IDB_PACKS_STORE = "packs";
const LS_PACKS_FALLBACK = "mmt_skins_packs_fallback_v1";

function detectStyle(prompt: string): LiveryPackStyle {
  const low = prompt.toLowerCase();
  if (/retro|classic|clásico|heritage|gulf|martini|80s/.test(low)) return "retro";
  if (/sprint|qualy|cup|corto|light/.test(low)) return "sprint";
  return "endurance";
}

function detectTeamNumber(prompt: string): "16" | "1" | "22" {
  if (/#?22\b|mclaren/i.test(prompt)) return "22";
  if (/#?1\b|mateo|porsche\s*911\s*gt3\s*r/i.test(prompt)) return "1";
  return "16";
}

function detectPaletteFromPrompt(prompt: string): { primary: string; secondary: string; accent: string; accentTone: "emerald" | "coral" } {
  const low = prompt.toLowerCase();
  if (/rojo|red|rosso|ferrari|corsa/.test(low)) {
    return { primary: "#8f1414", secondary: "#0f172a", accent: "#f8fafc", accentTone: "coral" };
  }
  if (/azul|blue|gulf|navy/.test(low)) {
    return { primary: "#0a2240", secondary: "#1e3a5f", accent: "#10b981", accentTone: "emerald" };
  }
  if (/coral|naranja|papaya|orange/.test(low)) {
    return { primary: "#111827", secondary: "#1f2937", accent: "#ff5c4d", accentTone: "coral" };
  }
  return { primary: "#0b131e", secondary: "#142636", accent: "#10b981", accentTone: "emerald" };
}

export function buildLiveryPackPlan(prompt: string, activeCarId: string): LiveryPackPlan {
  const trimmed = String(prompt || "").trim() || "Endurance Muntrume verde esmeralda";
  const detectedCar =
    /(porsche|992\.2|cup|ferrari|296|mustang|mclaren|bmw|aston|corvette|mercedes|amg|lamborghini)/i.test(trimmed)
      ? detectCarFromName(trimmed)
      : detectCarFromName(activeCarId);

  return {
    id: `pack-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    prompt: trimmed,
    carId: detectedCar.carId,
    displayName: detectedCar.displayName,
    style: detectStyle(trimmed),
    teamNumber: detectTeamNumber(trimmed),
    rules: {
      muntrumeWordmarkNoMirror: true,
      liveryhausNoMirror: true,
      preserveDynamicNumberPlates: true,
      minSafeMargin: 0.15,
    },
    createdAt: new Date().toISOString(),
  };
}

export function generateLiveryPack(
  prompt: string,
  zones: CarUvZonesManifest,
  liveryhausCatalog: AutoLayoutAssetCandidate[],
): GeneratedLiveryPack {
  const plan = buildLiveryPackPlan(prompt, zones.carId);
  const pal = detectPaletteFromPrompt(plan.prompt);

  const primaryLayout: LayoutPresetId =
    plan.style === "retro" ? "heritage_stripes" : plan.style === "sprint" ? "split_aero" : "endurance_band";

  // Variant 1: Principal
  const v1Layout = compileLayoutPresetToLayers(
    primaryLayout,
    {
      primaryColor: pal.primary,
      secondaryColor: pal.secondary,
      accentColor: pal.accent,
      accentTone: pal.accentTone,
      finish: plan.style === "sprint" ? "gloss" : "satin",
    },
    zones,
  );
  const v1Sponsors = generateSponsorAutoLayout("team_endurance", zones, liveryhausCatalog, {
    existingLayers: v1Layout.layers,
    liveLuminance: { hood: 0.16, side_l: 0.18, side_r: 0.18, wing: 0.14, bumper: 0.16, windshield: 0.12 },
  });

  // Variant 2: Oscura/Nocturna (Stealth matte + emerald/coral night visibility + white/cream Liveryhaus)
  const v2Layout = compileLayoutPresetToLayers(
    "stealth_accent",
    {
      primaryColor: "#06080c",
      secondaryColor: "#111827",
      accentColor: pal.accentTone === "coral" ? "#ff5c4d" : "#10b981",
      accentTone: pal.accentTone,
      finish: "matte",
    },
    zones,
  );
  const v2Sponsors = generateSponsorAutoLayout("full_grid", zones, liveryhausCatalog, {
    existingLayers: v2Layout.layers,
    liveLuminance: { hood: 0.08, side_l: 0.08, side_r: 0.08, wing: 0.08, bumper: 0.08, windshield: 0.08 },
  });

  // Variant 3: Limpia/Media (Light clean gloss + ink/ocean-blue Liveryhaus + Clean/Factory sponsors)
  const v3Layout = compileLayoutPresetToLayers(
    "heritage_stripes",
    {
      primaryColor: "#f1f5f9",
      secondaryColor: "#0f172a",
      accentColor: pal.accent,
      accentTone: pal.accentTone,
      finish: "gloss",
    },
    zones,
  );
  const v3Sponsors = generateSponsorAutoLayout("clean_factory", zones, liveryhausCatalog, {
    existingLayers: v3Layout.layers,
    liveLuminance: { hood: 0.85, side_l: 0.85, side_r: 0.85, wing: 0.85, bumper: 0.85, windshield: 0.2 },
  });

  const variants: [LiveryPackVariant, LiveryPackVariant, LiveryPackVariant] = [
    {
      id: "principal",
      label: "Principal",
      layoutId: primaryLayout,
      finish: v1Layout.finish,
      palette: { primary: pal.primary, secondary: pal.secondary, accent: pal.accent },
      layers: v1Sponsors.layers,
      validation: validateTradingPaintsReadiness(v1Sponsors.layers, zones),
    },
    {
      id: "oscura_nocturna",
      label: "Oscura/Nocturna",
      layoutId: "stealth_accent",
      finish: "matte",
      palette: { primary: "#06080c", secondary: "#111827", accent: pal.accentTone === "coral" ? "#ff5c4d" : "#10b981" },
      layers: v2Sponsors.layers,
      validation: validateTradingPaintsReadiness(v2Sponsors.layers, zones),
    },
    {
      id: "limpia_media",
      label: "Limpia/Media",
      layoutId: "heritage_stripes",
      finish: "gloss",
      palette: { primary: "#f1f5f9", secondary: "#0f172a", accent: pal.accent },
      layers: v3Sponsors.layers,
      validation: validateTradingPaintsReadiness(v3Sponsors.layers, zones),
    },
  ];

  return { plan, variants };
}

/**
 * Persists generated editable packs in IndexedDB (with automatic localStorage fallback).
 */
export async function saveLiveryPackToIndexedDb(pack: GeneratedLiveryPack): Promise<void> {
  const cleanPack: GeneratedLiveryPack = {
    plan: pack.plan,
    variants: pack.variants.map((v) => ({
      ...v,
      layers: v.layers.filter((l) => !(l.src && l.src.startsWith("blob:"))),
    })) as GeneratedLiveryPack["variants"],
  };

  if (typeof indexedDB !== "undefined") {
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(IDB_PACKS_DB, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_PACKS_STORE)) {
            req.result.createObjectStore(IDB_PACKS_STORE, { keyPath: "plan.id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_PACKS_STORE, "readwrite");
        tx.objectStore(IDB_PACKS_STORE).put(cleanPack);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      return;
    } catch {
      /* fallback below */
    }
  }

  try {
    const prev = JSON.parse(localStorage.getItem(LS_PACKS_FALLBACK) || "[]");
    const next = [cleanPack, ...(Array.isArray(prev) ? prev : [])].slice(0, 8);
    localStorage.setItem(LS_PACKS_FALLBACK, JSON.stringify(next));
  } catch {
    /* ignore storage quota */
  }
}

export async function loadLiveryPacksFromIndexedDb(): Promise<GeneratedLiveryPack[]> {
  if (typeof indexedDB !== "undefined") {
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(IDB_PACKS_DB, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_PACKS_STORE)) {
            req.result.createObjectStore(IDB_PACKS_STORE, { keyPath: "plan.id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const rows = await new Promise<GeneratedLiveryPack[]>((resolve) => {
        const tx = db.transaction(IDB_PACKS_STORE, "readonly");
        const r = tx.objectStore(IDB_PACKS_STORE).getAll();
        r.onsuccess = () => resolve(Array.isArray(r.result) ? r.result : []);
        r.onerror = () => resolve([]);
      });
      if (rows.length > 0) {
        return rows.sort((a, b) => String(b.plan.createdAt).localeCompare(String(a.plan.createdAt)));
      }
    } catch {
      /* fallback */
    }
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(LS_PACKS_FALLBACK) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Strict Pre-Trading-Paints Export Gate checking:
 * - Resolution (2048 / 4096)
 * - Alpha channel readiness
 * - Zero mirrored wordmarks
 * - Safe-zone >= 15% & dynamic number plates clear
 */
export interface TradingPaintsExportGate {
  canExport: boolean;
  checks: Array<{ id: string; label: string; pass: boolean; blocking: boolean }>;
  blockingReason: string | null;
}

export function evaluateTradingPaintsExportGate(
  layers: StudioLayer[],
  zones: CarUvZonesManifest,
  resolution: number,
): TradingPaintsExportGate {
  const validRes = resolution === 2048 || resolution === 4096;
  const validation = validateTradingPaintsReadiness(layers, zones);
  const mirroredIssue = validation.issues.find((i) => i.code === "MIRRORED_WORDMARK");
  const overlapIssue = validation.issues.find(
    (i) => i.code === "OVERLAPS_NUMBER" || i.code === "SAFE_ZONE_TIGHT" || i.code === "CROSSES_SEAM" || i.code === "BURNED_DYNAMIC_NUMBER",
  );
  const alphaOk = layers.every((l) => l.kind !== "sponsor" || Boolean(l.src));

  const checks = [
    { id: "resolution", label: `Resolución Trading Paints (${resolution}×${resolution})`, pass: validRes, blocking: true },
    { id: "alpha", label: "Canal alfa limpio en capas de sponsor", pass: alphaOk, blocking: false },
    { id: "wordmarks", label: "Sin espejo X en wordmarks (MUNTRUME / liveryhaus)", pass: !mirroredIssue, blocking: true },
    { id: "safe_zone", label: "Safe-zone >= 15 % y dorsales dinámicos libres", pass: !overlapIssue, blocking: true },
  ];

  const blockingFail = checks.find((c) => c.blocking && !c.pass);
  return {
    canExport: !blockingFail,
    checks,
    blockingReason: blockingFail ? blockingFail.label : null,
  };
}
