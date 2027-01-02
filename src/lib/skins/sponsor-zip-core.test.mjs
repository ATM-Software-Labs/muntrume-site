import test from "node:test";
import assert from "node:assert/strict";
import {
  SPONSOR_UV_SLOTS,
  analyzeAlphaAndMargin,
  buildSponsorCatalogFromEntries,
  classifyContrast,
  classifyProportion,
  evaluateSponsorLayerSafety,
  resolveSponsorLayerBox,
} from "./sponsor-zip-core.mjs";

test("SPONSOR_UV_SLOTS defines all 5 required UV slots", () => {
  const ids = SPONSOR_UV_SLOTS.map((s) => s.id);
  assert.deepEqual(ids, ["left_side", "right_side", "windshield", "rear_wing", "bumpers"]);
});

test("buildSponsorCatalogFromEntries reads manifest.json when provided", () => {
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
});

test("buildSponsorCatalogFromEntries auto-indexes SVG/PNG when manifest.json is missing", () => {
  const cat = buildSponsorCatalogFromEntries({
    sponsorName: "liveryhaus-logos.zip",
    manifestJson: null,
    zipFiles: [
      "Liveryhaus-logos/1-wordmark/liveryhaus-cuts-and-lines-white.svg",
      "Liveryhaus-logos/1-wordmark/liveryhaus-cuts-and-lines-ink.png",
      "Liveryhaus-logos/1-wordmark/liveryhaus-cuts-and-lines-white.pdf",
      "__MACOSX/._junk.png",
    ],
  });
  assert.equal(cat.fromManifest, false);
  assert.equal(cat.assets.length, 2);
  assert.equal(cat.assets[0].contrast, "light-bg");
  assert.equal(cat.assets[1].contrast, "dark-bg");
});

test("analyzeAlphaAndMargin flags opaque images without alpha and clipped edges", () => {
  // 20x20 opaque red block -> NO_ALPHA + CLIPPED_EDGE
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

  // 40x40 with centered 16x16 white graphic (margin 30%) -> clean alpha, 0 warnings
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

test("resolveSponsorLayerBox preserves aspect ratio when lockRatio is enabled and supports flipX", () => {
  const locked = resolveSponsorLayerBox(
    { slotId: "windshield", assetWidth: 3000, assetHeight: 394, scale: 1, scaleY: 2, lockRatio: true, flipX: true },
    2048
  );
  assert.equal(locked.flipX, true);
  assert.ok(Math.abs(locked.px.w / locked.px.h - 3000 / 394) < 0.05);

  const unlocked = resolveSponsorLayerBox(
    { slotId: "windshield", assetWidth: 3000, assetHeight: 394, scale: 1, scaleY: 1.5, lockRatio: false, flipX: false },
    2048
  );
  assert.notEqual(Math.round(unlocked.px.h), Math.round(locked.px.h));
});

test("evaluateSponsorLayerSafety detects seam crossing and number plate overlap", () => {
  const safe = evaluateSponsorLayerSafety({
    slotId: "windshield",
    assetWidth: 3000,
    assetHeight: 394,
    scale: 0.9,
    offsetX: 0,
    offsetY: 0,
    lockRatio: true,
  });
  assert.equal(safe.ok, true);
  assert.equal(safe.alerts.length, 0);

  const crossed = evaluateSponsorLayerSafety({
    slotId: "windshield",
    assetWidth: 3000,
    assetHeight: 394,
    scale: 1.8,
    offsetX: 0,
    offsetY: 0,
    lockRatio: true,
  });
  assert.equal(crossed.ok, false);
  assert.ok(crossed.alerts.some((a) => a.code === "CROSSES_SEAM"));

  const numOverlap = evaluateSponsorLayerSafety({
    slotId: "left_side",
    assetWidth: 1000,
    assetHeight: 400,
    scale: 1.0,
    offsetX: 0,
    offsetY: 0,
    lockRatio: true,
  });
  assert.equal(numOverlap.ok, false);
  assert.ok(numOverlap.alerts.some((a) => a.code === "OVERLAPS_NUMBER"));
  assert.equal(classifyProportion(3000, 394), "wide-banner");
});
