import assert from "node:assert/strict";
import test from "node:test";
import { COMPOSITION_Z_BANDS } from "./layer-stack.mjs";
import {
  SLOT_IDS,
  getCarSlotProfile,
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
