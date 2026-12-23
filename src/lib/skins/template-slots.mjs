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

export const LIVERY_PRESETS = Object.freeze({
  clean: Object.freeze({ id: "clean", label: "Clean (sin chevrones)", hoodChevrons: false, sideBand: false, offsetAccent: false }),
  "endurance-band": Object.freeze({ id: "endurance-band", label: "Endurance Band", hoodChevrons: false, sideBand: true, offsetAccent: false }),
  "offset-accent": Object.freeze({ id: "offset-accent", label: "Offset Accent", hoodChevrons: false, sideBand: false, offsetAccent: true }),
});

export function getLiveryPreset(carSlug, presetId = "clean") {
  const preset = LIVERY_PRESETS[presetId] || LIVERY_PRESETS.clean;
  return {
    ...preset,
    carSlug: String(carSlug || "default").toLowerCase().replace(/[^a-z0-9]/g, "") || "default",
  };
}

/**
 * Returns a fast review summary: guides hidden by default + occupied vs empty slot IDs.
 */
export function buildReviewSheet(layers = [], slots = DEFAULT_SLOTS, { guidesVisible = false } = {}) {
  const allSlotIds = Object.keys(slots || DEFAULT_SLOTS);
  const occupied = new Set(
    (Array.isArray(layers) ? layers : [])
      .filter((l) => l && l.visible !== false && l.meta?.slotId)
      .map((l) => String(l.meta.slotId))
  );
  return {
    guidesVisible: Boolean(guidesVisible),
    occupiedSlots: allSlotIds.filter((id) => occupied.has(id)),
    emptySlots: allSlotIds.filter((id) => !occupied.has(id)),
    totalSlots: allSlotIds.length,
  };
}

export const LIVERY_BASES = Object.freeze({
  "factory-works": Object.freeze({ id: "factory-works", label: "Factory Works", hoodChevrons: false, contrast: "high" }),
  "asymmetric-aero": Object.freeze({ id: "asymmetric-aero", label: "Asymmetric Aero", hoodChevrons: false, contrast: "high" }),
  "endurance-split": Object.freeze({ id: "endurance-split", label: "Endurance Split", hoodChevrons: false, contrast: "medium" }),
  "stealth-carbon": Object.freeze({ id: "stealth-carbon", label: "Stealth Carbon", hoodChevrons: false, contrast: "high" }),
});

export function getLiveryBase(carSlug, baseId = "factory-works") {
  const key = String(carSlug || "default").toLowerCase().replace(/[^a-z0-9]/g, "") || "default";
  const base = LIVERY_BASES[baseId] || LIVERY_BASES["factory-works"];
  return { ...base, carSlug: key };
}

/**
 * Non-blocking pre-export quality audit for .tga / .png skins.
 */
export function buildExportAudit(
  layers = [],
  slots = DEFAULT_SLOTS,
  { guidesVisible = false, criticalSlots = ["hood_main", "door_left", "door_right"] } = {},
) {
  const list = Array.isArray(layers) ? layers : [];
  const warnings = [];
  if (guidesVisible) warnings.push("guides_visible");
  for (const l of list) {
    if (!l) continue;
    if (l.opacity === 0 && l.locked) warnings.push(`invisible_locked:${l.id}`);
    if (l.meta?.mirrorX === true && (l.meta?.slotId === "door_left" || l.meta?.slotId === "door_right")) {
      warnings.push(`mirrored_side:${l.meta.slotId}`);
    }
  }
  const review = buildReviewSheet(list, slots, { guidesVisible });
  for (const crit of criticalSlots) {
    if (!review.occupiedSlots.includes(crit)) {
      warnings.push(`empty_critical:${crit}`);
    }
  }
  return {
    ok: warnings.length === 0,
    canForceExport: true,
    warnings,
    review,
  };
}

