/**
 * MMT Sync — Lap Timer tracker (real iRacing data only).
 *
 * Inputs, all from the live IRSDK frame of the player's car:
 *   - CarIdxLap[PlayerCarIdx]            → lap counter (a lap completes when it increments)
 *   - CarIdxLastLapTime[PlayerCarIdx]    → time of the lap just completed (iRacing fills it a
 *                                          few hundred ms after the line, so we wait for it)
 *   - CarIdxBestLapTime[PlayerCarIdx]    → session best of the player
 *   - CarIdxLapDistPct[PlayerCarIdx] + SessionTime → current lap clock and sector splits
 *   - SplitTimeInfo.Sectors (YAML)       → sector boundaries for the theoretical optimal
 *
 * Nothing is invented: every value stays `null` until the sim has produced it.
 */

import type { IrsdkComputedState } from "./types";

export interface LapTimerLap {
  lap: number;
  timeSec: number;
}

export interface LapTimerSnapshot {
  currentSec: number | null;
  bestSec: number | null;
  optimalSec: number | null;
  lastSec: number | null;
  /** Newest first, at most 5. */
  recent: LapTimerLap[];
}

interface PendingLap {
  lap: number;
  sinceSessionTime: number;
  prevLastLap: number;
}

const MAX_RECENT = 5;
const MAX_KEEP = 32;

function finitePositive(n: unknown): number | null {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
}

export class LapTimerTracker {
  private sessionKey = "";
  private lastFrameKey = "";
  private lastLap = -1;
  private lapStartTime: number | null = null;
  private pending: PendingLap | null = null;
  private laps: LapTimerLap[] = [];

  private prevPct: number | null = null;
  private prevTime: number | null = null;
  private sectorIdx = -1;
  private sectorStart: number | null = null;
  private sectorClean = false;
  private bestSectors: number[] = [];
  private sectorCount = 0;

  private snapshot: LapTimerSnapshot = { currentSec: null, bestSec: null, optimalSec: null, lastSec: null, recent: [] };

  public reset(): void {
    this.lastLap = -1;
    this.lapStartTime = null;
    this.pending = null;
    this.laps = [];
    this.prevPct = null;
    this.prevTime = null;
    this.sectorIdx = -1;
    this.sectorStart = null;
    this.sectorClean = false;
    this.bestSectors = [];
    this.snapshot = { currentSec: null, bestSec: null, optimalSec: null, lastSec: null, recent: [] };
  }

  private sectorStarts(state: IrsdkComputedState): number[] {
    const raw = state.session?.sectors ?? [];
    const starts = raw
      .map((s) => s.startPct)
      .filter((p) => typeof p === "number" && Number.isFinite(p) && p >= 0 && p < 1)
      .sort((a, b) => a - b);
    if (starts.length === 0 || starts[0] > 0.0005) starts.unshift(0);
    return starts;
  }

  private sectorOf(pct: number, starts: number[]): number {
    let idx = 0;
    for (let i = 0; i < starts.length; i += 1) {
      if (pct >= starts[i]) idx = i;
    }
    return idx;
  }

  private closeSector(at: number): void {
    if (this.sectorIdx < 0 || this.sectorStart === null || !this.sectorClean) return;
    const dt = at - this.sectorStart;
    if (dt > 1 && dt < 600) {
      const prev = this.bestSectors[this.sectorIdx];
      if (prev === undefined || dt < prev) this.bestSectors[this.sectorIdx] = dt;
    }
  }

