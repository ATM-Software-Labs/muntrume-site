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

const CATEGORIES = [
  { id: "01-wordmarks-racing", title: "01 · Wordmarks Racing Oficiales", subtitle: "Identidad principal horizontal para carrocerías, laterales, banners y broadcast." },
  { id: "02-escudos-y-emblemas", title: "02 · Escudos y Emblemas", subtitle: "Escudo heráldico clásico/vectorial, escudo hexagonal GT3 y roundel Barcelona." },
  { id: "03-monogramas-e-isotipos", title: "03 · Monogramas e Isotipos", subtitle: "Iconos M-Dot, isotipo minimalista Apex MM, monograma MTM y monocromos." },
  { id: "04-lockups-y-carroceria", title: "04 · Lockups y Piezas de Carrocería", subtitle: "Lockup vertical, banda parabrisas/alerón, placa dorsal GT3, endplate vertical y banda BCN · ES." },
  { id: "05-corporativo-y-submarcas", title: "05 · Corporativo y Submarcas", subtitle: "Wordmarks corporativos, Muntrume Engineering, MMT Sync 60Hz y sellos Pass Tech." }
];

const BRAND_PALETTE = [
  { name: "Emerald Racing", hex: "#10B981", rgb: "16, 185, 129", usage: "Acento corporativo principal" },
  { name: "Emerald Print", hex: "#059669", rgb: "5, 150, 105", usage: "Acento calibrado sobre fondos claros" },
  { name: "Telemetry Cyan", hex: "#00E5FF", rgb: "0, 229, 255", usage: "Trazas de telemetría 60 Hz y visor" },
  { name: "Heraldic Gold", hex: "#EAB308", rgb: "234, 179, 8", usage: "Aspa heráldica y detalle oficial" },
  { name: "Carbon Pitch", hex: "#090D12", rgb: "9, 13, 18", usage: "Superficie oscura principal" },
  { name: "Pure White", hex: "#FFFFFF", rgb: "255, 255, 255", usage: "Superficie clara y tinta blanca" }
];

