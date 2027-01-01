/**
 * skins.muntru.me · External-AI livery roundtrip (pure, 0 DOM, 0 network).
 *
 * Builds zone definitions from the studio UV maps, an English prompt for an
 * outside image model, size normalization, excluded-zone masking, outline
 * alignment, empty-zone detection, and decal re-application orientation.
 */

export const AI_ZONE_SCHEMA = "mmt-skins-ai-zones-v1";

export const ZONE_COLORS = Object.freeze({
  hood: "#E85D04",
  roof: "#F4A261",
  leftSide: "#2A9D8F",
  rightSide: "#E9C46A",
  rearWing: "#9B5DE5",
  frontBumper: "#00BBF9",
  rearBumper: "#F15BB5",
  mirrors: "#FEE440",
  sunstrip: "#80ED99",
  sponsor: "#FF006E",
  numberPlate: "#6C757D",
  wheels: "#495057",
  excluded: "#1B1F1E",
  background: "#111413",
});

const ZONE_KEY_MAP = Object.freeze({
  hood: "hood",
  roof: "roof",
  left_side: "leftSide",
  leftSide: "leftSide",
  right_side: "rightSide",
  rightSide: "rightSide",
  rear_wing: "rearWing",
  rearWing: "rearWing",
  front_bumper: "frontBumper",
  frontBumper: "frontBumper",
  rear_bumper: "rearBumper",
  rearBumper: "rearBumper",
  mirrors: "mirrors",
  sunstrip: "sunstrip",
});

const PAINT_ZONE_IDS = Object.freeze([
  "hood",
  "roof",
  "leftSide",
  "rightSide",
  "rearWing",
  "frontBumper",
  "rearBumper",
  "mirrors",
  "sunstrip",
]);

export function parseNativeResolution(raw, fallback = 2048) {
  const m = String(raw || "").match(/(\d+)\s*[x×]\s*(\d+)/i);
  const w = m ? Number(m[1]) : fallback;
  const h = m ? Number(m[2]) : fallback;
  return {
    width: Number.isFinite(w) && w > 0 ? w : fallback,
    height: Number.isFinite(h) && h > 0 ? h : fallback,
  };
}

