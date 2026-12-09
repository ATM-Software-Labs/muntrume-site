/**
 * Centralized asset, model, and Worker endpoint configuration for Skins Studio.
 * Complementary Worker/R2 -> local GitHub Pages automatic fallback so the app
 * never breaks whether R2/Worker is deployed or offline.
 */

export const SKINS_API_BASE = "https://api.muntru.me";
export const SKINS_EDGE_BASE = "https://skins.muntru.me";
export const SKINS_MODELS_BASE = "/assets/models";
export const SKINS_KITS_MANIFEST_URL = "/assets/skins/kits/manifest.json";
export const SKINS_TEAM_ASSETS_BASE = "/assets/skins/team";
export const SKINS_MODEL_VER = "v=34";

export function sponsorLogoUrl(id: string): string {
  return `${SKINS_API_BASE}/api/skins/sponsor-logo/${id}`;
}

export function modelGlbUrl(filename: string): string {
  const clean = filename.endsWith(".glb") ? filename : `${filename}.glb`;
  return `${SKINS_MODELS_BASE}/${clean}?${SKINS_MODEL_VER}`;
}

export function teamAssetUrl(filename: string): string {
  return `${SKINS_TEAM_ASSETS_BASE}/${filename}`;
}

/**
 * Returns ordered candidate URLs for a static/protected asset:
 * 1. Worker/R2 edge URL first (when running from GitHub Pages, muntru.me, or localhost)
 * 2. Local same-origin path as automatic fallback on network/CORS/404/503 error.
 */
export function buildEdgeFallbackCandidates(relOrFullUrl: string): string[] {
  if (!relOrFullUrl) return [];
  if (!relOrFullUrl.startsWith("/")) return [relOrFullUrl];
  const host = typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
  const isSkinsEdge = host === "skins.muntru.me";
  if (isSkinsEdge) return [relOrFullUrl];
  return [`${SKINS_EDGE_BASE}${relOrFullUrl}`, relOrFullUrl];
}
