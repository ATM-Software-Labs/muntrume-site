import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import JSZip from "jszip";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BRAND_DIR = path.join(ROOT, "public", "assets", "brand");
const IMG_DIR = path.join(ROOT, "public", "assets", "img");
const ZIP_ROOT_PATH = path.join(ROOT, "muntrume-logos.zip");
const ZIP_PUBLIC_PATH = path.join(BRAND_DIR, "muntrume-logos.zip");

const VECTOR_ASSETS = [
  // Linea 00: Racing Wordmarks Oficiales
  { slug: "muntrume-racing-full-light", src: "muntrume-racing-full-light.svg", pngW: 2400, pngH: 480, pdfW: 600, pdfH: 120, keepPublicPng: true, desc: "MUNTRUME MOTORSPORT Racing (tinta negra + verde racing, para fondos claros)" },
  { slug: "muntrume-racing-full-dark", src: "muntrume-racing-full-dark.svg", pngW: 2400, pngH: 480, pdfW: 600, pdfH: 120, keepPublicPng: true, desc: "MUNTRUME MOTORSPORT Racing (tinta blanca + verde neon, para fondos oscuros)" },
  { slug: "muntrume-racing-full-emerald-dark", src: "muntrume-racing-full-emerald-dark.svg", pngW: 2400, pngH: 480, pdfW: 600, pdfH: 120, desc: "MUNTRUME MOTORSPORT Esmeralda Oficial (tinta blanca + #10B981, para fondos oscuros)" },
  { slug: "muntrume-racing-full-emerald-light", src: "muntrume-racing-full-emerald-light.svg", pngW: 2400, pngH: 480, pdfW: 600, pdfH: 120, desc: "MUNTRUME MOTORSPORT Esmeralda Oficial (tinta negra + #059669, para fondos claros)" },
  { slug: "muntrume-racing-full-mono-white", src: "muntrume-racing-full-mono-white.svg", pngW: 2400, pngH: 480, pdfW: 600, pdfH: 120, desc: "MUNTRUME MOTORSPORT Monocromo Blanco (100% #FFFFFF, fibra de carbono / fondos oscuros)" },
  { slug: "muntrume-racing-full-mono-black", src: "muntrume-racing-full-mono-black.svg", pngW: 2400, pngH: 480, pdfW: 600, pdfH: 120, desc: "MUNTRUME MOTORSPORT Monocromo Negro (100% #090D12, carrocerias claras / impresion)" },
  { slug: "muntrume-racing-wordmark-dark", src: "muntrume-racing-wordmark-dark.svg", pngW: 2400, pngH: 384, pdfW: 600, pdfH: 96, keepPublicPng: true, desc: "MUNTRUME Wordmark Racing solo (blanco #FFFFFF, para fondos oscuros)" },
  { slug: "muntrume-racing-wordmark-light", src: "muntrume-racing-wordmark-light.svg", pngW: 2400, pngH: 384, pdfW: 600, pdfH: 96, keepPublicPng: true, desc: "MUNTRUME Wordmark Racing solo (negro #090D12, para fondos claros)" },
  { slug: "muntrume-racing-wordmark-emerald", src: "muntrume-racing-wordmark-emerald.svg", pngW: 2400, pngH: 384, pdfW: 600, pdfH: 96, desc: "MUNTRUME Wordmark Racing solo (esmeralda #10B981, acentos / alerones)" },

  // Linea 01: Escudos Heraldicos Vectoriales
  { slug: "muntrume-escudo-vector-dark", src: "muntrume-escudo-vector-dark.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Escudo Heraldico Vectorial (variante optimizada para fondos oscuros)" },
  { slug: "muntrume-escudo-vector-light", src: "muntrume-escudo-vector.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Escudo Heraldico Vectorial (variante optimizada para fondos claros)" },

  // Linea 02: Iconos M-Dot & Monogramas MTM
  { slug: "muntrume-icon-mdot-dark", src: "muntrume-icon-mdot-dark.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Icono Oficial M-Dot en pastilla oscura (#090D0C + #00F2A1)" },
  { slug: "muntrume-icon-mdot-light", src: "muntrume-icon-mdot-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Icono Oficial M-Dot en pastilla clara (#FFFFFF + #090D12 + #059669)" },
  { slug: "muntrume-icon-mdot-mark-dark", src: "muntrume-icon-mdot-mark-dark.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Simbolo M-Dot sin fondo (blanco + punto esmeralda, para fondos oscuros)" },
  { slug: "muntrume-icon-mdot-mark-light", src: "muntrume-icon-mdot-mark-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Simbolo M-Dot sin fondo (negro + punto esmeralda, para fondos claros)" },
  { slug: "muntrume-monogram-mtm-dark", src: "muntrume-monogram-mtm.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Monograma Tecnico MTM (pastilla oscura)" },
  { slug: "muntrume-monogram-mtm-light", src: "muntrume-monogram-mtm-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Monograma Tecnico MTM (pastilla clara)" },
  { slug: "muntrume-mono-white", src: "muntrume-mono-white.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Emblema MTM Monocromo Blanco (100% transparente)" },
  { slug: "muntrume-mono-black", src: "muntrume-mono-black.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Emblema MTM Monocromo Negro (100% transparente)" },

  // Linea 03: Lockups Corporativos, Verticales, Parabrisas y Sellos
  { slug: "muntrume-wordmark-dark", src: "muntrume-wordmark-dark.svg", pngW: 2400, pngH: 600, pdfW: 640, pdfH: 160, desc: "Wordmark Corporativo Horizontal Dark (badge MTM + MUNTRUME MOTORSPORT)" },
  { slug: "muntrume-wordmark-light", src: "muntrume-wordmark-light.svg", pngW: 2400, pngH: 600, pdfW: 640, pdfH: 160, desc: "Wordmark Corporativo Horizontal Light (badge MTM + MUNTRUME MOTORSPORT)" },
  { slug: "muntrume-stacked-dark", src: "muntrume-stacked-dark.svg", pngW: 2400, pngH: 1440, pdfW: 600, pdfH: 360, desc: "Lockup Vertical Oficial (Escudo + Wordmark Racing, para fondos oscuros)" },
  { slug: "muntrume-stacked-light", src: "muntrume-stacked-light.svg", pngW: 2400, pngH: 1440, pdfW: 600, pdfH: 360, desc: "Lockup Vertical Oficial (Escudo + Wordmark Racing, para fondos claros)" },
  { slug: "muntrume-visor-strip-dark", src: "muntrume-visor-strip-dark.svg", pngW: 2560, pngH: 400, pdfW: 960, pdfH: 150, desc: "Banda Parabrisas / Aleron Trasero (para cristal tintado y fondos oscuros)" },
  { slug: "muntrume-visor-strip-light", src: "muntrume-visor-strip-light.svg", pngW: 2560, pngH: 400, pdfW: 960, pdfH: 150, desc: "Banda Parabrisas / Aleron Trasero (para carrocerias claras)" },
  { slug: "muntrume-telemetry-badge-dark", src: "muntrume-telemetry-badge.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Sello Circular MTM 60Hz Pass Tech (fondo oscuro)" },
  { slug: "muntrume-telemetry-badge-light", src: "muntrume-telemetry-badge-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Sello Circular MTM 60Hz Pass Tech (fondo claro)" },

  // Linea 04: Escudos, Roundels e Isotipos Minimalistas
  { slug: "muntrume-shield-hex-dark", src: "muntrume-shield-hex-dark.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Escudo Hexagonal Motorsport (fondo oscuro, morro GT3 / pecho / perfil)" },
  { slug: "muntrume-shield-hex-light", src: "muntrume-shield-hex-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Escudo Hexagonal Motorsport (fondo claro, prensa / carroceria blanca)" },
  { slug: "muntrume-apex-minimal-dark", src: "muntrume-apex-minimal-dark.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Isotipo Minimalista Apex MM sin fondo (blanco + esmeralda, para fondos oscuros)" },
  { slug: "muntrume-apex-minimal-light", src: "muntrume-apex-minimal-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Isotipo Minimalista Apex MM sin fondo (carbon + esmeralda, para fondos claros)" },
  { slug: "muntrume-roundel-endurance-dark", src: "muntrume-roundel-endurance-dark.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Sello Circular Roundel Barcelona · SimRacing (fondo oscuro, cascos / parches / merch)" },
  { slug: "muntrume-roundel-endurance-light", src: "muntrume-roundel-endurance-light.svg", pngW: 2048, pngH: 2048, pdfW: 512, pdfH: 512, desc: "Sello Circular Roundel Barcelona · SimRacing (fondo claro, impresion / stickers)" },

  // Linea 05: Liveries GT3, Dorsales y Piezas de Coche
  { slug: "muntrume-numberplate-dark", src: "muntrume-numberplate-dark.svg", pngW: 2400, pngH: 1760, pdfW: 600, pdfH: 440, desc: "Placa / Marco Oficial de Dorsal GT3 (version stealth oscura lista para numero)" },
  { slug: "muntrume-numberplate-light", src: "muntrume-numberplate-light.svg", pngW: 2400, pngH: 1760, pdfW: 600, pdfH: 440, desc: "Placa / Marco Oficial de Dorsal GT3 (version blanca reglamentaria lista para numero)" },
  { slug: "muntrume-endplate-vertical-dark", src: "muntrume-endplate-vertical-dark.svg", pngW: 880, pngH: 2400, pdfW: 220, pdfH: 600, desc: "Emblema Vertical Endplate / Pilar B (blanco + esmeralda, alerones traseros oscuros)" },
  { slug: "muntrume-endplate-vertical-light", src: "muntrume-endplate-vertical-light.svg", pngW: 880, pngH: 2400, pdfW: 220, pdfH: 600, desc: "Emblema Vertical Endplate / Pilar B (carbon + esmeralda, alerones traseros claros)" },
  { slug: "muntrume-origin-strip-dark", src: "muntrume-origin-strip-dark.svg", pngW: 2400, pngH: 379, pdfW: 760, pdfH: 120, desc: "Banda Piloto / Techo BCN · ES (para fondos oscuros, arcos de techo y paragolpes)" },
  { slug: "muntrume-origin-strip-light", src: "muntrume-origin-strip-light.svg", pngW: 2400, pngH: 379, pdfW: 760, pdfH: 120, desc: "Banda Piloto / Techo BCN · ES (para carrocerias claras y cascos)" },

  // Linea 06: Submarcas del Ecosistema (Engineering & MMT Sync)
  { slug: "muntrume-engineering-lockup-dark", src: "muntrume-engineering-lockup-dark.svg", pngW: 2400, pngH: 537, pdfW: 760, pdfH: 170, desc: "Lockup Division Muntrume Engineering · Telemetry 60Hz (para fondos oscuros)" },
  { slug: "muntrume-engineering-lockup-light", src: "muntrume-engineering-lockup-light.svg", pngW: 2400, pngH: 537, pdfW: 760, pdfH: 170, desc: "Lockup Division Muntrume Engineering · Telemetry 60Hz (para fondos claros / dossiers)" },
  { slug: "muntrume-sync-badge-dark", src: "muntrume-sync-badge-dark.svg", pngW: 2400, pngH: 638, pdfW: 640, pdfH: 170, desc: "Logo Producto MMT Sync 60Hz Telemetry & Overlays (para fondos oscuros)" },
  { slug: "muntrume-sync-badge-light", src: "muntrume-sync-badge-light.svg", pngW: 2400, pngH: 638, pdfW: 640, pdfH: 170, desc: "Logo Producto MMT Sync 60Hz Telemetry & Overlays (para fondos claros)" }
];