export const DEFAULT_KEEP_OUT_ZONES = Object.freeze([
  Object.freeze({ id: "imsa_number_left", label: "IMSA Number L", x: 0.14, y: 0.42, w: 0.08, h: 0.08, active: true }),
  Object.freeze({ id: "imsa_number_right", label: "IMSA Number R", x: 0.78, y: 0.42, w: 0.08, h: 0.08, active: true }),
  Object.freeze({ id: "oem_hood_badge", label: "OEM Hood Badge", x: 0.46, y: 0.14, w: 0.08, h: 0.06, active: true }),
]);

export function getKeepOutZones(carSlug) {
  const key = String(carSlug || "default").toLowerCase().replace(/[^a-z0-9]/g, "") || "default";
  return DEFAULT_KEEP_OUT_ZONES.map((z) => ({ ...z, carSlug: key }));
}

function rectsOverlap(a, b, margin = 0) {
  return (
    a.x - margin < b.x + b.w &&
    a.x + a.w + margin > b.x &&
    a.y - margin < b.y + b.h &&
    a.y + a.h + margin > b.y
  );
}

/**
 * Detects AABB collision against active keepOutZones and adjusts scale/position safely
 * without ever throwing. Coordinates for zones are normalized 0..1.
 */
export function autoFitOutsideKeepOut(
  layer,
  slot,
  keepOutZones = DEFAULT_KEEP_OUT_ZONES,
  { canvasWidth = 2048, canvasHeight = 2048, margin = 0.015, minScale = 0.25 } = {},
) {
  try {
    if (!layer || !slot) {
      return { layer, adjusted: false, reason: "missing_input" };
    }
    const zones = (Array.isArray(keepOutZones) ? keepOutZones : []).filter((z) => z && z.active !== false);
    if (zones.length === 0) {
      return { layer, adjusted: false, reason: "no_active_zones" };
    }

    const t = layer.transform || { x: (slot.x + slot.w / 2) * canvasWidth, y: (slot.y + slot.h / 2) * canvasHeight, w: slot.w * canvasWidth, h: slot.h * canvasHeight, scale: 1 };
    const toNormRect = (scale, cx, cy) => {
      const rw = ((Number(t.w) || slot.w * canvasWidth) * scale) / canvasWidth;
      const rh = ((Number(t.h) || slot.h * canvasHeight) * scale) / canvasHeight;
      return { x: cx / canvasWidth - rw / 2, y: cy / canvasHeight - rh / 2, w: rw, h: rh };
    };

    let scale = Math.max(minScale, Number(t.scale) || 1);
    let cx = Number(t.x) || (slot.x + slot.w / 2) * canvasWidth;
    let cy = Number(t.y) || (slot.y + slot.h / 2) * canvasHeight;

    const hitsAny = (rect) => zones.some((z) => rectsOverlap(rect, z, margin));
    if (!hitsAny(toNormRect(scale, cx, cy))) {
      return { layer, adjusted: false, reason: "no_collision" };
    }

    // 1) Try shrinking slightly down to minScale
    while (scale > minScale) {
      scale = Math.max(minScale, Number((scale * 0.9).toFixed(4)));
      if (!hitsAny(toNormRect(scale, cx, cy))) {
        return {
          layer: { ...layer, transform: { ...t, scale, x: Math.round(cx), y: Math.round(cy) } },
          adjusted: true,
          reason: "scaled_to_fit",
        };
      }
    }

    // 2) Try nudging downward inside the slot away from the keep-out zone
    const maxShift = slot.h * canvasHeight * 0.35;
    for (const dy of [maxShift * 0.5, maxShift, -maxShift * 0.5, -maxShift]) {
      const tryCy = cy + dy;
      if (!hitsAny(toNormRect(scale, cx, tryCy))) {
        return {
          layer: { ...layer, transform: { ...t, scale, x: Math.round(cx), y: Math.round(tryCy) } },
          adjusted: true,
          reason: "shifted_to_fit",
        };
      }
    }

    return {
      layer: { ...layer, transform: { ...t, scale, x: Math.round(cx), y: Math.round(cy) } },
      adjusted: true,
      reason: "clamped_min_scale",
    };
  } catch {
    return { layer, adjusted: false, reason: "error_fallback" };
  }
}