function clamp01(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function rectFromUv(raw, canvasW, canvasH) {
  if (!raw || typeof raw !== "object") return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const w = Number(raw.width ?? raw.w);
  const h = Number(raw.height ?? raw.h);
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const alreadyNorm = x <= 1.05 && y <= 1.05 && w <= 1.05 && h <= 1.05;
  const nx = alreadyNorm ? x : x / canvasW;
  const ny = alreadyNorm ? y : y / canvasH;
  const nw = alreadyNorm ? w : w / canvasW;
  const nh = alreadyNorm ? h : h / canvasH;
  if (nw > 0.92 && nh > 0.92) return null;
  return {
    x: Number(clamp01(nx).toFixed(4)),
    y: Number(clamp01(ny).toFixed(4)),
    w: Number(clamp01(nw).toFixed(4)),
    h: Number(clamp01(nh).toFixed(4)),
    rotation: Number.isFinite(Number(raw.rotation)) ? Number(raw.rotation) : 0,
    mirrorX: Boolean(raw.mirror_x || raw.flip_horizontal_logo),
  };
}

function defaultOrientation(id, rotation, mirrorX) {
  if (id === "rightSide") {
    return {
      rotation: Number.isFinite(rotation) ? rotation : 180,
      mirroredInUv: true,
      reading: "Right-side panel is rotated 180° in iRacing UV space. Do not paint text or logos.",
    };
  }
  if (id === "leftSide") {
    return {
      rotation: Number.isFinite(rotation) ? rotation : 0,
      mirroredInUv: mirrorX || false,
      reading:
        "Left-side text and logos are mirrored in UV space relative to the 3D car. Do not paint text or logos; the studio re-applies them upright.",
    };
  }
  if (id === "hood" || id === "roof" || id === "frontBumper" || id === "rearBumper") {
    return {
      rotation: Number.isFinite(rotation) ? rotation : 90,
      mirroredInUv: Boolean(mirrorX),
      reading: "This panel is rotated on the UV sheet. Paint only colors and patterns.",
    };
  }
  return {
    rotation: Number.isFinite(rotation) ? rotation : 0,
    mirroredInUv: Boolean(mirrorX),
    reading: "Paint only colors and patterns inside this zone.",
  };
}

/**
 * Builds a per-car zone definition from a bundled UV map JSON.
 */
export function buildZoneDefinitionFromUvMap(uv, extras = {}) {
  const src = uv && typeof uv === "object" ? uv : {};
  const size = parseNativeResolution(src.native_resolution, extras.size || 2048);
  const zonesIn = src.zones && typeof src.zones === "object" ? src.zones : {};
  const zones = [];

  const pushZone = (id, raw, role) => {
    const rect = rectFromUv(raw, size.width, size.height);
    if (!rect) return;
    const orient = defaultOrientation(id, rect.rotation, rect.mirrorX);
    zones.push({
      id,
      role,
      label: extras.labels?.[id] || id,
      color: ZONE_COLORS[id] || ZONE_COLORS.sponsor,
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      rotation: orient.rotation,
      mirroredInUv: orient.mirroredInUv,
      reading: orient.reading,
      excluded: role === "excluded",
    });
  };

  for (const [rawKey, id] of Object.entries(ZONE_KEY_MAP)) {
    if (rawKey === "rear_wing" || rawKey === "rearWing") continue;
    if (zonesIn[rawKey]) pushZone(id, zonesIn[rawKey], "paint");
  }
  const wing = zonesIn.rear_wing?.top_plane || zonesIn.rearWing;
  if (wing) pushZone("rearWing", wing, "paint");

  const sponsors = Array.isArray(zonesIn.sponsor_blocks) ? zonesIn.sponsor_blocks : [];
  sponsors.forEach((block, i) => {
    const rect = rectFromUv(block, size.width, size.height);
    if (!rect) return;
    zones.push({
      id: String(block.id || `sponsor_${i + 1}`),
      role: "sponsor",
      label: String(block.label || block.id || `Sponsor ${i + 1}`),
      color: ZONE_COLORS.sponsor,
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      rotation: rect.rotation || 0,
      mirroredInUv: false,
      reading: "Sponsor area: paint only the base color. Logos are re-applied by the studio.",
      excluded: false,
    });
  });

  const plates = Array.isArray(src.restricted_number_plates) ? src.restricted_number_plates : [];
  plates.forEach((plate, i) => {
    const rect = rectFromUv(plate, size.width, size.height);
    if (!rect) return;
    zones.push({
      id: String(plate.id || `numberPlate_${i + 1}`),
      role: "excluded",
      label: String(plate.label || `Number plate ${i + 1}`),
      color: ZONE_COLORS.numberPlate,
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      rotation: rect.rotation || 0,
      mirroredInUv: false,
      reading: "Excluded iRacing number plate. Leave untouched.",
      excluded: true,
    });
  });

  return {
    schema: AI_ZONE_SCHEMA,
    carSlug: String(src.car_slug || extras.carSlug || "unknown"),
    carName: String(src.car_name || extras.carName || src.car_slug || "iRacing car"),
    nativeResolution: `${size.width}x${size.height}`,
    width: size.width,
    height: size.height,
    source: extras.source || "uv-map",
    orientation: {
      thisSideUp: "top",
      front: "left",
      rear: "right",
      left: "bottom",
      right: "top",
      note: "iRacing UV sheet: nose/front is on the LEFT, rear on the RIGHT. Left side sits toward the BOTTOM and reads at 0°. Right side sits toward the TOP and is rotated 180°. Text and logos on the left side are mirrored in UV space. THIS SIDE UP.",
    },
    zones,
  };
}

/** Fallback definition from the studio's normalized ZoneRect map. */
export function buildZoneDefinitionFromRects(carSlug, carName, rects, size = 2048) {
  const zones = [];
  const src = rects && typeof rects === "object" ? rects : {};
  for (const id of [...PAINT_ZONE_IDS, "numberPlateLeft", "numberPlateRight"]) {
    const z = src[id];
    if (!z) continue;
    const excluded = id === "numberPlateLeft" || id === "numberPlateRight" || Boolean(z.restricted);
    const mapped = id.startsWith("numberPlate") ? "numberPlate" : id;
    const orient = defaultOrientation(id, id === "rightSide" ? 180 : 0, false);
    zones.push({
      id,
      role: excluded ? "excluded" : "paint",
      label: z.label || id,
      color: ZONE_COLORS[mapped] || ZONE_COLORS.excluded,
      x: clamp01(z.x),
      y: clamp01(z.y),
      w: clamp01(z.w),
      h: clamp01(z.h),
      rotation: orient.rotation,
      mirroredInUv: orient.mirroredInUv,
      reading: orient.reading,
      excluded,
    });
  }
  return {
    schema: AI_ZONE_SCHEMA,
    carSlug: String(carSlug || "unknown"),
    carName: String(carName || carSlug || "iRacing car"),
    nativeResolution: `${size}x${size}`,
    width: size,
    height: size,
    source: "archetype",
    orientation: {
      thisSideUp: "top",
      front: "left",
      rear: "right",
      left: "bottom",
      right: "top",
      note: "iRacing UV sheet: nose/front is on the LEFT, rear on the RIGHT. Left side sits toward the BOTTOM. Right side sits toward the TOP and is rotated 180°. Text and logos on the left side are mirrored in UV space. THIS SIDE UP.",
    },
    zones,
  };
}

export function paintZones(def) {
  return (def?.zones || []).filter((z) => z && !z.excluded && z.role !== "excluded");
}

export function excludedZones(def) {
  return (def?.zones || []).filter((z) => z && (z.excluded || z.role === "excluded"));
}

function sanitizeStyle(style) {
  return String(style || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 800);
}

/**
 * English prompt for an external image model. UI chrome is translated separately.
 */
export function buildExternalAiPrompt({
  style = "",
  carName = "iRacing car",
  carSlug = "",
  width = 2048,
  height = 2048,
  zones = [],
} = {}) {
  const look = sanitizeStyle(style) || "clean factory racing livery with two or three team colors and simple geometric panels";
  const zoneLines = (Array.isArray(zones) ? zones : [])
    .map((z) => {
      const tag = z.excluded ? "EXCLUDED" : z.role === "sponsor" ? "SPONSOR AREA" : "PAINT";
      return `- ${z.id} [${tag}] color ${z.color} box x=${z.x} y=${z.y} w=${z.w} h=${z.h} rot=${z.rotation}°`;
    })
    .join("\n");

  return [
    `You are painting a flat iRacing UV paint template for ${carName}${carSlug ? ` (${carSlug})` : ""}.`,
    `Output a single PNG of exactly ${width}x${height} pixels, aligned 1:1 with the supplied template and zone map.`,
    "",
    "STYLE (base livery only):",
    look,
    "",
    "HARD RULES:",
    "1. Paint ONLY the base livery: colors, stripes, fades, and patterns inside the marked paint zones.",
    "2. Keep the exact canvas size and alignment 1:1 with the template. Do not crop, pad, rotate, or reframe.",
    "3. Do NOT add any text, numbers, driver names, logos, badges, or decals. The studio re-applies those later in the correct orientation.",
    "4. Keep every EXCLUDED area untouched: number plates, wheels, glass, lights, and any region outside the paint zones.",
    "5. No perspective, no 3D rendering, no car photo, no shadows of a real vehicle, no mockup. Flat UV sheet only.",
    "6. THIS SIDE UP. Front/nose is on the LEFT of the sheet, rear on the RIGHT. Left side is toward the BOTTOM. Right side is toward the TOP and is rotated 180°.",
    "7. Text and logos on the left side are mirrored in UV space. Because you must not paint any text or logos, leave those panels as paint only.",
    "8. Follow the zone map colors as region guides; the final paint should look like a real livery, not like the flat zone-map colors unless the style asks for them.",
    "",
    "ZONES:",
    zoneLines || "- Use the companion zone map PNG.",
    "",
    "Return only the finished UV paint image.",
  ].join("\n");
}

export function createPixelBuffer(width, height, fill = [0, 0, 0, 255]) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = fill[3] ?? 255;
  }
  return { width: w, height: h, data };
}

