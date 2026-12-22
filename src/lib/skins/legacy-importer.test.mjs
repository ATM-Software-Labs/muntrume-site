import assert from "node:assert/strict";
import test from "node:test";
import {
  detectSkinFormat,
  exportSkinProjectJson,
  importLegacySkinAsset,
  importSkinProjectJson,
  normalizeUvDimensions,
} from "./legacy-importer.mjs";

test("detectSkinFormat and normalizeUvDimensions handle TGA/PNG/PSD safely", () => {
  assert.equal(detectSkinFormat("car_num_16.tga"), "tga");
  assert.equal(detectSkinFormat("ferrari.PNG"), "png");
  assert.equal(detectSkinFormat("livery.psd"), "psd");
  assert.equal(detectSkinFormat("virus.exe"), null);

  assert.deepEqual(normalizeUvDimensions(8192, 4096, { maxSize: 4096 }), {
    width: 4096,
    height: 2048,
    scaled: true,
    flippedY: false,
  });
});

test("importLegacySkinAsset creates legacy-base + editable mask and roundtrips JSON", () => {
  const proj = importLegacySkinAsset({
    id: "old_ferrari",
    filename: "old_ferrari.tga",
    width: 2048,
    height: 2048,
    src: "blob:test",
  });
  assert.equal(proj.format, "tga");
  assert.equal(proj.flippedY, true);
  assert.equal(proj.layers.length, 2);
  assert.equal(proj.layers[0].kind, "legacy-base");
  assert.equal(proj.layers[1].kind, "mask");

  const roundtrip = importSkinProjectJson(exportSkinProjectJson(proj));
  assert.equal(roundtrip.length, 2);
  assert.equal(roundtrip[0].kind, "legacy-base");
  assert.throws(() => importLegacySkinAsset({ filename: "bad.exe" }));
});
