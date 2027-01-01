import type { IrsdkComputedState, LeaderboardEntry } from "./types";

export interface LiveIRatingEstimate {
  sof: number;
  delta: number;
  currentIr: number;
  projectedIr: number;
  classFieldSize: number;
  myClassPos: number;
}

const BR1 = 1600 / Math.LN2;

/**
 * Estimates Strength of Field (SOF) and live iRating gain/loss for the active
 * driver in their car class using iRacing's pairwise Elo model.
 */
export function estimateLiveIRating(state: IrsdkComputedState | null): LiveIRatingEstimate | null {
  if (!state || !state.leaderboard || state.leaderboard.length < 2) return null;

  const activeIdx = state.camCarIdx;
  const driverByIdx = new Map<number, number>();
  for (const d of Object.values(state.session.driverInfo?.drivers ?? {})) {
    if (d.iRating > 0 && !d.isSpectator) {
      driverByIdx.set(d.carIdx, d.iRating);
    }
  }

  const activeEntry = state.leaderboard.find((e) => e.carIdx === activeIdx || e.isActiveCam);
  if (!activeEntry) return null;

  const myIr = driverByIdx.get(activeEntry.carIdx) ?? 0;
  if (myIr <= 0) return null;

  const myClass = activeEntry.carClassShortName;
  const classPeers: Array<{ entry: LeaderboardEntry; ir: number }> = [];
  for (const entry of state.leaderboard) {
    if (myClass && entry.carClassShortName !== myClass) continue;
    const ir = driverByIdx.get(entry.carIdx) ?? 0;
    if (ir > 0) classPeers.push({ entry, ir });
  }

  const n = classPeers.length;
  if (n < 2) return null;

  // SOF = br1 * ln(N / sum(exp(-ir / br1)))
  let expSum = 0;
  for (const p of classPeers) {
    expSum += Math.exp(-p.ir / BR1);
  }
  const sof = Math.round(BR1 * Math.log(n / expSum));

  // Pairwise expected score vs actual finish order in class
  const myRank = classPeers.findIndex((p) => p.entry.carIdx === activeEntry.carIdx);
  if (myRank < 0) return null;

  const kFactor = 200 / n;
  let deltaSum = 0;
  for (let j = 0; j < n; j++) {
    if (j === myRank) continue;
    const oppIr = classPeers[j].ir;
    const expectedWin = 1 / (1 + Math.exp((oppIr - myIr) / BR1));
    const actualWin = myRank < j ? 1 : 0;
    deltaSum += (actualWin - expectedWin) * kFactor;
  }

  const delta = Math.round(deltaSum);
  return {
    sof,
    delta,
    currentIr: myIr,
    projectedIr: Math.max(0, myIr + delta),
    classFieldSize: n,
    myClassPos: myRank + 1,
  };
}

export function formatIRatingDelta(delta: number): string {
  return delta >= 0 ? `+${delta} iR` : `${delta} iR`;
}

export function formatSofShort(sof: number): string {
  if (sof >= 1000) return `${(sof / 1000).toFixed(1)}k`;
  return `${sof}`;
}

export function computeClassSof(iRatings: number[]): number {
  const valid = iRatings.filter((ir) => ir > 0);
  if (valid.length === 0) return 0;
  let expSum = 0;
  for (const ir of valid) expSum += Math.exp(-ir / BR1);
  return Math.round(BR1 * Math.log(valid.length / expSum));
}

export interface DynamicIRatingInputEntry {
  carIdx: number;
  classKey: string;
  position: number;
  iRating: number;
  isDnf?: boolean;
  onPitRoad?: boolean;
}

export interface DynamicIRatingResultEntry {
  carIdx: number;
  classKey: string;
  sof: number;
  currentIr: number;
  delta: number | null;
  projectedIr: number;
  projectedPos: number;
  isDnf: boolean;
  onPitRoad: boolean;
}

export interface DynamicIRatingOptions {
  /** Session type label (e.g. "Race", "Practice", "Qualify", "Offline Test"). */
  sessionType?: string;
}

const NON_RATED_SESSION_RE = /practice|test|offline|warmup|warm-up/i;

export function isRatedSessionType(sessionType?: string): boolean {
  if (!sessionType) return true;
  return !NON_RATED_SESSION_RE.test(sessionType);
}

