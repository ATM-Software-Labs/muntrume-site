/**
 * Muntrume Skins Studio · UV Template Slots System (standalone, 0 changes to studio-app.ts).
 *
 * Normalized UV zones (0..1 relative to canvas size) for automatic placement,
 * object-fit: contain scaling, UV rotation, and guaranteed zIndex > legacy-base.
 */
import { COMPOSITION_Z_BANDS, createLayer } from "./layer-stack.mjs";

export const SLOT_IDS = Object.freeze([
  "hood_main",
  "door_left",
  "door_right",
  "rear_wing_top",
  "rear_wing_endplate_l",
  "rear_wing_endplate_r",
  "roof_name",
  "roof_number",
  "quarter_left",
  "quarter_right",
]);

export const DEFAULT_SLOTS = Object.freeze({
  hood_main: { id: "hood_main", label: "Capó principal", x: 0.36, y: 0.14, w: 0.28, h: 0.18, rotationDeg: 0, padding: 0.08 },
  door_left: { id: "door_left", label: "Puerta izquierda", x: 0.14, y: 0.42, w: 0.22, h: 0.14, rotationDeg: 0, padding: 0.08 },
  door_right: { id: "door_right", label: "Puerta derecha", x: 0.64, y: 0.42, w: 0.22, h: 0.14, rotationDeg: 0, padding: 0.08 },
  rear_wing_top: { id: "rear_wing_top", label: "Alerón superior", x: 0.30, y: 0.80, w: 0.40, h: 0.08, rotationDeg: 0, padding: 0.06 },
  rear_wing_endplate_l: { id: "rear_wing_endplate_l", label: "Endplate izq.", x: 0.20, y: 0.80, w: 0.08, h: 0.08, rotationDeg: -90, padding: 0.06 },
  rear_wing_endplate_r: { id: "rear_wing_endplate_r", label: "Endplate der.", x: 0.72, y: 0.80, w: 0.08, h: 0.08, rotationDeg: 90, padding: 0.06 },
  roof_name: { id: "roof_name", label: "Nombre techo", x: 0.40, y: 0.36, w: 0.20, h: 0.05, rotationDeg: 0, padding: 0.06 },
  roof_number: { id: "roof_number", label: "Dorsal techo", x: 0.42, y: 0.42, w: 0.16, h: 0.10, rotationDeg: 0, padding: 0.06 },
  quarter_left: { id: "quarter_left", label: "Aleta trasera izq.", x: 0.16, y: 0.60, w: 0.18, h: 0.12, rotationDeg: 0, padding: 0.08 },
  quarter_right: { id: "quarter_right", label: "Aleta trasera der.", x: 0.66, y: 0.60, w: 0.18, h: 0.12, rotationDeg: 0, padding: 0.08 },
});

export const CAR_SLOT_PROFILES = Object.freeze({
  default: DEFAULT_SLOTS,
  ferrari296gt3: Object.freeze({
    ...DEFAULT_SLOTS,
    hood_main: { ...DEFAULT_SLOTS.hood_main, y: 0.15, w: 0.26, h: 0.17 },
    door_left: { ...DEFAULT_SLOTS.door_left, x: 0.13, y: 0.44, rotationDeg: 0 },
    door_right: { ...DEFAULT_SLOTS.door_right, x: 0.65, y: 0.44, rotationDeg: 0 },
  }),
  fordmustanggt3: Object.freeze({
    ...DEFAULT_SLOTS,
    hood_main: { ...DEFAULT_SLOTS.hood_main, y: 0.12, w: 0.30, h: 0.20 },
    door_left: { ...DEFAULT_SLOTS.door_left, x: 0.15, y: 0.43, rotationDeg: 0 },
    door_right: { ...DEFAULT_SLOTS.door_right, x: 0.63, y: 0.43, rotationDeg: 0 },
  }),
  porsche992gt3r: Object.freeze({
    ...DEFAULT_SLOTS,
    hood_main: { ...DEFAULT_SLOTS.hood_main, y: 0.16, w: 0.24, h: 0.16 },
    door_left: { ...DEFAULT_SLOTS.door_left, x: 0.14, y: 0.41, rotationDeg: 0 },
    door_right: { ...DEFAULT_SLOTS.door_right, x: 0.64, y: 0.41, rotationDeg: 0 },
  }),
  mclaren720sgt3: Object.freeze({
    ...DEFAULT_SLOTS,
    hood_main: { ...DEFAULT_SLOTS.hood_main, y: 0.15, w: 0.25, h: 0.16 },
    door_left: { ...DEFAULT_SLOTS.door_left, x: 0.12, y: 0.45, rotationDeg: 0 },
    door_right: { ...DEFAULT_SLOTS.door_right, x: 0.66, y: 0.45, rotationDeg: 0 },
  }),
});

