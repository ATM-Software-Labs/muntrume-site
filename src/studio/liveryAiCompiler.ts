/**
 * Muntrume Motorsport · Livery AI Plan Schema, Strict Validator, Layer Compiler & Cross-Car Migrator.
 *
 * Converts natural-language simracing livery instructions (including cross-car migrations like
 * "pasa este diseño del McLaren 720S GT4 al Porsche 911 Cup 992.2") into deterministic, editable
 * StudioLayer[] arrays checked with placeSponsorSafely against /assets/uv-zones/<carId>.json.
 *
 * Strict brand rules:
 * - Only real Muntrume Motorsport (muntru.me) and Liveryhaus (liveryhaus.app/muntrume) assets in strict mode.
 * - Never invents fake sponsors; never mirrors wordmarks (mirrorX = false).
 */
import { detectCarFromName, getStudioCarById } from "./carsCatalog";
import type { StudioLayer, StudioStripeConfig } from "./layersStore";
import {
  isWordmarkOrTextMeta,
  mapStudioSlotToUvSlot,
  placeSponsorSafely,
  recommendLiveryhausVariant,
  type CarUvZonesManifest,
  type LiveryhausVariantCandidate,
  type UvSlotName,
} from "../lib/uvSafePlacer";

export type LiveryFinish = "gloss" | "matte" | "satin" | "metallic";
export type LiveryScheme = "endurance" | "sprint" | "retro" | "minimal";
export type SponsorDensity = "limpio" | "equipo" | "lleno";

export interface LiveryPalettePlan {
  primary: string;
  secondary: string;
  accent: string;
  text: string;
}

export interface LiveryStripePlan {
  type: StudioStripeConfig["type"];
  angle: number;
  thickness: number;
  position: number;
  color: string;
}

export interface LiverySponsorPlanItem {
  slot: UvSlotName;
  brand: "muntrume" | "liveryhaus";
  contrastVariant: "dark-bg" | "light-bg" | "auto";
  scale: number;
  mirrorX: false;
  assetStyle?: "wordmark" | "crest" | "domain" | "visor";
}

export interface LiveryPlanJSON {
  carId: string;
  finish: LiveryFinish;
  scheme: LiveryScheme;
  density: SponsorDensity;
  palette: LiveryPalettePlan;
  stripes: LiveryStripePlan[];
  sponsors: LiverySponsorPlanItem[];
  keepExistingBase: boolean;
  strictBrandMode: boolean;
  exclusions: {
    noGenericLogos: boolean;
    noNumbers: boolean;
    noMirrorText: boolean;
  };
  migration?: {
    fromCarId: string;
    toCarId: string;
  } | null;
}

export interface LiveryCatalogEntry extends LiveryhausVariantCandidate {
  url: string;
  brand: "muntrume" | "liveryhaus";
  width: number;
  height: number;
  proportion?: string;
}

export interface CompiledLiveryResult {
  plan: LiveryPlanJSON;
  layers: StudioLayer[];
  freeNumberPlates: string[];
  summary: string;
}

export interface MigrationResult {
  fromCarId: string;
  toCarId: string;
  layers: StudioLayer[];
  relocatedCount: number;
  needsReview: string[];
  summary: string;
}

export const SYSTEM_PROMPT_LIVERY_ARCHITECT = [
  "Eres el arquitecto de liveries de Muntrume Motorsport (muntru.me) para iRacing y Trading Paints.",
  "Responde UNICAMENTE con un objeto JSON valido que cumpla LIVERY_PLAN_JSON_SCHEMA.",
  "Reglas estrictas de marca y UV:",
  "1. En modo estricto de marca usa solo Muntrume Motorsport (MUNTRUME, muntru.me, escudo MMT) y el partner oficial Liveryhaus (liveryhaus.app/muntrume). Nunca inventes patrocinadores falsos.",
  "2. Nunca espejes texto ni wordmarks: mirrorX debe ser siempre false en MUNTRUME y liveryhaus.",
  "3. Respeta zonas de dorsal (numberPlates) y safe-zone >= 15% dentro de cada slot (hood, side_l, side_r, wing, bumper, windshield).",
  "4. Si el usuario pide pasar el diseno a otro coche (ej. Porsche 911 Cup 992.2), rellena migration.fromCarId y migration.toCarId manteniendo paleta, acabado y marcas.",
  "5. Si el usuario pide excluir logos genericos o dorsales, activa exclusions.noGenericLogos / exclusions.noNumbers en lugar de apilar capas.",
].join("\n");

