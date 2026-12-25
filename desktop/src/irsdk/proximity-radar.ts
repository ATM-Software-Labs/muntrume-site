import type { Driver, IrsdkComputedState } from "./types";
import { buildSmoothClosedTrackPoints, resolveTrackPolygon } from "./track-paths";

export interface ProximityStatus {
  leftActive: boolean;
  leftDouble: boolean;
  rightActive: boolean;
  rightDouble: boolean;
  isThreeWide: boolean;
  amberCount: number;
  nearestRearMeters: number | null;
}

/**
 * Computes lateral & longitudinal car proximity from iRacing's CarLeftRight SDK enum
 * (0=Clear, 1=Left, 2=Right, 3=3-Wide, 4=2 Left, 5=2 Right) and CarIdxLapDistPct * trackLengthMeters.
 */
export function computeProximityStatus(state: IrsdkComputedState | null): ProximityStatus {
  if (!state) {
    return {
      leftActive: false,
      leftDouble: false,
      rightActive: false,
      rightDouble: false,
      isThreeWide: false,
      amberCount: 0,
      nearestRearMeters: null,
    };
  }

  const clr = state.frame.carLeftRight ?? 0;
  const leftActive = clr === 1 || clr === 3 || clr === 4;
  const rightActive = clr === 2 || clr === 3 || clr === 5;
  const leftDouble = clr === 4;
  const rightDouble = clr === 5;
  const isThreeWide = clr === 3;

  const trackLenM = Math.max(1000, state.session.weekendInfo?.trackLengthM || 4500);
  let amberCount = 0;
  let nearestRearMeters: number | null = null;
  const myPct = state.frame.carIdxLapDistPct[state.camCarIdx] ?? -1;
  if (myPct >= 0) {
    for (let i = 0; i < state.frame.carIdxLapDistPct.length; i++) {
      if (i === state.camCarIdx) continue;
      const other = state.frame.carIdxLapDistPct[i];
      if (other < 0 || state.frame.carIdxOnPitRoad[i]) continue;
      let signedDiff = other - myPct;
      if (signedDiff > 0.5) signedDiff -= 1;
      if (signedDiff < -0.5) signedDiff += 1;
      const distMeters = signedDiff * trackLenM;
      if (Math.abs(distMeters) <= 8.0) {
        amberCount++;
        if (distMeters < 0 && (nearestRearMeters === null || Math.abs(distMeters) < nearestRearMeters)) {
          nearestRearMeters = Math.abs(distMeters);
        }
      }
    }
  }

  return { leftActive, leftDouble, rightActive, rightDouble, isThreeWide, amberCount, nearestRearMeters };
}

function drawWingCanvas(
  canvas: HTMLCanvasElement,
  side: "left" | "right",
  active: boolean,
  doubleCar: boolean,
  amberNear: boolean,
  nearestRearMeters: number | null,
  nowMs: number,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const isRed = active;
  const isAmber = !isRed && amberNear;
  const pulse = isRed ? 0.65 + 0.35 * Math.sin(nowMs * 0.012) : 1;

  // Translucent housing
  ctx.fillStyle = isRed
    ? `rgba(127, 29, 29, ${(0.62 * pulse).toFixed(2)})`
    : isAmber
    ? "rgba(120, 53, 15, 0.52)"
    : "rgba(10, 12, 16, 0.45)";
  ctx.strokeStyle = isRed
    ? "rgba(244, 63, 94, 0.85)"
    : isAmber
    ? "rgba(251, 191, 36, 0.75)"
    : "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, 6);
  ctx.fill();
  ctx.stroke();

  // Dynamic proximity bar
  const barW = doubleCar ? 10 : 14;
  const barX = side === "left" ? w - barW - 10 : 10;
  const ratio = isRed
    ? 1
    : isAmber && nearestRearMeters !== null
    ? Math.max(0.25, Math.min(1, 1 - nearestRearMeters / 8.0))
    : isAmber
    ? 0.6
    : 0.15;
  const maxBarH = h - 38;
  const barH = Math.round(maxBarH * ratio);
  const barY = 20 + (maxBarH - barH);

  ctx.fillStyle = isRed ? "#f43f5e" : isAmber ? "#fbbf24" : "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 3);
  ctx.fill();

  if (doubleCar) {
    const secondX = side === "left" ? barX - barW - 5 : barX + barW + 5;
    ctx.beginPath();
    ctx.roundRect(secondX, barY + 6, barW, Math.max(12, barH - 12), 3);
    ctx.fill();
  }

  // Labels
  ctx.fillStyle = isRed ? "#fecdd3" : isAmber ? "#fde68a" : "rgba(255,255,255,0.4)";
  ctx.font = "bold 9px Consolas, monospace";
  ctx.textAlign = "center";
  const topLabel = isRed ? (doubleCar ? "2x COCHE" : side === "left" ? "◀ IZQ" : "DER ▶") : isAmber ? "CERCA" : "LIBRE";
  ctx.fillText(topLabel, w / 2, 13);

  const botLabel = isRed
    ? "PARALELO"
    : isAmber && nearestRearMeters !== null
    ? `${nearestRearMeters.toFixed(1)}m`
    : isAmber
    ? "< 8m"
    : "OK";
  ctx.fillText(botLabel, w / 2, h - 6);
}

