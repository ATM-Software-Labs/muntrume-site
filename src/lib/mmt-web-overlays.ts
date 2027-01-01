/**
 * Shared Web Exporter for REAL MMT Sync Desktop Overlays.
 * Directly imports the production renderers & telemetry pipeline from `desktop/src/irsdk/`
 * so visitors on `muntru.me/overlay/` interact with the authentic app widgets in real time.
 */
import { MockTelemetryProvider } from "../../desktop/src/irsdk/mock-telemetry";
import { IrsdkClient } from "../../desktop/src/irsdk/irsdk-client";
import {
  renderStandingsWidget,
  renderRelativeWidget,
  renderFuelWidget,
  renderGpuPedalsWidget,
  renderTireStatusWidget,
} from "../../desktop/src/irsdk/overlay-renderer";
import { renderFlatTrackMapCanvas } from "../../desktop/src/irsdk/flat-track-map";
import { renderLiveDeltaCanvas } from "../../desktop/src/irsdk/live-delta-bar";
import {
  renderMirrorProximityWings,
  renderLiveTrackMapCanvas,
} from "../../desktop/src/irsdk/proximity-radar";
import { renderWeatherSofWidget } from "../../desktop/src/irsdk/weather-laps-widget";
import type { IrsdkComputedState } from "../../desktop/src/irsdk/types";

export type WebOverlayId =
  | "standings"
  | "relative"
  | "trackmap"
  | "flatmap"
  | "fuel"
  | "inputs"
  | "radar"
  | "weather";

export type WebSessionMode = "race" | "qualy" | "replay";

interface OverlayMeta {
  id: WebOverlayId;
  title: string;
  desc: string;
  details: string[];
  titleKey?: string;
  descKey?: string;
  detailKeys?: string[];
}

type MmtWebOverlayWindow = Window & {
  __mmtWebOverlaysTeardown?: () => void;
  __mmtFitHud?: () => void;
  muntruI18n?: { t?: (key: string) => string | null; lang?: string };
};

function tOverlay(key: string | undefined, fallback: string): string {
  if (!key) return fallback;
  try {
    const value = (window as MmtWebOverlayWindow).muntruI18n?.t?.(key);
    if (typeof value === "string" && value) return value;
  } catch {
    /* Spanish source stays in the fallback */
  }
  return fallback;
}

function fitHudMounts(): void {
  const scalePref = (() => {
    try {
      const raw = localStorage.getItem("mmt_browser_hud_prefs_v1");
      const parsed = raw ? JSON.parse(raw) as { scale?: number } : null;
      const n = Number(parsed?.scale);
      return Number.isFinite(n) && n > 0 ? n / 100 : 1;
    } catch {
      return 1;
    }
  })();
  document.querySelectorAll<HTMLElement>(".ov-hud-fit").forEach((fit) => {
    const inner = fit.querySelector<HTMLElement>(":scope > .ov-hud-fit__inner");
    if (!inner) return;
    inner.style.transform = "none";
    inner.style.marginBottom = "0px";
    inner.style.marginRight = "0px";
    inner.style.maxWidth = "none";
    inner.style.width = "max-content";
    inner.style.flexShrink = "0";
    const avail = Math.max(1, fit.clientWidth);
    const nested = inner.querySelector<HTMLElement>(".mmt-v2-std, .mmt-v2-rel, canvas, #mmtWebRadar, #mmtWebFuel, #mmtWebPedals, #mmtWebWeather, #mmtWebTires");
    const naturalW = Math.max(inner.scrollWidth, inner.offsetWidth, nested?.scrollWidth || 0, nested?.offsetWidth || 0, 1);
    const naturalH = Math.max(inner.scrollHeight, inner.offsetHeight, nested?.scrollHeight || 0, nested?.offsetHeight || 0, 1);
    const fitScale = Math.min(1, avail / naturalW);
    const scale = fitScale * scalePref;
    const visualW = naturalW * scale;
    const offsetX = Math.max(0, (avail - visualW) / 2);
    if (scale < 0.999 || scalePref !== 1 || offsetX > 0.5) {
      inner.style.transformOrigin = "top left";
      inner.style.transform = `translateX(${offsetX}px) scale(${scale})`;
      inner.style.marginBottom = `${Math.round(naturalH * (scale - 1))}px`;
    }
    fit.style.height = `${Math.ceil(naturalH * scale)}px`;
  });
}