export function clonePixelBuffer(src) {
  return { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
}

function hexToRgb(hex) {
  const s = String(hex || "#000000").replace("#", "");
  const n = s.length === 3 ? s.split("").map((c) => c + c).join("") : s.padEnd(6, "0");
  return [parseInt(n.slice(0, 2), 16) || 0, parseInt(n.slice(2, 4), 16) || 0, parseInt(n.slice(4, 6), 16) || 0];
}

export function fillNormRect(buf, zone, rgba) {
  const x0 = Math.max(0, Math.floor(zone.x * buf.width));
  const y0 = Math.max(0, Math.floor(zone.y * buf.height));
  const x1 = Math.min(buf.width, Math.ceil((zone.x + zone.w) * buf.width));
  const y1 = Math.min(buf.height, Math.ceil((zone.y + zone.h) * buf.height));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * buf.width + x) * 4;
      buf.data[i] = rgba[0];
      buf.data[i + 1] = rgba[1];
      buf.data[i + 2] = rgba[2];
      buf.data[i + 3] = rgba[3] ?? 255;
    }
  }
  return buf;
}

export function rasterizeZoneMap(def, size) {
  const w = size || def.width || 2048;
  const h = size || def.height || 2048;
  const buf = createPixelBuffer(w, h, [...hexToRgb(ZONE_COLORS.background), 255]);
  for (const z of paintZones(def)) {
    fillNormRect(buf, z, [...hexToRgb(z.color), 255]);
  }
  for (const z of excludedZones(def)) {
    fillNormRect(buf, z, [...hexToRgb(z.color || ZONE_COLORS.numberPlate), 255]);
  }
  return buf;
}

export function rasterizePaintTemplate(def, size) {
  const w = size || def.width || 2048;
  const h = size || def.height || 2048;
  const buf = createPixelBuffer(w, h, [28, 32, 31, 255]);
  for (const z of paintZones(def)) {
    fillNormRect(buf, z, [46, 52, 50, 255]);
  }
  for (const z of excludedZones(def)) {
    fillNormRect(buf, z, [18, 20, 19, 255]);
  }
  return buf;
}

/**
 * Resize plan: always target the template size. Warn when aspect ratios differ.
 * UV sheets must fill the canvas, so the image is stretched to the exact size.
 */
export function planSizeNormalization(srcW, srcH, targetW, targetH) {
  const sw = Math.max(1, Math.round(Number(srcW) || 1));
  const sh = Math.max(1, Math.round(Number(srcH) || 1));
  const tw = Math.max(1, Math.round(Number(targetW) || 2048));
  const th = Math.max(1, Math.round(Number(targetH) || 2048));
  const srcAspect = sw / sh;
  const dstAspect = tw / th;
  const aspectDelta = Math.abs(srcAspect - dstAspect) / dstAspect;
  return {
    srcWidth: sw,
    srcHeight: sh,
    width: tw,
    height: th,
    resized: sw !== tw || sh !== th,
    aspectDiffers: aspectDelta > 0.02,
    aspectDelta: Number(aspectDelta.toFixed(4)),
    mode: "stretch-to-template",
  };
}

