import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPOSITION_Z_BANDS,
  MONOCHROME_PRESETS,
  addErasePatchMask,
  addLayer,
  addMaskLayer,
  addPackageLayer,
  addQuickOverlayLayer,
  classifyElementKind,
  cloneToCleanVariant,
  computeBeforeAfterState,
  createRecentLogoTray,
  deserializeLayerStack,
  migrateLegacySkin,
  removeLayer,
  reorderLayer,
  resolveCompositionOrder,
  restoreBaseMasks,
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

test("quick overlays sit above legacy TGA and erase/patch mask restores cleanly", () => {
  let stack = migrateLegacySkin({ id: "old_tga", label: "Old Car.tga" });
  const maskRes = addErasePatchMask(stack, { id: "m_roof", slotId: "roof_name", brushSize: 64, hardness: 0.9, fillColor: "#111111" });
  stack = maskRes.layers;
  assert.equal(maskRes.selectedId, "m_roof");

  const quick = addQuickOverlayLayer(stack, { id: "ov_mmt", preset: "mmt" });
  stack = quick.layers;
  assert.equal(quick.selectedId, "ov_mmt");

  const baseLayer = stack.find((l) => l.kind === "legacy-base");
  const maskLayer = stack.find((l) => l.id === "m_roof");
  const ovLayer = stack.find((l) => l.id === "ov_mmt");
  assert.ok(baseLayer.zIndex < maskLayer.zIndex);
  assert.ok(maskLayer.zIndex < ovLayer.zIndex);

  const restored = restoreBaseMasks(stack, "roof_name");
  assert.equal(restored.some((l) => l.id === "m_roof"), false);
  assert.equal(restored.some((l) => l.id === "old_tga"), true);
});

test("monochrome presets, recent logo tray, before/after toggle, and clean variant clone", () => {
  assert.equal(MONOCHROME_PRESETS.white, "#FFFFFF");
  const tray = createRecentLogoTray(2);
  tray.add({ id: "a" });
  tray.add({ id: "b" });
  tray.add({ id: "c" });
  assert.deepEqual(tray.list().map((i) => i.id), ["c", "b"]);

  let stack = migrateLegacySkin({ id: "base" });
  stack = addQuickOverlayLayer(stack, { id: "ov1", preset: "mmt" }).layers;
  assert.equal(computeBeforeAfterState(stack, { showBefore: true }).layers.length, 1);
  assert.equal(computeBeforeAfterState(stack, { showBefore: false }).layers.length, 2);

  const cloned = cloneToCleanVariant(stack, "clean_v2");
  assert.equal(cloned.id, "clean_v2");
  assert.equal(cloned.layers.length, 2);
});

test("classifyElementKind detects logo, flag, text, badge, watermark, and mask", () => {
  assert.equal(classifyElementKind({ label: "Spain flag" }), "flag");
  assert.equal(classifyElementKind({ label: "IMSA plate" }), "badge");
  assert.equal(classifyElementKind({ label: "Draft watermark" }), "watermark");
  assert.equal(classifyElementKind({ text: "MUNTRUME" }), "text");
  assert.equal(classifyElementKind({ kind: "mask" }), "mask");
  assert.equal(classifyElementKind({ label: "Sponsor PNG" }), "logo");
});
