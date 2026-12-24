import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createDecalLayer,
  exportDecalProjectJson,
  importDecalProjectJson,
  mirrorDecalLayer,
  resetAllToDefault,
  resetDecalLayer,
  sortDecalLayers,
} from "./decal-layers.mjs";

describe("decal-layers", () => {
  it("sanitizes invalid zone, finish, transform, and opacity", () => {
    const layer = createDecalLayer({
      id: "d1",
      zone: "unknown_zone",
      finish: "chrome_invalid",
      opacity: 5,
      transform: { x: -1, y: 2, scaleX: 99, scaleY: 0, rotation: 720 },
    });
    assert.equal(layer.zone, "hood");
    assert.equal(layer.finish, "default");
    assert.equal(layer.opacity, 1);
    assert.equal(layer.transform.x, 0);
    assert.equal(layer.transform.y, 1);
    assert.equal(layer.transform.scaleX, 4);
    assert.equal(layer.transform.scaleY, 0.05);
    assert.equal(layer.transform.rotation, 360);
  });

  it("mirrors left/right zones cleanly and preserves text readability", () => {
    const left = createDecalLayer({
      id: "door",
      zone: "door_left",
      isText: true,
      transform: { x: 0.25, y: 0.5, scaleX: 1.2, scaleY: 1, rotation: 15 },
    });
    const right = mirrorDecalLayer(left);
    assert.ok(right);
    assert.equal(right.zone, "door_right");
    assert.equal(right.transform.x, 0.75);
    assert.equal(right.transform.rotation, -15);
    assert.equal(right.transform.scaleX, 1.2);
    assert.equal(mirrorDecalLayer(createDecalLayer({ zone: "roof" })), null);
  });

  it("sorts by zIndex, resets single/all layers, and round-trips JSON", () => {
    const sorted = sortDecalLayers([
      { id: "top", zone: "wing", zIndex: 10 },
      { id: "base", zone: "hood", zIndex: 1 },
    ]);
    assert.equal(sorted[0].id, "base");
    assert.equal(sorted[1].id, "top");

    const reset = resetDecalLayer({ id: "base", zone: "hood", opacity: 0.2, sourceRef: "logo.png" });
    assert.equal(reset.opacity, 1);
    assert.equal(reset.sourceRef, "logo.png");
    assert.equal(resetAllToDefault(sorted).length, 2);

    const json = exportDecalProjectJson({ carSlug: "porsche992rgt3", layers: sorted });
    const parsed = importDecalProjectJson(json);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.project.carSlug, "porsche992rgt3");
    assert.equal(parsed.project.layers.length, 2);
    assert.equal(importDecalProjectJson("{bad").ok, false);
  });
});
