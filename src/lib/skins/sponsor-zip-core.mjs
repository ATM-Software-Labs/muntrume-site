/**
 * Muntrume Motorsport · Sponsor ZIP Pack Parser, Alpha/Margin Validator & UV-Safe Layer Engine.
 * 100% local in-browser, strictly separated from Muntrume's own Brand Kit (never mutates source ZIPs).
 */

export const SPONSOR_SAFE_MARGIN_RATIO = 0.15;

export const SPONSOR_UV_SLOTS = [
  {
    id: "left_side",
    label: "Lateral Izq",
    zoneHint: "doors_l",
    rect: { x: 0.06, y: 0.40, w: 0.24, h: 0.18 },
    seamMargin: 0.015,
  },
  {
    id: "right_side",
    label: "Lateral Der",
    zoneHint: "doors_r",
    rect: { x: 0.70, y: 0.40, w: 0.24, h: 0.18 },
    seamMargin: 0.015,
  },
  {
    id: "windshield",
    label: "Parabrisas",
    zoneHint: "hood",
    rect: { x: 0.24, y: 0.19, w: 0.52, h: 0.085 },
    seamMargin: 0.012,
  },
  {
    id: "rear_wing",
    label: "Alerón / Endplates",
    zoneHint: "rear_wing",
    rect: { x: 0.24, y: 0.83, w: 0.52, h: 0.11 },
    seamMargin: 0.012,
  },
  {
    id: "bumpers",
    label: "Paragolpes",
    zoneHint: "bumpers",
    rect: { x: 0.24, y: 0.035, w: 0.52, h: 0.085 },
    seamMargin: 0.012,
  },
];

