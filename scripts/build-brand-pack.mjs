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
  { id: "01-escudo-oficial", title: "01 · Escudo Oficial", subtitle: "Escudo heráldico real en color original, monocromo blanco/negro, esmeralda y avatares." },
  { id: "02-muntrume-motorsport", title: "02 · MUNTRUME MOTORSPORT", subtitle: "Lockup racing oficial en sus variantes de color para fondos oscuros, claros y 1 tinta." },
  { id: "03-muntrume-wordmark", title: "03 · MUNTRUME Wordmark", subtitle: "Tipografía racing compacta en blanco, negro y esmeralda para zonas estrechas y detalles." },
  { id: "04-usos-coche-y-prensa", title: "04 · Usos Coche, Ropa y Prensa", subtitle: "Composiciones verticales y horizontales, banda parabrisas/alerón, endplate vertical y placa dorsal GT3." }
];

const BRAND_PALETTE = [
  { name: "Carbon Pitch", hex: "#090D12", rgb: "9, 13, 18", usage: "Superficie oscura principal y tinta sobre claro" },
  { name: "Pure White", hex: "#FFFFFF", rgb: "255, 255, 255", usage: "Superficie clara principal y tinta sobre oscuro" },
  { name: "Emerald Racing", hex: "#10B981", rgb: "16, 185, 129", usage: "Acento oficial sobre fondo oscuro y carbono" },
  { name: "Emerald Print", hex: "#059669", rgb: "5, 150, 105", usage: "Acento calibrado sobre fondo blanco y prensa" }
];

