/**
 * Métricas accionables de telemetría por tipo de sesión.
 * Nunca expone NaN, undefined ni bloques duplicados.
 */

import { finiteOr } from "../core/math-guards";

export type SessionKind = "practice" | "qualy" | "race";

export interface SessionMetricInput {
  sessionType?: string;
  lapTimes?: number[];
  bestLap?: number;
  lastLap?: number;
  sectors?: number[];
  bestSectors?: number[];
  fuelL?: number;
  fuelPerLap?: number;
  tireWearPct?: number[];
  balance?: number;
  bopDelta?: number;
}

export interface SessionMetricView {
  kind: SessionKind;
  empty: boolean;
  emptyReason: string;
  bestLapText: string;
  lastLapText: string;
  deltaBestText: string;
  deltaBopText: string;
  sectorsText: string[];
  fuelText: string;
  degradationText: string;
  balanceText: string;
  lapCount: number;
}

export function classifySessionKind(sessionType?: string): SessionKind {
  const t = String(sessionType || "").toLowerCase();
  if (t.includes("qualif")) return "qualy";
  if (t.includes("race")) return "race";
  return "practice";
}

export function formatLapSafe(seconds: unknown): string {
  const n = finiteOr(seconds, NaN);
  if (!Number.isFinite(n) || n <= 0) return "--:--.---";
  const mins = Math.floor(n / 60);
  const secs = n % 60;
  const text = `${mins}:${secs.toFixed(3).padStart(6, "0")}`;
  if (/nan|undefined|infinity/i.test(text)) return "--:--.---";
  return text;
}

export function formatDeltaSafe(seconds: unknown): string {
  const n = finiteOr(seconds, NaN);
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  const text = `${sign}${n.toFixed(3)}s`;
  if (/nan|undefined|infinity/i.test(text)) return "—";
  return text;
}

export function uniqueFinite(values: unknown[]): number[] {
  const out: number[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const n = finiteOr(raw, NaN);
    if (!Number.isFinite(n)) continue;
    const key = n.toFixed(4);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

function avg(values: number[]): number | null {
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  const v = sum / values.length;
  return Number.isFinite(v) ? v : null;
}

export function buildSessionMetricView(input: SessionMetricInput, emptyCopy: Record<SessionKind, string>): SessionMetricView {
  const kind = classifySessionKind(input.sessionType);
  const laps = uniqueFinite(input.lapTimes ?? []).filter((t) => t > 0);
  const best = finiteOr(input.bestLap, NaN);
  const last = finiteOr(input.lastLap, NaN);
  const bestOk = Number.isFinite(best) && best > 0 ? best : (laps.length ? Math.min(...laps) : NaN);
  const lastOk = Number.isFinite(last) && last > 0 ? last : (laps.length ? laps[laps.length - 1] : NaN);
  const sectors = (input.sectors ?? []).map((s) => finiteOr(s, NaN));
  const bestSectors = (input.bestSectors ?? []).map((s) => finiteOr(s, NaN));
  const sectorsText = [0, 1, 2].map((i) => {
    const cur = sectors[i];
    const ref = bestSectors[i];
    if (!Number.isFinite(cur) || cur <= 0) return "—";
    if (Number.isFinite(ref) && ref > 0) return `${cur.toFixed(3)} (${formatDeltaSafe(cur - ref)})`;
    return cur.toFixed(3);
  });

  const fuel = finiteOr(input.fuelL, NaN);
  const burn = finiteOr(input.fuelPerLap, NaN);
  let fuelText = "—";
  if (Number.isFinite(fuel) && fuel >= 0) {
    fuelText = `${fuel.toFixed(1)} L`;
    if (Number.isFinite(burn) && burn > 0) fuelText += ` · ${burn.toFixed(2)} L/v`;
  }

  const wear = uniqueFinite(input.tireWearPct ?? []).filter((w) => w >= 0 && w <= 100);
  const wearAvg = avg(wear);
  const degradationText = wearAvg === null ? "—" : `${Math.round(wearAvg)}%`;

  const balance = finiteOr(input.balance, NaN);
  const balanceText = Number.isFinite(balance) ? balance.toFixed(2) : "—";

  const bop = finiteOr(input.bopDelta, NaN);
  const empty = laps.length === 0 && !(Number.isFinite(bestOk) && bestOk > 0);

  const view: SessionMetricView = {
    kind,
    empty,
    emptyReason: empty ? (emptyCopy[kind] || emptyCopy.practice) : "",
    bestLapText: formatLapSafe(bestOk),
    lastLapText: formatLapSafe(lastOk),
    deltaBestText: Number.isFinite(lastOk) && Number.isFinite(bestOk) ? formatDeltaSafe(lastOk - bestOk) : "—",
    deltaBopText: Number.isFinite(bop) ? formatDeltaSafe(bop) : "—",
    sectorsText,
    fuelText,
    degradationText,
    balanceText,
    lapCount: laps.length,
  };

  const blob = JSON.stringify(view);
  if (/NaN|undefined|Infinity/.test(blob)) {
    return {
      ...view,
      bestLapText: view.bestLapText.includes("NaN") ? "--:--.---" : view.bestLapText,
      lastLapText: view.lastLapText.includes("NaN") ? "--:--.---" : view.lastLapText,
      deltaBestText: /NaN|undefined/.test(view.deltaBestText) ? "—" : view.deltaBestText,
      deltaBopText: /NaN|undefined/.test(view.deltaBopText) ? "—" : view.deltaBopText,
      fuelText: /NaN|undefined/.test(view.fuelText) ? "—" : view.fuelText,
    };
  }
  return view;
}

export function renderSessionMetricHtml(view: SessionMetricView, labels: {
  best: string;
  last: string;
  delta: string;
  bop: string;
  sectors: string;
  fuel: string;
  wear: string;
  balance: string;
  laps: string;
}): string {
  if (view.empty) {
    return `<div class="mmt-session-empty" data-session="${view.kind}" style="padding:18px;border:1px solid rgba(255,255,255,.08);border-radius:12px;color:#94a3b8;font:12px/1.4 ui-monospace,monospace">${escapeHtml(view.emptyReason)}</div>`;
  }
  return `
    <div class="mmt-session-metrics" data-session="${view.kind}" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;font:12px/1.3 ui-monospace,monospace">
      <div><span style="color:#94a3b8">${labels.best}</span><strong style="display:block;color:#34d399">${view.bestLapText}</strong></div>
      <div><span style="color:#94a3b8">${labels.last}</span><strong style="display:block;color:#f8fafc">${view.lastLapText}</strong></div>
      <div><span style="color:#94a3b8">${labels.delta}</span><strong style="display:block;color:#fbbf24">${view.deltaBestText}</strong></div>
      <div><span style="color:#94a3b8">${labels.bop}</span><strong style="display:block;color:#7dd3fc">${view.deltaBopText}</strong></div>
      <div><span style="color:#94a3b8">${labels.sectors}</span><strong style="display:block;color:#e2e8f0">${view.sectorsText.join(" · ")}</strong></div>
      <div><span style="color:#94a3b8">${labels.fuel}</span><strong style="display:block;color:#34d399">${view.fuelText}</strong></div>
      <div><span style="color:#94a3b8">${labels.wear}</span><strong style="display:block;color:#f8fafc">${view.degradationText}</strong></div>
      <div><span style="color:#94a3b8">${labels.balance}</span><strong style="display:block;color:#f8fafc">${view.balanceText}</strong></div>
      <div><span style="color:#94a3b8">${labels.laps}</span><strong style="display:block;color:#f8fafc">${view.lapCount}</strong></div>
    </div>
  `;
}

function escapeHtml(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
