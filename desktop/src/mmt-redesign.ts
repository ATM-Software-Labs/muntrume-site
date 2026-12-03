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

/** Show only the selected overlay on the studio stage, centered. Idempotent. */
export function setStudioSolo(mod: string | null): void {
  const stage = document.getElementById("overlayStage");
  if (!stage) return;
  const next = mod ? stageWidgetFor(mod) : null;
  if (soloEl && soloEl !== next) soloEl.classList.remove("is-solo");
  soloEl = next;
  // Disabled pedals never come back through the solo view (CSS also forces them hidden).
  const blocked = mod === PEDALS_ID && !isPedalsEnabled();
  if (next && !blocked) next.classList.add("is-solo");
  // A module with no stage element (e.g. "delta") must not blank the whole stage.
  stage.classList.toggle("mmt-solo", Boolean(next));
}

let redesignWired = false;

export function initMmtRedesign(): void {
  if (redesignWired) return;
  redesignWired = true;
  document.documentElement.classList.add("mmt-redesign");
  syncPedalsClass();
  // Another window toggling widgets updates localStorage → keep the gate in sync.
  window.addEventListener("storage", (e) => {
    if (e.key === DISABLED_KEY || e.key === null) syncPedalsClass();
  });
}
