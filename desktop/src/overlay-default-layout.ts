/**
 * Default pro iRacing HUD layout for MMT Sync.
 * Coordinates and sizes are percentages of the logical viewport so 1080p / 1440p / 4K
 * and Windows DPI scaling keep the same composition. The centre vision band stays clear.
 */

export interface OverlayViewport {
  w: number;
  h: number;
  /** Windows / monitor scale factor (1 = 100 %, 1.25, 1.5, 2…). */
  dpi?: number;
  x?: number;
  y?: number;
}

export interface OverlayLayoutBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PRO_HUD_IDS = ["standings", "relative", "inputs", "trackmap", "fuel", "laptimes"] as const;
export type ProHudId = (typeof PRO_HUD_IDS)[number];

/** Baseline sizes at 1920×1080, expressed as fractions of the viewport. */
export const PRO_HUD_SIZE_PCT: Record<ProHudId, { w: number; h: number }> = {
  standings: { w: 0.30, h: 0.34 },
  relative: { w: 0.18, h: 0.20 },
  inputs: { w: 0.16, h: 0.12 },
  trackmap: { w: 0.12, h: 0.16 },
  fuel: { w: 0.15, h: 0.16 },
  laptimes: { w: 0.13, h: 0.09 },
};

export const CENTER_VISION = { x: 0.32, y: 0.18, w: 0.36, h: 0.50 };

const MARGIN_PCT = 0.012;

export function logicalViewport(viewport: OverlayViewport): { x: number; y: number; w: number; h: number; dpi: number } {
  const dpi = Math.max(1, Number(viewport.dpi) || 1);
  return {
    x: viewport.x ?? 0,
    y: viewport.y ?? 0,
    w: Math.max(320, viewport.w),
    h: Math.max(240, viewport.h),
    dpi,
  };
}

function boxFromPct(
  id: ProHudId,
  vp: { x: number; y: number; w: number; h: number },
  leftPct: number,
  topPct: number,
): OverlayLayoutBox {
  const size = PRO_HUD_SIZE_PCT[id];
  const w = Math.round(vp.w * size.w);
  const h = Math.round(vp.h * size.h);
  return {
    id,
    x: Math.round(vp.x + vp.w * leftPct),
    y: Math.round(vp.y + vp.h * topPct),
    w,
    h,
  };
}

/** Default corner / edge anchors. Inputs sit bottom centre-left, clear of Relative. */
export function computeProHudLayout(viewport: OverlayViewport): OverlayLayoutBox[] {
  const vp = logicalViewport(viewport);
  const standings = boxFromPct("standings", vp, MARGIN_PCT, MARGIN_PCT);
  const relative = boxFromPct("relative", vp, MARGIN_PCT, 1 - PRO_HUD_SIZE_PCT.relative.h - MARGIN_PCT);
  const inputsW = vp.w * PRO_HUD_SIZE_PCT.inputs.w;
  const inputsLeftPct = Math.max(MARGIN_PCT + PRO_HUD_SIZE_PCT.relative.w + 0.012, 0.24);
  const inputs = {
    id: "inputs",
    x: Math.round(vp.x + Math.min(vp.w * inputsLeftPct, vp.w - inputsW - vp.w * MARGIN_PCT)),
    y: Math.round(vp.y + vp.h * (1 - PRO_HUD_SIZE_PCT.inputs.h - MARGIN_PCT)),
    w: Math.round(inputsW),
    h: Math.round(vp.h * PRO_HUD_SIZE_PCT.inputs.h),
  };
  const trackmap = boxFromPct(
    "trackmap",
    vp,
    1 - PRO_HUD_SIZE_PCT.trackmap.w - MARGIN_PCT,
    MARGIN_PCT,
  );
  const laptimes = boxFromPct(
    "laptimes",
    vp,
    1 - PRO_HUD_SIZE_PCT.laptimes.w - MARGIN_PCT,
    1 - PRO_HUD_SIZE_PCT.laptimes.h - MARGIN_PCT,
  );
  const fuel = boxFromPct(
    "fuel",
    vp,
    1 - PRO_HUD_SIZE_PCT.fuel.w - MARGIN_PCT,
    1 - PRO_HUD_SIZE_PCT.laptimes.h - PRO_HUD_SIZE_PCT.fuel.h - MARGIN_PCT - 0.012,
  );
  return [standings, relative, inputs, trackmap, fuel, laptimes];
}

export function defaultOverlayPointFromLayout(
  id: string,
  area: { x: number; y: number; w: number; h: number },
  index = 0,
): { x: number; y: number } {
  const placed = computeProHudLayout({ w: area.w, h: area.h, x: area.x, y: area.y });
  const hit = placed.find((box) => box.id === id);
  if (hit) return { x: hit.x, y: hit.y };
  const m = Math.round(Math.min(area.w, area.h) * MARGIN_PCT);
  return { x: area.x + m + (index % 4) * 36, y: area.y + m + index * 28 };
}

export function boxesOverlap(a: OverlayLayoutBox, b: OverlayLayoutBox, gap = 0): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

export function centerVisionBox(viewport: OverlayViewport): OverlayLayoutBox {
  const vp = logicalViewport(viewport);
  return {
    id: "center",
    x: vp.x + vp.w * CENTER_VISION.x,
    y: vp.y + vp.h * CENTER_VISION.y,
    w: vp.w * CENTER_VISION.w,
    h: vp.h * CENTER_VISION.h,
  };
}