export function renderMirrorProximityWings(container: HTMLElement, state: IrsdkComputedState | null): void {
  const prox = computeProximityStatus(state);
  const activeAny = prox.leftActive || prox.rightActive || prox.amberCount > 0;
  const isEditing = document.documentElement.classList.contains("overlay-editing");
  container.style.opacity = activeAny || isEditing ? "1" : "0.15";

  if (container.dataset.canvasMounted !== "1") {
    container.dataset.canvasMounted = "1";
    container.innerHTML = `
      <div class="flex flex-col items-center gap-1">
        <div id="ovRadarThreeWideBadge" style="visibility:hidden" class="px-3 py-0.5 rounded-full bg-rose-600/95 border border-rose-300 text-white font-mono text-[10px] font-black tracking-widest uppercase animate-pulse shadow-lg">⚠ 3-WIDE ⚠</div>
        <div class="flex items-start justify-between w-[720px] max-w-[96vw]">
          <canvas id="ovRadarLeftCanvas" width="90" height="130"></canvas>
          <div class="w-[540px] shrink-0 pointer-events-none"></div>
          <canvas id="ovRadarRightCanvas" width="90" height="130"></canvas>
        </div>
      </div>
    `;
  }

  const badge = container.querySelector<HTMLElement>("#ovRadarThreeWideBadge");
  if (badge) {
    badge.style.visibility = prox.isThreeWide ? "visible" : "hidden";
  }
  const leftCanvas = container.querySelector<HTMLCanvasElement>("#ovRadarLeftCanvas");
  const rightCanvas = container.querySelector<HTMLCanvasElement>("#ovRadarRightCanvas");
  const nowMs = performance.now();
  if (leftCanvas) {
    drawWingCanvas(leftCanvas, "left", prox.leftActive, prox.leftDouble, prox.amberCount > 0, prox.nearestRearMeters, nowMs);
  }
  if (rightCanvas) {
    drawWingCanvas(rightCanvas, "right", prox.rightActive, prox.rightDouble, prox.amberCount > 0, prox.nearestRearMeters, nowMs);
  }
}

const TRACKMAP_MMT_RE = /\b(mmt|muntrume)\b/i;

function isTrackMapTeammate(drv: Driver, myDrv?: Driver): boolean {
  if (myDrv && myDrv.teamId > 0 && drv.teamId > 0 && drv.teamId === myDrv.teamId) return true;
  if (TRACKMAP_MMT_RE.test(drv.teamName || "") || TRACKMAP_MMT_RE.test(drv.userName || "")) return true;
  return false;
}

/**
 * Renders the crisp, DPR-scaled 2D <canvas> Track Map with smooth closed geometry,
 * aspect-preserving padding, and clear distinction for own car, MMT teammates, class leaders, and traffic.
 */
