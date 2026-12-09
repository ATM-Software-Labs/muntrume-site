/**
 * Centralized asset, model, and Worker endpoint configuration for Skins Studio.
 * Private 3D models and iRacing 1:1 kits are served via the Cloudflare Edge Worker
 * at https://skins.muntru.me (backed by private GitHub repo + Cloudflare Cache API),
 * while local IndexedDB folders remain supported 100% offline.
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

export function edgeAssetUrl(relOrFullUrl: string): string {
  if (!relOrFullUrl) return "";
  if (!relOrFullUrl.startsWith("/")) return relOrFullUrl;
  const host = typeof window !== "undefined" ? window.location.hostname.toLowerCase() : "";
  return host === "skins.muntru.me" ? relOrFullUrl : `${SKINS_EDGE_BASE}${relOrFullUrl}`;
}

export function modelGlbUrl(filename: string): string {
  const clean = filename.endsWith(".glb") ? filename : `${filename}.glb`;
  return edgeAssetUrl(`${SKINS_MODELS_BASE}/${clean}?${SKINS_MODEL_VER}`);
}

export function teamAssetUrl(filename: string): string {
  return `${SKINS_TEAM_ASSETS_BASE}/${filename}`;
}
