import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import cp from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import JSZip from "jszip";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BRAND_DIR = path.join(ROOT, "public", "assets", "brand");
const SIZES_DIR = path.join(BRAND_DIR, "sizes");
const IMG_DIR = path.join(ROOT, "public", "assets", "img");
const SKINS_TEAM_DIR = path.join(ROOT, "public", "assets", "skins", "team");

const ZIP_ROOT_PATH = path.join(ROOT, "muntrume-logos.zip");
const ZIP_PUBLIC_PATH = path.join(BRAND_DIR, "muntrume-logos.zip");
const ZIP_CLASSIC_PATH = path.join(BRAND_DIR, "muntrume-pack-clasico.zip");
const ZIP_VECTOR_PATH = path.join(BRAND_DIR, "muntrume-pack-vectorial.zip");
const ZIP_LIVERIES_PATH = path.join(BRAND_DIR, "muntrume-pack-liveries-uv.zip");

const BRAND_PALETTE = [
  { name: "Carbon Pitch", hex: "#090D12", rgb: "9, 13, 18", usage: "Superficie oscura principal, carbono y tinta sobre claro" },
  { name: "Pure White", hex: "#FFFFFF", rgb: "255, 255, 255", usage: "Superficie clara principal y tinta sobre oscuro" },
  { name: "Emerald Racing", hex: "#10B981", rgb: "16, 185, 129", usage: "Acento oficial sobre fondo oscuro, carbono y HUD" },
  { name: "Emerald Print", hex: "#059669", rgb: "5, 150, 105", usage: "Acento calibrado de alto contraste sobre blanco y prensa" }
];

const CATEGORIES = [
  { id: "01-escudo-heraldico", line: "clasica", title: "01 · Escudo Heráldico Oficial", subtitle: "Emblema heráldico en color transparente, monocromos, esmeralda y avatares dark/light." },
  { id: "02-archivo-clasico", line: "clasica", title: "02 · Archivo Histórico y Clásico", subtitle: "Logo Clásico Principal original, escudo heráldico histórico, vector clásico, wordmarks previos y sello 60Hz." },
  { id: "03-wordmark-y-dominio", line: "vectorial", title: "03 · MUNTRUME MOTORSPORT, Wordmark y muntru.me", subtitle: "Lockups racing oficiales, wordmark compacto y dominio muntru.me (dark, light, emerald y outline)." },
  { id: "04-monograma-mtm", line: "vectorial", title: "04 · Monograma MTM (SVG + 512/1024/2048 px)", subtitle: "Monograma técnico MTM en 6 acabados con exportaciones multi-tamaño transparentes." },
  { id: "05-liveries-y-placas", line: "liveries", title: "05 · Liveries GT3, Visor, Endplates y Placas", subtitle: "Composiciones de coche/prensa, placas dorsales (512/1024/2048 px) y pack UV 2048×2048 PNG + TGA." }
];

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function gitShowBuffer(rev, relPath) {
  return cp.execFileSync("git", ["-C", ROOT, "show", `${rev}:${relPath}`], { maxBuffer: 30 * 1024 * 1024 });
}

function extractSvgPaths(filename) {
  const txt = fs.readFileSync(path.join(BRAND_DIR, filename), "utf8");
  return [...txt.matchAll(/d="([^"]+)"/g)].map((m) => m[1]);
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

/**
 * Encodes raw RGBA pixels (top-left origin) into a valid 32-bit BGRA RLE TGA (imageType = 10, descriptor = 0x28).
 * Supported natively by Photoshop, GIMP, Blender, iRacing, Trading Paints and standard TGA parsers.
 */
function encodeTga32Rle(rgbaBuf, width, height) {
  const header = Buffer.alloc(18, 0);
  header[2] = 10; // Run-length encoded True-Color
  header.writeUInt16LE(width, 12);
  header.writeUInt16LE(height, 14);
  header[16] = 32; // 32-bit BGRA
  header[17] = 0x28; // Top-left origin (0x20) + 8-bit alpha (0x08)

  const totalPixels = width * height;
  const chunks = [header];
  const out = Buffer.allocUnsafe(totalPixels * 5);
  let pos = 0;

  let i = 0;
  while (i < totalPixels) {
    const idx = i * 4;
    const r0 = rgbaBuf[idx];
    const g0 = rgbaBuf[idx + 1];
    const b0 = rgbaBuf[idx + 2];
    const a0 = rgbaBuf[idx + 3];

    // Check run length (max 128)
    let run = 1;
    while (run < 128 && i + run < totalPixels) {
      const nIdx = (i + run) * 4;
      if (
        rgbaBuf[nIdx] === r0 &&
        rgbaBuf[nIdx + 1] === g0 &&
        rgbaBuf[nIdx + 2] === b0 &&
        rgbaBuf[nIdx + 3] === a0
      ) {
        run++;
      } else {
        break;
      }
    }

    if (run >= 2) {
      out[pos++] = 0x80 | (run - 1);
      out[pos++] = b0;
      out[pos++] = g0;
      out[pos++] = r0;
      out[pos++] = a0;
      i += run;
    } else {
      // Raw packet (max 128) until a run of >= 3 identical pixels appears
      let rawLen = 1;
      while (rawLen < 128 && i + rawLen < totalPixels) {
        if (i + rawLen + 2 < totalPixels) {
          const a = (i + rawLen) * 4;
          const b = a + 4;
          const c = a + 8;
          if (
            rgbaBuf[a] === rgbaBuf[b] &&
            rgbaBuf[a + 1] === rgbaBuf[b + 1] &&
            rgbaBuf[a + 2] === rgbaBuf[b + 2] &&
            rgbaBuf[a + 3] === rgbaBuf[b + 3] &&
            rgbaBuf[a] === rgbaBuf[c] &&
            rgbaBuf[a + 1] === rgbaBuf[c + 1] &&
            rgbaBuf[a + 2] === rgbaBuf[c + 2] &&
            rgbaBuf[a + 3] === rgbaBuf[c + 3]
          ) {
            break;
          }
        }
        rawLen++;
      }
      out[pos++] = rawLen - 1;
      for (let k = 0; k < rawLen; k++) {
        const pIdx = (i + k) * 4;
        out[pos++] = rgbaBuf[pIdx + 2]; // B
        out[pos++] = rgbaBuf[pIdx + 1]; // G
        out[pos++] = rgbaBuf[pIdx]; // R
        out[pos++] = rgbaBuf[pIdx + 3]; // A
      }
      i += rawLen;
    }
  }

  // Standard TGA v2 footer (26 bytes)
  const footer = Buffer.alloc(26, 0);
  footer.write("TRUEVISION-XFILE.", 8, "ascii");
  footer[25] = 0x00;

  chunks.push(out.subarray(0, pos), footer);
  return Buffer.concat(chunks);
}

/**
 * Decodes and validates a 32-bit RLE TGA buffer back to RGBA to guarantee 0 corruption.
 */
function decodeAndVerifyTga32(tgaBuf, expectedRgba, expectedW, expectedH, label) {
  if (tgaBuf.length < 44) throw new Error(`TGA too small: ${label}`);
  const imgType = tgaBuf[2];
  const w = tgaBuf.readUInt16LE(12);
  const h = tgaBuf.readUInt16LE(14);
  const bpp = tgaBuf[16];
  const desc = tgaBuf[17];
  if (imgType !== 10 || w !== expectedW || h !== expectedH || bpp !== 32 || desc !== 0x28) {
    throw new Error(`Invalid TGA header for ${label}: type=${imgType} ${w}x${h} bpp=${bpp} desc=${desc}`);
  }
  const totalPixels = w * h;
  const decoded = Buffer.allocUnsafe(totalPixels * 4);
  let src = 18;
  let px = 0;
  const limit = tgaBuf.length - 26;
  while (px < totalPixels && src < limit) {
    const hdr = tgaBuf[src++];
    const count = (hdr & 0x7f) + 1;
    if (hdr & 0x80) {
      const b = tgaBuf[src++];
      const g = tgaBuf[src++];
      const r = tgaBuf[src++];
      const a = tgaBuf[src++];
      for (let k = 0; k < count; k++) {
        const d = (px++) * 4;
        decoded[d] = r;
        decoded[d + 1] = g;
        decoded[d + 2] = b;
        decoded[d + 3] = a;
      }
    } else {
      for (let k = 0; k < count; k++) {
        const b = tgaBuf[src++];
        const g = tgaBuf[src++];
        const r = tgaBuf[src++];
        const a = tgaBuf[src++];
        const d = (px++) * 4;
        decoded[d] = r;
        decoded[d + 1] = g;
        decoded[d + 2] = b;
        decoded[d + 3] = a;
      }
    }
  }
  if (px !== totalPixels) throw new Error(`TGA pixel count mismatch for ${label}: got ${px}, expected ${totalPixels}`);
  if (!decoded.equals(expectedRgba)) throw new Error(`TGA pixel parity failed for ${label}`);

  // Edge clipping audit: ensure 0 opaque pixels touch the outer 2px border
  let opaqueCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = decoded[(y * w + x) * 4 + 3];
      if (alpha > 0) {
        opaqueCount++;
        if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2) {
          throw new Error(`UV clipping detected in ${label} at (${x},${y}) alpha=${alpha}`);
        }
      }
    }
  }
  if (opaqueCount === 0) throw new Error(`Blank transparent TGA detected: ${label}`);
}

