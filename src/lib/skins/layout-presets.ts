/**
 * Muntrume Motorsport · Parametric Livery Layout Presets, Zone Map & Export Validator.
 * Original geometric archetypes only — no third-party logos, liveries, or copyrighted marks.
 * Non-destructive standalone module for skins.muntru.me.
 */

export type SemanticZoneId =
  | "hood"
  | "roof"
  | "doors_l"
  | "doors_r"
  | "fenders"
  | "rear_wing"
  | "bumpers"
  | "mirrors"
  | "number_plate";

export interface ZoneRect {
  id: SemanticZoneId;
  labelEs: string;
  labelEn: string;
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  snap?: boolean;
  defaultSlot: "logo" | "number" | "accent" | "banner";
}

export interface LayoutPalette {
  base: string;
  primary: string;
  accent: string;
  highlight: string;
}

export interface LayoutArchetype {
  id: string;
  name: string;
  summaryEs: string;
  summaryEn: string;
  defaultPalette: LayoutPalette;
  layers: {
    id: string;
    kind: "base" | "blocks" | "slots" | "spec";
    visible: boolean;
    opacity: number;
  }[];
  /** Normalized SVG geometry primitives (0..1000 canvas) */
  shapes: {
    kind: "rect" | "polygon";
    role: keyof LayoutPalette;
    points?: string;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
  }[];
}

export interface CarCalibrationProfile {
  carSlug: string;
  version: 1;
  offsetX: number;
  offsetY: number;
  scale: number;
  resolution: 2048 | 4096;
  zones: Partial<Record<SemanticZoneId, { x: number; y: number; w: number; h: number }>>;
  updatedAt: string;
}

export interface ExportLayerState {
  id: string;
  name: string;
  kind: "base" | "blocks" | "slots" | "spec" | "guide";
  visible: boolean;
  opacity: number;
}

export interface ExportValidationIssue {
  severity: "warning" | "error";
  code: string;
  messageEs: string;
  messageEn: string;
}

export type LogoFitMode = "contain" | "stretch" | "cover";

export interface LogoPlacementInput {
  zoneId: SemanticZoneId;
  canvasWidth: number;
  canvasHeight: number;
  assetWidth: number;
  assetHeight: number;
  fit: LogoFitMode;
  manualScale?: number;
  rotationDeg?: number;
  snapToZone?: boolean;
  profile?: CarCalibrationProfile;
}

export interface ResolvedLogoTransform {
  zoneId: SemanticZoneId;
  fit: LogoFitMode;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  rotationDeg: number;
}

export const MUNTRUME_DEFAULT_PALETTE: LayoutPalette = {
  base: "#0b0f14",
  primary: "#047857",
  accent: "#10b981",
  highlight: "#f3f4f6",
};

export const DEFAULT_SEMANTIC_ZONES: ZoneRect[] = [
  { id: "hood", labelEs: "Capó", labelEn: "Hood", x: 0.34, y: 0.14, w: 0.32, h: 0.2, snap: true, defaultSlot: "logo" },
  { id: "roof", labelEs: "Techo", labelEn: "Roof", x: 0.36, y: 0.38, w: 0.28, h: 0.18, snap: true, defaultSlot: "number" },
  { id: "doors_l", labelEs: "Puerta Izq.", labelEn: "Left Door", x: 0.08, y: 0.42, w: 0.22, h: 0.18, snap: true, defaultSlot: "number" },
  { id: "doors_r", labelEs: "Puerta Der.", labelEn: "Right Door", x: 0.7, y: 0.42, w: 0.22, h: 0.18, snap: true, defaultSlot: "number" },
  { id: "fenders", labelEs: "Aletas", labelEn: "Fenders", x: 0.12, y: 0.22, w: 0.76, h: 0.12, snap: false, defaultSlot: "accent" },
  { id: "rear_wing", labelEs: "Alerón Tras.", labelEn: "Rear Wing", x: 0.28, y: 0.84, w: 0.44, h: 0.1, snap: true, defaultSlot: "banner" },
  { id: "bumpers", labelEs: "Paragolpes", labelEn: "Bumpers", x: 0.25, y: 0.04, w: 0.5, h: 0.08, snap: false, defaultSlot: "accent" },
  { id: "mirrors", labelEs: "Espejos", labelEn: "Mirrors", x: 0.22, y: 0.34, w: 0.56, h: 0.04, snap: false, defaultSlot: "accent" },
  { id: "number_plate", labelEs: "Dorsal", labelEn: "Number Plate", x: 0.4, y: 0.58, w: 0.2, h: 0.12, snap: true, defaultSlot: "number" },
];

