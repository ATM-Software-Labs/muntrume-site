/**
 * Comprehensive unit test suite for:
 * - src/studio/carsCatalog.ts
 * - src/lib/uvSafePlacer.ts (a: free slot, b: dorsal collision shifted vertically, c: wordmark no-mirror)
 * - src/studio/layersStore.ts (stack ops, ghost reference, Undo/Redo)
 * - src/studio/skinImporter.ts (TGA 24-bit codec & unpremultiply edges)
 * - src/studio/liveryAiCompiler.ts (3 example prompts + migrateLayersToCar Porsche Cup 992.2 & Ferrari 296 GT3)
 *
 * Run with: npx tsx --test src/studio/skins-studio-suite.test.mjs  (or node --experimental-strip-types --test)
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

if (typeof globalThis.ImageData === "undefined") {
  globalThis.ImageData = class ImageData {
    constructor(data, width, height) {
      this.data = data;
      this.width = width;
      this.height = height;
    }
  };
}

import {
  STUDIO_CARS_CATALOG,
  detectCarFromName,
  filterStudioCars,
  getFallbackCarIdForClass,
} from "./carsCatalog.ts";
import {
  auditLayersBeforeExport,
  buildFallbackCarUvZones,
  placeSponsorSafely,
  recommendLiveryhausVariant,
  rectsIntersect,
} from "../lib/uvSafePlacer.ts";
import {
  StudioLayersStore,
  getVisibleRenderLayers,
} from "./layersStore.ts";
import {
  createEditableImportedBaseLayer,
  decodeTgaToImageData,
  encodeTgaFromImageData,
  unpremultiplyEdgesInPlace,
} from "./skinImporter.ts";
import {
  EXAMPLE_LIVERY_PROMPTS,
  compileLiveryPlanToLayers,
  makeDarkerVariantPlan,
  migrateLayersToCar,
  parseNaturalLiveryPrompt,
  validateLiveryPlanJson,
} from "./liveryAiCompiler.ts";

function loadRealZones(carId) {
  const filePath = path.resolve("public/assets/uv-zones", `${carId}.json`);
  if (fs.existsSync(filePath)) {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  }
  return buildFallbackCarUvZones(carId);
}

test("carsCatalog registers Porsche 911 Cup (992.2), aliases, class fallbacks and custom_<slug>", () => {
  const cup = detectCarFromName("porsche_992_2_cup");
  assert.equal(cup.carId, "porsche_911_cup_992_2");
  assert.equal(cup.displayName, "Porsche 911 Cup (992.2)");
  assert.equal(cup.hasDynamicSimNumberPlates, true);
  assert.equal(detectCarFromName("template_cup_992_2.psd").carId, "porsche_911_cup_992_2");
  assert.equal(detectCarFromName("porsche_992_cup").carId, "porsche_911_gt3_cup_992_1");
  assert.equal(detectCarFromName("car_mclaren_720s_evo_gt3.tga").carId, "mclaren_720s_gt3_evo");
  assert.equal(detectCarFromName("bmwm4evogt4").carId, "bmw_m4_g82_gt4_evo");

  // Unknown car never hidden -> custom_<slug> with needsUvCalibration: true
  const unknown = detectCarFromName("template_dallara_super_experimental_v2.psd");
  assert.ok(unknown.carId.startsWith("custom_"));
  assert.equal(unknown.class, "Custom");
  assert.equal(unknown.needsUvCalibration, true);

  assert.equal(getFallbackCarIdForClass("Cup"), "porsche_911_cup_992_2");
  assert.equal(getFallbackCarIdForClass("GT4"), "mclaren_570s_gt4");
  assert.equal(getFallbackCarIdForClass("GT3"), "ferrari_296_gt3");

  const gt4Only = filterStudioCars(STUDIO_CARS_CATALOG, { classFilter: "GT4" });
  assert.ok(gt4Only.every((c) => c.class === "GT4"));
  assert.ok(gt4Only.some((c) => c.carId === "bmw_m4_g82_gt4_evo"));
});

test("uvSafePlacer (a) free slot, (b) dorsal collision shifted vertically, (c) wordmark mirrorX blocked", () => {
  const zones = buildFallbackCarUvZones("ferrari_296_gt3");

  // (a) Free slot (rear wing) -> green, aspect locked, >= 15% safe margin
  const wing = placeSponsorSafely(
    zones,
    "wing",
    { id: "lh-wing", name: "liveryhaus white", file: "liveryhaus-white.svg", width: 3000, height: 394, proportion: "wide-banner" },
    0.12,
  );
  assert.equal(wing.trafficLight, "green");
  assert.equal(wing.lockAspectRatio, true);
  assert.equal(wing.mirrorX, false);
  assert.equal(wing.recommendedContrast, "dark-bg");
  assert.ok(Math.abs(wing.rect.w / wing.rect.h - 3000 / 394) < 0.15);

  // (b) Slot colliding with door number plate -> automatically shifts vertically clear of numberPlates
  const side = placeSponsorSafely(
    zones,
    "side_l",
    { id: "mmt-side", name: "MUNTRUME Wordmark", file: "muntrume-wordmark-light.svg", width: 1200, height: 220, proportion: "wordmark" },
    0.18,
  );
  assert.equal(side.trafficLight, "green");
  assert.equal(side.shifted, true);
  for (const plate of zones.numberPlates) {
    assert.equal(rectsIntersect(side.rect, plate), false, `Expected zero overlap with ${plate.id}`);
  }

  // (c) Wordmark with requestedMirrorX: true -> forced mirrorX: false with explanation
  const mirroredAttempt = placeSponsorSafely(
    zones,
    "bumper",
    { id: "lh-word", name: "liveryhaus wordmark", file: "liveryhaus-white.svg", width: 3000, height: 394, requestedMirrorX: true },
    0.85,
  );
  assert.equal(mirroredAttempt.mirrorX, false);
  assert.ok(mirroredAttempt.mirrorBlockedReason !== null);
  assert.equal(mirroredAttempt.recommendedContrast, "light-bg");

  // Contrast recommendation for Liveryhaus variants (< 0.45 white/cream vs >= 0.45 ink/ocean-blue)
  const variants = [
    { id: "v1", name: "liveryhaus ink and coral", file: "liveryhaus-ink-and-coral.svg", format: "svg" },
    { id: "v2", name: "liveryhaus white and coral", file: "liveryhaus-white-and-coral.svg", format: "svg" },
    { id: "v3", name: "liveryhaus ocean blue", file: "liveryhaus-ocean-blue.svg", format: "svg" },
  ];
  assert.equal(recommendLiveryhausVariant(variants, 0.2).best?.id, "v2");
  assert.equal(recommendLiveryhausVariant(variants, 0.8).best?.id, "v1");
});

test("auditLayersBeforeExport separates base/sponsors/numbers and flags Porsche Cup dynamic numbers", () => {
  const cupZones = loadRealZones("porsche_911_cup_992_2");
  const report = auditLayersBeforeExport(
    [
      { id: "b1", name: "Base", kind: "base", visible: true },
      { id: "n1", name: "Dorsal #16", kind: "number", visible: true },
      {
        id: "s1",
        name: "liveryhaus wordmark",
        kind: "sponsor",
        slot: "side_l",
        visible: true,
        mirrorX: true,
        isWordmark: true,
        rect: { x: 0.1, y: 0.45, w: 0.15, h: 0.05 },
      },
    ],
    cupZones,
  );
  assert.equal(report.ok, false);
  assert.equal(report.groups.base.length, 1);
  assert.equal(report.groups.sponsors.length, 1);
  assert.equal(report.groups.numbers.length, 1);
  assert.ok(report.issues.some((i) => i.code === "DUPLICATE_DYNAMIC_NUMBER"));
  assert.ok(report.issues.some((i) => i.code === "MIRRORED_WORDMARK"));
});

test("layersStore supports editable imported_base, sponsors on top, reorder, duplicate, merge-down, solo, ghost & Undo/Redo", () => {
  const store = new StudioLayersStore();
  const base = createEditableImportedBaseLayer({
    filename: "car_994512.tga",
    dataUrl: "data:image/png;base64,iVBORw0KGgo=",
    width: 2048,
    height: 2048,
  });
  assert.equal(base.locked, false);
  store.dispatch({ type: "ADD_LAYER", layer: base });

  const sp1 = {
    id: "sp-1",
    name: "MUNTRUME Puertas",
    kind: "sponsor",
    slot: "side_l",
    blendMode: "source-over",
    opacity: 1,
    transform: { x: 0, y: 0, scaleX: 0.9, scaleY: 0.9, rotation: 0, mirrorX: false },
    visible: true,
    locked: false,
  };
  store.dispatch({ type: "ADD_LAYER", layer: sp1 });
  assert.equal(store.getState().present[0].id, base.id);
  assert.equal(store.getState().present[1].id, "sp-1");

  // Ghost reference mode puts imported base underneath at translucent 30% opacity
  store.dispatch({ type: "SET_GHOST_REFERENCE", id: base.id, enabled: true });
  assert.equal(store.getState().present[0].ghostReference, true);
  assert.equal(store.getState().present[0].opacity, 0.3);

  // Duplicate + Solo + Merge Down
  store.dispatch({ type: "DUPLICATE_LAYER", id: "sp-1" });
  assert.equal(store.getState().present.length, 3);
  const dupId = store.getState().present[2].id;
  store.dispatch({ type: "TOGGLE_SOLO", id: dupId });
  assert.equal(getVisibleRenderLayers(store.getState()).length, 1);
  store.dispatch({ type: "TOGGLE_SOLO", id: dupId });

  store.dispatch({ type: "MERGE_DOWN", id: dupId });
  assert.equal(store.getState().present.length, 2);

  // Undo restores 3 layers, Redo goes back to 2
  assert.equal(store.canUndo(), true);
  store.dispatch({ type: "UNDO" });
  assert.equal(store.getState().present.length, 3);
  assert.equal(store.canRedo(), true);
  store.dispatch({ type: "REDO" });
  assert.equal(store.getState().present.length, 2);
});

test("skinImporter TGA round-trip and unpremultiplyEdgesInPlace preserve clean opaque pixels", () => {
  const rgba = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) {
    rgba[i * 4] = 16;
    rgba[i * 4 + 1] = 185;
    rgba[i * 4 + 2] = 129;
    rgba[i * 4 + 3] = 255;
  }
  // Semi-transparent edge pixel (50% premultiplied white -> unpremultiplies cleanly without dark halo)
  rgba[0] = 128;
  rgba[1] = 128;
  rgba[2] = 128;
  rgba[3] = 128;

  const imgData = { width: 4, height: 4, data: rgba };
  unpremultiplyEdgesInPlace(imgData);
  assert.equal(imgData.data[0], 255);
  assert.equal(imgData.data[3], 255);

  const tgaBytes = encodeTgaFromImageData(imgData, false);
  const decoded = decodeTgaToImageData(tgaBytes.buffer);
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 4);
  assert.equal(decoded.data[4], 16);
  assert.equal(decoded.data[5], 185);
  assert.equal(decoded.data[6], 129);
});

test("liveryAiCompiler compiles 3 example prompts and migrates layers cleanly to Porsche Cup 992.2 & Ferrari 296 GT3", () => {
  for (const ex of EXAMPLE_LIVERY_PROMPTS) {
    const plan = parseNaturalLiveryPrompt(ex.prompt, ex.carId);
    const validated = validateLiveryPlanJson(plan, ex.carId);
    const zones = loadRealZones(ex.carId);
    const compiled = compileLiveryPlanToLayers(validated, zones);
    assert.ok(compiled.layers.length >= 2, `Expected layers for ${ex.label}`);
    assert.ok(compiled.layers.every((l) => l.transform.mirrorX === false));
    assert.ok(compiled.summary.includes(zones.displayName));
  }

  // Darker variant helper
  const basePlan = parseNaturalLiveryPrompt(EXAMPLE_LIVERY_PROMPTS[0].prompt, "ferrari_296_gt3");
  const darker = makeDarkerVariantPlan(basePlan);
  assert.notEqual(darker.palette.primary, basePlan.palette.primary);

  // Cross-car migration prompt detection + migrateLayersToCar (McLaren 570S GT4 -> Porsche 911 Cup 992.2 & Ferrari 296 GT3)
  const migPrompt = parseNaturalLiveryPrompt(
    "pasa este diseño del McLaren 570S GT4 al Porsche 911 Cup 992.2",
    "mclaren_570s_gt4",
  );
  assert.equal(migPrompt.migration?.fromCarId, "mclaren_570s_gt4");
  assert.equal(migPrompt.migration?.toCarId, "porsche_911_cup_992_2");

  const sourceZones = loadRealZones("mclaren_570s_gt4");
  const sourceCompiled = compileLiveryPlanToLayers(basePlan, sourceZones);

  const cupZones = loadRealZones("porsche_911_cup_992_2");
  const toCup = migrateLayersToCar(sourceCompiled.layers, "mclaren_570s_gt4", "porsche_911_cup_992_2", cupZones);
  assert.equal(toCup.toCarId, "porsche_911_cup_992_2");
  assert.ok(toCup.relocatedCount >= 3);
  assert.ok(toCup.layers.every((l) => l.transform.mirrorX === false));

  const ferrariZones = loadRealZones("ferrari_296_gt3");
  const toFerrari = migrateLayersToCar(toCup.layers, "porsche_911_cup_992_2", "ferrari_296_gt3", ferrariZones);
  assert.equal(toFerrari.toCarId, "ferrari_296_gt3");
  assert.ok(toFerrari.relocatedCount >= 3);
  assert.equal(toFerrari.needsReview.length, 0);
});

import { DISCIPLINE_SAFE_ZONES, IRACING_CARS, listCarsByDiscipline, matchIracingCar } from "./iracingCars.ts";
import { encodeSpecMapTga, finishToSpecRgb } from "./specMap.ts";
import { autoFixAllLayers, buildTradingPaintsZip, validateTradingPaintsReadiness } from "./uvValidator.ts";
import { DEFAULT_MMT_TEAM_PRESETS, cloneTeamPresetToCar } from "./teamPresets.ts";
import { compileLiveryPlanV2, parsePromptToLiveryPlanV2 } from "./liveryAiV2.ts";

test("iracingCars separates 4 disciplines, orders by popularity and adapts safe zones per discipline", () => {
  const sports = listCarsByDiscipline("sports_car");
  const formula = listCarsByDiscipline("formula");
  const oval = listCarsByDiscipline("oval");
  const dirt = listCarsByDiscipline("dirt");
  assert.ok(sports.some((c) => c.carId === "porsche_911_cup_992_2"));
  assert.ok(formula.some((c) => c.carId === "dallara_ir18") && formula.some((c) => c.carId === "super_formula_sf23"));
  assert.ok(oval.some((c) => c.carId === "nascar_nextgen_mustang") && oval.some((c) => c.carId === "nascar_truck_f150"));
  assert.ok(dirt.length >= 3);
  assert.ok(sports[0].popularity <= sports[sports.length - 1].popularity);
  assert.equal(matchIracingCar("porsche_992_2_cup")?.carId, "porsche_911_cup_992_2");
  assert.ok(DISCIPLINE_SAFE_ZONES.formula.zones.halo && DISCIPLINE_SAFE_ZONES.formula.zones.sidepods);
  assert.ok(IRACING_CARS.length >= 30);
});

test("specMap, uvValidator autoFixAllLayers, Trading Paints ZIP and teamPresets cloning work deterministically", async () => {
  const matteRgb = finishToSpecRgb("matte");
  const chromeRgb = finishToSpecRgb("chrome");
  assert.ok(matteRgb.g > 180 && chromeRgb.r > 230);
  const specBytes = encodeSpecMapTga(2048, "satin");
  assert.equal(specBytes[2], 2); // uncompressed true-color TGA

  const cupZones = loadRealZones("porsche_911_cup_992_2");
  const brokenLayers = [
    {
      id: "bad-lh",
      name: "liveryhaus white",
      kind: "sponsor",
      slot: "side_l",
      blendMode: "source-over",
      opacity: 1,
      transform: { x: 0, y: 0, scaleX: 1.8, scaleY: 1.8, rotation: 0, mirrorX: true },
      visible: true,
      locked: false,
      assetWidth: 3000,
      assetHeight: 394,
      assetFile: "liveryhaus-white.svg",
      sourceTag: "liveryhaus",
    },
  ];
  const pre = validateTradingPaintsReadiness(brokenLayers, cupZones);
  assert.equal(pre.ok, false);
  assert.ok(pre.issues.some((i) => i.code === "MISSING_MUNTRUME_SIDES"));
  assert.ok(pre.issues.some((i) => i.code === "MIRRORED_WORDMARK"));

  const fixed = autoFixAllLayers(brokenLayers, cupZones, 0.15);
  assert.ok(fixed.logs.length >= 2);
  const post = validateTradingPaintsReadiness(fixed.layers, cupZones);
  assert.equal(post.ok, true);

  const zipRes = await buildTradingPaintsZip({
    carId: "porsche_911_cup_992_2",
    displayName: "Porsche 911 Cup (992.2)",
    customerId: "994512",
    format: "tga",
    resolution: 2048,
    finish: "matte",
    diffuseBlob: new Blob([new Uint8Array(64)]),
    specBlob: new Blob([new Uint8Array(64)]),
    layers: fixed.layers,
    validation: post,
  });
  assert.ok(zipRes.filename.includes("porsche_911_cup_992_2"));
  assert.ok(zipRes.blob.size > 0);

  // Team presets (#16, #1, #22) + clone to another car via migrateLayersToCar
  assert.deepEqual(
    DEFAULT_MMT_TEAM_PRESETS.map((p) => p.carNumber),
    ["16", "1", "22"],
  );
  const cloned = cloneTeamPresetToCar(DEFAULT_MMT_TEAM_PRESETS[0], "porsche_911_cup_992_2", cupZones);
  assert.equal(cloned.preset.carId, "porsche_911_cup_992_2");
  assert.equal(cloned.preset.dynamicNumbersOnly, true);
});

test("Chatbot v2 LiveryPlanV2 passes all 3 reference scenarios (Paul Ricard GT3, Cup 992.2 migration, imported base)", () => {
  // Case 1: GT Endurance en Paul Ricard con Ferrari 296 GT3
  const fZones = loadRealZones("ferrari_296_gt3");
  const p1 = parsePromptToLiveryPlanV2(
    "GT Endurance Paul Ricard rojo corsa mate con MUNTRUME en puertas y liveryhaus en alerón y morro",
    "ferrari_296_gt3",
  );
  const c1 = compileLiveryPlanV2(p1, fZones);
  assert.equal(c1.plan.carId, "ferrari_296_gt3");
  assert.ok(c1.layers.every((l) => l.transform.mirrorX === false));
  assert.ok(c1.usedZones.includes("side_l") && c1.usedZones.includes("wing"));

  // Case 2: Migración a Porsche 911 Cup 992.2
  const cupZones = loadRealZones("porsche_911_cup_992_2");
  const p2 = parsePromptToLiveryPlanV2(
    "pasa este Ferrari 296 GT3 al nuevo Porsche 911 Cup 992.2",
    "ferrari_296_gt3",
  );
  assert.equal(p2.action, "migrate_car");
  assert.equal(p2.targetCarId, "porsche_911_cup_992_2");
  const c2 = compileLiveryPlanV2(p2, cupZones, undefined, { existingLayers: c1.layers });
  assert.equal(c2.collisionStatus, "OK");
  assert.ok(c2.layers.every((l) => l.transform.mirrorX === false));

  // Case 3: Edición sobre skin importada conservando la base (apply_on_top)
  const importedBase = createEditableImportedBaseLayer({
    filename: "my_custom_car.tga",
    dataUrl: "data:image/png;base64,iVBORw0KGgo=",
    width: 2048,
    height: 2048,
  });
  const p3 = parsePromptToLiveryPlanV2(
    "aplica encima conservando la base MUNTRUME en puertas y liveryhaus en alerón",
    "ferrari_296_gt3",
  );
  assert.equal(p3.action, "apply_on_top");
  const c3 = compileLiveryPlanV2(p3, fZones, undefined, { existingLayers: [importedBase], baseLuminance01: 0.85 });
  assert.equal(c3.layers[0].id, importedBase.id); // Imported base preserved underneath!
  assert.ok(c3.layers.slice(1).some((l) => l.sourceTag === "liveryhaus" && l.name.includes("ink"))); // Light background >= 0.45 picked dark ink variant!
});

import { LAYOUT_PRESETS, compileLayoutPresetToLayers, mergeLayoutBelowSponsors } from "./layoutPresets.ts";
import { generateSponsorAutoLayout, restoreTemplateAnchors, shuffleSponsorPositions } from "./sponsorAutoLayout.ts";
import { evaluateTradingPaintsExportGate, generateLiveryPack } from "./liveryPackGenerator.ts";

test("Master UV templates include bgLuminance, occupiedMasks and calibrated anchorPresets (>=15% safeMargin)", () => {
  for (const id of ["porsche_911_cup_992_2", "ferrari_296_gt3", "ford_mustang_gt3", "porsche_911_gt3_r", "mclaren_720s_gt3_evo"]) {
    const z = loadRealZones(id);
    assert.equal(z.anchorStatus, "calibrated", `${id} should have calibrated anchors`);
    assert.ok(z.bgLuminance && typeof z.bgLuminance.side_l === "number");
    assert.ok(z.occupiedMasks && z.occupiedMasks.numberPlates.length > 0 && z.occupiedMasks.airIntakes.length > 0);
    assert.ok(z.anchorPresets && z.anchorPresets.muntrume_wordmark.mirrorX === false);
    assert.ok(z.anchorPresets.liveryhaus_banner.safeMargin >= 0.15);
  }
});

test("sponsorAutoLayout (Clean/Endurance/Full), shuffle, restoreAnchors, layoutPresets & Prompt-to-Pack 3 variants", () => {
  const cupZones = loadRealZones("porsche_911_cup_992_2");
  const clean = generateSponsorAutoLayout("clean_factory", cupZones, []);
  const enduro = generateSponsorAutoLayout("team_endurance", cupZones, []);
  const full = generateSponsorAutoLayout("full_grid", cupZones, []);
  assert.ok(clean.layers.length >= 3 && enduro.layers.length >= 5 && full.layers.length >= 6);
  assert.ok(enduro.layers.every((l) => l.transform.mirrorX === false));

  // Light background selects ink Liveryhaus variant
  const lightEnduro = generateSponsorAutoLayout("team_endurance", cupZones, [], {
    liveLuminance: { wing: 0.85, bumper: 0.85, side_l: 0.85 },
  });
  assert.ok(lightEnduro.layers.some((l) => l.sourceTag === "liveryhaus" && l.name.includes("ink")));

  // Shuffle & restore anchors
  const shuffled = shuffleSponsorPositions(enduro.layers, cupZones, 1);
  assert.notEqual(shuffled.layers[0].slot, enduro.layers[0].slot);
  const restored = restoreTemplateAnchors(shuffled.layers, cupZones);
  assert.ok(restored.layers.some((l) => l.sourceTag === "liveryhaus" && l.slot === "rear_wing"));

  // Parametric base layouts strictly sit BELOW sponsors
  assert.deepEqual(
    LAYOUT_PRESETS.map((p) => p.id),
    ["split_aero", "endurance_band", "heritage_stripes", "stealth_accent"],
  );
  const splitAero = compileLayoutPresetToLayers("split_aero", { angleDeg: -20, thickness: 0.16, finish: "satin", accentTone: "coral" }, cupZones);
  const merged = mergeLayoutBelowSponsors(enduro.layers, splitAero.layers);
  const lastBaseIdx = Math.max(...merged.map((l, i) => (l.kind === "base" || l.kind === "stripe" ? i : -1)));
  const firstSponsorIdx = merged.findIndex((l) => l.kind === "sponsor");
  assert.ok(lastBaseIdx < firstSponsorIdx, "Parametric base layout MUST remain strictly below sponsor layers");

  // Prompt-to-Pack generates 3 coherent editable variants (Principal, Oscura/Nocturna, Limpia/Media)
  const pack = generateLiveryPack("#16 endurance ferrari_296_gt3 con MUNTRUME y liveryhaus", loadRealZones("ferrari_296_gt3"), []);
  assert.equal(pack.plan.teamNumber, "16");
  assert.deepEqual(
    pack.variants.map((v) => v.label),
    ["Principal", "Oscura/Nocturna", "Limpia/Media"],
  );
  assert.ok(pack.variants.every((v) => v.layers.length >= 4 && v.layers.every((l) => l.transform.mirrorX === false)));

  // Pre-Trading Paints Export Gate blocks mirrored wordmark and passes clean variant
  const gateOk = evaluateTradingPaintsExportGate(pack.variants[0].layers, loadRealZones("ferrari_296_gt3"), 2048);
  assert.equal(gateOk.canExport, true);
  const mirroredCopy = pack.variants[0].layers.map((l) =>
    l.sourceTag === "liveryhaus" ? { ...l, transform: { ...l.transform, mirrorX: true } } : l,
  );
  const gateBlocked = evaluateTradingPaintsExportGate(mirroredCopy, loadRealZones("ferrari_296_gt3"), 2048);
  assert.equal(gateBlocked.canExport, false);
});
