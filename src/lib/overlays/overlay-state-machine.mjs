/**
 * Muntrume Motorsport · Overlay Mode State Machine & Replay Shield.
 *
 * - Explicit modes: "race" | "replay" | "pit" | "menu" | "offline"
 * - Auto-hides transient "last laps" widget when lapNumber/sessionTime stops changing past TTL.
 * - Fixed static anchor layouts per mode (never recalculated on camera switches).
 * - Blind-spot proximity indicator visible only in "race" mode within threshold & TTL.
 */

export const OVERLAY_MODES = Object.freeze(["race", "replay", "pit", "menu", "offline"]);

export const FIXED_LAYOUTS = Object.freeze({
  race: Object.freeze({
    lastLaps: Object.freeze({ anchor: "bottom-right", top: "auto", bottom: "24px", right: "24px", left: "auto" }),
    blindSpot: Object.freeze({ anchor: "center", top: "50%", left: "50%" }),
    locked: true,
  }),
  replay: Object.freeze({
    lastLaps: Object.freeze({ anchor: "hidden", hidden: true }),
    blindSpot: Object.freeze({ anchor: "hidden", hidden: true }),
    locked: true,
  }),
  pit: Object.freeze({
    lastLaps: Object.freeze({ anchor: "bottom-right", top: "auto", bottom: "24px", right: "24px", left: "auto" }),
    blindSpot: Object.freeze({ anchor: "hidden", hidden: true }),
    locked: true,
  }),
  menu: Object.freeze({
    lastLaps: Object.freeze({ anchor: "hidden", hidden: true }),
    blindSpot: Object.freeze({ anchor: "hidden", hidden: true }),
    locked: true,
  }),
  offline: Object.freeze({
    lastLaps: Object.freeze({ anchor: "hidden", hidden: true }),
    blindSpot: Object.freeze({ anchor: "hidden", hidden: true }),
    locked: true,
  }),
});

export function resolveOverlayMode({ isReplay = false, inGarageMenu = false, onPitRoad = false, connected = true } = {}) {
  if (!connected) return "offline";
  if (isReplay) return "replay";
  if (inGarageMenu) return "menu";
  if (onPitRoad) return "pit";
  return "race";
}

export function getFixedLayoutForMode(mode = "race") {
  return FIXED_LAYOUTS[mode] || FIXED_LAYOUTS.offline;
}

export function shouldShowLastLaps({
  mode = "race",
  lapNumber = 0,
  lastLapChangeMs = 0,
  sessionTimeMs = 0,
  ttlMs = 8000,
} = {}) {
  if (mode !== "race" && mode !== "pit") return false;
  if (!Number.isFinite(Number(lapNumber)) || Number(lapNumber) <= 0) return false;
  const elapsed = Math.max(0, Number(sessionTimeMs) - Number(lastLapChangeMs));
  return elapsed <= ttlMs;
}

export function evaluateBlindSpot({
  mode = "race",
  leftDistM = null,
  rightDistM = null,
  ageMs = 0,
  maxDistM = 4.5,
  ttlMs = 600,
} = {}) {
  if (mode !== "race" || ageMs > ttlMs) {
    return { visible: false, left: false, right: false };
  }
  const left = leftDistM !== null && Number.isFinite(Number(leftDistM)) && Number(leftDistM) <= maxDistM;
  const right = rightDistM !== null && Number.isFinite(Number(rightDistM)) && Number(rightDistM) <= maxDistM;
  return { visible: left || right, left, right };
}
