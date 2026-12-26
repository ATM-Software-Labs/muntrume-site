const STORAGE_KEY = "mmt-xmas-mode";
const STYLE_ID = "mmt-xmas-style";
const LAYER_ID = "mmt-xmas-layer";

export interface XmasWindowCheck {
  date?: Date;
  search?: string;
  stored?: string | null;
  isOverlayMode?: boolean;
}

/**
 * Date window: Dec 1..Dec 31 and Jan 1..Jan 10 inclusive.
 * Automatically disabled from Jan 11 through Nov 30.
 * Never activates over the active in-race HUD (`overlay-mode`).
 */
export function isXmasModeActive(opts: XmasWindowCheck = {}): boolean {
  if (opts.isOverlayMode) return false;
  const search = opts.search ?? (typeof location !== "undefined" ? location.search : "");
  const params = new URLSearchParams(search);
  const override = params.get("xmas") ?? params.get("navidad");
  if (override === "0" || override === "false") return false;
  if (override === "1" || override === "true") return true;

  const stored = opts.stored !== undefined
    ? opts.stored
    : (typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null);
  if (stored === "0") return false;
  if (stored === "1") return true;

  const now = opts.date ?? new Date();
  const month = now.getMonth() + 1; // 1..12
  const day = now.getDate(); // 1..31
  return month === 12 || (month === 1 && day <= 10);
}

export function setXmasModeEnabled(enabled: boolean): void {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  }
  if (!enabled) {
    disableXmasMode();
  } else {
    void mountXmasMode();
  }
}

export function disableXmasMode(): void {
  if (typeof document === "undefined") return;
  document.getElementById(LAYER_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
  document.documentElement.classList.remove("mmt-xmas-paused");
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mountXmasMode(container?: HTMLElement | null): boolean {
  if (typeof document === "undefined") return false;
  const isOverlayMode = document.documentElement.classList.contains("overlay-mode");
  if (!isXmasModeActive({ isOverlayMode })) {
    disableXmasMode();
    return false;
  }
  if (document.getElementById(LAYER_ID)) return true;

  const host = container ?? document.body;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${LAYER_ID}{position:fixed;inset:0;pointer-events:none;z-index:20;overflow:hidden}
    #${LAYER_ID} .mmt-xmas-lights{position:absolute;top:0;left:0;right:0;height:6px;display:flex;justify-content:space-around;opacity:.75}
    #${LAYER_ID} .mmt-xmas-bulb{width:5px;height:5px;border-radius:9999px;background:#fbbf24;box-shadow:0 0 6px #fbbf24}
    #${LAYER_ID} .mmt-xmas-bulb:nth-child(3n+1){background:#ef4444;box-shadow:0 0 6px #ef4444}
    #${LAYER_ID} .mmt-xmas-bulb:nth-child(3n+2){background:#10b981;box-shadow:0 0 6px #10b981}
    #${LAYER_ID} .mmt-xmas-flake{position:absolute;top:-12px;width:4px;height:4px;border-radius:9999px;background:rgba(248,250,252,.72);animation:mmtXmasFall var(--d,10s) linear infinite;animation-delay:var(--delay,0s)}
    @keyframes mmtXmasFall{0%{transform:translateY(0) translateX(0);opacity:0}12%{opacity:.8}88%{opacity:.6}100%{transform:translateY(102vh) translateX(18px);opacity:0}}
    html.mmt-xmas-paused #${LAYER_ID} .mmt-xmas-flake{animation-play-state:paused}
    @media (prefers-reduced-motion: reduce){#${LAYER_ID} .mmt-xmas-flake{animation:none;display:none}}
  `;
  document.head.appendChild(style);

  const layer = document.createElement("div");
  layer.id = LAYER_ID;
  layer.setAttribute("aria-hidden", "true");

  const lights = document.createElement("div");
  lights.className = "mmt-xmas-lights";
  for (let i = 0; i < 12; i++) {
    const bulb = document.createElement("span");
    bulb.className = "mmt-xmas-bulb";
    lights.appendChild(bulb);
  }
  layer.appendChild(lights);

  if (!prefersReducedMotion()) {
    const layers = [
      { count: 8, sz: "2.5px", op: ".42", base: 14 },
      { count: 8, sz: "4px", op: ".65", base: 10 },
      { count: 6, sz: "5.5px", op: ".82", base: 7.5 },
    ];
    let k = 0;
    for (const cfg of layers) {
      for (let i = 0; i < cfg.count; i++, k++) {
        const flake = document.createElement("span");
        flake.className = "mmt-xmas-flake";
        flake.style.left = `${(k * 6.7 + 2) % 98}%`;
        flake.style.width = cfg.sz;
        flake.style.height = cfg.sz;
        flake.style.opacity = cfg.op;
        flake.style.setProperty("--d", `${cfg.base + (i % 4) * 1.4}s`);
        flake.style.setProperty("--delay", `-${(k * 0.9).toFixed(1)}s`);
        layer.appendChild(flake);
      }
    }
  }

  host.appendChild(layer);

  const syncPause = () => {
    const paused = document.hidden || !document.hasFocus();
    document.documentElement.classList.toggle("mmt-xmas-paused", paused);
  };
  document.addEventListener("visibilitychange", syncPause);
  window.addEventListener("blur", syncPause);
  window.addEventListener("focus", syncPause);
  syncPause();
  return true;
}
