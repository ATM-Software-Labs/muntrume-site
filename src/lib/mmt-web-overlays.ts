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
}

export function initMmtWebOverlays(): void {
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
      case "inputs": {
        const phase = tickCount * 0.14;
        const wave = Math.sin(phase);
        const throttle = wave > -0.25 ? Math.min(1, 0.72 + wave * 0.34) : 0;
        const brake = wave <= -0.25 ? Math.min(1, (-wave - 0.18) * 1.15) : 0;
        const deltaSec = Math.sin(phase * 0.35) * 0.48;
        if (elDelta) {
          renderLiveDeltaCanvas(elDelta, deltaSec, true);
        }
        if (elPedals) {
          renderGpuPedalsWidget(elPedals, {
            throttle,
            brake,
            clutch: 0,
            steering: Math.sin(phase * 0.7) * 0.45,
            absActive: brake > 0.78,
            speedKmh: Math.round(135 + throttle * 125 - brake * 65),
            gear: throttle > 0.8 ? 5 : brake > 0.4 ? 3 : 4,
            rpm: Math.round(4200 + throttle * 3800),
          });
        }
        break;
      }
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
    } else if (sessionMode === "race") {
      rawFrame.sessionLapsRemainEx = 18;
      rawFrame.sessionTimeRemain = 2460;
    }
    const state = client.processTelemetryFrame(rawFrame);
    state.session = {
      ...state.session,
      sessionType: sessionMode === "qualy" ? "Lone Qualify" : "Race",
    };
    latestState = state;
    renderActiveWidget(state);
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
    if (descTitle) descTitle.textContent = it.title;
    if (descText) descText.textContent = it.desc;
    if (descList) {
      descList.innerHTML = (it.details || []).map((d) => `<li>${d}</li>`).join("");
    }
    if (latestState) renderActiveWidget(latestState);
  }

  function applySessionMode(mode: WebSessionMode): void {
    sessionMode = mode;
    sessionBtns.forEach((b) => {
      b.classList.toggle("is-active", b.dataset.ovSession === mode);
    });
    if (stageBadge) {
      stageBadge.textContent =
        mode === "qualy"
          ? "QUALY · 1 VUELTA · MOTORSPORT LIVE"
          : mode === "replay"
            ? "REPLAY · REVISIÓN EN PISTA"
            : "RACE · IMSA MULTICLASS · LIVE";
    }
    stepTelemetry();
  }

  navBtns.forEach((b) => {
    b.addEventListener("click", () => {
      const id = b.dataset.ovSelect as WebOverlayId | undefined;
      if (id) selectOverlay(id);
    });
  });

  sessionBtns.forEach((b) => {
    b.addEventListener("click", () => {
      const mode = (b.dataset.ovSession as WebSessionMode) || "race";
      applySessionMode(mode);
    });
  });

  // Initial render + 12 Hz live update loop matching MMT Sync telemetry tick
  stepTelemetry();
  window.setInterval(stepTelemetry, 85);
}
