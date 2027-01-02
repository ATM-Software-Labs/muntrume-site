/**
 * Muntrume Motorsport · Parametric Base Layouts System (skins.muntru.me)
 *
 * Strictly separated from sponsor layers: generates editable base/stripe vector layers
 * adapted to each car's `uv-zones` (or layered over an `imported_base`) while always
 * keeping sponsors on a higher zIndex.
 */
import type { CarUvZonesManifest, NormRect } from "../lib/uvSafePlacer";
import type { PaintFinishType, StudioLayer } from "./layersStore";

export type LayoutPresetId = "split_aero" | "endurance_band" | "heritage_stripes" | "stealth_accent";
export type AccentTone = "emerald" | "coral";

export interface ParametricLayoutParams {
  angleDeg: number; // -45..45
  thickness: number; // 0.04..0.28
  contrast: number; // 0.2..1.0
  finish: PaintFinishType; // matte | satin | gloss | metallic
  accentTone: AccentTone;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
}

export interface LayoutPresetDef {
  id: LayoutPresetId;
  label: string;
  description: string;
  defaults: ParametricLayoutParams;
}

export interface ParametricGeometrySpec {
  presetId: LayoutPresetId;
  angleDeg: number;
  thickness: number;
  contrast: number;
  baseColor: string;
  secondaryColor: string;
  accentColor: string;
  neutralDoorRects: NormRect[];
  hoodRect: NormRect;
  numberPlates: NormRect[];
}

export const LAYOUT_PRESETS: LayoutPresetDef[] = [
  {
    id: "split_aero",
    label: "Split Aero",
    description: "Cortes angulares asimétricos con zona neutra limpia para puertas.",
    defaults: {
      angleDeg: -16,
      thickness: 0.14,
      contrast: 0.85,
      finish: "satin",
      accentTone: "emerald",
      primaryColor: "#0b111a",
      secondaryColor: "#162436",
      accentColor: "#10b981",
    },
  },
  {
    id: "endurance_band",
    label: "Endurance Band",
    description: "Franja continua de contraste en cintura y capó para 6H/24H.",
    defaults: {
      angleDeg: 0,
      thickness: 0.12,
      contrast: 0.9,
      finish: "gloss",
      accentTone: "emerald",
      primaryColor: "#0f172a",
      secondaryColor: "#e2e8f0",
      accentColor: "#10b981",
    },
  },
  {
    id: "heritage_stripes",
    label: "Heritage Stripes",
    description: "Líneas clásicas paralelas con canal limpio para dorsal dinámico.",
    defaults: {
      angleDeg: 0,
      thickness: 0.08,
      contrast: 0.8,
      finish: "gloss",
      accentTone: "coral",
      primaryColor: "#f1f5f9",
      secondaryColor: "#0f172a",
      accentColor: "#f97316",
    },
  },
  {
    id: "stealth_accent",
    label: "Stealth Accent",
    description: "Base oscura satinada con acentos afilados en coral o esmeralda.",
    defaults: {
      angleDeg: -12,
      thickness: 0.1,
      contrast: 0.95,
      finish: "matte",
      accentTone: "emerald",
      primaryColor: "#070a0f",
      secondaryColor: "#111827",
      accentColor: "#10b981",
    },
  },
];

export function getLayoutPresetById(id: LayoutPresetId): LayoutPresetDef {
  return LAYOUT_PRESETS.find((p) => p.id === id) || LAYOUT_PRESETS[0];
}

