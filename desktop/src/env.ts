export function inTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isHudOverlayWindow(): boolean {
  if (typeof window === "undefined") return false;
  const flagged = (window as Window & { __MMT_OVERLAY__?: number }).__MMT_OVERLAY__ === 1;
  return flagged || window.location.search.includes("overlay=1") || window.location.hash === "#overlay";
}
