import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  alignToTemplateOutline,
  buildExternalAiPrompt,
  buildZoneDefinitionFromUvMap,
  createPixelBuffer,
  detectEmptyZones,
  fillNormRect,
  generateSampleAiPaint,
  maskExcludedZones,
  planSizeNormalization,
  layoutZoneMap,
  rasterizePaintTemplate,
  reapplyDecalOrientation,
  zoneMapLabelIssues,
  resizePixelBuffer,
  zoneRectsFromDefinition,
} from "./external-ai-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

function loadBmwDef() {
  const uv = JSON.parse(readFileSync(path.join(root, "src/data/uv-maps/bmwm4gt3.json"), "utf8"));
  return buildZoneDefinitionFromUvMap(uv);
}

describe("external-ai prompt", () => {
  it("builds an English prompt with style, size, and no-decal rules", () => {
    const def = loadBmwDef();
    const prompt = buildExternalAiPrompt({
      style: "navy and gold endurance stripes",
      carName: def.carName,
      carSlug: def.carSlug,
      width: 2048,
      height: 2048,
      zones: def.zones,
    });
    assert.match(prompt, /navy and gold endurance stripes/);
    assert.match(prompt, /2048x2048/);
    assert.match(prompt, /Paint ONLY the base livery/);
    assert.match(prompt, /Do NOT add any text, numbers/);
    assert.match(prompt, /EXCLUDED/);
    assert.match(prompt, /No perspective, no 3D rendering/);
    assert.match(prompt, /THIS SIDE UP/);
    assert.match(prompt, /left side are mirrored in UV space/);
    assert.doesNotMatch(prompt, /\bHYMO\b/i);
  });
});

describe("size normalization", () => {
  it("resizes to the template and warns when aspect differs", () => {
    const same = planSizeNormalization(2048, 2048, 2048, 2048);
    assert.equal(same.resized, false);
    assert.equal(same.aspectDiffers, false);

    const scaled = planSizeNormalization(1024, 1024, 2048, 2048);
    assert.equal(scaled.resized, true);
    assert.equal(scaled.aspectDiffers, false);
    assert.equal(scaled.width, 2048);

    const wide = planSizeNormalization(1920, 1080, 2048, 2048);
    assert.equal(wide.resized, true);
    assert.equal(wide.aspectDiffers, true);

    const src = createPixelBuffer(4, 2, [10, 20, 30, 255]);
    const { buffer, plan } = resizePixelBuffer(src, 8, 8);
    assert.equal(plan.aspectDiffers, true);
    assert.equal(buffer.width, 8);
    assert.equal(buffer.height, 8);
    assert.equal(buffer.data[0], 10);
  });
});

describe("zone masking", () => {
  it("restores excluded number plates and unzoned background from the template", () => {
    const def = loadBmwDef();
    const template = rasterizePaintTemplate(def, 64);
    const ai = generateSampleAiPaint(def, 64);
    const plate = def.zones.find((z) => z.excluded);
    assert.ok(plate, "BMW UV map should expose number plates");
    fillNormRect(ai, plate, [255, 0, 0, 255]);
    const { buffer, restored } = maskExcludedZones(ai, template, def);
    assert.ok(restored > 0);
    const x = Math.floor((plate.x + plate.w * 0.5) * 64);
    const y = Math.floor((plate.y + plate.h * 0.5) * 64);
    const i = (y * 64 + x) * 4;
    assert.equal(buffer.data[i], template.data[i]);
    assert.equal(buffer.data[i + 1], template.data[i + 1]);
    assert.notEqual(buffer.data[i], 255);
  });

  it("flags empty paint zones against a blank template", () => {
    const def = loadBmwDef();
    const template = rasterizePaintTemplate(def, 64);
    const empty = detectEmptyZones(template, template, def);
    assert.ok(empty.length >= 3);
    const painted = generateSampleAiPaint(def, 64);
    const stillEmpty = detectEmptyZones(painted, template, def);
    assert.ok(stillEmpty.length < empty.length);
  });
});