/**
 * Ensures clean UTF-8 rescued historical SVGs and newly crafted outline/domain/MTM SVGs exist in public/assets/brand/.
 */
function ensureVectorLibraryFiles() {
  // 1. Repair mojibake in classic boxed wordmarks (UTF-8 clean middle dot ·)
  const classicWordmarkDark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <rect x="4" y="4" width="632" height="152" rx="24" fill="#090D12" stroke="#1E293B" stroke-width="4"/>
  <rect x="28" y="28" width="104" height="104" rx="20" fill="#111827" stroke="#10B981" stroke-width="3"/>
  <path d="M46 108 V52 H62 L78 82 L94 52 H110 V108 H96 V74 L82 98 H74 L60 74 V108 Z" fill="#F8FAFC"/>
  <path d="M46 118 H112" stroke="#10B981" stroke-width="4" stroke-linecap="round"/>
  <text x="156" y="78" fill="#F8FAFC" font-family="Arial Narrow, Impact, sans-serif" font-weight="800" font-size="48" letter-spacing="4">MUNTRUME</text>
  <text x="158" y="114" fill="#10B981" font-family="ui-monospace, monospace" font-weight="700" font-size="20" letter-spacing="6">MOTORSPORT · MTM</text>
</svg>\n`;

  const classicWordmarkLight = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 160" width="640" height="160" fill="none">
  <rect x="4" y="4" width="632" height="152" rx="24" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="4"/>
  <rect x="28" y="28" width="104" height="104" rx="20" fill="#090D12"/>
  <path d="M46 108 V52 H62 L78 82 L94 52 H110 V108 H96 V74 L82 98 H74 L60 74 V108 Z" fill="#F8FAFC"/>
  <path d="M46 118 H112" stroke="#10B981" stroke-width="4" stroke-linecap="round"/>
  <text x="156" y="78" fill="#090D12" font-family="Arial Narrow, Impact, sans-serif" font-weight="800" font-size="48" letter-spacing="4">MUNTRUME</text>
  <text x="158" y="114" fill="#059669" font-family="ui-monospace, monospace" font-weight="700" font-size="20" letter-spacing="6">MOTORSPORT · MTM</text>
</svg>\n`;

  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-wordmark-dark.svg"), classicWordmarkDark, "utf8");
  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-wordmark-light.svg"), classicWordmarkLight, "utf8");

  // 2. Rescue deleted historical SVGs from git commit a8f931b4 (only Muntrume's own historic assets)
  const rescues = [
    ["a8f931b4", "public/assets/brand/muntrume-escudo-vector-dark.svg", "muntrume-escudo-vector-dark.svg"],
    ["a8f931b4", "public/assets/brand/muntrume-monogram-mtm-light.svg", "muntrume-monogram-mtm-light.svg"],
    ["a8f931b4", "public/assets/brand/muntrume-mono-black.svg", "muntrume-mono-black.svg"],
    ["a8f931b4", "public/assets/brand/muntrume-telemetry-badge-light.svg", "muntrume-telemetry-badge-light.svg"],
    ["a8f931b4", "public/assets/brand/muntrume-racing-full-dark.svg", "muntrume-racing-full-classic-dark.svg"],
    ["a8f931b4", "public/assets/brand/muntrume-racing-full-light.svg", "muntrume-racing-full-classic-light.svg"]
  ];
  for (const [rev, srcRel, dstName] of rescues) {
    const dst = path.join(BRAND_DIR, dstName);
    const buf = gitShowBuffer(rev, srcRel);
    fs.writeFileSync(dst, buf);
  }

  // Mirror historical skins-team bar-accent wordmarks into public/assets/brand/
  fs.copyFileSync(
    path.join(SKINS_TEAM_DIR, "muntrume-wordmark-dark.svg"),
    path.join(BRAND_DIR, "muntrume-wordmark-skins-light.svg")
  );
  fs.copyFileSync(
    path.join(SKINS_TEAM_DIR, "muntrume-wordmark-light.svg"),
    path.join(BRAND_DIR, "muntrume-wordmark-skins-dark.svg")
  );

  // 3. Extract verified racing vector paths for crisp Outline / Keyline variants (green or mixed backgrounds)
  const [dMotorsport, dMuntrumeFull] = extractSvgPaths("muntrume-racing-full-emerald-dark.svg");
  const [dWordmark] = extractSvgPaths("muntrume-racing-wordmark-dark.svg");

  const racingFullOutline = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 120" width="600" height="120" fill="none">
  <path fill="#10B981" stroke="#090D12" stroke-width="5.5" stroke-linejoin="round" paint-order="stroke fill" fill-rule="evenodd" d="${dMotorsport}"/>
  <path fill="#FFFFFF" stroke="#090D12" stroke-width="6.5" stroke-linejoin="round" paint-order="stroke fill" fill-rule="evenodd" d="${dMuntrumeFull}"/>
</svg>\n`;

  const racingWordmarkOutline = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 96" width="600" height="96" fill="none">
  <path fill="#FFFFFF" stroke="#090D12" stroke-width="6.5" stroke-linejoin="round" paint-order="stroke fill" fill-rule="evenodd" d="${dWordmark}"/>
</svg>\n`;

  const visorOutline = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 150" width="960" height="150" fill="none">
  <polygon points="58,38 118,38 106.7,90 46.7,90" fill="#FFFFFF" stroke="#090D12" stroke-width="5" stroke-linejoin="round" paint-order="stroke fill"/>
  <polygon points="128,38 156,38 144.7,90 116.7,90" fill="#10B981" stroke="#090D12" stroke-width="5" stroke-linejoin="round" paint-order="stroke fill"/>
  <polygon points="166,38 180,38 168.7,90 154.7,90" fill="#FFFFFF" stroke="#090D12" stroke-width="4" stroke-linejoin="round" paint-order="stroke fill"/>
  <polygon points="790,38 804,38 792.7,90 778.7,90" fill="#FFFFFF" stroke="#090D12" stroke-width="4" stroke-linejoin="round" paint-order="stroke fill"/>
  <polygon points="814,38 842,38 830.7,90 802.7,90" fill="#10B981" stroke="#090D12" stroke-width="5" stroke-linejoin="round" paint-order="stroke fill"/>
  <polygon points="852,38 912,38 900.7,90 840.7,90" fill="#FFFFFF" stroke="#090D12" stroke-width="5" stroke-linejoin="round" paint-order="stroke fill"/>
  <g transform="translate(180 15)">
    <path fill="#10B981" stroke="#090D12" stroke-width="5.5" stroke-linejoin="round" paint-order="stroke fill" fill-rule="evenodd" d="${dMotorsport}"/>
    <path fill="#FFFFFF" stroke="#090D12" stroke-width="6.5" stroke-linejoin="round" paint-order="stroke fill" fill-rule="evenodd" d="${dMuntrumeFull}"/>
  </g>
</svg>\n`;

  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-racing-full-outline.svg"), racingFullOutline, "utf8");
  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-racing-wordmark-outline.svg"), racingWordmarkOutline, "utf8");
  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-visor-strip-outline.svg"), visorOutline, "utf8");

  // 4. Domain muntru.me lockups (dark, light, emerald, outline for green/mixed backgrounds)
  function makeDomainSvg({ mainFill, dotFill, barFill, strokeColor, strokeWidth }) {
    const strokeAttr = strokeColor
      ? ` stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" paint-order="stroke fill"`
      : "";
    const barStroke = strokeColor
      ? ` stroke="${strokeColor}" stroke-width="4" stroke-linejoin="round" paint-order="stroke fill"`
      : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 128" width="640" height="128" fill="none">
  <polygon points="40,34 62,34 48,94 26,94" fill="${barFill}"${barStroke}/>
  <polygon points="72,34 84,34 70,94 58,94" fill="${mainFill}" fill-opacity="0.88"${barStroke}/>
  <text x="108" y="88" font-family="Arial Black, Arial Narrow, Segoe UI, sans-serif" font-weight="900" font-style="italic" font-size="68" letter-spacing="4" fill="${mainFill}"${strokeAttr}>MUNTRU<tspan fill="${dotFill}"${strokeAttr}>.ME</tspan></text>
</svg>\n`;
  }

  fs.writeFileSync(
    path.join(BRAND_DIR, "muntrume-domain-dark.svg"),
    makeDomainSvg({ mainFill: "#FFFFFF", dotFill: "#10B981", barFill: "#10B981" }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(BRAND_DIR, "muntrume-domain-light.svg"),
    makeDomainSvg({ mainFill: "#090D12", dotFill: "#059669", barFill: "#059669" }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(BRAND_DIR, "muntrume-domain-emerald.svg"),
    makeDomainSvg({ mainFill: "#10B981", dotFill: "#10B981", barFill: "#10B981" }),
    "utf8"
  );
  fs.writeFileSync(
    path.join(BRAND_DIR, "muntrume-domain-outline.svg"),
    makeDomainSvg({
      mainFill: "#FFFFFF",
      dotFill: "#FFFFFF",
      barFill: "#10B981",
      strokeColor: "#090D12",
      strokeWidth: "10"
    }),
    "utf8"
  );

  // 5. Monograma MTM Emerald & Outline (transparent background)
  const mtmEmerald = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="none">
  <path d="M44 182 V74 H74 L104 132 L134 74 H164 V182 H138 V116 L112 164 H96 L70 116 V182 Z" fill="#10B981"/>
  <path d="M174 74 H216 V98 H200 V182 H174 Z" fill="#10B981"/>
  <path d="M44 198 H216" stroke="#10B981" stroke-width="8" stroke-linecap="round"/>
</svg>\n`;

  const mtmOutline = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="none">
  <path d="M44 182 V74 H74 L104 132 L134 74 H164 V182 H138 V116 L112 164 H96 L70 116 V182 Z" fill="#FFFFFF" stroke="#090D12" stroke-width="14" stroke-linejoin="round" paint-order="stroke fill"/>
  <path d="M174 74 H216 V98 H200 V182 H174 Z" fill="#FFFFFF" stroke="#090D12" stroke-width="14" stroke-linejoin="round" paint-order="stroke fill"/>
  <path d="M44 198 H216" stroke="#090D12" stroke-width="20" stroke-linecap="round"/>
  <path d="M44 198 H216" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>
</svg>\n`;

  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-monogram-mtm-emerald.svg"), mtmEmerald, "utf8");
  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-monogram-mtm-outline.svg"), mtmOutline, "utf8");
}

function buildLineReadme({ title, zipName, lineDesc, entries, uvEntries }) {
  const lines = [
    "==============================================================================",
    `MUNTRUME MOTORSPORT — ${title} (${zipName})`,
    "==============================================================================",
    "",
    "Guia oficial            : https://muntru.me/paddock/marca/",
    "Skins Studio 2D/3D      : https://skins.muntru.me/",
    "Contacto                : info@muntru.me",
    "Base                    : Sant Andreu, Barcelona, Catalunya, Espana",
    "",
    "1. DESCRIPCION DEL PAQUETE",
    "------------------------------------------------------------------------------",
    lineDesc,
    `Activos incluidos       : ${entries.length} variantes principales` + (uvEntries.length ? ` + ${uvEntries.length} decals UV 2048x2048 (PNG + TGA 32-bit RGBA)` : ""),
    "Archivos de control     : manifest.json + SHA256SUMS.txt + README.txt (0 PDFs).",
    "",
    "2. AVISO SOBRE MARCAS DE TERCEROS (LIVERYHAUS)",
    "------------------------------------------------------------------------------",
    "Este archivo contiene EXCLUSIVAMENTE logotipos propios de Muntrume Motorsport.",
    "Los logotipos de Liveryhaus y demas terceros NO estan incluidos ni modificados;",
    "se utilizan siempre intactos desde sus paquetes oficiales.",
    "",
    "3. PALETA OFICIAL",
    "------------------------------------------------------------------------------"
  ];
  for (const c of BRAND_PALETTE) {
    const rgbCol = `RGB(${c.rgb})`.padEnd(19);
    lines.push(`  - ${c.name.padEnd(16)} ${c.hex}   ${rgbCol} ${c.usage}`);
  }
  lines.push("");
  lines.push("4. REGLAS BREVES DE CONTRASTE Y MARGEN");
  lines.push("------------------------------------------------------------------------------");
  lines.push("  - Margen de seguridad : minimo 15% del ancho del logotipo alrededor.");
  lines.push("  - Fondo oscuro        : usar *-dark o *-mono-white sobre carbono/negro (#090D12).");
  lines.push("  - Fondo blanco        : usar *-light o *-mono-black sobre carrocerias claras (#FFFFFF).");
  lines.push("  - Fondo verde/mixto   : usar *-outline con trazo exterior #090D12 sobre #10B981.");
  lines.push("");
  lines.push("5. INVENTARIO");
  lines.push("------------------------------------------------------------------------------");
  for (const e of entries) {
    lines.push(`  * [${e.category}] ${e.slug}  (${e.pngW}x${e.pngH})`);
    lines.push(`      ${e.desc}`);
  }
  if (uvEntries.length) {
    lines.push("");
    lines.push("[uv-2048/] — Decals UV 2048x2048 sin recortes (PNG RGBA + TGA 32-bit BGRA RLE)");
    for (const u of uvEntries) {
      lines.push(`  * ${u.slug}  (2048x2048 PNG + TGA) — ${u.desc}`);
    }
  }
  lines.push("");
  return lines.join("\r\n");
}

function buildContactSheetHtml(entries, previewDataMap) {
  const sectionsHtml = CATEGORIES.map((cat) => {
    const items = entries.filter((e) => e.category === cat.id);
    const cols = items.length <= 4 ? items.length : 5;
    const cards = items
      .map((item) => {
        const bg =
          item.surface === "emerald"
            ? "#10B981"
            : item.surface === "light"
              ? "#FFFFFF"
              : "#090D12";
        const border = item.surface === "light" ? "#CBD5E1" : "#1F2937";
        const dataUri = previewDataMap.get(item.slug);
        return `<div class="card">
          <div class="swatch" style="background:${bg};border-color:${border};">
            <img src="${dataUri}" alt="${item.slug}" />
          </div>
          <div class="meta">
            <div class="slug">${item.slug}</div>
            <div class="dims">${item.pngW}×${item.pngH} · ${item.badge}</div>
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
      <div><strong>${c.name}</strong><span>${c.hex} · RGB(${c.rgb})</span></div>
    </div>`
  ).join("");

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { width: 1840px; background: #070A0E; color: #F8FAFC; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; padding: 48px; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 22px; border-bottom: 1px solid #1F2937; margin-bottom: 26px; }
  .kicker { font-family: Consolas, ui-monospace, monospace; font-size: 12px; letter-spacing: 3px; text-transform: uppercase; color: #10B981; font-weight: 700; margin-bottom: 8px; }
  h1 { font-size: 36px; font-weight: 700; letter-spacing: -0.6px; color: #FFFFFF; }
  .sub { font-size: 13px; color: #94A3B8; margin-top: 6px; }
  .stats { text-align: right; font-family: Consolas, ui-monospace, monospace; font-size: 12px; color: #94A3B8; line-height: 1.8; }
  .stats strong { color: #FFFFFF; }
  .palette { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 30px; }
  .pal-item { display: flex; align-items: center; gap: 12px; background: #0C1117; border: 1px solid #1F2937; border-radius: 6px; padding: 11px 14px; }
  .pal-item .dot { width: 20px; height: 20px; border-radius: 4px; border: 1px solid rgba(255,255,255,0.2); flex-shrink: 0; }
  .pal-item strong { display: block; font-size: 12px; color: #F8FAFC; }
  .pal-item span { font-family: Consolas, ui-monospace, monospace; font-size: 11px; color: #10B981; }
  .cat { margin-bottom: 28px; }
  .cat-hdr { display: flex; align-items: baseline; gap: 14px; padding-bottom: 8px; border-bottom: 1px solid #1F2937; margin-bottom: 14px; }
  .cat-path { font-family: Consolas, ui-monospace, monospace; font-size: 12px; color: #10B981; font-weight: 700; }
  .cat-hdr h2 { font-size: 17px; font-weight: 700; color: #F8FAFC; }
  .cat-sub { margin-left: auto; font-size: 12px; color: #64748B; }
  .grid { display: grid; gap: 12px; }
  .card { background: #0C1117; border: 1px solid #1F2937; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
  .swatch { height: 108px; border-radius: 4px; border: 1px solid #1F2937; display: flex; align-items: center; justify-content: center; padding: 12px; overflow: hidden; }
  .swatch img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .slug { font-family: Consolas, ui-monospace, monospace; font-size: 10.5px; font-weight: 700; color: #E2E8F0; word-break: break-all; }
  .dims { font-family: Consolas, ui-monospace, monospace; font-size: 10px; color: #64748B; margin-top: 2px; }
  .footer { margin-top: 20px; padding-top: 14px; border-top: 1px solid #1F2937; display: flex; justify-content: space-between; font-family: Consolas, ui-monospace, monospace; font-size: 11px; color: #64748B; }
</style>
</head>
<body>
  <header class="header">
    <div>
      <div class="kicker">MUNTRUME MOTORSPORT · SISTEMA DE MARCA Y ARCHIVO HISTORICO</div>
      <h1>Pack Completo: Clásico, Vectorial, muntru.me, MTM y Liveries UV</h1>
      <div class="sub">Exclusivamente logotipos propios de Muntrume Motorsport · SVG + PNG 512/1024/2048 + UV 2048×2048 PNG/TGA · 0 PDFs · 0 logos de terceros.</div>
    </div>
    <div class="stats">
      <div><strong>${entries.length}</strong> variantes · <strong>3</strong> packs por línea + <strong>1</strong> pack maestro</div>
      <div>muntru.me/paddock/marca/ · info@muntru.me</div>
      <div>Liveryhaus: excluido (uso intacto desde paquete oficial)</div>
    </div>
  </header>
  <div class="palette">${paletteSwatches}</div>
  ${sectionsHtml}
  <footer class="footer">
    <span>MUNTRUME MOTORSPORT · SANT ANDREU, BARCELONA</span>
    <span>MARGEN SEGURO &gt;= 15% · SVG + PNG TRANSPARENTE + UV 2048×2048 TGA/PNG · VERIFICADO SHA-256</span>
  </footer>
</body>
</html>`;
}