function extractSvgPaths(filename) {
  const txt = fs.readFileSync(path.join(BRAND_DIR, filename), "utf8");
  const matches = [...txt.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
  return matches;
}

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
    "MUNTRUME MOTORSPORT — OFFICIAL LOGOS & LIVERY KIT (muntrume-logos.zip)",
    "==============================================================================",
    "",
    "Guia oficial            : https://muntru.me/paddock/marca/",
    "Skins Studio 2D/3D      : https://skins.muntru.me/",
    "Contacto                : info@muntru.me",
    "Base                    : Sant Andreu, Barcelona, Catalunya, Espana",
    "",
    "1. SOLO LOS 3 LOGOS OFICIALES EN SUS COLORES Y APLICACIONES REALES",
    "------------------------------------------------------------------------------",
    "Este paquete conserva unicamente los 3 tipos oficiales de Muntrume Motorsport",
    "(Escudo Oficial, MUNTRUME MOTORSPORT y wordmark MUNTRUME) en sus diferentes",
    `colores y aplicaciones por soporte (${entries.length} variantes · ${entries.length * 2} archivos PNG HD + SVG).`,
    "Sin simbolos ajenos, sin degradados artificiales ni archivos PDF.",
    "",
    "  00-BRAND-INDEX-PREVIEW.png  Hoja de referencia visual con los 25 activos",
    "  manifest.json               Catalogo estructurado (rutas, tamanos, paleta)",
    "  README.txt                  Guia de uso, margenes y nota sobre Liveryhaus",
    "  01-escudo-oficial/          svg/ + png/ (color, mono blanco/negro, esmeralda, avatar)",
    "  02-muntrume-motorsport/     svg/ + png/ (oscuro, claro, esmeralda, mono blanco/negro)",
    "  03-muntrume-wordmark/       svg/ + png/ (blanco, negro, esmeralda)",
    "  04-usos-coche-y-prensa/     svg/ + png/ (vertical, horizontal, visor, endplate, dorsal)",
    "",
    "2. NOTA SOBRE LOGOS DE LIVERYHAUS",
    "------------------------------------------------------------------------------",
    "Los logotipos de Liveryhaus NO estan incluidos ni han sido regenerados ni",
    "modificados en este paquete. Se utilizan tal cual desde su ZIP oficial.",
    "",
    "3. PALETA OFICIAL",
    "------------------------------------------------------------------------------",
  ];
  for (const c of BRAND_PALETTE) {
    lines.push(`  - ${c.name.padEnd(16)} ${c.hex}   RGB(${c.rgb.padEnd(13)})  ${c.usage}`);
  }
  lines.push("");
  lines.push("4. REGLAS BREVES DE USO");
  lines.push("------------------------------------------------------------------------------");
  lines.push("  - Margen de seguridad : minimo 15% del ancho del logotipo por cada lado.");
  lines.push("  - Superficie          : *-dark sobre negro/carbon (#090D12); *-light sobre blanco.");
  lines.push("  - Monocromos          : usar mono-white sobre carbono/cristal/ropa negra;");
  lines.push("                          usar mono-black sobre carrocerias claras y vinilo de corte.");
  lines.push("");
  lines.push(`5. INVENTARIO COMPLETO (${entries.length} activos · ${entries.length * 2} archivos PNG/SVG)`);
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
    const cols = items.length === 3 ? 3 : items.length === 5 ? 5 : 4;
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
  body { width: 1760px; background: #070A0E; color: #F8FAFC; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; padding: 52px; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 24px; border-bottom: 1px solid #1F2937; margin-bottom: 28px; }
  .kicker { font-family: Consolas, ui-monospace, monospace; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; color: #10B981; font-weight: 700; margin-bottom: 8px; }
  h1 { font-size: 38px; font-weight: 700; letter-spacing: -0.6px; color: #FFFFFF; }
  .sub { font-size: 14px; color: #94A3B8; margin-top: 6px; }
  .stats { text-align: right; font-family: Consolas, ui-monospace, monospace; font-size: 12px; color: #94A3B8; line-height: 1.8; }
  .stats strong { color: #FFFFFF; }
  .palette { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 34px; }
  .pal-item { display: flex; align-items: center; gap: 12px; background: #0C1117; border: 1px solid #1F2937; border-radius: 6px; padding: 12px 14px; }
  .pal-item .dot { width: 22px; height: 22px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.18); flex-shrink: 0; }
  .pal-item strong { display: block; font-size: 12px; color: #F8FAFC; }
  .pal-item span { font-family: Consolas, ui-monospace, monospace; font-size: 11px; color: #10B981; }
  .cat { margin-bottom: 34px; }
  .cat-hdr { display: flex; align-items: baseline; gap: 14px; padding-bottom: 10px; border-bottom: 1px solid #1F2937; margin-bottom: 16px; }
  .cat-path { font-family: Consolas, ui-monospace, monospace; font-size: 12px; color: #10B981; font-weight: 700; }
  .cat-hdr h2 { font-size: 18px; font-weight: 700; color: #F8FAFC; }
  .cat-sub { margin-left: auto; font-size: 12px; color: #64748B; }
  .grid { display: grid; gap: 14px; }
  .card { background: #0C1117; border: 1px solid #1F2937; border-radius: 6px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .swatch { height: 118px; border-radius: 4px; border: 1px solid #1F2937; display: flex; align-items: center; justify-content: center; padding: 14px; overflow: hidden; }
  .swatch img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .slug { font-family: Consolas, ui-monospace, monospace; font-size: 11px; font-weight: 700; color: #E2E8F0; }
  .dims { font-family: Consolas, ui-monospace, monospace; font-size: 10px; color: #64748B; margin-top: 2px; }
  .footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #1F2937; display: flex; justify-content: space-between; font-family: Consolas, ui-monospace, monospace; font-size: 11px; color: #64748B; }
</style>
</head>
<body>
  <header class="header">
    <div>
      <div class="kicker">MUNTRUME MOTORSPORT · OFFICIAL BRAND SYSTEM · 3 CORE LOGOS</div>
      <h1>Escudo Oficial, MUNTRUME MOTORSPORT y Wordmark</h1>
      <div class="sub">Únicamente los 3 logotipos auténticos del equipo en sus colores y aplicaciones reales (coche, ropa, web y prensa) · PNG HD + SVG · 0 PDFs.</div>
    </div>
    <div class="stats">
      <div><strong>${entries.length}</strong> variantes · <strong>${entries.length * 2}</strong> archivos (PNG HD + SVG)</div>
      <div>muntru.me/paddock/marca/ · info@muntru.me</div>
      <div>Liveryhaus: paquete oficial aparte sin modificar</div>
    </div>
  </header>
  <div class="palette">${paletteSwatches}</div>
  ${sectionsHtml}
  <footer class="footer">
    <span>MUNTRUME MOTORSPORT · SANT ANDREU, BARCELONA</span>
    <span>CLEAR SPACE >= 15% · TRANSPARENT PNG HD + SCALABLE SVG · NO PDFS</span>
  </footer>
</body>
</html>`;
}

async function main() {
  const crestPngFile = path.join(BRAND_DIR, "muntrume-escudo-color.png");
  const crestBuf = await sharp(crestPngFile)
    .png({ compressionLevel: 9, palette: true, quality: 100, colors: 256 })
    .toBuffer();
  fs.writeFileSync(crestPngFile, crestBuf);

  // Compact 512px embedded crest ONLY in-memory for standalone ZIP SVGs (zero base64 committed to git!)
  const crest512 = await sharp(crestBuf)
    .resize(512, 512, { fit: "contain" })
    .png({ compressionLevel: 9, palette: true, quality: 100, colors: 256 })
    .toBuffer();
  const crestUri = `data:image/png;base64,${crest512.toString("base64")}`;

  const [dMotorsport, dMuntrumeFull] = extractSvgPaths("muntrume-racing-full-emerald-dark.svg");

  const synthesizedSvgs = {
    "muntrume-escudo-color": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">\n  <image href="${crestUri}" x="0" y="0" width="256" height="256" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-escudo-avatar-dark": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="none">\n  <rect x="6" y="6" width="244" height="244" rx="48" fill="#090D12" stroke="#1F2937" stroke-width="5"/>\n  <image href="${crestUri}" x="24" y="24" width="208" height="208" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-escudo-avatar-light": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="none">\n  <rect x="6" y="6" width="244" height="244" rx="48" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="5"/>\n  <image href="${crestUri}" x="24" y="24" width="208" height="208" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-vertical-dark": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" width="600" height="360" fill="none">\n  <image href="${crestUri}" x="190" y="10" width="220" height="220" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(0 236)">\n    <path fill="#10B981" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#FFFFFF" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`,
    "muntrume-vertical-light": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" width="600" height="360" fill="none">\n  <image href="${crestUri}" x="190" y="10" width="220" height="220" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(0 236)">\n    <path fill="#059669" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#090D12" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`,
    "muntrume-horizontal-dark": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 190" width="780" height="190" fill="none">\n  <image href="${crestUri}" x="14" y="15" width="160" height="160" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(178 36) scale(0.98)">\n    <path fill="#10B981" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#FFFFFF" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`,
    "muntrume-horizontal-light": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 190" width="780" height="190" fill="none">\n  <image href="${crestUri}" x="14" y="15" width="160" height="160" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(178 36) scale(0.98)">\n    <path fill="#059669" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#090D12" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`
  };

  const CURATED_ASSETS = [
    // 01 · Escudo Oficial (6)
    { category: "01-escudo-oficial", surface: "light", slug: "muntrume-escudo-color", synth: "muntrume-escudo-color", rasterPng: "muntrume-escudo-color.png", pngW: 1024, pngH: 1024, desc: "Escudo oficial en color original (transparente HD · web, prensa, perfiles y coche)" },
    { category: "01-escudo-oficial", surface: "dark", slug: "muntrume-escudo-mono-white", src: "muntrume-escudo-mono-white.svg", pngW: 2048, pngH: 2048, desc: "Escudo oficial monocromo 100% blanco (vectorial · fibra de carbono, cristales y bordado)" },
    { category: "01-escudo-oficial", surface: "light", slug: "muntrume-escudo-mono-black", src: "muntrume-escudo-mono-black.svg", pngW: 2048, pngH: 2048, desc: "Escudo oficial monocromo 100% negro (vectorial · carrocería clara, vinilo e impresión 1 tinta)" },
    { category: "01-escudo-oficial", surface: "dark", slug: "muntrume-escudo-emerald", src: "muntrume-escudo-emerald.svg", pngW: 2048, pngH: 2048, desc: "Escudo oficial en verde esmeralda #10B981 (vectorial · acento sobre fondo oscuro)" },
    { category: "01-escudo-oficial", surface: "dark", slug: "muntrume-escudo-avatar-dark", synth: "muntrume-escudo-avatar-dark", keepPublicPng: "muntrume-escudo-avatar-dark.png", pngW: 1024, pngH: 1024, desc: "Escudo oficial en pastilla oscura #090D12 (Discord, favicon, MMT Sync y ficha de piloto)" },
    { category: "01-escudo-oficial", surface: "light", slug: "muntrume-escudo-avatar-light", synth: "muntrume-escudo-avatar-light", keepPublicPng: "muntrume-escudo-avatar-light.png", pngW: 1024, pngH: 1024, desc: "Escudo oficial en pastilla blanca #FFFFFF (perfiles claros y documentos)" },

    // 02 · MUNTRUME MOTORSPORT (5)
    { category: "02-muntrume-motorsport", surface: "dark", slug: "muntrume-motorsport-dark", src: "muntrume-racing-full-emerald-dark.svg", pngW: 2400, pngH: 480, keepPublicPng: "muntrume-racing-full-emerald-dark.png", desc: "MUNTRUME MOTORSPORT (#FFFFFF + #10B981 · fondos oscuros, web, stream y laterales)" },
    { category: "02-muntrume-motorsport", surface: "light", slug: "muntrume-motorsport-light", src: "muntrume-racing-full-emerald-light.svg", pngW: 2400, pngH: 480, keepPublicPng: "muntrume-racing-full-emerald-light.png", desc: "MUNTRUME MOTORSPORT (#090D12 + #059669 · fondos claros, carrocería blanca y prensa)" },
    { category: "02-muntrume-motorsport", surface: "dark", slug: "muntrume-motorsport-emerald", src: "muntrume-racing-full-emerald-all.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT entero en verde esmeralda #10B981 (acento sobre negro/carbono)" },
    { category: "02-muntrume-motorsport", surface: "dark", slug: "muntrume-motorsport-mono-white", src: "muntrume-racing-full-mono-white.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT monocromo 100% blanco (cristales, fibra de carbono y ropa oscura)" },
    { category: "02-muntrume-motorsport", surface: "light", slug: "muntrume-motorsport-mono-black", src: "muntrume-racing-full-mono-black.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT monocromo 100% negro (carrocería clara, vinilo de corte e imprenta)" },

    // 03 · MUNTRUME Wordmark (3)
    { category: "03-muntrume-wordmark", surface: "dark", slug: "muntrume-wordmark-dark", src: "muntrume-racing-wordmark-dark.svg", pngW: 2400, pngH: 384, keepPublicPng: "muntrume-racing-wordmark-dark.png", desc: "Wordmark MUNTRUME blanco (#FFFFFF · faldones, laterales estrechos y HUD oscuro)" },
    { category: "03-muntrume-wordmark", surface: "light", slug: "muntrume-wordmark-light", src: "muntrume-racing-wordmark-light.svg", pngW: 2400, pngH: 384, keepPublicPng: "muntrume-racing-wordmark-light.png", desc: "Wordmark MUNTRUME negro (#090D12 · carrocerías claras, cascos y prensa)" },
    { category: "03-muntrume-wordmark", surface: "dark", slug: "muntrume-wordmark-emerald", src: "muntrume-racing-wordmark-emerald.svg", pngW: 2400, pngH: 384, keepPublicPng: "muntrume-racing-wordmark-emerald.png", desc: "Wordmark MUNTRUME esmeralda (#10B981 · espejos, alerón, pinzas y detalles de livery)" },

    // 04 · Usos Coche, Ropa y Prensa (11)
    { category: "04-usos-coche-y-prensa", surface: "dark", slug: "muntrume-vertical-dark", synth: "muntrume-vertical-dark", keepPublicPng: "muntrume-vertical-dark.png", pngW: 2400, pngH: 1440, desc: "Lockup vertical Escudo + MUNTRUME MOTORSPORT (capó oscuro, techo, mono y cartelería)" },
    { category: "04-usos-coche-y-prensa", surface: "light", slug: "muntrume-vertical-light", synth: "muntrume-vertical-light", keepPublicPng: "muntrume-vertical-light.png", pngW: 2400, pngH: 1440, desc: "Lockup vertical Escudo + MUNTRUME MOTORSPORT (capó blanco, prensa y dosieres)" },
    { category: "04-usos-coche-y-prensa", surface: "dark", slug: "muntrume-horizontal-dark", synth: "muntrume-horizontal-dark", keepPublicPng: "muntrume-horizontal-dark.png", pngW: 2400, pngH: 585, desc: "Lockup horizontal Escudo + MUNTRUME MOTORSPORT (cabecera web, stream y muro de boxes)" },
    { category: "04-usos-coche-y-prensa", surface: "light", slug: "muntrume-horizontal-light", synth: "muntrume-horizontal-light", keepPublicPng: "muntrume-horizontal-light.png", pngW: 2400, pngH: 585, desc: "Lockup horizontal Escudo + MUNTRUME MOTORSPORT (prensa, firmas y patrocinadores)" },
    { category: "04-usos-coche-y-prensa", surface: "dark", slug: "muntrume-visor-dark", src: "muntrume-visor-strip-dark.svg", pngW: 2560, pngH: 400, desc: "Banda parabrisas / alerón trasero (blanco + esmeralda · cristal tintado y carbono)" },
    { category: "04-usos-coche-y-prensa", surface: "light", slug: "muntrume-visor-light", src: "muntrume-visor-strip-light.svg", pngW: 2560, pngH: 400, desc: "Banda parabrisas / alerón trasero (negro + esmeralda · alerón blanco)" },
    { category: "04-usos-coche-y-prensa", surface: "dark", slug: "muntrume-visor-mono-white", src: "muntrume-visor-strip-mono-white.svg", pngW: 2560, pngH: 400, desc: "Banda parabrisas / alerón monocromo blanco (100% #FFFFFF · estilo minimalista)" },
    { category: "04-usos-coche-y-prensa", surface: "dark", slug: "muntrume-endplate-dark", src: "muntrume-endplate-vertical-dark.svg", pngW: 880, pngH: 2400, desc: "Emblema vertical endplate / pilar B (Escudo oficial + MUNTRUME vertical · oscuro)" },
    { category: "04-usos-coche-y-prensa", surface: "light", slug: "muntrume-endplate-light", src: "muntrume-endplate-vertical-light.svg", pngW: 880, pngH: 2400, desc: "Emblema vertical endplate / pilar B (Escudo oficial + MUNTRUME vertical · claro)" },
    { category: "04-usos-coche-y-prensa", surface: "light", slug: "muntrume-numberplate-light", src: "muntrume-numberplate-light.svg", pngW: 2400, pngH: 1760, desc: "Placa oficial de dorsal GT3 blanca reglamentaria (cabecera MUNTRUME · puertas/capó)" },
    { category: "04-usos-coche-y-prensa", surface: "dark", slug: "muntrume-numberplate-dark", src: "muntrume-numberplate-dark.svg", pngW: 2400, pngH: 1760, desc: "Placa oficial de dorsal GT3 stealth oscura (cabecera MUNTRUME · liveries oscuras)" }
  ];

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();

  const zip = new JSZip();
  const manifestEntries = [];
  const previewDataMap = new Map();

  for (const item of CURATED_ASSETS) {
    const svgStr = item.synth
      ? synthesizedSvgs[item.synth]
      : fs.readFileSync(path.join(BRAND_DIR, item.src), "utf8");

    let pngBuf;
    if (item.rasterPng) {
      pngBuf = fs.readFileSync(path.join(BRAND_DIR, item.rasterPng));
    } else {
      await page.setViewportSize({ width: item.pngW, height: item.pngH });
      await page.setContent(buildSvgHtml(svgStr, item.pngW, item.pngH), { waitUntil: "load" });
      const rawPng = await page.screenshot({ type: "png", omitBackground: true });
      const usePalette = Boolean(item.synth);
      pngBuf = await sharp(rawPng)
        .png(usePalette ? { compressionLevel: 9, palette: true, quality: 100, colors: 256 } : { compressionLevel: 9, adaptiveFiltering: true })
        .toBuffer();
    }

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
      .resize(400, 150, { fit: "inside", withoutEnlargement: true })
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

  await page.setViewportSize({ width: 1760, height: 1200 });
  await page.setContent(buildContactSheetHtml(manifestEntries, previewDataMap), { waitUntil: "load" });
  const rawSheet = await page.screenshot({ type: "png", fullPage: true });
  const sheetBuf = await sharp(rawSheet).png({ compressionLevel: 9, palette: true, colors: 256 }).toBuffer();
  zip.file("00-BRAND-INDEX-PREVIEW.png", sheetBuf);
  console.log(`[sheet] 00-BRAND-INDEX-PREVIEW.png: ${(sheetBuf.length / 1024).toFixed(1)}KB`);

  await browser.close();

  const manifestJson = {
    brand: "Muntrume Motorsport",
    shortName: "MMT",
    revision: "2027.2",
    website: "https://muntru.me/paddock/marca/",
    contact: "info@muntru.me",
    coreFamilies: ["Escudo Oficial", "MUNTRUME MOTORSPORT", "MUNTRUME Wordmark"],
    formats: ["png", "svg"],
    clearSpaceRule: "Minimum 15% of total logo width around all sides.",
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

  console.log(`\nPACKAGED ${manifestEntries.length} logos (${manifestEntries.length * 2} PNG/SVG files + 00-BRAND-INDEX-PREVIEW.png + manifest.json + README.txt, 0 PDFs)`);
  console.log(`Root ZIP:   ${ZIP_ROOT_PATH} (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`Public ZIP: ${ZIP_PUBLIC_PATH} (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
