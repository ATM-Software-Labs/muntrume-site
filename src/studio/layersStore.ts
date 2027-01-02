/**
 * Muntrume Motorsport · Full Layer Stack Store with Immutable Reducer, Blend Modes, Ghost Reference & Undo/Redo.
 * 100% local-first (IndexedDB / localStorage compatible).
 */

export type StudioLayerKind = "base" | "stripe" | "sponsor" | "number" | "decal" | "overlay";

export type PaintFinishType = "matte" | "satin" | "gloss" | "metallic" | "chrome" | "carbon";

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
  stripeConfig?: StudioStripeConfig;
  assetWidth?: number;
  assetHeight?: number;
  assetFile?: string;
  sourceTag?: "liveryhaus" | "mmt" | "imsa" | "brand" | "imported" | "ai";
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

export function createInitialLayersState(initialLayers: StudioLayer[] = []): LayersHistoryState {
  return {
    past: [],
    present: initialLayers,
    future: [],
    selectedLayerId: initialLayers.length > 0 ? initialLayers[initialLayers.length - 1].id : null,
    soloLayerId: null,
  };
}

function pushHistory(state: LayersHistoryState, nextLayers: StudioLayer[], nextSelectedId?: string | null): LayersHistoryState {
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  const selectedLayerId =
    nextSelectedId !== undefined
      ? nextSelectedId
      : state.selectedLayerId && nextLayers.some((l) => l.id === state.selectedLayerId)
        ? state.selectedLayerId
        : nextLayers.length > 0
          ? nextLayers[nextLayers.length - 1].id
          : null;
  const soloLayerId =
    state.soloLayerId && nextLayers.some((l) => l.id === state.soloLayerId) ? state.soloLayerId : null;
  return {
    past,
    present: nextLayers,
    future: [],
    selectedLayerId,
    soloLayerId,
  };
}

export function layersReducer(state: LayersHistoryState, action: LayersAction): LayersHistoryState {
  switch (action.type) {
    case "INIT":
      return {
        past: [],
        present: [...action.layers],
        future: [],
        selectedLayerId: action.selectedLayerId ?? (action.layers[action.layers.length - 1]?.id || null),
        soloLayerId: null,
      };

    case "SELECT_LAYER":
      return { ...state, selectedLayerId: action.id };

    case "TOGGLE_SOLO":
      return { ...state, soloLayerId: state.soloLayerId === action.id ? null : action.id };

    case "ADD_LAYER": {
      let next = [...state.present];
      if (action.replaceSlot && action.layer.slot) {
        next = next.filter((l) => l.slot !== action.layer.slot || l.kind === "base");
      }
      if (action.layer.kind === "base") {
        // Insert editable imported_base at the bottom (below sponsors/decals) so new sponsors sit on top
        next = [action.layer, ...next.filter((l) => l.id !== action.layer.id)];
      } else if (action.insertAboveImportedBase !== false) {
        // Ensure sponsors/decals/text always append ABOVE imported_base while preserving user order
        next.push(action.layer);
      } else {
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

    case "REMOVE_LAYER": {
      const target = state.present.find((l) => l.id === action.id);
      if (!target || target.locked) return state;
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
      if (idx <= 0) return state;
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
      if (idx <= 0) return state;
      const next = [...state.present];
      const [item] = next.splice(idx, 1);
      next.unshift(item);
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
        opacity: action.enabled ? 0.32 : 1,
        blendMode: "source-over",
      };
      if (action.enabled) {
        // Place translucent tracing reference at the very bottom beneath editable layers
        next.unshift(updated);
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
