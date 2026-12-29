import test from "node:test";
import assert from "node:assert/strict";
import {
  detectSessionLayoutMode,
  detectAspectBucket,
  reservedNativeZones,
  anchorLapHistoryAboveBlackbox,
  buildSessionProfile,
  normalizeBoxes,
  denormalizeBoxes,
  MIN_SAFE_GAP_PX,
} from "./overlay-session-profiles.ts";

test("detectSessionLayoutMode separates single-class, imsa and pitlane", () => {
  assert.equal(detectSessionLayoutMode(1, false), "single-class");
  assert.equal(detectSessionLayoutMode(3, false), "imsa");
  assert.equal(detectSessionLayoutMode(3, true), "pitlane");
});

test("detectAspectBucket classifies 16:9, 21:9, 32:9 and triple", () => {
  assert.equal(detectAspectBucket({ w: 1920, h: 1080 }), "16:9");
  assert.equal(detectAspectBucket({ w: 3440, h: 1440 }), "21:9");
  assert.equal(detectAspectBucket({ w: 5120, h: 1440 }), "32:9");
  assert.equal(detectAspectBucket({ w: 5760, h: 1080 }), "triple");
});

test("lap history stays at least 16px above native blackbox", () => {
  const vp = { w: 1920, h: 1080 };
  const [bb] = reservedNativeZones(vp);
  const hist = anchorLapHistoryAboveBlackbox(vp, 132, bb);
  assert.ok(hist.y + hist.h <= bb.y - MIN_SAFE_GAP_PX);
});

test("IMSA profile scales standings without overwriting manual overrides", () => {
  const vp = { w: 2560, h: 1440 };
  const profile = buildSessionProfile("imsa", vp, { fuel: { x: 2000, y: 1100 } });
  assert.equal(profile.standingsScale, 1.25);
  assert.equal(profile.maxRowsPerClass, 4);
  assert.equal(profile.lapHistoryMaxRows, 6);
  const fuel = profile.boxes.find((b) => b.id === "fuel");
  assert.equal(fuel?.x, 2000);
  assert.equal(fuel?.y, 1100);
});

test("normalized coordinates round-trip across resolutions", () => {
  const vp1080 = { w: 1920, h: 1080 };
  const vp4k = { w: 3840, h: 2160 };
  const profile = buildSessionProfile("single-class", vp1080);
  const norm = normalizeBoxes(profile.boxes, vp1080);
  const scaled = denormalizeBoxes(norm, vp4k);
  const origFuel = profile.boxes.find((b) => b.id === "fuel");
  const scaledFuel = scaled.find((b) => b.id === "fuel");
  assert.ok(origFuel && scaledFuel);
  assert.ok(Math.abs(scaledFuel.x - origFuel.x * 2) <= 2);
});