export interface SizedOverlayWidget {
  id: string;
  w: number;
  h: number;
}

/**
 * Colocación por defecto con tamaños reales: Relative arriba-izquierda, clasificación
 * abajo-izquierda, combustible e historial en la columna derecha, pedales en el hueco inferior.
 */
export function computeSeparatedOverlayLayout(
  widgets: SizedOverlayWidget[],
  viewport: OverlayViewport,
): OverlayLayoutBox[] {
  const vp = logicalViewport(viewport);
  const margin = 12;
  const gap = 8;
  const sizes = new Map(widgets.map((widget) => [widget.id === "cluster" || widget.id === "pedals" ? "inputs" : widget.id, widget]));
  const placed: OverlayLayoutBox[] = [];
  const put = (id: string, x: number, y: number) => {
    const size = sizes.get(id);
    if (!size) return;
    const maxX = vp.x + Math.max(margin, vp.w - size.w - margin);
    const maxY = vp.y + Math.max(margin, vp.h - size.h - margin);
    placed.push({
      id,
      x: Math.round(Math.max(vp.x + margin, Math.min(x, maxX))),
      y: Math.round(Math.max(vp.y + margin, Math.min(y, maxY))),
      w: size.w,
      h: size.h,
    });
  };

  const conditions = sizes.get("conditions");
  const relative = sizes.get("relative");
  const standings = sizes.get("standings");
  const inputs = sizes.get("inputs");
  const fuel = sizes.get("fuel");
  const trackmap = sizes.get("trackmap");
  const laptimes = sizes.get("laptimes");
  const delta = sizes.get("delta");

  const leftTop = vp.y + margin + (conditions ? conditions.h + gap : 36);
  if (conditions) put("conditions", vp.x + margin, vp.y + margin);
  if (relative) put("relative", vp.x + margin, leftTop);
  if (standings) put("standings", vp.x + margin, vp.y + vp.h - standings.h - margin);
  if (laptimes) put("laptimes", vp.x + vp.w - laptimes.w - margin, vp.y + vp.h - laptimes.h - margin);
  if (fuel) put("fuel", vp.x + vp.w - fuel.w - margin, vp.y + margin);
  if (trackmap) {
    const fuelBottom = fuel ? vp.y + margin + fuel.h + gap : vp.y + margin;
    const lapsTop = laptimes ? vp.y + vp.h - laptimes.h - margin - gap : vp.y + vp.h - margin;
    let y = fuelBottom;
    if (y + trackmap.h > lapsTop) y = Math.max(vp.y + margin, lapsTop - trackmap.h);
    put("trackmap", vp.x + vp.w - trackmap.w - margin, y);
  }
  if (inputs) {
    const standingsRight = standings ? vp.x + margin + standings.w + gap : vp.x + margin;
    const rightLimit = laptimes ? vp.x + vp.w - laptimes.w - margin - gap : vp.x + vp.w - margin;
    let x = standingsRight;
    if (x + inputs.w > rightLimit) x = Math.max(vp.x + margin, rightLimit - inputs.w);
    put("inputs", x, vp.y + vp.h - inputs.h - margin);
  }
  if (delta) {
    const belowStrip = vp.y + margin + (conditions ? conditions.h + gap : 44);
    put("delta", vp.x + (vp.w - delta.w) / 2, belowStrip);
  }

  for (const widget of widgets) {
    const id = widget.id === "cluster" || widget.id === "pedals" ? "inputs" : widget.id;
    if (placed.some((box) => box.id === id || box.id === widget.id)) continue;
    put(widget.id, vp.x + margin, vp.y + margin + placed.length * 8);
  }
  const byId = new Map(placed.map((box) => [box.id, box]));
  return widgets.map((widget, index) => {
    const id = widget.id === "cluster" || widget.id === "pedals" ? "inputs" : widget.id;
    const hit = byId.get(id) ?? byId.get(widget.id);
    if (hit) return { ...hit, id: widget.id };
    return { id: widget.id, x: vp.x + margin, y: vp.y + margin + index * 8, w: widget.w, h: widget.h };
  });
}

export function separatedLayoutOverlaps(widgets: SizedOverlayWidget[], viewport: OverlayViewport): string[] {
  const placed = computeSeparatedOverlayLayout(widgets, viewport);
  const overlaps: string[] = [];
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      if (boxesOverlap(placed[i], placed[j], 0)) overlaps.push(`${placed[i].id}/${placed[j].id}`);
    }
  }
  return overlaps;
}

export function layoutIsClear(viewport: OverlayViewport): { ok: boolean; overlaps: string[]; centerHits: string[] } {
  const placed = computeProHudLayout(viewport);
  const overlaps: string[] = [];
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      if (boxesOverlap(placed[i], placed[j], 4)) overlaps.push(`${placed[i].id}/${placed[j].id}`);
    }
  }
  const center = centerVisionBox(viewport);
  const centerHits = placed.filter((box) => boxesOverlap(box, center, 0)).map((box) => box.id);
  return { ok: overlaps.length === 0 && centerHits.length === 0, overlaps, centerHits };
}
