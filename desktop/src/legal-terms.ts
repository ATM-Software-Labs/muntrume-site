/**
 * MMT Sync — first-run legal notice ("Antes de empezar").
 *
 * Main window only: the HUD overlay window is a transparent, click-through window and must never show it.
 * The notice always lives as a direct child of <body> (never inside the HUD host), sits above every other
 * dialog and keeps the welcome guide waiting until it is accepted.
 */
import { isHudOverlayWindow } from "./env";

export const LEGAL_TERMS_KEY = "mmt_sync_terms_accepted_v1";

function accepted(): boolean {
  try {
    return localStorage.getItem(LEGAL_TERMS_KEY) === "1";
  } catch {
    return false;
  }
}

/** Calls `onReady` once the terms are accepted (immediately when they already were). */
export function initLegalTerms(onReady: () => void): void {
  const modal = document.getElementById("modalLegalTerms");
  if (!modal || isHudOverlayWindow()) {
    if (modal) modal.hidden = true;
    if (!isHudOverlayWindow()) onReady();
    return;
  }
  if (modal.parentElement !== document.body) document.body.appendChild(modal);

  let pending: (() => void) | null = null;
  const acceptBtn = document.getElementById("btnAcceptLegalTerms");
  const open = (): void => {
    modal.hidden = false;
    document.documentElement.classList.add("mmt-legal-open");
    requestAnimationFrame(() => acceptBtn?.focus({ preventScroll: true }));
  };
  const close = (): void => {
    modal.hidden = true;
    document.documentElement.classList.remove("mmt-legal-open");
    const next = pending;
    pending = null;
    next?.();
  };

  acceptBtn?.addEventListener("click", () => {
    try {
      localStorage.setItem(LEGAL_TERMS_KEY, "1");
    } catch {
      /* sin almacenamiento la nota vuelve a mostrarse en el próximo arranque */
    }
    close();
  });
  document.getElementById("btnOpenLegalModal")?.addEventListener("click", open);

  if (accepted()) {
    modal.hidden = true;
    onReady();
    return;
  }
  pending = onReady;
  open();
}
