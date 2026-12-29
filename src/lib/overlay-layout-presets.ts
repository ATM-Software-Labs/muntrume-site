/**
 * Muntrume Motorsport · Default Pro Overlay Layout Presets.
 * Relative pinned top-right by default, Fuel defaults to compact mode,
 * and native iRacing Black Box safe zone is reserved bottom-right.
 * Standalone module (does not touch studio-app.ts, live.rs, or mmt-redesign.ts).
 */

export type FuelMode = "compact" | "full";

export interface OverlayWidgetRect {
  id: "relative" | "fuel" | "standings" | "inputs" | "radar";
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
  scale: number;
  visible: boolean;
  snap?: boolean;
}

export interface SafeZoneRect {
  id: "iracing_black_box";
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OverlayLayoutState {
  profile: string;
  resolution: string;
  fuelMode: FuelMode;
  snapEnabled: boolean;
  widgets: OverlayWidgetRect[];
  reservedZones: SafeZoneRect[];
  updatedAt: string;
}

export const IRACING_BLACK_BOX_SAFE_ZONE: SafeZoneRect = {
  id: "iracing_black_box",
  label: "iRacing Black Box (reserved)",
  x: 0.72,
  y: 0.68,
  w: 0.26,
  h: 0.29,
};

export function createDefaultProLayout(profile = "race", resolution = "1920x1080"): OverlayLayoutState {
  return {
    profile,
    resolution,
    fuelMode: "compact",
    snapEnabled: true,
    widgets: [
      { id: "relative", x: 0.76, y: 0.03, w: 0.22, h: 0.28, scale: 1, visible: true, snap: true },
      { id: "fuel", x: 0.02, y: 0.76, w: 0.16, h: 0.14, scale: 1, visible: true, snap: true },
      { id: "standings", x: 0.02, y: 0.03, w: 0.24, h: 0.36, scale: 1, visible: true, snap: true },
      { id: "inputs", x: 0.41, y: 0.84, w: 0.18, h: 0.12, scale: 1, visible: true, snap: true },
      { id: "radar", x: 0.44, y: 0.42, w: 0.12, h: 0.18, scale: 1, visible: false, snap: true },
    ],
    reservedZones: [IRACING_BLACK_BOX_SAFE_ZONE],
    updatedAt: new Date().toISOString(),
  };
}

function storageKey(profile: string, resolution: string): string {
  return "mmt_overlay_layout_v1_" + profile.trim().toLowerCase() + "_" + resolution.trim().toLowerCase();
}

export function loadOverlayLayout(profile = "race", resolution = "1920x1080"): OverlayLayoutState {
  try {
    const raw = localStorage.getItem(storageKey(profile, resolution));
    if (!raw) return createDefaultProLayout(profile, resolution);
    const parsed = JSON.parse(raw) as OverlayLayoutState;
    if (!parsed || !Array.isArray(parsed.widgets)) return createDefaultProLayout(profile, resolution);
    return parsed;
  } catch {
    return createDefaultProLayout(profile, resolution);
  }
}

export function saveOverlayLayout(state: OverlayLayoutState): void {
  try {
    localStorage.setItem(storageKey(state.profile, state.resolution), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetOverlayLayout(profile = "race", resolution = "1920x1080"): OverlayLayoutState {
  const fresh = createDefaultProLayout(profile, resolution);
  saveOverlayLayout(fresh);
  return fresh;
}