/**
 * Pure, testable dynamic iRating calculator grouped by class/SOF.
 * - Handles missing/invalid iRating safely (delta: null).
 * - Returns delta: null for Practice / Test / Offline / Warmup sessions.
 * - Handles ties in finishing position by assigning actualWin = 0.5.
 * - Preserves DNF/PIT flags without breaking SOF or Elo math.
 */
export function computeDynamicIRatingTable(
  entries: DynamicIRatingInputEntry[],
  options: DynamicIRatingOptions = {},
): Map<number, DynamicIRatingResultEntry> {
  const result = new Map<number, DynamicIRatingResultEntry>();
  if (!Array.isArray(entries) || entries.length === 0) return result;

  const isRated = isRatedSessionType(options.sessionType);
  const byClass = new Map<string, DynamicIRatingInputEntry[]>();

  for (const e of entries) {
    const classKey = (e.classKey || "ALL").trim().toUpperCase() || "ALL";
    const list = byClass.get(classKey);
    if (list) list.push(e);
    else byClass.set(classKey, [e]);
  }

  for (const [classKey, classEntries] of byClass.entries()) {
    const sorted = [...classEntries].sort((a, b) => {
      const pa = Number.isFinite(a.position) && a.position > 0 ? a.position : Number.MAX_SAFE_INTEGER;
      const pb = Number.isFinite(b.position) && b.position > 0 ? b.position : Number.MAX_SAFE_INTEGER;
      if (pa !== pb) return pa - pb;
      if (Boolean(a.isDnf) !== Boolean(b.isDnf)) return a.isDnf ? 1 : -1;
      return a.carIdx - b.carIdx;
    });

    const ratedPeers = sorted.filter((p) => Number.isFinite(p.iRating) && p.iRating > 0);
    const sof = ratedPeers.length >= 2 ? computeClassSof(ratedPeers.map((p) => p.iRating)) : 0;
    const n = ratedPeers.length;
    const kFactor = n >= 2 ? 200 / n : 0;

    const deltaByCarIdx = new Map<number, number>();
    if (isRated && n >= 2 && sof > 0) {
      for (let i = 0; i < n; i++) {
        const me = ratedPeers[i];
        const myIr = me.iRating;
        let deltaSum = 0;
        for (let j = 0; j < n; j++) {
          if (i === j) continue;
          const opp = ratedPeers[j];
          const expectedWin = 1 / (1 + Math.exp((opp.iRating - myIr) / BR1));
          const samePos =
            Number.isFinite(me.position) &&
            me.position > 0 &&
            me.position === opp.position &&
            Boolean(me.isDnf) === Boolean(opp.isDnf);
          const actualWin = samePos ? 0.5 : i < j ? 1 : 0;
          deltaSum += (actualWin - expectedWin) * kFactor;
        }
        deltaByCarIdx.set(me.carIdx, Math.round(deltaSum));
      }
    }

    for (let idx = 0; idx < sorted.length; idx++) {
      const e = sorted[idx];
      const currentIr = Number.isFinite(e.iRating) && e.iRating > 0 ? Math.round(e.iRating) : 0;
      const delta = deltaByCarIdx.has(e.carIdx) ? (deltaByCarIdx.get(e.carIdx) as number) : null;
      const projectedPos = Number.isFinite(e.position) && e.position > 0 ? e.position : idx + 1;
      result.set(e.carIdx, {
        carIdx: e.carIdx,
        classKey,
        sof,
        currentIr,
        delta,
        projectedIr: delta !== null ? Math.max(0, currentIr + delta) : currentIr,
        projectedPos,
        isDnf: Boolean(e.isDnf),
        onPitRoad: Boolean(e.onPitRoad),
      });
    }
  }

  return result;
}

/**
 * Estimates live projected iRating gain/loss for every driver in the leaderboard,
 * grouped by CarClassID (or carClassShortName) using iRacing's pairwise Elo model.
 */
