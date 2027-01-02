import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import JSZip from "jszip";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BRAND_DIR = path.join(ROOT, "public", "assets", "brand");
const ZIP_ROOT_PATH = path.join(ROOT, "muntrume-logos.zip");
const ZIP_PUBLIC_PATH = path.join(BRAND_DIR, "muntrume-logos.zip");

const CATEGORIES = [
  { id: "01-marca-principal", title: "01 · Marca Principal", subtitle: "Lockup oficial, monocromos a 1 tinta y wordmark compacto MUNTRUME." },
  { id: "02-isotipo-ui", title: "02 · Isotipo y Símbolo UI", subtitle: "Símbolo M-Dot libre y pastilla cuadrada calibrada para escalas desde 16 px." },
  { id: "03-vehiculo-y-livery", title: "03 · Vehículo y Livery", subtitle: "Banda parabrisas/alerón, emblema vertical de endplate y placa oficial de dorsal GT3." }
];

const BRAND_PALETTE = [
  { name: "Carbon Pitch", hex: "#090D12", rgb: "9, 13, 18", usage: "Superficie oscura principal y tinta sobre claro" },
  { name: "Pure White", hex: "#FFFFFF", rgb: "255, 255, 255", usage: "Superficie clara principal y tinta sobre oscuro" },
  { name: "Emerald Racing", hex: "#10B981", rgb: "16, 185, 129", usage: "Acento corporativo único sobre fondo oscuro" },
  { name: "Emerald Print", hex: "#059669", rgb: "5, 150, 105", usage: "Acento corporativo calibrado sobre fondo claro" }
];

const CURATED_ASSETS = [
  // 01 · Marca Principal (6)
  { category: "01-marca-principal", surface: "dark", slug: "muntrume-primary-dark", src: "muntrume-racing-full-emerald-dark.svg", pngW: 2400, pngH: 480, keepPublicPng: "muntrume-racing-full-emerald-dark.png", desc: "Lockup principal MUNTRUME MOTORSPORT (#FFFFFF + #10B981 · fondos oscuros)" },
  { category: "01-marca-principal", surface: "light", slug: "muntrume-primary-light", src: "muntrume-racing-full-emerald-light.svg", pngW: 2400, pngH: 480, keepPublicPng: "muntrume-racing-full-emerald-light.png", desc: "Lockup principal MUNTRUME MOTORSPORT (#090D12 + #059669 · fondos claros)" },
  { category: "01-marca-principal", surface: "dark", slug: "muntrume-primary-mono-white", src: "muntrume-racing-full-mono-white.svg", pngW: 2400, pngH: 480, desc: "Lockup monocromo 100% blanco (#FFFFFF · fibra de carbono y cristales)" },
  { category: "01-marca-principal", surface: "light", slug: "muntrume-primary-mono-black", src: "muntrume-racing-full-mono-black.svg", pngW: 2400, pngH: 480, desc: "Lockup monocromo 100% negro (#090D12 · vinilo de corte e impresión 1 tinta)" },
  { category: "01-marca-principal", surface: "dark", slug: "muntrume-wordmark-dark", src: "muntrume-racing-wordmark-dark.svg", pngW: 2400, pngH: 384, keepPublicPng: "muntrume-racing-wordmark-dark.png", desc: "Wordmark compacto MUNTRUME (#FFFFFF · laterales, faldones y HUD oscuro)" },
  { category: "01-marca-principal", surface: "light", slug: "muntrume-wordmark-light", src: "muntrume-racing-wordmark-light.svg", pngW: 2400, pngH: 384, keepPublicPng: "muntrume-racing-wordmark-light.png", desc: "Wordmark compacto MUNTRUME (#090D12 · carrocerías claras y prensa)" },

  // 02 · Isotipo y Símbolo UI (4)
  { category: "02-isotipo-ui", surface: "dark", slug: "muntrume-mark-dark", src: "muntrume-icon-mdot-mark-dark.svg", pngW: 2048, pngH: 2048, desc: "Isotipo M-Dot sin caja (#FFFFFF + #10B981 · ropa, casco y UI oscura)" },
  { category: "02-isotipo-ui", surface: "light", slug: "muntrume-mark-light", src: "muntrume-icon-mdot-mark-light.svg", pngW: 2048, pngH: 2048, desc: "Isotipo M-Dot sin caja (#090D12 + #059669 · prensa, morro y UI clara)" },
  { category: "02-isotipo-ui", surface: "dark", slug: "muntrume-avatar-dark", src: "muntrume-icon-mdot-dark.svg", pngW: 2048, pngH: 2048, desc: "Pastilla cuadrada oscura (#090D12 · favicon, Discord, app y ficha piloto)" },
  { category: "02-isotipo-ui", surface: "light", slug: "muntrume-avatar-light", src: "muntrume-icon-mdot-light.svg", pngW: 2048, pngH: 2048, desc: "Pastilla cuadrada clara (#FFFFFF · documentos y perfiles sobre fondo blanco)" },

  // 03 · Vehículo y Livery (6)
  { category: "03-vehiculo-y-livery", surface: "dark", slug: "muntrume-visor-dark", src: "muntrume-visor-strip-dark.svg", pngW: 2560, pngH: 400, desc: "Banda parabrisas / alerón trasero (#FFFFFF + #10B981 · cristal tintado)" },
  { category: "03-vehiculo-y-livery", surface: "light", slug: "muntrume-visor-light", src: "muntrume-visor-strip-light.svg", pngW: 2560, pngH: 400, desc: "Banda parabrisas / alerón trasero (#090D12 + #059669 · alerón claro)" },
  { category: "03-vehiculo-y-livery", surface: "dark", slug: "muntrume-endplate-dark", src: "muntrume-endplate-vertical-dark.svg", pngW: 880, pngH: 2400, desc: "Emblema vertical endplate / pilar B (#FFFFFF + #10B981 · carbono oscuro)" },
  { category: "03-vehiculo-y-livery", surface: "light", slug: "muntrume-endplate-light", src: "muntrume-endplate-vertical-light.svg", pngW: 880, pngH: 2400, desc: "Emblema vertical endplate / pilar B (#090D12 + #059669 · superficie clara)" },
  { category: "03-vehiculo-y-livery", surface: "dark", slug: "muntrume-numberplate-dark", src: "muntrume-numberplate-dark.svg", pngW: 2400, pngH: 1760, desc: "Placa oficial de dorsal GT3 stealth (zona limpia para número en puerta/capó)" },
  { category: "03-vehiculo-y-livery", surface: "light", slug: "muntrume-numberplate-light", src: "muntrume-numberplate-light.svg", pngW: 2400, pngH: 1760, desc: "Placa oficial de dorsal GT3 reglamentaria blanca (puertas y capó)" }
];

