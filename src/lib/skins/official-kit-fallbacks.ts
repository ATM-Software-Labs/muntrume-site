import type { LocalKitLayerKey } from "./local-kits-idb";

export interface KitManifestEntry {
  sourceSlug?: string;
  layers?: Partial<Record<LocalKitLayerKey, string>>;
}

export type KitManifestMap = Record<string, KitManifestEntry>;

const SAME_ORIGIN_KIT_PREFIX = "/assets/skins/kits/fordmustanggt3/";

const FORD_MUSTANG_GT3_FALLBACK_LAYERS: Partial<Record<LocalKitLayerKey, string>> = {
  brand_decals: `${SAME_ORIGIN_KIT_PREFIX}brand_decals.webp`,
  car_decal: `${SAME_ORIGIN_KIT_PREFIX}car_decal.webp`,
  imsa_decals: `${SAME_ORIGIN_KIT_PREFIX}imsa_decals.webp`,
  shell_guide: `${SAME_ORIGIN_KIT_PREFIX}shell_guide.webp`,
};

const FORD_MUSTANG_ALIASES = ["ford_mustang_gt3", "mustanggt3", "mustang_gt3", "fordmustang"];

export function isSameOriginKitFallbackUrl(url: string): boolean {
  const clean = String(url || "").trim().split("?")[0];
  return Boolean(clean) && clean.startsWith(SAME_ORIGIN_KIT_PREFIX);
}

/**
 * Ensures cars whose official kits omit specific 1:1 layers on the edge manifest
 * (notably Ford Mustang GT3) fall back cleanly to same-origin static layers or `car_mandatory`.
 */
export function applyOfficialKitFallbacks(manifest: KitManifestMap): void {
  for (const entry of Object.values(manifest)) {
    if (!entry?.layers) continue;
    for (const [k, v] of Object.entries(entry.layers) as Array<[LocalKitLayerKey, string | undefined]>) {
      if (v === null || v === undefined || String(v).trim() === "") {
        delete entry.layers[k];
      }
    }
    if (!entry.layers.brand_decals && entry.layers.car_mandatory) {
      entry.layers.brand_decals = entry.layers.car_mandatory;
    }
  }

  let aliasLayers: Partial<Record<LocalKitLayerKey, string>> = {};
  for (const alias of FORD_MUSTANG_ALIASES) {
    if (manifest[alias]?.layers) {
      aliasLayers = { ...aliasLayers, ...manifest[alias].layers };
    }
  }

  const mustang = manifest.fordmustanggt3 ?? { sourceSlug: "ford_mustang_gt3", layers: {} };
  mustang.layers = {
    ...aliasLayers,
    ...(mustang.layers || {}),
  };
  for (const [key, fallbackUrl] of Object.entries(FORD_MUSTANG_GT3_FALLBACK_LAYERS) as Array<
    [LocalKitLayerKey, string]
  >) {
    if (!mustang.layers[key] && fallbackUrl) {
      mustang.layers[key] = fallbackUrl;
    }
  }
  manifest.fordmustanggt3 = mustang;
}
