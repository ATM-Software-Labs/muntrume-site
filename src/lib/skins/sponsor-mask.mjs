/**
 * Non-destructive sponsor masking, zone protection, and clean-export layer stack
 * for skins.muntru.me. Zero dependencies, pure functions.
 */

export const LAYER_KINDS = Object.freeze(["base", "decals", "uv_guide", "preview"]);

export function createCompositorStack(initial = {}) {
  return {
    base: { kind: "base", visible: true, locked: Boolean(initial.baseLocked ?? true), brandProtected: true },
    decals: {
      kind: "decals",
      visible: true,
      locked: false,
      items: Array.isArray(initial.decals) ? initial.decals.map(normalizeDecal) : [],
      masks: Array.isArray(initial.masks) ? initial.masks.map(normalizeMask) : [],
    },
    uv_guide: { kind: "uv_guide", visible: Boolean(initial.showUvGuide ?? false), locked: true },
    preview: { kind: "preview", visible: Boolean(initial.showPreview ?? false), watermark: Boolean(initial.watermark ?? false) },
  };
}

function normalizeDecal(d = {}) {
  return {
    id: String(d.id || "decal"),
    label: String(d.label || d.id || "decal"),
    zone: String(d.zone || "body"),
    visible: d.visible !== false,
    protectedBrand: Boolean(d.protectedBrand ?? false),
    sourceType: d.sourceType === "svg" ? "svg" : "png",
    sourceRef: String(d.sourceRef || ""),
    rotation: Number.isFinite(Number(d.rotation)) ? Number(d.rotation) : 0,
    mirrorX: Boolean(d.mirrorX ?? false),
    keepTextReadable: d.keepTextReadable !== false,
  };
}

function normalizeMask(m = {}) {
  return {
    id: String(m.id || "mask"),
    zone: String(m.zone || "body"),
    mode: m.mode === "restore" ? "restore" : "erase",
    x: Number(m.x) || 0,
    y: Number(m.y) || 0,
    w: Math.max(0, Number(m.w) || 0),
    h: Math.max(0, Number(m.h) || 0),
    active: m.active !== false,
  };
}

export function setSponsorVisibility(stack, decalIdOrLabel, visible) {
  const key = String(decalIdOrLabel || "").toLowerCase();
  const items = stack.decals.items.map((d) => {
    const match = d.id.toLowerCase() === key || d.label.toLowerCase() === key;
    if (!match) return d;
    if (!visible && d.protectedBrand) return d; // never hide protected brand emblem
    return { ...d, visible: Boolean(visible) };
  });
  return { ...stack, decals: { ...stack.decals, items } };
}

export function replaceSponsor(stack, decalIdOrLabel, nextSource) {
  const key = String(decalIdOrLabel || "").toLowerCase();
  const items = stack.decals.items.map((d) => {
    const match = d.id.toLowerCase() === key || d.label.toLowerCase() === key;
    if (!match || d.protectedBrand) return d;
    return {
      ...d,
      sourceRef: String(nextSource?.sourceRef || d.sourceRef),
      sourceType: nextSource?.sourceType === "svg" ? "svg" : "png",
      visible: true,
    };
  });
  return { ...stack, decals: { ...stack.decals, items } };
}

export function addZoneMask(stack, maskInput) {
  const mask = normalizeMask(maskInput);
  return {
    ...stack,
    decals: {
      ...stack.decals,
      masks: [...stack.decals.masks, mask],
    },
  };
}

export function restoreZoneMask(stack, maskId) {
  const masks = stack.decals.masks.map((m) => (m.id === maskId ? { ...m, active: false } : m));
  return { ...stack, decals: { ...stack.decals, masks } };
}

export function transformDecal(stack, decalId, patch = {}) {
  const items = stack.decals.items.map((d) => {
    if (d.id !== decalId) return d;
    const mirrorX = patch.mirrorX !== undefined ? Boolean(patch.mirrorX) : d.mirrorX;
    const keepTextReadable = patch.keepTextReadable !== undefined ? Boolean(patch.keepTextReadable) : d.keepTextReadable;
    return {
      ...d,
      rotation: patch.rotation !== undefined && Number.isFinite(Number(patch.rotation)) ? Number(patch.rotation) : d.rotation,
      mirrorX: keepTextReadable ? false : mirrorX,
      keepTextReadable,
    };
  });
  return { ...stack, decals: { ...stack.decals, items } };
}

/**
 * Returns only the layers that should be baked into the exported TGA/PNG.
 * Excludes uv_guide and preview/watermark by default.
 */
export function resolveExportLayers(stack, options = {}) {
  const includeUvGuide = Boolean(options.includeUvGuide ?? false);
  const includePreview = Boolean(options.includePreview ?? false);
  const layers = [stack.base];
  if (stack.decals.visible) {
    layers.push({
      ...stack.decals,
      items: stack.decals.items.filter((d) => d.visible),
      masks: stack.decals.masks.filter((m) => m.active),
    });
  }
  if (includeUvGuide && stack.uv_guide.visible) layers.push(stack.uv_guide);
  if (includePreview && stack.preview.visible) layers.push(stack.preview);
  return layers;
}
