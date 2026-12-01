import type { FinishType, PaletteConfig, ZoneKey, ZoneRect } from "./types";

export type FreeformShapeType =
  | "bezierRibbon"
  | "aeroPolygon"
  | "aeroFlowCut"
  | "factoryAsymBlock"
  | "precisionPinstripePair"
  | "pinstripe"
  | "gradientWash"
  | "techGrid"
  | "carbonWeave"
  | "splatterBurst"
  | "classicStripe"
  | "chevronSweep";

export type FreeformTargetZone = "full" | ZoneKey;

export interface FreeformVectorShape {
  type: FreeformShapeType;
  target: FreeformTargetZone;
  color: string;
  color2?: string;
  color3?: string;
  opacity?: number;
  points?: Array<[number, number]>; // Normalized 0..1 within target rect
  strokeWidth?: number; // Normalized 0..0.15 of target min dimension
  angleDeg?: number;
  density?: number;
  seed?: number;
}

export interface FreeformVectorRecipe {
  id: string;
  title: string;
  prompt: string;
  seed: number;
  source: "local-vector" | "ai-vector";
  palette: PaletteConfig;
  finish: FinishType;
  shapes: FreeformVectorShape[];
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLOR_KEYWORDS: Array<[RegExp, string]> = [
  [/\b(negro|black|oscuro|dark|stealth|noche|night)\b/i, "#0b0f17"],
  [/\b(carbono|carbon)\b/i, "#141923"],
  [/\b(blanco|white|perla|pearl|nieve)\b/i, "#f4f7fb"],
  [/\b(rojo|red|rosso|carmes[ií]|crimson|ferrari)\b/i, "#dc2626"],
  [/\b(naranja|orange|papaya|mclaren|gulf)\b/i, "#f97316"],
  [/\b(celeste|sky|baby blue)\b/i, "#38bdf8"],
  [/\b(azul|blue|navy|marino|cobalt)\b/i, "#1d4ed8"],
  [/\b(cian|cyan|turquesa|turquoise|aqua)\b/i, "#06b6d4"],
  [/\b(esmeralda|emerald|mmt|menta|mint)\b/i, "#00e699"],
  [/\b(verde|green|lima|lime|aston)\b/i, "#16a34a"],
  [/\b(dorado|oro|gold)\b/i, "#eab308"],
  [/\b(amarillo|yellow|fl[uú]or|neon yellow)\b/i, "#facc15"],
  [/\b(magenta|rosa|pink|fucsia|fuchsia|cyberpunk)\b/i, "#ec4899"],
  [/\b(p[uú]rpura|morado|violeta|purple|vaporwave)\b/i, "#8b5cf6"],
  [/\b(plata|plateado|silver|gris|grey|gray|titanio|titanium)\b/i, "#cbd5e1"],
];

function withNumberContrast(base: { primary: string; secondary: string; accent: string; detail: string }): PaletteConfig {
  const hex = base.primary.replace("#", "");
  const r = parseInt(hex.slice(0, 2) || "11", 16);
  const g = parseInt(hex.slice(2, 4) || "18", 16);
  const b = parseInt(hex.slice(4, 6) || "27", 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return {
    ...base,
    numberColor: lum > 0.55 ? "#0b0f17" : "#ffffff",
    numberBg: lum > 0.55 ? "#ffffff" : "#0b0f17",
  };
}

function extractPaletteFromPrompt(prompt: string, rng: () => number, keepPalette?: PaletteConfig): PaletteConfig {
  if (keepPalette) {
    return { ...keepPalette };
  }
  const p = prompt.toLowerCase();
  // Named motorsport heritage overrides
  if (/\bgulf\b/.test(p)) {
    return withNumberContrast({ primary: "#56b4e9", secondary: "#0f172a", accent: "#f97316", detail: "#ffffff" });
  }
  if (/\bmartini\b/.test(p)) {
    return withNumberContrast({ primary: "#f8fafc", secondary: "#1e3a8a", accent: "#dc2626", detail: "#38bdf8" });
  }
  if (/\bcyberpunk|ne[oó]n\b/.test(p)) {
    return withNumberContrast({ primary: "#090b12", secondary: "#1e1b4b", accent: "#ec4899", detail: "#06b6d4" });
  }
  if (/\bvaporwave|80s|retro\b/.test(p)) {
    return withNumberContrast({ primary: "#180b2e", secondary: "#6d28d9", accent: "#f59e0b", detail: "#22d3ee" });
  }
  if (/\bjdm|drift\b/.test(p)) {
    return withNumberContrast({ primary: "#f8fafc", secondary: "#111827", accent: "#ef4444", detail: "#facc15" });
  }

  const found: string[] = [];
  for (const [rx, hex] of COLOR_KEYWORDS) {
    if (rx.test(p) && !found.includes(hex)) {
      found.push(hex);
    }
  }
  const presets = [
    { primary: "#0c1220", secondary: "#1e293b", accent: "#00e699", detail: "#ffffff" },
    { primary: "#f1f5f9", secondary: "#0f172a", accent: "#ef4444", detail: "#facc15" },
    { primary: "#111827", secondary: "#1d4ed8", accent: "#38bdf8", detail: "#f8fafc" },
    { primary: "#090d14", secondary: "#27272a", accent: "#f97316", detail: "#f8fafc" },
    { primary: "#991b1b", secondary: "#0f172a", accent: "#facc15", detail: "#ffffff" },
    { primary: "#064e3b", secondary: "#090d14", accent: "#a3e635", detail: "#ffffff" },
  ];
  const base = presets[Math.floor(rng() * presets.length)];
  return withNumberContrast({
    primary: found[0] || base.primary,
    secondary: found[1] || base.secondary,
    accent: found[2] || base.accent,
    detail: found[3] || base.detail,
  });
}

function extractFinishFromPrompt(prompt: string, rng: () => number): FinishType {
  const p = prompt.toLowerCase();
  if (/\bcarbono|carbon\b/.test(p)) return "carbon";
  if (/\bmate|matte|stealth\b/.test(p)) return "matte";
  if (/\bsatinado|satin|retro|80s\b/.test(p)) return "satin";
  if (/\bmet[aá]lico|metallic|cromo|plata|oro|dorado|f[aá]brica\b/.test(p)) return "metallic";
  if (/\bbrillo|gloss|cl[aá]sico|gulf|martini\b/.test(p)) return "gloss";
  const all: FinishType[] = ["gloss", "satin", "metallic", "matte", "carbon"];
  return all[Math.floor(rng() * all.length)];
}

/**
 * Generates an unlimited, original freeform vector recipe in pure client JS (0 API tokens).
 * Every prompt + seed produces a distinct composition of Bézier curves, aero polygons,
 * multi-stop gradients, pinstripes, carbon patches, tech grids, and drift splatters.
 */
export function generateFreeformRecipeFromPrompt(
  prompt: string,
  seedOverride?: number,
  keepPalette?: PaletteConfig,
): FreeformVectorRecipe {
  const cleanPrompt = (prompt || "Livery motorsport aerodinámico moderno").trim();
  const seed = typeof seedOverride === "number" ? seedOverride >>> 0 : hashString(`${cleanPrompt}::${Date.now()}`);
  const rng = mulberry32(seed);
  const p = cleanPrompt.toLowerCase();
  const palette = extractPaletteFromPrompt(cleanPrompt, rng, keepPalette);
  const finish = extractFinishFromPrompt(cleanPrompt, rng);
  const shapes: FreeformVectorShape[] = [];

  const wantCarbon = /\bcarbono|carbon|stealth|endurance\b/.test(p);
  const wantClassic = /\bgulf|martini|cl[aá]sico|heritage|franja|stripe|minimal|f[aá]brica\b/.test(p);
  const wantCyber = /\bcyberpunk|ne[oó]n|tech|futur|trama|grid|retro|80s|vaporwave\b/.test(p);
  const wantDrift = /\bdrift|jdm|salpic|splatter|rayo|agresiv|llama|flame\b/.test(p);
  const wantCurves = /\bonda|curva|bezier|fluido|org[aá]nic|suave|din[aá]mic\b/.test(p) || (!wantClassic && rng() > 0.35);

  // 1. Base atmospheric multi-stop gradient wash across full body
  shapes.push({
    type: "gradientWash",
    target: "full",
    color: palette.primary,
    color2: palette.secondary,
    color3: wantCyber ? palette.accent : palette.primary,
    opacity: wantClassic ? 0.28 : 0.62,
    angleDeg: Math.round(rng() * 140 + 15),
  });

  // 2. Classic heritage racing stripes OR dynamic aero polygons
  if (wantClassic) {
    const centerShift = 0.44 + (rng() - 0.5) * 0.08;
    shapes.push({
      type: "classicStripe",
      target: "full",
      color: palette.accent,
      color2: palette.detail,
      opacity: 0.96,
      strokeWidth: 0.08 + rng() * 0.04,
      points: [
        [centerShift, 0],
        [centerShift, 1],
      ],
    });
    shapes.push({
      type: "pinstripe",
      target: "leftSide",
      color: palette.detail,
      color2: palette.accent,
      opacity: 0.92,
      strokeWidth: 0.025,
      points: [
        [0.04, 0.56],
        [0.96, 0.42],
      ],
    });
    shapes.push({
      type: "pinstripe",
      target: "rightSide",
      color: palette.detail,
      color2: palette.accent,
      opacity: 0.92,
      strokeWidth: 0.025,
      points: [
        [0.04, 0.42],
        [0.96, 0.56],
      ],
    });
  } else {
    // 2 to 4 bold aerodynamic polygons sweeping across the chassis
    const polyCount = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < polyCount; i++) {
      const y0 = 0.1 + rng() * 0.65;
      const y1 = Math.max(0.02, Math.min(0.98, y0 + (rng() - 0.5) * 0.45));
      const x0 = rng() * 0.3;
      const x1 = 0.65 + rng() * 0.35;
      shapes.push({
        type: "aeroPolygon",
        target: "full",
        color: i % 2 === 0 ? palette.secondary : palette.accent,
        color2: i % 2 === 0 ? palette.accent : palette.detail,
        opacity: i === 0 ? 0.88 : 0.72,
        points: [
          [x0, y0],
          [x1, y1],
          [Math.min(1, x1 + 0.14), Math.min(1, y1 + 0.18 + rng() * 0.14)],
          [Math.max(0, x0 - 0.08), Math.min(1, y0 + 0.22 + rng() * 0.12)],
        ],
      });
    }
  }

  // 3. Flowing Bézier ribbons (organic aero flow)
  if (wantCurves) {
    const ribbonCount = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < ribbonCount; i++) {
      const yStart = 0.15 + i * 0.28 + rng() * 0.1;
      shapes.push({
        type: "bezierRibbon",
        target: "full",
        color: i === 0 ? palette.accent : palette.detail,
        color2: palette.secondary,
        opacity: i === 0 ? 0.92 : 0.65,
        strokeWidth: 0.028 + rng() * 0.032,
        points: [
          [0, yStart],
          [0.32, Math.max(0.05, yStart - 0.18 + rng() * 0.22)],
          [0.68, Math.min(0.95, yStart + 0.18 - rng() * 0.22)],
          [1, Math.max(0.05, Math.min(0.95, yStart + (rng() - 0.5) * 0.25))],
        ],
      });
    }
  }

