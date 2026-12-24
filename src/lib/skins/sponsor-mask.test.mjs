import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addZoneMask,
  createCompositorStack,
  replaceSponsor,
  resolveExportLayers,
  restoreZoneMask,
  setSponsorVisibility,
  transformDecal,
} from "./sponsor-mask.mjs";

describe("sponsor-mask", () => {
  it("hides and replaces a sponsor without touching protected brand logos", () => {
    let stack = createCompositorStack({
      showUvGuide: true,
      showPreview: true,
      watermark: true,
      decals: [
        { id: "sp-1", label: "THAT PILLOW", zone: "door_left", sourceType: "png", sourceRef: "old.png" },
        { id: "brand-ferrari", label: "Ferrari", zone: "hood", protectedBrand: true, sourceType: "svg", sourceRef: "ferrari.svg" },
      ],
    });

    stack = setSponsorVisibility(stack, "THAT PILLOW", false);
    stack = setSponsorVisibility(stack, "Ferrari", false);
    assert.equal(stack.decals.items.find((d) => d.id === "sp-1").visible, false);
    assert.equal(stack.decals.items.find((d) => d.id === "brand-ferrari").visible, true);

    stack = replaceSponsor(stack, "THAT PILLOW", { sourceType: "svg", sourceRef: "new-sponsor.svg" });
    const sp = stack.decals.items.find((d) => d.id === "sp-1");
    assert.equal(sp.visible, true);
    assert.equal(sp.sourceType, "svg");
    assert.equal(sp.sourceRef, "new-sponsor.svg");
  });

  it("supports recoverable zone masks and text-safe mirroring", () => {
    let stack = createCompositorStack({
      decals: [{ id: "sp-1", label: "THAT PILLOW", zone: "door_left", keepTextReadable: true }],
    });
    stack = addZoneMask(stack, { id: "m1", zone: "door_left", mode: "erase", x: 10, y: 20, w: 80, h: 40 });
    assert.equal(stack.decals.masks.length, 1);
    assert.equal(stack.decals.masks[0].active, true);

    stack = restoreZoneMask(stack, "m1");
    assert.equal(stack.decals.masks[0].active, false);

    stack = transformDecal(stack, "sp-1", { rotation: 15, mirrorX: true, keepTextReadable: true });
    assert.equal(stack.decals.items[0].rotation, 15);
    assert.equal(stack.decals.items[0].mirrorX, false);
  });

  it("excludes uv_guide and preview watermark from clean export by default", () => {
    const stack = createCompositorStack({
      showUvGuide: true,
      showPreview: true,
      watermark: true,
      decals: [{ id: "sp-1", label: "Sponsor", zone: "hood" }],
    });
    const layers = resolveExportLayers(stack);
    assert.deepEqual(layers.map((l) => l.kind), ["base", "decals"]);
  });
});