  public observe(state: IrsdkComputedState | null): LapTimerSnapshot {
    const frame = state?.frame;
    if (!state || !frame) return this.snapshot;
    const player = Number.isInteger(frame.playerCarIdx) && frame.playerCarIdx >= 0 ? frame.playerCarIdx : state.playerCarIdx;
    if (typeof player !== "number" || player < 0) return this.snapshot;

    const sessionNum = Number.isFinite(frame.sessionNum) ? frame.sessionNum : state.session?.sessionNum ?? 0;
    const key = `${state.session?.weekendInfo?.trackId ?? 0}:${sessionNum}`;
    if (key !== this.sessionKey) {
      this.sessionKey = key;
      this.reset();
    }

    const t = frame.sessionTime;
    const lap = frame.carIdxLap?.[player];
    const pct = frame.carIdxLapDistPct?.[player];
    const lastLapTime = frame.carIdxLastLapTime?.[player] ?? -1;
    const frameKey = `${t}:${lap}:${pct}`;
    if (frameKey === this.lastFrameKey) return this.snapshot;
    this.lastFrameKey = frameKey;

    if (typeof t !== "number" || !Number.isFinite(t) || typeof lap !== "number" || lap < 0 || frame.isReplayPlaying) {
      this.prevPct = null;
      this.prevTime = null;
      return this.snapshot;
    }

    // Time went backwards (session restart / replay jump): start over cleanly.
    if (this.prevTime !== null && t < this.prevTime - 1) {
      this.reset();
      this.sessionKey = key;
    }

    const starts = this.sectorStarts(state);
    if (starts.length !== this.sectorCount) {
      this.sectorCount = starts.length;
      this.bestSectors = [];
      this.sectorIdx = -1;
      this.sectorStart = null;
    }

    const gap = this.prevTime === null ? Infinity : t - this.prevTime;
    const continuous = gap > 0 && gap < 1.5;
    const onPit = Boolean(frame.carIdxOnPitRoad?.[player]);

    // Lap completion.
    if (this.lastLap >= 0 && lap > this.lastLap) {
      // Interpolate the line crossing when we have the previous sample.
      let crossT = t;
      if (continuous && this.prevPct !== null && typeof pct === "number" && pct < this.prevPct) {
        const span = 1 - this.prevPct + pct;
        if (span > 0) crossT = (this.prevTime as number) + ((1 - this.prevPct) / span) * gap;
      }
      this.closeSector(crossT);
      this.pending = { lap: this.lastLap, sinceSessionTime: t, prevLastLap: lastLapTime };
      this.lapStartTime = crossT;
      this.sectorIdx = 0;
      this.sectorStart = crossT;
      this.sectorClean = continuous && !onPit;
    } else if (this.lastLap >= 0 && lap < this.lastLap) {
      // Tow / reset: the lap clock is no longer meaningful.
      this.lapStartTime = null;
      this.sectorIdx = -1;
      this.sectorStart = null;
    }
    this.lastLap = lap;

    // Resolve the time of the lap just completed once iRacing publishes it.
    if (this.pending) {
      const waited = t - this.pending.sinceSessionTime;
      const changed = lastLapTime !== this.pending.prevLastLap;
      if ((changed || waited > 3) && waited >= 0) {
        if (lastLapTime > 0 && lastLapTime < 3600 && !this.laps.some((l) => l.lap === this.pending?.lap)) {
          this.laps.push({ lap: this.pending.lap, timeSec: Math.round(lastLapTime * 1000) / 1000 });
          if (this.laps.length > MAX_KEEP) this.laps.shift();
        }
        this.pending = null;
      } else if (waited > 8) {
        this.pending = null;
      }
    }

    // Sector splits for the theoretical optimal (only when we saw the whole sector).
    if (typeof pct === "number" && pct >= 0 && starts.length >= 2) {
      const idx = this.sectorOf(pct, starts);
      if (this.sectorIdx >= 0 && idx === this.sectorIdx + 1 && this.prevPct !== null && continuous) {
        const boundary = starts[idx];
        const dp = pct - this.prevPct;
        const crossT = dp > 0 ? (this.prevTime as number) + ((boundary - this.prevPct) / dp) * gap : t;
        this.closeSector(crossT);
        this.sectorIdx = idx;
        this.sectorStart = crossT;
        this.sectorClean = !onPit;
      } else if (this.sectorIdx >= 0 && idx !== this.sectorIdx) {
        // Skipped a boundary (pause, tow, teleport): this sector does not count.
        this.sectorIdx = idx;
        this.sectorStart = null;
        this.sectorClean = false;
      }
      if (onPit || !continuous) this.sectorClean = false;
    }

    this.prevPct = typeof pct === "number" ? pct : null;
    this.prevTime = t;

    const sdkBest = finitePositive(frame.carIdxBestLapTime?.[player]);
    const ownBest = this.laps.length > 0 ? Math.min(...this.laps.map((l) => l.timeSec)) : null;
    const bestSec = sdkBest ?? ownBest;
    let optimalSec: number | null = null;
    if (starts.length >= 2 && this.bestSectors.length === starts.length && this.bestSectors.every((s) => typeof s === "number")) {
      const sum = this.bestSectors.reduce((acc, s) => acc + s, 0);
      optimalSec = bestSec !== null ? Math.min(sum, bestSec) : sum;
    }
    const currentSec = this.lapStartTime !== null && t >= this.lapStartTime ? t - this.lapStartTime : null;

    this.snapshot = {
      currentSec,
      bestSec,
      optimalSec,
      lastSec: finitePositive(lastLapTime) ?? (this.laps.length ? this.laps[this.laps.length - 1].timeSec : null),
      recent: this.laps.slice(-MAX_RECENT).reverse(),
    };
    return this.snapshot;
  }
}

export const sharedLapTimerTracker = new LapTimerTracker();
