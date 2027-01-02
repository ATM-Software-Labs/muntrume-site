import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NUMBER_ZONES,
  SPONSOR_UV_SLOTS,
  analyzeAlphaAndMargin,
  autoFitSponsorLayer,
  buildSponsorCatalogFromEntries,
  classifyContrast,
  classifyProportion,
  classifySlotLuminanceToContrast,
  deduplicateSponsorAssets,
  evaluateSponsorLayerSafety,
  getCollisionTrafficLight,
  isTextOrWordmarkAsset,
  normalizeSponsorSlotId,
  resolveSponsorLayerBox,
  upsertSponsorLayer,
} from "./sponsor-zip-core.mjs";

test("SPONSOR_UV_SLOTS defines the 5 fixed CAD slots and upgrades legacy side aliases", () => {
  const ids = SPONSOR_UV_SLOTS.map((s) => s.id);
  assert.deepEqual(ids, ["hood", "sides_lr", "rear_wing", "bumpers", "windshield"]);
  assert.equal(normalizeSponsorSlotId("left_side"), "sides_lr");
  assert.equal(normalizeSponsorSlotId("right_side"), "sides_lr");
  assert.equal(normalizeSponsorSlotId("hood"), "hood");
});

test("upsertSponsorLayer replaces existing layer in same slot by default and stacks only when enabled", () => {
  const l1 = { id: "a", slotId: "sides_lr", assetName: "Liveryhaus 1" };
  const l2 = { id: "b", slotId: "sides_lr", assetName: "Liveryhaus 2" };
  const l3 = { id: "c", slotId: "hood", assetName: "Escudo MMT" };

  let layers = upsertSponsorLayer([], l1, { allowMultipleInSlot: false });
  layers = upsertSponsorLayer(layers, l3, { allowMultipleInSlot: false });
  assert.equal(layers.length, 2);

  // Replacing in same slot keeps count at 2 (replaces l1 with l2, preserves l3)
  layers = upsertSponsorLayer(layers, l2, { allowMultipleInSlot: false });
  assert.equal(layers.length, 2);
  assert.ok(layers.some((l) => l.id === "b"));
  assert.ok(!layers.some((l) => l.id === "a"));
  assert.ok(layers.some((l) => l.id === "c"));

  // Enabling allowMultipleInSlot appends instead of replacing
  const l4 = { id: "d", slotId: "sides_lr", assetName: "Liveryhaus 3" };
  layers = upsertSponsorLayer(layers, l4, { allowMultipleInSlot: true });
  assert.equal(layers.length, 3);
  assert.equal(layers.filter((l) => l.slotId === "sides_lr").length, 2);
});

test("deduplicateSponsorAssets hides PNG/SVG duplicates by default and exposes both when enabled", () => {
  const raw = [
    { id: "1-png", name: "liveryhaus ink", group: "1-wordmark", file: "1-wordmark/lh-ink.png", format: "png" },
    { id: "1-svg", name: "liveryhaus ink", group: "1-wordmark", file: "1-wordmark/lh-ink.svg", format: "svg" },
    { id: "2-svg", name: "liveryhaus white", group: "1-wordmark", file: "1-wordmark/lh-white.svg", format: "svg" },
  ];

  const deduped = deduplicateSponsorAssets(raw, { showAllFormats: false });
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].format, "svg");
  assert.deepEqual(deduped[0].availableFormats, ["png", "svg"]);
  assert.equal(deduped[0].groupLabel, "Wordmark");

  const expanded = deduplicateSponsorAssets(raw, { showAllFormats: true });
  assert.equal(expanded.length, 3);
});

test("classifySlotLuminanceToContrast maps dark/light UV surfaces accurately", () => {
  assert.equal(classifySlotLuminanceToContrast(28), "dark-bg");
  assert.equal(classifySlotLuminanceToContrast(129), "dark-bg");
  assert.equal(classifySlotLuminanceToContrast(130), "light-bg");
  assert.equal(classifySlotLuminanceToContrast(235), "light-bg");
  assert.equal(classifySlotLuminanceToContrast(null), "all");
});

test("isTextOrWordmarkAsset flags MUNTRUME and liveryhaus text layers while exempting pure icons", () => {
  assert.equal(isTextOrWordmarkAsset("liveryhaus cuts and lines white", "1-wordmark/liveryhaus-white.svg"), true);
  assert.equal(isTextOrWordmarkAsset("MUNTRUME Wordmark Claro", "/assets/brand/muntrume-wordmark-light.svg"), true);
  assert.equal(isTextOrWordmarkAsset("muntru.me dominio", "/assets/brand/muntrume-domain-light.svg"), true);
  assert.equal(isTextOrWordmarkAsset("IMSA GTD PRO", "imsa-gtd-pro.svg"), true);
  assert.equal(isTextOrWordmarkAsset("Sun Logo Coral", "3-sun-logo/sun-logo-coral.svg"), false);
  assert.equal(isTextOrWordmarkAsset("Escudo MMT Color", "/assets/brand/muntrume-escudo-color.png"), false);
});

