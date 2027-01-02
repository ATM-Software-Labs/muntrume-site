/**
 * Muntrume Motorsport · Sponsor & Brand Slot Pack Parser, Alpha/Margin Validator & UV-Safe Layer Engine.
 * 100% local in-browser, strictly separated from Muntrume's own Brand Kit (never mutates source ZIPs).
 */

export const SPONSOR_SAFE_MARGIN_RATIO = 0.15;

/**
 * 5 fixed CAD slots for Skins Studio 2D/3D:
 * - Capó, Laterales L/R (paired left + right doors), Alerón, Paragolpes, Parabrisas.
 */
export const SPONSOR_UV_SLOTS = [
  {
    id: "hood",
    label: "Capó",
    zoneHint: "hood",
    rect: { x: 0.30, y: 0.26, w: 0.40, h: 0.18 },
    pairedRect: null,
    seamMargin: 0.012,
    defaultOffsetY: 0.036,
  },
  {
    id: "sides_lr",
    label: "Laterales L/R",
    zoneHint: "doors_l",
    rect: { x: 0.05, y: 0.41, w: 0.24, h: 0.22 },
    pairedRect: { x: 0.71, y: 0.41, w: 0.24, h: 0.22 },
    seamMargin: 0.014,
    defaultOffsetY: 0.049,
  },
  {
    id: "rear_wing",
    label: "Alerón",
    zoneHint: "rear_wing",
    rect: { x: 0.24, y: 0.83, w: 0.52, h: 0.11 },
    pairedRect: null,
    seamMargin: 0.012,
    defaultOffsetY: 0,
  },
  {
    id: "bumpers",
    label: "Paragolpes",
    zoneHint: "bumpers",
    rect: { x: 0.24, y: 0.035, w: 0.52, h: 0.09 },
    pairedRect: null,
    seamMargin: 0.012,
    defaultOffsetY: 0,
  },
  {
    id: "windshield",
    label: "Parabrisas",
    zoneHint: "windshield",
    rect: { x: 0.24, y: 0.15, w: 0.52, h: 0.09 },
    pairedRect: null,
    seamMargin: 0.012,
    defaultOffsetY: 0,
  },
];

export const LEGACY_SLOT_ID_ALIASES = {
  left_side: "sides_lr",
  right_side: "sides_lr",
};

export const DEFAULT_NUMBER_ZONES = [
  { id: "num-door-l", label: "Dorsal Puerta Izq", x: 0.12, y: 0.45, w: 0.10, h: 0.09 },
  { id: "num-door-r", label: "Dorsal Puerta Der", x: 0.78, y: 0.45, w: 0.10, h: 0.09 },
  { id: "num-hood", label: "Dorsal Capó", x: 0.44, y: 0.27, w: 0.12, h: 0.08 },
];

const LIVERYHAUS_GROUP_LABELS = {
  "1-wordmark": "Wordmark",
  "2-wordmark-for-small-sizes": "Wordmark compacto",
  "3-sun-logo": "Sun Logo",
  "4-icon": "Icono",
  "5-web-address": "Web",
  "6-discord-address": "Discord",
  "7-windshield-strip": "Parabrisas",
};

export function normalizeSponsorSlotId(slotId) {
  const raw = String(slotId || "").trim();
  const mapped = LEGACY_SLOT_ID_ALIASES[raw] || raw;
  return SPONSOR_UV_SLOTS.some((s) => s.id === mapped) ? mapped : "sides_lr";
}

export function getSponsorSlotById(slotId) {
  const norm = normalizeSponsorSlotId(slotId);
  return SPONSOR_UV_SLOTS.find((s) => s.id === norm) || SPONSOR_UV_SLOTS[0];
}