export const LIVERY_PLAN_JSON_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "LiveryPlanJSON",
  type: "object",
  required: ["carId", "finish", "palette", "stripes", "sponsors", "keepExistingBase"],
  properties: {
    carId: { type: "string", minLength: 2 },
    finish: { type: "string", enum: ["gloss", "matte", "satin", "metallic"] },
    scheme: { type: "string", enum: ["endurance", "sprint", "retro", "minimal"] },
    density: { type: "string", enum: ["limpio", "equipo", "lleno"] },
    palette: {
      type: "object",
      required: ["primary", "secondary", "accent", "text"],
      properties: {
        primary: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        secondary: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        accent: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        text: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
      },
    },
    stripes: {
      type: "array",
      items: {
        type: "object",
        required: ["type", "angle", "thickness", "position", "color"],
        properties: {
          type: { type: "string", enum: ["racing", "diagonal", "side-blade", "minimal-band", "endurance-split"] },
          angle: { type: "number", minimum: -90, maximum: 90 },
          thickness: { type: "number", minimum: 0.01, maximum: 0.45 },
          position: { type: "number", minimum: 0, maximum: 1 },
          color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        },
      },
    },
    sponsors: {
      type: "array",
      items: {
        type: "object",
        required: ["slot", "brand", "contrastVariant", "scale", "mirrorX"],
        properties: {
          slot: { type: "string", enum: ["hood", "side_l", "side_r", "wing", "bumper", "windshield"] },
          brand: { type: "string", enum: ["muntrume", "liveryhaus"] },
          contrastVariant: { type: "string", enum: ["dark-bg", "light-bg", "auto"] },
          scale: { type: "number", minimum: 0.3, maximum: 1.0 },
          mirrorX: { const: false },
          assetStyle: { type: "string", enum: ["wordmark", "crest", "domain", "visor"] },
        },
      },
    },
    keepExistingBase: { type: "boolean" },
    strictBrandMode: { type: "boolean" },
    exclusions: {
      type: "object",
      properties: {
        noGenericLogos: { type: "boolean" },
        noNumbers: { type: "boolean" },
        noMirrorText: { type: "boolean" },
      },
    },
  },
} as const;

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_FINISHES: LiveryFinish[] = ["gloss", "matte", "satin", "metallic"];
const VALID_SCHEMES: LiveryScheme[] = ["endurance", "sprint", "retro", "minimal"];
const VALID_DENSITIES: SponsorDensity[] = ["limpio", "equipo", "lleno"];
const VALID_SLOTS: UvSlotName[] = ["hood", "side_l", "side_r", "wing", "bumper", "windshield"];
const VALID_STRIPE_TYPES: StudioStripeConfig["type"][] = [
  "racing",
  "diagonal",
  "side-blade",
  "minimal-band",
  "endurance-split",
];

