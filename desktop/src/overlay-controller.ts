import { isHudOverlayWindow } from "./env";

export interface OverlayBackendLike {
  toggleOverlay: (visible: boolean) => Promise<boolean>;
  setOverlayEdit: (editable: boolean) => Promise<void>;
}

export interface OverlayControllerHandle {
  toggle: () => Promise<void>;
  kill: () => Promise<void>;
  dispose: () => void;
}

const HIDE_OFF_TRACK_KEY = "mmt-hide-off-track";

/**
 * Coordinates the desktop floating HUD controls, Tauri IPC events, and clean
 * listener teardown so toggle/edit state never drifts across windows or clicks.
 */
export function initFloatingOverlayController(
  backend: OverlayBackendLike,
  showNotice: (msg: string) => void,
): OverlayControllerHandle {
  const ac = new AbortController();
  const unlisteners: Array<() => void> = [];
  let active = false;
  let editActive = false;
  let inFlight = false;
  let disposed = false;

  const btnToggle = document.getElementById("btnToggleFloatingOverlay");
  const btnKill = document.getElementById("btnKillFloatingOverlay");
  const btnEdit = document.getElementById("btnEditFloatingHud");
  const chkHideOffTrack = document.getElementById("chkHideOffTrack") as HTMLInputElement | null;
  const dotFloat = document.getElementById("floatingOverlayDot");
  const textFloat = document.getElementById("floatingOverlayText");
  const textTop = document.getElementById("floatingOverlayTextTop");

  const syncUi = (shown: boolean, editable: boolean): void => {
    active = shown;
    editActive = shown ? editable : false;
    if (btnEdit) {
      btnEdit.hidden = !shown;
      btnEdit.textContent = editActive ? "Bloquear HUD (Conducir)" : "Editar HUD en iRacing";
    }
    if (textFloat) {
      textFloat.textContent = shown ? "Ocultar Overlay de iRacing" : "Poner Overlay Flotante en iRacing";
    }
    if (textTop) {
      textTop.textContent = shown ? "Cerrar HUD" : "Lanzar HUD";
    }
    if (dotFloat) {
      dotFloat.className = shown
        ? "w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse border border-emerald-300"
        : "w-2.5 h-2.5 rounded-full bg-emerald-950 border border-emerald-400";
    }
  };

  const applyHideOffTrack = (enabled: boolean): void => {
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("set_hide_off_track", { enabled }))
      .catch(() => {});
  };

  if (chkHideOffTrack) {
    let saved = false;
    try {
      saved = localStorage.getItem(HIDE_OFF_TRACK_KEY) === "1";
    } catch {
      saved = false;
    }
    chkHideOffTrack.checked = saved;
    applyHideOffTrack(saved);
    chkHideOffTrack.addEventListener("change", () => {
      const enabled = chkHideOffTrack.checked;
      try {
        localStorage.setItem(HIDE_OFF_TRACK_KEY, enabled ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      applyHideOffTrack(enabled);
    }, { signal: ac.signal });
  }

  const toggle = async (): Promise<void> => {
    if (disposed || inFlight) return;
    inFlight = true;
    const next = !active;
    try {
      const shown = await backend.toggleOverlay(next);
      syncUi(shown, editActive);
      if (shown) {
        showNotice("Overlay flotante activo sobre iRacing. Pulsa F9 para editar o F10 para ocultar/mostrar.");
      }
    } catch (err: unknown) {
      syncUi(active, editActive);
      const msg = typeof err === "string" ? err : (err instanceof Error ? err.message : "Error al alternar overlay flotante");
      showNotice(msg);
    } finally {
      inFlight = false;
    }
  };

  const kill = async (): Promise<void> => {
    if (disposed || inFlight) return;
    inFlight = true;
    try {
      await backend.toggleOverlay(false);
      syncUi(false, false);
      showNotice("Overlays cerrados por completo (0% GPU · <12 MB RAM).");
    } catch (err: unknown) {
      showNotice(typeof err === "string" ? err : err instanceof Error ? err.message : "No se pudieron cerrar los overlays");
    } finally {
      inFlight = false;
    }
  };

  if (btnKill) {
    btnKill.addEventListener("click", () => { void kill(); }, { signal: ac.signal });
  }

  if (btnEdit) {
    btnEdit.addEventListener("click", async () => {
      if (disposed || inFlight) return;
      inFlight = true;
      const nextEdit = !editActive;
      try {
        await backend.setOverlayEdit(nextEdit);
        syncUi(active, nextEdit);
        showNotice(
          nextEdit
            ? "HUD desbloqueado sobre iRacing: ya puedes mover widgets o cambiar presets."
            : "HUD bloqueado: los clics vuelven a pasar a iRacing.",
        );
      } catch (err: unknown) {
        syncUi(active, editActive);
        showNotice(typeof err === "string" ? err : err instanceof Error ? err.message : "No se pudo cambiar el modo de edición del HUD");
      } finally {
        inFlight = false;
      }
    }, { signal: ac.signal });
  }

  if (btnToggle) {
    btnToggle.addEventListener("click", () => { void toggle(); }, { signal: ac.signal });
  }

  if (!isHudOverlayWindow()) {
    void import("@tauri-apps/api/event")
      .then(async ({ listen }) => {
        if (disposed) return;
        const u1 = await listen<boolean>("mmt-overlay-visibility", (ev) => {
          syncUi(Boolean(ev.payload), editActive);
        });
        if (disposed) { u1(); return; }
        unlisteners.push(u1);

        const u2 = await listen<boolean>("mmt-overlay-edit", (ev) => {
          syncUi(active, Boolean(ev.payload));
        });
        if (disposed) { u2(); return; }
        unlisteners.push(u2);
      })
      .catch(() => {});
  }

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    ac.abort();
    while (unlisteners.length > 0) {
      const fn = unlisteners.pop();
      try { fn?.(); } catch {}
    }
  };

  window.addEventListener("pagehide", dispose, { signal: ac.signal });

  return { toggle, kill, dispose };
}