function buildSvgHtml(svgMarkup, w, h) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${w}px ${h}px; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    width: ${w}px;
    height: ${h}px;
    margin: 0;
    padding: 0;
    overflow: hidden;
    background: transparent !important;
  }
  svg {
    display: block;
    width: ${w}px;
    height: ${h}px;
  }
</style>
</head>
<body>${svgMarkup}</body>
</html>`;
}

function buildReadme(entries) {
  const lines = [
    "MUNTRUME MOTORSPORT — OFFICIAL LOGOS PACKAGE (muntrume-logos.zip)",
    "=================================================================",
    "",
    "Sitio oficial: https://muntru.me/paddock/marca/",
    "Contacto:      info@muntru.me",
    "",
    "ALCANCE DEL PAQUETE",
    "-------------------",
    "Este paquete contiene EXCLUSIVAMENTE los logotipos oficiales de Muntrume Motorsport",
    "(MMT / MTM Megasetup), generados a partir de los archivos base oficiales del equipo",
    "en tres formatos listos para produccion, liveries (iRacing / Trading Paints),",
    "broadcast y prensa:",
    "",
    "  - png/ : PNG transparente de alta resolucion (1024-2048 px o 2400-2560 px de ancho),",
    "           sin fondo, sin sombras extra ni recortes.",
    "  - svg/ : Archivos vectoriales escalables SVG limpios.",
    "  - pdf/ : Archivos PDF listos para impresion y maquetacion a tamano exacto.",
    "",
    "NOTA SOBRE LOGOS DE LIVERYHAUS",
    "------------------------------",
    "Los logotipos de Liveryhaus NO estan incluidos ni han sido regenerados ni modificados",
    "en este paquete. Los logotipos de Liveryhaus se utilizan tal cual desde su paquete",
    "ZIP oficial de Liveryhaus.",
    "",
    "GUIA RAPIDA DE VARIANTES (OSCURO vs CLARO)",
    "------------------------------------------",
    "  - *-dark       : Version optimizada para fondos oscuros / fibra de carbono (tinta clara).",
    "  - *-light      : Version optimizada para fondos claros / blancos / prensa (tinta oscura).",
    "  - *-mono-white : Monocromo 100% blanco (#FFFFFF) para fondos oscuros o cristales tintados.",
    "  - *-mono-black : Monocromo 100% negro (#090D12) para carrocerias claras o impresion 1 tinta.",
    "",
    `ARCHIVOS INCLUIDOS (${entries.length} logotipos x 3 formatos = ${entries.length * 3} archivos)`,
    "-------------------------------------------------------------------------",
  ];
  for (const e of entries) {
    lines.push(`  * ${e.slug}  (${e.pngW}x${e.pngH} PNG · SVG · PDF)`);
    lines.push(`      ${e.desc}`);
  }
  lines.push("");
  lines.push("Licencia y uso: Propiedad de Muntrume Motorsport. Uso permitido en liveries oficiales,");
  lines.push("comunicacion acreditada, prensa y colaboraciones autorizadas sin deformar ni alterar colores.");
  lines.push("");
  return lines.join("\r\n");
}

async function buildClassicCrest(page) {
  const srcLogo = path.join(IMG_DIR, "logo.png");
  // Trim uneven padding from classic crest and place cleanly in 1024x1024 transparent canvas with 10% safe padding
  // Also clear the stray 3px bottom-right yellow speck from the original raster source before trimming
  const { data: rawData, info: rawInfo } = await sharp(srcLogo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w0 = rawInfo.width;
  const h0 = rawInfo.height;
  for (let y = 435; y < Math.min(448, h0); y++) {
    for (let x = 330; x < Math.min(350, w0); x++) {
      const idx = (y * w0 + x) * 4;
      rawData[idx + 3] = 0;
    }
  }
  const cleanedSrc = await sharp(rawData, { raw: { width: w0, height: h0, channels: 4 } }).png().toBuffer();
  const trimmedBuf = await sharp(cleanedSrc).trim().toBuffer();
  const meta = await sharp(trimmedBuf).metadata();
  const targetSize = 1024;
  const innerSize = 860;
  const resized = await sharp(trimmedBuf)
    .resize(innerSize, innerSize, { fit: "inside", kernel: sharp.kernel.lanczos3, withoutEnlargement: false })
    .sharpen({ sigma: 0.5 })
    .toBuffer();
  const rMeta = await sharp(resized).metadata();
  const left = Math.round((targetSize - (rMeta.width || innerSize)) / 2);
  const top = Math.round((targetSize - (rMeta.height || innerSize)) / 2);

  const pngBuf = await sharp({
    create: { width: targetSize, height: targetSize, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
  })
    .composite([{ input: resized, left, top }])
    .png({ compressionLevel: 9, palette: true, quality: 100, colors: 256 })
    .toBuffer();

  const b64 = pngBuf.toString("base64");
  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${targetSize} ${targetSize}" width="${targetSize}" height="${targetSize}">
  <image href="data:image/png;base64,${b64}" x="0" y="0" width="${targetSize}" height="${targetSize}" preserveAspectRatio="xMidYMid meet"/>
</svg>\n`;

  const html = buildSvgHtml(svgStr, 512, 512);
  await page.setViewportSize({ width: 512, height: 512 });
  await page.setContent(html, { waitUntil: "load" });
  const pdfBuf = await page.pdf({
    width: "512px",
    height: "512px",
    printBackground: true,
    preferCSSPageSize: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
    pageRanges: "1"
  });

  console.log(`[classic] trimmed=${meta.width}x${meta.height} -> ${targetSize}x${targetSize} PNG=${pngBuf.length}B PDF=${pdfBuf.length}B`);
  return {
    slug: "muntrume-escudo-clasico",
    pngW: targetSize,
    pngH: targetSize,
    desc: "Escudo Heraldico Clasico Oficial (version transparente alta resolucion centrada sin recortes)",
    pngBuf,
    svgStr,
    pdfBuf
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();

  const zip = new JSZip();
  const pngFolder = zip.folder("png");
  const svgFolder = zip.folder("svg");
  const pdfFolder = zip.folder("pdf");

  const manifestEntries = [];

  for (const item of VECTOR_ASSETS) {
    const svgPath = path.join(BRAND_DIR, item.src);
    if (!fs.existsSync(svgPath)) {
      throw new Error(`Missing source SVG: ${svgPath}`);
    }
    const svgStr = fs.readFileSync(svgPath, "utf8");

    // 1. Render crisp high-res transparent PNG via Chromium (exact font + vector fidelity, omitBackground=true)
    await page.setViewportSize({ width: item.pngW, height: item.pngH });
    await page.setContent(buildSvgHtml(svgStr, item.pngW, item.pngH), { waitUntil: "load" });
    const rawPng = await page.screenshot({ type: "png", omitBackground: true });
    // Optimize PNG lossless with sharp compressionLevel 9 (preserves full 32-bit RGBA alpha)
    const pngBuf = await sharp(rawPng).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();

    // Verify alpha & exact dimensions
    const pMeta = await sharp(pngBuf).metadata();
    if (pMeta.width !== item.pngW || pMeta.height !== item.pngH || !pMeta.hasAlpha) {
      throw new Error(`PNG validation failed for ${item.slug}: ${JSON.stringify(pMeta)}`);
    }

    // 2. Render crisp true-vector PDF matching exact artboard dimensions
    await page.setViewportSize({ width: item.pdfW, height: item.pdfH });
    await page.setContent(buildSvgHtml(svgStr, item.pdfW, item.pdfH), { waitUntil: "load" });
    const pdfBuf = await page.pdf({
      width: `${item.pdfW}px`,
      height: `${item.pdfH}px`,
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
      pageRanges: "1"
    });
    if (!pdfBuf.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
      throw new Error(`Invalid PDF header for ${item.slug}`);
    }

    pngFolder.file(`${item.slug}.png`, pngBuf);
    svgFolder.file(`${item.slug}.svg`, svgStr);
    pdfFolder.file(`${item.slug}.pdf`, pdfBuf);

    if (item.keepPublicPng) {
      fs.writeFileSync(path.join(BRAND_DIR, `${item.slug}.png`), pngBuf);
    }

    manifestEntries.push({
      slug: item.slug,
      pngW: item.pngW,
      pngH: item.pngH,
      desc: item.desc
    });
    console.log(`[ok] ${item.slug}: PNG=${(pngBuf.length / 1024).toFixed(1)}KB SVG=${(svgStr.length / 1024).toFixed(1)}KB PDF=${(pdfBuf.length / 1024).toFixed(1)}KB`);
  }

  // Add classic transparent heraldic crest
  const classic = await buildClassicCrest(page);
  pngFolder.file(`${classic.slug}.png`, classic.pngBuf);
  svgFolder.file(`${classic.slug}.svg`, classic.svgStr);
  pdfFolder.file(`${classic.slug}.pdf`, classic.pdfBuf);
  manifestEntries.push({
    slug: classic.slug,
    pngW: classic.pngW,
    pngH: classic.pngH,
    desc: classic.desc
  });

  await browser.close();

  const readmeTxt = buildReadme(manifestEntries);
  zip.file("README.txt", readmeTxt);

  const zipBuf = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 }
  });

  fs.writeFileSync(ZIP_ROOT_PATH, zipBuf);
  fs.writeFileSync(ZIP_PUBLIC_PATH, zipBuf);

  console.log(`\nPACKAGED ${manifestEntries.length} logos (${manifestEntries.length * 3} files + README.txt)`);
  console.log(`Root ZIP:   ${ZIP_ROOT_PATH} (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`Public ZIP: ${ZIP_PUBLIC_PATH} (${(zipBuf.length / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
