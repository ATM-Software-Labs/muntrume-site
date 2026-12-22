/**
 * Muntrume Motorsport · Versioned Overlay Admin Config & Clean OBS URL Builder.
 */

export const OVERLAY_CONFIG_VERSION = 1;

export const DRIVER_PRESETS = Object.freeze({
  "16": { key: "16", name: "Alberto Trujillo", widgets: ["pedals", "delta", "position", "fuel"] },
  "1": { key: "1", name: "Mateo Berbis", widgets: ["pedals", "delta", "position", "fuel"] },
  "22": { key: "22", name: "Eduardo", widgets: ["pedals", "delta", "position", "fuel"] },
});

const ALLOWED_WIDGETS = new Set(["pedals", "delta", "position", "gap", "fuel", "alerts"]);

export function createDefaultOverlayConfig(driverKey = "16") {
  const preset = DRIVER_PRESETS[String(driverKey)] || DRIVER_PRESETS["16"];
  return {
    version: OVERLAY_CONFIG_VERSION,
    driverKey: preset.key,
    cleanMode: true,
    opacity: 0.92,
    widgets: {
      pedals: preset.widgets.includes("pedals"),
      delta: preset.widgets.includes("delta"),
      position: preset.widgets.includes("position"),
      gap: preset.widgets.includes("gap"),
      fuel: preset.widgets.includes("fuel"),
      alerts: preset.widgets.includes("alerts"),
    },
  };
}

export function validateOverlayConfig(raw) {
  if (!raw || typeof raw !== "object") {
    return { valid: false, error: "invalid_config" };
  }
  const driverKey = String(raw.driverKey || "16");
  if (!DRIVER_PRESETS[driverKey]) {
    return { valid: false, error: "invalid_driver_key" };
  }
  const opacity = Number(raw.opacity ?? 0.92);
  if (!Number.isFinite(opacity) || opacity < 0.1 || opacity > 1) {
    return { valid: false, error: "invalid_opacity" };
  }
  const widgets = {};
  for (const key of ALLOWED_WIDGETS) {
    widgets[key] = Boolean(raw.widgets?.[key]);
  }
  return {
    valid: true,
    config: {
      version: OVERLAY_CONFIG_VERSION,
      driverKey,
      cleanMode: raw.cleanMode !== false,
      opacity: Math.round(opacity * 100) / 100,
      widgets,
    },
  };
}

export function buildCleanObsUrl(origin, overlayName, { clean = true, driverKey = "16" } = {}) {
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const name = String(overlayName || "telemetry").replace(/[^a-zA-Z0-9_-]/g, "");
  const params = new URLSearchParams({ overlay: name, driver: String(driverKey) });
  if (clean) params.set("clean", "1");
  return `${base}/overlays/?${params.toString()}`;
}