export function resizePixelBuffer(src, targetW, targetH) {
  const plan = planSizeNormalization(src.width, src.height, targetW, targetH);
  if (!plan.resized) return { buffer: clonePixelBuffer(src), plan };
  const out = createPixelBuffer(plan.width, plan.height);
  for (let y = 0; y < plan.height; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y + 0.5) * src.height / plan.height));
    for (let x = 0; x < plan.width; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x + 0.5) * src.width / plan.width));
      const si = (sy * src.width + sx) * 4;
      const di = (y * plan.width + x) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = src.data[si + 3];
    }
  }
  return { buffer: out, plan };
}

function luminance(data, i) {
  return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
}

function edgeMask(buf, threshold = 28) {
  const { width: w, height: h, data } = buf;
  const mask = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      const gx = Math.abs(luminance(data, i + 4) - luminance(data, i - 4));
      const gy = Math.abs(luminance(data, i + w * 4) - luminance(data, i - w * 4));
      if (gx + gy >= threshold) mask[y * w + x] = 1;
    }
  }
  return mask;
}

function maskBounds(mask, w, h) {
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      count++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!count) return null;
  return { minX, minY, maxX, maxY, count, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function contentBounds(buf, delta = 18) {
  const { width: w, height: h, data } = buf;
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  let br = 0, bg = 0, bb = 0;
  for (const i of corners) {
    br += data[i];
    bg += data[i + 1];
    bb += data[i + 2];
  }
  br /= 4; bg /= 4; bb /= 4;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dist = Math.abs(data[i] - br) + Math.abs(data[i + 1] - bg) + Math.abs(data[i + 2] - bb);
      if (dist >= delta) mask[y * w + x] = 1;
    }
  }
  return maskBounds(mask, w, h);
}

/**
 * Optional outline alignment: if the AI sheet is slightly shifted versus the
 * template content bounds, translate it back. Skips wild mismatches.
 */
export function alignToTemplateOutline(src, template, { maxShift = 0.08 } = {}) {
  if (!src || !template || src.width !== template.width || src.height !== template.height) {
    return { buffer: src, aligned: false, dx: 0, dy: 0, reason: "size-mismatch" };
  }
  const a = contentBounds(src) || maskBounds(edgeMask(src), src.width, src.height);
  const b = contentBounds(template) || maskBounds(edgeMask(template), template.width, template.height);
  if (!a || !b) return { buffer: clonePixelBuffer(src), aligned: false, dx: 0, dy: 0, reason: "no-outline" };
  const dx = Math.round(b.cx - a.cx);
  const dy = Math.round(b.cy - a.cy);
  const maxPx = Math.max(src.width, src.height) * maxShift;
  const srcW = Math.max(1, a.maxX - a.minX);
  const srcH = Math.max(1, a.maxY - a.minY);
  const dstW = Math.max(1, b.maxX - b.minX);
  const dstH = Math.max(1, b.maxY - b.minY);
  if (Math.abs(srcW - dstW) / dstW > 0.08 || Math.abs(srcH - dstH) / dstH > 0.08) {
    return { buffer: clonePixelBuffer(src), aligned: false, dx, dy, reason: "outline-size-differs" };
  }
  if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
    return { buffer: clonePixelBuffer(src), aligned: false, dx: 0, dy: 0, reason: "already-aligned" };
  }
  if (Math.abs(dx) > maxPx || Math.abs(dy) > maxPx) {
    return { buffer: clonePixelBuffer(src), aligned: false, dx, dy, reason: "shift-too-large" };
  }
  const out = createPixelBuffer(src.width, src.height, [0, 0, 0, 255]);
  for (let y = 0; y < src.height; y++) {
    const sy = y - dy;
    if (sy < 0 || sy >= src.height) continue;
    for (let x = 0; x < src.width; x++) {
      const sx = x - dx;
      if (sx < 0 || sx >= src.width) continue;
      const si = (sy * src.width + sx) * 4;
      const di = (y * src.width + x) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = src.data[si + 3];
    }
  }
  return { buffer: out, aligned: true, dx, dy, reason: "translated" };
}

function pointInZone(nx, ny, z) {
  return nx >= z.x && ny >= z.y && nx < z.x + z.w && ny < z.y + z.h;
}

/**
 * Restore excluded pixels from the original template. Also restores pixels
 * that sit outside every paint/sponsor zone (wheels, gutters, unused UV).
 */
export function maskExcludedZones(ai, template, def) {
  if (!ai || !template || ai.width !== template.width || ai.height !== template.height) {
    throw new Error("AI image and template must share the same size before masking.");
  }
  const out = clonePixelBuffer(ai);
  const zones = paintZones(def);
  const excluded = excludedZones(def);
  let restored = 0;
  for (let y = 0; y < out.height; y++) {
    const ny = (y + 0.5) / out.height;
    for (let x = 0; x < out.width; x++) {
      const nx = (x + 0.5) / out.width;
      const inPaint = zones.some((z) => pointInZone(nx, ny, z));
      const inExcluded = excluded.some((z) => pointInZone(nx, ny, z));
      const i = (y * out.width + x) * 4;
      const templateTransparent = template.data[i + 3] < 16;
      if (inExcluded || !inPaint || templateTransparent) {
        out.data[i] = template.data[i];
        out.data[i + 1] = template.data[i + 1];
        out.data[i + 2] = template.data[i + 2];
        out.data[i + 3] = template.data[i + 3];
        restored++;
      }
    }
  }
  return { buffer: out, restored };
}

