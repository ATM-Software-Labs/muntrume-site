/**
 * MMT Sync — interactive modals without blocking click-through.
 *
 * - Main window: while a modal is open the page behind stops receiving pointer events only through the modal's own
 *   backdrop; the modal itself always gets pointer events and focus (no invisible layer swallowing clicks).
 * - HUD overlay window: when a modal opens while the HUD is locked (click-through), the window becomes interactive
 *   (set_overlay_interactive) and returns to click-through as soon as the last modal closes.
 * - One MutationObserver, work batched in a single animation frame; no timers.
 */
import { isHudOverlayWindow } from "./env";

const MODAL_SELECTOR = 'dialog[open], [aria-modal="true"]:not([hidden]), [role="dialog"]:not([hidden]):not([aria-hidden="true"]), .modal.open, .modal.is-open, .mmt-modal.is-open';

function isShown(el: Element): boolean {
  const h = el as HTMLElement;
  if (h.hidden) return false;
  const cs = getComputedStyle(h);
  return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity || "1") > 0.01;
}

export function openModals(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(MODAL_SELECTOR)).filter(isShown);
}

let started = false;

export function initModalGuard(): void {
  if (started || typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  started = true;
  const overlay = isHudOverlayWindow();
  let lastOpen = false;
  let frame = 0;

  const apply = (): void => {
    frame = 0;
    const modals = openModals();
    const open = modals.length > 0;
    for (const m of modals) {
      if (m.style.pointerEvents !== "auto") m.style.pointerEvents = "auto";
    }
    if (open === lastOpen) return;
    lastOpen = open;
    document.documentElement.classList.toggle("mmt-modal-open", open);
    if (overlay) {
      void import("@tauri-apps/api/core")
        .then(({ invoke }) => invoke("set_overlay_interactive", { interactive: open }))
        .catch(() => {});
    }
    const blocking = modals.filter((m) => m.tagName === "DIALOG" || m.getAttribute("aria-modal") === "true");
    if (open && blocking.length) {
      const target = blocking[blocking.length - 1];
      const focusable =
        target.querySelector<HTMLElement>("[data-autofocus]") ||
        target.querySelector<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
      try { (focusable || target).focus({ preventScroll: true }); } catch {}
    }
  };

  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(apply);
  };

  // The HUD window repaints widgets many times per second: there only modal attributes are observed
  // (no class / childList churn), so the guard costs nothing while driving.
  new MutationObserver(schedule).observe(document.body, {
    subtree: true,
    childList: !overlay,
    attributes: true,
    attributeFilter: overlay ? ["open", "hidden", "aria-hidden", "aria-modal"] : ["open", "hidden", "class", "aria-hidden", "aria-modal"],
  });
  schedule();
}