describe("decal re-application orientation", () => {
  it("keeps left-side text at 0° and right-side text at 180°, mirroring without flipX", () => {
    const def = loadBmwDef();
    const zones = zoneRectsFromDefinition(def);
    assert.ok(zones.leftSide && zones.rightSide);

    const leftText = {
      id: "txt-l",
      kind: "text",
      text: "MUNTRU",
      x: zones.leftSide.x + zones.leftSide.w * 0.5,
      y: zones.leftSide.y + zones.leftSide.h * 0.5,
      rotation: 180,
      scale: 0.16,
      mirrorX: true,
      zoneHint: "leftSide",
      color: "#ffffff",
    };
    const oriented = reapplyDecalOrientation([leftText], zones);
    assert.equal(oriented.length, 2);
    assert.equal(oriented[0].rotation, 0, "left door text must read forwards");
    assert.equal(oriented[0].flipX, false);
    assert.equal(oriented[1].zoneHint, "rightSide");
    assert.equal(oriented[1].rotation, 180, "right door copy must stay upright via 180° UV rotation");
    assert.equal(oriented[1].flipX, false, "lettering must never be mirrored");
    assert.ok(oriented[1].y < oriented[0].y, "right side sits toward the top of a stacked iRacing UV");
  });
});

describe("outline alignment", () => {
  it("translates a shifted sheet back onto the template outline", () => {
    const template = createPixelBuffer(32, 32, [0, 0, 0, 255]);
    fillNormRect(template, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }, [200, 200, 200, 255]);
    const shifted = createPixelBuffer(32, 32, [0, 0, 0, 255]);
    fillNormRect(shifted, { x: 0.34, y: 0.25, w: 0.5, h: 0.5 }, [200, 200, 200, 255]);
    const result = alignToTemplateOutline(shifted, template, { maxShift: 0.2 });
    assert.equal(result.aligned, true);
    assert.ok(result.dx < 0);

    const same = alignToTemplateOutline(template, template, { maxShift: 0.2 });
    assert.equal(same.aligned, false);
    assert.equal(same.reason, "already-aligned");
  });
});

describe("zone map labels", () => {
  it("keeps numbered markers inside zones and orientation hints in empty margins at 2048", () => {
    for (const slug of ["bmwm4gt3", "porsche992rgt3"]) {
      const uv = JSON.parse(readFileSync(path.join(root, `src/data/uv-maps/${slug}.json`), "utf8"));
      const def = buildZoneDefinitionFromUvMap(uv);
      const layout = layoutZoneMap(def, 2048);
      assert.equal(layout.size, 2048);
      assert.equal(layout.markers.length, def.zones.length);
      assert.ok(layout.markers.some((m) => m.text === "X"), slug + " should mark excluded plates with X");
      assert.ok(layout.orientation.some((o) => o.text === "THIS SIDE UP"));
      assert.ok(layout.orientation.some((o) => o.text === "FRONT"));
      assert.ok(layout.orientation.some((o) => o.text === "REAR"));
      assert.equal(layout.legend?.lines.length, def.zones.length + 1);
      assert.ok((layout.legend?.h || 0) >= Math.ceil((def.zones.length + 1) / (layout.legend?.cols || 1)) * 12);
      const issues = zoneMapLabelIssues(layout);
      assert.deepEqual(issues, [], slug + " label issues:\n" + issues.join("\n"));
    }
  });
});

describe("generated zone files", () => {
  it("ships a JSON definition for the BMW M4 GT3 UV map", () => {
    const file = path.join(root, "src/data/skins-ai-zones/bmwm4gt3.json");
    assert.equal(existsSync(file), true);
    const def = JSON.parse(readFileSync(file, "utf8"));
    assert.equal(def.carSlug, "bmwm4gt3");
    assert.ok(def.zones.some((z) => z.id === "hood"));
    assert.ok(def.zones.some((z) => z.id === "leftSide"));
    assert.ok(def.zones.some((z) => z.excluded));
  });
});