  // 4. Zone-specific motorsport detailing (hood, roof, sides, rear wing)
  if (wantCarbon) {
    shapes.push({
      type: "carbonWeave",
      target: "hood",
      color: "#141923",
      color2: "#263042",
      opacity: 0.82,
      density: 18,
    });
    shapes.push({
      type: "carbonWeave",
      target: "rearWing",
      color: "#10141d",
      color2: "#222b3a",
      opacity: 0.88,
      density: 22,
    });
  }

  if (wantCyber) {
    shapes.push({
      type: "techGrid",
      target: "full",
      color: palette.detail,
      color2: palette.accent,
      opacity: 0.26,
      density: 16 + Math.floor(rng() * 10),
    });
  }

  if (wantDrift) {
    shapes.push({
      type: "splatterBurst",
      target: "leftSide",
      color: palette.accent,
      color2: palette.detail,
      opacity: 0.88,
      density: 22,
      seed: seed ^ 0x51a7,
    });
    shapes.push({
      type: "splatterBurst",
      target: "rightSide",
      color: palette.accent,
      color2: palette.detail,
      opacity: 0.88,
      density: 22,
      seed: seed ^ 0x92b3,
    });
  }

  // 5. Advanced factory asymmetric block + tapered aero flow cuts + precision 1:3 pinstripes
  shapes.push({
    type: "factoryAsymBlock",
    target: "full",
    color: palette.secondary,
    color2: palette.accent,
    opacity: wantClassic ? 0.55 : 0.88,
    points: [
      [0.58 + (rng() - 0.5) * 0.14, 0],
      [1, 0],
      [1, 0.48 + rng() * 0.18],
      [0.44 + (rng() - 0.5) * 0.12, 0.34 + rng() * 0.14],
    ],
  });
  shapes.push({
    type: "aeroFlowCut",
    target: "leftSide",
    color: palette.accent,
    color2: palette.detail,
    opacity: 0.94,
    strokeWidth: 0.055,
    points: [
      [0.04, 0.72],
      [0.48, 0.44],
      [0.96, 0.28],
    ],
  });
  shapes.push({
    type: "aeroFlowCut",
    target: "rightSide",
    color: palette.accent,
    color2: palette.detail,
    opacity: 0.94,
    strokeWidth: 0.055,
    points: [
      [0.04, 0.28],
      [0.52, 0.56],
      [0.96, 0.72],
    ],
  });
  shapes.push({
    type: "precisionPinstripePair",
    target: "roof",
    color: palette.accent,
    color2: palette.detail,
    opacity: 0.92,
    strokeWidth: 0.022,
    points: [
      [0.06, 0.14],
      [0.94, 0.14],
    ],
  });

