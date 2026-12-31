import { I18nManager } from "../i18n/i18n-manager";
import { IrsdkClient } from "../irsdk/irsdk-client";
import {
  buildSessionMetricView,
  classifySessionKind,
  renderSessionMetricHtml,
  type SessionKind,
} from "./session-metrics";

let selected: SessionKind | null = null;
let wired = false;

function emptyCopy() {
  const t = I18nManager.getInstance();
  return {
    practice: t.t("tel.empty.practice"),
    qualy: t.t("tel.empty.qualy"),
    race: t.t("tel.empty.race"),
  };
}

function labels() {
  const t = I18nManager.getInstance();
  return {
    best: t.t("tel.best"),
    last: t.t("tel.last"),
    delta: t.t("tel.delta"),
    bop: t.t("tel.bop"),
    sectors: t.t("tel.sectors"),
    fuel: t.t("tel.fuel"),
    wear: t.t("tel.wear"),
    balance: t.t("tel.balance"),
    laps: t.t("tel.laps"),
  };
}

function demoFilled(kind: SessionKind) {
  try {
    const q = new URLSearchParams(location.search);
    if (q.get("filled") !== "1") return null;
    if (q.get("tel") && q.get("tel") !== kind) return null;
  } catch {
    return null;
  }
  if (kind === "practice") {
    return {
      sessionType: "Practice",
      lapTimes: [121.4, 120.8, 120.2],
      bestLap: 120.2,
      lastLap: 120.8,
      sectors: [32.1, 44.0, 44.7],
      bestSectors: [31.9, 43.8, 44.5],
      fuelL: 42.5,
      fuelPerLap: 3.12,
      tireWearPct: [94, 93, 91, 90],
      balance: 0.12,
      bopDelta: 0.18,
    };
  }
  if (kind === "qualy") {
    return {
      sessionType: "Qualify",
      lapTimes: [119.4, 119.1],
      bestLap: 119.1,
      lastLap: 119.1,
      sectors: [31.6, 43.5, 44.0],
      bestSectors: [31.6, 43.5, 44.0],
      fuelL: 18.0,
      fuelPerLap: 3.05,
      tireWearPct: [98, 97, 97, 96],
      balance: -0.04,
      bopDelta: -0.05,
    };
  }
  return {
    sessionType: "Race",
    lapTimes: [120.6, 120.4, 120.9],
    bestLap: 120.4,
    lastLap: 120.9,
    sectors: [32.0, 44.1, 44.8],
    bestSectors: [31.8, 43.9, 44.6],
    fuelL: 28.4,
    fuelPerLap: 3.18,
    tireWearPct: [82, 80, 78, 77],
    balance: 0.21,
    bopDelta: 0.32,
  };
}

function liveInput(kind: SessionKind) {
  try {
    if (new URLSearchParams(location.search).get("empty") === "1") {
      return { sessionType: kind === "practice" ? "Practice" : kind === "qualy" ? "Qualify" : "Race" };
    }
  } catch {}
  const demo = demoFilled(kind);
  if (demo) return demo;
  const state = IrsdkClient.getInstance().getLatestState();
  if (!state) return { sessionType: kind };
  const idx = state.camCarIdx;
  const last = state.frame.carIdxLastLapTime?.[idx] ?? 0;
  const best = state.frame.carIdxBestLapTime?.[idx] ?? 0;
  return {
    sessionType: kind === "practice" ? "Practice" : kind === "qualy" ? "Qualify" : "Race",
    lapTimes: last > 0 ? [last] : [],
    bestLap: best,
    lastLap: last,
    fuelL: state.fuel?.fuelRemainingL,
    fuelPerLap: state.fuel?.avgBurnPerLap,
    tireWearPct: state.frame.tireWearPct,
  };
}

export function paintTelemetrySessionView(): void {
  const host = document.getElementById("telSessionMetrics");
  if (!host) return;
  try {
    const tel = new URLSearchParams(location.search).get("tel");
    if (tel === "practice" || tel === "qualy" || tel === "race") selected = tel;
  } catch {}
  const liveKind = classifySessionKind(IrsdkClient.getInstance().getLatestState()?.session.sessionType);
  const kind = selected ?? liveKind;
  const view = buildSessionMetricView(liveInput(kind), emptyCopy());
  host.innerHTML = renderSessionMetricHtml(view, labels());
  document.querySelectorAll<HTMLButtonElement>("[data-tel-session]").forEach((btn) => {
    const on = btn.dataset.telSession === kind;
    btn.classList.toggle("bg-white/10", on);
    btn.classList.toggle("text-white", on);
    btn.classList.toggle("text-r-muted", !on);
  });
}

export function initTelemetrySessionView(): void {
  if (wired) {
    paintTelemetrySessionView();
    return;
  }
  wired = true;
  try {
    const tel = new URLSearchParams(location.search).get("tel");
    if (tel === "practice" || tel === "qualy" || tel === "race") selected = tel;
  } catch {}
  document.querySelectorAll<HTMLButtonElement>("[data-tel-session]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.telSession;
      if (next === "practice" || next === "qualy" || next === "race") {
        selected = next;
        paintTelemetrySessionView();
      }
    });
  });
  I18nManager.getInstance().subscribe(() => paintTelemetrySessionView());
  paintTelemetrySessionView();
}
