import { inTauri } from "./env";

export interface HotlapRefResult {
  videoId: string;
  title: string;
  channel: string;
  lapTime: string | null;
  thumbnailUrl: string;
  embedUrl: string;
}

export interface ReplayClipInfo {
  path: string;
  filename: string;
  sizeMb: number;
  modifiedEpoch: number;
}

let mountGeneration = 0;
let escapeBound = false;

function escapeHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseLapSeconds(lapStr: string | null): number {
  if (!lapStr) return 0;
  const parts = lapStr.split(":");
  if (parts.length !== 2) return 0;
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function stopHotlapMedia(root: ParentNode | Document = document): void {
  root.querySelectorAll("iframe").forEach((frame) => {
    frame.src = "about:blank";
    frame.removeAttribute("src");
  });
  root.querySelectorAll("video").forEach((video) => {
    video.pause();
    video.removeAttribute("src");
    video.load();
  });
}

function bindEscapeOnce(): void {
  if (escapeBound) return;
  escapeBound = true;
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const mount = document.getElementById("hotlapStudioMount");
    if (!mount || mount.hidden) return;
    event.preventDefault();
    unmountHotlapStudio();
  });
}

function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

function safeEmbedUrl(videoId: string): string {
  const origin = typeof location !== "undefined" ? location.origin : "";
  const params = new URLSearchParams({
    enablejsapi: "1",
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
  });
  if (origin && origin !== "null") params.set("origin", origin);
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

async function openExternalUrl(url: string): Promise<void> {
  if (!inTauri()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_external", { url });
}

export function unmountHotlapStudio(): void {
  mountGeneration += 1;
  const mount = document.getElementById("hotlapStudioMount");
  if (!mount) return;
  stopHotlapMedia(mount);
  mount.innerHTML = "";
  mount.hidden = true;
  delete mount.dataset.refKey;
}

export async function mountHotlapStudio(params: {
  car: string;
  track: string;
  season?: string;
  myBestLapStr?: string;
  myBestLapSec?: number;
  videosDir?: string;
  refSource?: "manual_override" | "exact" | "same_class" | "none";
  coachSummary?: string | null;
}): Promise<void> {
  const mount = document.getElementById("hotlapStudioMount");
  if (!mount) return;
  bindEscapeOnce();
  const generation = ++mountGeneration;
  mount.hidden = false;
  mount.innerHTML = `
    <div class="flex items-center justify-between gap-2 p-3">
      <p class="font-mono text-xs text-r-muted">Buscando hotlap de referencia…</p>
      <button type="button" id="hotlapCloseBtn" class="px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-300 font-mono text-[11px]">Cerrar Studio</button>
    </div>`;
  document.getElementById("hotlapCloseBtn")?.addEventListener("click", () => {
    unmountHotlapStudio();
  });

  const car = String(params.car || "").trim();
  const track = String(params.track || "").trim();
  const season = String(params.season || "").trim();
  const cacheKey = `${car}|${track}|${season}`.toLowerCase();
  const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${car} ${track} iRacing hotlap ${season}`.trim())}`;

  let ref: HotlapRefResult | null = null;
  let clip: ReplayClipInfo | null = null;

  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const [refRes, clipRes] = await Promise.allSettled([
      car && track
        ? invoke<HotlapRefResult>("find_reference_hotlap", {
            car,
            track,
            season: season || "actual",
          })
        : Promise.resolve(null),
      params.videosDir
        ? invoke<ReplayClipInfo | null>("find_latest_replay_clip", { dir: params.videosDir })
        : Promise.resolve(null),
    ]);
    if (refRes.status === "fulfilled") ref = refRes.value;
    if (clipRes.status === "fulfilled") clip = clipRes.value;
  }

  if (generation !== mountGeneration || mount.hidden) return;

  mount.dataset.refKey = cacheKey;

  const refSec = parseLapSeconds(ref?.lapTime || null);
  const mySec = params.myBestLapSec || 0;
  const diffStr = mySec > 0 && refSec > 0 ? `${mySec - refSec >= 0 ? "+" : ""}${(mySec - refSec).toFixed(3)}s` : "—";
  const resolvedSource = params.refSource ?? (ref ? "exact" : "none");
  const badgeMap = {
    manual_override: { label: "Manual", cls: "border-amber-400/50 bg-amber-500/15 text-amber-300" },
    exact: { label: "Exacta", cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300" },
    same_class: { label: "Clase", cls: "border-sky-400/50 bg-sky-500/15 text-sky-300" },
    none: { label: "Sin referencia", cls: "border-white/15 bg-white/5 text-r-muted" },
  } as const;
  const originBadge = badgeMap[resolvedSource];
  const hasMedia = Boolean(clip || ref);
  const coachLine = params.coachSummary
    ? `<span class="text-emerald-300">${escapeHtml(params.coachSummary)}</span> <span class="ml-1.5 inline-flex items-center rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">IBT 0..1 listo</span>`
    : `<span class="text-r-muted">Sin .ibt cargado · Exportador JSON/NDJSON 0..1 listo (fallback: Ver en iRacing Replay).</span>`;
  const sessionLabel = [car, track].filter(Boolean).join(" · ") || "Sin sesión ni vuelta cargada";
  const embedded = inTauri();

  let localMediaHtml = `
    <div class="h-56 rounded-xl border border-r-line bg-black/50 flex flex-col items-center justify-center p-4 text-center gap-3">
      <p class="font-mono text-xs text-r-muted">Sin clip local detectado en tu carpeta de vídeos (ShadowPlay / OBS).</p>
      <button type="button" id="hotlapLaunchIrReplay" class="px-3 py-1.5 rounded-lg bg-r-accent/15 border border-r-accent/40 text-r-accent font-mono text-xs font-bold hover:bg-r-accent/25">Ver en iRacing Replay</button>
    </div>
  `;

  if (clip && inTauri()) {
    const { convertFileSrc } = await import("@tauri-apps/api/core");
    if (generation !== mountGeneration || mount.hidden) return;
    const src = convertFileSrc(clip.path);
    localMediaHtml = `
      <video id="hotlapLocalVideo" controls class="w-full h-56 rounded-xl bg-black border border-r-line object-contain" src="${escapeHtml(src)}"></video>
      <div class="mt-1 font-mono text-[10px] text-r-muted truncate">${escapeHtml(clip.filename)} (${clip.sizeMb} MB)</div>
    `;
  }

  const ytHtml = ref
    ? `<div id="hotlapYtHost" class="h-56 rounded-xl border border-r-line bg-black overflow-hidden relative">
         <img src="${escapeHtml(ref.thumbnailUrl)}" alt="" class="w-full h-full object-cover opacity-80" />
         <div class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 p-3 text-center">
           <p class="font-mono text-[11px] text-white">${escapeHtml(ref.title)}</p>
           <div class="flex flex-wrap items-center justify-center gap-2">
             ${embedded ? "" : `<button type="button" id="hotlapLoadEmbedBtn" class="px-3 py-1 rounded-lg bg-r-accent text-r-ink font-mono text-[11px] font-bold">Cargar reproductor</button>`}
             <button type="button" id="hotlapOpenExternalBtn" class="px-3 py-1 rounded-lg border border-r-accent/40 text-r-accent font-mono text-[11px]">Abrir vídeo externo</button>
           </div>
         </div>
       </div>
       <div class="mt-1 font-mono text-[10px] text-r-muted truncate">${escapeHtml(ref.channel)} · ${escapeHtml(ref.title)}</div>`
    : `<div class="h-56 rounded-xl border border-r-line bg-black/50 flex flex-col items-center justify-center gap-2 p-4 text-center font-mono text-xs text-r-muted">
         <span>${track ? `Sin referencia para ${escapeHtml(track)}${car ? ` (${escapeHtml(car)})` : ""}.` : "Carga una sesión o elige circuito para buscar referencia."}</span>
         ${car || track ? `<a href="${escapeHtml(ytSearchUrl)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1 rounded-lg border border-r-accent/40 text-r-accent hover:bg-r-accent/15">Buscar en YouTube</a>` : ""}
       </div>`;

  mount.innerHTML = `
    <div class="space-y-2.5">
      <div class="px-2.5 py-1 font-mono text-[10.5px] text-r-muted">${escapeHtml(sessionLabel)}</div>
      <div class="grid sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-r-bg/70 border border-r-line font-mono text-xs tabular-nums">
        <div><span class="text-r-muted block text-[10px]">TU MEJOR VUELTA</span><strong class="text-white">${escapeHtml(params.myBestLapStr || "--:--.---")}</strong></div>
        <div>
          <span class="text-r-muted flex items-center gap-1.5 text-[10px]">
            <span>REFERENCIA · ${escapeHtml(originBadge.label)}</span>
            <span class="px-1.5 py-0.5 rounded border text-[9px] font-bold ${originBadge.cls}">${originBadge.label}</span>
          </span>
          <strong class="text-emerald-400">${escapeHtml(ref?.lapTime || "--:--.---")}</strong>
        </div>
        <div><span class="text-r-muted block text-[10px]">DIFERENCIA TOTAL</span><strong class="text-amber-300">${diffStr}</strong></div>
        <div><span class="text-r-muted block text-[10px]">SECTORES</span><strong class="text-r-muted text-[11px]">S1 / S2 / S3</strong></div>
      </div>

      <div class="px-2.5 py-1.5 rounded-lg bg-r-bg/50 border border-r-line/70 font-mono text-[10.5px] flex items-center justify-between gap-2">
        <span class="text-r-muted uppercase tracking-wider text-[9.5px] shrink-0">Coach AI</span>
        <span class="truncate">${coachLine}</span>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
        ${hasMedia ? `
          <button type="button" data-hotlap-seek="0" class="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold">Sincronizar Meta</button>
          <button type="button" data-hotlap-seek="8" class="px-2 py-1 rounded-lg border border-r-line text-r-muted hover:text-white">Curva 1</button>
          <button type="button" data-hotlap-seek="25" class="px-2 py-1 rounded-lg border border-r-line text-r-muted hover:text-white">S1</button>
          <button type="button" data-hotlap-seek="52" class="px-2 py-1 rounded-lg border border-r-line text-r-muted hover:text-white">S2</button>
          <button type="button" data-hotlap-seek="76" class="px-2 py-1 rounded-lg border border-r-line text-r-muted hover:text-white">S3</button>
          <label class="inline-flex items-center gap-1 text-[10px] text-r-muted ml-1">
            Offset(s)
            <input id="hotlapVideoOffset" type="number" step="0.5" value="0" class="w-14 px-1.5 py-0.5 rounded bg-black/50 border border-r-line text-white tabular-nums" />
          </label>
        ` : `<span class="text-[10.5px] text-r-muted">Controles de sincronización ocultos hasta cargar clip o referencia.</span>`}
        <button type="button" id="hotlapCloseBtn" class="ml-auto px-2.5 py-1 rounded-lg border border-rose-500/40 text-rose-300">Cerrar Studio</button>
      </div>

      <div class="grid lg:grid-cols-2 gap-3">
        <div>
          <p class="font-mono text-[10px] uppercase tracking-wider text-r-muted mb-1">Tu Mejor Vuelta</p>
          ${localMediaHtml}
        </div>
        <div>
          <p class="font-mono text-[10px] uppercase tracking-wider text-r-muted mb-1">Referencia de hotlap</p>
          ${ytHtml}
        </div>
      </div>
    </div>
  `;

  mount.querySelectorAll<HTMLButtonElement>("[data-hotlap-seek]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const offsetEl = document.getElementById("hotlapVideoOffset") as HTMLInputElement | null;
      const offsetSec = Number(offsetEl?.value || 0) || 0;
      const baseSec = Number(btn.dataset.hotlapSeek || 0);
      const localSec = Math.max(0, baseSec + offsetSec);
      const localVid = document.getElementById("hotlapLocalVideo") as HTMLVideoElement | null;
      if (localVid) {
        localVid.currentTime = localSec;
        void localVid.play().catch(() => {});
      }
      const yt = document.getElementById("hotlapYtFrame") as HTMLIFrameElement | null;
      if (yt?.contentWindow) {
        yt.contentWindow.postMessage(JSON.stringify({ event: "command", func: "seekTo", args: [baseSec, true] }), "*");
        yt.contentWindow.postMessage(JSON.stringify({ event: "command", func: "playVideo", args: [] }), "*");
      }
    });
  });

  document.getElementById("hotlapCloseBtn")?.addEventListener("click", () => {
    unmountHotlapStudio();
  });

  document.getElementById("hotlapOpenExternalBtn")?.addEventListener("click", () => {
    if (!ref) return;
    void openExternalUrl(watchUrl(ref.videoId)).catch(() => {});
  });

  document.getElementById("hotlapLoadEmbedBtn")?.addEventListener("click", () => {
    if (!ref || generation !== mountGeneration) return;
    const host = document.getElementById("hotlapYtHost");
    if (!host) return;
    host.innerHTML = `<iframe id="hotlapYtFrame" class="w-full h-56 rounded-xl border-0 bg-black" src="${escapeHtml(safeEmbedUrl(ref.videoId))}" title="${escapeHtml(ref.title)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
  });
}

export interface TelemetryLapSample {
  lapDistPct: number;
  speed?: number;
  throttle?: number;
  brake?: number;
  steer?: number;
  gear?: number;
  rpm?: number;
  lapNumber?: number;
  isOutLap?: boolean;
  isInLap?: boolean;
}

export function isValidComparisonLap(lap: {
  lapNumber: number;
  isOutLap?: boolean;
  isInLap?: boolean;
}): boolean {
  return Number.isFinite(lap.lapNumber) && lap.lapNumber > 0 && !lap.isOutLap && !lap.isInLap;
}

export function evaluateTrackCarMatch(
  session: { trackId?: string | number | null; carId?: string | number | null },
  ref: { trackId?: string | number | null; carId?: string | number | null }
): { allowed: boolean; badge: "Exacta" | "Circuito distinto" | "Sin comparar" } {
  const sTrack = String(session.trackId ?? "").trim().toLowerCase();
  const rTrack = String(ref.trackId ?? "").trim().toLowerCase();
  const sCar = String(session.carId ?? "").trim().toLowerCase();
  const rCar = String(ref.carId ?? "").trim().toLowerCase();
  if (!sTrack || !rTrack || !sCar || !rCar) {
    return { allowed: false, badge: "Sin comparar" };
  }
  if (sTrack !== rTrack || sCar !== rCar) {
    return { allowed: false, badge: "Circuito distinto" };
  }
  return { allowed: true, badge: "Exacta" };
}

export function normalizeTelemetryByDistance(
  samples: TelemetryLapSample[],
  options: { format?: "json" | "ndjson"; steps?: number } = {}
): { ok: true; format: "json" | "ndjson"; data: string; count: number } | { ok: false; fallback: "Ver en iRacing Replay" } {
  const valid = samples.filter((s) =>
    Number.isFinite(s.lapDistPct) &&
    s.lapDistPct >= 0 &&
    s.lapDistPct <= 1 &&
    (s.lapNumber === undefined || isValidComparisonLap({ lapNumber: s.lapNumber, isOutLap: s.isOutLap, isInLap: s.isInLap }))
  );
  if (valid.length === 0) {
    return { ok: false, fallback: "Ver en iRacing Replay" };
  }
  const sorted = [...valid].sort((a, b) => a.lapDistPct - b.lapDistPct);
  const steps = Math.max(2, options.steps ?? sorted.length);
  const normalized = Array.from({ length: steps }, (_, i) => {
    const target = steps === 1 ? 0 : i / (steps - 1);
    let nearest = sorted[0];
    let bestDiff = Math.abs(nearest.lapDistPct - target);
    for (let j = 1; j < sorted.length; j++) {
      const d = Math.abs(sorted[j].lapDistPct - target);
      if (d < bestDiff) {
        bestDiff = d;
        nearest = sorted[j];
      }
    }
    return {
      distPct: Number(target.toFixed(4)),
      speed: nearest.speed ?? 0,
      throttle: nearest.throttle ?? 0,
      brake: nearest.brake ?? 0,
      steer: nearest.steer ?? 0,
      gear: nearest.gear ?? 0,
      rpm: nearest.rpm ?? 0,
    };
  });
  const format = options.format ?? "json";
  const data = format === "ndjson"
    ? normalized.map((row) => JSON.stringify(row)).join("\n")
    : JSON.stringify(normalized);
  return { ok: true, format, data, count: normalized.length };
}
