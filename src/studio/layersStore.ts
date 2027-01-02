/**
 * Muntrume Motorsport · Full Layer Stack Store with Immutable Reducer, Blend Modes, Ghost Reference & Undo/Redo.
 * 100% local-first (IndexedDB / localStorage compatible).
 */

export type StudioLayerKind = "base" | "stripe" | "sponsor" | "number" | "decal" | "overlay";

export type PaintFinishType = "matte" | "satin" | "gloss" | "metallic" | "chrome" | "carbon";

export type PaintBaseFinish = "matte" | "satin" | "gloss" | "metallic";

export type ImportedBaseMode = "paint_plus_decals" | "imported_only" | "ghost_30";

export interface PaintBaseConfig {
  primary: string;
  secondary: string;
  accent: string;
  finish: PaintBaseFinish;
}

export const PAINT_BASE_LAYER_ID = "paint_base";

export const DEFAULT_PAINT_BASE: PaintBaseConfig = {
  primary: "#0f1722",
  secondary: "#1a2c3a",
  accent: "#00e699",
  finish: "satin",
};

export function createDefaultPaintBaseLayer(cfg: Partial<PaintBaseConfig> = {}): StudioLayer {
  const merged: PaintBaseConfig = { ...DEFAULT_PAINT_BASE, ...cfg };
  return {
    id: PAINT_BASE_LAYER_ID,
    name: "Pintura Base (paint_base)",
    kind: "base",
    slot: null,
    blendMode: "source-over",
    opacity: 1,
    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, mirrorX: false },
    visible: true,
    locked: false,
    fillColor: merged.primary,
    finish: merged.finish,
    paintConfig: merged,
    sourceTag: "paint_base",
    zIndex: 0,
  };
}

export type StudioBlendMode =
  | "source-over"
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten"
  | "soft-light";

export interface LayerTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  mirrorX: boolean;
}

export interface StudioStripeConfig {
  type: "racing" | "diagonal" | "side-blade" | "minimal-band" | "endurance-split" | "band" | "accent";
  angle: number;
  thickness: number;
  position: number;
  color: string;
  secondaryColor?: string;
  layoutSpec?: unknown;
}

export interface StudioLayer {
  id: string;
  name: string;
  kind: StudioLayerKind;
  slot: string | null;
  blendMode: StudioBlendMode;
  opacity: number;
  transform: LayerTransform;
  visible: boolean;
  locked: boolean;
  /** True when an imported base skin is used as a translucent tracing reference beneath new layers */
  ghostReference?: boolean;
  /** True when created by the AI livery compiler so "Reemplazar capas generadas" swaps cleanly */
  generatedByAi?: boolean;
  /** Render payload (data URL / static URL / solid fill / vector stripe) */
  src?: string;
  fillColor?: string;
  finish?: PaintFinishType;
  paintConfig?: PaintBaseConfig;
  importedBaseMode?: ImportedBaseMode;
  /** Optional SVG/monogram recolor tint (hex string, e.g. "#00e699") */
  tintColor?: string | null;
  /** L/R car symmetry (opposite door / mirrored X position on car without flipping text) */
  mirrorSymmetry?: boolean;
  /** Horizontal pixel flip of text/artwork (strictly blocked on wordmarks unless explicit override) */
  flipText?: boolean;
  /** Optional editable text content for vector text decals */
  textContent?: string;
  /** Explicit numeric z-index synchronized with stack order */
  zIndex?: number;
  stripeConfig?: StudioStripeConfig;
  assetWidth?: number;
  assetHeight?: number;
  assetFile?: string;
  sourceTag?: "paint_base" | "liveryhaus" | "mmt" | "imsa" | "brand" | "imported" | "ai";
}

export interface LayersHistoryState {
  past: StudioLayer[][];
  present: StudioLayer[];
  future: StudioLayer[][];
  selectedLayerId: string | null;
  soloLayerId: string | null;
}

