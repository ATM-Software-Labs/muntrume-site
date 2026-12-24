import { invoke } from "@tauri-apps/api/core";
import { inTauri } from "./env";

export type CareerClass = "R" | "D" | "C" | "B" | "A";
export type CareerDiscipline = "Sports Car" | "Prototype" | "Touring Car" | "Formula";

export interface CareerLocalDriver {
  name: string;
  source: string;
  irating: number | null;
}

export interface CareerFilesSnapshot {
  iracing_dir: string;
  found_files: string[];
  seasons: string[];
  drivers: CareerLocalDriver[];
  real_irating: number | null;
}

export interface CareerParticipant {
  id: string;
  name: string;
  isPlayer: boolean;
  licenseClass: CareerClass;
  sr: number;
  irating: number | null;
  lastIrDelta: number;
  lastSrDelta: number;
  races: number;
  source: string;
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

const STORAGE_KEY = "mmt_career_mode_real_v2";
const CLASS_ORDER: CareerClass[] = ["R", "D", "C", "B", "A"];

export function loadCareerState(): CareerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CareerState;
      if (parsed && Array.isArray(parsed.participants)) {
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
    participants: [],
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

export function recordRealCareerRace(
  state: CareerState,
  input: { track: string; position: number; fieldSize: number; incidents: number; corners: number },
): CareerState {
  const fieldSize = Math.max(2, Math.round(input.fieldSize));
  const playerPos = Math.max(1, Math.min(fieldSize, Math.round(input.position)));

  let participants = [...state.participants];
  let player = participants.find((p) => p.isPlayer);
  if (!player) {
    player = {
      id: "player",
      name: "Piloto (Tú)",
      isPlayer: true,
      licenseClass: "R",
      sr: 2.5,
      irating: state.realIratingRef,
      lastIrDelta: 0,
      lastSrDelta: 0,
      races: 0,
      source: "Registro real",
    };
    participants = [player, ...participants];
  }

  const baseIr = player.irating ?? state.realIratingRef;
  const knownIrs = participants.map((p) => p.irating).filter((v): v is number => typeof v === "number");
  const sof =
    knownIrs.length > 0
      ? Math.round(knownIrs.reduce((a, b) => a + b, 0) / knownIrs.length)
      : baseIr;

  const irDelta =
    baseIr !== null && sof !== null ? computeIrDelta(baseIr, sof, playerPos, fieldSize) : 0;
  const srDelta = computeSrDelta(player.licenseClass, Math.max(0, input.incidents), input.corners);
  const transitioned = applyClassTransition(player.licenseClass, player.sr + srDelta);

  const nextParticipants = participants.map((p) =>
    p.isPlayer
      ? {
          ...p,
          irating: baseIr !== null ? Math.max(300, baseIr + irDelta) : null,
          sr: transitioned.sr,
          licenseClass: transitioned.licenseClass,
          lastIrDelta: irDelta,
          lastSrDelta: srDelta,
          races: p.races + 1,
        }
      : p,
  );

  const record: CareerRaceRecord = {
    id: `cr-${Date.now()}`,
    timestamp: Date.now(),
    discipline: state.discipline,
    track: input.track.trim() || "Circuito sin especificar",
    position: playerPos,
    fieldSize,
    incidents: Math.max(0, input.incidents),
    corners: Math.max(20, input.corners),
    irDelta,
    srDelta,
    classAfter: transitioned.licenseClass,
  };

  const next: CareerState = {
    ...state,
    participants: nextParticipants,
    history: [record, ...state.history].slice(0, 30),
  };
  saveCareerState(next);
  return next;
}

interface LiveSessionState {
  mode: string;
  sessionType: string;
  trackName: string;
  carName: string;
  realIrating: number | null;
  isOfficial: boolean;
}

export function initCareerModePanel(hostId = "careerModePanel"): void {
  const host = document.getElementById(hostId);
  if (!host) return;
  let state = loadCareerState();
  let localSnap: CareerFilesSnapshot | null = null;
  let liveSession: LiveSessionState | null = null;
  let filesFeedback = "";

  const formatLiveMode = (): string => {
    if (!liveSession || liveSession.mode === "closed") {
      return state.sessionMode === "career_offline"
        ? "Career Mode (Offline)"
        : state.sessionMode === "test_offline"
          ? "Test / Práctica Offline"
          : "Sin sesión activa en iRacing";
    }
    const modeMap: Record<string, string> = {
      on_track: "En pista",
      in_pits: "En boxes",
      replay: "Replay",
      in_sim: "En simulador",
    };
    const base = modeMap[liveSession.mode] || liveSession.mode;
    const kind = liveSession.isOfficial
      ? `${liveSession.sessionType || "Sesión"} Oficial`
      : liveSession.sessionType || "Práctica / Test";
    return `${base} · ${kind}`;
  };

  const render = () => {
    const modeLabel = formatLiveMode();
    const effectiveIr = liveSession?.realIrating ?? state.realIratingRef;
    const refIr = effectiveIr !== null ? `${effectiveIr} iR` : "No disponible (sin lectura real)";
    const liveContext =
      liveSession && liveSession.mode !== "closed" && (liveSession.trackName || liveSession.carName)
        ? ` · ${[liveSession.carName, liveSession.trackName].filter(Boolean).join(" @ ")}`
        : "";
    const seasonsText =
      localSnap && localSnap.seasons.length > 0
        ? `${localSnap.seasons.length} archivo(s) detectados (${localSnap.seasons.slice(0, 4).join(", ")}${localSnap.seasons.length > 4 ? "…" : ""})`
        : "Sin datos reales en archivos de Career Mode";

    const rowsHtml =
      state.participants.length === 0
        ? `<tr><td colspan="5" class="py-3 text-center text-slate-400">Sin datos reales de carreras ni rivales cargados todavía. Registra una carrera real completada o inicia una sesión en iRacing.</td></tr>`
        : state.participants
            .map(
              (p) => `
            <tr class="border-b border-white/5 ${p.isPlayer ? "bg-emerald-500/10 font-semibold" : ""}">
              <td class="py-1 pr-2">${p.name} <span class="text-[10px] text-slate-500">(${p.source})</span></td>
              <td class="py-1 pr-2 font-mono">${p.licenseClass}</td>
              <td class="py-1 pr-2 font-mono">${p.sr.toFixed(2)}</td>
              <td class="py-1 pr-2 font-mono">${p.irating !== null ? p.irating : "—"}</td>
              <td class="py-1 font-mono">${p.races > 0 ? `${p.lastIrDelta >= 0 ? "+" : ""}${p.lastIrDelta} iR / ${p.lastSrDelta >= 0 ? "+" : ""}${p.lastSrDelta.toFixed(2)} SR` : "—"}</td>
            </tr>`,
            )
            .join("");

    const historyHtml =
      state.history.length === 0
        ? ""
        : `<div class="mt-2.5 pt-2 border-t border-white/10">
            <div class="text-[10px] uppercase tracking-wider text-slate-400 mb-1">Historial real registrado (${state.history.length})</div>
            <div class="space-y-1 max-h-28 overflow-y-auto">
              ${state.history
                .slice(0, 8)
                .map(
                  (h, idx) => `
                <div class="flex items-center justify-between gap-2 text-[10.5px] font-mono bg-white/[0.02] px-2 py-1 rounded">
                  <span class="truncate text-slate-200">${h.track} · P${h.position}/${h.fieldSize} · ${h.incidents}x</span>
                  <span class="shrink-0 text-emerald-300">${h.irDelta >= 0 ? "+" : ""}${h.irDelta} iR / ${h.srDelta >= 0 ? "+" : ""}${h.srDelta.toFixed(2)} SR</span>
                  <button type="button" data-cm-del="${idx}" class="text-slate-500 hover:text-rose-400 cursor-pointer" title="Eliminar registro">✕</button>
                </div>`,
                )
                .join("")}
            </div>
          </div>`;

    host.innerHTML = `
      <div class="rounded-xl border border-white/10 bg-[#0b0f17] p-3 text-xs text-slate-200">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <div class="font-semibold text-white">iRacing Career Mode · Progresión R → A (Solo datos reales)</div>
            <div class="text-[11px] text-slate-400">Estado: <span class="text-sky-400">${modeLabel}</span>${liveContext} · iRating real: <span class="text-emerald-400 font-mono">${refIr}</span></div>
            <div class="text-[10.5px] text-slate-500">Archivos locales iRacing: ${seasonsText}</div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="cmDiscipline" class="h-7 rounded border border-white/10 bg-[#090b0f] px-2 text-[11px]">
              ${(["Sports Car", "Prototype", "Touring Car", "Formula"] as CareerDiscipline[])
                .map((d) => `<option value="${d}" ${state.discipline === d ? "selected" : ""}>${d}</option>`)
                .join("")}
            </select>
            <button type="button" id="cmRefreshFilesBtn" class="h-7 rounded border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 text-[11px] text-slate-200 cursor-pointer">Releer archivos</button>
          </div>
        </div>
        <p id="cmFilesFeedback" class="mb-2 text-[10.5px] font-mono ${filesFeedback ? "text-emerald-300" : "text-slate-500"}">${(filesFeedback || "Pulsa «Releer archivos» para comprobar la carpeta de iRacing.").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>
        <div class="flex flex-wrap items-center gap-2 mb-2 p-2 rounded-lg bg-[#090b0f] border border-white/5">
          <input id="cmTrack" type="text" value="${liveSession?.trackName || ""}" placeholder="Circuito real" class="h-7 w-40 rounded border border-white/10 bg-[#0b0f17] px-2 text-[11px]" />
          <input id="cmPos" type="number" min="1" placeholder="Pos" class="h-7 w-16 rounded border border-white/10 bg-[#0b0f17] px-2 text-[11px]" />
          <input id="cmField" type="number" min="2" placeholder="Parrilla" class="h-7 w-20 rounded border border-white/10 bg-[#0b0f17] px-2 text-[11px]" />
          <input id="cmInc" type="number" min="0" placeholder="Inc" class="h-7 w-16 rounded border border-white/10 bg-[#0b0f17] px-2 text-[11px]" />
          <button type="button" id="cmAddRaceBtn" class="h-7 rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 text-[11px] font-medium text-white cursor-pointer">Registrar carrera real</button>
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
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        ${historyHtml}
      </div>
    `;

    host.querySelector<HTMLSelectElement>("#cmDiscipline")?.addEventListener("change", (e) => {
      state.discipline = (e.currentTarget as HTMLSelectElement).value as CareerDiscipline;
      saveCareerState(state);
    });
    host.querySelector<HTMLButtonElement>("#cmRefreshFilesBtn")?.addEventListener("click", () => {
      filesFeedback = "Leyendo archivos de iRacing…";
      const feedback = host.querySelector("#cmFilesFeedback");
      if (feedback) feedback.textContent = filesFeedback;
      void syncLocalCareerFiles(true);
    });
    host.querySelector<HTMLButtonElement>("#cmAddRaceBtn")?.addEventListener("click", () => {
      const track = host.querySelector<HTMLInputElement>("#cmTrack")?.value || "";
      const pos = Number(host.querySelector<HTMLInputElement>("#cmPos")?.value || 0);
      const field = Number(host.querySelector<HTMLInputElement>("#cmField")?.value || 0);
      const inc = Number(host.querySelector<HTMLInputElement>("#cmInc")?.value || 0);
      if (!track.trim() || pos < 1 || field < 2) return;
      state = recordRealCareerRace(state, { track, position: pos, fieldSize: field, incidents: inc, corners: 120 });
      render();
    });
    host.querySelectorAll<HTMLButtonElement>("[data-cm-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.cmDel);
        if (Number.isInteger(idx) && idx >= 0 && idx < state.history.length) {
          state.history.splice(idx, 1);
          saveCareerState(state);
          render();
        }
      });
    });
  };

  const syncLocalCareerFiles = async (fromButton = false) => {
    if (!inTauri()) {
      filesFeedback = fromButton ? "La lectura de archivos está disponible en la app de escritorio." : filesFeedback;
      render();
      return;
    }
    try {
      localSnap = await invoke<CareerFilesSnapshot>("read_career_mode_files");
      if (localSnap.real_irating !== null) {
        state.realIratingRef = localSnap.real_irating;
      }
      if (localSnap.drivers.length > 0) {
        const existingNames = new Set(state.participants.map((p) => p.name));
        for (const d of localSnap.drivers) {
          if (!existingNames.has(d.name)) {
            state.participants.push({
              id: `local-${d.name}`,
              name: d.name,
              isPlayer: false,
              licenseClass: "R",
              sr: 2.5,
              irating: d.irating,
              lastIrDelta: 0,
              lastSrDelta: 0,
              races: 0,
              source: d.source,
            });
          }
        }
        saveCareerState(state);
      }
      const count = localSnap.found_files.length;
      filesFeedback = count > 0
        ? `${count} archivo(s) encontrados en ${localSnap.iracing_dir}`
        : `Sin archivos de iRacing en esta ruta: ${localSnap.iracing_dir || "Documents/iRacing"}`;
    } catch {
      localSnap = null;
      filesFeedback = "No se pudieron leer los archivos de iRacing en esta ruta.";
    }
    render();
  };

  if (inTauri()) {
    void import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<LiveSessionState>("mmt-session-state", (ev) => {
          liveSession = ev.payload;
          if (ev.payload.realIrating !== null) {
            state.realIratingRef = ev.payload.realIrating;
            saveCareerState(state);
          }
          state.sessionMode = ev.payload.isOfficial
            ? "official"
            : ev.payload.mode === "closed"
              ? state.sessionMode
              : "test_offline";
          render();
        }),
      )
      .catch(() => {});
  }

  void syncLocalCareerFiles();
}
