/**
 * Muntrume Motorsport · Default Auto Sponsor Placer (skins.muntru.me)
 *
 * Active by default when changing car or importing a template/skin:
 * 1. Places 1 MUNTRUME wordmark (mirrorX = false) on sides/doors respecting safe-zone >= 15% & dynamic numberPlates.
 * 2. Places 1 Liveryhaus asset (white/cream on dark bg, ink/ocean blue on light bg, mirrorX = false on wordmarks)
 *    in the top priority free slot (rear_wing or bumpers).
 * 3. Places 1 series/class badge (IMSA / GT3 / GT4 / Cup / Formula / Oval / Dirt) matching the car.
 * 4. Places the active car's manufacturer logo on its clean anchor (hood or bumpers).
 */
import {
  DEFAULT_NUMBER_ZONES,
  autoFitSponsorLayer,
  getSponsorSlotById,
} from "../lib/skins/sponsor-zip-core.mjs";
import {
  mapStudioSlotToUvSlot,
  placeSponsorSafely,
  recommendLiveryhausVariant,
  type CarUvZonesManifest,
  type UvSlotName,
} from "../lib/uvSafePlacer";
import type { StudioLayer } from "./layersStore";
import { getIracingCarOrCustom } from "./iracingCars";
import { STUDIO_BRAND_LOGOS, STUDIO_IMSA_CATALOG, STUDIO_MMT_BRAND_KIT } from "./studioMenuRegistry";

export interface AutoPlacerBrandAsset {
  id: string;
  name: string;
  file: string;
  url: string;
  width: number;
  height: number;
  proportion?: string;
  contrast: "dark-bg" | "light-bg" | "neutral";
  source: "liveryhaus" | "mmt" | "imsa" | "brand";
}

export interface AutoPlaceDefaultResult {
  carId: string;
  layers: StudioLayer[];
  placedCount: number;
  summary: string;
}

const DEFAULT_LUM = 0.18;

function resolveLuminance01(
  zones: CarUvZonesManifest,
  uvSlot: UvSlotName,
  live?: Partial<Record<UvSlotName, number>>,
): number {
  const fromLive = live?.[uvSlot];
  if (typeof fromLive === "number" && Number.isFinite(fromLive)) {
    return fromLive > 1 ? Math.max(0, Math.min(1, fromLive / 255)) : Math.max(0, Math.min(1, fromLive));
  }
  const fromManifest = zones.bgLuminance?.[uvSlot];
  if (typeof fromManifest === "number" && Number.isFinite(fromManifest)) {
    return fromManifest > 1 ? Math.max(0, Math.min(1, fromManifest / 255)) : Math.max(0, Math.min(1, fromManifest));
  }
  return DEFAULT_LUM;
}

function selectMmtSideWordmark(brandKit: AutoPlacerBrandAsset[], lum01: number): AutoPlacerBrandAsset {
  const isLight = lum01 >= 0.45;
  const preferredId = isLight ? "mmt-wordmark-dark" : "mmt-wordmark-light";
  const fromProvided = brandKit.find((b) => b.id === preferredId) || brandKit.find((b) => /muntrume/i.test(b.name));
  if (fromProvided) return fromProvided;
  const fallback = STUDIO_MMT_BRAND_KIT.find((m) => m.id === preferredId) || STUDIO_MMT_BRAND_KIT[4];
  return {
    id: fallback.id,
    name: fallback.name,
    file: fallback.file,
    url: fallback.url,
    width: fallback.width,
    height: fallback.height,
    proportion: fallback.proportion,
    contrast: fallback.contrast,
    source: "mmt",
  };
}

