/**
 * skins.muntru.me · visible-zone decal templates and per-car part refinement (100 % local, 0 network, 0 D1).
 *
 * - Per-car part refinement (Ford Mustang GT3 / BMW M4 GT3 first): trims UV zones to the panels that are really
 *   visible on track (bonnet without vents / splitter, doors above the sill and behind the wheel arches, wing top plane).
 * - Template collection per visible zone: anchor (relative to the zone), max size (fraction of the zone span) and
 *   reading rotation, so logos / texts never land on hidden areas or cover the whole bonnet by default.
 * - Upright text helper: texts on the doors always read forwards (left side 0°, right side 180° on iRacing UVs).
 * - Suggested local folders for the File System Access picker (client only; nothing is uploaded).
 */
import type { ZoneKey, ZoneRect } from "./types";

/** Suggested local folders (shown in the UI; the browser picker decides the real access). */
export const LOCAL_TEMPLATE_DIRS = Object.freeze({
  primary: "C:\\Users\\Alberto\\Descargas\\iRacing-Skins-Plantillas",
  fallback: "C:\\Users\\Alberto\\Documents\\Iracing",
});

/** Zones where sponsor logos / texts are visible on track. Number plates stay reserved for iRacing. */
export const VISIBLE_DECAL_ZONES: readonly ZoneKey[] = Object.freeze(["leftSide", "rightSide", "hood", "roof", "rearWing", "frontBumper", "rearBumper", "mirrors"]);

export interface ZoneDecalTemplate {
  id: string;
  zone: ZoneKey;
  label: string;
  /** Anchor inside the zone, 0..1 relative to the zone box. */
  u: number;
  v: number;
  /** Max decal width as a fraction of the zone's reading span. */
  maxSpan: number;
  /** Reading rotation in degrees on the UV map. */
  rotation: number;
  role: "main" | "secondary" | "small" | "brand";
}

const tpl = (id: string, zone: ZoneKey, label: string, u: number, v: number, maxSpan: number, rotation: number, role: ZoneDecalTemplate["role"]): ZoneDecalTemplate =>
  ({ id, zone, label, u, v, maxSpan, rotation, role });

/** Generic GT template collection (one entry per visible slot). */
export const ZONE_DECAL_TEMPLATES: readonly ZoneDecalTemplate[] = Object.freeze([
  tpl("door-main-l", "leftSide", "Puerta izq. · principal", 0.5, 0.45, 0.42, 0, "main"),
  tpl("door-main-r", "rightSide", "Puerta der. · principal", 0.5, 0.55, 0.42, 180, "main"),
  tpl("rear-quarter-l", "leftSide", "Aleta trasera izq.", 0.8, 0.4, 0.2, 0, "secondary"),
  tpl("rear-quarter-r", "rightSide", "Aleta trasera der.", 0.2, 0.6, 0.2, 180, "secondary"),
  tpl("front-fender-l", "leftSide", "Aleta delantera izq.", 0.17, 0.42, 0.14, 0, "small"),
  tpl("front-fender-r", "rightSide", "Aleta delantera der.", 0.83, 0.58, 0.14, 180, "small"),
  tpl("hood-center", "hood", "Capó · centro", 0.5, 0.55, 0.38, 90, "main"),
  tpl("roof-center", "roof", "Techo", 0.5, 0.5, 0.5, 90, "secondary"),
  tpl("wing-top", "rearWing", "Alerón · plano superior", 0.5, 0.5, 0.62, 0, "secondary"),
  tpl("front-splitter", "frontBumper", "Parachoques del.", 0.5, 0.5, 0.36, 90, "small"),
  tpl("rear-bumper", "rearBumper", "Parachoques tras.", 0.5, 0.5, 0.4, 90, "small"),
  tpl("mirror", "mirrors", "Retrovisor", 0.5, 0.5, 0.7, 0, "brand"),
]);

/** Insets (fractions of each zone side) that remove areas hidden on track for specific cars. */
interface ZoneInset { top?: number; right?: number; bottom?: number; left?: number }
const CAR_PART_REFINEMENTS: Record<string, Partial<Record<ZoneKey, ZoneInset>>> = {
  // Mustang GT3: big bonnet vents in the middle-rear of the hood, low sills, wide arches.
  fordmustanggt3: {
    hood: { top: 0.1, bottom: 0.18, left: 0.12, right: 0.12 },
    leftSide: { left: 0.1, right: 0.08, bottom: 0.2, top: 0.06 },
    rightSide: { left: 0.08, right: 0.1, top: 0.2, bottom: 0.06 },
    roof: { top: 0.06, bottom: 0.06, left: 0.05, right: 0.05 },
  },
  // M4 GT3 (EVO): kidney grille + louvres on the bonnet, deep side skirts.
  bmwm4gt3: {
    hood: { top: 0.16, bottom: 0.12, left: 0.1, right: 0.1 },
    leftSide: { left: 0.09, right: 0.09, bottom: 0.18, top: 0.05 },
    rightSide: { left: 0.09, right: 0.09, top: 0.18, bottom: 0.05 },
    roof: { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05 },
  },
};
const REFINEMENT_ALIASES: Record<string, string> = {
  mustanggt3: "fordmustanggt3", ford_mustang_gt3: "fordmustanggt3",
  m4gt3: "bmwm4gt3", m4gt3evo: "bmwm4gt3", bmw_m4_gt3: "bmwm4gt3", bmwm4gt3evo: "bmwm4gt3",
};

