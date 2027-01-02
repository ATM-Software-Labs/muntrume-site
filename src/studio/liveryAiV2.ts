/**
 * Muntrume Motorsport · Chatbot de Skins v2 (`LiveryPlanV2`)
 *
 * Strict JSON plan schema, production System Prompt, client validator, deterministic compiler
 * (`compileLiveryPlanV2`) with real slot luminance contrast selection (`< 0.45` light variants vs
 * `>= 0.45` dark variants), `placeSponsorSafely` UV guardrails, imported-base preservation
 * (`action: "apply_on_top"`), and official Muntrume team presets (`mmt_16`, `mmt_1`, `mmt_22`).
 */
import { getIracingCarOrCustom, type IracingDiscipline } from "./iracingCars";
import type { StudioLayer } from "./layersStore";
import { migrateLayersToCar, type LiveryCatalogEntry } from "./liveryAiCompiler";
import { DEFAULT_MMT_TEAM_PRESETS, type OfficialTeamPresetId } from "./teamPresets";
import {
  normalizeLuminance01,
  placeSponsorSafely,
  recommendLiveryhausVariant,
  type CarUvZonesManifest,
  type UvSlotName,
} from "../lib/uvSafePlacer";

export type LiveryV2Action = "apply_on_top" | "replace_generated" | "migrate_car" | "tweak_finish";
export type LiveryV2Finish = "matte" | "satin" | "gloss" | "metallic";
export type LiveryV2LayoutType = "endurance_clean" | "diagonal_aero" | "retro_stripe" | "minimal_factory";
export type LiveryV2Brand = "mmt" | "liveryhaus" | "imsa" | "car_brand";

export interface LiveryPlanV2Sponsor {
  assetId: string;
  brand: LiveryV2Brand;
  slot: UvSlotName;
  contrastMode: "auto" | "light" | "dark";
  mirrorX: false;
}

export interface LiveryPlanV2 {
  carId: string;
  targetCarId?: string;
  discipline: IracingDiscipline;
  action: LiveryV2Action;
  finish: LiveryV2Finish;
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    numberSafeBg: string;
  };
  layout: {
    type: LiveryV2LayoutType;
    angle: number;
    density: "low" | "medium" | "high";
  };
  sponsors: LiveryPlanV2Sponsor[];
  teamPreset?: OfficialTeamPresetId;
}

export interface CompiledLiveryV2Result {
  plan: LiveryPlanV2;
  layers: StudioLayer[];
  collisionStatus: "OK" | "Ajustado";
  usedZones: UvSlotName[];
  cardSummary: {
    paletteAndFinish: string;
    zonesLine: string;
    collisionLine: string;
  };
}

export const SYSTEM_PROMPT_CHATBOT_V2 = [
  "Eres el motor de diseno de Muntrume Skins Studio v2 (skins.muntru.me) para iRacing y Trading Paints.",
  "Devuelve EXCLUSIVAMENTE un objeto JSON valido conforme a LiveryPlanV2 (sin texto markdown ni bloques fuera del JSON).",
  "REGLAS ESTRICTAS ANTI-ERRORES:",
  "1. Usa un carId canonico de iracingCars.ts (ej. porsche_911_cup_992_2, ferrari_296_gt3, mclaren_720s_gt3_evo, ford_mustang_gt3, porsche_911_gt3_r).",
  "2. No inventes patrocinadores externos si no se solicitan: usa exclusivamente el Brand Kit oficial de Muntrume Motorsport (mmt) y el catalogo oficial de Liveryhaus (liveryhaus.app/muntrume).",
  "3. Nunca espejes textos ni wordmarks: mirrorX debe ser siempre false en todos los sponsors de texto.",
  "4. No propongas capas de dorsal quemadas si dynamicNumbers === true en el coche.",
  "5. Si el usuario pide pasar un diseno a otro coche (ej. 'pasa este Ferrari 296 GT3 al nuevo Porsche 911 Cup 992.2'), emite action: 'migrate_car' con targetCarId, conservando paleta, acabado y reglas de marca.",
  "6. Si el usuario pide editar encima de una skin importada conservando la base, emite action: 'apply_on_top'.",
].join("\n");

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const VALID_ACTIONS: LiveryV2Action[] = ["apply_on_top", "replace_generated", "migrate_car", "tweak_finish"];
const VALID_FINISHES: LiveryV2Finish[] = ["matte", "satin", "gloss", "metallic"];
const VALID_LAYOUTS: LiveryV2LayoutType[] = ["endurance_clean", "diagonal_aero", "retro_stripe", "minimal_factory"];
const VALID_SLOTS: UvSlotName[] = ["hood", "side_l", "side_r", "wing", "bumper", "windshield"];
const VALID_BRANDS: LiveryV2Brand[] = ["mmt", "liveryhaus", "imsa", "car_brand"];

