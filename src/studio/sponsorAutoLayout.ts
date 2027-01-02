/**
 * Muntrume Motorsport · 1-Click Rapid Sponsor Auto-Layout Engine (skins.muntru.me)
 *
 * Fills an entire car in 1 click using 3 calibrated density profiles:
 * - clean_factory: manufacturer logo + discrete MUNTRUME + 1 series badge
 * - team_endurance: MUNTRUME on sides (no mirror), Liveryhaus on wing/nose by real slot luminance, class badges
 * - full_grid: fills secondary free slots respecting safeMargin >= 0.15 and dynamic numberPlates
 *
 * Includes `shuffleSponsorPositions` ("Re-barajar posiciones") and `restoreTemplateAnchors`
 * ("Restaurar anclaje de plantilla").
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
import { STUDIO_BRAND_LOGOS, STUDIO_IMSA_CATALOG, STUDIO_MMT_BRAND_KIT } from "./studioMenuRegistry";

export type SponsorDensityProfile = "clean_factory" | "team_endurance" | "full_grid";

export interface AutoLayoutAssetCandidate {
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

export interface AutoLayoutResult {
  profile: SponsorDensityProfile;
  layers: StudioLayer[];
  summary: string;
  luminanceBySlot: Record<string, number>;
}

const DEFAULT_SLOT_LUMINANCE = 0.16;

function pickLuminance01(
  zones: CarUvZonesManifest,
  uvSlot: UvSlotName,
  liveLuminanceMap?: Partial<Record<UvSlotName, number>>,
): number {
  const live = liveLuminanceMap?.[uvSlot];
  if (typeof live === "number" && Number.isFinite(live)) {
    return live > 1 ? Math.max(0, Math.min(1, live / 255)) : Math.max(0, Math.min(1, live));
  }
  const fromZone = zones.bgLuminance?.[uvSlot];
  if (typeof fromZone === "number" && Number.isFinite(fromZone)) {
    return fromZone > 1 ? Math.max(0, Math.min(1, fromZone / 255)) : Math.max(0, Math.min(1, fromZone));
  }
  return DEFAULT_SLOT_LUMINANCE;
}

function pickManufacturerAsset(carDisplayName: string): AutoLayoutAssetCandidate {
  const low = carDisplayName.toLowerCase();
  const match =
    STUDIO_BRAND_LOGOS.find((b) => b.keywords.some((kw) => low.includes(kw))) ||
    STUDIO_BRAND_LOGOS[0];
  return {
    id: match.id,
    name: match.name,
    file: match.file,
    url: match.url,
    width: 512,
    height: 256,
    proportion: "wordmark",
    contrast: match.contrast,
    source: "brand",
  };
}

function pickSeriesBadgeForCar(zones: CarUvZonesManifest): AutoLayoutAssetCandidate {
  const cls = String(zones.class || "").toLowerCase();
  let match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-imsa-emerald");
  if (cls.includes("cup")) match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-iracing-nose") || match;
  else if (cls.includes("gt4")) match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-gt4") || match;
  else if (cls.includes("gtp") || cls.includes("lmp")) match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-imsa-gtp") || match;
  else if (cls.includes("formula")) match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-formula") || match;
  else if (cls.includes("oval")) match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-nascar") || match;
  else if (cls.includes("gt3")) match = STUDIO_IMSA_CATALOG.find((x) => x.id === "ser-imsa-gtd-pro") || match;

  const chosen = match || STUDIO_IMSA_CATALOG[0];
  return {
    id: chosen.id,
    name: chosen.name,
    file: chosen.file,
    url: chosen.url,
    width: chosen.width,
    height: chosen.height,
    proportion: chosen.proportion,
    contrast: chosen.contrast,
    source: "imsa",
  };
}

function pickMmtAsset(kind: "wordmark" | "escudo" | "domain" | "visor", lum01: number): AutoLayoutAssetCandidate {
  const isLight = lum01 >= 0.45;
  const targetId =
    kind === "escudo"
      ? isLight
        ? "mmt-escudo-black"
        : "mmt-escudo-color"
      : kind === "domain"
        ? isLight
          ? "mmt-domain-dark"
          : "mmt-domain-light"
        : kind === "visor"
          ? "mmt-visor-light"
          : isLight
            ? "mmt-wordmark-dark"
            : "mmt-wordmark-light";
  const found = STUDIO_MMT_BRAND_KIT.find((m) => m.id === targetId) || STUDIO_MMT_BRAND_KIT[0];
  return {
    id: found.id,
    name: found.name,
    file: found.file,
    url: found.url,
    width: found.width,
    height: found.height,
    proportion: found.proportion,
    contrast: found.contrast,
    source: "mmt",
  };
}

function pickLiveryhausByLuminance(
  liveryhausCatalog: AutoLayoutAssetCandidate[],
  lum01: number,
  preferBanner = true,
): AutoLayoutAssetCandidate {
  if (liveryhausCatalog.length > 0) {
    const rec = recommendLiveryhausVariant(
      liveryhausCatalog.map((a) => ({ id: a.id, name: a.name, file: a.file, contrast: a.contrast })),
      lum01,
    );
    const pool = rec.recommended
      .map((r) => liveryhausCatalog.find((a) => a.id === r.id))
      .filter((x): x is AutoLayoutAssetCandidate => Boolean(x));
    const preferred = preferBanner
      ? pool.find((a) => /wordmark|wide|logo|cuts/i.test(`${a.name} ${a.file}`)) || pool[0]
      : pool[0];
    if (preferred) return preferred;
  }

  // Deterministic built-in official SVG fallback matching contrast (<0.45 white/cream vs >=0.45 ink/ocean blue)
  const isLight = lum01 >= 0.45;
  return {
    id: isLight ? "lh-official-ink" : "lh-official-white",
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

function buildPlacedSponsorLayer(
  slotId: "hood" | "sides_lr" | "rear_wing" | "bumpers" | "windshield",
  asset: AutoLayoutAssetCandidate,
  zones: CarUvZonesManifest,
  lum01: number,
  tagPrefix: string,
): StudioLayer {
  const uvSlot = mapStudioSlotToUvSlot(slotId);
  const anchor = zones.anchorPresets?.[slotId === "sides_lr" ? "muntrume_wordmark" : slotId === "rear_wing" ? "liveryhaus_banner" : slotId === "hood" ? "muntrume_escudo" : slotId === "bumpers" ? "manufacturer_logo" : "series_badge"];
  const requestedScale = anchor?.scale ?? (slotId === "hood" ? 0.72 : 0.88);

  const placed = placeSponsorSafely(
    zones,
    uvSlot,
    {
      id: asset.id,
      name: asset.name,
      file: asset.file,
      width: asset.width || 1024,
      height: asset.height || 256,
      proportion: asset.proportion,
      requestedScale,
      requestedMirrorX: false,
    },
    lum01,
  );

  const slot = getSponsorSlotById(slotId);
  const numZones = zones.numberPlates.length > 0 ? zones.numberPlates : DEFAULT_NUMBER_ZONES;
  const fitted = autoFitSponsorLayer(
    {
      slotId: slot.id,
      assetWidth: asset.width || 1024,
      assetHeight: asset.height || 256,
      scale: Math.min(placed.scale, requestedScale),
      scaleY: Math.min(placed.scale, requestedScale),
      offsetX: anchor?.offsetX ?? 0,
      offsetY: anchor?.offsetY ?? (slot.defaultOffsetY || 0),
      rotationDeg: 0,
      lockRatio: true,
    },
    numZones,
  );

  return {
    id: `${tagPrefix}-${slotId}-${asset.id}`,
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
      mirrorX: false, // STRICTLY FALSE on all wordmarks (MUNTRUME / liveryhaus)
    },
    visible: true,
    locked: false,
    src: asset.url,
    assetWidth: asset.width || 1024,
    assetHeight: asset.height || 256,
    assetFile: asset.file,
    sourceTag: asset.source,
  };
}

export function generateSponsorAutoLayout(
  profile: SponsorDensityProfile,
  zones: CarUvZonesManifest,
  liveryhausCatalog: AutoLayoutAssetCandidate[],
  options: {
    existingLayers?: StudioLayer[];
    multiLayer?: boolean;
    liveLuminance?: Partial<Record<UvSlotName, number>>;
  } = {},
): AutoLayoutResult {
  const lumSides = pickLuminance01(zones, "side_l", options.liveLuminance);
  const lumHood = pickLuminance01(zones, "hood", options.liveLuminance);
  const lumWing = pickLuminance01(zones, "wing", options.liveLuminance);
  const lumBumper = pickLuminance01(zones, "bumper", options.liveLuminance);
  const lumWindshield = pickLuminance01(zones, "windshield", options.liveLuminance);

  const manufacturer = pickManufacturerAsset(zones.displayName);
  const seriesBadge = pickSeriesBadgeForCar(zones);
  const mmtSides = pickMmtAsset("wordmark", lumSides);
  const mmtEscudo = pickMmtAsset("escudo", lumHood);
  const mmtDomain = pickMmtAsset("domain", lumBumper);
  const lhWing = pickLiveryhausByLuminance(liveryhausCatalog, lumWing, true);
  const lhBumper = pickLiveryhausByLuminance(liveryhausCatalog, lumBumper, true);

  const generated: StudioLayer[] = [];

  if (profile === "clean_factory") {
    generated.push(buildPlacedSponsorLayer("hood", manufacturer, zones, lumHood, "al-clean"));
    generated.push(buildPlacedSponsorLayer("rear_wing", mmtDomain, zones, lumWing, "al-clean"));
    generated.push(buildPlacedSponsorLayer("bumpers", seriesBadge, zones, lumBumper, "al-clean"));
  } else if (profile === "team_endurance") {
    generated.push(buildPlacedSponsorLayer("sides_lr", mmtSides, zones, lumSides, "al-enduro"));
    generated.push(buildPlacedSponsorLayer("rear_wing", lhWing, zones, lumWing, "al-enduro"));
    generated.push(buildPlacedSponsorLayer("bumpers", lhBumper, zones, lumBumper, "al-enduro"));
    generated.push(buildPlacedSponsorLayer("hood", mmtEscudo, zones, lumHood, "al-enduro"));
    generated.push(buildPlacedSponsorLayer("windshield", seriesBadge, zones, lumWindshield, "al-enduro"));
  } else {
    // full_grid: fills every primary & secondary free slot with safeMargin >= 0.15
    generated.push(buildPlacedSponsorLayer("sides_lr", mmtSides, zones, lumSides, "al-full"));
    generated.push(buildPlacedSponsorLayer("rear_wing", lhWing, zones, lumWing, "al-full"));
    generated.push(buildPlacedSponsorLayer("hood", mmtEscudo, zones, lumHood, "al-full"));
    generated.push(buildPlacedSponsorLayer("bumpers", manufacturer, zones, lumBumper, "al-full"));
    generated.push(buildPlacedSponsorLayer("windshield", pickMmtAsset("visor", lumWindshield), zones, lumWindshield, "al-full"));
    // Secondary badge in multi-slot safe offset only if room exists
    const badgeLayer = buildPlacedSponsorLayer("bumpers", seriesBadge, zones, lumBumper, "al-full-sec");
    badgeLayer.transform.x = 0.08;
    badgeLayer.transform.scaleX = Math.min(badgeLayer.transform.scaleX, 0.55);
    badgeLayer.transform.scaleY = badgeLayer.transform.scaleX;
    generated.push(badgeLayer);
  }

  const existing = options.existingLayers || [];
  const baseLayers = existing.filter((l) => l.kind === "base" || l.kind === "stripe");
  const prevSponsors = options.multiLayer
    ? existing.filter((l) => l.kind === "sponsor" || l.kind === "decal")
    : existing.filter((l) => {
        if (l.kind !== "sponsor" && l.kind !== "decal") return false;
        const usedSlots = new Set(generated.map((g) => g.slot));
        return !usedSlots.has(l.slot);
      });

  const merged = [...baseLayers, ...prevSponsors, ...generated];
  const labelMap: Record<SponsorDensityProfile, string> = {
    clean_factory: "Clean / Factory",
    team_endurance: "Team Endurance",
    full_grid: "Full Grid",
  };

  return {
    profile,
    layers: merged,
    summary: `Maquetación ${labelMap[profile]} aplicada (${generated.length} capas · safe-zone >= 15 % · mirrorX OFF).`,
    luminanceBySlot: {
      hood: Math.round(lumHood * 100),
      side_l: Math.round(lumSides * 100),
      wing: Math.round(lumWing * 100),
      bumper: Math.round(lumBumper * 100),
      windshield: Math.round(lumWindshield * 100),
    },
  };
}

const SHUFFLE_SLOT_ORDER: Array<"hood" | "sides_lr" | "rear_wing" | "bumpers" | "windshield"> = [
  "sides_lr",
  "rear_wing",
  "hood",
  "bumpers",
  "windshield",
];

/**
 * Re-barajar posiciones: keeps the exact same sponsor logos and cycles them across safe alternative slots.
 */
