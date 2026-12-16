/**
 * MMT Sync — t346 studio redesign helpers.
 * - Clean, dark, compact look (styles in mmt-redesign.css, no cockpit backdrop).
 * - Studio "solo" mode: only the selected overlay is shown, centered on the stage.
 * - Pedales & Marcha gate: a disabled "inputs" widget stays hidden (root class).
 */

import "./mmt-redesign.css";
import { readDisabledWidgets } from "./overlay-demand";

const DISABLED_KEY = "mmt-hud-disabled-widgets";
const PEDALS_ID = "inputs";
const PEDALS_OFF_CLASS = "mmt-pedals-off";

/** Widget id of the stage element for a compact-list module id. */
function stageWidgetFor(mod: string): HTMLElement | null {
  const stage = document.getElementById("overlayStage");
  if (!stage) return null;
  return (
    stage.querySelector<HTMLElement>(`:scope > [data-widget="${CSS.escape(mod)}"]`) ||
    (mod === PEDALS_ID ? document.getElementById("widgetCluster") : null)
  );
}

export function isPedalsEnabled(): boolean {
  // Same source (and layout migration) as the HUD toggles in extra.ts / overlay-demand.ts.
  return !readDisabledWidgets().has(PEDALS_ID);
}

/** Mirror the Pedales & Marcha toggle on <html>; returns whether pedals are enabled. */
export function syncPedalsClass(): boolean {
  const on = isPedalsEnabled();
  document.documentElement.classList.toggle(PEDALS_OFF_CLASS, !on);
  return on;
}

let soloEl: HTMLElement | null = null;

/** Layout-px per screen-px factor of the (scaled) stage. */
export function stageScaleOf(stage: HTMLElement): number {
  const w = stage.offsetWidth;
  return w ? stage.getBoundingClientRect().width / w || 1 : 1;
}

/** [x, y] of the widget's own CSS translate (e.g. Tailwind -translate-x-1/2) without the viewer offset. */
function baseTranslate(el: HTMLElement): [string, string] {
  const v = getComputedStyle(el).translate.trim();
  if (!v || v === "none") return ["0px", "0px"];
  const p = v.split(/\s+/);
  return [p[0], p[1] ?? "0px"];
}

/** (Re)apply the viewer offset stored on the element on top of its own translate. */
function applyViewOffset(el: HTMLElement): void {
  el.style.translate = "";
  const vx = Number(el.dataset.mmtVx);
  const vy = Number(el.dataset.mmtVy);
  if (!el.dataset.mmtVx || !Number.isFinite(vx) || !Number.isFinite(vy)) return;
  const [bx, by] = baseTranslate(el);
  el.style.translate = `calc(${bx} + ${vx}px) calc(${by} + ${vy}px)`;
}

export function clearViewOffset(el: HTMLElement): void {
  delete el.dataset.mmtVx;
  delete el.dataset.mmtVy;
  el.style.translate = "";
}

/**
 * Center the solo widget on the stage with a viewer-only offset (never touches left/top).
 * Without `force` an offset already applied (e.g. after the user dragged) is kept.
 */
export function centerSolo(force = false): void {
  const stage = document.getElementById("overlayStage");
  const el = soloEl;
  if (!stage || !el || !el.classList.contains("is-solo")) return;
  if (!force && el.dataset.mmtVx !== undefined) return;
  if (!stage.offsetWidth) return; // stage not laid out yet (hidden tab): observer retries
  clearViewOffset(el);
  const k = stageScaleOf(stage);
  const sr = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const cx = (r.left - sr.left + r.width / 2) / k;
  const cy = (r.top - sr.top + r.height / 2) / k;
  el.dataset.mmtVx = String(Math.round(stage.offsetWidth / 2 - cx));
  el.dataset.mmtVy = String(Math.round(stage.offsetHeight / 2 - cy));
  applyViewOffset(el);
}

/**
 * Turn the widget's anchoring (right/bottom/translate classes) into a plain real left/top so it
 * can be dragged/edited. The real position is preserved; the viewer offset is kept on top.
 */
export function bakeWidgetPosition(el: HTMLElement): void {
  const stage = document.getElementById("overlayStage");
  if (!stage) return;
  el.style.translate = "";
  el.style.transform = "none";
  const k = stageScaleOf(stage);
  const sr = stage.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  el.style.right = "auto";
  el.style.bottom = "auto";
  el.style.setProperty("--tw-translate-x", "0px");
  el.style.setProperty("--tw-translate-y", "0px");
  el.style.left = `${Math.round((r.left - sr.left) / k)}px`;
  el.style.top = `${Math.round((r.top - sr.top) / k)}px`;
  applyViewOffset(el);
}

/** Restore a saved real position (left/top strings) on a stage widget. */
export function setWidgetRealPosition(el: HTMLElement, left: string, top: string): void {
  el.style.transform = "none";
  el.style.right = "auto";
  el.style.bottom = "auto";
  el.style.setProperty("--tw-translate-x", "0px");
  el.style.setProperty("--tw-translate-y", "0px");
  el.style.left = left;
  el.style.top = top;
  applyViewOffset(el);
}

/** Drop every inline position override: back to the stylesheet position. */
export function resetWidgetInlinePosition(el: HTMLElement): void {
  for (const prop of ["left", "top", "right", "bottom", "transform"]) el.style.removeProperty(prop);
  el.style.removeProperty("--tw-translate-x");
  el.style.removeProperty("--tw-translate-y");
  clearViewOffset(el);
}

/** Show only the selected overlay on the studio stage, centered. Idempotent. */
export function setStudioSolo(mod: string | null): void {
  const stage = document.getElementById("overlayStage");
  if (!stage) return;
  const next = mod ? stageWidgetFor(mod) : null;
  if (soloEl && soloEl !== next) {
    soloEl.classList.remove("is-solo");
    clearViewOffset(soloEl);
  }
  soloEl = next;
  // Disabled pedals never come back through the solo view (CSS also forces them hidden).
  const blocked = mod === PEDALS_ID && !isPedalsEnabled();
  if (next && !blocked) next.classList.add("is-solo");
  // A module with no stage element (e.g. "delta") must not blank the whole stage.
  stage.classList.toggle("mmt-solo", Boolean(next));
  if (next && !blocked) centerSolo(false);
}

let redesignWired = false;

export function initMmtRedesign(): void {
  if (redesignWired) return;
  redesignWired = true;
  document.documentElement.classList.add("mmt-redesign");
  syncPedalsClass();
  // The stage may be laid out later (hidden tab → visible): center the solo widget then.
  const stage = document.getElementById("overlayStage");
  if (stage && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => centerSolo(false)).observe(stage);
  }
  // Another window toggling widgets updates localStorage → keep the gate in sync.
  window.addEventListener("storage", (e) => {
    if (e.key === DISABLED_KEY || e.key === null) syncPedalsClass();
  });
  // Wire clean WebView2 HUD recovery button
  const recoverBtn = document.getElementById("mmtRecoverHudBtn") as HTMLButtonElement | null;
  if (recoverBtn) {
    recoverBtn.addEventListener("click", async () => {
      const prev = recoverBtn.textContent;
      recoverBtn.disabled = true;
      recoverBtn.textContent = "Reiniciando HUD…";
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("reset_overlay_window", { reopen: true });
      } catch {
        // outside Tauri or cancelled
      } finally {
        recoverBtn.disabled = false;
        recoverBtn.textContent = prev || "Reiniciar ventana HUD";
      }
    });
  }
}
