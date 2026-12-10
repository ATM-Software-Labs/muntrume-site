/**
 * PowerToys / Discord-style Ctrl+K Quick Command & Local Setup Palette for MMT Sync.
 * Zero network blocking: filters local actions, widgets, and cached library items instantly.
 */

export interface QuickActionItem {
  id: string;
  label: string;
  group: "HUD" | "Navegación" | "Web EU";
  hint?: string;
  run: () => void;
}

export function initQuickPalette(): void {
  if (typeof document === "undefined" || document.getElementById("mmtQuickPalette")) return;

  const actions: QuickActionItem[] = [
    {
      id: "hud-toggle",
      label: "Lanzar / Ocultar Overlay HUD",
      group: "HUD",
      hint: "F9 / HUD",
      run: () => (document.getElementById("btnLaunchOverlay") as HTMLElement | null)?.click(),
    },
    {
      id: "hud-edit",
      label: "Alternar Bloqueo / Edición HUD (Click-through)",
      group: "HUD",
      hint: "F9",
      run: () => (document.getElementById("btnEditHud") as HTMLElement | null)?.click(),
    },
    {
      id: "sync-now",
      label: "Sincronizar Setups (.sto) ahora",
      group: "Navegación",
      hint: "MMT + G61",
      run: () => (document.getElementById("btnSyncNow") as HTMLElement | null)?.click(),
    },
    {
      id: "open-eu-overlay",
      label: "Abrir Overlay Web en Nodo Europeo (eu.muntru.me/overlay)",
      group: "Web EU",
      hint: "EU-North",
      run: () => window.open("https://eu.muntru.me/overlay/", "_blank", "noopener,noreferrer"),
    },
    {
      id: "open-explorer",
      label: "Abrir Comparador de Setups (eu.muntru.me/setups/explorer)",
      group: "Web EU",
      hint: "Estático",
      run: () => window.open("https://eu.muntru.me/setups/explorer/", "_blank", "noopener,noreferrer"),
    },
  ];

  const backdrop = document.createElement("div");
  backdrop.id = "mmtQuickPalette";
  backdrop.hidden = true;
  backdrop.style.cssText =
    "position:fixed;inset:0;z-index:99999;background:rgba(4,7,12,.72);backdrop-filter:blur(4px);display:none;align-items:flex-start;justify-content:center;padding-top:12vh;";
  backdrop.innerHTML = `
    <div style="width:min(540px,92vw);background:#0b1018;border:1px solid rgba(16,185,129,.35);border-radius:12px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.6);">
      <div style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(148,163,184,.14);">
        <span style="font-size:11px;font-weight:700;color:#34d399;letter-spacing:.06em;">CTRL+K</span>
        <input id="mmtQuickInput" type="search" placeholder="Buscar acción, coche, circuito o setup local..." style="flex:1;background:transparent;border:0;outline:none;color:#f8fafc;font-size:13px;" />
        <button type="button" id="mmtQuickClose" style="background:transparent;border:0;color:#94a3b8;cursor:pointer;font-size:12px;">ESC</button>
      </div>
      <div id="mmtQuickResults" style="max-height:320px;overflow:auto;padding:6px;display:flex;flex-direction:column;gap:4px;"></div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const input = backdrop.querySelector<HTMLInputElement>("#mmtQuickInput");
  const results = backdrop.querySelector<HTMLElement>("#mmtQuickResults");

  const close = () => {
    backdrop.hidden = true;
    backdrop.style.display = "none";
  };

  const renderList = (query: string) => {
    if (!results) return;
    const q = query.trim().toLowerCase();
    const matched = actions.filter(
      (a) => !q || a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q) || (a.hint || "").toLowerCase().includes(q),
    );
    if (matched.length === 0) {
      results.innerHTML = `<div style="padding:12px;text-align:center;color:#94a3b8;font-size:12px;">Sin coincidencias locales para "${query}"</div>`;
      return;
    }
    results.innerHTML = matched
      .map(
        (a) => `
      <button type="button" data-q-id="${a.id}" style="display:flex;align-items:center;justify-content:space-between;width:100%;padding:8px 10px;border-radius:8px;border:1px solid transparent;background:rgba(17,24,36,.75);color:#f8fafc;cursor:pointer;text-align:left;font-size:12px;">
        <span><strong style="color:#34d399;margin-right:6px;">[${a.group}]</strong>${a.label}</span>
        <span style="font-size:10.5px;color:#94a3b8;font-family:monospace;">${a.hint || ""}</span>
      </button>`,
      )
      .join("");
    results.querySelectorAll<HTMLButtonElement>("[data-q-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = actions.find((x) => x.id === btn.dataset.qId);
        close();
        found?.run();
      });
    });
  };

  const open = () => {
    backdrop.hidden = false;
    backdrop.style.display = "flex";
    if (input) {
      input.value = "";
      renderList("");
      input.focus();
    }
  };

  backdrop.querySelector("#mmtQuickClose")?.addEventListener("click", close);
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) close();
  });
  input?.addEventListener("input", () => renderList(input.value));

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (backdrop.hidden) open();
      else close();
    } else if (e.key === "Escape" && !backdrop.hidden) {
      close();
    }
  });
}
