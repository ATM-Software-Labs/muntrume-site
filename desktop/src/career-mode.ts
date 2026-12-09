export type CareerClass = "R" | "D" | "C" | "B" | "A";
export type CareerDiscipline = "Sports Car" | "Prototype" | "Touring Car" | "Formula";

export interface CareerParticipant {
  id: string;
  name: string;
  isPlayer: boolean;
  licenseClass: CareerClass;
  sr: number;
  irating: number;
  lastIrDelta: number;
  lastSrDelta: number;
  races: number;
}

export interface CareerRaceRecord {
  id: string;
  timestamp: number;
  discipline: CareerDiscipline;
  track: string;
  position: number;
  fieldSize: number;
  incidents: number;
  corners: number;
  irDelta: number;
  srDelta: number;
  classAfter: CareerClass;
}

export interface CareerState {
  discipline: CareerDiscipline;
  realIratingRef: number | null;
  sessionMode: "official" | "career_offline" | "test_offline";
  participants: CareerParticipant[];
  history: CareerRaceRecord[];
}

const STORAGE_KEY = "mmt_career_mode_v1";
const CLASS_ORDER: CareerClass[] = ["R", "D", "C", "B", "A"];

function defaultRivals(): CareerParticipant[] {
  return [
    { id: "player", name: "Piloto MMT (Tú)", isPlayer: true, licenseClass: "R", sr: 2.5, irating: 1350, lastIrDelta: 0, lastSrDelta: 0, races: 0 },
    { id: "riv-1", name: "L. Moreau", isPlayer: false, licenseClass: "R", sr: 2.62, irating: 1420, lastIrDelta: 0, lastSrDelta: 0, races: 0 },
    { id: "riv-2", name: "K. Takahashi", isPlayer: false, licenseClass: "R", sr: 2.48, irating: 1390, lastIrDelta: 0, lastSrDelta: 0, races: 0 },
    { id: "riv-3", name: "M. Lindqvist", isPlayer: false, licenseClass: "R", sr: 2.55, irating: 1310, lastIrDelta: 0, lastSrDelta: 0, races: 0 },
    { id: "riv-4", name: "D. Rossi", isPlayer: false, licenseClass: "R", sr: 2.41, irating: 1280, lastIrDelta: 0, lastSrDelta: 0, races: 0 },
    { id: "riv-5", name: "S. Vance", isPlayer: false, licenseClass: "R", sr: 2.71, irating: 1460, lastIrDelta: 0, lastSrDelta: 0, races: 0 },
  ];
}

export function loadCareerState(): CareerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CareerState;
      if (parsed && Array.isArray(parsed.participants) && parsed.participants.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore corrupt storage
  }
  return {
    discipline: "Sports Car",
    realIratingRef: null,
    sessionMode: "career_offline",
    participants: defaultRivals(),
    history: [],
  };
}