export type LayersAction =
  | { type: "INIT"; layers: StudioLayer[]; selectedLayerId?: string | null }
  | { type: "ADD_LAYER"; layer: StudioLayer; replaceSlot?: boolean; insertAboveImportedBase?: boolean }
  | { type: "UPDATE_LAYER"; id: string; patch: Partial<StudioLayer> }
  | { type: "UPDATE_LAYER_SILENT"; id: string; patch: Partial<StudioLayer> }
  | { type: "COMMIT_HISTORY_SNAPSHOT"; previousLayers: StudioLayer[] }
  | { type: "SET_PAINT_BASE"; patch: Partial<PaintBaseConfig> }
  | { type: "SET_IMPORTED_BASE_MODE"; mode: ImportedBaseMode }
  | { type: "REMOVE_LAYER"; id: string }
  | { type: "SELECT_LAYER"; id: string | null }
  | { type: "MOVE_UP"; id: string }
  | { type: "MOVE_DOWN"; id: string }
  | { type: "BRING_TO_FRONT"; id: string }
  | { type: "SEND_TO_BACK"; id: string }
  | { type: "REORDER_LAYER"; fromIndex: number; toIndex: number }
  | { type: "DUPLICATE_LAYER"; id: string }
  | { type: "MERGE_DOWN"; id: string }
  | { type: "TOGGLE_SOLO"; id: string }
  | { type: "SET_GHOST_REFERENCE"; id: string; enabled: boolean }
  | { type: "REPLACE_GENERATED_LAYERS"; layers: StudioLayer[]; keepExistingBase: boolean }
  | { type: "CLEAR_SPONSORS" }
  | { type: "UNDO" }
  | { type: "REDO" };

const MAX_HISTORY = 50;

function normalizeZIndices(layers: StudioLayer[]): StudioLayer[] {
  return layers.map((l, idx) => (l.zIndex === idx ? l : { ...l, zIndex: idx }));
}

export function ensurePaintBaseLayer(layers: StudioLayer[], fallbackPaint?: Partial<PaintBaseConfig>): StudioLayer[] {
  const existing = layers.find((l) => l.id === PAINT_BASE_LAYER_ID || l.sourceTag === "paint_base");
  const rest = layers.filter((l) => l.id !== PAINT_BASE_LAYER_ID && l.sourceTag !== "paint_base");
  const baseLayer: StudioLayer = existing
    ? {
        ...existing,
        id: PAINT_BASE_LAYER_ID,
        kind: "base",
        sourceTag: "paint_base",
        paintConfig: {
          ...DEFAULT_PAINT_BASE,
          ...(existing.paintConfig || {}),
          ...(existing.fillColor && !existing.paintConfig ? { primary: existing.fillColor } : {}),
        },
        fillColor: existing.paintConfig?.primary || existing.fillColor || DEFAULT_PAINT_BASE.primary,
      }
    : createDefaultPaintBaseLayer(fallbackPaint);
  return normalizeZIndices([baseLayer, ...rest]);
}

export function createInitialLayersState(initialLayers: StudioLayer[] = []): LayersHistoryState {
  const synced = normalizeZIndices(initialLayers);
  return {
    past: [],
    present: synced,
    future: [],
    selectedLayerId: synced.length > 0 ? synced[synced.length - 1].id : null,
    soloLayerId: null,
  };
}

function pushHistory(state: LayersHistoryState, nextLayers: StudioLayer[], nextSelectedId?: string | null): LayersHistoryState {
  const normalized = normalizeZIndices(nextLayers);
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  const selectedLayerId =
    nextSelectedId !== undefined
      ? nextSelectedId
      : state.selectedLayerId && normalized.some((l) => l.id === state.selectedLayerId)
        ? state.selectedLayerId
        : normalized.length > 0
          ? normalized[normalized.length - 1].id
          : null;
  const soloLayerId =
    state.soloLayerId && normalized.some((l) => l.id === state.soloLayerId) ? state.soloLayerId : null;
  return {
    past,
    present: normalized,
    future: [],
    selectedLayerId,
    soloLayerId,
  };
}

