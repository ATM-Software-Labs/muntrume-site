// Selector de setups a sincronizar y contador diario (x/100).
// El filtro solo decide qué se descarga: la app siempre pide el manifiesto completo y nunca borra por el filtro.

type Scope = "all" | "qr";
interface Choice {
  scope: Scope;
  safe: boolean;
  wet: boolean;
  endurance: boolean;
  made: boolean;
}
interface Quota {
  used: number;
  limit: number;
  remaining: number;
  reset_at: string;
}

const inTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

const DEMO_KEY = "mmt.syncChoice.demo";
let choice: Choice = { scope: "all", safe: false, wet: false, endurance: false, made: false };

async function loadChoice(): Promise<Choice> {
  if (!inTauri()) {
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      if (raw) return { ...choice, ...(JSON.parse(raw) as Partial<Choice>) };
    } catch {
      /* sin datos */
    }
    return choice;
  }
  try {
    const snap = await call<{ settings?: Record<string, unknown> }>("snapshot");
    const s = snap.settings ?? {};
    return {
      scope: s.syncScope === "qr" ? "qr" : "all",
      safe: s.syncSafe === true,
      wet: s.syncWet === true,
      endurance: s.syncEndurance === true,
      made: s.syncChoiceMade === true,
    };
  } catch {
    return choice;
  }
}

async function saveChoice(next: Choice): Promise<void> {
  choice = { ...next, made: true };
  if (!inTauri()) {
    localStorage.setItem(DEMO_KEY, JSON.stringify(choice));
    return;
  }
  await call("set_sync_choice", { scope: choice.scope, safe: choice.safe, wet: choice.wet, endurance: choice.endurance });
}

async function loadQuota(): Promise<Quota | null> {
  if (!inTauri()) return { used: 12, limit: 100, remaining: 88, reset_at: "" };
  try {
    return await call<Quota>("download_quota");
  } catch {
    return null;
  }
}

function describe(c: Choice): string {
  if (c.scope === "all") return "Todos los setups";
  const extras = [c.safe && "Safe", c.wet && "Wet", c.endurance && "Endurance"].filter(Boolean);
  return extras.length ? "Solo Q y R + " + extras.join(", ") : "Solo Q y R";
}

const PICKER_CSS = `
.mmt-pick-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(3,5,8,.72);backdrop-filter:blur(4px)}
.mmt-pick{width:min(420px,calc(100vw - 32px));background:#0b0e14;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:18px;color:#e8ecf1;box-shadow:0 20px 60px rgba(0,0,0,.5);font:inherit}
.mmt-pick h2{margin:0 0 4px;font-size:14px;font-weight:700}
.mmt-pick p.sub{margin:0 0 14px;font-size:11.5px;color:rgba(255,255,255,.55)}
.mmt-pick-opt{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:#090c12;color:inherit;cursor:pointer;margin-bottom:8px}
.mmt-pick-opt[aria-checked="true"]{border-color:#10b981;background:rgba(16,185,129,.08)}
.mmt-pick-dot{flex:none;width:14px;height:14px;border-radius:50%;border:1.5px solid rgba(255,255,255,.35);margin-top:2px}
.mmt-pick-opt[aria-checked="true"] .mmt-pick-dot{border-color:#10b981;box-shadow:inset 0 0 0 3px #0b0e14;background:#10b981}
.mmt-pick-opt b{display:block;font-size:12px}
.mmt-pick-opt span.d{display:block;font-size:11px;color:rgba(255,255,255,.5);margin-top:2px}
.mmt-pick-extras{margin:10px 0 4px;padding-top:10px;border-top:1px solid rgba(255,255,255,.08)}
.mmt-pick-extras .lbl{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.45);font-family:ui-monospace,monospace;margin-bottom:6px}
.mmt-pick-chip{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;margin:0 6px 6px 0;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:#090c12;color:rgba(255,255,255,.75);font-size:11px;cursor:pointer}
.mmt-pick-chip[aria-pressed="true"]{border-color:#10b981;color:#34d399;background:rgba(16,185,129,.1)}
.mmt-pick-note{font-size:10.5px;color:rgba(255,255,255,.4);margin:6px 0 0}
.mmt-pick-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.mmt-pick-actions button{height:30px;padding:0 14px;border-radius:8px;font-size:11.5px;font-weight:700;cursor:pointer}
.mmt-pick-cancel{border:1px solid rgba(255,255,255,.12);background:transparent;color:rgba(255,255,255,.75)}
.mmt-pick-ok{border:0;background:#10b981;color:#04130d}
.mmt-sync-meta{display:inline-flex;align-items:center;gap:6px;margin-left:6px}
.mmt-quota{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:#090c12;color:rgba(255,255,255,.7);font:600 10.5px ui-monospace,monospace;white-space:nowrap}
.mmt-quota[data-full="true"]{border-color:rgba(251,191,36,.5);color:#fbbf24}
.mmt-pick-link{height:22px;padding:0 8px;border-radius:999px;border:1px solid rgba(255,255,255,.1);background:transparent;color:inherit;opacity:.8;font-size:10.5px;cursor:pointer;white-space:nowrap}
.mmt-pick-link:hover{color:#fff;border-color:rgba(255,255,255,.25)}
.mmt-sync-meta .mmt-pick-link{color:#e5e7eb;opacity:1;border-color:rgba(255,255,255,.22);background:rgba(255,255,255,.04)}
.mmt-sync-meta .mmt-pick-link:hover{color:#fff;border-color:rgba(255,255,255,.4)}
.mmt-pick-link:focus-visible,.mmt-pick-opt:focus-visible,.mmt-pick-chip:focus-visible,.mmt-pick-actions button:focus-visible{outline:2px solid #34d399;outline-offset:2px}
.mmt-pick-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
`;

