/**
 * MMT Sync · Versioned Overlay Customization Schema (pure ES module, 0 deps).
 * Provides strict sanitization, merging, presets, and JSON import/export.
 */

export const OVERLAY_CONFIG_VERSION = 1;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SESSION_KEYS = ["Practice", "Qualy", "Race", "Replay"];
const DEFAULT_COLUMN_ORDER = ["pos", "posDelta", "num", "name", "brand", "licIr", "gap", "int", "lap", "recent", "pitBox"];
const ALLOWED_COLUMNS = new Set(DEFAULT_COLUMN_ORDER);

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function cleanColor(value, fallback) {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim()) ? value.trim().toLowerCase() : fallback;
}

export const OVERLAY_PRESETS = Object.freeze({
  kapps: Object.freeze({
    version: OVERLAY_CONFIG_VERSION,
    preset: "kapps",
    theme: { accent: "#38bdf8", selfHighlight: "#0d9488", opacity: 0.9, scale: 1.0 },
    logos: { mode: "white", roundEmblems: true },
    columns: {
      visible: {
        pos: true, posDelta: true, num: true, name: true, brand: true,
        licIr: true, gap: true, int: true, lap: true, recent: true, pitBox: true,
      },
      order: [...DEFAULT_COLUMN_ORDER],
      widths: { name: 122, pitBox: 48, ir: 82 },
    },
    sessions: {
      Practice: { showIrDelta: false, showAlerts: true, dimInReplay: false },
      Qualy: { showIrDelta: true, showAlerts: true, dimInReplay: false },
      Race: { showIrDelta: true, showAlerts: true, dimInReplay: false },
      Replay: { showIrDelta: true, showAlerts: false, dimInReplay: true },
    },
    position: { x: 24, y: 24, locked: false },
    demoGridEditable: true,
  }),
  "mmt-endurance": Object.freeze({
    version: OVERLAY_CONFIG_VERSION,
    preset: "mmt-endurance",
    theme: { accent: "#a855f7", selfHighlight: "#10b981", opacity: 0.94, scale: 0.95 },
    logos: { mode: "color", roundEmblems: true },
    columns: {
      visible: {
        pos: true, posDelta: true, num: true, name: true, brand: true,
        licIr: true, gap: true, int: true, lap: true, recent: true, pitBox: true,
      },
      order: [...DEFAULT_COLUMN_ORDER],
      widths: { name: 132, pitBox: 52, ir: 84 },
    },
    sessions: {
      Practice: { showIrDelta: false, showAlerts: true, dimInReplay: false },
      Qualy: { showIrDelta: true, showAlerts: true, dimInReplay: false },
      Race: { showIrDelta: true, showAlerts: true, dimInReplay: false },
      Replay: { showIrDelta: true, showAlerts: false, dimInReplay: true },
    },
    position: { x: 18, y: 18, locked: true },
    demoGridEditable: true,
  }),
  minimal: Object.freeze({
    version: OVERLAY_CONFIG_VERSION,
    preset: "minimal",
    theme: { accent: "#e2e8f0", selfHighlight: "#f59e0b", opacity: 0.82, scale: 0.9 },
    logos: { mode: "white", roundEmblems: true },
    columns: {
      visible: {
        pos: true, posDelta: false, num: true, name: true, brand: false,
        licIr: false, gap: true, int: false, lap: true, recent: false, pitBox: true,
      },
      order: [...DEFAULT_COLUMN_ORDER],
      widths: { name: 112, pitBox: 44, ir: 76 },
    },
    sessions: {
      Practice: { showIrDelta: false, showAlerts: false, dimInReplay: false },
      Qualy: { showIrDelta: false, showAlerts: true, dimInReplay: false },
      Race: { showIrDelta: false, showAlerts: true, dimInReplay: false },
      Replay: { showIrDelta: false, showAlerts: false, dimInReplay: true },
    },
    position: { x: 16, y: 16, locked: true },
    demoGridEditable: false,
  }),
});

export function createDefaultOverlayConfig(presetId = "kapps") {
  const src = OVERLAY_PRESETS[presetId] || OVERLAY_PRESETS.kapps;
  return structuredClone(src);
}