function hexLum(hex: string): number {
  const c = hex.replace("#", "");
  if (c.length !== 6) return 0.15;
  const r = parseInt(c.slice(0, 2), 16) / 255;
  const g = parseInt(c.slice(2, 4), 16) / 255;
  const b = parseInt(c.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function validateLiveryPlanV2(raw: unknown, fallbackCarId = "ferrari_296_gt3"): LiveryPlanV2 {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const car = getIracingCarOrCustom(typeof obj.carId === "string" ? obj.carId : fallbackCarId);
  const action: LiveryV2Action = VALID_ACTIONS.includes(obj.action as LiveryV2Action)
    ? (obj.action as LiveryV2Action)
    : "replace_generated";
  const finish: LiveryV2Finish = VALID_FINISHES.includes(obj.finish as LiveryV2Finish)
    ? (obj.finish as LiveryV2Finish)
    : "matte";

  const rawPal = (obj.palette && typeof obj.palette === "object" ? obj.palette : {}) as Record<string, unknown>;
  const primary = typeof rawPal.primary === "string" && HEX_RE.test(rawPal.primary) ? rawPal.primary : "#091311";
  const secondary = typeof rawPal.secondary === "string" && HEX_RE.test(rawPal.secondary) ? rawPal.secondary : "#122922";
  const accent = typeof rawPal.accent === "string" && HEX_RE.test(rawPal.accent) ? rawPal.accent : "#10b981";
  const numberSafeBg = typeof rawPal.numberSafeBg === "string" && HEX_RE.test(rawPal.numberSafeBg) ? rawPal.numberSafeBg : "#090d12";

  const rawLay = (obj.layout && typeof obj.layout === "object" ? obj.layout : {}) as Record<string, unknown>;
  const layoutType: LiveryV2LayoutType = VALID_LAYOUTS.includes(rawLay.type as LiveryV2LayoutType)
    ? (rawLay.type as LiveryV2LayoutType)
    : "endurance_clean";
  const angle = Math.max(-60, Math.min(60, Number(rawLay.angle) || -12));
  const density =
    rawLay.density === "low" || rawLay.density === "high" ? rawLay.density : "medium";

  const rawSponsors = Array.isArray(obj.sponsors) ? obj.sponsors : [];
  const sponsors: LiveryPlanV2Sponsor[] = rawSponsors
    .filter((s) => s && typeof s === "object")
    .map((s) => {
      const rec = s as Record<string, unknown>;
      const brand: LiveryV2Brand = VALID_BRANDS.includes(rec.brand as LiveryV2Brand)
        ? (rec.brand as LiveryV2Brand)
        : "mmt";
      const slot: UvSlotName = VALID_SLOTS.includes(rec.slot as UvSlotName) ? (rec.slot as UvSlotName) : "side_l";
      const contrastMode = rec.contrastMode === "light" || rec.contrastMode === "dark" ? rec.contrastMode : "auto";
      return {
        assetId: String(rec.assetId || `${brand}-${slot}`),
        brand,
        slot,
        contrastMode,
        mirrorX: false, // Hard invariant: never mirror text/wordmarks
      };
    });

  const tp = obj.teamPreset;
  const teamPreset: OfficialTeamPresetId | undefined =
    tp === "mmt_16" || tp === "mmt_1" || tp === "mmt_22" ? tp : undefined;

  const targetCarId =
    typeof obj.targetCarId === "string" && obj.targetCarId.trim()
      ? getIracingCarOrCustom(obj.targetCarId).carId
      : undefined;

  return {
    carId: car.carId,
    targetCarId,
    discipline: car.discipline,
    action,
    finish,
    palette: { primary, secondary, accent, numberSafeBg },
    layout: { type: layoutType, angle, density },
    sponsors,
    teamPreset,
  };
}

export function parsePromptToLiveryPlanV2(prompt: string, activeCarId: string): LiveryPlanV2 {
  const raw = String(prompt || "").trim();
  const low = raw.toLowerCase();

  let action: LiveryV2Action = "replace_generated";
  let carId = getIracingCarOrCustom(activeCarId).carId;
  let targetCarId: string | undefined;

  const migMatch = raw.match(/(?:pasa|migra|adapta|copia).*?(?:al|a|hacia)\s+(?:el\s+|la\s+|nuevo\s+)?((?:porsche|ferrari|mclaren|bmw|ford|aston|corvette|mercedes|lamborghini|dallara|super\s+formula|f[oó]rmula|nascar|dirt)[^,.;]*)/i);
  if (migMatch) {
    action = "migrate_car";
    targetCarId = getIracingCarOrCustom(migMatch[1]).carId;
  } else if (/encima|conservando\s+la\s+base|sobre\s+skin\s+importada|mant[eé]n\s+la\s+base|keep\s+base/i.test(low)) {
    action = "apply_on_top";
  } else if (/solo\s+acabado|cambia\s+el\s+acabado|tweak\s+finish/i.test(low)) {
    action = "tweak_finish";
  }

  let teamPreset: OfficialTeamPresetId | undefined;
  if (/#?16\b|mustang/i.test(low) && /preset|equipo|mmt/i.test(low)) teamPreset = "mmt_16";
  else if (/#1\b/.test(low) && /porsche|preset|mmt/i.test(low)) teamPreset = "mmt_1";
  else if (/#?22\b/.test(low) && /mclaren|preset|mmt/i.test(low)) teamPreset = "mmt_22";

  const finish: LiveryV2Finish = /satin/i.test(low)
    ? "satin"
    : /met[aá]lic/i.test(low)
      ? "metallic"
      : /brill|gloss/i.test(low)
        ? "gloss"
        : "matte";

  const layoutType: LiveryV2LayoutType = /retro|cl[aá]sic|heritage/i.test(low)
    ? "retro_stripe"
    : /minimal|f[aá]brica|factory/i.test(low)
      ? "minimal_factory"
      : /diagonal|aero|sprint/i.test(low)
        ? "diagonal_aero"
        : "endurance_clean";

  let primary = "#091512";
  let secondary = "#122922";
  let accent = "#10b981";
  if (/rojo|ferrari|paul\s+ricard|corsa/i.test(low) && !/esmeralda|verde/i.test(low)) {
    primary = "#7f1d1d";
    secondary = "#111827";
    accent = "#f8fafc";
  } else if (/blanco|white/i.test(low) && !/franjas?\s+blanc/i.test(low)) {
    primary = "#f1f5f9";
    secondary = "#cbd5e1";
    accent = "#10b981";
  } else if (/azul|blue|gulf/i.test(low)) {
    primary = "#0b2545";
    secondary = "#172a45";
    accent = "#38bdf8";
  }

  const sponsors: LiveryPlanV2Sponsor[] = [
    { assetId: "mmt-wordmark", brand: "mmt", slot: "side_l", contrastMode: "auto", mirrorX: false },
    { assetId: "mmt-wordmark", brand: "mmt", slot: "side_r", contrastMode: "auto", mirrorX: false },
    { assetId: "liveryhaus-wordmark", brand: "liveryhaus", slot: "wing", contrastMode: "auto", mirrorX: false },
    { assetId: "liveryhaus-wordmark", brand: "liveryhaus", slot: "bumper", contrastMode: "auto", mirrorX: false },
  ];
  if (!/solo\s+puertas/i.test(low)) {
    sponsors.push({ assetId: "mmt-escudo", brand: "mmt", slot: "hood", contrastMode: "auto", mirrorX: false });
  }

  return validateLiveryPlanV2(
    {
      carId,
      targetCarId,
      action,
      finish,
      palette: { primary, secondary, accent, numberSafeBg: "#090d12" },
      layout: { type: layoutType, angle: layoutType === "diagonal_aero" ? -22 : -10, density: "medium" },
      sponsors,
      teamPreset,
    },
    carId,
  );
}

const FALLBACK_V2_CATALOG: LiveryCatalogEntry[] = [
  { id: "mmt-wordmark-light", name: "MUNTRUME Wordmark Blanco", file: "muntrume-racing-wordmark-light.svg", url: "/assets/brand/muntrume-racing-wordmark-light.svg", brand: "muntrume", contrast: "dark-bg", format: "svg", width: 1200, height: 220, proportion: "wide-banner" },
  { id: "mmt-wordmark-dark", name: "MUNTRUME Wordmark Oscuro", file: "muntrume-racing-wordmark-dark.svg", url: "/assets/brand/muntrume-racing-wordmark-dark.svg", brand: "muntrume", contrast: "light-bg", format: "svg", width: 1200, height: 220, proportion: "wide-banner" },
  { id: "mmt-escudo-color", name: "Escudo MMT Color", file: "muntrume-escudo-color.png", url: "/assets/brand/muntrume-escudo-color.png", brand: "muntrume", contrast: "neutral", format: "png", width: 1024, height: 1024, proportion: "square-icon" },
  { id: "lh-white-coral", name: "liveryhaus cuts and lines white and coral", file: "1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg", url: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg", brand: "liveryhaus", contrast: "dark-bg", format: "svg", width: 7111, height: 935, proportion: "wide-banner" },
  { id: "lh-ink-coral", name: "liveryhaus cuts and lines ink and coral", file: "1-wordmark/liveryhaus-cuts-and-lines-ink-and-coral.svg", url: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-ink-and-coral.svg", brand: "liveryhaus", contrast: "light-bg", format: "svg", width: 7111, height: 935, proportion: "wide-banner" },
];

/**
 * Deterministic compiler for Chatbot v2:
 * - Evaluates real slot luminance (0..1): < 0.45 -> white/cream/coral, >= 0.45 -> ink/ocean-blue.
 * - Places every sponsor via placeSponsorSafely against /assets/uv-zones/<carId>.json.
 * - Preserves existing imported_base and appends new layers ON TOP when action === "apply_on_top".
 */
export function compileLiveryPlanV2(
  rawPlan: LiveryPlanV2 | unknown,
  uvZones: CarUvZonesManifest,
  catalog: LiveryCatalogEntry[] = FALLBACK_V2_CATALOG,
  opts: { existingLayers?: StudioLayer[]; baseLuminance01?: number } = {},
): CompiledLiveryV2Result {
  const plan = validateLiveryPlanV2(rawPlan, uvZones.carId);
  const existing = opts.existingLayers || [];
  const bgLum = normalizeLuminance01(
    typeof opts.baseLuminance01 === "number" ? opts.baseLuminance01 : hexLum(plan.palette.primary),
  );
  const isDarkBg = bgLum < 0.45;
  const pool = catalog.length > 0 ? catalog : FALLBACK_V2_CATALOG;

  // Handle cross-car migration directly while keeping palette, finish & brand rules
  if (plan.action === "migrate_car" && existing.length > 0) {
    const mig = migrateLayersToCar(existing, plan.carId, plan.targetCarId || uvZones.carId, uvZones, bgLum);
    const usedZones = Array.from(
      new Set(mig.layers.filter((l) => l.slot).map((l) => l.slot as UvSlotName)),
    );
    return {
      plan,
      layers: mig.layers,
      collisionStatus: mig.needsReview.length === 0 ? "OK" : "Ajustado",
      usedZones,
      cardSummary: {
        paletteAndFinish: `${plan.palette.primary} / ${plan.palette.accent} · ${plan.finish}`,
        zonesLine: `Migrado a ${uvZones.displayName} (${mig.relocatedCount} capas)`,
        collisionLine: mig.needsReview.length === 0 ? "Colisión: OK (safe-zone >= 15 %)" : `Ajustado: ${mig.needsReview[0]}`,
      },
    };
  }

  const layers: StudioLayer[] = [];

  // Preserve imported base layers underneath when action === "apply_on_top"
  if (plan.action === "apply_on_top") {
    for (const l of existing) {
      if (l.kind === "base") layers.push({ ...l });
    }
  } else {
    const preset = plan.teamPreset ? DEFAULT_MMT_TEAM_PRESETS.find((p) => p.id === plan.teamPreset) : null;
    const baseHex = preset ? preset.palette.primary : plan.palette.primary;
    layers.push({
      id: `v2-base-${plan.carId}`,
      name: `Base ${plan.finish} (${baseHex})`,
      kind: "base",
      slot: null,
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      generatedByAi: true,
      fillColor: baseHex,
      sourceTag: "ai",
    });
  }

  if (plan.action !== "tweak_finish") {
    layers.push({
      id: `v2-layout-${plan.layout.type}`,
      name: `Layout ${plan.layout.type}`,
      kind: "stripe",
      slot: null,
      blendMode: "source-over",
      opacity: 0.92,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: plan.layout.angle, mirrorX: false },
      visible: true,
      locked: false,
      generatedByAi: true,
      stripeConfig: {
        type:
          plan.layout.type === "retro_stripe"
            ? "racing"
            : plan.layout.type === "diagonal_aero"
              ? "diagonal"
              : plan.layout.type === "minimal_factory"
                ? "minimal-band"
                : "endurance-split",
        angle: plan.layout.angle,
        thickness: plan.layout.density === "high" ? 0.11 : plan.layout.density === "low" ? 0.045 : 0.08,
        position: 0.52,
        color: plan.palette.accent,
        secondaryColor: plan.palette.secondary,
      },
      sourceTag: "ai",
    });
  }

  let anyAdjusted = false;
  const usedZones: UvSlotName[] = [];
  const seenSlots = new Set<UvSlotName>();

  for (const sp of plan.sponsors) {
    if (seenSlots.has(sp.slot)) continue;
    seenSlots.add(sp.slot);
    usedZones.push(sp.slot);

    const effectiveLum = sp.contrastMode === "light" ? 0.1 : sp.contrastMode === "dark" ? 0.9 : bgLum;
    let chosen: LiveryCatalogEntry;
    if (sp.brand === "liveryhaus") {
      const lh = pool.filter((a) => a.brand === "liveryhaus");
      chosen = recommendLiveryhausVariant(lh.length ? lh : FALLBACK_V2_CATALOG.filter((a) => a.brand === "liveryhaus"), effectiveLum).best || FALLBACK_V2_CATALOG[3];
    } else {
      const mmt = pool.filter((a) => a.brand === "muntrume");
      const targetContrast = effectiveLum < 0.45 ? "dark-bg" : "light-bg";
      chosen =
        (sp.slot === "hood" ? mmt.find((a) => a.file.includes("escudo")) : null) ||
        mmt.find((a) => a.contrast === targetContrast) ||
        mmt[0] ||
        FALLBACK_V2_CATALOG[0];
    }

    const placed = placeSponsorSafely(
      uvZones,
      sp.slot,
      {
        id: chosen.id,
        name: chosen.name,
        file: chosen.file,
        width: chosen.width,
        height: chosen.height,
        proportion: chosen.proportion,
        requestedScale: 0.9,
        requestedMirrorX: false,
      },
      effectiveLum,
    );
    if (placed.shifted || placed.scaledDown) anyAdjusted = true;

    const slotRect = uvZones.slots[sp.slot];
    layers.push({
      id: `v2-sp-${sp.slot}-${chosen.id}`,
      name: chosen.name,
      kind: "sponsor",
      slot: sp.slot,
      blendMode: "source-over",
      opacity: 1,
      transform: {
        x: Number((placed.cx - (slotRect.x + slotRect.w / 2)).toFixed(4)),
        y: Number((placed.cy - (slotRect.y + slotRect.h / 2)).toFixed(4)),
        scaleX: placed.scale,
        scaleY: placed.scale,
        rotation: 0,
        mirrorX: placed.mirrorX,
      },
      visible: true,
      locked: false,
      generatedByAi: true,
      src: chosen.url,
      assetWidth: chosen.width,
      assetHeight: chosen.height,
      assetFile: chosen.file,
      sourceTag: sp.brand === "liveryhaus" ? "liveryhaus" : "mmt",
    });
  }

  const collisionStatus: "OK" | "Ajustado" = anyAdjusted ? "Ajustado" : "OK";
  return {
    plan,
    layers,
    collisionStatus,
    usedZones,
    cardSummary: {
      paletteAndFinish: `${plan.palette.primary} / ${plan.palette.accent} · ${plan.finish} (${isDarkBg ? "fondo oscuro" : "fondo claro"})`,
      zonesLine: `Zonas: ${usedZones.join(", ") || "solo base"} · ${uvZones.displayName}`,
      collisionLine: `Estado colisión: ${collisionStatus} (safe-zone >= 15 %, mirrorX OFF)`,
    },
  };
}