export const DEAD_ZONES_BY_CAR = Object.freeze({
  default: Object.freeze([
    Object.freeze({ id: "hood_vent", label: "Toma capó", x: 0.44, y: 0.22, w: 0.12, h: 0.05 }),
    Object.freeze({ id: "tow_hook_f", label: "Gancho delantero", x: 0.48, y: 0.08, w: 0.04, h: 0.03 }),
  ]),
  ferrari296gt3: Object.freeze([
    Object.freeze({ id: "hood_vent_l", label: "Rejilla capó I", x: 0.39, y: 0.21, w: 0.07, h: 0.06 }),
    Object.freeze({ id: "hood_vent_r", label: "Rejilla capó D", x: 0.54, y: 0.21, w: 0.07, h: 0.06 }),
    Object.freeze({ id: "engine_louvers", label: "Motor / Louvers", x: 0.43, y: 0.62, w: 0.14, h: 0.12 }),
    Object.freeze({ id: "tow_hook_f", label: "Gancho delantero", x: 0.48, y: 0.08, w: 0.04, h: 0.03 }),
  ]),
  fordmustanggt3: Object.freeze([
    Object.freeze({ id: "hood_extractors", label: "Extractores capó", x: 0.42, y: 0.19, w: 0.16, h: 0.07 }),
    Object.freeze({ id: "hood_latches", label: "Cierres capó", x: 0.35, y: 0.14, w: 0.30, h: 0.02 }),
  ]),
  porsche992gt3r: Object.freeze([
    Object.freeze({ id: "hood_duct", label: "Conducto frontal", x: 0.44, y: 0.19, w: 0.12, h: 0.06 }),
    Object.freeze({ id: "engine_grille", label: "Rejilla motor", x: 0.42, y: 0.66, w: 0.16, h: 0.10 }),
  ]),
  mclaren720sgt3: Object.freeze([
    Object.freeze({ id: "hood_aero_l", label: "Toma aero I", x: 0.38, y: 0.20, w: 0.08, h: 0.05 }),
    Object.freeze({ id: "hood_aero_r", label: "Toma aero D", x: 0.54, y: 0.20, w: 0.08, h: 0.05 }),
  ]),
});

export function getDeadZones(carSlug) {
  const key = String(carSlug || "default").toLowerCase().replace(/[^a-z0-9]/g, "") || "default";
  return (DEAD_ZONES_BY_CAR[key] || DEAD_ZONES_BY_CAR.default).map((z) => ({ ...z, carSlug: key }));
}

/**
 * Evaluates a layer placement against both keepOutZones and mechanical deadZones,
 * returning { rect, overlapsDeadZone, overlapsKeepOut, warnings } without throwing.
 */
export function findSafePlacement(
  slot,
  layer,
  { keepOutZones = DEFAULT_KEEP_OUT_ZONES, deadZones = DEAD_ZONES_BY_CAR.default, margin = 0.01, canvasWidth = 2048, canvasHeight = 2048 } = {},
) {
  const t = layer?.transform || {};
  const cx = Number(t.x ?? (slot.x + slot.w / 2) * canvasWidth);
  const cy = Number(t.y ?? (slot.y + slot.h / 2) * canvasHeight);
  const scale = Number(t.scale ?? 1) || 1;
  const rw = ((Number(t.w) || slot.w * canvasWidth) * scale) / canvasWidth;
  const rh = ((Number(t.h) || slot.h * canvasHeight) * scale) / canvasHeight;
  const rect = { x: cx / canvasWidth - rw / 2, y: cy / canvasHeight - rh / 2, w: rw, h: rh };

  const deadHits = (Array.isArray(deadZones) ? deadZones : []).filter((z) => rectsOverlap(rect, z, margin));
  const keepHits = (Array.isArray(keepOutZones) ? keepOutZones : []).filter((z) => z.active !== false && rectsOverlap(rect, z, margin));

  const warnings = [
    ...deadHits.map((z) => `dead_zone:${z.id}`),
    ...keepHits.map((z) => `keep_out:${z.id}`),
  ];

  return {
    rect,
    overlapsDeadZone: deadHits.length > 0,
    overlapsKeepOut: keepHits.length > 0,
    warnings,
  };
}
