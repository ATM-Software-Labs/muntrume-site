/**
 * Muntrume Skins Studio · Explicit Layer Stack Model (standalone, 0 changes to studio-app.ts).
 *
 * Supports:
 * - Kinds: "legacy-base" | "logo" | "package" | "mask"
 * - Migrating old flattened skins as a "legacy-base" layer (order 0)
 * - Non-destructive "mask" layers on top of "legacy-base" to hide/clean old logos 1-by-1
 * - Stackable official "package" layers (IMSA, Ferrari Logos, etc.) with add/remove/reorder
 * - JSON serialization/deserialization for IndexedDB persistence
 */

export const LAYER_KINDS = Object.freeze(["legacy-base", "logo", "package", "mask"]);

export const COMPOSITION_Z_BANDS = Object.freeze({
  "legacy-base": 0,
  mask: 100,
  package: 200,
  logo: 300,
});

/**
 * Guarantees fixed export/render composition order:
 *   legacy-base (0) -> mask (100) -> package (200) -> logo/decal/dorsal/sponsor (300)
 * Never lets an imported legacy TGA/PNG/PSD or package overwrite overlay layers.
 */
export function resolveCompositionOrder(layers = []) {
  return [...(Array.isArray(layers) ? layers : [])]
    .map((l, idx) => {
      const band = COMPOSITION_Z_BANDS[l?.kind] ?? COMPOSITION_Z_BANDS.logo;
      const localOrder = Number.isFinite(Number(l?.order)) ? Number(l.order) : idx;
      return {
        ...l,
        zIndex: band + localOrder,
      };
    })
    .sort((a, b) => a.zIndex - b.zIndex);
}