const VECTOR_ASSETS = [
  // 01 · Wordmarks Racing Oficiales (9)
  { category: "01-wordmarks-racing", surface: "light", slug: "muntrume-racing-full-light", src: "muntrume-racing-full-light.svg", pngW: 2400, pngH: 480, keepPublicPng: true, desc: "MUNTRUME MOTORSPORT Racing (negro + verde racing · fondos claros)" },
  { category: "01-wordmarks-racing", surface: "dark", slug: "muntrume-racing-full-dark", src: "muntrume-racing-full-dark.svg", pngW: 2400, pngH: 480, keepPublicPng: true, desc: "MUNTRUME MOTORSPORT Racing (blanco + verde neón · fondos oscuros)" },
  { category: "01-wordmarks-racing", surface: "dark", slug: "muntrume-racing-full-emerald-dark", src: "muntrume-racing-full-emerald-dark.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT Esmeralda Oficial (blanco + #10B981 · fondos oscuros)" },
  { category: "01-wordmarks-racing", surface: "light", slug: "muntrume-racing-full-emerald-light", src: "muntrume-racing-full-emerald-light.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT Esmeralda Oficial (negro + #059669 · fondos claros)" },
  { category: "01-wordmarks-racing", surface: "dark", slug: "muntrume-racing-full-mono-white", src: "muntrume-racing-full-mono-white.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT Monocromo Blanco (100% #FFFFFF · carbono / cristales)" },
  { category: "01-wordmarks-racing", surface: "light", slug: "muntrume-racing-full-mono-black", src: "muntrume-racing-full-mono-black.svg", pngW: 2400, pngH: 480, desc: "MUNTRUME MOTORSPORT Monocromo Negro (100% #090D12 · carrocerías claras)" },
  { category: "01-wordmarks-racing", surface: "dark", slug: "muntrume-racing-wordmark-dark", src: "muntrume-racing-wordmark-dark.svg", pngW: 2400, pngH: 384, keepPublicPng: true, desc: "MUNTRUME Wordmark Racing solo (blanco #FFFFFF · fondos oscuros)" },
  { category: "01-wordmarks-racing", surface: "light", slug: "muntrume-racing-wordmark-light", src: "muntrume-racing-wordmark-light.svg", pngW: 2400, pngH: 384, keepPublicPng: true, desc: "MUNTRUME Wordmark Racing solo (negro #090D12 · fondos claros)" },
  { category: "01-wordmarks-racing", surface: "dark", slug: "muntrume-racing-wordmark-emerald", src: "muntrume-racing-wordmark-emerald.svg", pngW: 2400, pngH: 384, desc: "MUNTRUME Wordmark Racing solo (esmeralda #10B981 · acentos / alerones)" },

  // 02 · Escudos y Emblemas (6 vectoriales + 1 clásico = 7)
  { category: "02-escudos-y-emblemas", surface: "dark", slug: "muntrume-escudo-vector-dark", src: "muntrume-escudo-vector-dark.svg", pngW: 2048, pngH: 2048, desc: "Escudo Heráldico Vectorial (estrella dorada · fondos oscuros)" },
  { category: "02-escudos-y-emblemas", surface: "light", slug: "muntrume-escudo-vector-light", src: "muntrume-escudo-vector.svg", pngW: 2048, pngH: 2048, desc: "Escudo Heráldico Vectorial (trazo carbón · fondos claros)" },
  { category: "02-escudos-y-emblemas", surface: "dark", slug: "muntrume-shield-hex-dark", src: "muntrume-shield-hex-dark.svg", pngW: 2048, pngH: 2048, desc: "Escudo Hexagonal Motorsport (fondo oscuro · morro GT3 / pecho / perfil)" },
  { category: "02-escudos-y-emblemas", surface: "light", slug: "muntrume-shield-hex-light", src: "muntrume-shield-hex-light.svg", pngW: 2048, pngH: 2048, desc: "Escudo Hexagonal Motorsport (fondo claro · prensa / carrocería blanca)" },
  { category: "02-escudos-y-emblemas", surface: "dark", slug: "muntrume-roundel-endurance-dark", src: "muntrume-roundel-endurance-dark.svg", pngW: 2048, pngH: 2048, desc: "Sello Circular Roundel Barcelona · SimRacing (fondo oscuro · cascos / parches)" },
  { category: "02-escudos-y-emblemas", surface: "light", slug: "muntrume-roundel-endurance-light", src: "muntrume-roundel-endurance-light.svg", pngW: 2048, pngH: 2048, desc: "Sello Circular Roundel Barcelona · SimRacing (fondo claro · acreditaciones)" },

  // 03 · Monogramas e Isotipos (10)
  { category: "03-monogramas-e-isotipos", surface: "dark", slug: "muntrume-icon-mdot-dark", src: "muntrume-icon-mdot-dark.svg", pngW: 2048, pngH: 2048, desc: "Icono Oficial M-Dot en pastilla oscura (#090D0C + #00F2A1)" },
  { category: "03-monogramas-e-isotipos", surface: "light", slug: "muntrume-icon-mdot-light", src: "muntrume-icon-mdot-light.svg", pngW: 2048, pngH: 2048, desc: "Icono Oficial M-Dot en pastilla clara (#FFFFFF + #090D12 + #059669)" },
  { category: "03-monogramas-e-isotipos", surface: "dark", slug: "muntrume-icon-mdot-mark-dark", src: "muntrume-icon-mdot-mark-dark.svg", pngW: 2048, pngH: 2048, desc: "Símbolo M-Dot sin caja (blanco + punto esmeralda · fondos oscuros)" },
  { category: "03-monogramas-e-isotipos", surface: "light", slug: "muntrume-icon-mdot-mark-light", src: "muntrume-icon-mdot-mark-light.svg", pngW: 2048, pngH: 2048, desc: "Símbolo M-Dot sin caja (negro + punto esmeralda · fondos claros)" },
  { category: "03-monogramas-e-isotipos", surface: "dark", slug: "muntrume-apex-minimal-dark", src: "muntrume-apex-minimal-dark.svg", pngW: 2048, pngH: 2048, desc: "Isotipo Minimalista Apex MM sin caja (blanco + esmeralda · fondos oscuros)" },
  { category: "03-monogramas-e-isotipos", surface: "light", slug: "muntrume-apex-minimal-light", src: "muntrume-apex-minimal-light.svg", pngW: 2048, pngH: 2048, desc: "Isotipo Minimalista Apex MM sin caja (carbón + esmeralda · fondos claros)" },
  { category: "03-monogramas-e-isotipos", surface: "dark", slug: "muntrume-monogram-mtm-dark", src: "muntrume-monogram-mtm.svg", pngW: 2048, pngH: 2048, desc: "Monograma Técnico MTM (pastilla oscura)" },
  { category: "03-monogramas-e-isotipos", surface: "light", slug: "muntrume-monogram-mtm-light", src: "muntrume-monogram-mtm-light.svg", pngW: 2048, pngH: 2048, desc: "Monograma Técnico MTM (pastilla clara)" },
  { category: "03-monogramas-e-isotipos", surface: "dark", slug: "muntrume-mono-white", src: "muntrume-mono-white.svg", pngW: 2048, pngH: 2048, desc: "Emblema MTM Monocromo Blanco (100% transparente)" },
  { category: "03-monogramas-e-isotipos", surface: "light", slug: "muntrume-mono-black", src: "muntrume-mono-black.svg", pngW: 2048, pngH: 2048, desc: "Emblema MTM Monocromo Negro (100% transparente)" },

  // 04 · Lockups y Piezas de Carrocería (10)
  { category: "04-lockups-y-carroceria", surface: "dark", slug: "muntrume-stacked-dark", src: "muntrume-stacked-dark.svg", pngW: 2400, pngH: 1440, desc: "Lockup Vertical Oficial (Escudo + Wordmark Racing · fondos oscuros)" },
  { category: "04-lockups-y-carroceria", surface: "light", slug: "muntrume-stacked-light", src: "muntrume-stacked-light.svg", pngW: 2400, pngH: 1440, desc: "Lockup Vertical Oficial (Escudo + Wordmark Racing · fondos claros)" },
  { category: "04-lockups-y-carroceria", surface: "dark", slug: "muntrume-visor-strip-dark", src: "muntrume-visor-strip-dark.svg", pngW: 2560, pngH: 400, desc: "Banda Parabrisas / Alerón Trasero (cristal tintado y fondos oscuros)" },
  { category: "04-lockups-y-carroceria", surface: "light", slug: "muntrume-visor-strip-light", src: "muntrume-visor-strip-light.svg", pngW: 2560, pngH: 400, desc: "Banda Parabrisas / Alerón Trasero (carrocerías claras)" },
  { category: "04-lockups-y-carroceria", surface: "dark", slug: "muntrume-numberplate-dark", src: "muntrume-numberplate-dark.svg", pngW: 2400, pngH: 1760, desc: "Placa / Marco Oficial de Dorsal GT3 (versión stealth oscura lista para número)" },
  { category: "04-lockups-y-carroceria", surface: "light", slug: "muntrume-numberplate-light", src: "muntrume-numberplate-light.svg", pngW: 2400, pngH: 1760, desc: "Placa / Marco Oficial de Dorsal GT3 (versión blanca reglamentaria)" },
  { category: "04-lockups-y-carroceria", surface: "dark", slug: "muntrume-endplate-vertical-dark", src: "muntrume-endplate-vertical-dark.svg", pngW: 880, pngH: 2400, desc: "Emblema Vertical Endplate / Pilar B (alerones traseros oscuros)" },
  { category: "04-lockups-y-carroceria", surface: "light", slug: "muntrume-endplate-vertical-light", src: "muntrume-endplate-vertical-light.svg", pngW: 880, pngH: 2400, desc: "Emblema Vertical Endplate / Pilar B (alerones traseros claros)" },
  { category: "04-lockups-y-carroceria", surface: "dark", slug: "muntrume-origin-strip-dark", src: "muntrume-origin-strip-dark.svg", pngW: 2400, pngH: 379, desc: "Banda Piloto / Techo BCN · ES (fondos oscuros y arcos de techo)" },
  { category: "04-lockups-y-carroceria", surface: "light", slug: "muntrume-origin-strip-light", src: "muntrume-origin-strip-light.svg", pngW: 2400, pngH: 379, desc: "Banda Piloto / Techo BCN · ES (carrocerías claras y cascos)" },

  // 05 · Corporativo y Submarcas (8)
  { category: "05-corporativo-y-submarcas", surface: "dark", slug: "muntrume-wordmark-dark", src: "muntrume-wordmark-dark.svg", pngW: 2400, pngH: 600, desc: "Wordmark Corporativo Horizontal Dark (badge MTM + MUNTRUME MOTORSPORT)" },
  { category: "05-corporativo-y-submarcas", surface: "light", slug: "muntrume-wordmark-light", src: "muntrume-wordmark-light.svg", pngW: 2400, pngH: 600, desc: "Wordmark Corporativo Horizontal Light (badge MTM + MUNTRUME MOTORSPORT)" },
  { category: "05-corporativo-y-submarcas", surface: "dark", slug: "muntrume-engineering-lockup-dark", src: "muntrume-engineering-lockup-dark.svg", pngW: 2400, pngH: 537, desc: "Lockup División Muntrume Engineering · Telemetry 60Hz (fondos oscuros)" },
  { category: "05-corporativo-y-submarcas", surface: "light", slug: "muntrume-engineering-lockup-light", src: "muntrume-engineering-lockup-light.svg", pngW: 2400, pngH: 537, desc: "Lockup División Muntrume Engineering · Telemetry 60Hz (fondos claros)" },
  { category: "05-corporativo-y-submarcas", surface: "dark", slug: "muntrume-sync-badge-dark", src: "muntrume-sync-badge-dark.svg", pngW: 2400, pngH: 638, desc: "Logo Producto MMT Sync 60Hz Telemetry & Overlays (fondos oscuros)" },
  { category: "05-corporativo-y-submarcas", surface: "light", slug: "muntrume-sync-badge-light", src: "muntrume-sync-badge-light.svg", pngW: 2400, pngH: 638, desc: "Logo Producto MMT Sync 60Hz Telemetry & Overlays (fondos claros)" },
  { category: "05-corporativo-y-submarcas", surface: "dark", slug: "muntrume-telemetry-badge-dark", src: "muntrume-telemetry-badge.svg", pngW: 2048, pngH: 2048, desc: "Sello Circular MTM 60Hz Pass Tech (fondo oscuro)" },
  { category: "05-corporativo-y-submarcas", surface: "light", slug: "muntrume-telemetry-badge-light", src: "muntrume-telemetry-badge-light.svg", pngW: 2048, pngH: 2048, desc: "Sello Circular MTM 60Hz Pass Tech (fondo claro)" }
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
    "==============================================================================",
    "MUNTRUME MOTORSPORT — OFFICIAL BRAND & LIVERY ASSET KIT (muntrume-logos.zip)",
    "==============================================================================",
    "",
    "Web oficial / Brand Kit : https://muntru.me/paddock/marca/",
    "Skins Studio 2D/3D      : https://skins.muntru.me/",
    "Contacto oficial        : info@muntru.me",
    "Ubicacion               : Sant Andreu, Barcelona, Catalunya, Espana",
    "",
    "1. CONTENIDO Y ESTRUCTURA DEL PAQUETE",
    "------------------------------------------------------------------------------",
    `Este paquete incluye exclusivamente los ${entries.length} logotipos oficiales de Muntrume`,
    "Motorsport organizados en 5 carpetas por categoria, en dos formatos listos",
    "para produccion digital, liveries (iRacing / Trading Paints) y broadcast:",
    "",
    "  00-BRAND-INDEX-PREVIEW.png  Hoja de contacto visual con todos los logos",
    "  manifest.json               Catalogo estructurado (rutas, tamanos, paleta)",
    "  README.txt                  Esta guia oficial de uso y referencia",
    "  01-wordmarks-racing/        svg/ + png/ (2400 px ancho, fondo transparente)",
    "  02-escudos-y-emblemas/      svg/ + png/ (1024-2048 px, fondo transparente)",
    "  03-monogramas-e-isotipos/   svg/ + png/ (2048x2048 px, fondo transparente)",
    "  04-lockups-y-carroceria/    svg/ + png/ (hasta 2560 px, fondo transparente)",
    "  05-corporativo-y-submarcas/ svg/ + png/ (hasta 2400 px, fondo transparente)",
    "",
    "  * Sin archivos PDF innecesarios: exclusivamente SVG vectorial escalable",
    "    y PNG transparente de alta resolucion sin sombras extra ni recortes.",
    "",
    "2. NOTA SOBRE LOGOS DE LIVERYHAUS",
    "------------------------------------------------------------------------------",
    "Los logotipos de Liveryhaus NO estan incluidos ni han sido regenerados ni",
    "modificados en este paquete. Los logotipos de Liveryhaus se utilizan tal cual",
    "desde su paquete ZIP oficial de Liveryhaus.",
    "",
    "3. PALETA CROMATICA OFICIAL",
    "------------------------------------------------------------------------------",
  ];
  for (const c of BRAND_PALETTE) {
    lines.push(`  - ${c.name.padEnd(16)} ${c.hex}   RGB(${c.rgb.padEnd(13)})  ${c.usage}`);
  }
  lines.push("");
  lines.push("4. GUIA RAPIDA DE SUPERFICIE Y NORMAS DE USO");
  lines.push("------------------------------------------------------------------------------");
  lines.push("  - *-dark       : Para fondos oscuros, negro carbon (#090D12) y fibra de carbono.");
  lines.push("  - *-light      : Para fondos blancos (#FFFFFF), carrocerias claras y prensa.");
  lines.push("  - *-mono-white : Monocromo 100% blanco (#FFFFFF) para cristales y fondos oscuros.");
  lines.push("  - *-mono-black : Monocromo 100% negro (#090D12) para vinilo de corte / 1 tinta.");
  lines.push("  - Zona libre   : Mantener un margen de seguridad minimo del 15% alrededor.");
  lines.push("  - Integridad   : No estirar, rotar desproporcionadamente ni alterar los colores.");
  lines.push("");
  lines.push(`5. INVENTARIO COMPLETO (${entries.length} logotipos · ${entries.length * 2} archivos PNG/SVG)`);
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
  lines.push("Propiedad intelectual de Muntrume Motorsport (MMT). Uso autorizado en liveries");
  lines.push("oficiales del equipo, retransmisiones, prensa y colaboraciones acreditadas.");
  lines.push("");
  return lines.join("\r\n");
}