function selectLiveryhausForLuminance(catalog: AutoPlacerBrandAsset[], lum01: number): AutoPlacerBrandAsset {
  if (catalog.length > 0) {
    const rec = recommendLiveryhausVariant(
      catalog.map((a) => ({ id: a.id, name: a.name, file: a.file, contrast: a.contrast })),
      lum01,
    );
    const ordered = rec.recommended
      .map((r) => catalog.find((c) => c.id === r.id))
      .filter((x): x is AutoPlacerBrandAsset => Boolean(x));
    const best = ordered.find((a) => /wordmark|cuts|wide|logo/i.test(`${a.name} ${a.file}`)) || ordered[0];
    if (best) return best;
  }
  const isLight = lum01 >= 0.45;
  return {
    id: isLight ? "lh-default-ink" : "lh-default-white",
    name: isLight ? "liveryhaus ink (fondo claro)" : "liveryhaus white (fondo oscuro)",
    file: isLight ? "liveryhaus-wordmark-ink.svg" : "liveryhaus-wordmark-white.svg",
    url: isLight
      ? "/assets/sponsors/liveryhaus/01-wordmarks/liveryhaus-wordmark-ink.svg"
      : "/assets/sponsors/liveryhaus/01-wordmarks/liveryhaus-wordmark-white.svg",
    width: 3000,
    height: 394,
    proportion: "wide-banner",
    contrast: isLight ? "light-bg" : "dark-bg",
    source: "liveryhaus",
  };
}

function selectSeriesBadgeForCar(carId: string, zones: CarUvZonesManifest): AutoPlacerBrandAsset {
  const irCar = getIracingCarOrCustom(carId);
  const disc = irCar.discipline;
  const sub = String(irCar.subcategory || zones.class || "").toLowerCase();

  let targetId = "ser-imsa-emerald";
  if (disc === "formula") targetId = "ser-formula";
  else if (disc === "oval") targetId = "ser-nascar";
  else if (disc === "dirt") targetId = "ser-iracing";
  else if (sub.includes("cup")) targetId = "ser-iracing-nose";
  else if (sub.includes("gt4")) targetId = "ser-gt4";
  else if (sub.includes("gtp")) targetId = "ser-imsa-gtp";
  else if (sub.includes("lmp")) targetId = "ser-lmp2";
  else if (sub.includes("tcr")) targetId = "ser-tcr";
  else if (sub.includes("gt3")) targetId = "ser-imsa-gtd-pro";

  const found = STUDIO_IMSA_CATALOG.find((x) => x.id === targetId) || STUDIO_IMSA_CATALOG[0];
  return {
    id: found.id,
    name: found.name,
    file: found.file,
    url: found.url,
    width: found.width,
    height: found.height,
    proportion: found.proportion,
    contrast: found.contrast,
    source: "imsa",
  };
}

function selectManufacturerLogo(carId: string, displayName: string): AutoPlacerBrandAsset {
  const hay = `${carId} ${displayName}`.toLowerCase();
  const found =
    STUDIO_BRAND_LOGOS.find((b) => b.keywords.some((kw) => hay.includes(kw))) ||
    STUDIO_BRAND_LOGOS[0];
  return {
    id: found.id,
    name: found.name,
    file: found.file,
    url: found.url,
    width: 512,
    height: 256,
    proportion: "wordmark",
    contrast: found.contrast,
    source: "brand",
  };
}

function createSafeAutoLayer(
  slotId: "hood" | "sides_lr" | "rear_wing" | "bumpers" | "windshield",
  asset: AutoPlacerBrandAsset,
  zones: CarUvZonesManifest,
  lum01: number,
  roleKey: "muntrume_wordmark" | "liveryhaus_banner" | "series_badge" | "manufacturer_logo",
): StudioLayer {
  const uvSlot = mapStudioSlotToUvSlot(slotId);
  const anchor = zones.anchorPresets?.[roleKey];
  const reqScale = anchor?.scale ?? (slotId === "hood" ? 0.66 : 0.86);

  const safe = placeSponsorSafely(
    zones,
    uvSlot,
    {
      id: asset.id,
      name: asset.name,
      file: asset.file,
      width: asset.width || 1024,
      height: asset.height || 256,
      proportion: asset.proportion,
      requestedScale: reqScale,
      requestedMirrorX: false,
    },
    lum01,
  );

  const slotDef = getSponsorSlotById(slotId);
  const plates = zones.numberPlates.length > 0 ? zones.numberPlates : DEFAULT_NUMBER_ZONES;
  const fitted = autoFitSponsorLayer(
    {
      slotId: slotDef.id,
      assetWidth: asset.width || 1024,
      assetHeight: asset.height || 256,
      scale: Math.min(safe.scale, reqScale),
      scaleY: Math.min(safe.scale, reqScale),
      offsetX: anchor?.offsetX ?? 0,
      offsetY: anchor?.offsetY ?? (slotDef.defaultOffsetY || 0),
      rotationDeg: 0,
      lockRatio: true,
    },
    plates,
  );

  return {
    id: `auto-${roleKey}-${slotId}`,
    name: asset.name,
    kind: "sponsor",
    slot: slotId,
    blendMode: "source-over",
    opacity: 1,
    transform: {
      x: fitted.offsetX,
      y: fitted.offsetY,
      scaleX: fitted.scale,
      scaleY: fitted.scale,
      rotation: 0,
      mirrorX: false, // ALWAYS false on wordmarks & default placements
    },
    visible: true,
    locked: false,
    generatedByAi: true,
    src: asset.url,
    assetWidth: asset.width || 1024,
    assetHeight: asset.height || 256,
    assetFile: asset.file,
    sourceTag: asset.source,
  };
}