export function zonePixelStats(buf, zone) {
  const insetX = Math.max(1, Math.floor(zone.w * buf.width * 0.08));
  const insetY = Math.max(1, Math.floor(zone.h * buf.height * 0.08));
  const x0 = Math.max(0, Math.floor(zone.x * buf.width) + insetX);
  const y0 = Math.max(0, Math.floor(zone.y * buf.height) + insetY);
  let x1 = Math.min(buf.width, Math.ceil((zone.x + zone.w) * buf.width) - insetX);
  let y1 = Math.min(buf.height, Math.ceil((zone.y + zone.h) * buf.height) - insetY);
  if (x1 <= x0 || y1 <= y0) {
    x1 = Math.min(buf.width, Math.ceil((zone.x + zone.w) * buf.width));
    y1 = Math.min(buf.height, Math.ceil((zone.y + zone.h) * buf.height));
  }
  let n = 0;
  let sum = 0;
  let sumSq = 0;
  let sat = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * buf.width + x) * 4;
      const r = buf.data[i];
      const g = buf.data[i + 1];
      const b = buf.data[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += lum;
      sumSq += lum * lum;
      sat += Math.max(r, g, b) - Math.min(r, g, b);
      n++;
    }
  }
  if (!n) return { mean: 0, variance: 0, saturation: 0, samples: 0 };
  const mean = sum / n;
  return {
    mean,
    variance: Math.max(0, sumSq / n - mean * mean),
    saturation: sat / n,
    samples: n,
  };
}

/** Zones whose paint is nearly flat / unchanged versus the blank template. */
export function detectEmptyZones(painted, template, def, { varianceMax = 18, deltaMax = 10 } = {}) {
  const empty = [];
  for (const z of paintZones(def)) {
    if (z.role === "sponsor") continue;
    const a = zonePixelStats(painted, z);
    const b = template ? zonePixelStats(template, z) : { mean: 0, variance: 0 };
    const similar = Math.abs(a.mean - b.mean) <= deltaMax && a.variance <= varianceMax;
    const flat = a.variance <= varianceMax && a.saturation < 12;
    if (similar || flat) empty.push({ id: z.id, label: z.label, reason: similar ? "matches-template" : "flat-fill" });
  }
  return empty;
}

const wrap360 = (deg) => ((Number(deg) % 360) + 360) % 360;

export function uprightTextRotation(zoneId, rotDeg) {
  const r = wrap360(rotDeg);
  if (zoneId === "leftSide") return r > 90 && r < 270 ? wrap360(r + 180) : r;
  if (zoneId === "rightSide") return r < 90 || r > 270 ? wrap360(r + 180) : r;
  return r;
}

function nearestSide(decal, zones) {
  const left = zones.leftSide;
  const right = zones.rightSide;
  if (!left || !right) return decal.zoneHint || null;
  if (decal.zoneHint === "leftSide" || decal.zoneHint === "rightSide") return decal.zoneHint;
  const lCy = left.y + left.h * 0.5;
  const rCy = right.y + right.h * 0.5;
  return Math.abs(decal.y - lCy) <= Math.abs(decal.y - rCy) ? "leftSide" : "rightSide";
}

/**
 * Re-applies stored project decals with the studio's UV orientation rules:
 * left side stays ~0°, right side ~180°, mirrorX copies across stacked sides
 * with +180° and without flipping lettering.
 */
export function reapplyDecalOrientation(decals, zoneRects) {
  const zones = zoneRects && typeof zoneRects === "object" ? zoneRects : {};
  const list = Array.isArray(decals) ? decals : [];
  const out = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const zoneHint = raw.zoneHint || nearestSide(raw, zones);
    const rotation = raw.kind === "text" ? uprightTextRotation(zoneHint, raw.rotation || 0) : Number(raw.rotation) || 0;
    const base = {
      ...raw,
      zoneHint,
      rotation,
      flipX: raw.kind === "text" ? false : Boolean(raw.flipX),
    };
    out.push(base);
    if (!raw.mirrorX) continue;
    const left = zones.leftSide;
    const right = zones.rightSide;
    if (!left || !right) {
      out.push({
        ...base,
        id: `${raw.id || "decal"}_mirror`,
        x: 1 - Number(raw.x || 0),
        rotation: wrap360(-(raw.rotation || 0)),
        mirroredCopy: true,
      });
      continue;
    }
    const onLeft = zoneHint !== "rightSide";
    const srcZ = onLeft ? left : right;
    const dstZ = onLeft ? right : left;
    const relU = srcZ.w > 0.001 ? Math.max(0, Math.min(1, (raw.x - srcZ.x) / srcZ.w)) : 0.5;
    const relV = srcZ.h > 0.001 ? Math.max(0, Math.min(1, (raw.y - srcZ.y) / srcZ.h)) : 0.5;
    const mirroredRot = raw.kind === "text"
      ? uprightTextRotation(onLeft ? "rightSide" : "leftSide", (Number(raw.rotation) || 0) + 180)
      : wrap360((Number(raw.rotation) || 0) + 180);
    out.push({
      ...base,
      id: `${raw.id || "decal"}_mirror`,
      x: dstZ.x + relU * dstZ.w,
      y: dstZ.y + (1 - relV) * dstZ.h,
      rotation: mirroredRot,
      zoneHint: onLeft ? "rightSide" : "leftSide",
      flipX: false,
      mirroredCopy: true,
    });
  }
  return out;
}