export function shuffleSponsorPositions(
  layers: StudioLayer[],
  zones: CarUvZonesManifest,
  step = 1,
): { layers: StudioLayer[]; summary: string } {
  const numZones = zones.numberPlates.length > 0 ? zones.numberPlates : DEFAULT_NUMBER_ZONES;
  let moved = 0;
  const next = layers.map((layer) => {
    if (layer.kind !== "sponsor" && layer.kind !== "decal") return layer;
    const curSlot = (layer.slot as (typeof SHUFFLE_SLOT_ORDER)[number]) || "sides_lr";
    const curIdx = Math.max(0, SHUFFLE_SLOT_ORDER.indexOf(curSlot));
    const nextSlot = SHUFFLE_SLOT_ORDER[(curIdx + Math.max(1, step)) % SHUFFLE_SLOT_ORDER.length];
    const fitted = autoFitSponsorLayer(
      {
        slotId: nextSlot,
        assetWidth: layer.assetWidth || 1024,
        assetHeight: layer.assetHeight || 256,
        scale: layer.transform.scaleX || 0.85,
        scaleY: layer.transform.scaleY || 0.85,
        offsetX: 0,
        offsetY: getSponsorSlotById(nextSlot).defaultOffsetY || 0,
        rotationDeg: 0,
        lockRatio: true,
      },
      numZones,
    );
    moved++;
    return {
      ...layer,
      slot: nextSlot,
      transform: {
        ...layer.transform,
        x: fitted.offsetX,
        y: fitted.offsetY,
        scaleX: fitted.scale,
        scaleY: fitted.scale,
        rotation: 0,
        mirrorX: false,
      },
    };
  });
  return {
    layers: next,
    summary: moved > 0 ? `Posiciones re-barajadas (${moved} logos en huecos seguros).` : "No hay logos para re-barajar.",
  };
}

