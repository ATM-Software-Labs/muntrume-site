/**
 * Overlay en modo espectador: detecta si la cámara enfoca a otro piloto
 * (custId / userId distinto del propio) y estima el delta de iRating en vivo.
 */

import type { IrsdkComputedState } from "./types";
import {
  computeDynamicIRatingTable,
  formatIRatingDelta,
  isRatedSessionType,
  type DynamicIRatingInputEntry,
} from "./irating-calc";
import { positionsGained, resolveStartPosition, type StartSource } from "./qualify-start";

export interface SpectatorFocus {
  spectating: boolean;
  playerCustId: number;
  focusedCustId: number;
  focusedCarIdx: number;
  playerCarIdx: number;
  focusedName: string;
}

export interface SpectatorOverlayModel {
  spectating: boolean;
  focusedName: string;
  focusedCustId: number;
  iRating: number;
  iRatingDelta: number | null;
  iRatingDeltaText: string;
  classPos: number;
  startPos: number;
  startSource: StartSource | null;
  startLabel: string;
  posDelta: number;
  posDeltaText: string;
}

function driverCustId(state: IrsdkComputedState, carIdx: number): number {
  const d = state.session?.driverInfo?.drivers?.[carIdx];
  const id = d?.userId;
  return typeof id === "number" && Number.isFinite(id) && id > 0 ? id : 0;
}

export function detectSpectatorFocus(state: IrsdkComputedState | null): SpectatorFocus {
  const empty: SpectatorFocus = {
    spectating: false,
    playerCustId: 0,
    focusedCustId: 0,
    focusedCarIdx: -1,
    playerCarIdx: -1,
    focusedName: "",
  };
  if (!state) return empty;
  const playerCarIdx =
    typeof state.playerCarIdx === "number" && state.playerCarIdx >= 0
      ? state.playerCarIdx
      : (state.session?.driverInfo?.driverCarIdx ?? -1);
  const focusedCarIdx =
    typeof state.camCarIdx === "number" && state.camCarIdx >= 0 ? state.camCarIdx : playerCarIdx;
  const playerCustId = driverCustId(state, playerCarIdx);
  const focusedCustId = driverCustId(state, focusedCarIdx);
  const focused = state.session?.driverInfo?.drivers?.[focusedCarIdx];
  const focusedName = focused?.abbrevName || focused?.userName || "";

  let spectating = false;
  if (playerCustId > 0 && focusedCustId > 0) {
    spectating = playerCustId !== focusedCustId;
  } else if (playerCarIdx >= 0 && focusedCarIdx >= 0) {
    spectating = playerCarIdx !== focusedCarIdx;
  }
  if (state.isReplayPlaying && playerCustId > 0 && focusedCustId > 0 && playerCustId !== focusedCustId) {
    spectating = true;
  }

  return {
    spectating,
    playerCustId,
    focusedCustId,
    focusedCarIdx,
    playerCarIdx,
    focusedName,
  };
}

export function estimateFocusedIRatingDelta(state: IrsdkComputedState | null): number | null {
  if (!state || !Array.isArray(state.leaderboard) || state.leaderboard.length < 2) return null;
  if (!isRatedSessionType(state.session?.sessionType)) return null;
  const focus = detectSpectatorFocus(state);
  const targetIdx = focus.focusedCarIdx;
  const drivers = state.session?.driverInfo?.drivers ?? {};
  const inputs: DynamicIRatingInputEntry[] = [];
  for (const entry of state.leaderboard) {
    const drv = drivers[entry.carIdx];
    if (drv?.isSpectator) continue;
    inputs.push({
      carIdx: entry.carIdx,
      classKey: (entry.carClassShortName || "default").toUpperCase(),
      position: entry.classPosition || entry.position,
      iRating: drv && drv.iRating > 0 ? drv.iRating : (entry.iRatingExact ?? 0),
      isDnf: state.frame?.carIdxTrackSurface?.[entry.carIdx] === -1,
      onPitRoad: entry.pitStatus === "PIT" || entry.pitStatus === "TOW",
    });
  }
  const table = computeDynamicIRatingTable(inputs, { sessionType: state.session?.sessionType });
  const row = table.get(targetIdx);
  if (!row || row.delta === null) return null;
  return row.delta;
}

