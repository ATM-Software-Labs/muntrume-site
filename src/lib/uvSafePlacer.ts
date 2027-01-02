/**
 * Muntrume Motorsport · Deterministic UV-Safe Sponsor Placer & Hybrid Zone Loader.
 *
 * - Loads guaranteed visible zones from `/assets/uv-zones/<carId>.json` with automatic fallback
 *   to local IndexedDB overrides and class-level presets (Cup -> porsche_911_cup_992_2,
 *   GT4 -> mclaren_570s_gt4, GT3 -> ferrari_296_gt3).
 * - Respects internal safeMargin = 0.15 and lockAspectRatio = true.
 * - Detects collisions against numberPlates and seams, shifting vertically into the clearest
 *   upper/lower band within the slot and applying minimal scaling until overlap === 0.
 * - Enforces mirrorX = false by default on any wordmark / wide-banner text (MUNTRUME, liveryhaus).
 * - Recommends Liveryhaus contrast variants based on average slot luminance (0..1).
 * - Audits layers before Trading Paints PNG/TGA export and offers 1-click Auto-corregir y exportar.
 */
import {
  getFallbackCarIdForClass,
  getStudioCarById,
  type StudioCarEntry,
} from "../studio/carsCatalog";

export type UvSlotName = "hood" | "side_l" | "side_r" | "wing" | "bumper" | "windshield";

export interface NormRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NumberPlateRect extends NormRect {
  id: string;
  label: string;
}

export interface SeamRect extends NormRect {
  id: string;
}

export interface AnchorPreset {
  slot: UvSlotName | "sides_lr";
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  safeMargin: number;
  mirrorX: boolean;
  calibrated: boolean;
}

export interface CarUvZonesManifest {
  carId: string;
  displayName: string;
  class: string;
  resolution: 2048 | 4096;
  source: "extracted" | "hybrid" | "class-fallback";
  anchorStatus?: "calibrated" | "class-fallback";
  hasDynamicSimNumberPlates: boolean;
  needsUvCalibration?: boolean;
  safeMargin: number;
  slots: Record<UvSlotName, NormRect>;
  bgLuminance?: Record<UvSlotName, number>;
  numberPlates: NumberPlateRect[];
  seams: SeamRect[];
  occupiedMasks?: {
    numberPlates: NumberPlateRect[];
    seams: SeamRect[];
    airIntakes: NormRect[];
  };
  anchorPresets?: Record<
    "muntrume_wordmark" | "muntrume_escudo" | "liveryhaus_banner" | "series_badge" | "manufacturer_logo",
    AnchorPreset
  >;
  templateGroups?: {
    wireframes: number;
    uvGuides: number;
    baseLayers: number;
    referenceSkins: number;
  };
  availableAssets: {
    uvGuide: boolean;
    decal: boolean;
    shell: boolean;
    logos: boolean;
    template?: boolean;
    numberPlates?: boolean;
    referenceSkins?: boolean;
  };
  mapCompleteness?: {
    found: number;
    total: number;
    missing: string[];
  };
}

export interface SponsorAssetMeta {
  id: string;
  name: string;
  file?: string;
  width: number;
  height: number;
  proportion?: "wide-banner" | "wordmark" | "square-icon" | "tall" | string;
  isWordmark?: boolean;
  requestedScale?: number;
  requestedMirrorX?: boolean;
}

export interface SafePlacementResult {
  slot: UvSlotName;
  rect: NormRect;
  cx: number;
  cy: number;
  scale: number;
  lockAspectRatio: true;
  mirrorX: boolean;
  mirrorBlockedReason: string | null;
  safeMargin: number;
  shifted: boolean;
  scaledDown: boolean;
  recommendedContrast: "dark-bg" | "light-bg";
  trafficLight: "green" | "amber" | "red";
  warnings: string[];
}

export interface LiveryhausVariantCandidate {
  id: string;
  name: string;
  file: string;
  contrast?: string;
  format?: string;
}