function buildSvgHtml(svgMarkup, w, h) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body {
    width: ${w}px;
    height: ${h}px;
    margin: 0;
    padding: 0;
    overflow: hidden;
    background: transparent !important;
  }
  svg { display: block; width: ${w}px; height: ${h}px; }
</style>
</head>
<body>${svgMarkup}</body>
</html>`;
}

function buildReadme(entries) {
  const lines = [
    "==============================================================================",
    "MUNTRUME MOTORSPORT — CURATED BRAND & LIVERY SYSTEM (muntrume-logos.zip)",
    "==============================================================================",
    "",
    "Guia oficial            : https://muntru.me/paddock/marca/",
    "Skins Studio 2D/3D      : https://skins.muntru.me/",
    "Contacto                : info@muntru.me",
    "Base                    : Sant Andreu, Barcelona, Catalunya, Espana",
    "",
    "1. FILOSOFIA Y ESTRUCTURA DEL PAQUETE",
    "------------------------------------------------------------------------------",
    `Sistema depurado de ${entries.length} activos defendibles en produccion (${entries.length * 2} archivos PNG HD + SVG).`,
    "Sin degradados artificiales, sin verdes neon, sin escudos recargados ni PDFs.",
    "",
    "  00-BRAND-INDEX-PREVIEW.png  Hoja editorial de referencia con los 16 activos",
    "  manifest.json               Catalogo tecnico (rutas, escalas y paleta)",
    "  README.txt                  Reglas de uso, espaciado y archivos a evitar",
    "  01-marca-principal/         svg/ + png/ (6 activos · lockup, mono, wordmark)",
    "  02-isotipo-ui/              svg/ + png/ (4 activos · isotipo M-Dot y pastillas)",
    "  03-vehiculo-y-livery/       svg/ + png/ (6 activos · visor, endplate, dorsal)",
    "",
    "2. NOTA SOBRE LOGOS DE LIVERYHAUS",
    "------------------------------------------------------------------------------",
    "Los logotipos de Liveryhaus NO estan incluidos ni han sido regenerados ni",
    "modificados en este paquete. Se utilizan tal cual desde su ZIP oficial.",
    "",
    "3. PALETA ACTIVA (UNICO ACENTO CORPORATIVO)",
    "------------------------------------------------------------------------------",
  ];
  for (const c of BRAND_PALETTE) {
    lines.push(`  - ${c.name.padEnd(16)} ${c.hex}   RGB(${c.rgb.padEnd(13)})  ${c.usage}`);
  }
  lines.push("");
  lines.push("4. REGLAS BREVES DE ESPACIADO Y ESCALA MINIMA");
  lines.push("------------------------------------------------------------------------------");
  lines.push("  - Margen de seguridad : minimo 15% del ancho total (o 1x ancho de asta M).");
  lines.push("  - Escala minima UI    : 16 px para M-Dot, 28 px de alto para MUNTRUME,");
  lines.push("                          40 px de alto para el lockup completo.");
  lines.push("  - Superficie          : *-dark solo sobre negro/carbon (#090D12); *-light solo");
  lines.push("                          sobre blanco puro (#FFFFFF) o superficies muy claras.");
  lines.push("");
  lines.push("5. ARCHIVOS RETIRADOS / QUE EVITAR");
  lines.push("------------------------------------------------------------------------------");
  lines.push("  - NO usar variantes verde neon (#0EF50E / #00F2A1) ni acentos cian (#00E5FF).");
  lines.push("  - NO usar escudos heraldicos con degradados o sombreados raster en liveries/UI.");
  lines.push("  - NO usar sellos circulares ni lockups con texto pequeno ilegible < 64 px.");
  lines.push("  - NO mezclar monogramas antiguos (MTM/Apex) con el isotipo oficial M-Dot.");
  lines.push("");
  lines.push(`6. INVENTARIO CURADO (${entries.length} activos · ${entries.length * 2} archivos PNG/SVG)`);
  lines.push("------------------------------------------------------------------------------");

  for (const cat of CATEGORIES) {
    const items = entries.filter((e) => e.category === cat.id);
    lines.push("");
    lines.push(`[${cat.id}/] — ${cat.title} (${items.length})`);
    for (const e of items) {
      lines.push(`  * ${e.slug}  (${e.pngW}x${e.pngH} PNG · SVG)`);
      lines.push(`      ${e.desc}`);
    }
  }
  lines.push("");
  return lines.join("\r\n");
}

function buildContactSheetHtml(entries, previewDataMap) {
  const sectionsHtml = CATEGORIES.map((cat) => {
    const items = entries.filter((e) => e.category === cat.id);
    const cols = items.length === 4 ? 4 : 3;
    const cards = items
      .map((item) => {
        const bg = item.surface === "light" ? "#FFFFFF" : "#090D12";
        const border = item.surface === "light" ? "#E2E8F0" : "#1F2937";
        const dataUri = previewDataMap.get(item.slug);
        return `<div class="card">
          <div class="swatch" style="background:${bg};border-color:${border};">
            <img src="${dataUri}" alt="${item.slug}" />
          </div>
          <div class="meta">
            <div class="slug">${item.slug}</div>
            <div class="dims">${item.pngW}×${item.pngH} · SVG + PNG</div>
          </div>
        </div>`;
      })
      .join("");
    return `<section class="cat">
      <div class="cat-hdr">
        <span class="cat-path">${cat.id}/</span>
        <h2>${cat.title}</h2>
        <span class="cat-sub">${cat.subtitle}</span>
      </div>
      <div class="grid" style="grid-template-columns:repeat(${cols},1fr);">${cards}</div>
    </section>`;
  }).join("");

  const paletteSwatches = BRAND_PALETTE.map(
    (c) => `<div class="pal-item">
      <span class="dot" style="background:${c.hex};"></span>
      <div><strong>${c.name}</strong><span>${c.hex}</span></div>
    </div>`
  ).join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1680px;
    background: #070A0E;
    color: #F8FAFC;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    padding: 56px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    padding-bottom: 28px;
    border-bottom: 1px solid #1F2937;
    margin-bottom: 32px;
  }
  .kicker {
    font-family: Consolas, ui-monospace, monospace;
    font-size: 12px;
    letter-spacing: 3px;
    text-transform: uppercase;
    color: #10B981;
    font-weight: 700;
    margin-bottom: 10px;
  }
  h1 { font-size: 40px; font-weight: 700; letter-spacing: -0.8px; color: #FFFFFF; }
  .sub { font-size: 14px; color: #94A3B8; margin-top: 8px; }
  .stats {
    text-align: right;
    font-family: Consolas, ui-monospace, monospace;
    font-size: 12px;
    color: #94A3B8;
    line-height: 1.8;
  }
  .stats strong { color: #FFFFFF; }
  .palette {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
    margin-bottom: 40px;
  }
  .pal-item {
    display: flex;
    align-items: center;
    gap: 12px;
    background: #0C1117;
    border: 1px solid #1F2937;
    border-radius: 6px;
    padding: 12px 14px;
  }
  .pal-item .dot {
    width: 24px;
    height: 24px;
    border-radius: 4px;
    border: 1px solid rgba(255,255,255,0.18);
    flex-shrink: 0;
  }
  .pal-item strong { display: block; font-size: 13px; color: #F8FAFC; font-weight: 600; }
  .pal-item span { font-family: Consolas, ui-monospace, monospace; font-size: 11px; color: #10B981; }
  .cat { margin-bottom: 40px; }
  .cat-hdr {
    display: flex;
    align-items: baseline;
    gap: 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid #1F2937;
    margin-bottom: 18px;
  }
  .cat-path {
    font-family: Consolas, ui-monospace, monospace;
    font-size: 12px;
    color: #10B981;
    font-weight: 700;
  }
  .cat-hdr h2 { font-size: 18px; font-weight: 700; color: #F8FAFC; }
  .cat-sub { margin-left: auto; font-size: 12px; color: #64748B; }
  .grid { display: grid; gap: 16px; }
  .card {
    background: #0C1117;
    border: 1px solid #1F2937;
    border-radius: 6px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .swatch {
    height: 124px;
    border-radius: 4px;
    border: 1px solid #1F2937;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
    overflow: hidden;
  }
  .swatch img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .slug { font-family: Consolas, ui-monospace, monospace; font-size: 12px; font-weight: 700; color: #E2E8F0; }
  .dims { font-family: Consolas, ui-monospace, monospace; font-size: 10px; color: #64748B; margin-top: 2px; }
  .footer {
    margin-top: 28px;
    padding-top: 16px;
    border-top: 1px solid #1F2937;
    display: flex;
    justify-content: space-between;
    font-family: Consolas, ui-monospace, monospace;
    font-size: 11px;
    color: #64748B;
  }
</style>
</head>
<body>
  <header class="header">
    <div>
      <div class="kicker">MUNTRUME MOTORSPORT · CURATED BRAND SYSTEM · REV. 2027</div>
      <h1>Identidad Visual y Activos Oficiales</h1>
      <div class="sub">16 activos depurados para producción digital, liveries GT3/Endurance y prensa · Cero neones · Cero degradados · Cero PDFs.</div>
    </div>
    <div class="stats">
      <div><strong>${entries.length}</strong> activos · <strong>${entries.length * 2}</strong> archivos (PNG HD + SVG)</div>
      <div>muntru.me/paddock/marca/ · info@muntru.me</div>
      <div>Liveryhaus: paquete oficial aparte sin modificar</div>
    </div>
  </header>
  <div class="palette">${paletteSwatches}</div>
  ${sectionsHtml}
  <footer class="footer">
    <span>MUNTRUME MOTORSPORT · SANT ANDREU, BARCELONA</span>
    <span>CLEAR SPACE >= 15% · MIN SCALE: M-DOT 16 PX / WORDMARK 28 PX · TRANSPARENT PNG + VECTOR SVG</span>
  </footer>
</body>
</html>`;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();

  const zip = new JSZip();
  const manifestEntries = [];
  const previewDataMap = new Map();

  for (const item of CURATED_ASSETS) {
    const svgPath = path.join(BRAND_DIR, item.src);
    if (!fs.existsSync(svgPath)) {
      throw new Error(`Missing source SVG: ${svgPath}`);
    }
    const svgStr = fs.readFileSync(svgPath, "utf8");

    await page.setViewportSize({ width: item.pngW, height: item.pngH });
    await page.setContent(buildSvgHtml(svgStr, item.pngW, item.pngH), { waitUntil: "load" });
    const rawPng = await page.screenshot({ type: "png", omitBackground: true });
    const pngBuf = await sharp(rawPng).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();

    const pMeta = await sharp(pngBuf).metadata();
    if (pMeta.width !== item.pngW || pMeta.height !== item.pngH || !pMeta.hasAlpha) {
      throw new Error(`PNG validation failed for ${item.slug}: ${JSON.stringify(pMeta)}`);
    }

    const pngRel = `${item.category}/png/${item.slug}.png`;
    const svgRel = `${item.category}/svg/${item.slug}.svg`;
    zip.file(pngRel, pngBuf);
    zip.file(svgRel, svgStr);

    if (item.keepPublicPng) {
      fs.writeFileSync(path.join(BRAND_DIR, item.keepPublicPng), pngBuf);
    }

    const thumbBuf = await sharp(pngBuf)
      .resize(420, 160, { fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    previewDataMap.set(item.slug, `data:image/png;base64,${thumbBuf.toString("base64")}`);

    manifestEntries.push({
      category: item.category,
      slug: item.slug,
      surface: item.surface,
      pngW: item.pngW,
      pngH: item.pngH,
      files: { png: pngRel, svg: svgRel },
      desc: item.desc
    });
    console.log(`[ok] ${item.category}/${item.slug}: PNG=${(pngBuf.length / 1024).toFixed(1)}KB SVG=${(svgStr.length / 1024).toFixed(1)}KB`);
  }

  await page.setViewportSize({ width: 1680, height: 1200 });
  await page.setContent(buildContactSheetHtml(manifestEntries, previewDataMap), { waitUntil: "load" });
  const rawSheet = await page.screenshot({ type: "png", fullPage: true });
  const sheetBuf = await sharp(rawSheet).png({ compressionLevel: 9, palette: true, colors: 256 }).toBuffer();
  zip.file("00-BRAND-INDEX-PREVIEW.png", sheetBuf);
  console.log(`[sheet] 00-BRAND-INDEX-PREVIEW.png: ${(sheetBuf.length / 1024).toFixed(1)}KB`);

  await browser.close();

  const manifestJson = {
    brand: "Muntrume Motorsport",
    shortName: "MMT",
    revision: "2027.1",
    website: "https://muntru.me/paddock/marca/",
    contact: "info@muntru.me",
    formats: ["png", "svg"],
    clearSpaceRule: "Minimum 15% of total logo width around all sides.",
    minScalePx: { mark: 16, wordmarkHeight: 28, primaryLockupHeight: 40 },
    liveryhausNote: "Liveryhaus logos are not included or modified in this archive; use them as-is from Liveryhaus's official package.",
    palette: BRAND_PALETTE,
    categories: CATEGORIES,
    totalLogos: manifestEntries.length,
    totalLogoFiles: manifestEntries.length * 2,
    assets: manifestEntries
  };
  zip.file("manifest.json", JSON.stringify(manifestJson, null, 2) + "\n");
  zip.file("README.txt", buildReadme(manifestEntries));

  const zipBuf = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 }
  });

  fs.writeFileSync(ZIP_ROOT_PATH, zipBuf);
  fs.writeFileSync(ZIP_PUBLIC_PATH, zipBuf);

  console.log(`\nPACKAGED ${manifestEntries.length} curated logos (${manifestEntries.length * 2} PNG/SVG files + 00-BRAND-INDEX-PREVIEW.png + manifest.json + README.txt, 0 PDFs)`);
  console.log(`Root ZIP:   ${ZIP_ROOT_PATH} (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`Public ZIP: ${ZIP_PUBLIC_PATH} (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
