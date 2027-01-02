#!/usr/bin/env node
/**
 * Muntrume Motorsport · Local CLI UV-Zones Manifest Builder
 *
 * Scans your local iRacing-Skins-Plantillas folder (via --root <path>, IRACING_SKINS_ROOT,
 * or <homedir>/Descargas/iRacing-Skins-Plantillas), detects every car
 * by folder/filename (normalizing known models + auto-registering unknown cars as custom_<slug>),
 * extracts real resolution, numberPlates and opaque PNG bounding boxes from wireframe/mask/kit.json,
 * applies safe class fallback presets whenever a map is missing (zero null slots), and writes:
 *   - public/assets/uv-zones/<carId>.json
 *   - public/assets/uv-zones/index.json
 *
 * Security / Zero-Trust guarantee:
 * - Never copies .tga/.psd/.dds files into public/ or git.
 * - Never writes local Windows filesystem paths into generated JSONs.
 *
 * Usage:
 *   node scripts/build-uv-manifest.mjs
 *   node scripts/build-uv-manifest.mjs --dry-run
 *   node scripts/build-uv-manifest.mjs --root "<path-to-iRacing-Skins-Plantillas>"
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const HOME_ES = path.join(os.homedir(), "Descargas", "iRacing-Skins-Plantillas");
const HOME_EN = path.join(os.homedir(), "Downloads", "iRacing-Skins-Plantillas");
const DEFAULT_SCAN_ROOT = process.env.IRACING_SKINS_ROOT || (fs.existsSync(HOME_ES) ? HOME_ES : HOME_EN);
const OUT_DIR = path.join(REPO_ROOT, "public", "assets", "uv-zones");

// Known canonical cars & aliases (aligned 1:1 with src/studio/carsCatalog.ts)
const KNOWN_CARS = [
  { carId: "porsche_911_cup_992_2", displayName: "Porsche 911 Cup (992.2)", class: "Cup", dynamicPlates: true, aliases: ["porsche_992_2_cup", "porsche9922cup", "cup_992_2", "992_2", "porsche_cup"] },
  { carId: "porsche_911_gt3_cup_992_1", displayName: "Porsche 911 GT3 Cup (992.1)", class: "Cup", dynamicPlates: true, aliases: ["porsche_992_cup", "porsche992cup", "porsche_911_cup", "cup_992_1", "992_1"] },
  { carId: "ferrari_296_challenge", displayName: "Ferrari 296 Challenge", class: "Cup", dynamicPlates: true, aliases: ["ferrari296challenge", "ferrari_296_challenge"] },
  { carId: "mclaren_720s_gt3_evo", displayName: "McLaren 720S GT3 EVO", class: "GT3", dynamicPlates: true, aliases: ["mclaren720sgt3", "mclaren_720s_evo_gt3", "mclaren_720s_gt3"] },
  { carId: "aston_martin_vantage_gt3_evo", displayName: "Aston Martin Vantage GT3 EVO", class: "GT3", dynamicPlates: true, aliases: ["amvantageevogt3", "aston_martin_vantage_evo_gt3", "astonmartinvantagegt3"] },
  { carId: "chevrolet_corvette_z06_gt3_r", displayName: "Chevrolet Corvette Z06 GT3.R", class: "GT3", dynamicPlates: true, aliases: ["chevyvettez06rgt3", "chevrolet_corvette_z06_gt3r", "corvette_z06_gt3r"] },
  { carId: "ferrari_296_gt3", displayName: "Ferrari 296 GT3", class: "GT3", dynamicPlates: true, aliases: ["ferrari296gt3"] },
  { carId: "ford_mustang_gt3", displayName: "Ford Mustang GT3", class: "GT3", dynamicPlates: true, aliases: ["fordmustanggt3"] },
  { carId: "bmw_m4_gt3", displayName: "BMW M4 GT3", class: "GT3", dynamicPlates: true, aliases: ["bmwm4gt3"] },
  { carId: "porsche_911_gt3_r", displayName: "Porsche 911 GT3 R (992)", class: "GT3", dynamicPlates: true, aliases: ["porsche_911_gt3_r_992", "porsche992rgt3", "porsche_992r_gt3", "porsche_911r_gt3"] },
  { carId: "mercedes_amg_gt3_2020", displayName: "Mercedes-AMG GT3 (2020)", class: "GT3", dynamicPlates: true, aliases: ["mercedesamgevogt3", "mercedes_amg_evo_gt3", "mercedes_amg_gt3"] },
  { carId: "lamborghini_huracan_gt3_evo", displayName: "Lamborghini Huracán GT3 EVO", class: "GT3", dynamicPlates: true, aliases: ["lamborghinievogt3", "lamborghini_evo_gt3"] },
  { carId: "lamborghini_temerario_gt3", displayName: "Lamborghini Temerario GT3", class: "GT3", dynamicPlates: true, aliases: ["lamborghinitemerariogt3"] },
  { carId: "audi_r8_lms_evo_ii_gt3", displayName: "Audi R8 LMS EVO II GT3", class: "GT3", dynamicPlates: true, aliases: ["audir8lmsevo2gt3", "audi_r8_lms_evo_ii_gt3", "audi_r8_lms_gt3"] },
  { carId: "acura_nsx_gt3_evo22", displayName: "Acura NSX GT3 EVO 22", class: "GT3", dynamicPlates: true, aliases: ["acuransxevo22gt3", "acura_nsx_evo22_gt3"] },
  { carId: "bmw_m4_g82_gt4_evo", displayName: "BMW M4 G82 GT4 EVO", class: "GT4", dynamicPlates: true, aliases: ["bmwm4evogt4", "bmw_m4_evo_gt4", "bmwm4gt4", "bmw_m4_gt4"] },
  { carId: "mclaren_570s_gt4", displayName: "McLaren 570S GT4", class: "GT4", dynamicPlates: true, aliases: ["mclaren570sgt4", "mclaren_570s_gt4"] },
  { carId: "porsche_718_cayman_gt4", displayName: "Porsche 718 Cayman GT4 Clubsport", class: "GT4", dynamicPlates: true, aliases: ["porsche718gt4", "porsche_718_gt4"] },
  { carId: "aston_martin_vantage_gt4", displayName: "Aston Martin Vantage GT4", class: "GT4", dynamicPlates: true, aliases: ["amvantagegt4", "aston_martin_vantage_gt4"] },
  { carId: "ford_mustang_gt4", displayName: "Ford Mustang GT4", class: "GT4", dynamicPlates: true, aliases: ["fordmustanggt4", "ford_mustang_gt4"] },
  { carId: "porsche_963_gtp", displayName: "Porsche 963 GTP", class: "GTP", dynamicPlates: true, aliases: ["porsche963gtp", "porsche_963_gtp"] },
  { carId: "porsche_919_lmp1", displayName: "Porsche 919 Hybrid (LMP1)", class: "GTP", dynamicPlates: true, aliases: ["porsche_919_hybrid", "porsche919hybrid", "porsche919", "porsche_919"] },
  { carId: "ferrari_499p", displayName: "Ferrari 499P", class: "GTP", dynamicPlates: true, aliases: ["ferrari499p"] },
  { carId: "cadillac_v_series_r_gtp", displayName: "Cadillac V-Series.R GTP", class: "GTP", dynamicPlates: true, aliases: ["cadillacvseriesrgtp", "cadillac_vseriesr_gtp"] },
  { carId: "bmw_m_hybrid_v8", displayName: "BMW M Hybrid V8", class: "GTP", dynamicPlates: true, aliases: ["bmwlmdh", "bmw_m_hybrid_v8"] },
  { carId: "acura_arx_06_gtp", displayName: "Acura ARX-06 GTP", class: "GTP", dynamicPlates: true, aliases: ["acuraarx06gtp", "acura_arx06_gtp"] },
  { carId: "aston_martin_valkyrie_gtp", displayName: "Aston Martin Valkyrie GTP", class: "GTP", dynamicPlates: true, aliases: ["amvalkyriegtp", "aston_martin_valkyrie_gtp"] },
  { carId: "formula_ir04", displayName: "FIA F4 (Formula iR-04)", class: "Fórmula", dynamicPlates: true, aliases: ["formulair04", "formula_ir04"] },
  { carId: "dallara_f3", displayName: "Dallara F3", class: "Fórmula", dynamicPlates: true, aliases: ["dallaraf3", "dallara_f3"] },
];

const IGNORED_TOP_FOLDERS = new Set([
  "car_3d_kits",
  "decals",
  "extras_piloto",
  "general",
  "helmets",
  "iracing-ai-skins-dataset",
  "mis_skins_994512",
  "mis_skins_reales_993381",
  "plantillas_cascaron",
  "plantillas_png",
  "plantillas_psd",
  "por_coche",
]);

const CLASS_PRESETS = {
  Cup: {
    slots: {
      hood: { x: 0.30, y: 0.25, w: 0.40, h: 0.18 },
      side_l: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
      side_r: { x: 0.71, y: 0.41, w: 0.24, h: 0.22 },
      wing: { x: 0.24, y: 0.83, w: 0.52, h: 0.11 },
      bumper: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
      windshield: { x: 0.24, y: 0.15, w: 0.52, h: 0.085 },
    },
    numberPlates: [
      { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.27, w: 0.12, h: 0.075 },
    ],
    seams: [
      { id: "seam-outer-top", x: 0.0, y: 0.0, w: 1.0, h: 0.014 },
      { id: "seam-outer-bottom", x: 0.0, y: 0.986, w: 1.0, h: 0.014 },
      { id: "seam-door-l-cut", x: 0.292, y: 0.41, w: 0.008, h: 0.22 },
      { id: "seam-door-r-cut", x: 0.70, y: 0.41, w: 0.008, h: 0.22 },
    ],
  },
  GT3: {
    slots: {
      hood: { x: 0.30, y: 0.26, w: 0.40, h: 0.18 },
      side_l: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
      side_r: { x: 0.71, y: 0.41, w: 0.24, h: 0.22 },
      wing: { x: 0.24, y: 0.83, w: 0.52, h: 0.11 },
      bumper: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
      windshield: { x: 0.24, y: 0.15, w: 0.52, h: 0.09 },
    },
    numberPlates: [
      { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.27, w: 0.12, h: 0.08 },
    ],
    seams: [
      { id: "seam-outer-top", x: 0.0, y: 0.0, w: 1.0, h: 0.012 },
      { id: "seam-outer-bottom", x: 0.0, y: 0.988, w: 1.0, h: 0.012 },
      { id: "seam-splitter", x: 0.24, y: 0.128, w: 0.52, h: 0.01 },
    ],
  },
  GT4: {
    slots: {
      hood: { x: 0.30, y: 0.26, w: 0.40, h: 0.18 },
      side_l: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
      side_r: { x: 0.71, y: 0.41, w: 0.24, h: 0.22 },
      wing: { x: 0.26, y: 0.835, w: 0.48, h: 0.10 },
      bumper: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
      windshield: { x: 0.24, y: 0.15, w: 0.52, h: 0.085 },
    },
    numberPlates: [
      { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
      { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.275, w: 0.12, h: 0.075 },
    ],
    seams: [
      { id: "seam-outer-top", x: 0.0, y: 0.0, w: 1.0, h: 0.012 },
      { id: "seam-outer-bottom", x: 0.0, y: 0.988, w: 1.0, h: 0.012 },
    ],
  },
  GTP: {
    slots: {
      hood: { x: 0.31, y: 0.24, w: 0.38, h: 0.19 },
      side_l: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
      side_r: { x: 0.71, y: 0.41, w: 0.24, h: 0.22 },
      wing: { x: 0.22, y: 0.83, w: 0.56, h: 0.11 },
      bumper: { x: 0.26, y: 0.035, w: 0.48, h: 0.09 },
      windshield: { x: 0.28, y: 0.145, w: 0.44, h: 0.08 },
    },
    numberPlates: [
      { id: "num-door-l", label: "Dorsal Lateral Izq", x: 0.12, y: 0.46, w: 0.09, h: 0.085 },
      { id: "num-door-r", label: "Dorsal Lateral Der", x: 0.79, y: 0.46, w: 0.09, h: 0.085 },
      { id: "num-hood", label: "Dorsal Morro", x: 0.44, y: 0.255, w: 0.12, h: 0.075 },
    ],
    seams: [
      { id: "seam-outer-top", x: 0.0, y: 0.0, w: 1.0, h: 0.012 },
      { id: "seam-sharkfin", x: 0.495, y: 0.50, w: 0.01, h: 0.28 },
    ],
  },
  "Fórmula": {
    slots: {
      hood: { x: 0.36, y: 0.22, w: 0.28, h: 0.22 },
      side_l: { x: 0.06, y: 0.42, w: 0.23, h: 0.22 },
      side_r: { x: 0.71, y: 0.42, w: 0.23, h: 0.22 },
      wing: { x: 0.22, y: 0.83, w: 0.56, h: 0.11 },
      bumper: { x: 0.22, y: 0.04, w: 0.56, h: 0.095 },
      windshield: { x: 0.34, y: 0.15, w: 0.32, h: 0.065 },
    },
    numberPlates: [
      { id: "num-nose", label: "Dorsal Morro", x: 0.45, y: 0.24, w: 0.10, h: 0.075 },
      { id: "num-side-l", label: "Dorsal Pontón Izq", x: 0.13, y: 0.46, w: 0.09, h: 0.08 },
      { id: "num-side-r", label: "Dorsal Pontón Der", x: 0.78, y: 0.46, w: 0.09, h: 0.08 },
    ],
    seams: [
      { id: "seam-outer-top", x: 0.0, y: 0.0, w: 1.0, h: 0.012 },
    ],
  },
  Custom: null,
};
CLASS_PRESETS.Custom = CLASS_PRESETS.GT3;

function normalizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\.(psd|xcf|tga|png|jpg|jpeg|webp|zip|json)$/i, "")
    .replace(/^(template|car|wireframe|shell|guide|decal|spec|num|mask)[_\-\s]+/gi, "")
    .replace(/[_\-\s]+(cascaron|wireframe|guide|template|decal|spec|num|mask|_\d{2}|\d{2})$/gi, "")
    .replace(/[.\-\s]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function compact(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function inferClass(slug) {
  if (/(cup|challenge|992_2|992_1)/.test(slug)) return "Cup";
  if (/(gt4|570s|718)/.test(slug)) return "GT4";
  if (/(gt3|296|720s|z06|vantage|mustang|huracan|temerario|amg)/.test(slug)) return "GT3";
  if (/(gtp|lmdh|499p|963|arx|valkyrie|hybrid_v8|p217|lmp|hpd)/.test(slug)) return "GTP";
  if (/(formula|f4|f3|sf23|sfl|indy|dallara|dw12|ir18|vee|mp4_30)/.test(slug)) return "Fórmula";
  return "Custom";
}

function titleFromSlug(slug) {
  return slug
    .replace(/^custom_/, "")
    .split("_")
    .filter(Boolean)
    .map((w) => (/^(gt3|gt4|gtp|bmw|amg|fia|f3|f4|evo|r|z06|lms|nsx|arx|lmdh|v8|arca|imsa|tcr|gte|gt1|gto)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

function resolveCarMeta(rawFolderOrFile) {
  const norm = normalizeSlug(rawFolderOrFile);
  const comp = compact(norm);
  if (!norm) return null;

  for (const car of KNOWN_CARS) {
    if (
      car.carId === norm ||
      compact(car.carId) === comp ||
      car.aliases.some((a) => normalizeSlug(a) === norm || compact(a) === comp)
    ) {
      return { ...car, isCustom: false };
    }
  }

  return {
    carId: `custom_${norm}`,
    displayName: titleFromSlug(norm),
    class: inferClass(norm),
    dynamicPlates: /(gt3|gt4|cup|gtp)/.test(norm),
    isCustom: true,
  };
}

/**
 * Pure Node.js PNG header + alpha/contrast bounding-box extractor (no native C++ canvas needed).
 * Reads IHDR (width, height, colorType) and optionally samples IDAT alpha/luminance on 8-bit RGBA/RGB PNGs.
 */