export function resolveAccentHex(tone: AccentTone, explicit?: string): string {
  if (explicit && /^#[0-9a-f]{6}$/i.test(explicit)) return explicit;
  return tone === "coral" ? "#ff5c4d" : "#10b981";
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function compileLayoutPresetToLayers(
  presetId: LayoutPresetId,
  partialParams: Partial<ParametricLayoutParams>,
  zones: CarUvZonesManifest,
  options: { preserveImportedBase?: boolean } = {},
): { layers: StudioLayer[]; finish: PaintFinishType; spec: ParametricGeometrySpec } {
  const def = getLayoutPresetById(presetId);
  const angleDeg = clamp(Number(partialParams.angleDeg ?? def.defaults.angleDeg), -45, 45);
  const thickness = clamp(Number(partialParams.thickness ?? def.defaults.thickness), 0.04, 0.28);
  const contrast = clamp(Number(partialParams.contrast ?? def.defaults.contrast), 0.2, 1);
  const finish: PaintFinishType = partialParams.finish || def.defaults.finish;
  const accentTone: AccentTone = partialParams.accentTone || def.defaults.accentTone;

  const baseColor = partialParams.primaryColor || def.defaults.primaryColor || "#0b111a";
  const secondaryColor = partialParams.secondaryColor || def.defaults.secondaryColor || "#162436";
  const accentColor = resolveAccentHex(accentTone, partialParams.accentColor);

  const spec: ParametricGeometrySpec = {
    presetId,
    angleDeg,
    thickness,
    contrast,
    baseColor,
    secondaryColor,
    accentColor,
    neutralDoorRects: [zones.slots.side_l, zones.slots.side_r].filter(Boolean),
    hoodRect: zones.slots.hood,
    numberPlates: zones.numberPlates.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h })),
  };

  const layers: StudioLayer[] = [];

  if (!options.preserveImportedBase) {
    layers.push({
      id: `layout-base-${presetId}`,
      name: `Base · ${def.label} (${finish})`,
      kind: "base",
      slot: null,
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
      visible: true,
      locked: false,
      fillColor: baseColor,
      finish,
      sourceTag: "ai",
    });
  }

  layers.push({
    id: `layout-geo-${presetId}`,
    name: `Layout · ${def.label}`,
    kind: "stripe",
    slot: null,
    blendMode: options.preserveImportedBase ? "overlay" : "source-over",
    opacity: options.preserveImportedBase ? clamp(contrast * 0.72, 0.25, 0.85) : clamp(contrast, 0.3, 1),
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: angleDeg, mirrorX: false },
    visible: true,
    locked: false,
    finish,
    sourceTag: "ai",
    stripeConfig: {
      type:
        presetId === "heritage_stripes"
          ? "racing"
          : presetId === "endurance_band"
            ? "band"
            : presetId === "stealth_accent"
              ? "accent"
              : "diagonal",
      color: presetId === "stealth_accent" ? accentColor : secondaryColor,
      secondaryColor: accentColor,
      thickness,
      angle: angleDeg,
      position: presetId === "endurance_band" ? 0.52 : 0.48,
      layoutSpec: spec,
    },
  });

  return { layers, finish, spec };
}

/**
 * Ensures parametric base/layout layers always sit BELOW sponsor/decal layers in the stack.
 */
export function mergeLayoutBelowSponsors(
  existingLayers: StudioLayer[],
  layoutLayers: StudioLayer[],
): StudioLayer[] {
  const importedBase = existingLayers.filter((l) => l.kind === "base" && l.sourceTag === "imported");
  const sponsorsAndTop = existingLayers.filter((l) => l.kind === "sponsor" || l.kind === "decal" || l.kind === "number");
  return [...importedBase, ...layoutLayers, ...sponsorsAndTop];
}

/**
 * Renders any parametric layout layer onto a 2D Canvas UV context respecting the car's uv-zones.
 */
