/**
 * MMT Sync — Pitbox Helper & Speed Limiter Engine (Bloque 2)
 * High precision pit lane guidance: Pit Speed delta, countdown to your specific pit stall,
 * brake marker warning for pit entry/box, and pitstop service stopwatch.
 *
 * The limit comes from WeekendInfo.TrackPitSpeedLimit (m/s). While that value has not
 * arrived, the readout is "—" and no speed alert is raised.
 */

import {
  brakingMarginMps,
  formatSpeedNumber,
  mpsToUnit,
  type SpeedUnit,
  unitSuffix,
} from "./pit-speed";

export interface PitboxInputState {
  onPitRoad: boolean;
  /** Live speed in km/h. Kept for existing callers and tests. */
  speedKmh: number;
  /**
   * Explicit km/h limit. Used only when `pitSpeedLimitMps` is not set.
   * `0` or omitted means the limit is unknown — never substitute a fake number.
   */
  pitSpeedLimitKmh?: number;
  /** Preferred internal limit, metres per second. `null` / `0` = not available yet. */
  pitSpeedLimitMps?: number | null;
  displayUnit?: SpeedUnit;
  distanceToStallMeters?: number;
  pitServiceTimeSeconds?: number;
  inPitTimeSeconds?: number;
}

export interface PitboxEvaluation {
  limitKnown: boolean;
  limitMps: number | null;
  limitKmh: number;
  speedKmh: number;
  speedDelta: number;
  isSpeeding: boolean;
  nearLimit: boolean;
  distToStall: number;
  shouldBrakeNow: boolean;
  inPitSec: number;
  stopSec: number;
  displayUnit: SpeedUnit;
  speedLabel: string;
  limitLabel: string;
}

function resolveLimitMps(state: PitboxInputState): number | null {
  if (typeof state.pitSpeedLimitMps === "number" && Number.isFinite(state.pitSpeedLimitMps) && state.pitSpeedLimitMps > 0) {
    return state.pitSpeedLimitMps;
  }
  if (typeof state.pitSpeedLimitKmh === "number" && Number.isFinite(state.pitSpeedLimitKmh) && state.pitSpeedLimitKmh > 0) {
    return state.pitSpeedLimitKmh / 3.6;
  }
  return null;
}

export class PitboxHelperEngine {
  private pitEntryTime: number | null = null;
  private pitStopTime: number | null = null;

  public evaluatePitState(state: PitboxInputState, now = Date.now()): PitboxEvaluation {
    const unit: SpeedUnit = state.displayUnit === "mph" ? "mph" : "kmh";
    const limitMps = resolveLimitMps(state);
    const speedMps = Math.max(0, (state.speedKmh || 0) / 3.6);
    const limitKnown = limitMps != null;
    const speedDeltaKmh = limitKnown ? Number(((speedMps - limitMps) * 3.6).toFixed(1)) : 0;
    const isSpeeding = limitKnown && speedDeltaKmh > 0.5;
    const margin = limitKnown ? brakingMarginMps(limitMps) : 0;
    const nearLimit = limitKnown && !isSpeeding && speedMps >= limitMps - margin && speedMps > 1;

    if (state.onPitRoad) {
      if (!this.pitEntryTime) this.pitEntryTime = now;
      if ((state.speedKmh || 0) < 1.0) {
        if (!this.pitStopTime) this.pitStopTime = now;
      }
    } else {
      this.pitEntryTime = null;
      this.pitStopTime = null;
    }

    const inPitSec = this.pitEntryTime ? Math.max(0, (now - this.pitEntryTime) / 1000) : 0;
    const stopSec = this.pitStopTime ? Math.max(0, (now - this.pitStopTime) / 1000) : 0;

    const distToStall = state.distanceToStallMeters ?? 0;
    const closeToStall = state.onPitRoad && distToStall > 0 && distToStall <= 15;
    const shouldBrakeNow = closeToStall || (state.onPitRoad && isSpeeding);

    return {
      limitKnown,
      limitMps,
      limitKmh: limitKnown ? Math.round(limitMps * 3.6) : 0,
      speedKmh: Math.round(state.speedKmh || 0),
      speedDelta: speedDeltaKmh,
      isSpeeding,
      nearLimit,
      distToStall: Math.max(0, Math.round(distToStall)),
      shouldBrakeNow,
      inPitSec: Number(inPitSec.toFixed(1)),
      stopSec: Number(stopSec.toFixed(1)),
      displayUnit: unit,
      speedLabel: formatSpeedNumber(speedMps > 0.2 ? speedMps : null, unit),
      limitLabel: formatSpeedNumber(limitMps, unit),
    };
  }

  public render(container: HTMLElement, state: PitboxInputState): void {
    if (!state.onPitRoad) {
      if (container.innerHTML !== "") container.innerHTML = "";
      return;
    }

    const ev = this.evaluatePitState(state);
    const unit = unitSuffix(ev.displayUnit);
    const boxBg = !ev.limitKnown
      ? "bg-[#0c1016]/92 border-white/15"
      : ev.isSpeeding
        ? "bg-rose-950/95 border-rose-500 animate-pulse"
        : ev.nearLimit
          ? "bg-amber-950/90 border-amber-400"
          : "bg-emerald-950/85 border-emerald-500/70";
    const speedColor = !ev.limitKnown
      ? "text-white/80"
      : ev.isSpeeding
        ? "text-rose-300"
        : ev.nearLimit
          ? "text-amber-300"
          : "text-emerald-300";

    const hasDist = ev.distToStall > 0;
    const distPct = hasDist ? Math.max(0, Math.min(100, 100 - (ev.distToStall / 120) * 100)) : 0;
    const marginTxt = ev.limitKnown && ev.limitMps
      ? `margen ${Math.round(mpsToUnit(brakingMarginMps(ev.limitMps), ev.displayUnit))} ${unit}`
      : "límite —";
    const distBarHtml = hasDist
      ? `<div class="mt-0.5 w-full h-2 rounded-[2px] bg-black/60 overflow-hidden relative border border-white/10">
           <div class="h-full transition-all duration-75 ${ev.shouldBrakeNow ? "bg-[#00ff88]" : "bg-amber-400"}" style="width:${distPct.toFixed(0)}%"></div>
           <span class="absolute inset-0 flex items-center justify-center text-[8px] font-black tracking-wider ${ev.shouldBrakeNow ? "text-[#00ff88]" : "text-white"}">${ev.shouldBrakeNow ? "FRENA / STOP" : `CAJÓN ${ev.distToStall} m`}</span>
         </div>`
      : "";

    const title = !ev.limitKnown ? "PIT LIMITER" : ev.isSpeeding ? "EXCESO PIT" : "PIT LIMITER";

    container.innerHTML = `
      <div class="w-[248px] px-1.5 py-1 rounded-[3px] border ${boxBg} text-white font-mono tabular-nums select-none">
        <div class="flex items-center justify-between gap-2 text-[10.5px] whitespace-nowrap leading-none">
          <span class="text-amber-300 font-extrabold tracking-wide">${title}</span>
          <span class="${speedColor} text-[13px] font-black tabular-nums">${ev.speedLabel}<span class="text-white/55 text-[10px] font-normal">/${ev.limitLabel} ${unit}</span></span>
          <span class="text-white/70 font-bold text-[9.5px]">${marginTxt}</span>
        </div>
        ${distBarHtml}
      </div>
    `;
  }
}
