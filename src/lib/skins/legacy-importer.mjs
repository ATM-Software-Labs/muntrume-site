/**
 * Muntrume Skins Studio · Local Legacy Skin Importer (TGA/PNG/PSD).
 *
 * Standalone module (0 changes to protected studio-app.ts).
 * Wraps local flattened skins as a non-destructive `legacy-base` layer
 * plus an editable `mask` layer on top for 1-by-1 logo cleanup.
 */
import { addMaskLayer, migrateLegacySkin, serializeLayerStack, deserializeLayerStack } from "./layer-stack.mjs";

export const SUPPORTED_SKIN_FORMATS = Object.freeze(["tga", "png", "psd", "webp", "jpg", "jpeg"]);

export function detectSkinFormat(filename = "") {
  const ext = String(filename || "").toLowerCase().split(".").pop() || "";
  return SUPPORTED_SKIN_FORMATS.includes(ext) ? ext : null;
}

export function normalizeUvDimensions(width, height, { maxSize = 4096 } = {}) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  if (w === 0 || h === 0) return { width: 2048, height: 2048, scaled: false, flippedY: false };
  const scale = Math.min(1, maxSize / Math.max(w, h));
  return {
    width: Math.round(w * scale),
    height: Math.round(h * scale),
    scaled: scale < 1,
    flippedY: false,
  };
}

export function importLegacySkinAsset({
  id = `legacy_${Date.now()}`,
  filename = "legacy.png",
  width = 2048,
  height = 2048,
  src = null,
} = {}) {
  const format = detectSkinFormat(filename);
  if (!format) {
    throw new Error(`Unsupported skin format for "${filename}". Supported: ${SUPPORTED_SKIN_FORMATS.join(", ")}`);
  }
  const uv = normalizeUvDimensions(width, height);
  const baseStack = migrateLegacySkin({
    id,
    label: String(filename),
    src,
  });
  const layers = addMaskLayer(baseStack, {
    id: `${id}_mask`,
    label: "Mask / Retouch",
    meta: { editable: true, width: uv.width, height: uv.height },
  });
  return {
    version: 1,
    format,
    flippedY: format === "tga",
    uv: { width: uv.width, height: uv.height, scaled: uv.scaled },
    layers,
  };
}

export function exportSkinProjectJson(project) {
  return serializeLayerStack(project?.layers || []);
}

export function importSkinProjectJson(json) {
  return deserializeLayerStack(json);
}
