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

  it("keeps Dallara as the compact first-letter mark (same height as other brands, not the wide wordmark)", () => {
    const idx = src.indexOf('"logo-dallara"');
    const end = src.indexOf('"sourceUrl"', idx);
    const entry = src.slice(idx, end);
    assert.match(entry, /"viewBox":\s*"0 0 24 24"/);
    assert.equal((entry.match(/<path /g) || []).length, 1, "single compact path");
    const scale = Number(entry.match(/scale\(([\d.]+)\)/)?.[1]);
    assert.ok(scale >= 1, `mark must fill the 24x24 box (scale ${scale}); the wordmark used 0.228`);
    assert.ok(entry.length < 4500, `Dallara asset looks like the full wordmark (${entry.length} chars)`);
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