export function zoneRectsFromDefinition(def) {
  const out = {};
  for (const z of def?.zones || []) {
    if (PAINT_ZONE_IDS.includes(z.id) || z.id === "numberPlateLeft" || z.id === "numberPlateRight") {
      out[z.id] = { key: z.id, label: z.label, x: z.x, y: z.y, w: z.w, h: z.h, restricted: Boolean(z.excluded) };
    }
  }
  if (!out.numberPlateLeft || !out.numberPlateRight) {
    const plates = excludedZones(def);
    if (!out.numberPlateLeft && plates[0]) {
      out.numberPlateLeft = { key: "numberPlateLeft", label: plates[0].label, x: plates[0].x, y: plates[0].y, w: plates[0].w, h: plates[0].h, restricted: true };
    }
    if (!out.numberPlateRight && plates[1]) {
      out.numberPlateRight = { key: "numberPlateRight", label: plates[1].label, x: plates[1].x, y: plates[1].y, w: plates[1].w, h: plates[1].h, restricted: true };
    }
  }
  return out;
}

/** Programmatic AI-like base paint: zone colors plus a diagonal stripe, no text. */
export function generateSampleAiPaint(def, size, { skip = [] } = {}) {
  const w = size || def.width || 2048;
  const buf = rasterizePaintTemplate(def, w);
  const skipSet = new Set(skip);
  for (const z of paintZones(def)) {
    if (skipSet.has(z.id)) continue;
    const rgb = hexToRgb(z.color);
    fillNormRect(buf, z, [...rgb, 255]);
  }
  for (const z of paintZones(def)) {
    if (skipSet.has(z.id)) continue;
    const x0 = Math.max(0, Math.floor(z.x * buf.width));
    const y0 = Math.max(0, Math.floor(z.y * buf.height));
    const x1 = Math.min(buf.width, Math.ceil((z.x + z.w) * buf.width));
    const y1 = Math.min(buf.height, Math.ceil((z.y + z.h) * buf.height));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        if ((x + y) % 46 < 8) {
          const i = (y * buf.width + x) * 4;
          buf.data[i] = Math.min(255, buf.data[i] + 28);
          buf.data[i + 1] = Math.min(255, buf.data[i + 1] + 28);
          buf.data[i + 2] = Math.min(255, buf.data[i + 2] + 28);
        }
      }
    }
  }
  return buf;
}

export function estimateLabelWidth(text, fontSize) {
  return String(text || "").length * Number(fontSize || 12) * 0.62;
}

function rectsOverlap(a, b, pad = 2) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function rectInside(inner, outer, pad = 0) {
  return (
    inner.x >= outer.x + pad &&
    inner.y >= outer.y + pad &&
    inner.x + inner.w <= outer.x + outer.w - pad &&
    inner.y + inner.h <= outer.y + outer.h - pad
  );
}

function clampBox(box, size) {
  const w = Math.max(1, Math.min(box.w, size));
  const h = Math.max(1, Math.min(box.h, size));
  return {
    ...box,
    w,
    h,
    x: Math.max(0, Math.min(size - w, box.x)),
    y: Math.max(0, Math.min(size - h, box.y)),
  };
}

function zonePixelBox(zone, size) {
  return {
    id: zone.id,
    x: zone.x * size,
    y: zone.y * size,
    w: zone.w * size,
    h: zone.h * size,
  };
}

function overlapsAny(box, list, pad = 2) {
  return list.some((other) => rectsOverlap(box, other, pad));
}

function placeMarker(zoneBox, text, placed, size) {
  const maxSide = Math.max(8, Math.min(zoneBox.w, zoneBox.h) - 4);
  let fontSize = Math.max(9, Math.min(26, Math.floor(maxSide * 0.34)));
  let side = Math.min(maxSide, Math.max(fontSize + 8, estimateLabelWidth(text, fontSize) + 10));
  const inset = 3;
  const candidates = [];
  const cx = zoneBox.x + (zoneBox.w - side) / 2;
  const cy = zoneBox.y + (zoneBox.h - side) / 2;
  candidates.push({ x: cx, y: cy });
  candidates.push({ x: zoneBox.x + inset, y: zoneBox.y + inset });
  candidates.push({ x: zoneBox.x + zoneBox.w - side - inset, y: zoneBox.y + inset });
  candidates.push({ x: zoneBox.x + inset, y: zoneBox.y + zoneBox.h - side - inset });
  candidates.push({ x: zoneBox.x + zoneBox.w - side - inset, y: zoneBox.y + zoneBox.h - side - inset });
  for (let shrink = 0; shrink < 4; shrink++) {
    for (const c of candidates) {
      const box = clampBox({ x: c.x, y: c.y, w: side, h: side }, size);
      if (rectInside(box, zoneBox, 1) && !overlapsAny(box, placed, 3)) {
        return { box, fontSize: Math.min(fontSize, side - 4) };
      }
    }
    side = Math.max(8, side * 0.82);
    fontSize = Math.max(8, fontSize - 2);
  }
  const fallback = clampBox({ x: cx, y: cy, w: Math.min(side, zoneBox.w - 2), h: Math.min(side, zoneBox.h - 2) }, size);
  return { box: fallback, fontSize: Math.max(8, Math.min(fontSize, fallback.h - 2)) };
}