export function layersReducer(state: LayersHistoryState, action: LayersAction): LayersHistoryState {
  switch (action.type) {
    case "INIT": {
      const normalized = normalizeZIndices([...action.layers]);
      return {
        past: [],
        present: normalized,
        future: [],
        selectedLayerId: action.selectedLayerId ?? (normalized[normalized.length - 1]?.id || null),
        soloLayerId: null,
      };
    }

    case "SELECT_LAYER":
      return { ...state, selectedLayerId: action.id };

    case "TOGGLE_SOLO":
      return { ...state, soloLayerId: state.soloLayerId === action.id ? null : action.id };

    case "SET_PAINT_BASE": {
      const withBase = ensurePaintBaseLayer(state.present);
      const next = withBase.map((l) => {
        if (l.id !== PAINT_BASE_LAYER_ID && l.sourceTag !== "paint_base") return l;
        const merged: PaintBaseConfig = {
          ...DEFAULT_PAINT_BASE,
          ...(l.paintConfig || {}),
          ...action.patch,
        };
        return {
          ...l,
          fillColor: merged.primary,
          finish: merged.finish,
          paintConfig: merged,
        };
      });
      return pushHistory(state, next, state.selectedLayerId);
    }

    case "SET_IMPORTED_BASE_MODE": {
      const next = state.present.map((l) => {
        if (!(l.kind === "base" && l.sourceTag === "imported")) return l;
        if (action.mode === "ghost_30") {
          return {
            ...l,
            importedBaseMode: "ghost_30" as const,
            ghostReference: true,
            opacity: 0.3,
            blendMode: "source-over" as const,
          };
        }
        if (action.mode === "paint_plus_decals") {
          return {
            ...l,
            importedBaseMode: "paint_plus_decals" as const,
            ghostReference: false,
            opacity: 1,
            blendMode: "multiply" as const,
          };
        }
        return {
          ...l,
          importedBaseMode: "imported_only" as const,
          ghostReference: false,
          opacity: 1,
          blendMode: "source-over" as const,
        };
      });
      return pushHistory(state, next, state.selectedLayerId);
    }

    case "ADD_LAYER": {
      let next = [...state.present];
      if (action.replaceSlot && action.layer.slot) {
        next = next.filter((l) => l.slot !== action.layer.slot || l.kind === "base");
      }
      if (action.layer.id === PAINT_BASE_LAYER_ID || action.layer.sourceTag === "paint_base") {
        next = [action.layer, ...next.filter((l) => l.id !== PAINT_BASE_LAYER_ID && l.sourceTag !== "paint_base")];
      } else if (action.layer.kind === "base") {
        // Insert editable imported_base directly above paint_base (below sponsors/decals) so new sponsors sit on top
        const hasPaintBase = next.some((l) => l.id === PAINT_BASE_LAYER_ID || l.sourceTag === "paint_base");
        const filtered = next.filter((l) => l.id !== action.layer.id);
        if (hasPaintBase) {
          const pIdx = filtered.findIndex((l) => l.id === PAINT_BASE_LAYER_ID || l.sourceTag === "paint_base");
          filtered.splice(pIdx + 1, 0, action.layer);
          next = filtered;
        } else {
          next = [action.layer, ...filtered];
        }
      } else {
        // Ensure sponsors/decals/text always append ABOVE imported_base & paint_base while preserving user order
        next.push(action.layer);
      }
      return pushHistory(state, next, action.layer.id);
    }

    case "UPDATE_LAYER": {
      const next = state.present.map((l) =>
        l.id === action.id
          ? {
              ...l,
              ...action.patch,
              transform: action.patch.transform ? { ...l.transform, ...action.patch.transform } : l.transform,
            }
          : l,
      );
      return pushHistory(state, next);
    }

    case "UPDATE_LAYER_SILENT": {
      const next = normalizeZIndices(
        state.present.map((l) =>
          l.id === action.id
            ? {
                ...l,
                ...action.patch,
                transform: action.patch.transform ? { ...l.transform, ...action.patch.transform } : l.transform,
              }
            : l,
        ),
      );
      return { ...state, present: next };
    }

    case "COMMIT_HISTORY_SNAPSHOT": {
      const past = [...state.past, normalizeZIndices(action.previousLayers)].slice(-MAX_HISTORY);
      return { ...state, past, future: [] };
    }

    case "REMOVE_LAYER": {
      const target = state.present.find((l) => l.id === action.id);
      if (!target || target.locked || target.id === PAINT_BASE_LAYER_ID || target.sourceTag === "paint_base") {
        return state;
      }
      const next = state.present.filter((l) => l.id !== action.id);
      return pushHistory(state, next, state.selectedLayerId === action.id ? null : state.selectedLayerId);
    }

    case "MOVE_UP": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      if (idx < 0 || idx >= state.present.length - 1) return state;
      const next = [...state.present];
      const [item] = next.splice(idx, 1);
      next.splice(idx + 1, 0, item);
      return pushHistory(state, next, action.id);
    }

    case "MOVE_DOWN": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      const minIdx = state.present[0]?.id === PAINT_BASE_LAYER_ID ? 1 : 0;
      if (idx <= minIdx) return state;
      const next = [...state.present];
      const [item] = next.splice(idx, 1);
      next.splice(idx - 1, 0, item);
      return pushHistory(state, next, action.id);
    }

    case "BRING_TO_FRONT": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      if (idx < 0 || idx === state.present.length - 1) return state;
      const next = [...state.present];
      const [item] = next.splice(idx, 1);
      next.push(item);
      return pushHistory(state, next, action.id);
    }

    case "SEND_TO_BACK": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      const minIdx =
        state.present[0]?.id === PAINT_BASE_LAYER_ID || state.present[0]?.sourceTag === "paint_base"
          ? 1
          : 0;
      if (idx <= minIdx) return state;
      const next = [...state.present];
      const [item] = next.splice(idx, 1);
      next.splice(minIdx, 0, item);
      return pushHistory(state, next, action.id);
    }

    case "REORDER_LAYER": {
      const { fromIndex, toIndex } = action;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.present.length ||
        toIndex >= state.present.length
      ) {
        return state;
      }
      const next = [...state.present];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return pushHistory(state, next, moved.id);
    }

    case "DUPLICATE_LAYER": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      if (idx < 0) return state;
      const src = state.present[idx];
      const clone: StudioLayer = {
        ...src,
        id: `${src.id}-copy-${Date.now().toString(36)}`,
        name: `${src.name} (copia)`,
        locked: false,
        transform: {
          ...src.transform,
          x: Number((src.transform.x + 0.015).toFixed(4)),
          y: Number((src.transform.y + 0.015).toFixed(4)),
        },
      };
      const next = [...state.present];
      next.splice(idx + 1, 0, clone);
      return pushHistory(state, next, clone.id);
    }

    case "MERGE_DOWN": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      if (idx <= 0) return state;
      const top = state.present[idx];
      const below = state.present[idx - 1];
      if (top.locked || below.locked) return state;
      const merged: StudioLayer = {
        ...below,
        id: `merged-${below.id}-${Date.now().toString(36)}`,
        name: `${below.name} + ${top.name}`,
        opacity: Math.max(below.opacity, top.opacity),
        visible: below.visible || top.visible,
        // Preserve top artwork/src if below was solid fill, else keep below src
        src: top.src || below.src,
      };
      const next = [...state.present];
      next.splice(idx - 1, 2, merged);
      return pushHistory(state, next, merged.id);
    }

    case "SET_GHOST_REFERENCE": {
      const idx = state.present.findIndex((l) => l.id === action.id);
      if (idx < 0) return state;
      const next = [...state.present];
      const [item] = next.splice(idx, 1);
      const updated: StudioLayer = {
        ...item,
        ghostReference: action.enabled,
        importedBaseMode: action.enabled ? "ghost_30" : "paint_plus_decals",
        opacity: action.enabled ? 0.3 : 1,
        blendMode: action.enabled ? "source-over" : "multiply",
      };
      if (action.enabled) {
        const insertAt = next[0]?.id === PAINT_BASE_LAYER_ID || next[0]?.sourceTag === "paint_base" ? 1 : 0;
        next.splice(insertAt, 0, updated);
      } else {
        next.splice(idx, 0, updated);
      }
      return pushHistory(state, next, updated.id);
    }

    case "REPLACE_GENERATED_LAYERS": {
      const preserved = state.present.filter((l) => {
        if (l.generatedByAi) return false;
        if (!action.keepExistingBase && l.kind === "base") return false;
        return true;
      });
      const baseIncoming = action.layers.filter((l) => l.kind === "base");
      const upperIncoming = action.layers.filter((l) => l.kind !== "base");
      const next = action.keepExistingBase
        ? [...preserved, ...upperIncoming]
        : [...baseIncoming, ...preserved, ...upperIncoming];
      return pushHistory(state, next, upperIncoming[upperIncoming.length - 1]?.id || next[next.length - 1]?.id || null);
    }

    case "CLEAR_SPONSORS": {
      const next = state.present.filter((l) => l.kind === "base" && !l.generatedByAi);
      return pushHistory(state, next, null);
    }

    case "UNDO": {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: prev,
        future: [state.present, ...state.future].slice(0, MAX_HISTORY),
        selectedLayerId: prev.some((l) => l.id === state.selectedLayerId)
          ? state.selectedLayerId
          : prev[prev.length - 1]?.id || null,
        soloLayerId: null,
      };
    }

    case "REDO": {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: state.future.slice(1),
        selectedLayerId: next.some((l) => l.id === state.selectedLayerId)
          ? state.selectedLayerId
          : next[next.length - 1]?.id || null,
        soloLayerId: null,
      };
    }

    default:
      return state;
  }
}

export function getVisibleRenderLayers(state: LayersHistoryState): StudioLayer[] {
  if (state.soloLayerId) {
    return state.present.filter((l) => l.id === state.soloLayerId);
  }
  return state.present.filter((l) => l.visible);
}

export class StudioLayersStore {
  private state: LayersHistoryState;
  private listeners = new Set<(state: LayersHistoryState) => void>();

  constructor(initialLayers: StudioLayer[] = []) {
    this.state = createInitialLayersState(initialLayers);
  }

  getState(): LayersHistoryState {
    return this.state;
  }

  dispatch(action: LayersAction): LayersHistoryState {
    const next = layersReducer(this.state, action);
    if (next !== this.state) {
      this.state = next;
      for (const listener of this.listeners) {
        listener(this.state);
      }
    }
    return this.state;
  }

  subscribe(listener: (state: LayersHistoryState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  canUndo(): boolean {
    return this.state.past.length > 0;
  }

  canRedo(): boolean {
    return this.state.future.length > 0;
  }
}