export function initMmtWebOverlays(): void {
  // Dedupe: re-running init (view transitions, HMR, double script) tears down the previous loops/listeners first.
  const w = window as MmtWebOverlayWindow;
  if (w.__mmtWebOverlaysTeardown) w.__mmtWebOverlaysTeardown();
  const ac = new AbortController();
  let intervalId = 0;
  let rafId = 0;
  let stopped = false;
  const metaEl = document.getElementById("ovItemsMeta");
  let items: OverlayMeta[] = [];
  try {
    items = metaEl ? (JSON.parse(metaEl.textContent || "[]") as OverlayMeta[]) : [];
  } catch {
    items = [];
  }
  const byId = new Map<string, OverlayMeta>(items.map((it) => [it.id, it]));

  let activeId: WebOverlayId = "standings";
  let sessionMode: WebSessionMode = "race";
  let tickCount = 0;

  const navBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-ov-select]"));
  const views = Array.from(document.querySelectorAll<HTMLElement>("[data-ov-view]"));
  const sessionBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-ov-session]"));
  const descTitle = document.getElementById("ovDescTitle");
  const descText = document.getElementById("ovDescText");
  const descList = document.getElementById("ovDescList");
  const stageBadge = document.getElementById("ovStageBadge");

  // Real MMT Sync telemetry pipeline
  const mock = new MockTelemetryProvider();
  const client = new IrsdkClient();
  const initialSession = mock.getSessionInfo();
  // Seed client with the mock session info
  (client as unknown as { sessionState: typeof initialSession }).sessionState = initialSession;

  // Target mount nodes for the 8 authentic MMT Sync widgets
  const elStandings = document.getElementById("mmtWebStandings");
  const elRelative = document.getElementById("mmtWebRelative");
  const elTrackMap = document.getElementById("mmtWebTrackMap") as HTMLCanvasElement | null;
  const elFlatMap = document.getElementById("mmtWebFlatMap") as HTMLCanvasElement | null;
  const elFuel = document.getElementById("mmtWebFuel");
  const elDelta = document.getElementById("mmtWebDelta") as HTMLCanvasElement | null;
  const elPedals = document.getElementById("mmtWebPedals");
  const elRadar = document.getElementById("mmtWebRadar");
  const elWeather = document.getElementById("mmtWebWeather");
  const elTires = document.getElementById("mmtWebTires");

  let latestState: IrsdkComputedState | null = null;

  function renderActiveWidget(state: IrsdkComputedState): void {
    switch (activeId) {
      case "standings":
        if (elStandings) renderStandingsWidget(elStandings, state);
        break;
      case "relative":
        if (elRelative) renderRelativeWidget(elRelative, state);
        break;
      case "trackmap":
        if (elTrackMap) renderLiveTrackMapCanvas(elTrackMap, state);
        break;
      case "flatmap":
        if (elFlatMap) renderFlatTrackMapCanvas(elFlatMap, state);
        break;
      case "fuel":
        if (elFuel) renderFuelWidget(elFuel, state);
        break;
      case "inputs":
        // Inputs & Delta are driven at smooth 60 FPS in stepInputs60fps()
        break;
      case "radar": {
        // Cycle realistic proximity states (Left, Right, 3-Wide) so visitors see real alerts
        const cycle = Math.floor(tickCount / 18) % 3;
        const radarState: IrsdkComputedState = {
          ...state,
          frame: {
            ...state.frame,
            carLeftRight: cycle === 0 ? 2 : cycle === 1 ? 3 : 4,
          },
        };
        if (elRadar) renderMirrorProximityWings(elRadar, radarState);
        break;
      }
      case "weather":
        if (elWeather) renderWeatherSofWidget(elWeather, state);
        if (elTires) renderTireStatusWidget(elTires, state);
        break;
    }
  }

  function stepTelemetry(): void {
    tickCount += 1;
    const rawFrame = mock.nextFrame(sessionMode === "replay", false);
    if (sessionMode === "qualy") {
      rawFrame.sessionLapsRemainEx = 2;
      rawFrame.sessionTimeRemain = 480;
      rawFrame.sessionTime = 120; // 10 min Lone Qualify
    } else if (sessionMode === "race") {
      // 1 h timed race: remaining clock counts down live (Standings V2 shows "50:24/1h" and "6/≈35.80")
      rawFrame.sessionLapsRemainEx = 32767;
      rawFrame.sessionTimeRemain = Math.max(60, 3600 - rawFrame.sessionTime);
    }
    let state: IrsdkComputedState;
    try {
      state = client.processTelemetryFrame(rawFrame);
    } catch {
      return; // missing/partial telemetry during a session transition: skip this tick
    }
    if (!state || !state.frame) return;
    state.session = {
      ...state.session,
      sessionType: sessionMode === "qualy" ? "Lone Qualify" : "Race",
    };
    latestState = state;
    try {
      renderActiveWidget(state);
      fitHudMounts();
    } catch (err) {
      console.warn("[mmt-web-overlays] render skipped", err);
    }
  }

  function selectOverlay(id: WebOverlayId): void {
    const it = byId.get(id);
    if (!it) return;
    activeId = id;
    navBtns.forEach((b) => {
      const on = b.dataset.ovSelect === id;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    views.forEach((v) => {
      v.hidden = v.dataset.ovView !== id;
    });
    if (descTitle) {
      descTitle.textContent = tOverlay(it.titleKey, it.title);
      if (it.titleKey) descTitle.setAttribute("data-i18n", it.titleKey);
    }
    if (descText) {
      descText.textContent = tOverlay(it.descKey, it.desc);
      if (it.descKey) descText.setAttribute("data-i18n", it.descKey);
    }
    if (descList) {
      descList.innerHTML = (it.details || []).map((d, i) => {
        const key = it.detailKeys?.[i];
        const text = tOverlay(key, d);
        return key ? `<li data-i18n="${key}">${text}</li>` : `<li>${text}</li>`;
      }).join("");
    }
    if (latestState) {
      try {
        renderActiveWidget(latestState);
      } catch (err) {
        console.warn("[mmt-web-overlays] render skipped", err);
      }
    }
    syncInputsRaf();
    requestAnimationFrame(() => fitHudMounts());
  }

  function applySessionMode(mode: WebSessionMode): void {
    sessionMode = mode;
    sessionBtns.forEach((b) => {
      b.classList.toggle("is-active", b.dataset.ovSession === mode);
    });
    if (stageBadge) {
      const key = mode === "qualy" ? "overlay.stage.qualy" : mode === "replay" ? "overlay.stage.replay" : "overlay.stage.race";
      const fallback =
        mode === "qualy"
          ? "QUALY · 1 VUELTA · EN VIVO"
          : mode === "replay"
            ? "REPLAY · REVISIÓN EN PISTA"
            : "CARRERA · IMSA MULTICLASE · EN VIVO";
      stageBadge.setAttribute("data-i18n", key);
      stageBadge.textContent = tOverlay(key, fallback);
    }
    stepTelemetry();
  }

  navBtns.forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.dataset.ovSelect as WebOverlayId | undefined;
      if (id) selectOverlay(id);
    }, { signal: ac.signal });
  });

  sessionBtns.forEach((b) => {
    b.addEventListener("click", () => {
      const mode = (b.dataset.ovSession as WebSessionMode) || "race";
      applySessionMode(mode);
    }, { signal: ac.signal });
  });

  // Realistic 60 FPS cornering & trail-braking telemetry loop for Inputs & Delta
  const inputsStartMs = performance.now();
  function sampleRealisticCorner(nowMs: number) {
    // 5.5-second realistic GT3 corner cycle: straight -> threshold brake -> smooth trail braking -> apex -> exit
    const u = ((nowMs - inputsStartMs) % 5500) / 5500;
    let throttle = 0;
    let brake = 0;
    let steering = 0;
    let speedKmh = 210;
    let gear = 4;

    if (u < 0.24) {
      // Full throttle straight
      const k = u / 0.24;
      throttle = 1.0;
      brake = 0;
      steering = Math.sin(k * Math.PI) * 0.04;
      speedKmh = 225 + k * 34;
      gear = k > 0.55 ? 6 : 5;
    } else if (u < 0.32) {
      // Sharp threshold braking hit (0 -> 94%)
      const k = (u - 0.24) / 0.08;
      throttle = Math.max(0, 1 - k * 3.5);
      brake = Math.pow(Math.sin(k * (Math.PI / 2)), 0.7) * 0.94;
      steering = k * 0.14;
      speedKmh = 259 - k * 48;
      gear = k > 0.55 ? 4 : 5;
    } else if (u < 0.64) {
      // Smooth concave trail-braking release (94% -> 0%) while turning into apex
      const k = (u - 0.32) / 0.32;
      throttle = 0;
      brake = 0.94 * Math.pow(1 - k, 1.85);
      steering = 0.14 + Math.sin(k * Math.PI * 0.85) * 0.95;
      speedKmh = 211 - k * 95;
      gear = k < 0.35 ? 4 : k < 0.72 ? 3 : 2;
    } else if (u < 0.72) {
      // Apex rotation & smooth throttle pickup
      const k = (u - 0.64) / 0.08;
      throttle = k * 0.38;
      brake = 0;
      steering = 1.05 - k * 0.22;
      speedKmh = 116 + k * 14;
      gear = 2;
    } else {
      // Progressive corner exit acceleration (38% -> 100%)
      const k = (u - 0.72) / 0.28;
      throttle = Math.min(1, 0.38 + Math.pow(k, 0.75) * 0.65);
      brake = 0;
      steering = 0.83 * Math.pow(1 - k, 1.4);
      speedKmh = 130 + k * 95;
      gear = k < 0.3 ? 3 : k < 0.7 ? 4 : 5;
    }

    const deltaSec = -0.32 + Math.sin(u * Math.PI * 2) * 0.26;
    return {
      throttle,
      brake,
      steering,
      speedKmh: Math.round(speedKmh),
      gear,
      deltaSec,
      absActive: brake > 0.84,
      rpm: Math.round(4100 + throttle * 3900),
    };
  }

  function syncInputsRaf(): void {
    const shouldRun = !stopped && !document.hidden && activeId === "inputs";
    if (shouldRun && !rafId) {
      rafId = window.requestAnimationFrame(tickInputs60fps);
    } else if (!shouldRun && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function tickInputs60fps(nowMs: number): void {
    rafId = 0;
    if (stopped || document.hidden || activeId !== "inputs") return;
    try {
      const s = sampleRealisticCorner(nowMs);
      if (elDelta) renderLiveDeltaCanvas(elDelta, s.deltaSec, true);
      if (elPedals) {
        renderGpuPedalsWidget(elPedals, {
          throttle: s.throttle,
          brake: s.brake,
          clutch: 0,
          steering: s.steering,
          absActive: s.absActive,
          speedKmh: s.speedKmh,
          gear: s.gear,
          rpm: s.rpm,
        });
      }
    } catch (err) {
      console.warn("[mmt-web-overlays] 60fps tick skipped", err);
    }
    syncInputsRaf();
  }

  // Initial render + 12 Hz telemetry tick + on-demand 60 FPS smooth pedals loop
  stepTelemetry();
  intervalId = window.setInterval(() => {
    if (!document.hidden) stepTelemetry();
  }, 85);
  syncInputsRaf();
  fitHudMounts();
  w.__mmtFitHud = fitHudMounts;

  const onResize = () => fitHudMounts();
  window.addEventListener("resize", onResize, { signal: ac.signal });
  document.addEventListener("muntru:i18n", () => {
    const activeBtn = document.querySelector<HTMLElement>(".ov-nav-btn.is-active");
    const id = (activeBtn?.dataset.ovSelect as WebOverlayId | undefined) || activeId;
    selectOverlay(id);
    applySessionMode(sessionMode);
  }, { signal: ac.signal });
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => fitHudMounts());
    document.querySelectorAll(".ov-hud-fit, .ov-stage__canvas").forEach((el) => ro.observe(el));
    ac.signal.addEventListener("abort", () => ro.disconnect());
  }

  document.addEventListener("visibilitychange", syncInputsRaf, { signal: ac.signal });

  const teardown = (): void => {
    stopped = true;
    window.clearInterval(intervalId);
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    ac.abort();
    if (w.__mmtWebOverlaysTeardown === teardown) delete w.__mmtWebOverlaysTeardown;
    if (w.__mmtFitHud === fitHudMounts) delete w.__mmtFitHud;
  };
  w.__mmtWebOverlaysTeardown = teardown;
  window.addEventListener("pagehide", (ev) => {
    if (!(ev as PageTransitionEvent).persisted) teardown();
  }, { signal: ac.signal });
  document.addEventListener("astro:before-swap", teardown, { signal: ac.signal });
}