function inspectPngBuffer(buf, slotsForLuminance) {
  try {
    if (!buf || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) return null;

    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    const idatChunks = [];

    let pos = 8;
    while (pos + 8 <= buf.length) {
      const len = buf.readUInt32BE(pos);
      const type = buf.toString("ascii", pos + 4, pos + 8);
      const dataStart = pos + 8;
      const dataEnd = dataStart + len;
      if (dataEnd > buf.length) break;
      if (type === "IHDR" && len >= 13) {
        width = buf.readUInt32BE(dataStart);
        height = buf.readUInt32BE(dataStart + 4);
        bitDepth = buf[dataStart + 8];
        colorType = buf[dataStart + 9];
      } else if (type === "IDAT") {
        idatChunks.push(buf.subarray(dataStart, dataEnd));
      } else if (type === "IEND") {
        break;
      }
      pos = dataEnd + 4;
    }

    if (!width || !height) return null;
    const result = { width, height, opaqueBounds: null, slotLuminance: null };

    // Fast alpha/contrast bounding box + per-slot luminance on 8-bit RGB (2) or RGBA (6) up to 4096px
    if (bitDepth === 8 && (colorType === 6 || colorType === 2) && width <= 4096 && height <= 4096 && idatChunks.length > 0) {
      const bpp = colorType === 6 ? 4 : 3;
      const stride = width * bpp;
      const raw = zlib.inflateSync(Buffer.concat(idatChunks));
      if (raw.length >= height * (stride + 1)) {
        const prev = new Uint8Array(stride);
        const curr = new Uint8Array(stride);
        let minX = width;
        let minY = height;
        let maxX = -1;
        let maxY = -1;
        const step = Math.max(1, Math.floor(width / 128));
        const slotEntries = slotsForLuminance ? Object.entries(slotsForLuminance) : [];
        const lumAcc = Object.fromEntries(slotEntries.map(([k]) => [k, { sum: 0, count: 0 }]));

        for (let y = 0; y < height; y++) {
          const rowStart = y * (stride + 1);
          const filter = raw[rowStart];
          for (let i = 0; i < stride; i++) {
            const x = raw[rowStart + 1 + i];
            const a = i >= bpp ? curr[i - bpp] : 0;
            const b = prev[i];
            const c = i >= bpp ? prev[i - bpp] : 0;
            let val = x;
            if (filter === 1) val = (x + a) & 255;
            else if (filter === 2) val = (x + b) & 255;
            else if (filter === 3) val = (x + ((a + b) >> 1)) & 255;
            else if (filter === 4) {
              const p = a + b - c;
              const pa = Math.abs(p - a);
              const pb = Math.abs(p - b);
              const pc = Math.abs(p - c);
              const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
              val = (x + pr) & 255;
            }
            curr[i] = val;
          }
          if (y % step === 0) {
            const ny = y / height;
            for (let px = 0; px < width; px += step) {
              const idx = px * bpp;
              const r = curr[idx];
              const g = curr[idx + 1];
              const bl = curr[idx + 2];
              const active = colorType === 6
                ? curr[idx + 3] > 20
                : r + g + bl > 24 && r + g + bl < 745;
              if (active) {
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
                if (slotEntries.length > 0) {
                  const nx = px / width;
                  const lum01 = (0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255;
                  for (const [sk, sr] of slotEntries) {
                    if (nx >= sr.x && nx <= sr.x + sr.w && ny >= sr.y && ny <= sr.y + sr.h) {
                      lumAcc[sk].sum += lum01;
                      lumAcc[sk].count++;
                    }
                  }
                }
              }
            }
          }
          prev.set(curr);
        }
        if (maxX > minX && maxY > minY) {
          result.opaqueBounds = {
            x: Number((minX / width).toFixed(4)),
            y: Number((minY / height).toFixed(4)),
            w: Number(((maxX - minX) / width).toFixed(4)),
            h: Number(((maxY - minY) / height).toFixed(4)),
          };
        }
        if (slotEntries.length > 0) {
          const outLum = {};
          for (const [sk, acc] of Object.entries(lumAcc)) {
            outLum[sk] = acc.count > 0 ? Number((acc.sum / acc.count).toFixed(3)) : null;
          }
          result.slotLuminance = outLum;
        }
      }
    }
    return result;
  } catch {
    return null;
  }
}

function inspectPngBoundingBox(filePath, slotsForLuminance) {
  try {
    return inspectPngBuffer(fs.readFileSync(filePath), slotsForLuminance);
  } catch {
    return null;
  }
}

function clampRect01(r) {
  const x = Math.max(0.01, Math.min(0.95, Number(r.x) || 0));
  const y = Math.max(0.01, Math.min(0.95, Number(r.y) || 0));
  const w = Math.max(0.03, Math.min(1 - x - 0.005, Number(r.w) || 0.1));
  const h = Math.max(0.03, Math.min(1 - y - 0.005, Number(r.h) || 0.08));
  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}

function scalePresetIntoBounds(presetSlots, bounds) {
  if (!bounds || bounds.w < 0.45 || bounds.h < 0.45) {
    return presetSlots;
  }
  const out = {};
  for (const [k, s] of Object.entries(presetSlots)) {
    out[k] = clampRect01({
      x: bounds.x + s.x * bounds.w,
      y: bounds.y + s.y * bounds.h,
      w: s.w * bounds.w,
      h: s.h * bounds.h,
    });
  }
  return out;
}

function parseArgs(argv) {
  let dryRun = false;
  let scanRoot = DEFAULT_SCAN_ROOT;
  let zipPath = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--dry-run") dryRun = true;
    else if (argv[i] === "--root" && argv[i + 1]) {
      scanRoot = argv[i + 1];
      i++;
    } else if (argv[i] === "--zip" && argv[i + 1]) {
      zipPath = argv[i + 1];
      i++;
    }
  }
  return { dryRun, scanRoot, zipPath };
}

