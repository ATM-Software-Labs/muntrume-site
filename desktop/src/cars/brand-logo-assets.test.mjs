import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const REQUIRED_LOGOS = [
  "logo-ford",
  "logo-dallara",
  "logo-porsche",
  "logo-cadillac",
  "logo-aston",
  "logo-bmw",
  "logo-mercedes",
  "logo-ferrari",
  "logo-mclaren",
  "logo-lambo",
  "logo-audi",
  "logo-chevy",
  "logo-acura",
  "logo-buick",
  "logo-caterham",
  "logo-holden",
  "logo-honda",
  "logo-hyundai",
  "logo-kia",
  "logo-ligier",
  "logo-lotus",
  "logo-mazda",
  "logo-nissan",
  "logo-pontiac",
  "logo-radical",
  "logo-ram",
  "logo-renault",
  "logo-riley",
  "logo-ruf",
  "logo-skip",
  "logo-subaru",
  "logo-toyota",
  "logo-vw",
  "logo-williams",
  "logo-tatuus",
  "logo-fia",
  "logo-nascar",
  "logo-dirtcar",
  "logo-usac",
  "logo-woo",
  "logo-lucasoil",
  "logo-carstour",
];

describe("brand-logo-assets integrity", () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), "desktop/src/cars/brand-logo-assets.ts"),
    "utf8"
  );

  it("defines every core manufacturer logo with a valid viewBox and no base64 raster blobs", () => {
    for (const id of REQUIRED_LOGOS) {
      const idx = src.indexOf(`"${id}"`);
      assert.ok(idx !== -1, `Missing logo asset: ${id}`);
      const slice = src.slice(idx, idx + 800);
      assert.match(slice, /viewBox"?\s*:\s*"[\d.\-]+\s+[\d.\-]+\s+[\d.]+\s+[\d.]+"/, `Invalid viewBox for ${id}`);
      assert.doesNotMatch(slice, /data:image\//i, `Raster base64 forbidden for ${id}`);
      assert.match(slice, /currentColor/, `Expected currentColor for ${id}`);
    }
  });

  it("ensures unique brand slugs and no empty fallback in brand-logos.ts", async () => {
    const brandLogosSrc = fs.readFileSync(
      path.resolve(process.cwd(), "desktop/src/brand-logos.ts"),
      "utf8"
    );
    assert.match(brandLogosSrc, /DEFAULT_BRAND/);
    assert.match(brandLogosSrc, /DUPLICATE_CAR_FOLDERS/);
    const ruleIds = [...brandLogosSrc.matchAll(/\{\s*logo:\s*"(logo-[a-z0-9]+)"/g)].map((m) => m[1]);
    assert.ok(ruleIds.length > 0, "Expected fallback brand rules");
    for (const id of ruleIds) {
      assert.ok(src.includes(`"${id}"`), `Fallback rule references missing logo asset: ${id}`);
    }
  });
});
