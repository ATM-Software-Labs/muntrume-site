/**
 * Session-based overlay layout profiles (single-class, imsa, pitlane),
 * safe-zone collision avoidance (gap >= 16px), blackbox-anchored lap history,
 * and normalized (0..1) multi-resolution coordinate persistence.
 */

import {
  computeProHudLayout,
  boxesOverlap,
  type OverlayLayoutBox,
  type OverlayViewport,
} from "./overlay-default-layout.ts";

export type SessionLayoutMode = "single-class" | "imsa" | "pitlane";
export type AspectBucket = "16:9" | "21:9" | "32:9" | "triple";

export interface NormalizedBox {
  id: string;
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface SessionProfilePreset {
  mode: SessionLayoutMode;
  standingsScale: number;
  maxRowsPerClass: number;
  lapHistoryMaxRows: number;
  boxes: OverlayLayoutBox[];
}

export const MIN_SAFE_GAP_PX = 16;

export function detectSessionLayoutMode(classCount: number, inPitLane = false): SessionLayoutMode {
  if (inPitLane) return "pitlane";
  return classCount > 1 ? "imsa" : "single-class";
}

export function detectAspectBucket(viewport: OverlayViewport): AspectBucket {
  const ratio = Math.max(1, viewport.w) / Math.max(1, viewport.h);
  if (ratio >= 4.2) return "triple";
  if (ratio >= 3.0) return "32:9";
  if (ratio >= 2.1) return "21:9";
  return "16:9";
}

export function reservedNativeZones(viewport: OverlayViewport): OverlayLayoutBox[] {
  const w = Math.max(320, viewport.w);
  const h = Math.max(240, viewport.h);
  return [
    // iRacing native blackbox (bottom-left)
    { id: "native-blackbox-bl", x: Math.round(w * 0.01), y: Math.round(h * 0.80), w: Math.round(w * 0.16), h: Math.round(h * 0.18) },
    // Native flags / delta bar (top-center)
    { id: "native-delta-top", x: Math.round(w * 0.36), y: Math.round(h * 0.01), w: Math.round(w * 0.28), h: Math.round(h * 0.06) },
  ];
}

/**
 * Anchors lap history strictly above the native blackbox top edge + 16px padding.
 */
export function anchorLapHistoryAboveBlackbox(
  viewport: OverlayViewport,
  historyHeightPx = 132,
  blackboxBox?: OverlayLayoutBox,
): OverlayLayoutBox {
  const bb = blackboxBox ?? reservedNativeZones(viewport)[0];
  const y = Math.max(MIN_SAFE_GAP_PX, bb.y - historyHeightPx - MIN_SAFE_GAP_PX);
  return {
    id: "lap-history",
    x: bb.x,
    y: Math.round(y),
    w: bb.w,
    h: Math.round(historyHeightPx),
  };
}

export function buildSessionProfile(
  mode: SessionLayoutMode,
  viewport: OverlayViewport,
  manualOverrides?: Record<string, Partial<OverlayLayoutBox>>,
): SessionProfilePreset {
  const base = computeProHudLayout(viewport);
  const isWide = viewport.w >= 2560;
  const standingsScale = mode === "imsa" ? (isWide ? 1.25 : 1.15) : 1.0;
  const maxRowsPerClass = mode === "imsa" ? 4 : mode === "pitlane" ? 6 : 10;
  const lapHistoryMaxRows = 6;

  const adjusted = base.map((box) => {
    let next = { ...box };
    if (box.id === "standings" && mode === "imsa") {
      // Scale height moderately without crossing center windshield (x <= 0.32 * w)
      next.h = Math.min(Math.round(box.h * standingsScale), Math.round(viewport.h * 0.44));
    }
    const ov = manualOverrides?.[box.id];
    if (ov) {
      next = {
        ...next,
        x: ov.x ?? next.x,
        y: ov.y ?? next.y,
        w: ov.w ?? next.w,
        h: ov.h ?? next.h,
      };
    }
    return next;
  });

  // Push any box colliding with lap-history upward by safe gap
  const zones = reservedNativeZones(viewport);
  const lapHistory = anchorLapHistoryAboveBlackbox(viewport, 132, zones[0]);
  const finalBoxes = adjusted.map((box) => {
    if (box.id === "relative" && boxesOverlap(box, lapHistory, MIN_SAFE_GAP_PX)) {
      return {
        ...box,
        y: Math.max(MIN_SAFE_GAP_PX, lapHistory.y - box.h - MIN_SAFE_GAP_PX),
      };
    }
    return box;
  });

  return {
    mode,
    standingsScale,
    maxRowsPerClass,
    lapHistoryMaxRows,
    boxes: [...finalBoxes, lapHistory],
  };
}

export function normalizeBoxes(boxes: OverlayLayoutBox[], viewport: OverlayViewport): NormalizedBox[] {
  const w = Math.max(1, viewport.w);
  const h = Math.max(1, viewport.h);
  return boxes.map((b) => ({
    id: b.id,
    x: Number((b.x / w).toFixed(5)),
    y: Number((b.y / h).toFixed(5)),
    w: Number((b.w / w).toFixed(5)),
    h: Number((b.h / h).toFixed(5)),
  }));
}

export function denormalizeBoxes(boxes: NormalizedBox[], viewport: OverlayViewport): OverlayLayoutBox[] {
  const w = Math.max(320, viewport.w);
  const h = Math.max(240, viewport.h);
  return boxes.map((b) => ({
    id: b.id,
    x: Math.round(b.x * w),
    y: Math.round(b.y * h),
    w: Math.round(b.w * w),
    h: Math.round(b.h * h),
  }));
}
