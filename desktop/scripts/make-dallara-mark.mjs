// Generates the compact Dallara "d" mark (first glyph of the wordmark) from the Wikimedia wordmark.
//   node desktop/scripts/make-dallara-mark.mjs        -> rewrites BRAND_LOGO_ASSETS["logo-dallara"] + logo-dallara-mark.svg
//   node desktop/scripts/make-dallara-mark.mjs --check -> exits 1 if the committed asset is not the compact mark
import fs from "node:fs";

const SRC_SVG = "public/assets/brand/logos/logo-dallara.svg";
const OUT_SVG = "public/assets/brand/logos/logo-dallara-mark.svg";
const ASSETS_TS = "desktop/src/cars/brand-logo-assets.ts";
const TX = -0.4838127;
const TY = 1587.579;

const svg = fs.readFileSync(SRC_SVG, "utf8");
const d = svg.match(/ d="([^"]+)"/)[1];

// --- split into sub-paths, tracking absolute start of each ---
const pieces = d.split(/z/i).map((s) => s.trim()).filter(Boolean);
const starts = [];
let cur = [0, 0];
for (const p of pieces) {
  const m = p.match(/^([mM])\s*(-?\d*\.?\d+)[\s,]*(-?\d*\.?\d+)/);
  if (!m) throw new Error("subpath without move: " + p.slice(0, 20));
  const dx = parseFloat(m[2]);
  const dy = parseFloat(m[3]);
  const abs = m[1] === "m" ? [cur[0] + dx, cur[1] + dy] : [dx, dy];
  starts.push(abs);
  cur = abs; // after "z" the current point returns to the sub-path start
}

// Glyph 'd' = first sub-path (bowl) + last sub-path (stem / counter); verified by bbox: x -0.02..20.04
const FIRST = 0;
const LAST = pieces.length - 1;
const restAfterMove = (p) => p.replace(/^([mM])\s*(-?\d*\.?\d+)[\s,]*(-?\d*\.?\d+)/, "");
const sub0 = pieces[FIRST] + "z";
const subLast = `M${starts[LAST][0].toFixed(6)} ${starts[LAST][1].toFixed(6)}${restAfterMove(pieces[LAST])}z`;
const markD = sub0 + subLast;

// bbox of the glyph in group space (translate applied): measured from the wordmark sub-path boxes
const GLYPH = { x0: -0.02, x1: 20.034, y0: 0, y1: 18.839 };
const gw = GLYPH.x1 - GLYPH.x0;
const gh = GLYPH.y1 - GLYPH.y0;
const S = +(24 / Math.max(gw, gh)).toFixed(6);
const X = +(-GLYPH.x0 * S + (24 - gw * S) / 2).toFixed(4);
const Y = +(-GLYPH.y0 * S + (24 - gh * S) / 2).toFixed(4);

const inner =
  `<g transform="translate(${X} ${Y}) scale(${S})"><g transform="translate(${TX} ${TY})">` +
  `<path fill="currentColor" d="${markD}"/></g></g>`;

const standalone =
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
  `<!-- Dallara first-letter mark cropped from the Wikimedia Commons wordmark (File:Dallara_logo.svg). -->\n` +
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><title>Dallara mark</title>${inner.replace(/currentColor/, "#FFFFFF")}</svg>\n`;

const NOTE = "Marca compacta Dallara: solo la primera letra del wordmark, mismo alto que el resto de marcas (HUD 22x14).";
const entry = (name) => new RegExp(`("${name}":\\s*\\{\\s*"viewBox":\\s*)"[^"]*"(,\\s*"inner":\\s*)"(?:[^"\\\\]|\\\\.)*"`);
let ts = fs.readFileSync(ASSETS_TS, "utf8");
const re = entry("logo-dallara");
if (!re.test(ts)) throw new Error("logo-dallara entry not found");
const next = ts
  .replace(re, (_m, a, b) => `${a}"0 0 24 24"${b}${JSON.stringify(inner)}`)
  .replace(/("logo-dallara":[\s\S]*?"note":\s*)"[^"]*"/, `$1${JSON.stringify(NOTE)}`);

if (process.argv.includes("--check")) {
  if (next !== ts) {
    console.error("logo-dallara is not the compact mark; run: node desktop/scripts/make-dallara-mark.mjs");
    process.exit(1);
  }
  console.log("logo-dallara compact mark OK");
} else {
  fs.writeFileSync(ASSETS_TS, next);
  fs.writeFileSync(OUT_SVG, standalone);
  console.log(`updated ${ASSETS_TS} (scale ${S}, translate ${X} ${Y}); wrote ${OUT_SVG}`);
}