  // 6. Crisp aerodynamic chevron + pinstripe highlights on hood & rear wing
  shapes.push({
    type: "chevronSweep",
    target: "hood",
    color: palette.accent,
    color2: palette.detail,
    opacity: 0.85,
    strokeWidth: 0.045,
  });
  shapes.push({
    type: "pinstripe",
    target: "rearWing",
    color: palette.detail,
    color2: palette.accent,
    opacity: 0.94,
    strokeWidth: 0.06,
    points: [
      [0.05, 0.18],
      [0.95, 0.18],
    ],
  });
  shapes.push({
    type: "pinstripe",
    target: "frontBumper",
    color: palette.accent,
    opacity: 0.9,
    strokeWidth: 0.07,
    points: [
      [0.06, 0.78],
      [0.94, 0.78],
    ],
  });

  const shortTitle = cleanPrompt.length > 34 ? `${cleanPrompt.slice(0, 34).trim()}…` : cleanPrompt;
  return {
    id: `vec-${seed.toString(36)}`,
    title: shortTitle,
    prompt: cleanPrompt,
    seed,
    source: "local-vector",
    palette,
    finish,
    shapes,
  };
}

/**
 * Safely parses an AI JSON response into a validated FreeformVectorRecipe,
 * falling back to the local procedural engine if the AI returned prose or incomplete JSON.
 */