function hexLuminance01(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0.15;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Strictly validates an untrusted or partial LiveryPlanJSON, filling safe Muntrume defaults
 * and clamping mirrorX = false on all sponsor wordmarks.
 */
export function validateLiveryPlanJson(raw: unknown, fallbackCarId = "ferrari_296_gt3"): LiveryPlanJSON {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const car = getStudioCarById(typeof obj.carId === "string" ? obj.carId : fallbackCarId);

  const finish: LiveryFinish = VALID_FINISHES.includes(obj.finish as LiveryFinish)
    ? (obj.finish as LiveryFinish)
    : "matte";
  const scheme: LiveryScheme = VALID_SCHEMES.includes(obj.scheme as LiveryScheme)
    ? (obj.scheme as LiveryScheme)
    : "endurance";
  const density: SponsorDensity = VALID_DENSITIES.includes(obj.density as SponsorDensity)
    ? (obj.density as SponsorDensity)
    : "equipo";

  const rawPal = (obj.palette && typeof obj.palette === "object" ? obj.palette : {}) as Record<string, unknown>;
  const primary = typeof rawPal.primary === "string" && HEX_RE.test(rawPal.primary) ? rawPal.primary : "#0b1914";
  const secondary = typeof rawPal.secondary === "string" && HEX_RE.test(rawPal.secondary) ? rawPal.secondary : "#102820";
  const accent = typeof rawPal.accent === "string" && HEX_RE.test(rawPal.accent) ? rawPal.accent : "#10b981";
  const text =
    typeof rawPal.text === "string" && HEX_RE.test(rawPal.text)
      ? rawPal.text
      : hexLuminance01(primary) < 0.45
        ? "#f8fafc"
        : "#090d12";

  const rawStripes = Array.isArray(obj.stripes) ? obj.stripes : [];
  const stripes: LiveryStripePlan[] = rawStripes
    .filter((s) => s && typeof s === "object")
    .map((s) => {
      const rec = s as Record<string, unknown>;
      return {
        type: VALID_STRIPE_TYPES.includes(rec.type as StudioStripeConfig["type"])
          ? (rec.type as StudioStripeConfig["type"])
          : "endurance-split",
        angle: Math.max(-90, Math.min(90, Number(rec.angle) || 0)),
        thickness: Math.max(0.01, Math.min(0.45, Number(rec.thickness) || 0.08)),
        position: Math.max(0, Math.min(1, Number(rec.position) || 0.5)),
        color: typeof rec.color === "string" && HEX_RE.test(rec.color) ? rec.color : accent,
      };
    });

  const rawSponsors = Array.isArray(obj.sponsors) ? obj.sponsors : [];
  const sponsors: LiverySponsorPlanItem[] = rawSponsors
    .filter((sp) => sp && typeof sp === "object")
    .map((sp) => {
      const rec = sp as Record<string, unknown>;
      const slot = VALID_SLOTS.includes(rec.slot as UvSlotName) ? (rec.slot as UvSlotName) : "side_l";
      const brand = rec.brand === "liveryhaus" ? "liveryhaus" : "muntrume";
      const contrastVariant =
        rec.contrastVariant === "dark-bg" || rec.contrastVariant === "light-bg" ? rec.contrastVariant : "auto";
      const assetStyle =
        rec.assetStyle === "crest" || rec.assetStyle === "domain" || rec.assetStyle === "visor"
          ? rec.assetStyle
          : "wordmark";
      return {
        slot,
        brand,
        contrastVariant,
        scale: Math.max(0.3, Math.min(1.0, Number(rec.scale) || 0.9)),
        mirrorX: false, // Hard invariant: never mirror wordmarks
        assetStyle,
      };
    });

  const rawExcl = (obj.exclusions && typeof obj.exclusions === "object" ? obj.exclusions : {}) as Record<string, unknown>;
  const rawMig = (obj.migration && typeof obj.migration === "object" ? obj.migration : null) as Record<string, unknown> | null;

  return {
    carId: car.carId,
    finish,
    scheme,
    density,
    palette: { primary, secondary, accent, text },
    stripes,
    sponsors,
    keepExistingBase: Boolean(obj.keepExistingBase),
    strictBrandMode: obj.strictBrandMode !== false,
    exclusions: {
      noGenericLogos: rawExcl.noGenericLogos !== false,
      noNumbers: Boolean(rawExcl.noNumbers),
      noMirrorText: true,
    },
    migration:
      rawMig && typeof rawMig.fromCarId === "string" && typeof rawMig.toCarId === "string"
        ? {
            fromCarId: detectCarFromName(rawMig.fromCarId).carId,
            toCarId: detectCarFromName(rawMig.toCarId).carId,
          }
        : null,
  };
}

/**
 * Deterministic natural-language parser for Spanish/English simracing prompts,
 * supporting finishes, schemes, palettes, sponsor placement, exclusions and cross-car migration.
 */
export function parseNaturalLiveryPrompt(prompt: string, activeCarId: string): LiveryPlanJSON {
  const raw = String(prompt || "").trim();
  const low = raw.toLowerCase();

  // Detect cross-car migration ("pasa este diseño del McLaren 720S GT4 al Porsche 911 Cup 992.2")
  let migration: { fromCarId: string; toCarId: string } | null = null;
  let targetCarId = getStudioCarById(activeCarId).carId;
  const migMatch = raw.match(/(?:pasa|migra|adapta|copia).*?(?:del|de|desde)\s+([^,.;]+?)\s+(?:al|a|hacia)\s+([^,.;]+)/i);
  const simpleToMatch = raw.match(/(?:pasa|migra|adapta|lleva).*?\b(?:al|a)\s+((?:porsche|ferrari|mclaren|bmw|ford|aston|corvette|mercedes|lamborghini)[^,.;]*)/i);
  if (migMatch) {
    const fromCar = detectCarFromName(migMatch[1]);
    const toCar = detectCarFromName(migMatch[2]);
    migration = { fromCarId: fromCar.carId, toCarId: toCar.carId };
    targetCarId = toCar.carId;
  } else if (simpleToMatch) {
    const toCar = detectCarFromName(simpleToMatch[1]);
    migration = { fromCarId: targetCarId, toCarId: toCar.carId };
    targetCarId = toCar.carId;
  }

  // Finish
  let finish: LiveryFinish = "matte";
  if (/satin|satinad/.test(low)) finish = "satin";
  else if (/met[aá]lic/.test(low)) finish = "metallic";
  else if (/brill|gloss|laca/.test(low)) finish = "gloss";
  else if (/mate|matte/.test(low)) finish = "matte";

  // Scheme
  let scheme: LiveryScheme = "endurance";
  if (/retro|cl[aá]sic|heritage|gulf|martini/.test(low)) scheme = "retro";
  else if (/minimal|sobri|limpi/.test(low)) scheme = "minimal";
  else if (/sprint|agresiv/.test(low)) scheme = "sprint";

  // Density
  let density: SponsorDensity = "equipo";
  if (/limpio|m[ií]nim|solo\s+muntrume/.test(low)) density = "limpio";
  else if (/lleno|full|completo/.test(low)) density = "lleno";

  // Palette extraction
  let primary = "#0a1612";
  let secondary = "#122922";
  let accent = "#10b981";
  let stripeColor = "#f8fafc";

  if (/blanco|white|perla|glaciar/.test(low) && !/franjas?\s+blanc/.test(low)) {
    primary = "#f1f5f9";
    secondary = "#cbd5e1";
    accent = "#10b981";
    stripeColor = "#090d12";
  } else if (/azul\s+gulf|gulf/.test(low)) {
    primary = "#6cb4ee";
    secondary = "#0f172a";
    accent = "#ff8000";
    stripeColor = "#ff8000";
  } else if (/rojo|red|ferrari|corsa/.test(low)) {
    primary = "#991b1b";
    secondary = "#111827";
    accent = "#f8fafc";
    stripeColor = "#f8fafc";
  } else if (/azul|navy|blue/.test(low)) {
    primary = "#0b2545";
    secondary = "#172a45";
    accent = "#00e699";
    stripeColor = "#f8fafc";
  } else if (/negro|carbono|obsidian|stealth/.test(low)) {
    primary = "#090d12";
    secondary = "#18202c";
    accent = "#10b981";
    stripeColor = "#10b981";
  } else if (/verde|esmeralda|emerald|muntrume/.test(low)) {
    primary = "#064e3b";
    secondary = "#090d12";
    accent = "#10b981";
    stripeColor = "#f8fafc";
  }

  if (/franjas?\s+blanc|rayas?\s+blanc/.test(low)) stripeColor = "#f8fafc";
  else if (/franjas?\s+dorad|oro|gold/.test(low)) stripeColor = "#d4af37";
  else if (/franjas?\s+verd|esmeralda/.test(low)) stripeColor = "#10b981";
  else if (/franjas?\s+negr/.test(low)) stripeColor = "#090d12";

  const text = hexLuminance01(primary) < 0.45 ? "#f8fafc" : "#090d12";

  // Stripes
  const stripes: LiveryStripePlan[] = [];
  if (scheme === "retro") {
    stripes.push({ type: "racing", angle: 0, thickness: 0.11, position: 0.5, color: stripeColor });
  } else if (scheme === "minimal") {
    if (/franja|raya|banda/.test(low)) {
      stripes.push({ type: "minimal-band", angle: 0, thickness: 0.04, position: 0.58, color: stripeColor });
    }
  } else if (scheme === "sprint") {
    stripes.push({ type: "diagonal", angle: -24, thickness: 0.1, position: 0.48, color: stripeColor });
  } else {
    stripes.push({ type: "endurance-split", angle: -12, thickness: 0.08, position: 0.52, color: stripeColor });
  }

  // Exclusions
  const noGenericLogos = /sin\s+logos?\s+gen[eé]ric|solo\s+muntrume|estricto/.test(low) || true;
  const noNumbers = /sin\s+dorsal|no\s+number|sin\s+n[uú]mero/.test(low);
  const onlyMuntrumeDoors = /solo\s+muntrume\s+en\s+puertas/.test(low);

  // Sponsors (respecting user directives & strict Muntrume + Liveryhaus brand discipline)
  const sponsors: LiverySponsorPlanItem[] = [];
  const bgContrast: "dark-bg" | "light-bg" = hexLuminance01(primary) < 0.45 ? "dark-bg" : "light-bg";

  if (onlyMuntrumeDoors) {
    sponsors.push(
      { slot: "side_l", brand: "muntrume", contrastVariant: bgContrast, scale: 0.9, mirrorX: false, assetStyle: "wordmark" },
      { slot: "side_r", brand: "muntrume", contrastVariant: bgContrast, scale: 0.9, mirrorX: false, assetStyle: "wordmark" },
    );
  } else {
    // Doors -> MUNTRUME by default
    sponsors.push(
      { slot: "side_l", brand: "muntrume", contrastVariant: bgContrast, scale: 0.9, mirrorX: false, assetStyle: "wordmark" },
      { slot: "side_r", brand: "muntrume", contrastVariant: bgContrast, scale: 0.9, mirrorX: false, assetStyle: "wordmark" },
    );
    // Wing / bumper -> Liveryhaus
    if (/liveryhaus/.test(low) || density !== "limpio") {
      if (/aler[oó]n|wing/.test(low) || density !== "limpio") {
        sponsors.push({
          slot: "wing",
          brand: "liveryhaus",
          contrastVariant: bgContrast,
          scale: 0.88,
          mirrorX: false,
          assetStyle: "wordmark",
        });
      }
      if (/morro|paragolpes|bumper/.test(low) || density === "lleno" || /liveryhaus/.test(low)) {
        sponsors.push({
          slot: "bumper",
          brand: "liveryhaus",
          contrastVariant: bgContrast,
          scale: 0.85,
          mirrorX: false,
          assetStyle: "wordmark",
        });
      }
    }
    // Hood crest for equipo/lleno
    if (density !== "limpio") {
      sponsors.push({
        slot: "hood",
        brand: "muntrume",
        contrastVariant: bgContrast,
        scale: 0.84,
        mirrorX: false,
        assetStyle: "crest",
      });
    }
    if (density === "lleno" || /parabrisas|windshield/.test(low)) {
      sponsors.push({
        slot: "windshield",
        brand: /liveryhaus.*parabrisas/.test(low) ? "liveryhaus" : "muntrume",
        contrastVariant: bgContrast,
        scale: 0.9,
        mirrorX: false,
        assetStyle: "visor",
      });
    }
  }

  return validateLiveryPlanJson(
    {
      carId: targetCarId,
      finish,
      scheme,
      density,
      palette: { primary, secondary, accent, text },
      stripes,
      sponsors,
      keepExistingBase: /encima|mant[eé]n\s+base|conservar\s+base/.test(low),
      strictBrandMode: true,
      exclusions: { noGenericLogos, noNumbers, noMirrorText: true },
      migration,
    },
    targetCarId,
  );
}

export function makeDarkerVariantPlan(plan: LiveryPlanJSON): LiveryPlanJSON {
  const darkenHex = (hex: string, factor = 0.62): string => {
    const c = hex.replace("#", "");
    if (c.length !== 6) return "#080d12";
    const r = Math.max(6, Math.round(parseInt(c.slice(0, 2), 16) * factor));
    const g = Math.max(9, Math.round(parseInt(c.slice(2, 4), 16) * factor));
    const b = Math.max(12, Math.round(parseInt(c.slice(4, 6), 16) * factor));
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  };
  const nextPrimary = darkenHex(plan.palette.primary, 0.55);
  return {
    ...plan,
    finish: plan.finish === "gloss" ? "satin" : "matte",
    palette: {
      ...plan.palette,
      primary: nextPrimary,
      secondary: darkenHex(plan.palette.secondary, 0.65),
      text: "#f8fafc",
    },
    sponsors: plan.sponsors.map((s) => ({ ...s, contrastVariant: "dark-bg", mirrorX: false })),
  };
}

const DEFAULT_BUILTIN_CATALOG: LiveryCatalogEntry[] = [
  { id: "mmt-wordmark-light", name: "MUNTRUME Wordmark Blanco", file: "muntrume-racing-wordmark-light.svg", url: "/assets/brand/muntrume-racing-wordmark-light.svg", brand: "muntrume", contrast: "dark-bg", format: "svg", width: 1200, height: 220, proportion: "wide-banner" },
  { id: "mmt-wordmark-dark", name: "MUNTRUME Wordmark Oscuro", file: "muntrume-racing-wordmark-dark.svg", url: "/assets/brand/muntrume-racing-wordmark-dark.svg", brand: "muntrume", contrast: "light-bg", format: "svg", width: 1200, height: 220, proportion: "wide-banner" },
  { id: "mmt-escudo-color", name: "Escudo MMT Color", file: "muntrume-escudo-color.png", url: "/assets/brand/muntrume-escudo-color.png", brand: "muntrume", contrast: "neutral", format: "png", width: 1024, height: 1024, proportion: "square-icon" },
  { id: "mmt-visor-light", name: "Parabrisas MUNTRUME Claro", file: "muntrume-visor-strip-light.svg", url: "/assets/brand/muntrume-visor-strip-light.svg", brand: "muntrume", contrast: "dark-bg", format: "svg", width: 1600, height: 220, proportion: "wide-banner" },
  { id: "lh-white-coral", name: "liveryhaus cuts and lines white and coral", file: "1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg", url: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg", brand: "liveryhaus", contrast: "dark-bg", format: "svg", width: 7111, height: 935, proportion: "wide-banner" },
  { id: "lh-ink-coral", name: "liveryhaus cuts and lines ink and coral", file: "1-wordmark/liveryhaus-cuts-and-lines-ink-and-coral.svg", url: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-ink-and-coral.svg", brand: "liveryhaus", contrast: "light-bg", format: "svg", width: 7111, height: 935, proportion: "wide-banner" },
  { id: "lh-windshield", name: "liveryhaus windshield strip white", file: "7-windshield-strip/liveryhaus-windshield-strip-white.svg", url: "/assets/sponsors/liveryhaus/7-windshield-strip/liveryhaus-windshield-strip-white.svg", brand: "liveryhaus", contrast: "dark-bg", format: "svg", width: 4000, height: 420, proportion: "wide-banner" },
];

function pickCatalogAsset(
  sp: LiverySponsorPlanItem,
  bgLum01: number,
  catalog: LiveryCatalogEntry[],
): LiveryCatalogEntry {
  const pool = catalog.length > 0 ? catalog : DEFAULT_BUILTIN_CATALOG;
  const targetContrast = sp.contrastVariant === "auto" ? (bgLum01 < 0.45 ? "dark-bg" : "light-bg") : sp.contrastVariant;

  if (sp.brand === "liveryhaus") {
    const lhPool = pool.filter((a) => a.brand === "liveryhaus");
    const rec = recommendLiveryhausVariant(lhPool.length > 0 ? lhPool : DEFAULT_BUILTIN_CATALOG.filter((a) => a.brand === "liveryhaus"), bgLum01);
    return rec.best || DEFAULT_BUILTIN_CATALOG[4];
  }

  const mmtPool = pool.filter((a) => a.brand === "muntrume");
  const list = mmtPool.length > 0 ? mmtPool : DEFAULT_BUILTIN_CATALOG.filter((a) => a.brand === "muntrume");
  if (sp.assetStyle === "crest") {
    return list.find((a) => a.file.includes("escudo")) || list[0];
  }
  if (sp.assetStyle === "visor") {
    return list.find((a) => a.file.includes("visor")) || list[0];
  }
  return (
    list.find((a) => a.file.includes("wordmark") && a.contrast === targetContrast) ||
    list.find((a) => a.contrast === targetContrast) ||
    list[0]
  );
}

/**
 * Compiles a validated LiveryPlanJSON into editable StudioLayer[] placed deterministically
 * via placeSponsorSafely against the target car's UV zones manifest.
 */
export function compileLiveryPlanToLayers(
  rawPlan: LiveryPlanJSON | unknown,
  zones: CarUvZonesManifest,
  catalog: LiveryCatalogEntry[] = DEFAULT_BUILTIN_CATALOG,
): CompiledLiveryResult {
  const plan = validateLiveryPlanJson(rawPlan, zones.carId);
  const bgLum = hexLuminance01(plan.palette.primary);
  const layers: StudioLayer[] = [];

  if (!plan.keepExistingBase) {
    layers.push({
      id: `ai-base-${plan.carId}`,
      name: `Base ${plan.finish} (${plan.palette.primary})`,
      kind: "base",
      slot: null,
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      generatedByAi: true,
      fillColor: plan.palette.primary,
      sourceTag: "ai",
    });
  }

  plan.stripes.forEach((st, idx) => {
    layers.push({
      id: `ai-stripe-${idx + 1}`,
      name: `Franja ${st.type}`,
      kind: "stripe",
      slot: null,
      blendMode: "source-over",
      opacity: 0.95,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: st.angle, mirrorX: false },
      visible: true,
      locked: false,
      generatedByAi: true,
      stripeConfig: {
        type: st.type,
        angle: st.angle,
        thickness: st.thickness,
        position: st.position,
        color: st.color,
        secondaryColor: plan.palette.accent,
      },
      sourceTag: "ai",
    });
  });

  // Deduplicate sponsors per slot (never stack duplicates in same slot)
  const seenSlots = new Set<UvSlotName>();
  for (const sp of plan.sponsors) {
    if (seenSlots.has(sp.slot)) continue;
    seenSlots.add(sp.slot);

    const asset = pickCatalogAsset(sp, bgLum, catalog);
    const placement = placeSponsorSafely(
      zones,
      sp.slot,
      {
        id: asset.id,
        name: asset.name,
        file: asset.file,
        width: asset.width,
        height: asset.height,
        proportion: asset.proportion,
        requestedScale: sp.scale,
        requestedMirrorX: false,
      },
      bgLum,
    );

    const slotRect = zones.slots[sp.slot];
    layers.push({
      id: `ai-sp-${sp.slot}-${asset.id}`,
      name: asset.name,
      kind: "sponsor",
      slot: sp.slot,
      blendMode: "source-over",
      opacity: 1,
      transform: {
        x: Number((placement.cx - (slotRect.x + slotRect.w / 2)).toFixed(4)),
        y: Number((placement.cy - (slotRect.y + slotRect.h / 2)).toFixed(4)),
        scaleX: placement.scale,
        scaleY: placement.scale,
        rotation: 0,
        mirrorX: placement.mirrorX,
      },
      visible: true,
      locked: false,
      generatedByAi: true,
      src: asset.url,
      assetWidth: asset.width,
      assetHeight: asset.height,
      assetFile: asset.file,
      sourceTag: sp.brand === "liveryhaus" ? "liveryhaus" : "mmt",
    });
  }

  const freeNumberPlates = (zones.numberPlates || []).map((np) => np.label || np.id);
  const sponsorCount = layers.filter((l) => l.kind === "sponsor").length;
  const stripeCount = layers.filter((l) => l.kind === "stripe").length;
  const summary = `${zones.displayName}: ${layers.length} capas (${stripeCount} franja, ${sponsorCount} sponsors sin espejar) · dorsales libres: ${freeNumberPlates.join(", ") || "sim-stamped"}.`;

  return { plan, layers, freeNumberPlates, summary };
}

/**
 * Migrates an existing layer stack cleanly from one car to another (e.g. mclaren_570s_gt4 -> porsche_911_cup_992_2),
 * preserving palette/finish, MUNTRUME on doors and Liveryhaus on clear zones via placeSponsorSafely.
 */
export function migrateLayersToCar(
  layers: StudioLayer[],
  fromCarId: string,
  toCarId: string,
  targetZones: CarUvZonesManifest,
  bgLuminance = 0.15,
): MigrationResult {
  const fromCar = getStudioCarById(fromCarId);
  const toCar = getStudioCarById(toCarId);
  let relocatedCount = 0;
  const needsReview: string[] = [];

  const migrated: StudioLayer[] = layers.map((layer) => {
    // Base & stripe layers preserve palette/finish directly
    if (layer.kind === "base" || layer.kind === "stripe") {
      return { ...layer };
    }
    // Dynamic number-plate check (e.g. Porsche Cup 992.2)
    if (layer.kind === "number" && targetZones.hasDynamicSimNumberPlates) {
      needsReview.push(`${layer.name} (dorsal ocultado: ${toCar.displayName} usa placas dinámicas)`);
      return { ...layer, visible: false };
    }

    const uvSlot = mapStudioSlotToUvSlot(layer.slot);
    const placement = placeSponsorSafely(
      targetZones,
      uvSlot,
      {
        id: layer.id,
        name: layer.name,
        file: layer.assetFile || layer.name,
        width: layer.assetWidth || 1024,
        height: layer.assetHeight || 256,
        isWordmark: isWordmarkOrTextMeta({ name: layer.name, file: layer.assetFile }),
        requestedScale: Math.min(1, layer.transform.scaleX || 0.9),
        requestedMirrorX: layer.transform.mirrorX,
      },
      bgLuminance,
    );

    const slotRect = targetZones.slots[uvSlot];
    relocatedCount++;
    if (placement.trafficLight !== "green") {
      needsReview.push(`${layer.name} en ${uvSlot} (${placement.warnings[0] || "revisar encaje"})`);
    }

    return {
      ...layer,
      slot: uvSlot,
      transform: {
        ...layer.transform,
        x: Number((placement.cx - (slotRect.x + slotRect.w / 2)).toFixed(4)),
        y: Number((placement.cy - (slotRect.y + slotRect.h / 2)).toFixed(4)),
        scaleX: placement.scale,
        scaleY: placement.scale,
        mirrorX: placement.mirrorX,
      },
    };
  });

  const reviewNote = needsReview.length > 0 ? ` · revisión manual: ${needsReview.join("; ")}` : " · 0 solapes.";
  const summary = `Migrado ${fromCar.displayName} -> ${toCar.displayName}: ${relocatedCount} capa(s) reubicadas${reviewNote}`;

  return {
    fromCarId: fromCar.carId,
    toCarId: toCar.carId,
    layers: migrated,
    relocatedCount,
    needsReview,
    summary,
  };
}

/**
 * 3 canonical reference prompts & expected plans (GT Endurance, Retro/Clásico, Minimalista).
 */
export const EXAMPLE_LIVERY_PROMPTS = [
  {
    label: "GT Endurance",
    prompt: "Estilo endurance verde esmeralda mate con franjas blancas, MUNTRUME en puertas y liveryhaus en alerón y morro sin tapar dorsales",
    carId: "ferrari_296_gt3",
  },
  {
    label: "Retro / Clásico",
    prompt: "Estilo retro clásico azul gulf brillo con franjas naranjas, MUNTRUME en puertas y liveryhaus en alerón",
    carId: "porsche_911_cup_992_2",
  },
  {
    label: "Minimalista",
    prompt: "Estilo minimalista negro carbono satinado limpio, solo MUNTRUME en puertas sin logos genéricos y sin dorsales",
    carId: "mclaren_720s_gt3_evo",
  },
] as const;