export function estimateAllDriversIRatingDeltas(state: IrsdkComputedState | null): Map<number, number> {
  const result = new Map<number, number>();
  if (!state || !state.leaderboard || state.leaderboard.length < 2) return result;
  if (!isRatedSessionType(state.session?.sessionType)) return result;

  const driverByIdx = new Map<number, number>();
  for (const d of Object.values(state.session.driverInfo?.drivers ?? {})) {
    if (d.iRating > 0 && !d.isSpectator) {
      driverByIdx.set(d.carIdx, d.iRating);
    }
  }

  const inputs: DynamicIRatingInputEntry[] = state.leaderboard.map((entry) => ({
    carIdx: entry.carIdx,
    classKey: (entry.carClassShortName || "default").toUpperCase(),
    position: entry.classPosition || entry.position,
    iRating: driverByIdx.get(entry.carIdx) ?? 0,
    isDnf: state.frame?.carIdxTrackSurface?.[entry.carIdx] === -1,
    onPitRoad: entry.pitStatus === "PIT" || entry.pitStatus === "TOW",
  }));

  const table = computeDynamicIRatingTable(inputs, { sessionType: state.session?.sessionType });
  for (const [carIdx, row] of table.entries()) {
    if (row.delta !== null) result.set(carIdx, row.delta);
  }
  return result;
}

export type NormalizedSessionKind = "Practice" | "Qualify" | "Race" | "Offline";

/** Cleanly separates telemetry session context into Practice, Qualify, Race, or Offline. */
export function normalizeSessionKind(sessionType?: string): NormalizedSessionKind {
  const s = String(sessionType || "").trim().toLowerCase();
  if (!s || /offline|test/.test(s)) return "Offline";
  if (/qual/.test(s)) return "Qualify";
  if (/race/.test(s)) return "Race";
  return "Practice";
}

export interface SpectatorCarSummary {
  isSpectating: boolean;
  sessionKind: NormalizedSessionKind;
  carIdx: number;
  driverName: string;
  carNumber: string;
  currentPos: number;
  startPos: number | null;
  posDelta: number;
  startPosSource: "qualy" | "grid" | "live";
  sof: number;
  currentIr: number;
  estimatedIrDelta: number | null;
  projectedIr: number;
}

/**
 * Computes spectator/broadcast telemetry summary for the currently watched car (`camCarIdx`):
 * - Separates Practice / Qualify / Race cleanly (`estimatedIrDelta` is strictly `null` outside Race).
 * - Calculates positions gained/lost strictly from real Qualify/Grid start position (NEVER dorsal/carNumber).
 */
export function computeSpectatorSummary(state: IrsdkComputedState | null): SpectatorCarSummary | null {
  if (!state || !Array.isArray(state.leaderboard) || state.leaderboard.length === 0) return null;
  const activeSessionType =
    state.session?.sessionTypes?.[state.frame?.sessionNum ?? -1] ?? state.session?.sessionType;
  const sessionKind = normalizeSessionKind(activeSessionType);
  const watched = state.leaderboard.find((e) => e.carIdx === state.camCarIdx || e.isActiveCam);
  if (!watched) return null;

  const isSpectating =
    state.playerCarIdx < 0 ||
    state.camCarIdx !== state.playerCarIdx ||
    Boolean(state.session?.driverInfo?.drivers?.[state.playerCarIdx]?.isSpectator);

  // Real Qualy -> Grid -> Leaderboard recorded startPos (NEVER carNumber / dorsal)
  const qRes = state.session?.qualifyResults?.[watched.carIdx];
  const qPos = qRes && qRes.fastestTime > 0 ? (qRes.classPosition || qRes.position) : 0;
  const gPos = watched.gridClassPos || watched.gridPos || 0;
  const startPos =
    sessionKind === "Race"
      ? (qPos > 0 ? qPos : gPos > 0 ? gPos : watched.classPosition)
      : null;
  const startPosSource: "qualy" | "grid" | "live" =
    qPos > 0 ? "qualy" : gPos > 0 ? "grid" : watched.posDeltaSource ?? "live";
  const posDelta =
    sessionKind === "Race" && startPos !== null && startPos > 0 && watched.classPosition > 0
      ? startPos - watched.classPosition
      : 0;

  let estimatedIrDelta: number | null = null;
  let sof = 0;
  let currentIr = watched.iRatingExact ?? 0;
  let projectedIr = currentIr;

  if (sessionKind === "Race") {
    const est = estimateLiveIRating(state);
    if (est) {
      sof = est.sof;
      currentIr = est.currentIr;
      estimatedIrDelta = est.delta;
      projectedIr = est.projectedIr;
    }
  }

  return {
    isSpectating,
    sessionKind,
    carIdx: watched.carIdx,
    driverName: watched.driverName,
    carNumber: watched.carNumber,
    currentPos: watched.classPosition,
    startPos,
    posDelta,
    startPosSource,
    sof,
    currentIr,
    estimatedIrDelta,
    projectedIr,
  };
}