export function buildSpectatorOverlayModel(
  state: IrsdkComputedState | null,
  gridWord = "Grid",
): SpectatorOverlayModel | null {
  const focus = detectSpectatorFocus(state);
  if (!state || !focus.spectating) return null;
  const entry = state.leaderboard.find((e) => e.carIdx === focus.focusedCarIdx);
  const classPos = entry?.classPosition || entry?.position || 0;
  const start = resolveStartPosition({
    carIdx: focus.focusedCarIdx,
    qualify: state.session?.qualifyResults ?? findQualifyFromSession(state),
    gridClassPos: entry?.gridClassPos,
    gridOverallPos: entry?.gridPos,
    carNumber: entry?.carNumber,
  });
  const startPos = start?.startPos ?? 0;
  const posDelta = startPos > 0 && classPos > 0 ? positionsGained(startPos, classPos) : (entry?.posDelta ?? 0);
  const irDelta = estimateFocusedIRatingDelta(state);
  const ir = entry?.iRatingExact && entry.iRatingExact > 0
    ? entry.iRatingExact
    : (state.session?.driverInfo?.drivers?.[focus.focusedCarIdx]?.iRating ?? 0);

  let posDeltaText = "0";
  if (posDelta > 0) posDeltaText = `+${posDelta}`;
  else if (posDelta < 0) posDeltaText = `${posDelta}`;

  return {
    spectating: true,
    focusedName: focus.focusedName || entry?.abbrevName || entry?.driverName || "",
    focusedCustId: focus.focusedCustId,
    iRating: ir > 0 ? ir : 0,
    iRatingDelta: irDelta,
    iRatingDeltaText: irDelta === null ? "—" : formatIRatingDelta(irDelta),
    classPos,
    startPos,
    startSource: start?.source ?? null,
    startLabel: start?.source === "grid" ? gridWord : "",
    posDelta,
    posDeltaText,
  };
}

function findQualifyFromSession(state: IrsdkComputedState): Record<number, import("./types").SessionResultPosition> | undefined {
  const session = state.session;
  if (!session) return undefined;
  const types = session.sessionTypes ?? {};
  for (const [numStr, type] of Object.entries(types)) {
    if (/qualif/i.test(String(type))) {
      const block = session.sessionResults?.[Number(numStr)];
      if (block) return block;
    }
  }
  return session.qualifyResults;
}

export function renderSpectatorBannerHtml(model: SpectatorOverlayModel, labels: {
  spectating: string;
  iRating: string;
  gained: string;
  grid: string;
}): string {
  const ir = model.iRatingDeltaText;
  const irColor = model.iRatingDelta !== null && model.iRatingDelta < 0 ? "#fb7185" : "#34d399";
  const posColor = model.posDelta > 0 ? "#34d399" : model.posDelta < 0 ? "#fb7185" : "#e2e8f0";
  const startBit = model.startLabel
    ? `<span style="opacity:.75">${labels.grid} P${model.startPos || "—"}</span>`
    : (model.startPos > 0 ? `<span style="opacity:.75">Q P${model.startPos}</span>` : "");
  return `
    <div class="mmt-spectator-banner" data-spectator="1" style="pointer-events:none;position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:80;display:flex;gap:10px;align-items:center;padding:6px 12px;border-radius:8px;border:1px solid rgba(56,189,248,.45);background:rgba(8,12,18,.88);color:#f8fafc;font:700 11px/1.2 ui-monospace,monospace;letter-spacing:.02em;">
      <span style="color:#7dd3fc">${labels.spectating}</span>
      <span>${escapeHtml(model.focusedName)}</span>
      <span>P${model.classPos > 0 ? model.classPos : "—"}</span>
      ${startBit}
      <span style="color:${posColor}" title="${labels.gained}">${model.posDeltaText}</span>
      <span style="color:${irColor}" title="${labels.iRating}">${ir}</span>
    </div>
  `;
}

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