export const LAYOUT_ARCHETYPES: LayoutArchetype[] = [
  {
    id: "endurance-stripes",
    name: "Endurance Stripes",
    summaryEs: "Franjas longitudinales de resistencia con alto contraste.",
    summaryEn: "High-contrast longitudinal endurance stripes.",
    defaultPalette: { ...MUNTRUME_DEFAULT_PALETTE },
    layers: [
      { id: "base", kind: "base", visible: true, opacity: 1 },
      { id: "blocks", kind: "blocks", visible: true, opacity: 1 },
      { id: "slots", kind: "slots", visible: true, opacity: 1 },
      { id: "spec", kind: "spec", visible: true, opacity: 0.7 },
    ],
    shapes: [
      { kind: "rect", role: "primary", x: 420, y: 0, w: 120, h: 1000 },
      { kind: "rect", role: "accent", x: 550, y: 0, w: 28, h: 1000 },
      { kind: "rect", role: "highlight", x: 400, y: 0, w: 10, h: 1000 },
    ],
  },
  {
    id: "asymmetric-aero",
    name: "Asymmetric Aero",
    summaryEs: "Corte diagonal aerodinámico con acento lateral.",
    summaryEn: "Diagonal aero slash with side accent.",
    defaultPalette: { ...MUNTRUME_DEFAULT_PALETTE },
    layers: [
      { id: "base", kind: "base", visible: true, opacity: 1 },
      { id: "blocks", kind: "blocks", visible: true, opacity: 1 },
      { id: "slots", kind: "slots", visible: true, opacity: 1 },
      { id: "spec", kind: "spec", visible: true, opacity: 0.7 },
    ],
    shapes: [
      { kind: "polygon", role: "primary", points: "0,0 580,0 320,1000 0,1000" },
      { kind: "polygon", role: "accent", points: "580,0 640,0 380,1000 320,1000" },
    ],
  },
  {
    id: "heritage-band",
    name: "Heritage Band",
    summaryEs: "Banda horizontal clásica sobre base limpia.",
    summaryEn: "Classic horizontal band on a clean base.",
    defaultPalette: { ...MUNTRUME_DEFAULT_PALETTE },
    layers: [
      { id: "base", kind: "base", visible: true, opacity: 1 },
      { id: "blocks", kind: "blocks", visible: true, opacity: 1 },
      { id: "slots", kind: "slots", visible: true, opacity: 1 },
      { id: "spec", kind: "spec", visible: true, opacity: 0.7 },
    ],
    shapes: [
      { kind: "rect", role: "primary", x: 0, y: 400, w: 1000, h: 160 },
      { kind: "rect", role: "highlight", x: 0, y: 386, w: 1000, h: 14 },
      { kind: "rect", role: "accent", x: 0, y: 560, w: 1000, h: 24 },
    ],
  },
  {
    id: "minimal-factory",
    name: "Minimal Factory",
    summaryEs: "Estética de fábrica sobria con acentos mínimos.",
    summaryEn: "Clean factory look with minimal accents.",
    defaultPalette: { ...MUNTRUME_DEFAULT_PALETTE },
    layers: [
      { id: "base", kind: "base", visible: true, opacity: 1 },
      { id: "blocks", kind: "blocks", visible: true, opacity: 1 },
      { id: "slots", kind: "slots", visible: true, opacity: 1 },
      { id: "spec", kind: "spec", visible: true, opacity: 0.7 },
    ],
    shapes: [
      { kind: "rect", role: "primary", x: 0, y: 0, w: 1000, h: 90 },
      { kind: "rect", role: "accent", x: 0, y: 920, w: 1000, h: 80 },
    ],
  },
  {
    id: "split-hood",
    name: "Split Hood",
    summaryEs: "Capó bicolor con transición limpia al techo.",
    summaryEn: "Two-tone split hood transitioning to the roof.",
    defaultPalette: { ...MUNTRUME_DEFAULT_PALETTE },
    layers: [
      { id: "base", kind: "base", visible: true, opacity: 1 },
      { id: "blocks", kind: "blocks", visible: true, opacity: 1 },
      { id: "slots", kind: "slots", visible: true, opacity: 1 },
      { id: "spec", kind: "spec", visible: true, opacity: 0.7 },
    ],
    shapes: [
      { kind: "polygon", role: "primary", points: "0,0 500,0 500,620 0,740" },
      { kind: "rect", role: "accent", x: 492, y: 0, w: 16, h: 640 },
    ],
  },
];