export interface ExportAuditLayer {
  id: string;
  name: string;
  kind: "base" | "stripe" | "sponsor" | "number" | "decal" | "overlay";
  slot?: UvSlotName | "sides_lr" | "rear_wing" | "bumpers" | null;
  rect?: NormRect;
  visible: boolean;
  mirrorX?: boolean;
  isWordmark?: boolean;
}

export interface ExportAuditReport {
  ok: boolean;
  groups: {
    base: ExportAuditLayer[];
    sponsors: ExportAuditLayer[];
    numbers: ExportAuditLayer[];
  };
  issues: Array<{
    layerId: string;
    code: "OVERLAPS_NUMBER" | "CROSSES_SEAM" | "OUTSIDE_SAFE_ZONE" | "DUPLICATE_DYNAMIC_NUMBER" | "MIRRORED_WORDMARK";
    severity: "error" | "warning";
    message: string;
  }>;
  summary: string;
}

const DEFAULT_FALLBACK_SLOTS: Record<UvSlotName, NormRect> = {
  hood: { x: 0.30, y: 0.26, w: 0.40, h: 0.18 },
  side_l: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
  side_r: { x: 0.71, y: 0.41, w: 0.24, h: 0.22 },
  wing: { x: 0.24, y: 0.83, w: 0.52, h: 0.11 },
  bumper: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
  windshield: { x: 0.24, y: 0.15, w: 0.52, h: 0.09 },
};

