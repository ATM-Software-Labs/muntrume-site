import { isHudOverlayWindow } from "./env";

/**
 * Widgets the driver has not turned on. They stay out of the live tree until
 * enabled, so a light PC does not keep every overlay mounted and hidden.
 */
export const DEFAULT_SECONDARY_DISABLED = [
  "radar",
  "pit",
  "tires",
  "flatmap",
  "traffic",
  "sessionBar",
  "weather",
  "spotter",
  "electronics",
  "flagMatrix",
  "tachometer",
  "lapTimer",
];

const LAYOUT_VERSION_KEY = "mmt-hud-layout-version";
const DISABLED_KEY = "mmt-hud-disabled-widgets";

type Slot = { parent: Node; next: ChildNode | null };

const parked = new Map<HTMLElement, Slot>();
let stageMountReady = false;
let floatMountReady = false;
let listenerStarted = false;
let demandBaseline: number | null = null;

export function readDisabledWidgets(): Set<string> {
  try {
    if (localStorage.getItem(LAYOUT_VERSION_KEY) !== "5") {
      localStorage.setItem(LAYOUT_VERSION_KEY, "5");
      localStorage.removeItem("mmt-hud-positions");
      localStorage.removeItem("mmt_float_hud_positions");
      const cleanDefault = new Set<string>(DEFAULT_SECONDARY_DISABLED);
      localStorage.setItem(DISABLED_KEY, JSON.stringify(Array.from(cleanDefault)));
      return cleanDefault;
    }
    const raw = localStorage.getItem(DISABLED_KEY);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {
    // keep the safe default
  }
  return new Set(DEFAULT_SECONDARY_DISABLED);
}

export function writeDisabledWidgets(set: Set<string>): void {
  try {
    localStorage.setItem(DISABLED_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
}

function widgetDepth(el: HTMLElement): number {
  let depth = 0;
  let node: Node | null = el;
  while (node) {
    depth += 1;
    node = node.parentNode;
  }
  return depth;
}

function readyRoots(): ParentNode[] {
  const roots: ParentNode[] = [];
  if (stageMountReady) {
    const stage = document.getElementById("overlayStage");
    if (stage) roots.push(stage);
  }
  if (floatMountReady) {
    const host = document.getElementById("floatingOverlayHost");
    if (host) roots.push(host);
  }
  return roots;
}

function inRoots(el: HTMLElement, roots: ParentNode[]): boolean {
  if (el.isConnected && roots.some((root) => root.contains(el))) return true;
  const slot = parked.get(el);
  if (!slot) return false;
  const parent = slot.parent;
  if (roots.some((root) => root === parent || root.contains(parent))) return true;
  return parent instanceof HTMLElement && parent !== el && inRoots(parent, roots);
}

/** Detach disabled widgets and put enabled ones back. Listeners stay on the node. */
export function mountOnlyEnabledWidgets(disabled: Set<string>): void {
  const roots = readyRoots();
  if (roots.length === 0) return;

  const live = Array.from(document.querySelectorAll<HTMLElement>("[data-widget]")).filter((el) => inRoots(el, roots));
  const stored = Array.from(parked.keys()).filter((el) => inRoots(el, roots));
  const unique = Array.from(new Set([...live, ...stored]));

  const toPark = unique.filter((el) => {
    const key = el.dataset.widget || "";
    if (key && key === stagePreviewKey && el.parentNode === document.getElementById("overlayStage")) return false;
    return Boolean(key) && disabled.has(key) && el.isConnected;
  });
  toPark.sort((a, b) => widgetDepth(b) - widgetDepth(a));
  for (const el of toPark) {
    const parent = el.parentNode;
    if (!parent) continue;
    parked.set(el, { parent, next: el.nextSibling });
    el.remove();
  }

  const toRestore = unique.filter((el) => {
    const key = el.dataset.widget || "";
    return Boolean(key) && !disabled.has(key) && parked.has(el);
  });
  toRestore.sort((a, b) => widgetDepth(a) - widgetDepth(b));
  for (const el of toRestore) {
    const slot = parked.get(el);
    if (!slot) continue;
    const { parent, next } = slot;
    if (next && next.parentNode === parent) parent.insertBefore(el, next);
    else parent.appendChild(el);
    parked.delete(el);
  }
}

/**
 * Studio preview of a widget the driver has turned off: it is parked (detached) by
 * mountOnlyEnabledWidgets, so selecting it in the studio list showed the whole layout instead.
 * Mount it temporarily on the stage for the preview only (never written to localStorage); the next
 * mount pass parks it again if it is still disabled, unless it is the current preview.
 */
let stagePreviewKey: string | null = null;

export function setStagePreviewWidget(key: string | null): void {
  stagePreviewKey = key;
  if (!stageMountReady) return;
  const stage = document.getElementById("overlayStage");
  if (stage && key) {
    for (const [el, slot] of Array.from(parked.entries())) {
      if (el.dataset.widget !== key || slot.parent !== stage) continue;
      const { parent, next } = slot;
      if (next && next.parentNode === parent) parent.insertBefore(el, next);
      else parent.appendChild(el);
      parked.delete(el);
    }
  }
  mountOnlyEnabledWidgets(readDisabledWidgets());
}

export function enabledWidgetIds(disabled: Set<string>): string[] {
  const ids: string[] = [];
  document.querySelectorAll<HTMLElement>("[data-widget-toggle]").forEach((btn) => {
    const id = btn.dataset.widgetToggle || "";
    if (id && !disabled.has(id)) ids.push(id);
  });
  return ids;
}

function paintToggleButtons(disabled: Set<string>): void {
  document.querySelectorAll<HTMLButtonElement>("[data-widget-toggle]").forEach((btn) => {
    const key = btn.dataset.widgetToggle || "";
    const active = !disabled.has(key);
    btn.setAttribute("aria-pressed", String(active));
    if (btn.classList.contains("mmt-shell-toggle")) btn.classList.toggle("is-on", active);
  });
  const total = document.querySelectorAll("#mmtCompactWidgetList [data-widget-toggle]").length;
  const badge = document.getElementById("mmtActiveWidgetsCount");
  if (badge && total > 0) {
    const active = Math.max(0, total - Array.from(document.querySelectorAll<HTMLElement>("#mmtCompactWidgetList [data-widget-toggle]")).filter((btn) => disabled.has(btn.dataset.widgetToggle || "")).length);
    badge.textContent = `${active}/${total} activos`;
  }
}

function disabledFromEnabled(enabled: string[]): Set<string> {
  const on = new Set(enabled);
  const disabled = new Set<string>();
  document.querySelectorAll<HTMLElement>("[data-widget-toggle]").forEach((btn) => {
    const id = btn.dataset.widgetToggle || "";
    if (id && !on.has(id)) disabled.add(id);
  });
  return disabled;
}

/** Studio drag binds first. Parking before that would drop the listeners. */
export function markStageMountReady(): void {
  stageMountReady = true;
  mountOnlyEnabledWidgets(readDisabledWidgets());
}

/** Float-widget drag binds in the overlay window. Park only after that. */
export function markFloatMountReady(): void {
  floatMountReady = true;
  mountOnlyEnabledWidgets(readDisabledWidgets());
}

export async function syncOverlayWindow(disabled: Set<string>, present: boolean): Promise<void> {
  const toggles = document.querySelectorAll("[data-widget-toggle]");
  if (toggles.length === 0) return;
  const enabled = enabledWidgetIds(disabled);
  const grew = demandBaseline !== null && enabled.length > demandBaseline;
  demandBaseline = enabled.length;
  try {
    const { inTauri } = await import("./env");
    if (!inTauri()) return;
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("sync_overlay_widgets", { enabled, present: present || grew });
  } catch {
    // Browser preview has no overlay window.
  }
}

export function publishDisabledWidgets(set: Set<string>, present = false): void {
  writeDisabledWidgets(set);
  mountOnlyEnabledWidgets(set);
  paintToggleButtons(set);
  void syncOverlayWindow(set, present);
}

function restoreAllParked(): void {
  for (const [el, slot] of parked) {
    const { parent, next } = slot;
    if (next && next.parentNode === parent) parent.insertBefore(el, next);
    else parent.appendChild(el);
  }
  parked.clear();
}

export function startOverlayDemand(): void {
  floatMountReady = !isHudOverlayWindow();
  if (listenerStarted || typeof window === "undefined") return;
  listenerStarted = true;
  document.addEventListener(
    "click",
    (ev) => {
      const target = ev.target;
      if (!(target instanceof Element)) return;
      const hit = target.closest("#btnTopReset, #btnResetLayout, #btnFloatResetLayout, #btnRestoreHudV2");
      if (!hit) return;
      restoreAllParked();
      // Float reset lays cards out after an async monitor read. Reparking here
      // would hide them before that layout. The reset event remounts afterwards.
      if (hit.id === "btnFloatResetLayout") return;
      queueMicrotask(() => mountOnlyEnabledWidgets(readDisabledWidgets()));
    },
    true,
  );
  void import("@tauri-apps/api/event")
    .then(async ({ listen }) => {
      await listen<string[]>("mmt-overlay-widgets", (ev) => {
        const disabled = disabledFromEnabled(ev.payload || []);
        mountOnlyEnabledWidgets(disabled);
        paintToggleButtons(disabled);
        demandBaseline = (ev.payload || []).length;
      });
      await listen("mmt-reset-positions", () => {
        restoreAllParked();
        // The HUD window remounts after its own async layout; the studio has none.
        if (!isHudOverlayWindow()) mountOnlyEnabledWidgets(readDisabledWidgets());
      });
    })
    .catch(() => {});
  if (floatMountReady) mountOnlyEnabledWidgets(readDisabledWidgets());
  void syncOverlayWindow(readDisabledWidgets(), false);
}
