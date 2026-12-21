import test from "node:test";
import assert from "node:assert/strict";
import { detectLegacySkin, createLayerStack } from "../../src/lib/skins-layers.ts";

test("detectLegacySkin flags legacy TGA and low-resolution non-PoT textures", () => {
  const legacy = detectLegacySkin({ width: 1024, height: 1024, fileName: "car_12345.tga" });
  assert.equal(legacy.isLegacy, true);
  assert.equal(legacy.format, "tga");
  assert.equal(legacy.recommendedScale, 2);
  assert.ok(legacy.warnings.includes("legacy_tga_format"));
  assert.ok(legacy.warnings.includes("low_resolution"));

  const modern = detectLegacySkin({ width: 2048, height: 2048, fileName: "car_2027.png" });
  assert.equal(modern.isLegacy, false);
  assert.equal(modern.isPowerOfTwo, true);
  assert.equal(modern.recommendedScale, 1);
});

test("createLayerStack locks base layer and supports masks with undo/redo", () => {
  const stack = createLayerStack();
  assert.equal(stack.getLayers()[0].locked, true);
  assert.equal(
    stack.addMaskRegion("base", { type: "rect", mode: "erase", points: [{ x: 0, y: 0 }, { x: 10, y: 10 }] }),
    false,
  );

  stack.addLayer({ id: "logo-1", name: "Sponsor Logo", kind: "logo", opacity: 0.9 });
  assert.equal(stack.getLayers().length, 2);
  assert.equal(
    stack.addMaskRegion("logo-1", { type: "rect", mode: "erase", points: [{ x: 5, y: 5 }, { x: 40, y: 40 }] }),
    true,
  );
  assert.equal(stack.getLayers()[1].masks.length, 1);

  assert.equal(stack.undo(), true);
  assert.equal(stack.getLayers()[1].masks.length, 0);
  assert.equal(stack.redo(), true);
  assert.equal(stack.getLayers()[1].masks.length, 1);
});