/** Create a default calibration profile for a given car slug. */
export function createCalibrationProfile(carSlug: string, resolution: 2048 | 4096 = 2048): CarCalibrationProfile {
  return {
    carSlug: carSlug.trim().toLowerCase(),
    version: 1,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    resolution,
    zones: {},
    updatedAt: new Date().toISOString(),
  };
}

/** Validate layer states and resolution before exporting a TGA/PNG skin. */
export function validateSkinExport(opts: {
  layers: ExportLayerState[];
  width: number;
  height: number;
  carSlug?: string;
  hasEdgeBleed?: boolean;
}): ExportValidationIssue[] {
  const issues: ExportValidationIssue[] = [];
  const visibleGuides = opts.layers.filter((l) => l.kind === "guide" && l.visible);
  if (visibleGuides.length > 0) {
    issues.push({
      severity: "error",
      code: "guide_layer_visible",
      messageEs: "Hay capas guía visibles. Ocúltalas antes de exportar para no imprimir líneas en el coche.",
      messageEn: "Guide layers are visible. Hide them before exporting to avoid baking lines onto the car.",
    });
  }

  const validDim = (opts.width === 2048 && opts.height === 2048) || (opts.width === 4096 && opts.height === 4096);
  if (!validDim) {
    issues.push({
      severity: "warning",
      code: "non_standard_resolution",
      messageEs: `Resolución ${opts.width}×${opts.height} no estándar (recomendado: 2048×2048 o 4096×4096).`,
      messageEn: `Non-standard resolution ${opts.width}×${opts.height} (recommended: 2048×2048 or 4096×4096).`,
    });
  }

  if (opts.hasEdgeBleed || /mercedes|amg/i.test(String(opts.carSlug || ""))) {
    issues.push({
      severity: "warning",
      code: "edge_alpha_check",
      messageEs: "Comprueba bordes/alpha residuales en los cortes UV (especialmente en Mercedes-AMG GT3 2020) para evitar líneas amarillas fantasma.",
      messageEn: "Check residual edge/alpha bleed on UV seams (especially Mercedes-AMG GT3 2020) to avoid ghost yellow lines.",
    });
  }

  return issues;
}

/**
 * Resolve a logo layer's exact pixel transform from a semantic zone and car calibration profile.
 * Shared identically by interactive preview, PNG/TGA export, and draft persistence.
 */
export function resolveLogoTransform(input: LogoPlacementInput): ResolvedLogoTransform {
  const baseZone = DEFAULT_SEMANTIC_ZONES.filter((item) => item.id === input.zoneId)[0] || DEFAULT_SEMANTIC_ZONES[0];
  const override = input.profile?.zones?.[input.zoneId];
  const z = override || baseZone;

  const profileScale = input.profile ? Math.max(0.1, Math.min(3.0, input.profile.scale || 1)) : 1;
  const offsetX = input.profile?.offsetX || 0;
  const offsetY = input.profile?.offsetY || 0;

  const zoneX = z.x * input.canvasWidth + offsetX;
  const zoneY = z.y * input.canvasHeight + offsetY;
  const zoneW = Math.max(1, z.w * input.canvasWidth * profileScale);
  const zoneH = Math.max(1, z.h * input.canvasHeight * profileScale);

  const safeAssetW = Math.max(1, input.assetWidth);
  const safeAssetH = Math.max(1, input.assetHeight);
  const manualScale = Math.max(0.1, Math.min(3.0, input.manualScale ?? 1));

  let w = zoneW;
  let h = zoneH;

  if (input.fit === "contain") {
    const ratio = Math.min(zoneW / safeAssetW, zoneH / safeAssetH);
    w = safeAssetW * ratio;
    h = safeAssetH * ratio;
  } else if (input.fit === "cover") {
    const ratio = Math.max(zoneW / safeAssetW, zoneH / safeAssetH);
    w = safeAssetW * ratio;
    h = safeAssetH * ratio;
  }

  w = w * manualScale;
  h = h * manualScale;

  if (input.snapToZone) {
    w = Math.min(w, zoneW);
    h = Math.min(h, zoneH);
  }

  const cx = zoneX + zoneW / 2;
  const cy = zoneY + zoneH / 2;

  return {
    zoneId: input.zoneId,
    fit: input.fit,
    x: Math.round(cx - w / 2),
    y: Math.round(cy - h / 2),
    w: Math.round(w),
    h: Math.round(h),
    cx: Math.round(cx),
    cy: Math.round(cy),
    rotationDeg: input.rotationDeg ?? 0,
  };
}