async function buildUv2048Pair(pngBuf, label) {
  // Fit artwork cleanly inside 1720x1720 centered on a 2048x2048 transparent canvas (>= 164px safe margin on every side -> 0 clipping!)
  const inner = await sharp(pngBuf)
    .trim({ threshold: 2 })
    .resize(1720, 1720, { fit: "inside", withoutEnlargement: false, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  const composed = sharp({
    create: { width: 2048, height: 2048, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
  }).composite([{ input: inner, gravity: "centre" }]);

  const { data: rgba, info } = await composed.clone().raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  if (info.width !== 2048 || info.height !== 2048 || info.channels !== 4) {
    throw new Error(`Unexpected UV dimensions for ${label}: ${JSON.stringify(info)}`);
  }

  const uvPngBuf = await composed.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  const uvTgaBuf = encodeTga32Rle(rgba, 2048, 2048);
  decodeAndVerifyTga32(uvTgaBuf, rgba, 2048, 2048, label);

  return { uvPngBuf, uvTgaBuf };
}

async function buildSquarePngSizes(pngBuf, sizes, paletteMode) {
  const out = {};
  for (const sz of sizes) {
    const pad = Math.round(sz * 0.08);
    const innerSize = sz - pad * 2;
    const resized = await sharp(pngBuf)
      .resize(innerSize, innerSize, { fit: "inside", withoutEnlargement: false, kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer();
    const buf = await sharp({
      create: { width: sz, height: sz, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
    })
      .composite([{ input: resized, gravity: "centre" }])
      .png(paletteMode ? { compressionLevel: 9, palette: true, quality: 100, colors: 256 } : { compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer();
    const meta = await sharp(buf).metadata();
    if (meta.width !== sz || meta.height !== sz || !meta.hasAlpha) {
      throw new Error(`Multi-size PNG check failed (${sz}): ${JSON.stringify(meta)}`);
    }
    out[sz] = buf;
  }
  return out;
}

function finalizeZipWithHashes(zip, { title, zipName, lineDesc, entries, uvEntries, extraFiles }) {
  const checksumRows = [];
  for (const rel of Object.keys(zip.files)) {
    const f = zip.files[rel];
    if (f.dir) continue;
    // Buffers were already added synchronously; collect in caller via Map for exact sha256
  }
  return { title, zipName, lineDesc, entries, uvEntries, extraFiles, checksumRows };
}

async function writeZipPack(outPath, { title, zipName, lineId, lineDesc, fileMap, entries, uvEntries }) {
  const zip = new JSZip();
  const shaRows = [];

  for (const [rel, buf] of [...fileMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    zip.file(rel, buf);
    shaRows.push({ rel, hash: sha256(buf), bytes: buf.length });
  }

  const manifestObj = {
    brand: "Muntrume Motorsport",
    shortName: "MMT",
    pack: lineId,
    zipFile: zipName,
    revision: "2027.3",
    website: "https://muntru.me/paddock/marca/",
    contact: "info@muntru.me",
    formats: uvEntries.length ? ["svg", "png", "tga"] : ["svg", "png"],
    clearSpaceRule: "Minimum 15% of total logo width around all sides.",
    liveryhausNote: "Exclusively Muntrume Motorsport team assets. Third-party and Liveryhaus logos are excluded and used untouched from their official packages.",
    palette: BRAND_PALETTE,
    totalAssets: entries.length,
    totalUvDecals: uvEntries.length,
    assets: entries,
    uv2048: uvEntries
  };

  const manifestBuf = Buffer.from(JSON.stringify(manifestObj, null, 2) + "\n", "utf8");
  const readmeBuf = Buffer.from(buildLineReadme({ title, zipName, lineDesc, entries, uvEntries }), "utf8");

  zip.file("manifest.json", manifestBuf);
  zip.file("README.txt", readmeBuf);
  shaRows.push({ rel: "manifest.json", hash: sha256(manifestBuf), bytes: manifestBuf.length });
  shaRows.push({ rel: "README.txt", hash: sha256(readmeBuf), bytes: readmeBuf.length });

  shaRows.sort((a, b) => a.rel.localeCompare(b.rel));
  const shaBuf = Buffer.from(shaRows.map((r) => `${r.hash}  ${r.rel}`).join("\r\n") + "\r\n", "utf8");
  zip.file("SHA256SUMS.txt", shaBuf);

  const zipBuf = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 }
  });
  fs.writeFileSync(outPath, zipBuf);
  return { zipBuf, hash: sha256(zipBuf), bytes: zipBuf.length, fileCount: shaRows.length + 1 };
}

async function main() {
  fs.mkdirSync(SIZES_DIR, { recursive: true });
  ensureVectorLibraryFiles();

  // Prepare optimized master heraldic crest PNG (transparent 1024x1024)
  const crestPngFile = path.join(BRAND_DIR, "muntrume-escudo-color.png");
  const crestBuf = await sharp(crestPngFile)
    .png({ compressionLevel: 9, palette: true, quality: 100, colors: 256 })
    .toBuffer();
  fs.writeFileSync(crestPngFile, crestBuf);

  // Prepare Logo Clasico Principal (rescued from public/assets/img/logo.png, centered clean 1024x1024 transparent PNG)
  const classicLogoRaw = fs.readFileSync(path.join(IMG_DIR, "logo.png"));
  const classicLogo1024 = (await buildSquarePngSizes(classicLogoRaw, [1024], true))[1024];
  fs.writeFileSync(path.join(BRAND_DIR, "muntrume-logo-clasico-principal.png"), classicLogo1024);

  // In-memory 512px embedded crest ONLY for standalone ZIP composite SVGs (zero base64 committed to git!)
  const crest512 = await sharp(crestBuf)
    .resize(512, 512, { fit: "contain" })
    .png({ compressionLevel: 9, palette: true, quality: 100, colors: 256 })
    .toBuffer();
  const crestUri = `data:image/png;base64,${crest512.toString("base64")}`;

  const classicLogo512 = await sharp(classicLogo1024)
    .resize(512, 512, { fit: "contain" })
    .png({ compressionLevel: 9, palette: true, quality: 100, colors: 256 })
    .toBuffer();
  const classicLogoUri = `data:image/png;base64,${classicLogo512.toString("base64")}`;

  const [dMotorsport, dMuntrumeFull] = extractSvgPaths("muntrume-racing-full-emerald-dark.svg");

  const synthesizedSvgs = {
    "muntrume-escudo-color": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">\n  <image href="${crestUri}" x="0" y="0" width="256" height="256" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-logo-clasico-principal": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">\n  <image href="${classicLogoUri}" x="0" y="0" width="256" height="256" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-escudo-avatar-dark": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="none">\n  <rect x="6" y="6" width="244" height="244" rx="48" fill="#090D12" stroke="#1F2937" stroke-width="5"/>\n  <image href="${crestUri}" x="24" y="24" width="208" height="208" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-escudo-avatar-light": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256" fill="none">\n  <rect x="6" y="6" width="244" height="244" rx="48" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="5"/>\n  <image href="${crestUri}" x="24" y="24" width="208" height="208" preserveAspectRatio="xMidYMid meet"/>\n</svg>\n`,
    "muntrume-vertical-dark": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" width="600" height="360" fill="none">\n  <image href="${crestUri}" x="190" y="10" width="220" height="220" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(0 236)">\n    <path fill="#10B981" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#FFFFFF" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`,
    "muntrume-vertical-light": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" width="600" height="360" fill="none">\n  <image href="${crestUri}" x="190" y="10" width="220" height="220" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(0 236)">\n    <path fill="#059669" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#090D12" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`,
    "muntrume-horizontal-dark": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 190" width="780" height="190" fill="none">\n  <image href="${crestUri}" x="14" y="15" width="160" height="160" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(178 36) scale(0.98)">\n    <path fill="#10B981" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#FFFFFF" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`,
    "muntrume-horizontal-light": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 190" width="780" height="190" fill="none">\n  <image href="${crestUri}" x="14" y="15" width="160" height="160" preserveAspectRatio="xMidYMid meet"/>\n  <g transform="translate(178 36) scale(0.98)">\n    <path fill="#059669" fill-rule="evenodd" d="${dMotorsport}"/>\n    <path fill="#090D12" fill-rule="evenodd" d="${dMuntrumeFull}"/>\n  </g>\n</svg>\n`
  };

  const CATALOG = [
    // 01 · Escudo Heráldico Oficial (6)
    { category: "01-escudo-heraldico", line: "clasica", surface: "light", slug: "muntrume-escudo-color", synth: "muntrume-escudo-color", rasterPng: "muntrume-escudo-color.png", pngW: 1024, pngH: 1024, multiSizes: [512, 1024, 2048], savePublicSizes: true, uv2048: true, badge: "SVG + 512/1024/2048", desc: "Escudo Heráldico Oficial a color transparente (web, coche GT3, prensa y perfiles)." },
    { category: "01-escudo-heraldico", line: "clasica", surface: "dark", slug: "muntrume-escudo-mono-white", src: "muntrume-escudo-mono-white.svg", pngW: 2048, pngH: 2048, uv2048: true, badge: "SVG + PNG 2048", desc: "Escudo Heráldico monocromo 100% blanco vectorial (carbono, cristal tintado y ropa oscura)." },
    { category: "01-escudo-heraldico", line: "clasica", surface: "light", slug: "muntrume-escudo-mono-black", src: "muntrume-escudo-mono-black.svg", pngW: 2048, pngH: 2048, uv2048: true, badge: "SVG + PNG 2048", desc: "Escudo Heráldico monocromo 100% negro vectorial (carrocería clara, vinilo e imprenta)." },
    { category: "01-escudo-heraldico", line: "clasica", surface: "dark", slug: "muntrume-escudo-emerald", src: "muntrume-escudo-emerald.svg", pngW: 2048, pngH: 2048, badge: "SVG + PNG 2048", desc: "Escudo Heráldico verde esmeralda #10B981 vectorial (acento sobre carbono o HUD oscuro)." },
    { category: "01-escudo-heraldico", line: "clasica", surface: "dark", slug: "muntrume-escudo-avatar-dark", synth: "muntrume-escudo-avatar-dark", keepPublicPng: "muntrume-escudo-avatar-dark.png", pngW: 1024, pngH: 1024, badge: "SVG + PNG 1024", desc: "Escudo Heráldico en pastilla oscura #090D12 (Discord, favicon, MMT Sync y ficha de piloto)." },
    { category: "01-escudo-heraldico", line: "clasica", surface: "light", slug: "muntrume-escudo-avatar-light", synth: "muntrume-escudo-avatar-light", keepPublicPng: "muntrume-escudo-avatar-light.png", pngW: 1024, pngH: 1024, badge: "SVG + PNG 1024", desc: "Escudo Heráldico en pastilla blanca #FFFFFF (perfiles claros y documentos)." },

    // 02 · Archivo Histórico y Clásico Rescatado (9)
    { category: "02-archivo-clasico", line: "clasica", surface: "light", slug: "muntrume-logo-clasico-principal", synth: "muntrume-logo-clasico-principal", rasterPng: "muntrume-logo-clasico-principal.png", pngW: 1024, pngH: 1024, multiSizes: [512, 1024, 2048], badge: "Clásico · 512/1024/2048", desc: "Logo Clásico Principal original rescatado del repositorio inicial (transparente HD sin recorte)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "light", slug: "muntrume-escudo-vector-light", src: "muntrume-escudo-vector.svg", pngW: 1024, pngH: 1024, badge: "Clásico · SVG + PNG", desc: "Escudo Heráldico Vectorial clásico (trazo limpio histórico para vinilo y Trading Paints)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "dark", slug: "muntrume-escudo-vector-dark", src: "muntrume-escudo-vector-dark.svg", pngW: 1024, pngH: 1024, badge: "Clásico · SVG + PNG", desc: "Escudo Heráldico Vectorial clásico sobre aro esmeralda oscuro (rescatado de historial git)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "dark", slug: "muntrume-wordmark-classic-dark", src: "muntrume-wordmark-dark.svg", pngW: 1920, pngH: 480, badge: "Clásico · SVG + PNG", desc: "Wordmark clásico horizontal oscuro con emblema M y texto MOTORSPORT · MTM (UTF-8 reparado)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "light", slug: "muntrume-wordmark-classic-light", src: "muntrume-wordmark-light.svg", pngW: 1920, pngH: 480, badge: "Clásico · SVG + PNG", desc: "Wordmark clásico horizontal claro con emblema M y texto MOTORSPORT · MTM (UTF-8 reparado)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "dark", slug: "muntrume-wordmark-skins-dark", src: "muntrume-wordmark-skins-dark.svg", pngW: 1920, pngH: 420, badge: "Histórico · SVG + PNG", desc: "Wordmark previo con barra esmeralda lateral para fondos oscuros (usado en Skins Studio)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "light", slug: "muntrume-wordmark-skins-light", src: "muntrume-wordmark-skins-light.svg", pngW: 1920, pngH: 420, badge: "Histórico · SVG + PNG", desc: "Wordmark previo con barra esmeralda lateral para fondos claros (usado en Skins Studio)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "dark", slug: "muntrume-telemetry-badge-dark", src: "muntrume-telemetry-badge.svg", pngW: 1024, pngH: 1024, badge: "Histórico · SVG + PNG", desc: "Sello circular clásico MTM Megasetup 60Hz Pass Tech 100% (oscuro)." },
    { category: "02-archivo-clasico", line: "clasica", surface: "light", slug: "muntrume-telemetry-badge-light", src: "muntrume-telemetry-badge-light.svg", pngW: 1024, pngH: 1024, badge: "Histórico · SVG + PNG", desc: "Sello circular clásico MTM Megasetup 60Hz Pass Tech 100% (claro, rescatado de git)." },

    // 03 · MUNTRUME MOTORSPORT, Wordmark MUNTRUME & Dominio muntru.me (14)
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-motorsport-dark", src: "muntrume-racing-full-emerald-dark.svg", keepPublicPng: "muntrume-racing-full-emerald-dark.png", pngW: 2400, pngH: 480, uv2048: true, badge: "SVG + PNG + UV", desc: "MUNTRUME MOTORSPORT oficial (#FFFFFF + #10B981 · carbono, web, stream y laterales)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "light", slug: "muntrume-motorsport-light", src: "muntrume-racing-full-emerald-light.svg", keepPublicPng: "muntrume-racing-full-emerald-light.png", pngW: 2400, pngH: 480, uv2048: true, badge: "SVG + PNG + UV", desc: "MUNTRUME MOTORSPORT oficial (#090D12 + #059669 · carrocerías claras y prensa)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-motorsport-emerald", src: "muntrume-racing-full-emerald-all.svg", pngW: 2400, pngH: 480, badge: "SVG + PNG 2400", desc: "MUNTRUME MOTORSPORT entero en verde esmeralda #10B981 (acento sobre negro/carbono)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-motorsport-mono-white", src: "muntrume-racing-full-mono-white.svg", pngW: 2400, pngH: 480, badge: "SVG + PNG 2400", desc: "MUNTRUME MOTORSPORT monocromo 100% blanco (cristales, fibra de carbono y ropa negra)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "light", slug: "muntrume-motorsport-mono-black", src: "muntrume-racing-full-mono-black.svg", pngW: 2400, pngH: 480, badge: "SVG + PNG 2400", desc: "MUNTRUME MOTORSPORT monocromo 100% negro (vinilo de corte e impresión 1 tinta)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "emerald", slug: "muntrume-motorsport-outline", src: "muntrume-racing-full-outline.svg", keepPublicPng: "muntrume-racing-full-outline.png", pngW: 2400, pngH: 480, uv2048: true, badge: "Outline · SVG + PNG + UV", desc: "MUNTRUME MOTORSPORT con contorno exterior #090D12 para fondos verdes #10B981 o mixtos." },

    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-wordmark-dark", src: "muntrume-racing-wordmark-dark.svg", keepPublicPng: "muntrume-racing-wordmark-dark.png", pngW: 2400, pngH: 384, badge: "SVG + PNG 2400", desc: "Wordmark compacto MUNTRUME blanco (#FFFFFF · faldones, laterales estrechos y HUD)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "light", slug: "muntrume-wordmark-light", src: "muntrume-racing-wordmark-light.svg", keepPublicPng: "muntrume-racing-wordmark-light.png", pngW: 2400, pngH: 384, badge: "SVG + PNG 2400", desc: "Wordmark compacto MUNTRUME negro (#090D12 · carrocerías claras, cascos y prensa)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-wordmark-emerald", src: "muntrume-racing-wordmark-emerald.svg", keepPublicPng: "muntrume-racing-wordmark-emerald.png", pngW: 2400, pngH: 384, badge: "SVG + PNG 2400", desc: "Wordmark compacto MUNTRUME esmeralda (#10B981 · espejos, alerón y detalles)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "emerald", slug: "muntrume-wordmark-outline", src: "muntrume-racing-wordmark-outline.svg", keepPublicPng: "muntrume-racing-wordmark-outline.png", pngW: 2400, pngH: 384, uv2048: true, badge: "Outline · SVG + PNG + UV", desc: "Wordmark MUNTRUME blanco con trazo #090D12 para fondos verdes #10B981 o bicolor." },

    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-domain-dark", src: "muntrume-domain-dark.svg", keepPublicPng: "muntrume-domain-dark.png", pngW: 2400, pngH: 480, badge: "Dominio · SVG + PNG", desc: "Dominio oficial muntru.me oscuro (#FFFFFF + .me #10B981 · paragolpes, alerón y stream)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "light", slug: "muntrume-domain-light", src: "muntrume-domain-light.svg", keepPublicPng: "muntrume-domain-light.png", pngW: 2400, pngH: 480, badge: "Dominio · SVG + PNG", desc: "Dominio oficial muntru.me claro (#090D12 + .me #059669 · carrocería blanca y prensa)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "dark", slug: "muntrume-domain-emerald", src: "muntrume-domain-emerald.svg", keepPublicPng: "muntrume-domain-emerald.png", pngW: 2400, pngH: 480, badge: "Dominio · SVG + PNG", desc: "Dominio oficial muntru.me en esmeralda #10B981 (faldones y detalles sobre carbono)." },
    { category: "03-wordmark-y-dominio", line: "vectorial", surface: "emerald", slug: "muntrume-domain-outline", src: "muntrume-domain-outline.svg", keepPublicPng: "muntrume-domain-outline.png", pngW: 2400, pngH: 480, uv2048: true, badge: "Outline · SVG + PNG + UV", desc: "Dominio muntru.me blanco con contorno #090D12 para fondos verdes #10B981 o mixtos." },

    // 04 · Monograma MTM (6 — todos con SVG + PNG 512, 1024 y 2048 px)
    { category: "04-monograma-mtm", line: "vectorial", surface: "dark", slug: "muntrume-monogram-mtm-dark", src: "muntrume-monogram-mtm.svg", pngW: 2048, pngH: 2048, multiSizes: [512, 1024, 2048], savePublicSizes: true, uv2048: true, badge: "SVG + 512/1024/2048", desc: "Monograma MTM en pastilla oscura #090D12 (HUD, avatares, capó y app de escritorio)." },
    { category: "04-monograma-mtm", line: "vectorial", surface: "light", slug: "muntrume-monogram-mtm-light", src: "muntrume-monogram-mtm-light.svg", pngW: 2048, pngH: 2048, multiSizes: [512, 1024, 2048], savePublicSizes: true, badge: "SVG + 512/1024/2048", desc: "Monograma MTM en pastilla blanca #FFFFFF (rescatado de git · prensa y fichas claras)." },
    { category: "04-monograma-mtm", line: "vectorial", surface: "dark", slug: "muntrume-monogram-mtm-emerald", src: "muntrume-monogram-mtm-emerald.svg", pngW: 2048, pngH: 2048, multiSizes: [512, 1024, 2048], savePublicSizes: true, badge: "SVG + 512/1024/2048", desc: "Monograma MTM transparente en verde esmeralda #10B981 (acentos sobre carbono)." },
    { category: "04-monograma-mtm", line: "vectorial", surface: "dark", slug: "muntrume-monogram-mtm-mono-white", src: "muntrume-mono-white.svg", pngW: 2048, pngH: 2048, multiSizes: [512, 1024, 2048], savePublicSizes: true, badge: "SVG + 512/1024/2048", desc: "Monograma MTM monocromo 100% blanco transparente (cristales, fibra y bordado)." },
    { category: "04-monograma-mtm", line: "vectorial", surface: "light", slug: "muntrume-monogram-mtm-mono-black", src: "muntrume-mono-black.svg", pngW: 2048, pngH: 2048, multiSizes: [512, 1024, 2048], savePublicSizes: true, badge: "SVG + 512/1024/2048", desc: "Monograma MTM monocromo 100% negro transparente (rescatado de git · carrocería clara)." },
    { category: "04-monograma-mtm", line: "vectorial", surface: "emerald", slug: "muntrume-monogram-mtm-outline", src: "muntrume-monogram-mtm-outline.svg", pngW: 2048, pngH: 2048, multiSizes: [512, 1024, 2048], savePublicSizes: true, uv2048: true, badge: "Outline · 512/1024/2048", desc: "Monograma MTM blanco con trazo #090D12 para fondos verdes #10B981 o mixtos." },

    // 05 · Liveries GT3, Visor, Endplates y Placas Dorsales (12)
    { category: "05-liveries-y-placas", line: "liveries", surface: "dark", slug: "muntrume-vertical-dark", synth: "muntrume-vertical-dark", keepPublicPng: "muntrume-vertical-dark.png", pngW: 2400, pngH: 1440, badge: "SVG + PNG 2400", desc: "Lockup vertical Escudo + MUNTRUME MOTORSPORT (capó oscuro, techo, mono y cartelería)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "light", slug: "muntrume-vertical-light", synth: "muntrume-vertical-light", keepPublicPng: "muntrume-vertical-light.png", pngW: 2400, pngH: 1440, badge: "SVG + PNG 2400", desc: "Lockup vertical Escudo + MUNTRUME MOTORSPORT (capó blanco, prensa y dosieres)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "dark", slug: "muntrume-horizontal-dark", synth: "muntrume-horizontal-dark", keepPublicPng: "muntrume-horizontal-dark.png", pngW: 2400, pngH: 585, badge: "SVG + PNG 2400", desc: "Lockup horizontal Escudo + MUNTRUME MOTORSPORT (cabecera web, stream y muro de boxes)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "light", slug: "muntrume-horizontal-light", synth: "muntrume-horizontal-light", keepPublicPng: "muntrume-horizontal-light.png", pngW: 2400, pngH: 585, badge: "SVG + PNG 2400", desc: "Lockup horizontal Escudo + MUNTRUME MOTORSPORT (prensa, firmas y patrocinadores)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "dark", slug: "muntrume-visor-dark", src: "muntrume-visor-strip-dark.svg", pngW: 2560, pngH: 400, badge: "SVG + PNG 2560", desc: "Banda parabrisas / alerón trasero (blanco + esmeralda · cristal tintado y carbono)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "light", slug: "muntrume-visor-light", src: "muntrume-visor-strip-light.svg", pngW: 2560, pngH: 400, badge: "SVG + PNG 2560", desc: "Banda parabrisas / alerón trasero (negro + esmeralda · alerón blanco)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "dark", slug: "muntrume-visor-mono-white", src: "muntrume-visor-strip-mono-white.svg", pngW: 2560, pngH: 400, badge: "SVG + PNG 2560", desc: "Banda parabrisas / alerón monocromo blanco 100% #FFFFFF." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "emerald", slug: "muntrume-visor-outline", src: "muntrume-visor-strip-outline.svg", pngW: 2560, pngH: 400, badge: "Outline · SVG + PNG", desc: "Banda parabrisas / alerón con contorno #090D12 para alerones verdes o mixtos." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "dark", slug: "muntrume-endplate-dark", src: "muntrume-endplate-vertical-dark.svg", pngW: 880, pngH: 2400, badge: "SVG + PNG 2400", desc: "Emblema vertical endplate / pilar B (Escudo Oficial + MUNTRUME vertical · oscuro)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "light", slug: "muntrume-endplate-light", src: "muntrume-endplate-vertical-light.svg", pngW: 880, pngH: 2400, badge: "SVG + PNG 2400", desc: "Emblema vertical endplate / pilar B (Escudo Oficial + MUNTRUME vertical · claro)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "light", slug: "muntrume-numberplate-light", src: "muntrume-numberplate-light.svg", pngW: 2400, pngH: 1760, multiSizes: [512, 1024, 2048], savePublicSizes: true, uv2048: true, badge: "SVG + 512/1024/2048 + UV", desc: "Placa oficial de dorsal GT3 blanca reglamentaria (puertas/capó · interior vacío)." },
    { category: "05-liveries-y-placas", line: "liveries", surface: "dark", slug: "muntrume-numberplate-dark", src: "muntrume-numberplate-dark.svg", pngW: 2400, pngH: 1760, multiSizes: [512, 1024, 2048], savePublicSizes: true, uv2048: true, badge: "SVG + 512/1024/2048 + UV", desc: "Placa oficial de dorsal GT3 stealth oscura (liveries oscuras · interior vacío)." }
  ];

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();

  const masterFiles = new Map();
  const lineFiles = {
    clasica: new Map(),
    vectorial: new Map(),
    liveries: new Map()
  };
  const lineEntries = {
    clasica: [],
    vectorial: [],
    liveries: []
  };
  const allEntries = [];
  const uvEntries = [];
  const previewDataMap = new Map();

  for (const item of CATALOG) {
    const svgStr = item.synth
      ? synthesizedSvgs[item.synth]
      : fs.readFileSync(path.join(BRAND_DIR, item.src), "utf8");
    const svgBuf = Buffer.from(svgStr, "utf8");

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
    masterFiles.set(pngRel, pngBuf);
    masterFiles.set(svgRel, svgBuf);
    lineFiles[item.line].set(pngRel, pngBuf);
    lineFiles[item.line].set(svgRel, svgBuf);

    if (item.keepPublicPng) {
      fs.writeFileSync(path.join(BRAND_DIR, item.keepPublicPng), pngBuf);
    }

    const sizeFiles = {};
    if (item.multiSizes && item.multiSizes.length) {
      const paletteMode = Boolean(item.rasterPng || item.synth);
      const szMap = await buildSquarePngSizes(pngBuf, item.multiSizes, paletteMode);
      for (const sz of item.multiSizes) {
        const szRel = `${item.category}/png-sizes/${item.slug}-${sz}.png`;
        masterFiles.set(szRel, szMap[sz]);
        lineFiles[item.line].set(szRel, szMap[sz]);
        sizeFiles[String(sz)] = szRel;
        if (item.savePublicSizes) {
          fs.writeFileSync(path.join(SIZES_DIR, `${item.slug}-${sz}.png`), szMap[sz]);
        }
      }
    }

    if (item.uv2048) {
      const { uvPngBuf, uvTgaBuf } = await buildUv2048Pair(pngBuf, item.slug);
      const uvPngRel = `uv-2048/png/${item.slug}-uv-2048.png`;
      const uvTgaRel = `uv-2048/tga/${item.slug}-uv-2048.tga`;
      masterFiles.set(uvPngRel, uvPngBuf);
      masterFiles.set(uvTgaRel, uvTgaBuf);
      lineFiles.liveries.set(uvPngRel, uvPngBuf);
      lineFiles.liveries.set(uvTgaRel, uvTgaBuf);
      uvEntries.push({
        slug: item.slug,
        width: 2048,
        height: 2048,
        png: uvPngRel,
        tga: uvTgaRel,
        pngBytes: uvPngBuf.length,
        tgaBytes: uvTgaBuf.length,
        desc: item.desc
      });
    }

    const thumbBuf = await sharp(pngBuf)
      .resize(360, 140, { fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    previewDataMap.set(item.slug, `data:image/png;base64,${thumbBuf.toString("base64")}`);

    const entry = {
      category: item.category,
      line: item.line,
      slug: item.slug,
      surface: item.surface,
      badge: item.badge,
      pngW: item.pngW,
      pngH: item.pngH,
      files: {
        png: pngRel,
        svg: svgRel,
        ...(Object.keys(sizeFiles).length ? { sizes: sizeFiles } : {})
      },
      desc: item.desc
    };
    allEntries.push(entry);
    lineEntries[item.line].push(entry);
    console.log(`[ok] ${item.category}/${item.slug}: PNG=${(pngBuf.length / 1024).toFixed(1)}KB SVG=${(svgBuf.length / 1024).toFixed(1)}KB${item.uv2048 ? " +UV2048(PNG+TGA)" : ""}`);
  }

  // Add raw archival originals to Clasica & Master ZIPs (original 432x577 logo.png, archival heraldic jpg, icon-512, favicon.svg, classic neon racing SVGs)
  const archivalExtras = [
    ["02-archivo-clasico/original/logo-clasico-432x577.png", fs.readFileSync(path.join(IMG_DIR, "logo.png"))],
    ["02-archivo-clasico/original/muntrume-escudo-heraldico-original.jpg", fs.readFileSync(path.join(BRAND_DIR, "muntrume-escudo-heraldico.jpg"))],
    ["02-archivo-clasico/original/muntrume-icon-app-512.png", fs.readFileSync(path.join(IMG_DIR, "icon-512.png"))],
    ["02-archivo-clasico/original/muntrume-favicon.svg", fs.readFileSync(path.join(ROOT, "public", "favicon.svg"))],
    ["02-archivo-clasico/original/muntrume-racing-full-classic-dark.svg", fs.readFileSync(path.join(BRAND_DIR, "muntrume-racing-full-classic-dark.svg"))],
    ["02-archivo-clasico/original/muntrume-racing-full-classic-light.svg", fs.readFileSync(path.join(BRAND_DIR, "muntrume-racing-full-classic-light.svg"))]
  ];
  for (const [rel, buf] of archivalExtras) {
    masterFiles.set(rel, buf);
    lineFiles.clasica.set(rel, buf);
  }

  // Render full visual contact sheet
  await page.setViewportSize({ width: 1840, height: 1200 });
  await page.setContent(buildContactSheetHtml(allEntries, previewDataMap), { waitUntil: "load" });
  const rawSheet = await page.screenshot({ type: "png", fullPage: true });
  const sheetBuf = await sharp(rawSheet).png({ compressionLevel: 9, palette: true, colors: 256 }).toBuffer();
  await browser.close();

  masterFiles.set("00-BRAND-INDEX-PREVIEW.png", sheetBuf);
  fs.writeFileSync(path.join(BRAND_DIR, "00-BRAND-INDEX-PREVIEW.png"), sheetBuf);
  console.log(`[sheet] 00-BRAND-INDEX-PREVIEW.png: ${(sheetBuf.length / 1024).toFixed(1)}KB`);

  // Write the 3 clean line ZIPs + Master ZIP (root + public)
  const classicZip = await writeZipPack(ZIP_CLASSIC_PATH, {
    title: "PACK LINEA CLASICA Y ARCHIVO HISTORICO",
    zipName: "muntrume-pack-clasico.zip",
    lineId: "clasica",
    lineDesc: "Escudo Heraldico Oficial (color, monocromos, esmeralda, avatares) y archivo historico rescatado: Logo Clasico Principal, escudo vectorial previo, wordmarks clasicos y sello 60Hz.",
    fileMap: lineFiles.clasica,
    entries: lineEntries.clasica,
    uvEntries: []
  });

  const vectorZip = await writeZipPack(ZIP_VECTOR_PATH, {
    title: "PACK LINEA VECTORIAL, WORDMARKS, MUNTRU.ME Y MTM",
    zipName: "muntrume-pack-vectorial.zip",
    lineId: "vectorial",
    lineDesc: "Lockups MUNTRUME MOTORSPORT, wordmark MUNTRUME, dominio muntru.me (dark, light, emerald y outline para fondos verdes) y Monograma MTM en SVG + PNG transparentes 512/1024/2048 px.",
    fileMap: lineFiles.vectorial,
    entries: lineEntries.vectorial,
    uvEntries: []
  });

  const liveriesZip = await writeZipPack(ZIP_LIVERIES_PATH, {
    title: "PACK LINEA LIVERIES, PLACAS Y UV 2048x2048",
    zipName: "muntrume-pack-liveries-uv.zip",
    lineId: "liveries-uv",
    lineDesc: "Lockups vertical/horizontal, bandas parabrisas/aleron, endplates, placas dorsales GT3 (SVG + 512/1024/2048 px) y 12 decals cuadrados UV 2048x2048 sin recortes en PNG + TGA 32-bit RGBA.",
    fileMap: lineFiles.liveries,
    entries: lineEntries.liveries,
    uvEntries
  });

  const masterZip = await writeZipPack(ZIP_ROOT_PATH, {
    title: "PACK MAESTRO DE MARCA Y ARCHIVO HISTORICO",
    zipName: "muntrume-logos.zip",
    lineId: "master",
    lineDesc: "Pack maestro completo de Muntrume Motorsport: Linea Clasica e Historica + Linea Vectorial (MUNTRUME, muntru.me, MTM 512/1024/2048) + Linea Liveries/UV (2048x2048 PNG + TGA 32-bit RGBA).",
    fileMap: masterFiles,
    entries: allEntries,
    uvEntries
  });
  fs.writeFileSync(ZIP_PUBLIC_PATH, masterZip.zipBuf);

  // Generate public/assets/brand/manifest.json & public/assets/brand/SHA256SUMS.txt
  const publicTrackedFiles = [];
  function walkBrand(dir, relBase = "") {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === "logos" || ent.name === "SHA256SUMS.txt" || ent.name === "manifest.json") continue;
      const abs = path.join(dir, ent.name);
      const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walkBrand(abs, rel);
      else {
        const buf = fs.readFileSync(abs);
        publicTrackedFiles.push({ rel, bytes: buf.length, sha256: sha256(buf) });
      }
    }
  }
  walkBrand(BRAND_DIR);
  publicTrackedFiles.sort((a, b) => a.rel.localeCompare(b.rel));

  const publicManifest = {
    brand: "Muntrume Motorsport",
    shortName: "MMT",
    revision: "2027.3",
    website: "https://muntru.me/paddock/marca/",
    contact: "info@muntru.me",
    liveryhausNote: "Exclusively Muntrume Motorsport team assets. Third-party and Liveryhaus logos are excluded.",
    palette: BRAND_PALETTE,
    categories: CATEGORIES,
    packs: {
      master: { file: "muntrume-logos.zip", bytes: masterZip.bytes, sizeMB: +(masterZip.bytes / 1024 / 1024).toFixed(2), files: masterZip.fileCount, sha256: masterZip.hash },
      clasica: { file: "muntrume-pack-clasico.zip", bytes: classicZip.bytes, sizeMB: +(classicZip.bytes / 1024 / 1024).toFixed(2), files: classicZip.fileCount, sha256: classicZip.hash },
      vectorial: { file: "muntrume-pack-vectorial.zip", bytes: vectorZip.bytes, sizeMB: +(vectorZip.bytes / 1024 / 1024).toFixed(2), files: vectorZip.fileCount, sha256: vectorZip.hash },
      liveriesUv: { file: "muntrume-pack-liveries-uv.zip", bytes: liveriesZip.bytes, sizeMB: +(liveriesZip.bytes / 1024 / 1024).toFixed(2), files: liveriesZip.fileCount, sha256: liveriesZip.hash }
    },
    totalAssets: allEntries.length,
    totalUvDecals: uvEntries.length,
    assets: allEntries,
    uv2048: uvEntries,
    publicFiles: publicTrackedFiles
  };

  const publicManifestBuf = Buffer.from(JSON.stringify(publicManifest, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(BRAND_DIR, "manifest.json"), publicManifestBuf);

  const publicShaLines = [
    ...publicTrackedFiles.map((f) => `${f.sha256}  ${f.rel}`),
    `${sha256(publicManifestBuf)}  manifest.json`
  ].sort();
  fs.writeFileSync(path.join(BRAND_DIR, "SHA256SUMS.txt"), publicShaLines.join("\r\n") + "\r\n", "utf8");

  console.log("\n=== PACK SUMMARY ===");
  console.log(`Master ZIP   : ${ZIP_ROOT_PATH} (${(masterZip.bytes / 1024 / 1024).toFixed(2)} MB, ${masterZip.fileCount} files, sha256=${masterZip.hash.slice(0, 16)}...)`);
  console.log(`Clasica ZIP  : ${ZIP_CLASSIC_PATH} (${(classicZip.bytes / 1024 / 1024).toFixed(2)} MB, ${classicZip.fileCount} files)`);
  console.log(`Vectorial ZIP: ${ZIP_VECTOR_PATH} (${(vectorZip.bytes / 1024 / 1024).toFixed(2)} MB, ${vectorZip.fileCount} files)`);
  console.log(`Liveries ZIP : ${ZIP_LIVERIES_PATH} (${(liveriesZip.bytes / 1024 / 1024).toFixed(2)} MB, ${liveriesZip.fileCount} files, ${uvEntries.length} UV 2048 PNG+TGA verified)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