function injectCss(): void {
  if (document.getElementById("mmt-pick-css")) return;
  const style = document.createElement("style");
  style.id = "mmt-pick-css";
  style.textContent = PICKER_CSS;
  document.head.appendChild(style);
}

function openPicker(first: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const draft: Choice = { ...choice };
    const overlay = document.createElement("div");
    overlay.className = "mmt-pick-overlay";
    overlay.id = "mmtPickOverlay";
    overlay.innerHTML = `
      <div class="mmt-pick" role="dialog" aria-modal="true" aria-labelledby="mmtPickTitle">
        <h2 id="mmtPickTitle">¿Qué setups quieres descargar?</h2>
        <p class="sub">${first ? "Antes de la primera sincronización. " : ""}Puedes cambiarlo cuando quieras en Ajustes.</p>
        <button type="button" class="mmt-pick-opt" data-scope="all" role="radio">
          <span class="mmt-pick-dot"></span>
          <span><b>Todos los setups (≈8 por circuito)</b><span class="d">Q, R, Safe, Wet y Endurance.</span></span>
        </button>
        <button type="button" class="mmt-pick-opt" data-scope="qr" role="radio">
          <span class="mmt-pick-dot"></span>
          <span><b>Solo Q y R (probar BoP)</b><span class="d">Menos descargas; respeta el límite de 100 archivos al día.</span></span>
        </button>
        <div class="mmt-pick-extras" id="mmtPickExtras">
          <div class="lbl">Añadir también</div>
          <button type="button" class="mmt-pick-chip" data-extra="safe">Safe</button>
          <button type="button" class="mmt-pick-chip" data-extra="wet">Wet</button>
          <button type="button" class="mmt-pick-chip" data-extra="endurance">Endurance</button>
        </div>
        <p class="mmt-pick-note">Solo cambia lo que se descarga. No se borra ningún setup que ya tengas.</p>
        <div class="mmt-pick-actions">
          <button type="button" class="mmt-pick-cancel" id="mmtPickCancel">${first ? "Ahora no" : "Cancelar"}</button>
          <button type="button" class="mmt-pick-ok" id="mmtPickOk">Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const paint = (): void => {
      overlay.querySelectorAll<HTMLButtonElement>(".mmt-pick-opt").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.scope === draft.scope)));
      overlay.querySelectorAll<HTMLButtonElement>(".mmt-pick-chip").forEach((b) => {
        const k = b.dataset.extra as "safe" | "wet" | "endurance";
        b.setAttribute("aria-pressed", String(draft.scope === "all" ? true : draft[k]));
        b.disabled = draft.scope === "all";
        b.style.opacity = draft.scope === "all" ? "0.55" : "1";
      });
    };
    overlay.querySelectorAll<HTMLButtonElement>(".mmt-pick-opt").forEach((b) =>
      b.addEventListener("click", () => {
        draft.scope = b.dataset.scope === "qr" ? "qr" : "all";
        paint();
      }),
    );
    overlay.querySelectorAll<HTMLButtonElement>(".mmt-pick-chip").forEach((b) =>
      b.addEventListener("click", () => {
        const k = b.dataset.extra as "safe" | "wet" | "endurance";
        draft[k] = !draft[k];
        paint();
      }),
    );
    const close = (saved: boolean): void => {
      overlay.remove();
      resolve(saved);
    };
    overlay.querySelector("#mmtPickCancel")?.addEventListener("click", () => close(false));
    overlay.querySelector("#mmtPickOk")?.addEventListener("click", () => {
      void saveChoice(draft).then(() => {
        paintSummary();
        close(true);
      });
    });
    paint();
  });
}

let quotaEl: HTMLElement | null = null;
let linkEl: HTMLButtonElement | null = null;
let settingsValueEl: HTMLElement | null = null;

function paintSummary(): void {
  if (linkEl) linkEl.textContent = describe(choice);
  if (settingsValueEl) settingsValueEl.textContent = describe(choice);
}

async function refreshQuota(): Promise<void> {
  if (!quotaEl) return;
  const q = await loadQuota();
  if (!q) {
    quotaEl.textContent = "Hoy —/100";
    quotaEl.title = "No se pudo leer el contador diario.";
    return;
  }
  quotaEl.textContent = "Hoy " + Math.min(q.used, q.limit) + "/" + q.limit;
  quotaEl.dataset.full = String(q.used >= q.limit);
  quotaEl.title = "Archivos descargados hoy. El límite se reinicia a las 00:00 (hora de Madrid).";
}

function mount(): void {
  injectCss();
  const syncBtn = document.getElementById("syncBtn");
  if (syncBtn && !document.getElementById("mmtQuota")) {
    const meta = document.createElement("span");
    meta.className = "mmt-sync-meta";
    quotaEl = document.createElement("span");
    quotaEl.id = "mmtQuota";
    quotaEl.className = "mmt-quota";
    quotaEl.textContent = "Hoy —/100";
    linkEl = document.createElement("button");
    linkEl.type = "button";
    linkEl.id = "mmtPickOpen";
    linkEl.className = "mmt-pick-link";
    linkEl.title = "Elegir qué setups se descargan";
    linkEl.addEventListener("click", () => void openPicker(false));
    meta.append(quotaEl, linkEl);
    syncBtn.insertAdjacentElement("afterend", meta);

    // Primera sincronización: preguntar antes de descargar.
    syncBtn.addEventListener(
      "click",
      (ev) => {
        if (choice.made) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        void openPicker(true).then((saved) => {
          if (saved) syncBtn.click();
        });
      },
      true,
    );
    syncBtn.addEventListener("click", () => window.setTimeout(() => void refreshQuota(), 4000));
  }

  const anchor = document.getElementById("deleteRetired")?.closest("label");
  if (anchor && !document.getElementById("mmtPickRow")) {
    const row = document.createElement("div");
    row.id = "mmtPickRow";
    row.className = "mmt-pick-row";
    const label = document.createElement("span");
    label.className = "text-[11px] font-semibold";
    label.textContent = "Setups a descargar";
    settingsValueEl = document.createElement("button");
    (settingsValueEl as HTMLButtonElement).type = "button";
    settingsValueEl.className = "mmt-pick-link";
    settingsValueEl.id = "mmtPickSettings";
    settingsValueEl.addEventListener("click", () => void openPicker(false));
    row.append(label, settingsValueEl);
    anchor.insertAdjacentElement("beforebegin", row);
  }
}

async function init(): Promise<void> {
  mount();
  choice = await loadChoice();
  paintSummary();
  await refreshQuota();
  // No quota polling while the window is hidden / minimised; refresh once when it becomes visible again
  let lastQuotaAt = Date.now();
  const refreshIfVisible = (minGapMs: number): void => {
    if (document.hidden || Date.now() - lastQuotaAt < minGapMs) return;
    lastQuotaAt = Date.now();
    void refreshQuota();
  };
  window.setInterval(() => refreshIfVisible(4 * 60 * 1000), 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => refreshIfVisible(60 * 1000));
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => void init());
else void init();
