import assert from "node:assert/strict";
import test from "node:test";
import {
  SKIN_PROJECT_SCHEMA_VERSION,
  detectSkinFormat,
  exportSkinProjectEnvelope,
  exportSkinProjectJson,
  importLegacySkinAsset,
  importSkinProjectEnvelope,
  importSkinProjectJson,
  normalizeUvDimensions,
  pruneProjectsForQuota,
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

test("project envelope export/import validates schemaVersion and pruneProjectsForQuota keeps active skin", () => {
  const proj = importLegacySkinAsset({ id: "skin_a", filename: "skin_a.png" });
  const raw = exportSkinProjectEnvelope({ id: "skin_a", layers: proj.layers, maskRef: "idb://mask/skin_a" });
  const restored = importSkinProjectEnvelope(raw);
  assert.equal(restored.schemaVersion, SKIN_PROJECT_SCHEMA_VERSION);
  assert.equal(restored.maskRef, "idb://mask/skin_a");
  assert.equal(restored.layers.length, 2);

  assert.throws(() => importSkinProjectEnvelope({ schemaVersion: 99, layers: [] }));

  const pruned = pruneProjectsForQuota(
    [
      { id: "old_1", updatedAt: "2026-01-01T00:00:00.000Z" },
      { id: "active", updatedAt: "2025-01-01T00:00:00.000Z" },
      { id: "new_1", updatedAt: "2026-12-01T00:00:00.000Z" },
    ],
    { maxEntries: 2, activeId: "active" }
  );
  assert.equal(pruned.kept.some((p) => p.id === "active"), true);
  assert.equal(pruned.removed.length, 1);
  assert.equal(pruned.removed[0].id, "old_1");
  assert.match(pruned.warning, /Cuota IndexedDB/);
});