export function sanitizeOverlayConfig(raw) {
  const base = createDefaultOverlayConfig(
    raw && typeof raw.preset === "string" && raw.preset in OVERLAY_PRESETS ? raw.preset : "kapps",
  );
  if (!raw || typeof raw !== "object") return base;

  // Migrate older versions safely (e.g. version 0 or missing)
  const rawTheme = raw.theme && typeof raw.theme === "object" ? raw.theme : {};
  const rawLogos = raw.logos && typeof raw.logos === "object" ? raw.logos : {};
  const rawCols = raw.columns && typeof raw.columns === "object" ? raw.columns : {};
  const rawVis = rawCols.visible && typeof rawCols.visible === "object" ? rawCols.visible : {};
  const rawWidths = rawCols.widths && typeof rawCols.widths === "object" ? rawCols.widths : {};
  const rawSessions = raw.sessions && typeof raw.sessions === "object" ? raw.sessions : {};
  const rawPos = raw.position && typeof raw.position === "object" ? raw.position : {};

  const visible = { ...base.columns.visible };
  for (const key of DEFAULT_COLUMN_ORDER) {
    if (key in rawVis) visible[key] = Boolean(rawVis[key]);
  }

  const orderSeen = new Set();
  const order = [];
  if (Array.isArray(rawCols.order)) {
    for (const key of rawCols.order) {
      if (typeof key === "string" && ALLOWED_COLUMNS.has(key) && !orderSeen.has(key)) {
        orderSeen.add(key);
        order.push(key);
      }
    }
  }
  for (const key of DEFAULT_COLUMN_ORDER) {
    if (!orderSeen.has(key)) order.push(key);
  }

  const sessions = {};
  for (const s of SESSION_KEYS) {
    const srcS = rawSessions[s] && typeof rawSessions[s] === "object" ? rawSessions[s] : {};
    sessions[s] = {
      showIrDelta: typeof srcS.showIrDelta === "boolean" ? srcS.showIrDelta : base.sessions[s].showIrDelta,
      showAlerts: typeof srcS.showAlerts === "boolean" ? srcS.showAlerts : base.sessions[s].showAlerts,
      dimInReplay: typeof srcS.dimInReplay === "boolean" ? srcS.dimInReplay : base.sessions[s].dimInReplay,
    };
  }

  const logoMode = rawLogos.mode === "color" || raw.logoMode === "color" ? "color" : "white";

  return {
    version: OVERLAY_CONFIG_VERSION,
    preset: base.preset,
    theme: {
      accent: cleanColor(rawTheme.accent, base.theme.accent),
      selfHighlight: cleanColor(rawTheme.selfHighlight, base.theme.selfHighlight),
      opacity: Number(clamp(rawTheme.opacity, 0.25, 1, base.theme.opacity).toFixed(2)),
      scale: Number(clamp(rawTheme.scale, 0.65, 1.5, base.theme.scale).toFixed(2)),
    },
    logos: {
      mode: logoMode,
      roundEmblems: typeof rawLogos.roundEmblems === "boolean" ? rawLogos.roundEmblems : base.logos.roundEmblems,
    },
    columns: {
      visible,
      order,
      widths: {
        name: Math.round(clamp(rawWidths.name, 72, 240, base.columns.widths.name)),
        pitBox: Math.round(clamp(rawWidths.pitBox, 36, 96, base.columns.widths.pitBox)),
        ir: Math.round(clamp(rawWidths.ir, 60, 128, base.columns.widths.ir)),
      },
    },
    sessions,
    position: {
      x: Math.round(clamp(rawPos.x, 0, 4096, base.position.x)),
      y: Math.round(clamp(rawPos.y, 0, 2160, base.position.y)),
      locked: typeof rawPos.locked === "boolean" ? rawPos.locked : base.position.locked,
    },
    demoGridEditable: typeof raw.demoGridEditable === "boolean" ? raw.demoGridEditable : base.demoGridEditable,
  };
}

export function mergeOverlayConfig(base, patch) {
  const safeBase = sanitizeOverlayConfig(base);
  if (!patch || typeof patch !== "object") return safeBase;
  return sanitizeOverlayConfig({
    ...safeBase,
    ...patch,
    theme: { ...safeBase.theme, ...(patch.theme || {}) },
    logos: { ...safeBase.logos, ...(patch.logos || {}) },
    columns: {
      ...safeBase.columns,
      ...(patch.columns || {}),
      visible: { ...safeBase.columns.visible, ...(patch.columns?.visible || {}) },
      widths: { ...safeBase.columns.widths, ...(patch.columns?.widths || {}) },
      order: Array.isArray(patch.columns?.order) ? patch.columns.order : safeBase.columns.order,
    },
    sessions: {
      Practice: { ...safeBase.sessions.Practice, ...(patch.sessions?.Practice || {}) },
      Qualy: { ...safeBase.sessions.Qualy, ...(patch.sessions?.Qualy || {}) },
      Race: { ...safeBase.sessions.Race, ...(patch.sessions?.Race || {}) },
      Replay: { ...safeBase.sessions.Replay, ...(patch.sessions?.Replay || {}) },
    },
    position: { ...safeBase.position, ...(patch.position || {}) },
  });
}

export function exportOverlayConfigJson(config) {
  return JSON.stringify(sanitizeOverlayConfig(config), null, 2);
}

export function importOverlayConfigJson(jsonText) {
  try {
    const parsed = JSON.parse(String(jsonText || ""));
    return { ok: true, config: sanitizeOverlayConfig(parsed) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "invalid_json" };
  }
}