export function renderLiveTrackMapCanvas(canvas: HTMLCanvasElement, state: IrsdkComputedState | null): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
  const host = canvas.parentElement;
  const cssW = host && host.clientWidth > 8 ? host.clientWidth : canvas.clientWidth;
  const cssH = host && host.clientHeight > 8 ? host.clientHeight : canvas.clientHeight;
  const w = Math.max(64, Math.round(cssW || Number(canvas.getAttribute("width")) || 184));
  const h = Math.max(48, Math.round(cssH || Number(canvas.getAttribute("height")) || 136));
  if (canvas.style.width !== "100%" || canvas.style.height !== "100%") {
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
  }
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const trackName = state?.session.weekendInfo?.trackName || "";
  const trackId = state?.session.weekendInfo?.trackId || 0;
  const poly = resolveTrackPolygon(trackName, trackId);

  const pad = Math.max(12, Math.min(18, Math.round(Math.min(w, h) * 0.11)));
  const N = poly && poly.length >= 48 ? 180 : 128;
  const smoothPts = buildSmoothClosedTrackPoints(poly, w, h, N, pad);
  const totalSmooth = smoothPts.length;
  if (totalSmooth < 4) return;

  const pointAtPct = (pct: number): { x: number; y: number } => {
    const norm = ((pct % 1) + 1) % 1;
    const f = norm * totalSmooth;
    const i0 = Math.floor(f) % totalSmooth;
    const i1 = (i0 + 1) % totalSmooth;
    const t = f - Math.floor(f);
    return {
      x: smoothPts[i0].x + (smoothPts[i1].x - smoothPts[i0].x) * t,
      y: smoothPts[i0].y + (smoothPts[i1].y - smoothPts[i0].y) * t,
    };
  };

  // 1. Contorno exterior oscuro limpio (sin caja negra alrededor, fondo 100% transparente)
  ctx.save();
  ctx.lineWidth = 6.2;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(4, 6, 10, 0.94)";
  ctx.beginPath();
  ctx.moveTo(smoothPts[0].x, smoothPts[0].y);
  for (let i = 1; i < totalSmooth; i++) {
    ctx.lineTo(smoothPts[i].x, smoothPts[i].y);
  }
  ctx.closePath();
  ctx.stroke();

  // 2. Cinta interior neutra nítida
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = "rgba(241, 245, 249, 0.88)";
  ctx.stroke();
  ctx.restore();

  // 3. Marca perpendicular blanca/roja en salida/meta (pct = 0)
  const sfPrev = pointAtPct(0.992);
  const sf0 = pointAtPct(0);
  const sfNext = pointAtPct(0.008);
  const ang = Math.atan2(sfNext.y - sfPrev.y, sfNext.x - sfPrev.x) + Math.PI / 2;
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(sf0.x - Math.cos(ang) * 6.5, sf0.y - Math.sin(ang) * 6.5);
  ctx.lineTo(sf0.x + Math.cos(ang) * 6.5, sf0.y + Math.sin(ang) * 6.5);
  ctx.stroke();

  ctx.strokeStyle = "#ef4444";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sf0.x - Math.cos(ang) * 5.5, sf0.y - Math.sin(ang) * 5.5);
  ctx.lineTo(sf0.x + Math.cos(ang) * 5.5, sf0.y + Math.sin(ang) * 5.5);
  ctx.stroke();
  ctx.restore();

  if (!state) return;

  const myIdx = state.camCarIdx ?? 0;
  const drivers = state.session.driverInfo?.drivers || {};
  const myDrv = drivers[myIdx];
  const pcts = state.frame.carIdxLapDistPct || [];
  const onPit = state.frame.carIdxOnPitRoad || [];
  const classPos = state.frame.carIdxClassPosition || [];
  const overallPos = state.frame.carIdxPosition || [];

  interface MapMarker {
    idx: number;
    p: { x: number; y: number };
    drv: Driver;
    inPit: boolean;
    isTeammate: boolean;
    isLeader: boolean;
    priority: number;
  }

  const markers: MapMarker[] = [];
  for (let i = 0; i < pcts.length; i++) {
    if (i === myIdx) continue;
    const pct = pcts[i];
    if (pct === undefined || !Number.isFinite(pct) || pct < 0 || pct > 1) continue;
    const drv = drivers[i];
    if (!drv || drv.isSpectator || drv.isPaceCar) continue;
    const inPit = Boolean(onPit[i]);
    const isTeammate = isTrackMapTeammate(drv, myDrv);
    const isLeader = classPos[i] === 1 || (classPos[i] === undefined && overallPos[i] === 1);
    const priority = inPit ? 0 : isTeammate ? 3 : isLeader ? 2 : 1;
    markers.push({ idx: i, p: pointAtPct(pct), drv, inPit, isTeammate, isLeader, priority });
  }

  // 4. Pintar de atrás hacia delante: boxes -> tráfico -> líderes de clase -> compañeros MMT -> coche propio
  markers.sort((a, b) => a.priority - b.priority);

  for (const m of markers) {
    const cls = (m.drv.carClassShortName || "").toUpperCase();
    const classColor =
      m.drv.carClassColor ||
      (cls.includes("GTP") ? "#facc15" :
      cls.includes("LMP2") ? "#38bdf8" :
      cls.includes("GT3") ? "#a855f7" :
      "#ef4444");
    const fillColor = m.isTeammate ? "#38bdf8" : classColor;
    const radius = m.inPit ? 4.3 : m.isTeammate ? 5.9 : m.isLeader ? 5.6 : 5.1;

    ctx.save();
    ctx.globalAlpha = m.inPit ? 0.36 : 0.96;

    if (m.isTeammate && !m.inPit) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
      ctx.beginPath();
      ctx.arc(m.p.x, m.p.y, radius + 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.isLeader && !m.inPit) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(m.p.x, m.p.y, radius + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = fillColor;
    ctx.strokeStyle = m.isTeammate ? "#ffffff" : "#090b0f";
    ctx.lineWidth = m.isTeammate ? 1.5 : 1.3;
    ctx.beginPath();
    ctx.arc(m.p.x, m.p.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!m.inPit) {
      ctx.fillStyle = m.isTeammate || cls.includes("GTP") ? "#04141c" : "#ffffff";
      ctx.font = "800 6.2px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(m.drv.carNumber || m.idx), m.p.x, m.p.y + 0.3);
    }
    ctx.restore();
  }

  // 5. Coche propio / enfocado (CamCarIdx) siempre encima en #10b981 con halo suave y borde blanco
  const myPct = pcts[myIdx];
  if (myPct !== undefined && Number.isFinite(myPct) && myPct >= 0 && myPct <= 1) {
    const p = pointAtPct(myPct);
    ctx.save();
    ctx.fillStyle = "rgba(16, 185, 129, 0.30)";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#10b981";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#052e16";
    ctx.font = "900 6.8px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(myDrv?.carNumber || myIdx), p.x, p.y + 0.3);
    ctx.restore();
  }
}