function occupancyGrid(zoneBoxes, size, cell) {
  const cols = Math.ceil(size / cell);
  const rows = Math.ceil(size / cell);
  const grid = new Uint8Array(cols * rows);
  for (const z of zoneBoxes) {
    const x0 = Math.max(0, Math.floor(z.x / cell));
    const y0 = Math.max(0, Math.floor(z.y / cell));
    const x1 = Math.min(cols - 1, Math.floor((z.x + z.w) / cell));
    const y1 = Math.min(rows - 1, Math.floor((z.y + z.h) / cell));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) grid[y * cols + x] = 1;
    }
  }
  return { grid, cols, rows, cell };
}

function emptyRects(occ, size) {
  const { grid, cols, rows, cell } = occ;
  const seen = new Uint8Array(grid.length);
  const rects = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (grid[i] || seen[i]) continue;
      let x1 = x;
      while (x1 + 1 < cols && !grid[y * cols + x1 + 1] && !seen[y * cols + x1 + 1]) x1++;
      let y1 = y;
      let grow = true;
      while (grow && y1 + 1 < rows) {
        for (let xx = x; xx <= x1; xx++) {
          if (grid[(y1 + 1) * cols + xx] || seen[(y1 + 1) * cols + xx]) {
            grow = false;
            break;
          }
        }
        if (grow) y1++;
      }
      for (let yy = y; yy <= y1; yy++) {
        for (let xx = x; xx <= x1; xx++) seen[yy * cols + xx] = 1;
      }
      rects.push({
        x: x * cell,
        y: y * cell,
        w: Math.min(size, (x1 + 1) * cell) - x * cell,
        h: Math.min(size, (y1 + 1) * cell) - y * cell,
      });
    }
  }
  return rects.sort((a, b) => b.w * b.h - a.w * a.h);
}

function placeInEmpty(text, fontSize, empty, placed, prefer) {
  const w = Math.ceil(estimateLabelWidth(text, fontSize) + 12);
  const h = Math.ceil(fontSize + 10);
  const spots = [];
  for (const r of empty) {
    if (r.w < w + 4 || r.h < h + 4) continue;
    spots.push({ x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h, r });
    spots.push({ x: r.x + 4, y: r.y + 4, w, h, r });
    spots.push({ x: r.x + r.w - w - 4, y: r.y + 4, w, h, r });
    spots.push({ x: r.x + 4, y: r.y + r.h - h - 4, w, h, r });
    spots.push({ x: r.x + r.w - w - 4, y: r.y + r.h - h - 4, w, h, r });
  }
  spots.sort((a, b) => prefer(a) - prefer(b));
  for (const s of spots) {
    const box = { x: s.x, y: s.y, w: s.w, h: s.h };
    if (!overlapsAny(box, placed, 4)) return box;
  }
  return null;
}

/**
 * Layout for the external-AI zone map. Numbered markers stay inside their zone.
 * Orientation hints and the legend sit only in empty margins.
 */