export function parseAiVectorRecipeJson(
  rawText: string,
  fallbackPrompt: string,
  keepPalette?: PaletteConfig,
): FreeformVectorRecipe {
  const fallback = generateFreeformRecipeFromPrompt(fallbackPrompt, undefined, keepPalette);
  try {
    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) return fallback;
    const obj = JSON.parse(match[0]) as Partial<FreeformVectorRecipe>;
    const validTypes = new Set<FreeformShapeType>([
      "bezierRibbon",
      "aeroPolygon",
      "aeroFlowCut",
      "factoryAsymBlock",
      "precisionPinstripePair",
      "pinstripe",
      "gradientWash",
      "techGrid",
      "carbonWeave",
      "splatterBurst",
      "classicStripe",
      "chevronSweep",
    ]);
    const validZones = new Set<FreeformTargetZone>([
      "full",
      "hood",
      "roof",
      "leftSide",
      "rightSide",
      "rearWing",
      "mirrors",
      "frontBumper",
      "rearBumper",
      "numberPlateLeft",
      "numberPlateRight",
    ]);
    const rawShapes = Array.isArray(obj.shapes) ? obj.shapes : [];
    const shapes: FreeformVectorShape[] = rawShapes
      .filter((s): s is FreeformVectorShape => Boolean(s && typeof s === "object" && validTypes.has(s.type)))
      .slice(0, 28)
      .map((s) => ({
        type: s.type,
        target: validZones.has(s.target) ? s.target : "full",
        color: typeof s.color === "string" && /^#[0-9a-f]{3,8}$/i.test(s.color) ? s.color : fallback.palette.accent,
        color2: typeof s.color2 === "string" && /^#[0-9a-f]{3,8}$/i.test(s.color2) ? s.color2 : undefined,
        color3: typeof s.color3 === "string" && /^#[0-9a-f]{3,8}$/i.test(s.color3) ? s.color3 : undefined,
        opacity: typeof s.opacity === "number" ? Math.max(0.08, Math.min(1, s.opacity)) : 0.88,
        points: Array.isArray(s.points)
          ? s.points
              .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length >= 2)
              .map(([x, y]) => [Math.max(0, Math.min(1, Number(x) || 0)), Math.max(0, Math.min(1, Number(y) || 0))])
          : undefined,
        strokeWidth: typeof s.strokeWidth === "number" ? Math.max(0.005, Math.min(0.25, s.strokeWidth)) : undefined,
        angleDeg: typeof s.angleDeg === "number" ? s.angleDeg : undefined,
        density: typeof s.density === "number" ? Math.max(4, Math.min(48, s.density)) : undefined,
        seed: typeof s.seed === "number" ? s.seed : undefined,
      }));

    if (shapes.length === 0) return fallback;
    const validFinishes = new Set<FinishType>(["gloss", "matte", "satin", "metallic", "carbon"]);
    const finish: FinishType = obj.finish && validFinishes.has(obj.finish) ? obj.finish : fallback.finish;
    const palette: PaletteConfig = keepPalette
      ? { ...keepPalette }
      : withNumberContrast({
          primary: obj.palette?.primary && /^#[0-9a-f]{3,8}$/i.test(obj.palette.primary) ? obj.palette.primary : fallback.palette.primary,
          secondary: obj.palette?.secondary && /^#[0-9a-f]{3,8}$/i.test(obj.palette.secondary) ? obj.palette.secondary : fallback.palette.secondary,
          accent: obj.palette?.accent && /^#[0-9a-f]{3,8}$/i.test(obj.palette.accent) ? obj.palette.accent : fallback.palette.accent,
          detail: obj.palette?.detail && /^#[0-9a-f]{3,8}$/i.test(obj.palette.detail) ? obj.palette.detail : fallback.palette.detail,
        });

    return {
      id: `ai-${Date.now().toString(36)}`,
      title: typeof obj.title === "string" && obj.title.trim() ? obj.title.trim().slice(0, 44) : fallback.title,
      prompt: fallbackPrompt,
      seed: fallback.seed,
      source: "ai-vector",
      palette,
      finish,
      shapes,
    };
  } catch {
    return fallback;
  }
}

