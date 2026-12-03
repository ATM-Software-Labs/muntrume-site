/**
 * MMT Sync — Auto-colocar (t343).
 * Places the active overlay widgets on the edges/corners of the monitor work area
 * (logical px, already divided by the monitor scale factor), without overlaps and
 * keeping the windshield centre clear. Sizes are the visual sizes (CSS zoom included).
 */

export interface AutoPlaceArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AutoPlaceItem {
  id: string;
  w: number;
  h: number;
}

type Zone = "tl" | "tr" | "bl" | "br" | "top" | "bottom";
type Box = { x: number; y: number; w: number; h: number };

const ALL_ZONES: Zone[] = ["tl", "tr", "bl", "br", "top", "bottom"];

const PREFERRED: Record<string, Zone[]> = {
  standings: ["tl", "bl"],
  relative: ["bl", "tr", "br"],
  fuel: ["tr", "br"],
  trackmap: ["tr", "br"],
  tires: ["tr", "br"],
  weather: ["br", "tr"],
  lapTimer: ["br", "tr"],
  cluster: ["br", "bl"],
  pit: ["bl", "br"],
  electronics: ["bl", "tl"],
  sessionBar: ["top", "tl"],
  delta: ["top"],
  flatmap: ["top"],
  traffic: ["top"],
  spotter: ["top"],
  flagMatrix: ["top"],
  conditions: ["top"],
  lights: ["top"],
  inputs: ["bottom"],
  radar: ["bottom"],
  tachometer: ["bottom"],
  wheel: ["bottom"],
  waveform: ["bottom", "bl"],
};

function overlaps(a: Box, b: Box, gap: number): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

function zoneOrder(id: string): Zone[] {
  const pref = PREFERRED[id] ?? ["tr", "br", "tl", "bl"];
  return [...pref, ...ALL_ZONES.filter((z) => !pref.includes(z))];
}

function* candidates(zone: Zone, item: AutoPlaceItem, area: AutoPlaceArea, m: number): Generator<{ x: number; y: number }> {
  const left = area.x + m;
  const right = area.x + area.w - item.w - m;
  const top = area.y + m;
  const bottom = area.y + area.h - item.h - m;
  if (right < left || bottom < top) return;
  const stepX = 24;
  const stepY = 12;
  const maxColShift = area.w * 0.45;
  switch (zone) {
    case "tl":
    case "tr":
    case "bl":
    case "br": {
      const fromRight = zone === "tr" || zone === "br";
      const fromBottom = zone === "bl" || zone === "br";
      for (let dx = 0; dx <= maxColShift; dx += stepX) {
        const x = fromRight ? right - dx : left + dx;
        if (x < left || x > right) break;
        for (let dy = 0; top + dy <= bottom; dy += stepY) {
          yield { x, y: fromBottom ? bottom - dy : top + dy };
        }
      }
      return;
    }
    case "top":
    case "bottom": {
      const centerX = area.x + (area.w - item.w) / 2;
      const rows = [0, 1, 2, 3, 4, 5, 6, 7];
      for (const r of rows) {
        const y = zone === "top" ? top + r * stepY : bottom - r * stepY;
        if (y < top || y > bottom) continue;
        for (let k = 0; k <= area.w; k += stepX) {
          for (const sign of k === 0 ? [1] : [-1, 1]) {
            const x = centerX + sign * k;
            if (x >= left && x <= right) yield { x, y };
          }
        }
      }
      return;
    }
  }
}

/**
 * Returns one point per item (same order). Items that cannot fit anywhere clear of
 * the windshield fall back to any free spot, then to the top-left corner.
 */
export function computeAutoPlacement(items: AutoPlaceItem[], area: AutoPlaceArea, margin = 12, gap = 8): Array<{ x: number; y: number }> {
  const keepOut: Box = {
    x: area.x + area.w * 0.3,
    y: area.y + area.h * 0.14,
    w: area.w * 0.4,
    h: area.h * 0.56,
  };
  const order = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.w * b.item.h - a.item.w * a.item.h);
  const taken: Box[] = [];
  const out: Array<{ x: number; y: number }> = items.map(() => ({ x: area.x + margin, y: area.y + margin }));

  for (const { item, index } of order) {
    const w = Math.max(1, Math.min(item.w, area.w - margin * 2));
    const h = Math.max(1, Math.min(item.h, area.h - margin * 2));
    const sized = { ...item, w, h };
    let chosen: { x: number; y: number } | null = null;
    for (const respectKeepOut of [true, false]) {
      for (const zone of zoneOrder(item.id)) {
        for (const p of candidates(zone, sized, area, margin)) {
          const box = { x: p.x, y: p.y, w, h };
          if (respectKeepOut && overlaps(box, keepOut, 0)) continue;
          if (taken.some((t) => overlaps(box, t, gap))) continue;
          chosen = p;
          break;
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    const point = chosen ?? { x: area.x + margin, y: area.y + margin };
    out[index] = { x: Math.round(point.x), y: Math.round(point.y) };
    taken.push({ x: point.x, y: point.y, w, h });
  }
  return out;
}
