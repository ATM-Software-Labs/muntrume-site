/** Generates workers/muntru-bot/brand-emojis.json (gitignored) from public/assets/brand/logos when missing.
 * Shared by workers/muntru-bot/build.mjs and the site `npm run build` so a clean checkout can bundle bop-laps.mjs. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");

export async function ensureBrandEmojisJson() {
  const dest = path.join(HERE, "brand-emojis.json");
  if (fs.existsSync(dest)) return;
  const { default: sharp } = await import("sharp");
  const MAP = [
    { brand: "Acura", key: "brand_acura", file: "logo-acura.svg" },
    { brand: "Aston Martin", key: "brand_aston", file: "logo-aston.svg" },
    { brand: "Audi", key: "brand_audi", file: "logo-audi.svg" },
    { brand: "BMW", key: "brand_bmw", file: "logo-bmw.svg" },
    { brand: "Cadillac", key: "brand_cadillac", file: "logo-cadillac.svg" },
    { brand: "Chevrolet", key: "brand_chevy", file: "logo-chevy.svg" },
    { brand: "Dallara", key: "brand_dallara", file: "logo-dallara.svg" },
    { brand: "Ferrari", key: "brand_ferrari", file: "logo-ferrari.svg" },
    { brand: "FIA", key: "brand_fia", file: "logo-fia.svg" },
    { brand: "Ford", key: "brand_ford", file: "logo-ford.svg" },
    { brand: "Lamborghini", key: "brand_lambo", file: "logo-lambo.svg" },
    { brand: "McLaren", key: "brand_mclaren", file: "logo-mclaren.svg" },
    { brand: "Mercedes-AMG", key: "brand_mercedes", file: "logo-mercedes.svg" },
    { brand: "Porsche", key: "brand_porsche", file: "logo-porsche.webp" },
    { brand: "Honda", key: "brand_honda", file: "logo-honda.svg" },
    { brand: "Hyundai", key: "brand_hyundai", file: "logo-hyundai.svg" },
    { brand: "Ligier", key: "brand_ligier", file: "logo-ligier.svg" },
    { brand: "Toyota", key: "brand_toyota", file: "logo-toyota.svg" },
  ];
  const out = {};
  for (const item of MAP) {
    const src = path.join(ROOT, "public", "assets", "brand", "logos", item.file);
    if (!fs.existsSync(src)) continue;
    const buf = await sharp(src, { density: 300 })
      .resize(128, 128, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
    out[item.key] = { brand: item.brand, name: item.key, dataUri: `data:image/png;base64,${buf.toString("base64")}` };
  }
  fs.writeFileSync(dest, JSON.stringify(out, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await ensureBrandEmojisJson();
}