export const DEFAULT_NUMBER_ZONES = [
  { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
  { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
  { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.27, w: 0.12, h: 0.08 },
];

export function getSponsorSlotById(slotId) {
  return SPONSOR_UV_SLOTS.find((s) => s.id === slotId) || SPONSOR_UV_SLOTS[0];
}

export function classifyProportion(width, height) {
  if (!width || !height || width <= 0 || height <= 0) return "wordmark";
  const ratio = width / height;
  if (ratio >= 3.2) return "wide-banner";
  if (ratio >= 1.45) return "wordmark";
  if (ratio <= 0.75) return "tall";
  return "square-icon";
}

/**
 * @param {string} filename
 * @param {number | null} [meanLuminance]
 */
export function classifyContrast(filename, meanLuminance = null) {
  const n = String(filename || "").toLowerCase();
  if (/(white|cream|light-on-dark|mono-white|negativo|blanco)/.test(n)) return "dark-bg";
  if (/(ink|black|ocean-blue|dark-on-light|mono-black|negro)/.test(n)) return "light-bg";
  if (typeof meanLuminance === "number" && Number.isFinite(meanLuminance)) {
    if (meanLuminance >= 170) return "dark-bg";
    if (meanLuminance <= 95) return "light-bg";
  }
  return "neutral";
}

export function suggestSlotFromAsset(filePath, proportion) {
  const p = String(filePath || "").toLowerCase();
  if (p.includes("windshield") || p.includes("visor") || p.includes("parabrisas")) return "windshield";
  if (p.includes("wing") || p.includes("endplate") || p.includes("icon") || p.includes("free-standing")) return "rear_wing";
  if (p.includes("web-address") || p.includes("discord-address") || p.includes("bumper") || p.includes("paragolpes")) return "bumpers";
  if (proportion === "wide-banner") return "windshield";
  if (proportion === "square-icon") return "rear_wing";
  return "left_side";
}

/**
 * Inspects RGBA pixel buffer to validate transparency (alpha channel), edge clipping and safe margins.
 */
export function analyzeAlphaAndMargin(rgba, width, height) {
  const warnings = [];
  if (!rgba || !width || !height || rgba.length < width * height * 4) {
    return {
      hasAlpha: false,
      transparentRatio: 0,
      opaqueRatio: 0,
      meanLuminance: null,
      edgeClipped: false,
      minMarginPct: 0,
      warnings: [{ code: "INVALID_PIXELS", severity: "error", message: "No se pudieron leer píxeles RGBA válidos." }],
    };
  }

  let transparentCount = 0;
  let opaqueCount = 0;
  let lumSum = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  const total = width * height;
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = row + x * 4;
      const a = rgba[idx + 3];
      if (a <= 12) {
        transparentCount++;
      } else {
        opaqueCount++;
        lumSum += 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const transparentRatio = transparentCount / total;
  const opaqueRatio = opaqueCount / total;
  const hasAlpha = transparentCount > 0;
  const meanLuminance = opaqueCount > 0 ? Math.round(lumSum / opaqueCount) : null;

  if (opaqueCount === 0) {
    warnings.push({
      code: "EMPTY_IMAGE",
      severity: "error",
      message: "Imagen completamente transparente sin contenido visible.",
    });
    return { hasAlpha: true, transparentRatio: 1, opaqueRatio: 0, meanLuminance: null, edgeClipped: false, minMarginPct: 100, warnings };
  }

  const marginLeft = minX / width;
  const marginRight = (width - 1 - maxX) / width;
  const marginTop = minY / height;
  const marginBottom = (height - 1 - maxY) / height;
  const minMargin = Math.min(marginLeft, marginRight, marginTop, marginBottom);
  const minMarginPct = +(minMargin * 100).toFixed(1);
  const edgeClipped = minX <= 1 || minY <= 1 || maxX >= width - 2 || maxY >= height - 2;

  if (!hasAlpha) {
    warnings.push({
      code: "NO_ALPHA",
      severity: "warning",
      message: "Sin canal alpha transparente (fondo sólido): puede dejar un recuadro sobre la livery.",
    });
  }
  if (edgeClipped) {
    warnings.push({
      code: "CLIPPED_EDGE",
      severity: "warning",
      message: "Archivo recortado o pegado al borde (margen 0 %): usa margen seguro >= 15 % en el slot UV.",
    });
  } else if (minMarginPct < 8) {
    warnings.push({
      code: "LOW_MARGIN",
      severity: "warning",
      message: `Margen perimetral ajustado (${minMarginPct} %): conviene mantener >= 15 % de safe-zone.`,
    });
  }

  return {
    hasAlpha,
    transparentRatio: +transparentRatio.toFixed(4),
    opaqueRatio: +opaqueRatio.toFixed(4),
    meanLuminance,
    edgeClipped,
    minMarginPct,
    warnings,
  };
}

/**
 * Parses an optional sponsor manifest.json or builds a normalized asset list from raw ZIP paths.
 */
export function buildSponsorCatalogFromEntries({ sponsorName, manifestJson, zipFiles }) {
  const validExts = /\.(svg|png)$/i;
  const ignoredPath = /(^|\/)(__MACOSX|\.|Thumbs\.db)/i;

  if (manifestJson && Array.isArray(manifestJson.assets) && manifestJson.assets.length > 0) {
    return {
      sponsor: String(manifestJson.sponsor || sponsorName || "Sponsor Pack"),
      fromManifest: true,
      url: typeof manifestJson.url === "string" ? manifestJson.url : "",
      assets: manifestJson.assets
        .filter((a) => a && typeof a.file === "string" && validExts.test(a.file))
        .map((a, idx) => {
          const w = Number(a.width) || 0;
          const h = Number(a.height) || 0;
          const prop = a.proportion || classifyProportion(w, h);
          const contrast = a.contrast || classifyContrast(a.file);
          return {
            id: String(a.id || `sp-${idx}`),
            name: String(a.name || a.file.split("/").pop().replace(validExts, "")),
            group: String(a.group || a.file.split("/")[0] || "general"),
            file: a.file,
            url: typeof a.url === "string" ? a.url : "",
            format: a.file.toLowerCase().endsWith(".svg") ? "svg" : "png",
            width: w,
            height: h,
            proportion: prop,
            contrast,
            recommendedSlot: a.recommendedSlot || suggestSlotFromAsset(a.file, prop),
            hasAlpha: a.hasAlpha !== false,
            warnings: Array.isArray(a.warnings) ? a.warnings : [],
          };
        }),
    };
  }

  const cleanFiles = (zipFiles || [])
    .filter((f) => typeof f === "string" && !ignoredPath.test(f) && validExts.test(f))
    .sort((a, b) => a.localeCompare(b));

  const assets = cleanFiles.map((filePath, idx) => {
    const parts = filePath.split("/");
    const base = parts[parts.length - 1];
    const group = parts.length >= 2 ? parts[parts.length - 2] : "general";
    const prop = classifyProportion(0, 0);
    return {
      id: `zip-${idx}-${base.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`,
      name: base.replace(validExts, "").replace(/[-_]+/g, " "),
      group,
      file: filePath,
      url: "",
      format: base.toLowerCase().endsWith(".svg") ? "svg" : "png",
      width: 0,
      height: 0,
      proportion: prop,
      contrast: classifyContrast(filePath),
      recommendedSlot: suggestSlotFromAsset(filePath, prop),
      hasAlpha: true,
      warnings: [],
    };
  });

  return {
    sponsor: String(sponsorName || "Sponsor ZIP"),
    fromManifest: false,
    url: "",
    assets,
  };
}

/**
 * Computes the UV pixel geometry for a Sponsor Layer inside its slot, respecting:
 * - lockRatio (preserves asset natural aspect ratio)
 * - safe-zone >= 15% default framing inside slot
 * - flipX (horizontal UV mirror without rotating text)
 */
export function resolveSponsorLayerBox(layer, canvasSize = 2048) {
  const slot = getSponsorSlotById(layer.slotId);
  const safeFactor = 1 - SPONSOR_SAFE_MARGIN_RATIO * 2; // 0.70 usable inner span => 15% margin each side
  const innerW = slot.rect.w * safeFactor;
  const innerH = slot.rect.h * safeFactor;

  const naturalRatio =
    layer.assetWidth > 0 && layer.assetHeight > 0
      ? layer.assetWidth / layer.assetHeight
      : 4;

  const scale = Math.max(0.15, Math.min(2.5, Number(layer.scale) || 1));
  const scaleY = layer.lockRatio === false ? Math.max(0.15, Math.min(2.5, Number(layer.scaleY) || scale)) : scale;

  let normW;
  let normH;
  if (layer.lockRatio !== false) {
    // Fit strictly inside the 15%-padded slot inner box preserving natural aspect ratio
    const slotRatio = innerW / innerH;
    if (naturalRatio >= slotRatio) {
      normW = innerW * scale;
      normH = normW / naturalRatio;
    } else {
      normH = innerH * scale;
      normW = normH * naturalRatio;
    }
  } else {
    normW = innerW * scale;
    normH = innerH * scaleY;
  }

  const cx = slot.rect.x + slot.rect.w / 2 + (Number(layer.offsetX) || 0);
  const cy = slot.rect.y + slot.rect.h / 2 + (Number(layer.offsetY) || 0);
  const x = cx - normW / 2;
  const y = cy - normH / 2;

  return {
    slot,
    norm: { x, y, w: normW, h: normH, cx, cy },
    px: {
      x: x * canvasSize,
      y: y * canvasSize,
      w: normW * canvasSize,
      h: normH * canvasSize,
      cx: cx * canvasSize,
      cy: cy * canvasSize,
    },
    flipX: Boolean(layer.flipX),
    lockRatio: layer.lockRatio !== false,
    rotationDeg: Number(layer.rotationDeg) || 0,
  };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Evaluates >= 15% safe-zone compliance, UV seam crossing and number-plate collisions.
 */
export function evaluateSponsorLayerSafety(layer, numberZones = DEFAULT_NUMBER_ZONES) {
  const box = resolveSponsorLayerBox(layer, 1);
  const { slot, norm } = box;
  const alerts = [];

  const safeLeft = slot.rect.x + slot.rect.w * SPONSOR_SAFE_MARGIN_RATIO;
  const safeRight = slot.rect.x + slot.rect.w * (1 - SPONSOR_SAFE_MARGIN_RATIO);
  const safeTop = slot.rect.y + slot.rect.h * SPONSOR_SAFE_MARGIN_RATIO;
  const safeBottom = slot.rect.y + slot.rect.h * (1 - SPONSOR_SAFE_MARGIN_RATIO);

  const crossesSlotEdge =
    norm.x < slot.rect.x + slot.seamMargin ||
    norm.x + norm.w > slot.rect.x + slot.rect.w - slot.seamMargin ||
    norm.y < slot.rect.y + slot.seamMargin ||
    norm.y + norm.h > slot.rect.y + slot.rect.h - slot.seamMargin ||
    norm.x < 0.005 ||
    norm.y < 0.005 ||
    norm.x + norm.w > 0.995 ||
    norm.y + norm.h > 0.995;

  const breachesSafeZone =
    norm.x < safeLeft - 0.002 ||
    norm.x + norm.w > safeRight + 0.002 ||
    norm.y < safeTop - 0.002 ||
    norm.y + norm.h > safeBottom + 0.002;

  if (crossesSlotEdge) {
    alerts.push({
      code: "CROSSES_SEAM",
      severity: "error",
      message: `Cruza costura UV de ${slot.label}: reduce escala o centra en la zona segura.`,
    });
  } else if (breachesSafeZone) {
    alerts.push({
      code: "SAFE_ZONE_TIGHT",
      severity: "warning",
      message: `Invade la safe-zone >= 15 % de ${slot.label}.`,
    });
  }

  for (const nz of numberZones || []) {
    if (rectsOverlap(norm, nz)) {
      alerts.push({
        code: "OVERLAPS_NUMBER",
        severity: "error",
        message: `Solapa zona de dorsal (${nz.label || nz.id}): desplaza la capa o cambia de slot.`,
      });
    }
  }

  return {
    ok: alerts.every((a) => a.severity !== "error"),
    safeBox: { x: safeLeft, y: safeTop, w: safeRight - safeLeft, h: safeBottom - safeTop },
    slotBox: slot.rect,
    layerBox: norm,
    alerts,
  };
}