const DEFAULT_FALLBACK_PLATES: NumberPlateRect[] = [
  { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
  { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
  { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.27, w: 0.12, h: 0.08 },
];

const DEFAULT_FALLBACK_SEAMS: SeamRect[] = [
  { id: "seam-top", x: 0, y: 0, w: 1, h: 0.012 },
  { id: "seam-bottom", x: 0, y: 0.988, w: 1, h: 0.012 },
];

const zonesCache = new Map<string, CarUvZonesManifest>();
let uvIndexMapPromise: Promise<Map<string, string> | null> | null = null;

function compactUvLookupKey(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/^custom_/, "")
    .replace(/[^a-z0-9]/g, "");
}

async function getUvZonesIndexMap(fetchImpl: typeof fetch): Promise<Map<string, string> | null> {
  if (fetchImpl !== fetch) return null;
  if (!uvIndexMapPromise) {
    uvIndexMapPromise = (async () => {
      try {
        const res = await fetchImpl("/assets/uv-zones/index.json", { cache: "no-cache" });
        if (!res.ok) return null;
        const json = (await res.json()) as { cars?: Array<{ carId?: string; url?: string }> };
        if (!Array.isArray(json?.cars) || !json.cars.length) return null;
        const map = new Map<string, string>();
        for (const item of json.cars) {
          if (!item?.carId || !item?.url) continue;
          map.set(item.carId, item.url);
          const ck = compactUvLookupKey(item.carId);
          if (ck && !map.has(ck)) map.set(ck, item.url);
        }
        return map;
      } catch {
        return null;
      }
    })();
  }
  return uvIndexMapPromise;
}

export function buildFallbackCarUvZones(carOrId: string | StudioCarEntry): CarUvZonesManifest {
  const car = typeof carOrId === "string" ? getStudioCarById(carOrId) : carOrId;
  return {
    carId: car.carId,
    displayName: car.displayName,
    class: car.class,
    resolution: car.defaultResolution,
    source: "class-fallback",
    hasDynamicSimNumberPlates: car.hasDynamicSimNumberPlates,
    needsUvCalibration: Boolean(car.needsUvCalibration),
    safeMargin: car.defaultSafeMargin || 0.15,
    slots: { ...DEFAULT_FALLBACK_SLOTS },
    numberPlates: DEFAULT_FALLBACK_PLATES.map((p) => ({ ...p })),
    seams: DEFAULT_FALLBACK_SEAMS.map((s) => ({ ...s })),
    availableAssets: { uvGuide: false, decal: false, shell: false, logos: false },
    mapCompleteness: { found: 0, total: 6, missing: ["uvGuide", "decal", "shell", "logos", "template", "numberPlates"] },
  };
}

/**
 * Hybrid zone loader:
 * 1. Applies local IndexedDB asset availability hints (when user loaded iRacing-Skins-Plantillas).
 * 2. Resolves verified URL from `/assets/uv-zones/index.json` (zero 404 console errors across all 176 cars),
 *    falling back to class-preset JSON, then built-in preset.
 */
export async function loadCarUvZones(
  carId: string,
  localIdbAssets?: Partial<CarUvZonesManifest["availableAssets"]>,
  fetchImpl: typeof fetch = fetch,
): Promise<CarUvZonesManifest> {
  const car = getStudioCarById(carId);
  const cached = zonesCache.get(car.carId);
  if (cached) {
    return localIdbAssets
      ? { ...cached, availableAssets: { ...cached.availableAssets, ...localIdbAssets } }
      : cached;
  }

  const indexMap = await getUvZonesIndexMap(fetchImpl);

  const tryFetchJson = async (id: string): Promise<CarUvZonesManifest | null> => {
    try {
      let url = `/assets/uv-zones/${encodeURIComponent(id)}.json`;
      if (indexMap) {
        const resolved = indexMap.get(id) || indexMap.get(compactUvLookupKey(id));
        if (!resolved) return null;
        url = resolved;
      }
      const res = await fetchImpl(url, { cache: "no-cache" });
      if (!res.ok) return null;
      const json = (await res.json()) as CarUvZonesManifest;
      if (json && json.slots && json.slots.hood) return json;
    } catch {
      /* continue to fallback */
    }
    return null;
  };

  let manifest = await tryFetchJson(car.carId);
  if (!manifest) {
    const fallbackId = getFallbackCarIdForClass(car.class);
    const classJson = await tryFetchJson(fallbackId);
    if (classJson) {
      manifest = {
        ...classJson,
        carId: car.carId,
        displayName: car.displayName,
        class: car.class,
        source: "class-fallback",
        hasDynamicSimNumberPlates: car.hasDynamicSimNumberPlates,
        needsUvCalibration: Boolean(car.needsUvCalibration),
      };
    }
  }
  if (!manifest) {
    manifest = buildFallbackCarUvZones(car);
  }

  zonesCache.set(car.carId, manifest);
  return localIdbAssets
    ? { ...manifest, availableAssets: { ...manifest.availableAssets, ...localIdbAssets } }
    : manifest;
}

export function rectsIntersect(a: NormRect, b: NormRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function isWordmarkOrTextMeta(assetMeta: Pick<SponsorAssetMeta, "name" | "file" | "proportion" | "isWordmark">): boolean {
  if (assetMeta.isWordmark === true) return true;
  if (assetMeta.proportion === "wide-banner" || assetMeta.proportion === "wordmark") return true;
  const hay = `${assetMeta.name || ""} ${assetMeta.file || ""}`.toLowerCase();
  if (/(sun-logo|4-icon|escudo-color|escudo-mono|escudo-vector)/.test(hay)) return false;
  return /(muntrume|muntru\.me|liveryhaus|wordmark|web-address|discord-address|windshield|visor|domain|imsa|motorsport|atm|etoro)/.test(hay);
}

/**
 * Normalizes luminance to 0..1 (accepts either 0..1 or 0..255) and maps to contrast mode:
 * - < 0.45 -> dark surface -> "dark-bg" (white / cream / coral)
 * - >= 0.45 -> light surface -> "light-bg" (ink / ocean blue)
 */
export function normalizeLuminance01(bgLuminance: number): number {
  if (!Number.isFinite(bgLuminance)) return 0.15;
  return bgLuminance > 1 ? Math.max(0, Math.min(1, bgLuminance / 255)) : Math.max(0, Math.min(1, bgLuminance));
}

export function recommendLiveryhausVariant<T extends LiveryhausVariantCandidate>(
  variants: T[],
  bgLuminance: number,
): { mode: "dark-bg" | "light-bg"; recommended: T[]; best: T | null } {
  const lum01 = normalizeLuminance01(bgLuminance);
  const mode: "dark-bg" | "light-bg" = lum01 < 0.45 ? "dark-bg" : "light-bg";

  const scoreVariant = (v: T): number => {
    const f = `${v.name} ${v.file}`.toLowerCase();
    let score = 0;
    if (v.format === "svg" || f.endsWith(".svg")) score += 5;
    if (mode === "dark-bg") {
      if (f.includes("white-and-coral") || f.includes("white and coral")) score += 40;
      else if (f.includes("cream-and-coral") || f.includes("cream and coral")) score += 35;
      else if (f.includes("white") || f.includes("cream")) score += 28;
      if (f.includes("ink") || f.includes("ocean-blue") || f.includes("ocean blue")) score -= 30;
    } else {
      if (f.includes("ink-and-coral") || f.includes("ink and coral")) score += 40;
      else if (f.includes("ink")) score += 34;
      else if (f.includes("ocean-blue") || f.includes("ocean blue")) {
        // Brand rule: never coral on ocean-blue background; ocean-blue logo is valid on light background
        score += f.includes("coral") ? 20 : 28;
      }
      if (f.includes("white") || f.includes("cream")) score -= 30;
    }
    return score;
  };

  const sorted = [...variants].sort((a, b) => scoreVariant(b) - scoreVariant(a));
  return { mode, recommended: sorted, best: sorted[0] || null };
}

/**
 * Deterministic safe-placement solver:
 * - Enforces safeMargin = 0.15 inside the slot rectangle and lockAspectRatio = true.
 * - Detects collisions against numberPlates and seams.
 * - Shifts vertically to the clearest upper/lower band inside the same slot and scales minimally to eliminate overlap.
 * - Forces mirrorX = false on wordmarks / wide-banners to prevent unreadable mirrored text.
 */
export function placeSponsorSafely(
  zones: CarUvZonesManifest,
  slot: UvSlotName,
  assetMeta: SponsorAssetMeta,
  bgLuminance = 0.15,
): SafePlacementResult {
  const safeMargin = zones.safeMargin > 0 ? zones.safeMargin : 0.15;
  const slotRect = zones.slots[slot] || DEFAULT_FALLBACK_SLOTS[slot] || DEFAULT_FALLBACK_SLOTS.side_l;

  const safeBox: NormRect = {
    x: slotRect.x + slotRect.w * safeMargin,
    y: slotRect.y + slotRect.h * safeMargin,
    w: slotRect.w * (1 - safeMargin * 2),
    h: slotRect.h * (1 - safeMargin * 2),
  };

  const aspect =
    assetMeta.width > 0 && assetMeta.height > 0 ? assetMeta.width / assetMeta.height : 4;
  const reqScale = Math.max(0.2, Math.min(1.0, assetMeta.requestedScale ?? 0.92));

  const fitInsideBand = (band: NormRect, scaleFactor: number): NormRect => {
    const bandRatio = band.w / band.h;
    let w: number;
    let h: number;
    if (aspect >= bandRatio) {
      w = band.w * scaleFactor;
      h = w / aspect;
    } else {
      h = band.h * scaleFactor;
      w = h * aspect;
    }
    return {
      x: Number((band.x + (band.w - w) / 2).toFixed(4)),
      y: Number((band.y + (band.h - h) / 2).toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
    };
  };

  const obstacles: NormRect[] = [...(zones.numberPlates || []), ...(zones.seams || [])];
  const initialRect = fitInsideBand(safeBox, reqScale);
  const initialCollides = obstacles.some((ob) => rectsIntersect(initialRect, ob));

  let chosenRect = initialRect;
  let shifted = false;
  let scaledDown = false;
  let finalScale = reqScale;
  const warnings: string[] = [];

  if (initialCollides) {
    const pad = 0.004;
    const blocking = obstacles.filter((ob) => rectsIntersect(safeBox, ob));
    let blockTop = 1;
    let blockBottom = 0;
    for (const ob of blocking) {
      if (ob.y < blockTop) blockTop = ob.y;
      if (ob.y + ob.h > blockBottom) blockBottom = ob.y + ob.h;
    }

    const bands: NormRect[] = [];
    // Lower band inside slot (preferred on GT doors & hoods below number plate)
    if (safeBox.y + safeBox.h - (blockBottom + pad) > 0.014) {
      bands.push({
        x: safeBox.x,
        y: blockBottom + pad,
        w: safeBox.w,
        h: safeBox.y + safeBox.h - (blockBottom + pad),
      });
    }
    // Upper band inside slot
    if (blockTop - pad - safeBox.y > 0.014) {
      bands.push({
        x: safeBox.x,
        y: safeBox.y,
        w: safeBox.w,
        h: blockTop - pad - safeBox.y,
      });
    }
    if (bands.length === 0) bands.push(safeBox);

    let bestCandidate: { rect: NormRect; area: number; scale: number; clear: boolean } | null = null;
    for (const band of bands) {
      // Try highest scale down to 0.35 in clean steps until collision-free
      for (const s of [reqScale, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.35]) {
        const cand = fitInsideBand(band, s);
        const clear = !obstacles.some((ob) => rectsIntersect(cand, ob));
        const area = cand.w * cand.h;
        if (!bestCandidate || (clear && !bestCandidate.clear) || (clear === bestCandidate.clear && area > bestCandidate.area)) {
          bestCandidate = { rect: cand, area, scale: s, clear };
        }
        if (clear) break;
      }
    }

    if (bestCandidate) {
      chosenRect = bestCandidate.rect;
      shifted = Math.abs(chosenRect.y - initialRect.y) > 0.002;
      scaledDown = chosenRect.w < initialRect.w - 0.001 || chosenRect.h < initialRect.h - 0.001;
      finalScale = Number((chosenRect.w / Math.max(0.0001, fitInsideBand(safeBox, 1).w)).toFixed(2));
      if (!bestCandidate.clear) {
        warnings.push("Slot muy ajustado: revisa manualmente el encaje respecto al dorsal.");
      }
    }
  }

  const wordmark = isWordmarkOrTextMeta(assetMeta);
  const mirrorX = wordmark ? false : Boolean(assetMeta.requestedMirrorX);
  const mirrorBlockedReason =
    wordmark && assetMeta.requestedMirrorX
      ? "mirrorX bloqueado en wordmark/texto para evitar lectura invertida."
      : null;
  if (mirrorBlockedReason) warnings.push(mirrorBlockedReason);

  const stillCollides = obstacles.some((ob) => rectsIntersect(chosenRect, ob));
  const outsideSafe =
    chosenRect.x < safeBox.x - 0.002 ||
    chosenRect.y < safeBox.y - 0.002 ||
    chosenRect.x + chosenRect.w > safeBox.x + safeBox.w + 0.002 ||
    chosenRect.y + chosenRect.h > safeBox.y + safeBox.h + 0.002;

  const trafficLight: "green" | "amber" | "red" = stillCollides
    ? "red"
    : outsideSafe
      ? "amber"
      : "green";

  const lum01 = normalizeLuminance01(bgLuminance);
  const recommendedContrast: "dark-bg" | "light-bg" = lum01 < 0.45 ? "dark-bg" : "light-bg";

  return {
    slot,
    rect: chosenRect,
    cx: Number((chosenRect.x + chosenRect.w / 2).toFixed(4)),
    cy: Number((chosenRect.y + chosenRect.h / 2).toFixed(4)),
    scale: finalScale,
    lockAspectRatio: true,
    mirrorX,
    mirrorBlockedReason,
    safeMargin,
    shifted,
    scaledDown,
    recommendedContrast,
    trafficLight,
    warnings,
  };
}

export function mapStudioSlotToUvSlot(slot: string | null | undefined): UvSlotName {
  if (slot === "hood") return "hood";
  if (slot === "side_l" || slot === "left_side" || slot === "sides_lr") return "side_l";
  if (slot === "side_r" || slot === "right_side") return "side_r";
  if (slot === "wing" || slot === "rear_wing") return "wing";
  if (slot === "bumper" || slot === "bumpers") return "bumper";
  if (slot === "windshield") return "windshield";
  return "side_l";
}

/**
 * Separates base, sponsors and numbers layers and validates Trading Paints safety before PNG/TGA flattening.
 */
export function auditLayersBeforeExport(
  layers: ExportAuditLayer[],
  zones: CarUvZonesManifest,
): ExportAuditReport {
  const visible = layers.filter((l) => l.visible);
  const groups = {
    base: visible.filter((l) => l.kind === "base" || l.kind === "stripe"),
    sponsors: visible.filter((l) => l.kind === "sponsor" || l.kind === "decal" || l.kind === "overlay"),
    numbers: visible.filter((l) => l.kind === "number"),
  };

  const issues: ExportAuditReport["issues"] = [];

  if (zones.hasDynamicSimNumberPlates && groups.numbers.length > 0) {
    for (const numLayer of groups.numbers) {
      issues.push({
        layerId: numLayer.id,
        code: "DUPLICATE_DYNAMIC_NUMBER",
        severity: "warning",
        message: `${zones.displayName} usa dorsales dinámicos en iRacing: oculta "${numLayer.name}" antes de exportar a Trading Paints.`,
      });
    }
  }

  for (const layer of groups.sponsors) {
    if (layer.mirrorX && layer.isWordmark) {
      issues.push({
        layerId: layer.id,
        code: "MIRRORED_WORDMARK",
        severity: "error",
        message: `"${layer.name}" es un wordmark espejado en X (texto ilegible).`,
      });
    }
    if (!layer.rect) continue;
    const uvSlot = mapStudioSlotToUvSlot(layer.slot);
    const slotRect = zones.slots[uvSlot] || DEFAULT_FALLBACK_SLOTS[uvSlot];
    const safeM = zones.safeMargin || 0.15;
    const safeBox: NormRect = {
      x: slotRect.x + slotRect.w * safeM,
      y: slotRect.y + slotRect.h * safeM,
      w: slotRect.w * (1 - safeM * 2),
      h: slotRect.h * (1 - safeM * 2),
    };

    if (zones.numberPlates.some((np) => rectsIntersect(layer.rect!, np))) {
      issues.push({
        layerId: layer.id,
        code: "OVERLAPS_NUMBER",
        severity: "error",
        message: `"${layer.name}" solapa zona de dorsal en ${uvSlot}.`,
      });
    } else if (zones.seams.some((sm) => rectsIntersect(layer.rect!, sm))) {
      issues.push({
        layerId: layer.id,
        code: "CROSSES_SEAM",
        severity: "error",
        message: `"${layer.name}" cruza costura UV en ${uvSlot}.`,
      });
    } else if (
      layer.rect.x < safeBox.x - 0.002 ||
      layer.rect.y < safeBox.y - 0.002 ||
      layer.rect.x + layer.rect.w > safeBox.x + safeBox.w + 0.002 ||
      layer.rect.y + layer.rect.h > safeBox.y + safeBox.h + 0.002
    ) {
      issues.push({
        layerId: layer.id,
        code: "OUTSIDE_SAFE_ZONE",
        severity: "warning",
        message: `"${layer.name}" invade la safe-zone <15 % en ${uvSlot}.`,
      });
    }
  }

  const ok = issues.length === 0;
  const summary = ok
    ? `Listo para Trading Paints (${groups.base.length} base · ${groups.sponsors.length} sponsors · ${groups.numbers.length} dorsales).`
    : `${issues.length} incidencia(s) detectada(s) antes de exportar: usa Auto-corregir y exportar.`;

  return { ok, groups, issues, summary };
}