export function saveCareerState(state: CareerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function detectSessionMode(opts: {
  isOffline?: boolean;
  sessionType?: string;
  careerMode?: boolean;
}): "official" | "career_offline" | "test_offline" {
  const st = (opts.sessionType || "").toLowerCase();
  if (opts.careerMode || st.includes("career")) return "career_offline";
  if (opts.isOffline || st.includes("test") || st.includes("offline")) return "test_offline";
  return "official";
}

function applyClassTransition(licenseClass: CareerClass, sr: number): { licenseClass: CareerClass; sr: number } {
  let idx = CLASS_ORDER.indexOf(licenseClass);
  let nextSr = Number(sr.toFixed(2));
  if (nextSr >= 4.0 && idx < CLASS_ORDER.length - 1) {
    idx += 1;
    nextSr = 2.5;
  } else if (nextSr < 2.0 && idx > 0) {
    idx -= 1;
    nextSr = 2.5;
  }
  nextSr = Math.max(1.0, Math.min(4.99, nextSr));
  return { licenseClass: CLASS_ORDER[idx], sr: Number(nextSr.toFixed(2)) };
}

function computeIrDelta(ir: number, sof: number, pos: number, fieldSize: number): number {
  const expectedScore = 1 / (1 + Math.pow(10, (sof - ir) / 400));
  const actualScore = fieldSize > 1 ? 1 - (pos - 1) / (fieldSize - 1) : 0.5;
  return Math.round(64 * (actualScore - expectedScore));
}

function computeSrDelta(licenseClass: CareerClass, incidents: number, corners: number): number {
  const safeCorners = Math.max(20, corners);
  const cpi = safeCorners / Math.max(0.5, incidents + 0.5);
  const classFactor = 1 + CLASS_ORDER.indexOf(licenseClass) * 0.12;
  const raw = ((cpi - 18) / 140) / classFactor;
  return Number(Math.max(-0.45, Math.min(0.45, raw)).toFixed(2));
}

export function recordCareerRace(
  state: CareerState,
  input: { track: string; position: number; incidents: number; corners: number },
): CareerState {
  const fieldSize = state.participants.length;
  const sof = Math.round(state.participants.reduce((acc, p) => acc + p.irating, 0) / Math.max(1, fieldSize));
  const playerPos = Math.max(1, Math.min(fieldSize, Math.round(input.position)));

  // Assign rival positions deterministically around playerPos
  const rivalPositions: number[] = [];
  for (let p = 1; p <= fieldSize; p++) {
    if (p !== playerPos) rivalPositions.push(p);
  }

  let rIdx = 0;
  let playerIrDelta = 0;
  let playerSrDelta = 0;
  let playerClassAfter: CareerClass = "R";

  const nextParticipants = state.participants.map((p) => {
    const pos = p.isPlayer ? playerPos : rivalPositions[rIdx++] ?? fieldSize;
    const inc = p.isPlayer ? Math.max(0, input.incidents) : Math.max(0, Math.round((pos % 3) + (p.irating < sof ? 2 : 0)));
    const irDelta = computeIrDelta(p.irating, sof, pos, fieldSize);
    const srDelta = computeSrDelta(p.licenseClass, inc, input.corners);
    const transitioned = applyClassTransition(p.licenseClass, p.sr + srDelta);

    if (p.isPlayer) {
      playerIrDelta = irDelta;
      playerSrDelta = srDelta;
      playerClassAfter = transitioned.licenseClass;
    }

    return {
      ...p,
      irating: Math.max(300, p.irating + irDelta),
      sr: transitioned.sr,
      licenseClass: transitioned.licenseClass,
      lastIrDelta: irDelta,
      lastSrDelta: srDelta,
      races: p.races + 1,
    };
  });

  const record: CareerRaceRecord = {
    id: `cr-${Date.now()}`,
    timestamp: Date.now(),
    discipline: state.discipline,
    track: input.track || "Circuit Bugatti",
    position: playerPos,
    fieldSize,
    incidents: Math.max(0, input.incidents),
    corners: Math.max(20, input.corners),
    irDelta: playerIrDelta,
    srDelta: playerSrDelta,
    classAfter: playerClassAfter,
  };

  const next: CareerState = {
    ...state,
    participants: nextParticipants,
    history: [record, ...state.history].slice(0, 30),
  };
  saveCareerState(next);
  return next;
}

export function initCareerModePanel(hostId = "careerModePanel"): void {
  const host = document.getElementById(hostId);
  if (!host) return;
  let state = loadCareerState();

  const render = () => {
    const modeLabel =
      state.sessionMode === "career_offline"
        ? "Career Mode (2027 S1 Offline)"
        : state.sessionMode === "test_offline"
          ? "Test / Práctica Offline"
          : "Sesión Oficial Online";
    const refIr = state.realIratingRef !== null ? `${state.realIratingRef} iR` : "Sin lectura iR real aún";

    host.innerHTML = `
      <div class="rounded-xl border border-white/10 bg-[#0b0f17] p-3 text-xs text-slate-200">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <div class="font-semibold text-white">iRacing Career Mode · Progresión R → A</div>
            <div class="text-[11px] text-slate-400">Modo: <span class="text-sky-400">${modeLabel}</span> · iRating real de referencia: <span class="text-emerald-400 font-mono">${refIr}</span></div>
          </div>
          <div class="flex items-center gap-2">
            <select id="cmDiscipline" class="h-7 rounded border border-white/10 bg-[#090b0f] px-2 text-[11px]">
              ${(["Sports Car", "Prototype", "Touring Car", "Formula"] as CareerDiscipline[])
                .map((d) => `<option value="${d}" ${state.discipline === d ? "selected" : ""}>${d}</option>`)
                .join("")}
            </select>
            <button type="button" id="cmSimRaceBtn" class="h-7 rounded bg-sky-600 hover:bg-sky-500 px-2.5 text-[11px] font-medium text-white">Simular / Registrar Carrera</button>
          </div>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr class="border-b border-white/10 text-slate-400">
                <th class="py-1 pr-2">Piloto</th>
                <th class="py-1 pr-2">Clase</th>
                <th class="py-1 pr-2">SR</th>
                <th class="py-1 pr-2">iRating</th>
                <th class="py-1">Última</th>
              </tr>
            </thead>
            <tbody>
              ${state.participants
                .map(
                  (p) => `
                <tr class="border-b border-white/5 ${p.isPlayer ? "bg-sky-500/10 font-semibold" : ""}">
                  <td class="py-1 pr-2">${p.name}</td>
                  <td class="py-1 pr-2 font-mono">${p.licenseClass}</td>
                  <td class="py-1 pr-2 font-mono">${p.sr.toFixed(2)}</td>
                  <td class="py-1 pr-2 font-mono">${p.irating}</td>
                  <td class="py-1 font-mono">${p.lastIrDelta >= 0 ? "+" : ""}${p.lastIrDelta} iR / ${p.lastSrDelta >= 0 ? "+" : ""}${p.lastSrDelta.toFixed(2)} SR</td>
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    host.querySelector<HTMLSelectElement>("#cmDiscipline")?.addEventListener("change", (e) => {
      state.discipline = (e.currentTarget as HTMLSelectElement).value as CareerDiscipline;
      saveCareerState(state);
    });
    host.querySelector<HTMLButtonElement>("#cmSimRaceBtn")?.addEventListener("click", () => {
      const pos = Math.max(1, Math.min(state.participants.length, Math.ceil(Math.random() * state.participants.length)));
      const inc = Math.floor(Math.random() * 5);
      state = recordCareerRace(state, { track: "Circuit Bugatti", position: pos, incidents: inc, corners: 140 });
      render();
    });
  };

  render();
}
