import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPOSITION_Z_BANDS,
  addLayer,
  addMaskLayer,
  addPackageLayer,
  deserializeLayerStack,
  migrateLegacySkin,
  removeLayer,
  reorderLayer,
  resolveCompositionOrder,
  serializeLayerStack,
} from "./layer-stack.mjs";

test("migrateLegacySkin wraps old flattened skin as legacy-base layer", () => {
  const stack = migrateLegacySkin({ id: "old1", label: "Old Ferrari", src: "data:image/png;base64,AA==" });
  assert.equal(stack.length, 1);
  assert.equal(stack[0].kind, "legacy-base");
  assert.equal(stack[0].order, 0);
});

test("mask and official package layers stack, reorder, and delete individually", () => {
  let stack = migrateLegacySkin({ id: "base" });
  stack = addMaskLayer(stack, { id: "mask1", label: "Clean Old Logo" });
  stack = addPackageLayer(stack, { id: "pkg_imsa", label: "IMSA Kit", packageKey: "imsa" });
  stack = addPackageLayer(stack, { id: "pkg_imsa_2", label: "IMSA Kit 2", packageKey: "imsa" });

  assert.equal(stack.length, 4);
  assert.equal(stack[1].kind, "mask");
  assert.equal(stack[2].kind, "package");
  assert.equal(stack[3].kind, "package");

  stack = reorderLayer(stack, "pkg_imsa_2", 1);
  assert.equal(stack[1].id, "pkg_imsa_2");
  assert.equal(stack[1].order, 1);

  stack = removeLayer(stack, "pkg_imsa");
  assert.equal(stack.length, 3);
  assert.equal(stack.some((l) => l.id === "pkg_imsa"), false);

  const roundtrip = deserializeLayerStack(serializeLayerStack(stack));
  assert.equal(roundtrip.length, 3);
  assert.equal(roundtrip[0].kind, "legacy-base");
});

test("resolveCompositionOrder always renders logo/package/mask above legacy-base", () => {
  let stack = [];
  stack = addLayer(stack, { id: "sponsor", label: "Sponsor", kind: "logo" });
  stack = addPackageLayer(stack, { id: "pkg_imsa", label: "IMSA Kit", packageKey: "imsa" });
  stack = addMaskLayer(stack, { id: "mask1", label: "Mask" });
  stack = addLayer(stack, { id: "old_tga", label: "Legacy TGA", kind: "legacy-base" });

  const ordered = resolveCompositionOrder(stack);
  assert.deepEqual(
    ordered.map((l) => l.kind),
    ["legacy-base", "mask", "package", "logo"]
  );
  assert.ok(ordered[0].zIndex < ordered[1].zIndex);
  assert.ok(ordered[1].zIndex < ordered[2].zIndex);
  assert.ok(ordered[2].zIndex < ordered[3].zIndex);
  assert.equal(COMPOSITION_Z_BANDS["legacy-base"], 0);
  assert.equal(COMPOSITION_Z_BANDS.logo, 300);
});