export function refinementKey(carSlug: string): string | null {
  const s = String(carSlug || "").toLowerCase().trim();
  const k = REFINEMENT_ALIASES[s] || s;
  return CAR_PART_REFINEMENTS[k] ? k : null;
}

/** Returns new zones trimmed to the visible panels of the car (no-op for cars without refinement). */
export function refineCarZones(carSlug: string, zones: Record<ZoneKey, ZoneRect>): Record<ZoneKey, ZoneRect> {
  const key = refinementKey(carSlug);
  if (!key || !zones) return zones;
  const rules = CAR_PART_REFINEMENTS[key];
  const out = { ...zones } as Record<ZoneKey, ZoneRect>;
  for (const zk of Object.keys(rules) as ZoneKey[]) {
    const z = zones[zk];
    const ins = rules[zk];
    if (!z || !ins || z.restricted) continue;
    const l = ins.left || 0, r = ins.right || 0, t = ins.top || 0, b = ins.bottom || 0;
    if (l + r >= 0.9 || t + b >= 0.9) continue;
    out[zk] = {
      ...z,
      x: Number((z.x + z.w * l).toFixed(4)),
      y: Number((z.y + z.h * t).toFixed(4)),
      w: Number((z.w * (1 - l - r)).toFixed(4)),
      h: Number((z.h * (1 - t - b)).toFixed(4)),
      detectedConfidence: Math.max(z.detectedConfidence ?? 0, 0.9),
    };
  }
  return out;
}

/** Max usable span factor per zone (official 1:1 kit decals keep the full panel). Hood is capped to avoid giant logos. */
export function maxDecalSpanFactor(zone: ZoneKey | null | undefined, official = false): number {
  if (official) return zone === "frontBumper" || zone === "rearWing" ? 0.76 : 0.8;
  switch (zone) {
    case "hood": return 0.45;
    case "roof": return 0.6;
    case "frontBumper": case "rearBumper": return 0.5;
    case "rearWing": return 0.7;
    case "mirrors": return 0.8;
    default: return 0.8;
  }
}

const wrap360 = (deg: number) => ((Number(deg) % 360) + 360) % 360;

/** Keeps texts readable: left door reads at ~0°, right door at ~180° (iRacing horizontal UVs); never upside down. */
export function uprightTextRotation(zone: ZoneKey | null | undefined, rotDeg: number): number {
  const r = wrap360(rotDeg);
  if (zone === "leftSide") return r > 90 && r < 270 ? wrap360(r + 180) : r;
  if (zone === "rightSide") return r < 90 || r > 270 ? wrap360(r + 180) : r;
  return r;
}

/** Concrete placement (normalized UV) of a template inside the current zones. */
export function placeTemplate(t: ZoneDecalTemplate, zones: Record<ZoneKey, ZoneRect>, uvSize = 1): { x: number; y: number; rotation: number; maxWidth: number } | null {
  const z = zones && zones[t.zone];
  if (!z || z.restricted) return null;
  const span = Math.abs(Math.sin((t.rotation * Math.PI) / 180)) > 0.7 ? z.h : z.w;
  return {
    x: Number((z.x + z.w * t.u).toFixed(4)),
    y: Number((z.y + z.h * t.v).toFixed(4)),
    rotation: t.rotation,
    maxWidth: Number((span * t.maxSpan * uvSize).toFixed(4)),
  };
}

/** Template collection for a car: generic slots, trimmed to its visible panels. */
export function getVisibleZoneTemplates(carSlug: string, zones: Record<ZoneKey, ZoneRect>): Array<ZoneDecalTemplate & { x: number; y: number; maxWidth: number }> {
  const refined = refineCarZones(carSlug, zones);
  const out: Array<ZoneDecalTemplate & { x: number; y: number; maxWidth: number }> = [];
  for (const t of ZONE_DECAL_TEMPLATES) {
    const p = placeTemplate(t, refined);
    if (p) out.push({ ...t, x: p.x, y: p.y, maxWidth: p.maxWidth });
  }
  return out;
}