export function getCarSlotProfile(carSlug) {
  const key = String(carSlug || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return CAR_SLOT_PROFILES[key] || CAR_SLOT_PROFILES.default;
}

export function placeAssetInSlot(
  slot,
  asset = {},
  {
    canvasWidth = 2048,
    canvasHeight = 2048,
    scalePct = 100,
    offsetX = 0,
    offsetY = 0,
    fineRotationDeg = 0,
    order = 0,
    color = "#ffffff",
    fontFamily = "Inter, sans-serif",
  } = {},
) {
  if (!slot || typeof slot !== "object") {
    throw new Error("Valid slot descriptor is required");
  }
  const pad = Math.max(0, Math.min(0.4, Number(slot.padding ?? 0.08)));
  const boxW = slot.w * canvasWidth * (1 - 2 * pad);
  const boxH = slot.h * canvasHeight * (1 - 2 * pad);

  const assetW = Math.max(1, Number(asset.width || boxW));
  const assetH = Math.max(1, Number(asset.height || boxH));
  const containScale = Math.min(boxW / assetW, boxH / assetH) * (Math.max(10, Number(scalePct) || 100) / 100);

  const centerX = (slot.x + slot.w / 2) * canvasWidth + (Number(offsetX) || 0);
  const centerY = (slot.y + slot.h / 2) * canvasHeight + (Number(offsetY) || 0);
  const rotation = (Number(slot.rotationDeg) || 0) + (Number(fineRotationDeg) || 0);

  const layer = createLayer({
    id: `slot_${slot.id}`,
    label: slot.label || slot.id,
    kind: "logo",
    visible: true,
    opacity: 1,
    order,
    transform: { x: Math.round(centerX), y: Math.round(centerY), scale: Number(containScale.toFixed(4)), rotation },
    meta: {
      slotId: slot.id,
      assetType: asset.type === "text" ? "text" : "image",
      src: asset.src || null,
      text: asset.text || null,
      color,
      fontFamily,
      mirrorX: false,
    },
  });

  return {
    ...layer,
    zIndex: COMPOSITION_Z_BANDS.logo + layer.order,
  };
}

export function getOppositeSlotId(slotId) {
  const map = {
    door_left: "door_right",
    door_right: "door_left",
    quarter_left: "quarter_right",
    quarter_right: "quarter_left",
    rear_wing_endplate_l: "rear_wing_endplate_r",
    rear_wing_endplate_r: "rear_wing_endplate_l",
  };
  return map[slotId] || null;
}

export function mirrorSlotToOpposite(slotId, asset, carSlug, options = {}) {
  const oppId = getOppositeSlotId(slotId);
  if (!oppId) return null;
  const profile = getCarSlotProfile(carSlug);
  const oppSlot = profile[oppId];
  if (!oppSlot) return null;
  return placeAssetInSlot(oppSlot, asset, options);
}

/**
 * Repairs NaN, Infinity, <= 0 dimensions, and invalid zIndex values safely
 * instead of throwing during render or export.
 */
export function sanitizeLayer(layer, { canvasWidth = 2048, canvasHeight = 2048 } = {}) {
  const src = layer && typeof layer === "object" ? layer : {};
  const isLegacy = src.kind === "legacy-base";
  const finite = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
  const rawZ = finite(src.zIndex, isLegacy ? 0 : COMPOSITION_Z_BANDS.logo);
  const safeZ = isLegacy ? 0 : Math.max(10, rawZ);
  const t = src.transform && typeof src.transform === "object" ? src.transform : {};
  const safeScale = Math.max(0.05, Math.min(20, finite(t.scale, 1)));

  return {
    ...src,
    id: String(src.id || "layer_safe"),
    kind: isLegacy ? "legacy-base" : (src.kind || "logo"),
    locked: typeof src.locked === "boolean" ? src.locked : true,
    snapToGrid: Boolean(src.snapToGrid),
    mirrorPartnerId: src.mirrorPartnerId ? String(src.mirrorPartnerId) : getOppositeSlotId(src.meta?.slotId),
    zIndex: safeZ,
    transform: {
      x: finite(t.x, Math.round(canvasWidth / 2)),
      y: finite(t.y, Math.round(canvasHeight / 2)),
      w: finite(t.w, 128) > 0 ? finite(t.w, 128) : 128,
      h: finite(t.h, 128) > 0 ? finite(t.h, 128) : 128,
      scale: safeScale,
      rotation: finite(t.rotation, 0),
      flipX: Boolean(t.flipX),
      flipY: Boolean(t.flipY),
    },
  };
}

export function setAllLocks(layers = [], locked = true) {
  return (Array.isArray(layers) ? layers : []).map((l) => ({ ...l, locked: Boolean(locked) }));
}

export function snapAngle(rotationDeg, { shiftKey = false, step = 15 } = {}) {
  const deg = Number.isFinite(Number(rotationDeg)) ? Number(rotationDeg) : 0;
  return shiftKey ? Math.round(deg / step) * step : deg;
}

export function validatePreExport(layers = [], { canvasWidth = 2048, canvasHeight = 2048 } = {}) {
  const sanitized = (Array.isArray(layers) ? layers : []).map((l) =>
    sanitizeLayer(l, { canvasWidth, canvasHeight })
  );
  sanitized.sort((a, b) => a.zIndex - b.zIndex);
  return {
    ok: canvasWidth > 0 && canvasHeight > 0,
    count: sanitized.length,
    layers: sanitized,
  };
}
