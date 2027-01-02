/**
 * Muntrume Motorsport · 1-Click UV / Trading Paints Validator, Auto-Fixer & ZIP Packager.
 * Checks:
 *   1. Missing MUNTRUME branding on lateral doors/sidepods.
 *   2. Mirrored Liveryhaus / wordmark text (`mirrorX === true`).
 *   3. Safe-zone < 15% or collisions with dynamic `numberPlates` / `seams`.
 *   4. Burned number layers on cars with `dynamicNumbers === true`.
 * Produces a 1-line audit log per fix when running `autoFixAllLayers()`, and packages a
 * Trading Paints-ready ZIP (`car_<id>.tga|.png`, optional `car_spec_<id>.tga`, `meta.json`).
 */
import JSZip from "jszip";
import type { StudioLayer } from "./layersStore";
import {
  isWordmarkOrTextMeta,
  mapStudioSlotToUvSlot,
  placeSponsorSafely,
  rectsIntersect,
  type CarUvZonesManifest,
  type NormRect,
} from "../lib/uvSafePlacer";
import type { SpecFinishType } from "./specMap";

export interface UvValidationIssue {
  id: string;
  layerId: string | null;
  code:
    | "MISSING_MUNTRUME_SIDES"
    | "MIRRORED_WORDMARK"
    | "OVERLAPS_NUMBER"
    | "CROSSES_SEAM"
    | "SAFE_ZONE_TIGHT"
    | "BURNED_DYNAMIC_NUMBER";
  severity: "error" | "warning";
  message: string;
  highlightRect?: NormRect;
}

export interface UvValidationReport {
  ok: boolean;
  issues: UvValidationIssue[];
  highlightZones: NormRect[];
  summary: string;
}

export interface AutoFixResult {
  layers: StudioLayer[];
  logs: string[];
}

