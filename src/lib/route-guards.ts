import { CAR_CATALOG_LIST } from "../../desktop/src/cars/catalog";
import { buildSetupRoutePairs } from "./setups-seo";

/**
 * Single source of truth for "does this page exist in the static build?".
 * Pages are only emitted for a subset of cars / pairs, so links must be guarded
 * with these helpers (otherwise they end up as 404s).
 */

/** Same rule as src/pages/car/[car].astro (getStaticPaths). */
let carFolders: Set<string> | null = null;
export function hasCarPage(carFolder: string | undefined | null): boolean {
  if (!carFolder) return false;
  if (!carFolders) {
    carFolders = new Set(
      CAR_CATALOG_LIST.filter((c) => !!c.previewImg).map((c) => c.carFolder.toLowerCase()),
    );
  }
  return carFolders.has(carFolder.toLowerCase());
}

/** Same pairs that src/pages/setups/[car]/[track].astro builds. */
let pairIndex: Map<string, string[]> | null = null;
export function getBuiltTrackSlugs(carSlug: string): string[] {
  if (!pairIndex) {
    pairIndex = new Map();
    for (const p of buildSetupRoutePairs()) {
      const arr = pairIndex.get(p.carSlug) ?? [];
      arr.push(p.track.slug);
      pairIndex.set(p.carSlug, arr);
    }
  }
  return pairIndex.get(carSlug) ?? [];
}
