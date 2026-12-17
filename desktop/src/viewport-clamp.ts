/**
 * MMT Sync — keeps overlay widgets inside the visible area of the window / monitor.
 * Pure helpers + a DOM helper that only writes left/top when a widget is really out of view.
 */

export interface ClampBox { x: number; y: number; w: number; h: number }

/** Clamps a box inside a viewport (margin in px). Boxes larger than the viewport are pinned to the top-left margin. */
export function clampBoxToViewport(box: ClampBox, vw: number, vh: number, margin = 8): { x: number; y: number } {
  const maxX = Math.max(margin, vw - box.w - margin);
  const maxY = Math.max(margin, vh - box.h - margin);
  return {
    x: Math.round(Math.min(Math.max(box.x, margin), maxX)),
    y: Math.round(Math.min(Math.max(box.y, margin), maxY)),
  };
}

/** Moves an absolutely positioned element back into the viewport. Returns true when it was moved. */
export function clampElementToViewport(el: HTMLElement, margin = 8): boolean {
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const next = clampBoxToViewport({ x: rect.left, y: rect.top, w: rect.width, h: rect.height }, vw, vh, margin);
  const dx = next.x - rect.left;
  const dy = next.y - rect.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return false;
  const parent = (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? { left: 0, top: 0 };
  el.style.left = Math.round(next.x - parent.left) + "px";
  el.style.top = Math.round(next.y - parent.top) + "px";
  return true;
}

/** Clamps every element on the next frame (after layout) — used for default overlay positions. */
export function clampAllToViewport(els: Iterable<HTMLElement>, margin = 8): void {
  const list = Array.from(els);
  if (!list.length) return;
  requestAnimationFrame(() => {
    for (const el of list) clampElementToViewport(el, margin);
  });
}