export function drawParametricLayoutToCanvas(
  ctx: CanvasRenderingContext2D,
  layer: StudioLayer,
  size: number,
): boolean {
  const spec = layer.stripeConfig?.layoutSpec as ParametricGeometrySpec | undefined;
  if (!spec) return false;

  ctx.save();
  ctx.globalAlpha = clamp(layer.opacity, 0.05, 1);
  ctx.globalCompositeOperation = layer.blendMode;

  const rad = ((layer.transform.rotation || spec.angleDeg || 0) * Math.PI) / 180;
  const bandPx = Math.max(8, spec.thickness * size);

  if (spec.presetId === "split_aero") {
    // Asymmetric diagonal aero sweep across rear/front while preserving neutral door zones
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(rad);
    ctx.fillStyle = spec.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-size * 0.75, -size * 0.12);
    ctx.lineTo(size * 0.75, -size * 0.34);
    ctx.lineTo(size * 0.75, size * 0.24);
    ctx.lineTo(-size * 0.75, size * 0.44);
    ctx.closePath();
    ctx.fill();

    // Sharp accent pinstripe cut
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-size * 0.8, -bandPx * 0.16, size * 1.6, Math.max(4, bandPx * 0.16));
    ctx.fillRect(-size * 0.8, bandPx * 0.65, size * 1.6, Math.max(3, bandPx * 0.09));
    ctx.restore();

    // Clean neutral door zone backing so sponsors stay crisp and high-contrast
    ctx.fillStyle = spec.baseColor;
    for (const door of spec.neutralDoorRects) {
      ctx.globalAlpha = clamp(layer.opacity * 0.78, 0.2, 0.9);
      ctx.fillRect(door.x * size, door.y * size, door.w * size, door.h * size);
    }
  } else if (spec.presetId === "endurance_band") {
    // Continuous waist belt + hood centerline band
    const hood = spec.hoodRect || { x: 0.3, y: 0.26, w: 0.4, h: 0.18 };
    const waistY = size * 0.52;
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(0, waistY - bandPx * 0.5, size, bandPx);
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(0, waistY - bandPx * 0.5 - Math.max(4, bandPx * 0.14), size, Math.max(4, bandPx * 0.14));
    ctx.fillRect(0, waistY + bandPx * 0.5, size, Math.max(4, bandPx * 0.14));

    // Hood longitudinal racing band
    const hCx = (hood.x + hood.w * 0.5) * size;
    const hW = Math.max(12, bandPx * 0.85);
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(hCx - hW * 0.5, 0, hW, size * 0.44);
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(hCx - hW * 0.5 - 6, 0, 5, size * 0.44);
    ctx.fillRect(hCx + hW * 0.5 + 1, 0, 5, size * 0.44);
  } else if (spec.presetId === "heritage_stripes") {
    // Twin parallel classic stripes with clean gap around dynamic number plates
    const hood = spec.hoodRect || { x: 0.3, y: 0.26, w: 0.4, h: 0.18 };
    const cx = (hood.x + hood.w * 0.5) * size;
    const stripeW = Math.max(10, bandPx * 0.48);
    const gap = Math.max(8, stripeW * 0.42);
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(cx - gap * 0.5 - stripeW, 0, stripeW, size);
    ctx.fillRect(cx + gap * 0.5, 0, stripeW, size);
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(cx - gap * 0.5 - stripeW - 6, 0, 4, size);
    ctx.fillRect(cx + gap * 0.5 + stripeW + 2, 0, 4, size);

    // Subtle side sills
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(0, size * 0.64, size, Math.max(6, bandPx * 0.28));
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(0, size * 0.64 - 5, size, 4);
  } else {
    // stealth_accent: dark satin chassis + razor edge accents in emerald or coral
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    ctx.rotate(rad);
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(-size, -size * 0.08, size * 2, size * 0.32);
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-size, -size * 0.08, size * 2, Math.max(4, bandPx * 0.18));
    ctx.fillRect(-size, size * 0.24, size * 2, Math.max(3, bandPx * 0.1));
    ctx.restore();

    // Accent lip on front bumper & rear wing leading edge
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(size * 0.18, size * 0.025, size * 0.64, Math.max(5, bandPx * 0.12));
    ctx.fillRect(size * 0.2, size * 0.82, size * 0.6, Math.max(5, bandPx * 0.12));
  }

  ctx.restore();
  return true;
}