export function createLayer({
  id,
  label = "Layer",
  kind = "logo",
  visible = true,
  opacity = 1,
  blendMode = "normal",
  order = 0,
  transform = null,
  meta = null,
} = {}) {
  const safeKind = LAYER_KINDS.includes(kind) ? kind : "logo";
  const safeOpacity = Math.max(0, Math.min(1, Number.isFinite(Number(opacity)) ? Number(opacity) : 1));
  return {
    id: String(id || `layer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
    label: String(label || safeKind),
    kind: safeKind,
    visible: visible !== false,
    opacity: safeOpacity,
    blendMode: String(blendMode || "normal"),
    order: Number.isFinite(Number(order)) ? Number(order) : 0,
    transform: transform && typeof transform === "object"
      ? {
          x: Number(transform.x || 0),
          y: Number(transform.y || 0),
          scale: Number(transform.scale ?? 1) || 1,
          rotation: Number(transform.rotation || 0),
        }
      : { x: 0, y: 0, scale: 1, rotation: 0 },
    ...(meta && typeof meta === "object" ? { meta } : {}),
  };
}

function normalizeOrders(layers) {
  return [...layers]
    .sort((a, b) => a.order - b.order)
    .map((layer, index) => ({ ...layer, order: index }));
}

export function migrateLegacySkin(legacy = {}) {
  if (Array.isArray(legacy?.layers) && legacy.layers.length > 0) {
    return normalizeOrders(legacy.layers.map((l, i) => createLayer({ ...l, order: l.order ?? i })));
  }
  return [
    createLayer({
      id: legacy?.id || "legacy-base-0",
      label: legacy?.label || "Legacy Base Skin",
      kind: "legacy-base",
      visible: true,
      opacity: 1,
      blendMode: "normal",
      order: 0,
      meta: legacy?.src ? { src: String(legacy.src) } : null,
    }),
  ];
}

export function addLayer(layers = [], spec = {}) {
  const base = normalizeOrders(layers);
  const next = createLayer({ ...spec, order: base.length });
  return normalizeOrders([...base, next]);
}

export function addMaskLayer(layers = [], { id, label = "Mask / Retouch", meta = null } = {}) {
  return addLayer(layers, { id, label, kind: "mask", blendMode: "normal", meta });
}

export function addPackageLayer(layers = [], { id, label = "Official Package", packageKey = "", meta = null } = {}) {
  return addLayer(layers, {
    id,
    label,
    kind: "package",
    meta: { ...(meta || {}), packageKey: String(packageKey || ""), stackable: true },
  });
}

export function removeLayer(layers = [], layerId) {
  return normalizeOrders((layers || []).filter((l) => l.id !== String(layerId)));
}

/**
 * Adds a quick overlay item ("upload" | "mmt" | "muntru" | "text") strictly above legacy-base
 * and returns the auto-selected layer id.
 */
export function addQuickOverlayLayer(
  layers = [],
  { id, preset = "upload", label, src = null, text = null } = {},
) {
  const defaultLabels = {
    upload: "Uploaded Logo",
    mmt: "MMT Logo",
    muntru: "muntru.me",
    text: "Text Layer",
  };
  const layerId = String(id || `overlay_${preset}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const nextLayers = addLayer(layers, {
    id: layerId,
    label: label || defaultLabels[preset] || "Overlay Layer",
    kind: "logo",
    meta: { preset, src, text },
  });
  return {
    layers: resolveCompositionOrder(nextLayers),
    selectedId: layerId,
  };
}

/**
 * Adds a non-destructive erase/patch mask layer over legacy-base (e.g. roof_name flags).
 */
export function addErasePatchMask(
  layers = [],
  { id, slotId = "roof_name", brushSize = 48, hardness = 0.85, fillColor = null } = {},
) {
  const maskId = String(id || `mask_${slotId}_${Date.now()}`);
  const nextLayers = addMaskLayer(layers, {
    id: maskId,
    label: `Patch / Erase (${slotId})`,
    meta: {
      slotId,
      mode: fillColor ? "patch" : "erase",
      brushSize: Math.max(4, Math.min(512, Number(brushSize) || 48)),
      hardness: Math.max(0, Math.min(1, Number(hardness) || 0.85)),
      fillColor,
    },
  });
  return {
    layers: resolveCompositionOrder(nextLayers),
    selectedId: maskId,
  };
}

/**
 * Removes mask/patch layers (for a specific slotId or all) to restore legacy-base untouched.
 */
export function restoreBaseMasks(layers = [], slotId = null) {
  return normalizeOrders(
    (layers || []).filter((l) => {
      if (l.kind !== "mask") return true;
      if (!slotId) return false;
      return l.meta?.slotId !== slotId;
    })
  );
}

export const MONOCHROME_PRESETS = Object.freeze({
  white: "#FFFFFF",
  "matte-black": "#14161A",
  "team-accent": "#E1251B",
});

/**
 * Bounded recent-logo tray for reusing sponsors across hood/doors/wing.
 */
export function createRecentLogoTray(maxItems = 12) {
  const cap = Math.max(1, Number(maxItems) || 12);
  let items = [];
  return {
    add(entry) {
      if (!entry || !entry.id) return items;
      items = [entry, ...items.filter((i) => i.id !== entry.id)].slice(0, cap);
      return items;
    },
    list() {
      return [...items];
    },
    clear() {
      items = [];
    },
  };
}

/**
 * Before/After view filter comparing untouched legacy-base vs masks + overlays.
 */
export function computeBeforeAfterState(layers = [], { showBefore = false } = {}) {
  const list = Array.isArray(layers) ? layers : [];
  return {
    mode: showBefore ? "before" : "after",
    layers: showBefore ? list.filter((l) => l.kind === "legacy-base") : resolveCompositionOrder(list),
  };
}

/**
 * Clones a layer stack into a fresh variant id before destructive cleanup.
 */
export function cloneToCleanVariant(layers = [], newVariantId = `variant_${Date.now()}`) {
  const copy = JSON.parse(JSON.stringify(Array.isArray(layers) ? layers : []));
  return {
    id: String(newVariantId),
    layers: normalizeOrders(copy),
  };
}

/**
 * Heuristic element classifier (zero external deps, browser & Node safe).
 */
export function classifyElementKind(input = {}) {
  const name = `${input.label || ""} ${input.src || ""} ${input.text || ""} ${input.kind || ""}`.toLowerCase();
  if (input.kind === "mask" || /mask|patch|erase/.test(name)) return "mask";
  if (/watermark|sample|draft/.test(name)) return "watermark";
  if (/flag|bandera|spain|esp|eu\b/.test(name)) return "flag";
  if (/badge|imsa|number|dorsal|plate/.test(name)) return "badge";
  if (input.text || /text|name|nombre|muntru\.me/.test(name)) return "text";
  return "logo";
}

export function reorderLayer(layers = [], layerId, newOrder) {
  const list = normalizeOrders(layers);
  const idx = list.findIndex((l) => l.id === String(layerId));
  if (idx === -1) return list;
  const [item] = list.splice(idx, 1);
  const target = Math.max(0, Math.min(list.length, Number(newOrder) || 0));
  list.splice(target, 0, item);
  return list.map((l, i) => ({ ...l, order: i }));
}

export function serializeLayerStack(layers = []) {
  return JSON.stringify({ version: 1, layers: normalizeOrders(layers) });
}

export function deserializeLayerStack(json) {
  const parsed = typeof json === "string" ? JSON.parse(json) : json;
  return migrateLegacySkin(parsed);
}

/**
 * Undo/Redo history stack protecting legacy-base from silent destructive mutation.
 */
export function createLayerHistory(initialLayers = [], maxDepth = 30) {
  const cap = Math.max(1, Number(maxDepth) || 30);
  let past = [];
  let present = normalizeOrders(initialLayers);
  let future = [];

  return {
    current() {
      return present;
    },
    commit(nextLayers, { allowLegacyRemoval = false } = {}) {
      const hadLegacy = present.some((l) => l.kind === "legacy-base");
      const hasLegacy = (nextLayers || []).some((l) => l.kind === "legacy-base");
      if (hadLegacy && !hasLegacy && !allowLegacyRemoval) {
        throw new Error("Cannot silently remove legacy-base layer; use mask layers or allowLegacyRemoval.");
      }
      past.push(present);
      if (past.length > cap) past.shift();
      present = normalizeOrders(nextLayers);
      future = [];
      return present;
    },
    undo() {
      if (past.length === 0) return present;
      future.push(present);
      present = past.pop();
      return present;
    },
    redo() {
      if (future.length === 0) return present;
      past.push(present);
      present = future.pop();
      return present;
    },
    canUndo() {
      return past.length > 0;
    },
    canRedo() {
      return future.length > 0;
    },
  };
}