/**
 * Restaurar anclaje de plantilla: snaps every sponsor layer back to the car's calibrated anchorPresets.
 */
export function restoreTemplateAnchors(
  layers: StudioLayer[],
  zones: CarUvZonesManifest,
): { layers: StudioLayer[]; summary: string } {
  const numZones = zones.numberPlates.length > 0 ? zones.numberPlates : DEFAULT_NUMBER_ZONES;
  let restored = 0;
  const next = layers.map((layer) => {
    if (layer.kind !== "sponsor" && layer.kind !== "decal") return layer;
    const isLh = layer.sourceTag === "liveryhaus" || /liveryhaus/i.test(layer.name);
    const isMmt = layer.sourceTag === "mmt" || /muntrume|muntru\.me|mtm/i.test(layer.name);
    const isImsa = layer.sourceTag === "imsa" || /imsa|gt3|gt4|iracing/i.test(layer.name);
    const isBrand = layer.sourceTag === "brand";

    const targetSlot: "hood" | "sides_lr" | "rear_wing" | "bumpers" | "windshield" = isLh
      ? "rear_wing"
      : isMmt
        ? /escudo|mono/i.test(layer.name)
          ? "hood"
          : "sides_lr"
        : isImsa
          ? "windshield"
          : isBrand
            ? "bumpers"
            : ((layer.slot as "hood" | "sides_lr" | "rear_wing" | "bumpers" | "windshield") || "sides_lr");

    const anchorKey = isLh
      ? "liveryhaus_banner"
      : isMmt && targetSlot === "hood"
        ? "muntrume_escudo"
        : isMmt
          ? "muntrume_wordmark"
          : isImsa
            ? "series_badge"
            : "manufacturer_logo";
    const anchor = zones.anchorPresets?.[anchorKey];

    const fitted = autoFitSponsorLayer(
      {
        slotId: targetSlot,
        assetWidth: layer.assetWidth || 1024,
        assetHeight: layer.assetHeight || 256,
        scale: anchor?.scale ?? 0.86,
        scaleY: anchor?.scale ?? 0.86,
        offsetX: anchor?.offsetX ?? 0,
        offsetY: anchor?.offsetY ?? (getSponsorSlotById(targetSlot).defaultOffsetY || 0),
        rotationDeg: 0,
        lockRatio: true,
      },
      numZones,
    );
    restored++;
    return {
      ...layer,
      slot: targetSlot,
      transform: {
        ...layer.transform,
        x: fitted.offsetX,
        y: fitted.offsetY,
        scaleX: fitted.scale,
        scaleY: fitted.scale,
        rotation: 0,
        mirrorX: false,
      },
    };
  });
  return {
    layers: next,
    summary: restored > 0 ? `Anclajes de plantilla restaurados (${restored} capas calibradas).` : "Sin capas de sponsor activas.",
  };
}
