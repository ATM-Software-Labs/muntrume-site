import assert from "node:assert/strict";
import test from "node:test";
import { COMPOSITION_Z_BANDS } from "./layer-stack.mjs";
import {
  DEAD_ZONES_BY_CAR,
  DEFAULT_KEEP_OUT_ZONES,
  LIVERY_BASES,
  LIVERY_PRESETS,
  SLOT_IDS,
  autoFitOutsideKeepOut,
  buildExportAudit,
  buildReviewSheet,
  findSafePlacement,
  getCarSlotProfile,
  getDeadZones,
  getKeepOutZones,
  getLiveryBase,
  getLiveryPreset,
  mirrorSlotToOpposite,
  placeAssetInSlot,
  sanitizeLayer,
  setAllLocks,
  snapAngle,
  validatePreExport,
} from "./template-slots.mjs";

test("getCarSlotProfile returns calibrated cars and falls back to default", () => {
  const ferrari = getCarSlotProfile("ferrari296gt3");
  assert.equal(Object.keys(ferrari).length, SLOT_IDS.length);
  const fallback = getCarSlotProfile("unknown_future_car");
  assert.deepEqual(fallback, getCarSlotProfile("default"));
});

test("placeAssetInSlot computes object-fit contain scale and keeps zIndex above legacy-base", () => {
  const profile = getCarSlotProfile("porsche992gt3r");
  const layer = placeAssetInSlot(profile.hood_main, { type: "image", width: 1000, height: 500, src: "logo.png" }, {
    canvasWidth: 2048,
    canvasHeight: 2048,
    order: 2,
  });
  assert.equal(layer.kind, "logo");
  assert.ok(layer.zIndex >= COMPOSITION_Z_BANDS.logo);
  assert.ok(layer.zIndex > COMPOSITION_Z_BANDS["legacy-base"]);
  assert.ok(layer.transform.scale > 0 && layer.transform.scale < 1);
  assert.equal(layer.meta.mirrorX, false);
});

test("mirrorSlotToOpposite syncs left and right side slots without mirroring text backwards", () => {
  const right = mirrorSlotToOpposite(
    "door_left",
    { type: "text", text: "MUNTRUME", width: 400, height: 100 },
    "mclaren720sgt3"
  );
  assert.equal(right.meta.slotId, "door_right");
  assert.equal(right.meta.mirrorX, false);
  assert.equal(right.meta.text, "MUNTRUME");
});

test("sanitizeLayer, lock toggles, snapAngle, and validatePreExport harden skin editing", () => {
  const broken = sanitizeLayer({
    id: "bad",
    kind: "logo",
    zIndex: -5,
    transform: { x: NaN, y: Infinity, w: 0, h: -10, scale: 0, rotation: 22 },
  });
  assert.equal(broken.locked, true);
  assert.equal(broken.zIndex, 10);
  assert.equal(broken.transform.x, 1024);
  assert.equal(broken.transform.w, 128);
  assert.equal(broken.transform.scale, 0.05);

  const unlocked = setAllLocks([broken], false);
  assert.equal(unlocked[0].locked, false);
  assert.equal(snapAngle(23, { shiftKey: true, step: 15 }), 30);

  const report = validatePreExport([broken, { id: "base", kind: "legacy-base", zIndex: 999 }]);
  assert.equal(report.ok, true);
  assert.equal(report.layers[0].kind, "legacy-base");
  assert.equal(report.layers[0].zIndex, 0);
});

test("liveryPresets avoid forced hood chevrons and buildReviewSheet defaults guidesVisible=false", () => {
  assert.deepEqual(Object.keys(LIVERY_PRESETS), ["clean", "endurance-band", "offset-accent"]);
  const preset = getLiveryPreset("ferrari296gt3", "clean");
  assert.equal(preset.hoodChevrons, false);
  assert.equal(preset.carSlug, "ferrari296gt3");

  const review = buildReviewSheet([{ visible: true, meta: { slotId: "hood_main" } }]);
  assert.equal(review.guidesVisible, false);
  assert.deepEqual(review.occupiedSlots, ["hood_main"]);
  assert.equal(review.emptySlots.length, SLOT_IDS.length - 1);
});

test("LIVERY_BASES and buildExportAudit validate bases and non-blocking export warnings", () => {
  assert.equal(Object.keys(LIVERY_BASES).length, 4);
  assert.equal(getLiveryBase("porsche992gt3r", "stealth-carbon").hoodChevrons, false);

  const audit = buildExportAudit(
    [{ id: "l1", opacity: 0, locked: true, visible: true, meta: { slotId: "door_left", mirrorX: true } }],
    undefined,
    { guidesVisible: true }
  );
  assert.equal(audit.ok, false);
  assert.equal(audit.canForceExport, true);
  assert.ok(audit.warnings.includes("guides_visible"));
  assert.ok(audit.warnings.includes("invisible_locked:l1"));
  assert.ok(audit.warnings.includes("mirrored_side:door_left"));
  assert.ok(audit.warnings.includes("empty_critical:hood_main"));
});

test("autoFitOutsideKeepOut handles no-collision and adjusts overlapping layers", () => {
  const zones = getKeepOutZones("ferrari296gt3");
  assert.equal(zones.length, DEFAULT_KEEP_OUT_ZONES.length);

  const slot = getCarSlotProfile("ferrari296gt3").hood_main;
  const clearLayer = {
    id: "clear",
    transform: { x: 1024, y: 1200, w: 120, h: 80, scale: 1 },
  };
  assert.equal(autoFitOutsideKeepOut(clearLayer, slot, zones).adjusted, false);

  const overlapping = {
    id: "overlap",
    transform: { x: 1024, y: 350, w: 400, h: 200, scale: 1 },
  };
  const fitted = autoFitOutsideKeepOut(overlapping, slot, zones);
  assert.equal(fitted.adjusted, true);
  assert.ok(["scaled_to_fit", "shifted_to_fit", "clamped_min_scale"].includes(fitted.reason));
});

test("ferrari296gt3 deadZones and findSafePlacement detect hood vents and keep-out overlaps", () => {
  const dead = getDeadZones("ferrari296gt3");
  assert.equal(dead.length, DEAD_ZONES_BY_CAR.ferrari296gt3.length);
  const slot = getCarSlotProfile("ferrari296gt3").hood_main;

  const hit = findSafePlacement(
    slot,
    { transform: { x: 860, y: 490, w: 300, h: 150, scale: 1 } },
    { deadZones: dead, keepOutZones: getKeepOutZones("ferrari296gt3") }
  );
  assert.equal(hit.overlapsDeadZone, true);
  assert.ok(hit.warnings.some((w) => w.startsWith("dead_zone:")));

  const safe = findSafePlacement(
    slot,
    { transform: { x: 200, y: 1500, w: 80, h: 80, scale: 1 } },
    { deadZones: dead, keepOutZones: getKeepOutZones("ferrari296gt3") }
  );
  assert.equal(safe.overlapsDeadZone, false);
  assert.equal(safe.overlapsKeepOut, false);
  assert.equal(safe.warnings.length, 0);
});