export function layoutZoneMap(def, size = 2048) {
  const canvasSize = Math.max(64, Math.round(Number(size) || 2048));
  const zones = Array.isArray(def?.zones) ? def.zones : [];
  const zoneBoxes = zones.map((z) => zonePixelBox(z, canvasSize));
  const markers = [];
  const placed = [];
  const order = zones
    .map((z, i) => ({ z, i }))
    .sort((a, b) => Number(Boolean(b.z.excluded)) - Number(Boolean(a.z.excluded)));

  for (const { z, i } of order) {
    const text = z.excluded ? "X" : String(i + 1);
    const zoneBox = zoneBoxes[i];
    const fit = placeMarker(zoneBox, text, placed, canvasSize);
    const marker = {
      kind: z.excluded ? "excluded" : "zone",
      n: i + 1,
      id: z.id,
      text,
      label: z.excluded ? `${z.id} · excluded` : z.id,
      fontSize: fit.fontSize,
      zone: zoneBox,
      ...fit.box,
    };
    markers.push(marker);
    placed.push(fit.box);
  }
  markers.sort((a, b) => a.n - b.n);

  const occ = occupancyGrid(zoneBoxes, canvasSize, Math.max(8, Math.round(canvasSize / 64)));
  const empty = emptyRects(occ, canvasSize);
  const legendLines = markers.map((m) => `${m.n}  ${m.label}`);
  legendLines.push("X  excluded number plate");
  const legendCols = legendLines.length > 12 ? 2 : 1;
  const legendRows = Math.ceil(legendLines.length / legendCols);
  let legend = null;
  for (const r of empty) {
    const fontSize = Math.max(10, Math.min(Math.round(canvasSize / 110), Math.floor((r.h - 16) / legendRows) - 4));
    const colW = Math.max(...legendLines.map((line) => estimateLabelWidth(line, fontSize))) + 16;
    const legendW = colW * legendCols + 12;
    const legendH = legendRows * (fontSize + 5) + 14;
    if (r.w < legendW + 8 || r.h < legendH + 8) continue;
    const candidate = { x: r.x + 4, y: r.y + 4, w: legendW, h: legendH, fontSize, cols: legendCols, lines: legendLines };
    if (!overlapsAny(candidate, placed, 4) && !zoneBoxes.some((z) => rectsOverlap(candidate, z, 2))) {
      legend = candidate;
      break;
    }
  }
  if (!legend && empty[0]) {
    const r = empty[0];
    const fontSize = Math.max(9, Math.min(14, Math.floor((r.h - 16) / legendRows) - 3));
    legend = {
      x: r.x + 4,
      y: r.y + 4,
      w: Math.max(40, r.w - 8),
      h: Math.max(40, Math.min(r.h - 8, legendRows * (fontSize + 5) + 14)),
      fontSize,
      cols: legendCols,
      lines: legendLines,
    };
  }
  if (legend) placed.push(legend);

  const orientFont = Math.max(12, Math.round(canvasSize / 90));
  const hints = [
    { id: "thisSideUp", text: "THIS SIDE UP", prefer: (s) => s.y * 4 + Math.abs(s.x + s.w / 2 - canvasSize / 2) },
    { id: "front", text: "FRONT", prefer: (s) => s.x * 4 + Math.abs(s.y + s.h / 2 - canvasSize / 2) },
    { id: "rear", text: "REAR", prefer: (s) => (canvasSize - (s.x + s.w)) * 4 + Math.abs(s.y + s.h / 2 - canvasSize / 2) },
    { id: "left", text: "LEFT", prefer: (s) => (canvasSize - (s.y + s.h)) * 4 + Math.abs(s.x + s.w / 2 - canvasSize / 2) },
    { id: "right", text: "RIGHT", prefer: (s) => s.y * 4 + Math.abs(s.x + s.w / 2 - canvasSize / 2) },
  ];
  const orientation = [];
  for (const hint of hints) {
    const box = placeInEmpty(hint.text, orientFont, empty, placed, hint.prefer);
    if (!box) continue;
    const item = { ...hint, ...box, fontSize: orientFont };
    orientation.push(item);
    placed.push(box);
  }

  return { size: canvasSize, zones: zoneBoxes, markers, legend, orientation };
}

export function zoneMapLabelIssues(layout) {
  const issues = [];
  const size = layout?.size || 0;
  const labels = [
    ...(layout?.markers || []).map((m) => ({ ...m, role: "marker" })),
    ...(layout?.orientation || []).map((m) => ({ ...m, role: "orientation" })),
  ];
  if (layout?.legend) labels.push({ ...layout.legend, role: "legend", id: "legend" });
  for (const label of labels) {
    if (label.x < 0 || label.y < 0 || label.x + label.w > size + 0.01 || label.y + label.h > size + 0.01) {
      issues.push(`${label.id || label.role} exceeds canvas`);
    }
    if (label.role === "marker" && label.zone && !rectInside(label, label.zone, 0)) {
      issues.push(`${label.id} exceeds zone`);
    }
    if (label.role === "orientation") {
      for (const z of layout.zones || []) {
        if (rectsOverlap(label, z, 0)) issues.push(`${label.id} overlaps zone ${z.id}`);
      }
    }
  }
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      if (rectsOverlap(labels[i], labels[j], 0)) {
        issues.push(`${labels[i].id || labels[i].role} overlaps ${labels[j].id || labels[j].role}`);
      }
    }
  }
  return issues;
}

export function compositeOrientedDecals(base, orientedDecals) {
  const out = clonePixelBuffer(base);
  for (const d of orientedDecals || []) {
    const scale = Math.max(0.04, Math.min(0.4, Number(d.scale) || 0.16));
    const bw = Math.max(8, Math.round(scale * out.width));
    const bh = Math.max(6, Math.round(bw * 0.32));
    const cx = Math.round((Number(d.x) || 0.5) * out.width);
    const cy = Math.round((Number(d.y) || 0.5) * out.height);
    const rot = ((Number(d.rotation) || 0) * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const rgb = hexToRgb(d.color || "#ffffff");
    for (let y = -bh; y <= bh; y++) {
      for (let x = -bw; x <= bw; x++) {
        const rx = Math.round(cx + x * cos - y * sin);
        const ry = Math.round(cy + x * sin + y * cos);
        if (rx < 0 || ry < 0 || rx >= out.width || ry >= out.height) continue;
        const i = (ry * out.width + rx) * 4;
        out.data[i] = rgb[0];
        out.data[i + 1] = rgb[1];
        out.data[i + 2] = rgb[2];
        out.data[i + 3] = 255;
      }
    }
  }
  return out;
}