function getOrCreateBucket(map, meta) {
  let b = map.get(meta.carId);
  if (!b) {
    b = {
      carId: meta.carId,
      displayName: meta.displayName,
      class: meta.class,
      hasDynamicSimNumberPlates: Boolean(meta.dynamicPlates),
      needsUvCalibration: Boolean(meta.isCustom),
      resolution: 2048,
      files: {
        template: 0,
        wireframe: 0,
        decal: 0,
        number_plates: 0,
        reference_skins: 0,
        shell: 0,
        logos: 0,
      },
      kitJsonPath: null,
      maskOrWirePath: null,
    };
    map.set(meta.carId, b);
  }
  return b;
}

function scanPlantillasRoot(scanRoot) {
  const buckets = new Map();

  // Seed all canonical cars so even cars without local templates get a guaranteed safe UV preset
  for (const car of KNOWN_CARS) {
    getOrCreateBucket(buckets, { ...car, isCustom: false });
  }

  if (!fs.existsSync(scanRoot)) {
    console.warn(`[uv:manifest] Carpeta no encontrada (${scanRoot}); usando presets seguros de fábrica.`);
    return buckets;
  }

  // 1. Scan car_3d_kits/<slug> (highest-fidelity source: kit.json + wireframe + mask + shell + decals)
  const kitsDir = path.join(scanRoot, "car_3d_kits");
  if (fs.existsSync(kitsDir)) {
    for (const ent of fs.readdirSync(kitsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const meta = resolveCarMeta(ent.name);
      if (!meta) continue;
      const b = getOrCreateBucket(buckets, meta);
      const carDir = path.join(kitsDir, ent.name);
      for (const f of fs.readdirSync(carDir, { withFileTypes: true })) {
        const lower = f.name.toLowerCase();
        const full = path.join(carDir, f.name);
        if (f.isDirectory() && lower === "logos_recortados") {
          const cnt = fs.readdirSync(full).filter((x) => /\.(png|svg)$/i.test(x)).length;
          b.files.logos += cnt;
          continue;
        }
        if (!f.isFile()) continue;
        if (lower === "kit.json") b.kitJsonPath = full;
        else if (lower.includes("wireframe")) {
          b.files.wireframe++;
          if (!b.maskOrWirePath) b.maskOrWirePath = full;
        } else if (lower === "mask.png") {
          b.files.wireframe++;
          b.maskOrWirePath = full; // Prefer mask.png for clean opaque UV island bounds
        } else if (lower.includes("shell")) {
          b.files.shell++;
          if (!b.maskOrWirePath) b.maskOrWirePath = full;
        } else if (lower.includes("car_decal") || lower.includes("car_mandatory")) {
          b.files.decal++;
        } else if (lower.includes("number") || lower.includes("plate")) {
          b.files.number_plates++;
        } else if (lower.includes("brand") || lower.includes("imsa") || lower.includes("sponsor")) {
          b.files.logos++;
        }
      }
    }
  }

  // 2. Scan plantillas_psd/
  const psdDir = path.join(scanRoot, "plantillas_psd");
  if (fs.existsSync(psdDir)) {
    for (const f of fs.readdirSync(psdDir)) {
      if (!/\.(psd|xcf)$/i.test(f)) continue;
      const meta = resolveCarMeta(f);
      if (!meta) continue;
      getOrCreateBucket(buckets, meta).files.template++;
    }
  }

  // 3. Scan plantillas_cascaron/
  const shellDir = path.join(scanRoot, "plantillas_cascaron");
  if (fs.existsSync(shellDir)) {
    for (const f of fs.readdirSync(shellDir)) {
      if (!/\.png$/i.test(f)) continue;
      const meta = resolveCarMeta(f);
      if (!meta) continue;
      const b = getOrCreateBucket(buckets, meta);
      b.files.shell++;
      if (!b.maskOrWirePath) b.maskOrWirePath = path.join(shellDir, f);
    }
  }

  // 4. Scan plantillas_png/ (reference skins)
  const pngDir = path.join(scanRoot, "plantillas_png");
  if (fs.existsSync(pngDir)) {
    for (const f of fs.readdirSync(pngDir)) {
      if (!/\.png$/i.test(f)) continue;
      const base = f.replace(/_\d+\.png$/i, "");
      const meta = resolveCarMeta(base);
      if (!meta) continue;
      getOrCreateBucket(buckets, meta).files.reference_skins++;
    }
  }

  // 5. Scan por_coche/ and top-level car folders (reference .tga / .png skins)
  const scanCarSubdirs = (parentDir) => {
    if (!fs.existsSync(parentDir)) return;
    for (const ent of fs.readdirSync(parentDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      if (IGNORED_TOP_FOLDERS.has(ent.name.toLowerCase())) continue;
      const meta = resolveCarMeta(ent.name);
      if (!meta) continue;
      const b = getOrCreateBucket(buckets, meta);
      const sub = path.join(parentDir, ent.name);
      for (const f of fs.readdirSync(sub)) {
        if (/\.(tga|png|webp|jpg)$/i.test(f)) {
          if (/decal/i.test(f)) b.files.decal++;
          else b.files.reference_skins++;
        } else if (/\.(psd|xcf)$/i.test(f)) {
          b.files.template++;
        }
      }
    }
  };
  scanCarSubdirs(path.join(scanRoot, "por_coche"));
  scanCarSubdirs(scanRoot);

  // 6. Scan decals/iracing_car_decals/
  const decalsDir = path.join(scanRoot, "decals", "iracing_car_decals");
  if (fs.existsSync(decalsDir)) {
    for (const f of fs.readdirSync(decalsDir)) {
      if (!/\.(png|tga)$/i.test(f)) continue;
      const carPart = f.split("_car_decal")[0];
      const meta = resolveCarMeta(carPart);
      if (!meta) continue;
      getOrCreateBucket(buckets, meta).files.decal++;
    }
  }

  return buckets;
}

async function scanZipArchive(zipPath) {
  const buckets = new Map();
  for (const car of KNOWN_CARS) getOrCreateBucket(buckets, { ...car, isCustom: false });
  const zip = await JSZip.loadAsync(fs.readFileSync(zipPath));
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  for (const ent of entries) {
    const parts = ent.name.split("/").filter(Boolean);
    const folderGuess = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    const meta = resolveCarMeta(folderGuess) || resolveCarMeta(parts[parts.length - 1]);
    if (!meta) continue;
    const b = getOrCreateBucket(buckets, meta);
    const low = ent.name.toLowerCase();
    if (/kit\.json$/.test(low)) {
      try {
        b.kitJsonInline = JSON.parse(await ent.async("string"));
      } catch { /* ignore */ }
    } else if (/\.(psd|xcf)$/.test(low)) b.files.template++;
    else if (/(wire|uv_guide|wireframe)/.test(low)) {
      b.files.wireframe++;
      if (/\.png$/.test(low) && !b.maskOrWireBuf) b.maskOrWireBuf = await ent.async("nodebuffer");
    } else if (/decal/.test(low)) b.files.decal++;
    else if (/shell/.test(low)) b.files.shell++;
    else if (/logo/.test(low)) b.files.logos++;
    else if (/\.(tga|png|webp|jpg)$/.test(low)) {
      b.files.reference_skins++;
      if (/\.png$/.test(low) && !b.refPngBuf) b.refPngBuf = await ent.async("nodebuffer");
    }
  }
  return buckets;
}

function buildSafeAnchorPreset(slotKey, rect, scale, mirrorX, calibrated) {
  const m = 0.15;
  const insetX = rect.x + rect.w * m;
  const insetY = rect.y + rect.h * m;
  const insetW = rect.w * (1 - m * 2);
  const insetH = rect.h * (1 - m * 2);
  return {
    slot: slotKey,
    x: Number(insetX.toFixed(4)),
    y: Number(insetY.toFixed(4)),
    w: Number(insetW.toFixed(4)),
    h: Number(insetH.toFixed(4)),
    scale,
    offsetX: 0,
    offsetY: 0,
    safeMargin: m,
    mirrorX: Boolean(mirrorX),
    calibrated: Boolean(calibrated),
  };
}

function buildCarZoneManifest(bucket) {
  const preset = CLASS_PRESETS[bucket.class] || CLASS_PRESETS.GT3;
  let resolution = bucket.resolution || 2048;
  let extractedPlates = [];
  let source = "class-fallback";
  let opaqueBounds = null;
  let sampledLum = null;

  const kitObj =
    bucket.kitJsonInline ||
    (bucket.kitJsonPath && fs.existsSync(bucket.kitJsonPath)
      ? (() => {
          try {
            return JSON.parse(fs.readFileSync(bucket.kitJsonPath, "utf8"));
          } catch {
            return null;
          }
        })()
      : null);

  if (kitObj) {
    if (typeof kitObj.resolution === "string") {
      const m = kitObj.resolution.match(/(\d+)/);
      if (m) {
        const parsed = Number(m[1]);
        resolution = parsed >= 4096 ? 4096 : 2048;
      }
    }
    const numBlocks = kitObj?.decal_zones?.series_number_blocks;
    if (Array.isArray(numBlocks) && numBlocks.length > 0) {
      extractedPlates = numBlocks.slice(0, 6).map((b, idx) => ({
        id: `plate-${idx + 1}`,
        label: `Placa Dorsal ${idx + 1}`,
        ...clampRect01({
          x: b.x / resolution,
          y: b.y / resolution,
          w: b.w / resolution,
          h: b.h / resolution,
        }),
      }));
    }
    source = "extracted";
  }

  const wireInfo = bucket.maskOrWireBuf
    ? inspectPngBuffer(bucket.maskOrWireBuf, preset.slots)
    : bucket.maskOrWirePath && fs.existsSync(bucket.maskOrWirePath)
      ? inspectPngBoundingBox(bucket.maskOrWirePath, preset.slots)
      : null;

  if (wireInfo) {
    if (wireInfo.width >= 4096) resolution = 4096;
    if (wireInfo.opaqueBounds) {
      opaqueBounds = wireInfo.opaqueBounds;
      if (source === "class-fallback") source = "hybrid";
    }
    if (wireInfo.slotLuminance) sampledLum = wireInfo.slotLuminance;
  }

  if (bucket.refPngBuf) {
    const refInfo = inspectPngBuffer(bucket.refPngBuf, preset.slots);
    if (refInfo?.slotLuminance) sampledLum = refInfo.slotLuminance;
  }

  const slots = opaqueBounds ? scalePresetIntoBounds(preset.slots, opaqueBounds) : preset.slots;
  const numberPlates = extractedPlates.length > 0 ? extractedPlates : preset.numberPlates;
  const calibrated = source !== "class-fallback";

  const bgLuminance = {
    hood: sampledLum?.hood ?? 0.22,
    side_l: sampledLum?.side_l ?? 0.2,
    side_r: sampledLum?.side_r ?? 0.2,
    wing: sampledLum?.wing ?? 0.16,
    bumper: sampledLum?.bumper ?? 0.18,
    windshield: sampledLum?.windshield ?? 0.12,
  };

  const airIntakes = [
    clampRect01({ x: slots.bumper.x + slots.bumper.w * 0.28, y: slots.bumper.y + slots.bumper.h * 0.52, w: slots.bumper.w * 0.44, h: slots.bumper.h * 0.36 }),
    clampRect01({ x: slots.hood.x + slots.hood.w * 0.36, y: slots.hood.y + slots.hood.h * 0.04, w: slots.hood.w * 0.28, h: slots.hood.h * 0.22 }),
  ];

  const anchorPresets = {
    muntrume_wordmark: buildSafeAnchorPreset("sides_lr", slots.side_l, 0.88, false, calibrated),
    muntrume_escudo: buildSafeAnchorPreset("hood", slots.hood, 0.68, false, calibrated),
    liveryhaus_banner: buildSafeAnchorPreset("wing", slots.wing, 0.86, false, calibrated),
    series_badge: buildSafeAnchorPreset("windshield", slots.windshield, 0.72, false, calibrated),
    manufacturer_logo: buildSafeAnchorPreset("bumper", slots.bumper, 0.62, false, calibrated),
  };

  const availableAssets = {
    uvGuide: bucket.files.wireframe > 0,
    decal: bucket.files.decal > 0,
    shell: bucket.files.shell > 0,
    logos: bucket.files.logos > 0,
    template: bucket.files.template > 0,
    numberPlates: bucket.files.number_plates > 0 || extractedPlates.length > 0,
    referenceSkins: bucket.files.reference_skins > 0,
  };

  const completenessKeys = ["uvGuide", "decal", "shell", "logos", "template", "numberPlates"];
  const foundMaps = completenessKeys.filter((k) => availableAssets[k]).length;
  const missingAssets = completenessKeys.filter((k) => !availableAssets[k]);

  return {
    carId: bucket.carId,
    displayName: bucket.displayName,
    class: bucket.class,
    resolution,
    source,
    anchorStatus: calibrated ? "calibrated" : "class-fallback",
    hasDynamicSimNumberPlates: bucket.hasDynamicSimNumberPlates,
    needsUvCalibration: bucket.needsUvCalibration && !calibrated,
    safeMargin: 0.15,
    slots,
    bgLuminance,
    numberPlates,
    seams: preset.seams,
    occupiedMasks: {
      numberPlates,
      seams: preset.seams,
      airIntakes,
    },
    anchorPresets,
    templateGroups: {
      wireframes: bucket.files.wireframe,
      uvGuides: bucket.files.shell + bucket.files.wireframe,
      baseLayers: bucket.files.template,
      referenceSkins: bucket.files.reference_skins,
    },
    availableAssets,
    mapCompleteness: {
      found: foundMaps,
      total: completenessKeys.length,
      missing: missingAssets,
    },
    counts: {
      referenceSkins: bucket.files.reference_skins,
      logos: bucket.files.logos,
    },
  };
}

async function main() {
  const { dryRun, scanRoot, zipPath } = parseArgs(process.argv.slice(2));
  const buckets = zipPath && fs.existsSync(zipPath)
    ? await scanZipArchive(zipPath)
    : scanPlantillasRoot(scanRoot);
  const manifests = Array.from(buckets.values())
    .map(buildCarZoneManifest)
    .sort((a, b) => a.carId.localeCompare(b.carId));

  const calibratedCount = manifests.filter((m) => m.anchorStatus === "calibrated").length;
  const fallbackCount = manifests.filter((m) => m.anchorStatus === "class-fallback").length;

  const indexJson = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString().slice(0, 10),
    totalCars: manifests.length,
    extractedCount: manifests.filter((m) => m.source === "extracted").length,
    calibratedAnchorsCount: calibratedCount,
    fallbackCount,
    cars: manifests.map((m) => ({
      carId: m.carId,
      displayName: m.displayName,
      class: m.class,
      resolution: m.resolution,
      source: m.source,
      anchorStatus: m.anchorStatus,
      hasDynamicSimNumberPlates: m.hasDynamicSimNumberPlates,
      needsUvCalibration: m.needsUvCalibration,
      bgLuminance: m.bgLuminance,
      availableAssets: {
        uvGuide: m.availableAssets.uvGuide,
        decal: m.availableAssets.decal,
        shell: m.availableAssets.shell,
        logos: m.availableAssets.logos,
      },
      mapCompleteness: m.mapCompleteness,
      url: `/assets/uv-zones/${m.carId}.json`,
    })),
  };

  if (!dryRun) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    for (const m of manifests) {
      fs.writeFileSync(path.join(OUT_DIR, `${m.carId}.json`), JSON.stringify(m, null, 2) + "\n", "utf8");
    }
    fs.writeFileSync(path.join(OUT_DIR, "index.json"), JSON.stringify(indexJson, null, 2) + "\n", "utf8");
  }

  // Concise structured CLI summary (explicit calibrated vs class-fallback report)
  const modeLabel = dryRun ? "DRY-RUN (no files written)" : "WRITTEN";
  console.log(`[uv:manifest] ${modeLabel} · ${manifests.length} coches (${calibratedCount} con anclajes calibrados, ${fallbackCount} con fallback de clase)`);
  const keyCars = [
    "porsche_911_cup_992_2",
    "ferrari_296_gt3",
    "ford_mustang_gt3",
    "porsche_911_gt3_r",
    "mclaren_720s_gt3_evo",
    "porsche_911_gt3_cup_992_1",
    "bmw_m4_gt3",
    "bmw_m4_g82_gt4_evo",
    "mclaren_570s_gt4",
    "aston_martin_vantage_gt3_evo",
    "chevrolet_corvette_z06_gt3_r",
  ];
  console.log("--- Resumen coches prioritarios (Anclajes + Luminancia UV) ---");
  for (const id of keyCars) {
    const m = manifests.find((x) => x.carId === id);
    if (!m) continue;
    const lumSides = Math.round((m.bgLuminance?.side_l ?? 0.2) * 100);
    const miss = m.mapCompleteness.missing.length ? `faltan: ${m.mapCompleteness.missing.join(", ")}` : "completo";
    console.log(`  ${m.carId.padEnd(30)} | ${m.class.padEnd(7)} | ${m.resolution}px | ${m.anchorStatus.padEnd(14)} | L=${String(lumSides).padStart(2)}% | ${miss}`);
  }
  const fallbackNames = manifests.filter((m) => m.anchorStatus === "class-fallback").slice(0, 12).map((m) => m.carId);
  console.log(`[uv:manifest] Fallback de clase (${fallbackCount}): ${fallbackNames.join(", ")}${fallbackCount > 12 ? " ..." : ""}`);
}

void main();