test("buildSponsorCatalogFromEntries reads manifest.json and normalizes recommended slots", () => {
  const cat = buildSponsorCatalogFromEntries({
    sponsorName: "Fallback",
    manifestJson: {
      sponsor: "Liveryhaus",
      url: "https://liveryhaus.app/muntrume",
      assets: [
        {
          id: "lh-1",
          name: "wordmark white",
          file: "1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg",
          width: 7111,
          height: 935,
          recommendedSlot: "left_side",
        },
      ],
    },
    zipFiles: [],
  });
  assert.equal(cat.fromManifest, true);
  assert.equal(cat.sponsor, "Liveryhaus");
  assert.equal(cat.assets.length, 1);
  assert.equal(cat.assets[0].contrast, "dark-bg");
  assert.equal(cat.assets[0].proportion, "wide-banner");
  assert.equal(cat.assets[0].recommendedSlot, "sides_lr");
});

test("analyzeAlphaAndMargin flags opaque images without alpha and clipped edges", () => {
  const opaque = new Uint8ClampedArray(20 * 20 * 4);
  for (let i = 0; i < 20 * 20; i++) {
    opaque[i * 4] = 220;
    opaque[i * 4 + 1] = 220;
    opaque[i * 4 + 2] = 220;
    opaque[i * 4 + 3] = 255;
  }
  const r1 = analyzeAlphaAndMargin(opaque, 20, 20);
  assert.equal(r1.hasAlpha, false);
  assert.equal(r1.edgeClipped, true);
  assert.ok(r1.warnings.some((w) => w.code === "NO_ALPHA"));
  assert.ok(r1.warnings.some((w) => w.code === "CLIPPED_EDGE"));

  const padded = new Uint8ClampedArray(40 * 40 * 4);
  for (let y = 12; y < 28; y++) {
    for (let x = 12; x < 28; x++) {
      const idx = (y * 40 + x) * 4;
      padded[idx] = 255;
      padded[idx + 1] = 255;
      padded[idx + 2] = 255;
      padded[idx + 3] = 255;
    }
  }
  const r2 = analyzeAlphaAndMargin(padded, 40, 40);
  assert.equal(r2.hasAlpha, true);
  assert.equal(r2.edgeClipped, false);
  assert.equal(r2.warnings.length, 0);
  assert.equal(classifyContrast("unknown.png", r2.meanLuminance), "dark-bg");
});

test("resolveSponsorLayerBox supports paired sides_lr geometry and lockRatio", () => {
  const box = resolveSponsorLayerBox(
    { slotId: "sides_lr", assetWidth: 3000, assetHeight: 394, scale: 0.9, offsetX: 0.01, offsetY: 0.05, lockRatio: true, flipX: false },
    2048,
  );
  assert.ok(box.paired !== null);
  assert.ok(box.norm.cx < 0.35);
  assert.ok(box.paired.norm.cx > 0.65);
  assert.ok(Math.abs(box.px.w / box.px.h - 3000 / 394) < 0.05);
  assert.equal(classifyProportion(3000, 394), "wide-banner");
});

test("traffic-light states and autoFitSponsorLayer resolve collisions to green OK across all 5 slots", () => {
  // Overlapping door number -> RED
  const colliding = {
    slotId: "sides_lr",
    assetWidth: 1000,
    assetHeight: 400,
    scale: 1.0,
    offsetX: 0,
    offsetY: 0,
    rotationDeg: 0,
    lockRatio: true,
  };
  const redSafety = evaluateSponsorLayerSafety(colliding, DEFAULT_NUMBER_ZONES);
  assert.equal(redSafety.trafficLight.level, "red");
  assert.equal(redSafety.trafficLight.label, "Solapa dorsal/costura");

  // Tight safe-zone (<15%) without seam crossing -> AMBER
  const tight = {
    slotId: "windshield",
    assetWidth: 3000,
    assetHeight: 394,
    scale: 1.15,
    offsetX: 0,
    offsetY: 0,
    rotationDeg: 0,
    lockRatio: true,
  };
  const amberSafety = evaluateSponsorLayerSafety(tight, DEFAULT_NUMBER_ZONES);
  assert.equal(amberSafety.trafficLight.level, "amber");
  assert.equal(amberSafety.trafficLight.label, "Safe-zone <15%");

  // Auto-fit turns ALL 5 slots (including square icons and wide wordmarks) into GREEN OK
  for (const slot of SPONSOR_UV_SLOTS) {
    for (const [w, h] of [
      [3000, 394],
      [1024, 1024],
    ]) {
      const fitted = autoFitSponsorLayer(
        { slotId: slot.id, assetWidth: w, assetHeight: h, scale: 1.8, offsetX: 0.1, offsetY: -0.1, rotationDeg: 0, lockRatio: true },
        DEFAULT_NUMBER_ZONES,
      );
      const after = evaluateSponsorLayerSafety(fitted, DEFAULT_NUMBER_ZONES);
      assert.equal(
        getCollisionTrafficLight(after).level,
        "green",
        `Expected green OK after autoFit on slot=${slot.id} (${w}x${h}), got ${after.trafficLight.level}: ${after.trafficLight.detail}`,
      );
    }
  }
});
