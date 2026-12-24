/**
 * Muntrume Skins Studio · Pure Decal Layers Model (0 external deps).
 * Supports editable zones, transforms, PBR finishes, mirroring, reset, and JSON import/export.
 */

export const DECAL_ZONES = Object.freeze([
  "hood",
  "roof",
  "door_left",
  "door_right",
  "wing",
  "bumper_front",
  "bumper_rear",
  "mirror_left",
  "mirror_right",
  "skirt_left",
  "skirt_right",
]);

export const DECAL_FINISHES = Object.freeze(["default", "gloss", "satin", "matte"]);
export const DECAL_BLEND_MODES = Object.freeze(["source-over", "multiply", "screen", "overlay"]);

const ZONE_SET = new Set(DECAL_ZONES);
const FINISH_SET = new Set(DECAL_FINISHES);
const BLEND_SET = new Set(DECAL_BLEND_MODES);

const OPPOSITE_ZONE = Object.freeze({
  door_left: "door_right",
  door_right: "door_left",
  mirror_left: "mirror_right",
  mirror_right: "mirror_left",
  skirt_left: "skirt_right",
  skirt_right: "skirt_left",
});

function clamp(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function createDecalLayer(input = {}) {
  const src = input && typeof input === "object" ? input : {};
  const t = src.transform && typeof src.transform === "object" ? src.transform : {};
  const zone = typeof src.zone === "string" && ZONE_SET.has(src.zone) ? src.zone : "hood";
  const finish = typeof src.finish === "string" && FINISH_SET.has(src.finish) ? src.finish : "default";
  const blendMode = typeof src.blendMode === "string" && BLEND_SET.has(src.blendMode) ? src.blendMode : "source-over";
  return {
    id: String(src.id || `decal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
    zone,
    transform: {
      x: Number(clamp(t.x, 0, 1, 0.5).toFixed(4)),
      y: Number(clamp(t.y, 0, 1, 0.5).toFixed(4)),
      scaleX: Number(clamp(t.scaleX, 0.05, 4, 1).toFixed(3)),
      scaleY: Number(clamp(t.scaleY, 0.05, 4, 1).toFixed(3)),
      rotation: Number(clamp(t.rotation, -360, 360, 0).toFixed(2)),
    },
    opacity: Number(clamp(src.opacity, 0, 1, 1).toFixed(3)),
    blendMode,
    finish,
    locked: Boolean(src.locked),
    visible: src.visible !== false,
    sourceRef: String(src.sourceRef || ""),
    zIndex: Math.round(clamp(src.zIndex, 0, 999, 0)),
    isText: Boolean(src.isText),
  };
}

export function mirrorDecalLayer(layer) {
  const base = createDecalLayer(layer);
  const opposite = OPPOSITE_ZONE[base.zone];
  if (!opposite) return null;
  return createDecalLayer({
    ...base,
    id: `${base.id}_mirror`,
    zone: opposite,
    transform: {
      ...base.transform,
      x: Number((1 - base.transform.x).toFixed(4)),
      rotation: Number((-base.transform.rotation).toFixed(2)),
      // Keep text readable (never mirror text horizontally)
      scaleX: base.isText ? Math.abs(base.transform.scaleX) : base.transform.scaleX,
    },
  });
}

export function resetDecalLayer(layer, defaultLayer = null) {
  if (defaultLayer) return createDecalLayer(defaultLayer);
  return createDecalLayer({
    id: layer?.id,
    zone: layer?.zone,
    sourceRef: layer?.sourceRef,
    isText: layer?.isText,
    zIndex: layer?.zIndex,
  });
}

export function resetAllToDefault(defaultLayers = []) {
  return (Array.isArray(defaultLayers) ? defaultLayers : []).map((l) => createDecalLayer(l));
}

export function sortDecalLayers(layers = []) {
  return (Array.isArray(layers) ? layers : [])
    .map((l) => createDecalLayer(l))
    .sort((a, b) => a.zIndex - b.zIndex);
}

export function sanitizeDecalProject(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const layers = sortDecalLayers(Array.isArray(src.layers) ? src.layers : []);
  return {
    version: 1,
    carSlug: String(src.carSlug || "").trim(),
    layers,
  };
}

export function exportDecalProjectJson(project) {
  return JSON.stringify(sanitizeDecalProject(project), null, 2);
}

export function importDecalProjectJson(jsonText) {
  try {
    const parsed = JSON.parse(String(jsonText || ""));
    return { ok: true, project: sanitizeDecalProject(parsed) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "invalid_json" };
  }
}
