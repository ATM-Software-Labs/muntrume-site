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

  it("keeps the five HUD marks readable at 22x14", () => {
    const lucasoil = src.slice(src.indexOf('"logo-lucasoil"'), src.indexOf('"logo-lucasoil"') + 900);
    assert.match(lucasoil, /"viewBox": "0 0 28 14"/);
    assert.match(lucasoil, /M1\.6 1\.4h3\.1/);
    assert.doesNotMatch(lucasoil, /M22\.2 7/);

    const dallara = src.slice(src.indexOf('"logo-dallara"'), src.indexOf('"logo-dallara"') + 900);
    assert.match(dallara, /"viewBox": "0 0 28 18"/);
    assert.match(dallara, /M8\.15 1\.45h6\.15/);
    assert.doesNotMatch(dallara, /M4\.2 3\.2h8\.1/);

    const ferrari = src.slice(src.indexOf('"logo-ferrari"'), src.indexOf('"logo-ferrari"') + 1200);
    assert.match(ferrari, /M4\.2 2\.1h15\.6/);
    assert.match(ferrari, /M12\.7 8\.15H16\.15/);
    assert.doesNotMatch(ferrari, /M8\.6 2\.6c1\.2/);

    const porsche = src.slice(src.indexOf('"logo-porsche"'), src.indexOf('"logo-porsche"') + 1200);
    assert.match(porsche, /M11\.2 4\.35h1\.6/);
    assert.match(porsche, /M6\.15 6\.15h4\.45/);
    assert.doesNotMatch(porsche, /M8\.2 7\.4/);

    const ram = src.slice(src.indexOf('"logo-ram"'), src.indexOf('"logo-ram"') + 1200);
    assert.match(ram, /M8\.2 8\.7C4\.55/);
    assert.doesNotMatch(ram, /a\.9\.9 0 1 0/);
  });
});