function buildContactSheetHtml(entries, previewDataMap) {
  const sectionsHtml = CATEGORIES.map((cat) => {
    const items = entries.filter((e) => e.category === cat.id);
    const cards = items
      .map((item) => {
        const bg = item.surface === "light" ? "#FFFFFF" : "#090D12";
        const border = item.surface === "light" ? "#E2E8F0" : "#1E293B";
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
        <div class="cat-path">${cat.id}/</div>
        <h2>${cat.title}</h2>
        <span>${items.length} logos</span>
      </div>
      <div class="grid">${cards}</div>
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
    width: 1800px;
    background: #070A0E;
    color: #F8FAFC;
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
    padding: 48px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    padding-bottom: 24px;
    border-bottom: 1px solid #1E293B;
    margin-bottom: 28px;
  }
  .kicker {
    font-family: Consolas, ui-monospace, monospace;
    font-size: 13px;
    letter-spacing: 2.5px;
    text-transform: uppercase;
    color: #10B981;
    font-weight: 700;
    margin-bottom: 8px;
  }
  h1 {
    font-size: 38px;
    font-weight: 800;
    letter-spacing: -0.5px;
    color: #FFFFFF;
  }
  .sub {
    font-size: 14px;
    color: #94A3B8;
    margin-top: 6px;
  }
  .stats {
    text-align: right;
    font-family: Consolas, ui-monospace, monospace;
    font-size: 13px;
    color: #94A3B8;
    line-height: 1.7;
  }
  .stats strong { color: #FFFFFF; }
  .palette {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 12px;
    margin-bottom: 34px;
  }
  .pal-item {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #0D1219;
    border: 1px solid #1E293B;
    border-radius: 10px;
    padding: 10px 12px;
  }
  .pal-item .dot {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    border: 1px solid rgba(255,255,255,0.2);
    flex-shrink: 0;
  }
  .pal-item strong { display: block; font-size: 12px; color: #F8FAFC; }
  .pal-item span { font-family: Consolas, ui-monospace, monospace; font-size: 11px; color: #10B981; }
  .cat { margin-bottom: 32px; }
  .cat-hdr {
    display: flex;
    align-items: baseline;
    gap: 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid #1E293B;
    margin-bottom: 16px;
  }
  .cat-path {
    font-family: Consolas, ui-monospace, monospace;
    font-size: 12px;
    color: #10B981;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.35);
    padding: 3px 8px;
    border-radius: 6px;
    font-weight: 700;
  }
  .cat-hdr h2 { font-size: 19px; font-weight: 700; color: #F8FAFC; }
  .cat-hdr span {
    margin-left: auto;
    font-family: Consolas, ui-monospace, monospace;
    font-size: 12px;
    color: #94A3B8;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 14px;
  }
  .card {
    background: #0D1219;
    border: 1px solid #1E293B;
    border-radius: 12px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .swatch {
    height: 104px;
    border-radius: 8px;
    border: 1px solid #1E293B;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 12px;
    overflow: hidden;
  }
  .swatch img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
  .slug {
    font-family: Consolas, ui-monospace, monospace;
    font-size: 11px;
    font-weight: 700;
    color: #E2E8F0;
    word-break: break-all;
  }
  .dims {
    font-family: Consolas, ui-monospace, monospace;
    font-size: 10px;
    color: #64748B;
    margin-top: 2px;
  }
  .footer {
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px solid #1E293B;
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
      <div class="kicker">MUNTRUME MOTORSPORT · OFFICIAL BRAND &amp; LIVERY ASSET KIT</div>
      <h1>Catálogo Oficial de Logotipos (PNG HD + SVG)</h1>
      <div class="sub">Paquete exclusivo de Muntrume Motorsport · Organizado por carpetas 01–05 · Variantes claras, oscuras y monocromas limpias.</div>
    </div>
    <div class="stats">
      <div><strong>${entries.length}</strong> logotipos · <strong>${entries.length * 2}</strong> archivos (PNG + SVG)</div>
      <div>muntru.me/paddock/marca/ · info@muntru.me</div>
      <div>Liveryhaus: sin modificar (paquete oficial aparte)</div>
    </div>
  </header>
  <div class="palette">${paletteSwatches}</div>
  ${sectionsHtml}
  <footer class="footer">
    <span>MUNTRUME MOTORSPORT · SANT ANDREU, BARCELONA</span>
    <span>FORMATS: HIGH-RES TRANSPARENT PNG + CLEAN SCALABLE SVG · NO EXTRA SHADOWS OR CLIPPING</span>
  </footer>
</body>
</html>`;
}

async function buildClassicCrest() {
  const srcLogo = path.join(IMG_DIR, "logo.png");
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

  console.log(`[classic] trimmed=${meta.width}x${meta.height} -> ${targetSize}x${targetSize} PNG=${pngBuf.length}B`);
  return {
    category: "02-escudos-y-emblemas",
    surface: "light",
    slug: "muntrume-escudo-clasico",
    pngW: targetSize,
    pngH: targetSize,
    desc: "Escudo Heráldico Clásico Oficial (versión transparente alta resolución centrada sin recortes)",
    pngBuf,
    svgStr
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ deviceScaleFactor: 1 });
  const page = await context.newPage();

  const zip = new JSZip();
  const manifestEntries = [];
  const previewDataMap = new Map();

  for (const item of VECTOR_ASSETS) {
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
      fs.writeFileSync(path.join(BRAND_DIR, `${item.slug}.png`), pngBuf);
    }

    // Compact thumbnail for contact sheet
    const thumbBuf = await sharp(pngBuf)
      .resize(280, 140, { fit: "inside", withoutEnlargement: true })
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

  // Classic transparent heraldic crest -> placed in 02-escudos-y-emblemas/
  const classic = await buildClassicCrest();
  const classicPngRel = `${classic.category}/png/${classic.slug}.png`;
  const classicSvgRel = `${classic.category}/svg/${classic.slug}.svg`;
  zip.file(classicPngRel, classic.pngBuf);
  zip.file(classicSvgRel, classic.svgStr);
  const classicThumb = await sharp(classic.pngBuf).resize(140, 140, { fit: "inside" }).png({ compressionLevel: 9 }).toBuffer();
  previewDataMap.set(classic.slug, `data:image/png;base64,${classicThumb.toString("base64")}`);
  manifestEntries.push({
    category: classic.category,
    slug: classic.slug,
    surface: classic.surface,
    pngW: classic.pngW,
    pngH: classic.pngH,
    files: { png: classicPngRel, svg: classicSvgRel },
    desc: classic.desc
  });

  // Render high-craft visual contact sheet (00-BRAND-INDEX-PREVIEW.png)
  await page.setViewportSize({ width: 1800, height: 1200 });
  await page.setContent(buildContactSheetHtml(manifestEntries, previewDataMap), { waitUntil: "load" });
  const rawSheet = await page.screenshot({ type: "png", fullPage: true });
  const sheetBuf = await sharp(rawSheet).png({ compressionLevel: 9, palette: true, colors: 256 }).toBuffer();
  zip.file("00-BRAND-INDEX-PREVIEW.png", sheetBuf);
  console.log(`[sheet] 00-BRAND-INDEX-PREVIEW.png: ${(sheetBuf.length / 1024).toFixed(1)}KB`);

  await browser.close();

  // Structured manifest.json (no local paths)
  const manifestJson = {
    brand: "Muntrume Motorsport",
    shortName: "MMT",
    website: "https://muntru.me/paddock/marca/",
    contact: "info@muntru.me",
    formats: ["png", "svg"],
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
