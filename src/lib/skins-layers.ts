/**
 * Muntrume Motorsport · Standalone Legacy Skin Detector & Non-Destructive Layer Stack.
 *
 * Kept intentionally separate from studio-app.ts and mmt-redesign.ts (protected files).
 */

export interface LegacySkinInfo {
  isLegacy: boolean;
  format: "tga" | "png" | "unknown";
  width: number;
  height: number;
  isPowerOfTwo: boolean;
  recommendedScale: number;
  warnings: string[];
}

export interface MaskRegion {
  type: "rect" | "lasso";
  points: Array<{ x: number; y: number }>;
  mode: "erase" | "restore";
}

export interface SkinLayer {
  id: string;
  name: string;
  kind: "base" | "logo" | "decal";
  locked: boolean;
  visible: boolean;
  opacity: number;
  masks: MaskRegion[];
}

function isPow2(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Detects legacy/flattened iRacing skin files (TGA/PNG, low resolution, non-square or non-PoT UV).
 */
export function detectLegacySkin({
  width = 0,
  height = 0,
  format = "",
  fileName = "",
}: {
  width?: number;
  height?: number;
  format?: string;
  fileName?: string;
}): LegacySkinInfo {
  const lowerFmt = String(format || "").toLowerCase();
  const lowerName = String(fileName || "").toLowerCase();
  const detectedFormat: "tga" | "png" | "unknown" =
    lowerFmt.includes("tga") || lowerName.endsWith(".tga")
      ? "tga"
      : lowerFmt.includes("png") || lowerName.endsWith(".png")
        ? "png"
        : "unknown";

  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const pot = isPow2(w) && isPow2(h);
  const warnings: string[] = [];

  if (detectedFormat === "tga") warnings.push("legacy_tga_format");
  if (w > 0 && w < 2048) warnings.push("low_resolution");
  if (w !== h && w > 0 && h > 0) warnings.push("non_square_uv");
  if (!pot && w > 0 && h > 0) warnings.push("non_power_of_two");

  const recommendedScale = w > 0 && w < 2048 ? Math.min(4, Math.ceil(2048 / w)) : 1;

  return {
    isLegacy: warnings.length > 0,
    format: detectedFormat,
    width: w,
    height: h,
    isPowerOfTwo: pot,
    recommendedScale,
    warnings,
  };
}

/**
 * Non-destructive layer stack with locked base layer, mask regions, visibility, opacity, and undo/redo.
 */
export function createLayerStack(baseName = "Base Heredada") {
  let state: SkinLayer[] = [
    {
      id: "base",
      name: baseName,
      kind: "base",
      locked: true,
      visible: true,
      opacity: 1,
      masks: [],
    },
  ];
  const past: SkinLayer[][] = [];
  const future: SkinLayer[][] = [];

  const clone = (layers: SkinLayer[]): SkinLayer[] =>
    layers.map((l) => ({ ...l, masks: l.masks.map((m) => ({ ...m, points: m.points.map((p) => ({ ...p })) })) }));

  const commit = (next: SkinLayer[]) => {
    past.push(clone(state));
    future.length = 0;
    state = next;
  };

  return {
    getLayers: () => clone(state),
    addLayer(layer: { id: string; name: string; kind?: "logo" | "decal"; opacity?: number }) {
      commit([
        ...state,
        {
          id: layer.id,
          name: layer.name,
          kind: layer.kind || "logo",
          locked: false,
          visible: true,
          opacity: Math.max(0, Math.min(1, layer.opacity ?? 1)),
          masks: [],
        },
      ]);
    },
    toggleVisibility(id: string) {
      commit(state.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
    },
    setOpacity(id: string, opacity: number) {
      const clamped = Math.max(0, Math.min(1, opacity));
      commit(state.map((l) => (l.id === id ? { ...l, opacity: clamped } : l)));
    },
    addMaskRegion(id: string, region: MaskRegion) {
      const target = state.find((l) => l.id === id);
      if (!target || target.locked) return false;
      commit(state.map((l) => (l.id === id ? { ...l, masks: [...l.masks, region] } : l)));
      return true;
    },
    undo() {
      const prev = past.pop();
      if (!prev) return false;
      future.push(clone(state));
      state = prev;
      return true;
    },
    redo() {
      const next = future.pop();
      if (!next) return false;
      past.push(clone(state));
      state = next;
      return true;
    },
  };
}