/**
 * Automatically populates 4 calibrated default sponsor layers when a car or template is loaded:
 * - sides_lr: MUNTRUME wordmark (no mirror, safe-zone >= 15%, clear of dynamic numberPlates)
 * - rear_wing (or bumpers fallback): Liveryhaus wordmark matched by real slot luminance
 * - windshield: Series / Class badge (IMSA / GT3 / GT4 / Cup / Formula / Oval / Dirt)
 * - hood: Active car manufacturer logo
 *
 * Preserves existing base / imported_base / parametric layout layers strictly underneath.
 */
export function autoPlaceDefaultSponsors(
  carId: string,
  uvZones: CarUvZonesManifest,
  brandKit: AutoPlacerBrandAsset[],
  liveryhausCatalog: AutoPlacerBrandAsset[],
  options: {
    existingLayers?: StudioLayer[];
    multiLayer?: boolean;
    liveLuminance?: Partial<Record<UvSlotName, number>>;
  } = {},
): AutoPlaceDefaultResult {
  const lumSides = resolveLuminance01(uvZones, "side_l", options.liveLuminance);
  const lumWing = resolveLuminance01(uvZones, "wing", options.liveLuminance);
  const lumHood = resolveLuminance01(uvZones, "hood", options.liveLuminance);
  const lumWindshield = resolveLuminance01(uvZones, "windshield", options.liveLuminance);

  const mmtSide = selectMmtSideWordmark(brandKit, lumSides);
  const lhSlot: "rear_wing" | "bumpers" = uvZones.slots.wing ? "rear_wing" : "bumpers";
  const lhAsset = selectLiveryhausForLuminance(liveryhausCatalog, lumWing);
  const seriesAsset = selectSeriesBadgeForCar(carId, uvZones);
  const brandAsset = selectManufacturerLogo(carId, uvZones.displayName);

  const autoLayers: StudioLayer[] = [
    createSafeAutoLayer("sides_lr", mmtSide, uvZones, lumSides, "muntrume_wordmark"),
    createSafeAutoLayer(lhSlot, lhAsset, uvZones, lumWing, "liveryhaus_banner"),
    createSafeAutoLayer("windshield", seriesAsset, uvZones, lumWindshield, "series_badge"),
    createSafeAutoLayer("hood", brandAsset, uvZones, lumHood, "manufacturer_logo"),
  ];

  const existing = options.existingLayers || [];
  const preservedBases = existing.filter((l) => l.kind === "base" || l.kind === "stripe");
  const usedSlots = new Set(autoLayers.map((a) => a.slot));
  const preservedSponsors = options.multiLayer
    ? existing.filter((l) => (l.kind === "sponsor" || l.kind === "decal") && !l.id.startsWith("auto-"))
    : existing.filter((l) => (l.kind === "sponsor" || l.kind === "decal") && !l.id.startsWith("auto-") && !usedSlots.has(l.slot));

  // New sponsor layers ALWAYS enter on top (higher zIndex) above bases
  const merged = [...preservedBases, ...preservedSponsors, ...autoLayers];

  return {
    carId: uvZones.carId,
    layers: merged,
    placedCount: autoLayers.length,
    summary: `Auto-colocación (${uvZones.displayName}): MUNTRUME + Liveryhaus (${lumWing >= 0.45 ? "ink" : "white"}) + ${seriesAsset.name} + ${brandAsset.name}.`,
  };
}
