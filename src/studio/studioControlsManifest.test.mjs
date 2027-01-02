import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { auditManifestDomHtml, STUDIO_CONTROLS_MANIFEST } from "./studioControlsManifest.ts";
import { autoPlaceDefaultSponsors } from "./autoSponsorPlacer.ts";
import { computeFileListHash, indexLocalTemplateFiles, resolveCarUvZonesCascade } from "./uvResolver.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const SKINS_ASTRO = path.join(REPO_ROOT, "src/pages/skins/index.astro");
const SKINS_BUILT = path.join(REPO_ROOT, "_site/skins/index.html");

function loadRealZones(carId) {
  return JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/assets/uv-zones", `${carId}.json`), "utf8"));
}

test("studioControlsManifest integrity audit passes with 0 missing and 0 duplicate IDs in DOM", () => {
  assert.ok(STUDIO_CONTROLS_MANIFEST.length >= 50, "Manifest should track all required studio controls");
  const astroHtml = fs.readFileSync(SKINS_ASTRO, "utf8");
  const auditAstro = auditManifestDomHtml(astroHtml);
  assert.deepEqual(auditAstro.missingIds, [], `Missing in skins/index.astro: ${auditAstro.missingIds.join(", ")}`);
  assert.deepEqual(auditAstro.duplicateIds, [], `Duplicate IDs in skins/index.astro: ${auditAstro.duplicateIds.join(", ")}`);
  assert.deepEqual(auditAstro.missingLegal, [], `Missing legal links: ${auditAstro.missingLegal.join(", ")}`);

  if (fs.existsSync(SKINS_BUILT)) {
    const builtHtml = fs.readFileSync(SKINS_BUILT, "utf8");
    const auditBuilt = auditManifestDomHtml(builtHtml);
    assert.deepEqual(auditBuilt.missingIds, [], `Missing in built _site/skins/index.html: ${auditBuilt.missingIds.join(", ")}`);
  }
});

test("autoPlaceDefaultSponsors places MUNTRUME, contrast-aware Liveryhaus, series badge & brand logo safely", () => {
  const cupZones = loadRealZones("porsche_911_cup_992_2");
  const darkRes = autoPlaceDefaultSponsors("porsche_911_cup_992_2", cupZones, [], [], {
    liveLuminance: { side_l: 0.12, wing: 0.12, hood: 0.12, windshield: 0.12 },
  });
  assert.equal(darkRes.placedCount, 4);
  assert.ok(darkRes.layers.every((l) => l.transform.mirrorX === false));
  assert.ok(darkRes.layers.some((l) => l.sourceTag === "mmt" && l.slot === "sides_lr"));
  assert.ok(darkRes.layers.some((l) => l.sourceTag === "liveryhaus" && l.name.includes("white")));
  assert.ok(darkRes.layers.some((l) => l.sourceTag === "imsa"));
  assert.ok(darkRes.layers.some((l) => l.sourceTag === "brand" && /porsche/i.test(l.name)));

  // Light background selects ink Liveryhaus variant & dark Muntrume wordmark
  const lightRes = autoPlaceDefaultSponsors("ferrari_296_gt3", loadRealZones("ferrari_296_gt3"), [], [], {
    liveLuminance: { side_l: 0.86, wing: 0.86, hood: 0.86, windshield: 0.2 },
  });
  assert.ok(lightRes.layers.some((l) => l.sourceTag === "liveryhaus" && l.name.includes("ink")));
  assert.ok(lightRes.layers.some((l) => l.sourceTag === "mmt" && /oscuro/i.test(l.name)));
  assert.ok(lightRes.layers.some((l) => l.sourceTag === "brand" && /ferrari/i.test(l.name)));
});

test("uvResolver cascades IndexedDB -> Repo JSON -> Discipline fallback & skips unchanged hashes", async () => {
  const mockFiles = [
    { name: "porsche_911_cup_992_2/car_994512.tga", webkitRelativePath: "iRacing-Skins-Plantillas/porsche_911_cup_992_2/car_994512.tga", size: 1200, lastModified: 1000 },
    { name: "brand_new_hypercar/car_base.png", webkitRelativePath: "iRacing-Skins-Plantillas/brand_new_hypercar/car_base.png", size: 900, lastModified: 2000 },
  ];
  const h1 = computeFileListHash(mockFiles);
  const h2 = computeFileListHash([...mockFiles].reverse());
  assert.equal(h1, h2, "File list hash must be order-independent");

  // Index partial folder (missing uv_guide & decal -> partialCars > 0, never blocks!)
  const idx1 = await indexLocalTemplateFiles(mockFiles);
  assert.equal(idx1.indexedCars, 2);
  assert.equal(idx1.partialCars, 2);

  // Second index of identical files skips both via hash!
  const idx2 = await indexLocalTemplateFiles(mockFiles);
  assert.equal(idx2.indexedCars, 0);
  assert.equal(idx2.skippedUnchanged, 2);

  // Priority 1 (IndexedDB local) returns partial badge without crashing
  const resolvedPartial = await resolveCarUvZonesCascade("porsche_911_cup_992_2", async () => new Response(null, { status: 404 }));
  assert.equal(resolvedPartial.tier, "indexeddb_local");
  assert.equal(resolvedPartial.isPartial, true);
  assert.equal(resolvedPartial.badgeText, "Parcial (fallback OK)");

  // Priority 3 (discipline fallback for unknown car)
  const resolvedUnknown = await resolveCarUvZonesCascade("custom_unknown_formula_2027", async () => new Response(null, { status: 404 }));
  assert.equal(resolvedUnknown.tier, "discipline_fallback");
  assert.equal(resolvedUnknown.badgeText, "Parcial (fallback OK)");
  assert.ok(resolvedUnknown.zones.slots.hood && resolvedUnknown.zones.numberPlates.length > 0);
});
