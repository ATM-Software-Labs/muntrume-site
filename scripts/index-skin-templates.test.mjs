import assert from "node:assert/strict";
import test from "node:test";
import { buildTemplateCatalog, classifyTemplateAsset } from "./index-skin-templates.mjs";

test("classifyTemplateAsset detects carSlug, kind, and dimensions", () => {
  assert.deepEqual(classifyTemplateAsset("ferrari296gt3/car_wireframe_4096x4096.png"), {
    carSlug: "ferrari296gt3",
    kind: "wireframe",
    dimensions: "4096x4096",
    file: "car_wireframe_4096x4096.png",
  });
  assert.equal(classifyTemplateAsset("porsche992gt3r/mmt_decal_2048x2048.png").kind, "decal");
  assert.equal(classifyTemplateAsset("porsche992gt3r/car_spec_2048x2048.tga").kind, "spec");
  assert.equal(classifyTemplateAsset("bmwm4gt3/meta.json").kind, "meta");
});

test("buildTemplateCatalog deduplicates sha256 and excludes local Windows paths", () => {
  const catalog = buildTemplateCatalog([
    { rel: "ferrari296gt3/template_2048x2048.psd", sha256: "h1" },
    { rel: "ferrari296gt3/template_copy.psd", sha256: "h1" },
    { rel: "bmwm4gt3/wireframe_4096x4096.png", sha256: "h2" },
  ]);
  assert.equal(catalog.count, 2);
  assert.equal(catalog.duplicatesSkipped, 1);
  assert.doesNotMatch(JSON.stringify(catalog), /[A-Za-z]:\\Users\\/);
});
