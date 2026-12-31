/**
 * Posiciones ganadas/perdidas: siempre desde la clasificación real (qualy)
 * o, si no hay tiempo de qualy, desde la parrilla real de salida.
 * Nunca se usa el número de coche como posición de salida.
 */

import type { SessionInfoState, SessionResultPosition } from "./types";

export type StartSource = "qualy" | "grid";

export interface StartPosition {
  startPos: number;
  source: StartSource;
}

export interface QualifyRow {
  carIdx: number;
  position: number;
  classPosition: number;
  fastestTime: number;
}

function finitePos(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function finiteTime(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** iRacing a veces publica Position 0-based (0 = P1). Si aparece un 0, se suma 1. */
export function normalizeQualifyPositions(rows: QualifyRow[]): QualifyRow[] {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const zeroBased = rows.some((r) => r.position === 0 || r.classPosition === 0);
  return rows.map((r) => ({
    carIdx: r.carIdx,
    position: finitePos(zeroBased && r.position >= 0 ? r.position + 1 : r.position),
    classPosition: finitePos(zeroBased && r.classPosition >= 0 ? r.classPosition + 1 : r.classPosition),
    fastestTime: finiteTime(r.fastestTime),
  }));
}

export function qualifyRowsFromResults(
  results: Record<number, SessionResultPosition> | undefined,
): QualifyRow[] {
  if (!results) return [];
  const rows: QualifyRow[] = [];
  for (const res of Object.values(results)) {
    if (!res || typeof res.carIdx !== "number") continue;
    rows.push({
      carIdx: res.carIdx,
      position: Number(res.position) || 0,
      classPosition: Number(res.classPosition) || 0,
      fastestTime: finiteTime(res.fastestTime),
    });
  }
  return normalizeQualifyPositions(rows);
}

export function findQualifySessionResults(
  session: SessionInfoState | null | undefined,
): Record<number, SessionResultPosition> | undefined {
  if (!session) return undefined;
  const types = session.sessionTypes ?? {};
  const results = session.sessionResults ?? {};
  for (const [numStr, type] of Object.entries(types)) {
    if (/qualif/i.test(String(type))) {
      const block = results[Number(numStr)];
      if (block && Object.keys(block).length > 0) return block;
    }
  }
  if (session.qualifyResults && Object.keys(session.qualifyResults).length > 0) {
    return session.qualifyResults;
  }
  return undefined;
}

/**
 * Resuelve la posición de salida de un coche.
 * - Qualy si hay tiempo de vuelta válido.
 * - Grid si no hay tiempo de qualy (etiqueta "Grid").
 * - Nunca usa carNumber.
 */
export function resolveStartPosition(opts: {
  carIdx: number;
  qualify?: QualifyRow[] | Record<number, SessionResultPosition>;
  gridClassPos?: number;
  gridOverallPos?: number;
  carNumber?: string | number;
}): StartPosition | null {
  void opts.carNumber;
  const rows = Array.isArray(opts.qualify)
    ? normalizeQualifyPositions(opts.qualify)
    : qualifyRowsFromResults(opts.qualify);
  const row = rows.find((r) => r.carIdx === opts.carIdx);
  if (row && row.fastestTime > 0) {
    const startPos = row.classPosition || row.position;
    if (startPos > 0) return { startPos, source: "qualy" };
  }
  const grid = finitePos(opts.gridClassPos) || finitePos(opts.gridOverallPos);
  if (grid > 0) return { startPos: grid, source: "grid" };
  return null;
}

export function positionsGained(startPos: number, currentClassPos: number): number {
  const start = finitePos(startPos);
  const cur = finitePos(currentClassPos);
  if (start <= 0 || cur <= 0) return 0;
  return start - cur;
}

export function startSourceLabel(source: StartSource, gridWord = "Grid"): string {
  return source === "grid" ? gridWord : "";
}