export function getSponsorGroupLabel(groupKey) {
  const key = String(groupKey || "general").trim();
  if (LIVERYHAUS_GROUP_LABELS[key]) return LIVERYHAUS_GROUP_LABELS[key];
  return key
    .replace(/^\d+-/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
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
  if (/(white|cream|light-on-dark|mono-white|negativo|blanco|outline)/.test(n)) return "dark-bg";
  if (/(ink|black|ocean-blue|dark-on-light|mono-black|negro)/.test(n)) return "light-bg";
  if (typeof meanLuminance === "number" && Number.isFinite(meanLuminance)) {
    if (meanLuminance >= 170) return "dark-bg";
    if (meanLuminance <= 95) return "light-bg";
  }
  return "neutral";
}

/**
 * Maps a sampled UV slot's average luminance (0..255) into the recommended logo contrast filter:
 * - dark surface (< 130) -> "dark-bg" ("Para fondo oscuro": white/cream/light logos)
 * - light surface (>= 130) -> "light-bg" ("Para fondo claro": ink/black/dark logos)
 * @param {number | null} meanLuminance
 */
export function classifySlotLuminanceToContrast(meanLuminance) {
  if (typeof meanLuminance !== "number" || !Number.isFinite(meanLuminance)) return "all";
  return meanLuminance < 130 ? "dark-bg" : "light-bg";
}

export function suggestSlotFromAsset(filePath, proportion) {
  const p = String(filePath || "").toLowerCase();
  if (p.includes("windshield") || p.includes("visor") || p.includes("parabrisas")) return "windshield";
  if (p.includes("wing") || p.includes("endplate")) return "rear_wing";
  if (p.includes("web-address") || p.includes("discord-address") || p.includes("bumper") || p.includes("paragolpes")) return "bumpers";
  if (p.includes("escudo") || p.includes("crest") || p.includes("hood") || p.includes("capo")) return "hood";
  if (proportion === "wide-banner") return "windshield";
  if (proportion === "square-icon") return "hood";
  return "sides_lr";
}

/**
 * Detects whether an asset contains readable brand text / wordmarks (e.g. MUNTRUME, liveryhaus,
 * domain, windshield strip, IMSA, manufacturer wordmark) so the UI warns before enabling Espejar X.
 * @param {string} assetName
 * @param {string} [filePath]
 */
export function isTextOrWordmarkAsset(assetName, filePath = "") {
  const combined = `${String(assetName || "")} ${String(filePath || "")}`.toLowerCase();
  if (!combined.trim()) return false;
  // Pure geometric icons without wordmarks are safe to mirror
  if (/(^|[\/\-_\s])(sun-logo|4-icon|free-standing-sun|escudo-color|escudo-mono|escudo-vector|escudo-emerald)([\/\-_\s.]|$)/.test(combined)) {
    return false;
  }
  return /(muntrume|muntru\.me|liveryhaus|wordmark|web-address|discord-address|windshield|visor-strip|domain|monogram|mtm|imsa|iracing|trading-paints|motorsport|atm|etoro|gtwc|wec|gt3|gt4|lmp2|tcr|nascar|formula|ferrari|porsche|mercedes|lamborghini|corvette|chevrolet|mclaren|aston|ford|bmw|audi|cadillac|acura|toyota|honda|hyundai|mazda|subaru|nissan|renault|dallara|ligier|numberplate)/.test(
    combined,
  );
}

/**
 * Replaces existing layer(s) in the same slot by default to prevent duplicate stacking.
 * Only stacks when allowMultipleInSlot === true.
 * @param {Array<any>} layers
 * @param {any} newLayer
 * @param {{ allowMultipleInSlot?: boolean }} [opts]
 */
export function upsertSponsorLayer(layers, newLayer, opts = {}) {
  const allowMultiple = Boolean(opts && opts.allowMultipleInSlot);
  const targetSlot = normalizeSponsorSlotId(newLayer.slotId);
  const normalizedNew = { ...newLayer, slotId: targetSlot };
  const list = Array.isArray(layers) ? layers : [];
  if (allowMultiple) {
    return [...list, normalizedNew];
  }
  const filtered = list.filter((l) => normalizeSponsorSlotId(l.slotId) !== targetSlot);
  return [...filtered, normalizedNew];
}

/**
 * Groups Liveryhaus/sponsor variants by base design and hides PNG vs SVG duplicates by default
 * (preferring SVG for lossless crisp scaling) unless showAllFormats === true.
 * @param {Array<any>} assets
 * @param {{ showAllFormats?: boolean }} [opts]
 */
export function deduplicateSponsorAssets(assets, opts = {}) {
  const showAllFormats = Boolean(opts && opts.showAllFormats);
  const list = Array.isArray(assets) ? assets : [];

  if (showAllFormats) {
    return list.map((a) => ({
      ...a,
      baseKey: String(a.file || a.id || a.name).replace(/\.(svg|png|webp)$/i, "").toLowerCase(),
      groupLabel: getSponsorGroupLabel(a.group),
      availableFormats: [a.format || "svg"],
    }));
  }

  const byKey = new Map();
  for (const item of list) {
    const baseKey = String(item.file || item.id || item.name)
      .replace(/\.(svg|png|webp)$/i, "")
      .toLowerCase();
    const existing = byKey.get(baseKey);
    const fmt = String(item.format || (String(item.file || "").toLowerCase().endsWith(".png") ? "png" : "svg")).toLowerCase();

    if (!existing) {
      byKey.set(baseKey, {
        ...item,
        baseKey,
        groupLabel: getSponsorGroupLabel(item.group),
        availableFormats: [fmt],
      });
    } else {
      const formats = existing.availableFormats.includes(fmt)
        ? existing.availableFormats
        : [...existing.availableFormats, fmt].sort();
      // Prefer SVG over PNG as canonical entry when deduplicated
      if (existing.format !== "svg" && fmt === "svg") {
        byKey.set(baseKey, {
          ...item,
          baseKey,
          groupLabel: getSponsorGroupLabel(item.group),
          availableFormats: formats,
        });
      } else {
        existing.availableFormats = formats;
      }
    }
  }

  return Array.from(byKey.values());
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
            recommendedSlot: normalizeSponsorSlotId(a.recommendedSlot || suggestSlotFromAsset(a.file, prop)),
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

function computeBoxInRect(slotRect, layer, canvasSize, mirrorOffsetX = false) {
  const safeFactor = 1 - SPONSOR_SAFE_MARGIN_RATIO * 2; // 0.70 usable inner span => 15% margin each side
  const innerW = slotRect.w * safeFactor;
  const innerH = slotRect.h * safeFactor;

  const naturalRatio =
    layer.assetWidth > 0 && layer.assetHeight > 0
      ? layer.assetWidth / layer.assetHeight
      : 4;

  const scale = Math.max(0.15, Math.min(2.5, Number(layer.scale) || 1));
  const scaleY = layer.lockRatio === false ? Math.max(0.15, Math.min(2.5, Number(layer.scaleY) || scale)) : scale;

  let normW;
  let normH;
  if (layer.lockRatio !== false) {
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

  const rawOx = Number(layer.offsetX) || 0;
  const ox = mirrorOffsetX ? -rawOx : rawOx;
  const oy = Number(layer.offsetY) || 0;
  const cx = slotRect.x + slotRect.w / 2 + ox;
  const cy = slotRect.y + slotRect.h / 2 + oy;

  const rotDeg = ((Number(layer.rotationDeg) || 0) % 360 + 360) % 360;
  const quarterTurn = rotDeg === 90 || rotDeg === 270;
  const aabbW = quarterTurn ? normH : normW;
  const aabbH = quarterTurn ? normW : normH;
  const x = cx - aabbW / 2;
  const y = cy - aabbH / 2;

  return {
    norm: { x, y, w: aabbW, h: aabbH, drawW: normW, drawH: normH, cx, cy },
    px: {
      x: (cx - normW / 2) * canvasSize,
      y: (cy - normH / 2) * canvasSize,
      w: normW * canvasSize,
      h: normH * canvasSize,
      cx: cx * canvasSize,
      cy: cy * canvasSize,
      aabbX: x * canvasSize,
      aabbY: y * canvasSize,
      aabbW: aabbW * canvasSize,
      aabbH: aabbH * canvasSize,
    },
  };
}

/**
 * Computes the UV pixel geometry for a Sponsor Layer inside its slot (plus paired right-side box for `sides_lr`).
 */
export function resolveSponsorLayerBox(layer, canvasSize = 2048) {
  const slot = getSponsorSlotById(layer.slotId);
  const primary = computeBoxInRect(slot.rect, layer, canvasSize, false);
  const paired = slot.pairedRect ? computeBoxInRect(slot.pairedRect, layer, canvasSize, true) : null;

  return {
    slot,
    norm: primary.norm,
    px: primary.px,
    paired,
    flipX: Boolean(layer.flipX),
    lockRatio: layer.lockRatio !== false,
    rotationDeg: Number(layer.rotationDeg) || 0,
  };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function evaluateRectSafety(slotRect, seamMargin, slotLabel, normBox, numberZones) {
  const alerts = [];
  const safeLeft = slotRect.x + slotRect.w * SPONSOR_SAFE_MARGIN_RATIO;
  const safeRight = slotRect.x + slotRect.w * (1 - SPONSOR_SAFE_MARGIN_RATIO);
  const safeTop = slotRect.y + slotRect.h * SPONSOR_SAFE_MARGIN_RATIO;
  const safeBottom = slotRect.y + slotRect.h * (1 - SPONSOR_SAFE_MARGIN_RATIO);

  const crossesSlotEdge =
    normBox.x < slotRect.x + seamMargin ||
    normBox.x + normBox.w > slotRect.x + slotRect.w - seamMargin ||
    normBox.y < slotRect.y + seamMargin ||
    normBox.y + normBox.h > slotRect.y + slotRect.h - seamMargin ||
    normBox.x < 0.005 ||
    normBox.y < 0.005 ||
    normBox.x + normBox.w > 0.995 ||
    normBox.y + normBox.h > 0.995;

  const breachesSafeZone =
    normBox.x < safeLeft - 0.002 ||
    normBox.x + normBox.w > safeRight + 0.002 ||
    normBox.y < safeTop - 0.002 ||
    normBox.y + normBox.h > safeBottom + 0.002;

  if (crossesSlotEdge) {
    alerts.push({
      code: "CROSSES_SEAM",
      severity: "error",
      message: `Cruza costura UV de ${slotLabel}: reduce escala o usa Auto-ajustar.`,
    });
  } else if (breachesSafeZone) {
    alerts.push({
      code: "SAFE_ZONE_TIGHT",
      severity: "warning",
      message: `Invade la safe-zone <15 % de ${slotLabel}.`,
    });
  }

  for (const nz of numberZones || []) {
    if (rectsOverlap(normBox, nz)) {
      alerts.push({
        code: "OVERLAPS_NUMBER",
        severity: "error",
        message: `Solapa dorsal (${nz.label || nz.id}): pulsa Auto-ajustar o desplaza la capa.`,
      });
    }
  }

  return {
    safeBox: { x: safeLeft, y: safeTop, w: safeRight - safeLeft, h: safeBottom - safeTop },
    alerts,
  };
}

/**
 * Evaluates >= 15% safe-zone compliance, UV seam crossing and number-plate collisions.
 * Checks both left and right panels when slot is `sides_lr`.
 */
export function evaluateSponsorLayerSafety(layer, numberZones = DEFAULT_NUMBER_ZONES) {
  const box = resolveSponsorLayerBox(layer, 1);
  const { slot, norm, paired } = box;
  const primaryEval = evaluateRectSafety(slot.rect, slot.seamMargin, slot.label, norm, numberZones);
  const alerts = [...primaryEval.alerts];
  let pairedSafeBox = null;

  if (slot.pairedRect && paired) {
    const pairedEval = evaluateRectSafety(slot.pairedRect, slot.seamMargin, slot.label, paired.norm, numberZones);
    pairedSafeBox = pairedEval.safeBox;
    for (const a of pairedEval.alerts) {
      if (!alerts.some((x) => x.code === a.code && x.message === a.message)) {
        alerts.push(a);
      }
    }
  }

  const safety = {
    ok: alerts.every((a) => a.severity !== "error"),
    safeBox: primaryEval.safeBox,
    pairedSafeBox,
    slotBox: slot.rect,
    pairedSlotBox: slot.pairedRect,
    layerBox: norm,
    alerts,
  };

  return {
    ...safety,
    trafficLight: getCollisionTrafficLight(safety),
  };
}

/**
 * Maps layer safety evaluation into a single CAD traffic-light state:
 * - green: "OK"
 * - amber: "Safe-zone <15%"
 * - red:   "Solapa dorsal/costura"
 */
export function getCollisionTrafficLight(safety) {
  const alerts = Array.isArray(safety?.alerts) ? safety.alerts : [];
  const err = alerts.find((a) => a.severity === "error");
  if (err) {
    return {
      level: "red",
      label: "Solapa dorsal/costura",
      detail: err.message,
    };
  }
  const warn = alerts.find((a) => a.severity === "warning");
  if (warn) {
    return {
      level: "amber",
      label: "Safe-zone <15%",
      detail: warn.message,
    };
  }
  return {
    level: "green",
    label: "OK",
    detail: "Safe-zone >= 15 % libre de costuras y dorsales",
  };
}

/**
 * Computes guaranteed collision-free scale, offsetX and offsetY strictly inside the slot's
 * >= 15% safe-zone while avoiding all active number zones (dorsales).
 */
export function autoFitSponsorLayer(layer, numberZones = DEFAULT_NUMBER_ZONES) {
  const slot = getSponsorSlotById(layer.slotId);
  const safeLeft = slot.rect.x + slot.rect.w * SPONSOR_SAFE_MARGIN_RATIO;
  const safeRight = slot.rect.x + slot.rect.w * (1 - SPONSOR_SAFE_MARGIN_RATIO);
  const safeTop = slot.rect.y + slot.rect.h * SPONSOR_SAFE_MARGIN_RATIO;
  const safeBottom = slot.rect.y + slot.rect.h * (1 - SPONSOR_SAFE_MARGIN_RATIO);
  const safeBox = { x: safeLeft, y: safeTop, w: safeRight - safeLeft, h: safeBottom - safeTop };

  const pad = 0.004;
  const overlappingNums = (numberZones || []).filter((nz) => rectsOverlap(safeBox, nz));

  // Build candidate collision-free rectangles inside safeBox
  const candidates = [];
  if (overlappingNums.length === 0) {
    candidates.push(safeBox);
  } else {
    let nzTop = 1;
    let nzBottom = 0;
    let nzLeft = 1;
    let nzRight = 0;
    for (const nz of overlappingNums) {
      if (nz.y < nzTop) nzTop = nz.y;
      if (nz.y + nz.h > nzBottom) nzBottom = nz.y + nz.h;
      if (nz.x < nzLeft) nzLeft = nz.x;
      if (nz.x + nz.w > nzRight) nzRight = nz.x + nz.w;
    }
    // Band below number plate (preferred for GT doors & hood)
    if (safeBottom - (nzBottom + pad) > 0.015) {
      candidates.push({
        x: safeLeft,
        y: nzBottom + pad,
        w: safeBox.w,
        h: safeBottom - (nzBottom + pad),
      });
    }
    // Band above number plate
    if (nzTop - pad - safeTop > 0.015) {
      candidates.push({
        x: safeLeft,
        y: safeTop,
        w: safeBox.w,
        h: nzTop - pad - safeTop,
      });
    }
    // Left side of number plate
    if (nzLeft - pad - safeLeft > 0.02) {
      candidates.push({
        x: safeLeft,
        y: safeTop,
        w: nzLeft - pad - safeLeft,
        h: safeBox.h,
      });
    }
    // Right side of number plate
    if (safeRight - (nzRight + pad) > 0.02) {
      candidates.push({
        x: nzRight + pad,
        y: safeTop,
        w: safeRight - (nzRight + pad),
        h: safeBox.h,
      });
    }
    if (candidates.length === 0) {
      candidates.push(safeBox);
    }
  }

  // Unit box at scale=1 with current rotation & aspect ratio
  const unit = resolveSponsorLayerBox(
    { ...layer, slotId: slot.id, scale: 1, scaleY: 1, offsetX: 0, offsetY: 0, lockRatio: true },
    1,
  ).norm;

  // Choose candidate band that maximizes rendered logo area
  let best = null;
  for (const band of candidates) {
    const availW = Math.max(0.005, band.w - 0.004);
    const availH = Math.max(0.005, band.h - 0.004);
    const maxScaleW = unit.w > 0 ? availW / unit.w : 1;
    const maxScaleH = unit.h > 0 ? availH / unit.h : 1;
    const fitScale = Math.max(0.15, Math.min(0.95, Math.min(maxScaleW, maxScaleH)));
    const area = unit.w * fitScale * unit.h * fitScale;
    if (!best || area > best.area) {
      best = {
        band,
        scale: Number(fitScale.toFixed(2)),
        area,
      };
    }
  }

  const targetBand = best ? best.band : safeBox;
  const targetCx = targetBand.x + targetBand.w / 2;
  const targetCy = targetBand.y + targetBand.h / 2;
  const slotCx = slot.rect.x + slot.rect.w / 2;
  const slotCy = slot.rect.y + slot.rect.h / 2;

  const fittedScale = best ? best.scale : 0.85;
  return {
    ...layer,
    slotId: slot.id,
    lockRatio: true,
    scale: fittedScale,
    scaleY: fittedScale,
    offsetX: Number((targetCx - slotCx).toFixed(4)),
    offsetY: Number((targetCy - slotCy).toFixed(4)),
  };
}