function estimateLayerRect(layer: StudioLayer, zones: CarUvZonesManifest): NormRect {
  const uvSlot = mapStudioSlotToUvSlot(layer.slot);
  const slotRect = zones.slots[uvSlot] || zones.slots.side_l;
  const safeSpan = 1 - (zones.safeMargin || 0.15) * 2;
  const innerW = slotRect.w * safeSpan;
  const innerH = slotRect.h * safeSpan;
  const aspect =
    layer.assetWidth && layer.assetHeight && layer.assetHeight > 0
      ? layer.assetWidth / layer.assetHeight
      : 4;
  const scale = Math.max(0.15, Math.min(2.5, layer.transform.scaleX || 0.9));
  let w: number;
  let h: number;
  if (aspect >= innerW / innerH) {
    w = innerW * scale;
    h = w / aspect;
  } else {
    h = innerH * scale;
    w = h * aspect;
  }
  const cx = slotRect.x + slotRect.w / 2 + (layer.transform.x || 0);
  const cy = slotRect.y + slotRect.h / 2 + (layer.transform.y || 0);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function validateTradingPaintsReadiness(
  layers: StudioLayer[],
  zones: CarUvZonesManifest,
): UvValidationReport {
  const visible = layers.filter((l) => l.visible && !l.ghostReference);
  const issues: UvValidationIssue[] = [];
  const highlightZones: NormRect[] = [];

  // 1. Check MUNTRUME presence on lateral slots
  const hasMuntrumeSides = visible.some((l) => {
    const isSide =
      l.slot === "sides_lr" || l.slot === "side_l" || l.slot === "side_r" || l.slot === "left_side" || l.slot === "right_side";
    const isMmt =
      l.sourceTag === "mmt" || /muntrume|muntru\.me|mtm/i.test(`${l.name} ${l.assetFile || ""}`);
    return isSide && isMmt;
  });
  if (!hasMuntrumeSides) {
    issues.push({
      id: "missing-mmt-sides",
      layerId: null,
      code: "MISSING_MUNTRUME_SIDES",
      severity: "warning",
      message: "Falta MUNTRUME en laterales (puertas/sidepods).",
      highlightRect: zones.slots.side_l,
    });
  }

  for (const layer of visible) {
    if (layer.kind === "number" && zones.hasDynamicSimNumberPlates) {
      issues.push({
        id: `num-${layer.id}`,
        layerId: layer.id,
        code: "BURNED_DYNAMIC_NUMBER",
        severity: "warning",
        message: `"${layer.name}" quema dorsal en coche con placas dinámicas de iRacing.`,
        highlightRect: zones.numberPlates[0],
      });
      if (zones.numberPlates[0]) highlightZones.push(zones.numberPlates[0]);
      continue;
    }

    if (layer.kind !== "sponsor" && layer.kind !== "decal") continue;

    const rect = estimateLayerRect(layer, zones);
    const uvSlot = mapStudioSlotToUvSlot(layer.slot);
    const slotRect = zones.slots[uvSlot] || zones.slots.side_l;
    const m = zones.safeMargin || 0.15;
    const safeBox: NormRect = {
      x: slotRect.x + slotRect.w * m,
      y: slotRect.y + slotRect.h * m,
      w: slotRect.w * (1 - m * 2),
      h: slotRect.h * (1 - m * 2),
    };

    const isWordmark = isWordmarkOrTextMeta({ name: layer.name, file: layer.assetFile });
    if (layer.transform.mirrorX && isWordmark) {
      issues.push({
        id: `mir-${layer.id}`,
        layerId: layer.id,
        code: "MIRRORED_WORDMARK",
        severity: "error",
        message: `"${layer.name}" está espejado en X (texto ilegible).`,
        highlightRect: rect,
      });
      highlightZones.push(rect);
    }

    const hitPlate = zones.numberPlates.find((np) => rectsIntersect(rect, np));
    const hitSeam = zones.seams.find((sm) => rectsIntersect(rect, sm));
    const outsideSafe =
      rect.x < safeBox.x - 0.002 ||
      rect.y < safeBox.y - 0.002 ||
      rect.x + rect.w > safeBox.x + safeBox.w + 0.002 ||
      rect.y + rect.h > safeBox.y + safeBox.h + 0.002;

    if (hitPlate) {
      issues.push({
        id: `np-${layer.id}`,
        layerId: layer.id,
        code: "OVERLAPS_NUMBER",
        severity: "error",
        message: `"${layer.name}" invade dorsal (${hitPlate.label}).`,
        highlightRect: rect,
      });
      highlightZones.push(rect);
    } else if (hitSeam) {
      issues.push({
        id: `sm-${layer.id}`,
        layerId: layer.id,
        code: "CROSSES_SEAM",
        severity: "error",
        message: `"${layer.name}" cruza costura UV en ${uvSlot}.`,
        highlightRect: rect,
      });
      highlightZones.push(rect);
    } else if (outsideSafe) {
      issues.push({
        id: `sz-${layer.id}`,
        layerId: layer.id,
        code: "SAFE_ZONE_TIGHT",
        severity: "warning",
        message: `"${layer.name}" incumple margen safe-zone >= 15 % en ${uvSlot}.`,
        highlightRect: rect,
      });
      highlightZones.push(rect);
    }
  }

  const ok = issues.every((i) => i.severity !== "error") && issues.length === 0;
  const summary = ok
    ? `Validación Trading Paints OK (${zones.displayName}).`
    : `${issues.length} aviso(s): ${issues[0].message}`;
  return { ok, issues, highlightZones, summary };
}

/**
 * Automatically fixes every detected issue (disables mirrorX on wordmarks, hides burned dynamic numbers,
 * repositions colliding sponsors via placeSponsorSafely, and optionally injects MUNTRUME on sides if missing)
 * returning a 1-line log per applied fix.
 */
export function autoFixAllLayers(
  layers: StudioLayer[],
  zones: CarUvZonesManifest,
  bgLuminance01 = 0.15,
): AutoFixResult {
  const logs: string[] = [];
  const next: StudioLayer[] = layers.map((layer) => {
    if (layer.kind === "number" && zones.hasDynamicSimNumberPlates && layer.visible) {
      logs.push(`Ocultado dorsal "${layer.name}" (${zones.displayName} usa placas dinámicas).`);
      return { ...layer, visible: false };
    }
    if (layer.kind !== "sponsor" && layer.kind !== "decal") return layer;

    const uvSlot = mapStudioSlotToUvSlot(layer.slot);
    const slotRect = zones.slots[uvSlot] || zones.slots.side_l;
    const isWordmark = isWordmarkOrTextMeta({ name: layer.name, file: layer.assetFile });
    const placed = placeSponsorSafely(
      zones,
      uvSlot,
      {
        id: layer.id,
        name: layer.name,
        file: layer.assetFile || layer.name,
        width: layer.assetWidth || 1024,
        height: layer.assetHeight || 256,
        isWordmark,
        requestedScale: Math.min(0.95, layer.transform.scaleX || 0.9),
        requestedMirrorX: false,
      },
      bgLuminance01,
    );

    const newX = Number((placed.cx - (slotRect.x + slotRect.w / 2)).toFixed(4));
    const newY = Number((placed.cy - (slotRect.y + slotRect.h / 2)).toFixed(4));
    const mirrorChanged = layer.transform.mirrorX && !placed.mirrorX;
    const posChanged = Math.abs(newX - layer.transform.x) > 0.002 || Math.abs(newY - layer.transform.y) > 0.002;
    const scaleChanged = Math.abs(placed.scale - layer.transform.scaleX) > 0.01;

    if (mirrorChanged || posChanged || scaleChanged) {
      const reasons: string[] = [];
      if (mirrorChanged) reasons.push("mirrorX=false");
      if (posChanged) reasons.push(`desplazado en ${uvSlot}`);
      if (scaleChanged) reasons.push(`escala ${placed.scale.toFixed(2)}x`);
      logs.push(`Corregido "${layer.name}": ${reasons.join(", ")}.`);
      return {
        ...layer,
        transform: {
          ...layer.transform,
          x: newX,
          y: newY,
          scaleX: placed.scale,
          scaleY: placed.scale,
          mirrorX: placed.mirrorX,
        },
      };
    }
    return layer;
  });

  // Add MUNTRUME on sides if missing
  const hasMmtSides = next.some(
    (l) =>
      l.visible &&
      (l.slot === "sides_lr" || l.slot === "side_l" || l.slot === "side_r") &&
      (l.sourceTag === "mmt" || /muntrume/i.test(l.name)),
  );
  if (!hasMmtSides) {
    const slotRect = zones.slots.side_l;
    const placed = placeSponsorSafely(
      zones,
      "side_l",
      {
        id: "mmt-auto-sides",
        name: "MUNTRUME Wordmark Blanco",
        file: "muntrume-racing-wordmark-light.svg",
        width: 1200,
        height: 220,
        isWordmark: true,
      },
      bgLuminance01,
    );
    next.push({
      id: `mmt-auto-sides-${Date.now().toString(36)}`,
      name: "MUNTRUME Wordmark Blanco",
      kind: "sponsor",
      slot: "sides_lr",
      blendMode: "source-over",
      opacity: 1,
      transform: {
        x: Number((placed.cx - (slotRect.x + slotRect.w / 2)).toFixed(4)),
        y: Number((placed.cy - (slotRect.y + slotRect.h / 2)).toFixed(4)),
        scaleX: placed.scale,
        scaleY: placed.scale,
        rotation: 0,
        mirrorX: false,
      },
      visible: true,
      locked: false,
      src: bgLuminance01 < 0.45 ? "/assets/brand/muntrume-racing-wordmark-light.svg" : "/assets/brand/muntrume-racing-wordmark-dark.svg",
      assetWidth: 1200,
      assetHeight: 220,
      assetFile: "muntrume-racing-wordmark-light.svg",
      sourceTag: "mmt",
    });
    logs.push("Añadido MUNTRUME en laterales L/R dentro de safe-zone >= 15 %.");
  }

  if (logs.length === 0) logs.push("Sin cambios necesarios: todas las capas cumplen Trading Paints.");
  return { layers: next, logs };
}

/**
 * Packages a Trading Paints-ready ZIP (`car_<custId>.tga|.png`, optional `car_spec_<custId>.tga`, `meta.json`).
 */
export async function buildTradingPaintsZip(opts: {
  carId: string;
  displayName: string;
  customerId: string;
  format: "tga" | "png";
  resolution: 2048 | 4096;
  finish: SpecFinishType;
  diffuseBlob: Blob;
  specBlob?: Blob | null;
  layers: StudioLayer[];
  validation: UvValidationReport;
}): Promise<{ blob: Blob; filename: string }> {
  const cleanId = String(opts.customerId || "994512").replace(/[^0-9]/g, "") || "994512";
  const zip = new JSZip();
  const diffuseName = `car_${cleanId}.${opts.format}`;
  zip.file(diffuseName, await opts.diffuseBlob.arrayBuffer());

  let specName: string | null = null;
  if (opts.specBlob) {
    specName = `car_spec_${cleanId}.tga`;
    zip.file(specName, await opts.specBlob.arrayBuffer());
  }

  const meta = {
    generator: "Muntrume Skins Studio (skins.muntru.me)",
    generatedAt: new Date().toISOString(),
    carId: opts.carId,
    displayName: opts.displayName,
    customerId: cleanId,
    resolution: opts.resolution,
    finish: opts.finish,
    files: { diffuse: diffuseName, specMap: specName },
    validation: { ok: opts.validation.ok, summary: opts.validation.summary, issues: opts.validation.issues.length },
    layers: opts.layers
      .filter((l) => l.visible && !l.ghostReference)
      .map((l) => ({ name: l.name, kind: l.kind, slot: l.slot, mirrorX: l.transform.mirrorX })),
  };
  zip.file("meta.json", JSON.stringify(meta, null, 2) + "\n");

  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  return {
    blob,
    filename: `mmt_${opts.carId}_${cleanId}_tradingpaints.zip`,
  };
}
