const SEEN_KEY = "mmt-welcome-guide-seen";

const STEPS = [
  {
    kicker: "Paso 1 de 4",
    title: "Conecta iRacing y elige overlays",
    body: "Abre iRacing y, en Overlays, activa solo los widgets que vas a usar. Cada uno se crea al encenderlo y se cierra al apagarlo.",
  },
  {
    kicker: "Paso 2 de 4",
    title: "Pulsa F9 para mover y bloquear",
    body: "F9 suelta los widgets para colocarlos sobre la pista. Vuelve a pulsar F9 para bloquearlos y devolver el clic a iRacing.",
  },
  {
    kicker: "Paso 3 de 4",
    title: "Ajusta Pit Lane, Fuel y Relative",
    body: "En el panel de Overlays afina Pit Lane, el calculador de combustible y el Relative. Solo se muestran los que dejes activos.",
  },
  {
    kicker: "Paso 4 de 4",
    title: "Vincula tu cuenta de muntru.me",
    body: "Enlaza este ordenador con tu cuenta de muntru.me para sincronizar setups y el perfil. Puedes hacerlo ahora o más tarde.",
  },
];

let dialog: HTMLDivElement | null = null;
let step = 0;
let lastFocus: HTMLElement | null = null;
let firstRunDone: (() => void) | null = null;

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // ignore
  }
}

function focusable(): HTMLElement[] {
  if (!dialog) return [];
  return Array.from(dialog.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")).filter(
    (el) => !el.hasAttribute("disabled") && !el.hidden && el.getAttribute("aria-hidden") !== "true",
  );
}

function paint(): void {
  if (!dialog) return;
  const current = STEPS[step] ?? STEPS[0];
  const kicker = dialog.querySelector("[data-guide-kicker]");
  const title = dialog.querySelector("[data-guide-title]");
  const body = dialog.querySelector("[data-guide-body]");
  if (kicker) kicker.textContent = current.kicker;
  if (title) title.textContent = current.title;
  if (body) body.textContent = current.body;
  dialog.querySelectorAll<HTMLElement>("[data-guide-dot]").forEach((dot, index) => {
    const on = index === step;
    dot.classList.toggle("bg-[#10b981]", on);
    dot.classList.toggle("bg-white/20", !on);
    dot.setAttribute("aria-current", on ? "step" : "false");
  });
  const back = dialog.querySelector<HTMLButtonElement>("[data-guide-back]");
  const next = dialog.querySelector<HTMLButtonElement>("[data-guide-next]");
  if (back) back.disabled = step === 0;
  if (next) next.textContent = step === STEPS.length - 1 ? "Empezar" : "Siguiente";
}

function close(finished: boolean): void {
  if (!dialog) return;
  if (finished) markSeen();
  dialog.hidden = true;
  document.removeEventListener("keydown", onKey, true);
  const returnTo = lastFocus;
  lastFocus = null;
  returnTo?.focus();
  if (finished) {
    const done = firstRunDone;
    firstRunDone = null;
    done?.();
  }
}

function onKey(ev: KeyboardEvent): void {
  if (!dialog || dialog.hidden) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    close(true);
    return;
  }
  if (ev.key !== "Tab") return;
  const items = focusable();
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (ev.shiftKey && (active === first || !dialog.contains(active))) {
    ev.preventDefault();
    last.focus();
  } else if (!ev.shiftKey && (active === last || !dialog.contains(active))) {
    ev.preventDefault();
    first.focus();
  }
}

function ensureDialog(): HTMLDivElement {
  if (dialog) return dialog;
  const root = document.createElement("div");
  root.id = "welcomeGuide";
  root.hidden = true;
  root.className = "mmt-guide";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "welcomeGuideTitle");
  root.innerHTML = `
    <div class="mmt-guide-card" role="document">
      <div class="flex items-center justify-between gap-3">
        <p data-guide-kicker class="font-mono text-[10px] uppercase tracking-[0.16em] text-[#10b981]">Paso 1 de 4</p>
        <button type="button" data-guide-skip class="h-7 px-2 rounded-md text-[11px] font-semibold text-white/70 hover:text-white">Saltar</button>
      </div>
      <h2 id="welcomeGuideTitle" data-guide-title class="mt-2 font-display text-[22px] leading-tight text-white">Conecta iRacing y elige overlays</h2>
      <p data-guide-body class="mt-2 text-[13px] leading-relaxed text-white/75" aria-live="polite"></p>
      <div class="mt-4 flex items-center gap-1.5" aria-hidden="true">
        ${STEPS.map((_, i) => `<span data-guide-dot class="h-1.5 w-6 rounded-full ${i === 0 ? "bg-[#10b981]" : "bg-white/20"}"></span>`).join("")}
      </div>
      <div class="mt-4 flex items-center justify-between gap-2">
        <button type="button" data-guide-back class="h-9 px-3 rounded-lg border border-white/15 text-[12px] font-semibold text-white/80 disabled:opacity-40">Atrás</button>
        <button type="button" data-guide-next class="h-9 px-4 rounded-lg bg-[#10b981] text-[#04130d] text-[12px] font-extrabold">Siguiente</button>
      </div>
    </div>
  `;
  document.body.appendChild(root);
  root.querySelector("[data-guide-skip]")?.addEventListener("click", () => close(true));
  root.querySelector("[data-guide-back]")?.addEventListener("click", () => {
    step = Math.max(0, step - 1);
    paint();
    root.querySelector<HTMLElement>("[data-guide-title]")?.focus();
  });
  root.querySelector("[data-guide-next]")?.addEventListener("click", () => {
    if (step >= STEPS.length - 1) {
      close(true);
      return;
    }
    step += 1;
    paint();
    root.querySelector<HTMLElement>("[data-guide-next]")?.focus();
  });
  root.addEventListener("click", (ev) => {
    if (ev.target === root) close(true);
  });
  dialog = root;
  return root;
}

export function openWelcomeGuide(): void {
  const root = ensureDialog();
  step = 0;
  paint();
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  root.hidden = false;
  document.addEventListener("keydown", onKey, true);
  root.querySelector<HTMLElement>("[data-guide-next]")?.focus();
}

export function initWelcomeGuide(opts?: { onDone?: () => void }): boolean {
  document.getElementById("btnWelcomeGuide")?.addEventListener("click", () => {
    openWelcomeGuide();
  });
  if (seen()) return false;
  firstRunDone = opts?.onDone ?? null;
  window.setTimeout(() => {
    if (seen() || (dialog && !dialog.hidden)) return;
    openWelcomeGuide();
  }, 350);
  return true;
}