/**
 * Renders a FreeformVectorRecipe directly onto the 2048x2048 or 4096x4096 Canvas2D texture.
 * Every shape is isolated in try/catch and clipped cleanly to its target UV zone.
 */
export function renderFreeformVectorRecipe(
  ctx: CanvasRenderingContext2D,
  recipe: FreeformVectorRecipe,
  size: number,
  zones: Record<ZoneKey, ZoneRect>,
): void {
  if (!recipe || !Array.isArray(recipe.shapes) || recipe.shapes.length === 0) return;

  for (const shape of recipe.shapes) {
    try {
      const rect =
        shape.target !== "full" && zones[shape.target]
          ? {
              x: zones[shape.target].x * size,
              y: zones[shape.target].y * size,
              w: zones[shape.target].w * size,
              h: zones[shape.target].h * size,
            }
          : { x: 0, y: 0, w: size, h: size };

      const minDim = Math.max(16, Math.min(rect.w, rect.h));
      ctx.save();
      ctx.lineJoin = "miter";
      ctx.miterLimit = 4;
      ctx.lineCap = "butt";
      ctx.globalAlpha = typeof shape.opacity === "number" ? Math.max(0.05, Math.min(1, shape.opacity)) : 0.94;
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.w, rect.h);
      ctx.clip();

      const px = (nx: number) => rect.x + nx * rect.w;
      const py = (ny: number) => rect.y + ny * rect.h;

      if (shape.type === "gradientWash") {
        const rad = ((shape.angleDeg ?? 35) * Math.PI) / 180;
        const cx = rect.x + rect.w * 0.5;
        const cy = rect.y + rect.h * 0.5;
        const dx = Math.cos(rad) * rect.w * 0.6;
        const dy = Math.sin(rad) * rect.h * 0.6;
        const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
        grad.addColorStop(0, shape.color);
        grad.addColorStop(0.52, shape.color2 || shape.color);
        grad.addColorStop(1, shape.color3 || shape.color2 || shape.color);
        ctx.fillStyle = grad;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      } else if (shape.type === "aeroPolygon" && shape.points && shape.points.length >= 3) {
        const path = new Path2D();
        path.moveTo(px(shape.points[0][0]), py(shape.points[0][1]));
        for (let i = 1; i < shape.points.length; i++) {
          path.lineTo(px(shape.points[i][0]), py(shape.points[i][1]));
        }
        path.closePath();
        if (shape.color2) {
          const g = ctx.createLinearGradient(
            px(shape.points[0][0]),
            py(shape.points[0][1]),
            px(shape.points[1][0]),
            py(shape.points[1][1]),
          );
          g.addColorStop(0, shape.color);
          g.addColorStop(1, shape.color2);
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = shape.color;
        }
        ctx.fill(path);
        // Razor-sharp motorsport keyline for crisp panel separation in UV 2D & 3D
        ctx.strokeStyle = shape.color2 || recipe.palette?.detail || "rgba(255,255,255,0.22)";
        ctx.lineWidth = Math.max(1.5, minDim * 0.0038);
        ctx.globalAlpha = Math.min(1, (typeof shape.opacity === "number" ? shape.opacity : 0.94) * 0.72);
        ctx.stroke(path);
      } else if (shape.type === "factoryAsymBlock" && shape.points && shape.points.length >= 4) {
        const path = new Path2D();
        path.moveTo(px(shape.points[0][0]), py(shape.points[0][1]));
        for (let i = 1; i < shape.points.length; i++) {
          path.lineTo(px(shape.points[i][0]), py(shape.points[i][1]));
        }
        path.closePath();
        ctx.fillStyle = shape.color;
        ctx.fill(path);
        if (shape.color2) {
          ctx.strokeStyle = shape.color2;
          ctx.lineWidth = Math.max(3, minDim * 0.012);
          ctx.stroke(path);
        }
      } else if (shape.type === "aeroFlowCut" && shape.points && shape.points.length >= 3) {
        const [p0, p1, p2] = shape.points;
        const w = Math.max(6, (shape.strokeWidth ?? 0.05) * minDim);
        const path = new Path2D();
        path.moveTo(px(p0[0]), py(p0[1]));
        path.quadraticCurveTo(px(p1[0]), py(p1[1]) - w * 0.55, px(p2[0]), py(p2[1]) - w * 0.25);
        path.lineTo(px(p2[0]), py(p2[1]) + w * 0.25);
        path.quadraticCurveTo(px(p1[0]), py(p1[1]) + w * 0.35, px(p0[0]), py(p0[1]) + w * 0.12);
        path.closePath();
        const g = ctx.createLinearGradient(px(p0[0]), py(p0[1]), px(p2[0]), py(p2[1]));
        g.addColorStop(0, shape.color);
        g.addColorStop(1, shape.color2 || shape.color);
        ctx.fillStyle = g;
        ctx.fill(path);
        ctx.strokeStyle = recipe.palette?.detail || "#ffffff";
        ctx.lineWidth = Math.max(1.25, minDim * 0.0028);
        ctx.globalAlpha = 0.45;
        ctx.stroke(path);
      } else if (shape.type === "precisionPinstripePair" && shape.points && shape.points.length >= 2) {
        const lw = Math.max(2, (shape.strokeWidth ?? 0.02) * minDim);
        const drawLine = (dy: number, width: number, col: string) => {
          const p = new Path2D();
          p.moveTo(px(shape.points![0][0]), py(shape.points![0][1]) + dy);
          for (let i = 1; i < shape.points!.length; i++) {
            p.lineTo(px(shape.points![i][0]), py(shape.points![i][1]) + dy);
          }
          ctx.strokeStyle = col;
          ctx.lineWidth = width;
          ctx.stroke(p);
        };
        drawLine(0, lw, shape.color);
        drawLine(lw * 1.6, Math.max(1.5, lw * 0.35), shape.color2 || shape.color);
      } else if (shape.type === "bezierRibbon" && shape.points && shape.points.length >= 4) {
        const [p0, p1, p2, p3] = shape.points;
        const path = new Path2D();
        path.moveTo(px(p0[0]), py(p0[1]));
        path.bezierCurveTo(px(p1[0]), py(p1[1]), px(p2[0]), py(p2[1]), px(p3[0]), py(p3[1]));
        const g = ctx.createLinearGradient(px(p0[0]), py(p0[1]), px(p3[0]), py(p3[1]));
        g.addColorStop(0, shape.color);
        g.addColorStop(1, shape.color2 || shape.color);
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(4, (shape.strokeWidth ?? 0.035) * minDim);
        ctx.lineCap = "round";
        ctx.stroke(path);
      } else if (shape.type === "pinstripe" && shape.points && shape.points.length >= 2) {
        const lw = Math.max(2, (shape.strokeWidth ?? 0.02) * minDim);
        const path = new Path2D();
        path.moveTo(px(shape.points[0][0]), py(shape.points[0][1]));
        for (let i = 1; i < shape.points.length; i++) {
          path.lineTo(px(shape.points[i][0]), py(shape.points[i][1]));
        }
        ctx.strokeStyle = shape.color;
        ctx.lineWidth = lw;
        ctx.stroke(path);
        if (shape.color2) {
          ctx.translate(0, lw * 1.45);
          ctx.strokeStyle = shape.color2;
          ctx.lineWidth = Math.max(1.5, lw * 0.5);
          ctx.stroke(path);
        }
      } else if (shape.type === "classicStripe") {
        const cx = shape.points?.[0]?.[0] ?? 0.5;
        const sw = Math.max(16, (shape.strokeWidth ?? 0.09) * rect.w);
        const xLeft = rect.x + cx * rect.w - sw * 0.5;
        ctx.fillStyle = shape.color;
        ctx.fillRect(xLeft, rect.y, sw, rect.h);
        if (shape.color2) {
          const pin = Math.max(3, sw * 0.12);
          ctx.fillStyle = shape.color2;
          ctx.fillRect(xLeft - pin * 1.8, rect.y, pin, rect.h);
          ctx.fillRect(xLeft + sw + pin * 0.8, rect.y, pin, rect.h);
        }
      } else if (shape.type === "chevronSweep") {
        const lw = Math.max(6, (shape.strokeWidth ?? 0.045) * minDim);
        ctx.strokeStyle = shape.color;
        ctx.lineWidth = lw;
        ctx.lineCap = "butt";
        for (let k = 0; k < 2; k++) {
          const offset = k * 0.14;
          const path = new Path2D();
          path.moveTo(px(0.1 + offset), py(0.12));
          path.lineTo(px(0.55 + offset), py(0.5));
          path.lineTo(px(0.1 + offset), py(0.88));
          ctx.strokeStyle = k === 0 ? shape.color : shape.color2 || shape.color;
          ctx.stroke(path);
        }
      } else if (shape.type === "carbonWeave") {
        const step = Math.max(8, Math.round(minDim / (shape.density ?? 20)));
        ctx.fillStyle = shape.color;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.fillStyle = shape.color2 || "#252f40";
        for (let y = rect.y; y < rect.y + rect.h; y += step) {
          const rowShift = Math.floor((y - rect.y) / step) % 2 === 0 ? 0 : step * 0.5;
          for (let x = rect.x - step; x < rect.x + rect.w; x += step) {
            ctx.fillRect(x + rowShift, y, step * 0.52, step * 0.45);
          }
        }
      } else if (shape.type === "techGrid") {
        const step = Math.max(24, Math.round(minDim / (shape.density ?? 18)));
        ctx.strokeStyle = shape.color;
        ctx.lineWidth = Math.max(1.5, size / 1024);
        for (let x = rect.x; x <= rect.x + rect.w; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, rect.y);
          ctx.lineTo(x, rect.y + rect.h);
          ctx.stroke();
        }
        for (let y = rect.y; y <= rect.y + rect.h; y += step) {
          ctx.beginPath();
          ctx.moveTo(rect.x, y);
          ctx.lineTo(rect.x + rect.w, y);
          ctx.stroke();
        }
        if (shape.color2) {
          ctx.fillStyle = shape.color2;
          for (let x = rect.x; x <= rect.x + rect.w; x += step * 2) {
            for (let y = rect.y; y <= rect.y + rect.h; y += step * 2) {
              ctx.beginPath();
              ctx.arc(x, y, Math.max(2.5, size / 512), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      } else if (shape.type === "splatterBurst") {
        const rng = mulberry32(shape.seed ?? 1337);
        const count = Math.max(8, Math.min(48, shape.density ?? 20));
        for (let i = 0; i < count; i++) {
          const cx = px(0.08 + rng() * 0.84);
          const cy = py(0.12 + rng() * 0.76);
          const len = (0.04 + rng() * 0.16) * minDim;
          const wid = (0.008 + rng() * 0.025) * minDim;
          const ang = (rng() - 0.5) * 1.1;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          ctx.fillStyle = i % 3 === 0 && shape.color2 ? shape.color2 : shape.color;
          ctx.beginPath();
          ctx.moveTo(-len, 0);
          ctx.lineTo(0, -wid);
          ctx.lineTo(len, 0);
          ctx.lineTo(0, wid);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();
    } catch {
      // Isolate individual vector shape errors so rendering never blocks
    }
  }
}
