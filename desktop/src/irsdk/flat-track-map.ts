/**
 * MMT Sync 2.0 — Flat Track Map (iOverlay Pro-Free)
 * Crisp DPR-scaled horizontal linear track progress bar (0% -> 100%) with Start/Finish markers,
 * S1/S2/S3 sector dividers, and clear distinction for own car, MMT teammates, class leaders, and traffic.
 */
import type { Driver, IrsdkComputedState } from "./types";

const MMT_TEAM_RE = /\b(mmt|muntrume)\b/i;

function syncCanvasDpr(
  canvas: HTMLCanvasElement,
  fallbackW: number,
  fallbackH: number,
): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
  const rectW = Math.round(canvas.clientWidth || Number(canvas.getAttribute("width")) || fallbackW);
  const rectH = Math.round(canvas.clientHeight || Number(canvas.getAttribute("height")) || fallbackH);
  const w = Math.max(40, rectW);
  const h = Math.max(24, rectH);
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function isTeammateDriver(drv: Driver, myDrv?: Driver): boolean {
  if (myDrv && myDrv.teamId > 0 && drv.teamId > 0 && drv.teamId === myDrv.teamId) return true;
  if (MMT_TEAM_RE.test(drv.teamName || "") || MMT_TEAM_RE.test(drv.userName || "")) return true;
  return false;
}

export function renderFlatTrackMapCanvas(
  canvas: HTMLCanvasElement,
  state: IrsdkComputedState | null,
  opts?: { centerOnPlayer?: boolean },
): void {
  const synced = syncCanvasDpr(canvas, 420, 46);
  if (!synced) return;
  const { ctx, w, h } = synced;
  ctx.clearRect(0, 0, w, h);

  const padX = 18;
  const trackW = Math.max(40, w - padX * 2);
  const midY = Math.round(h * 0.56);

  // Clean translucent dark pill (zero heavy opaque black stripes)
  ctx.save();
  ctx.fillStyle = "rgba(9, 11, 15, 0.76)";
  ctx.strokeStyle = "rgba(255, 255, 255, 0.11)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, 8);
  ctx.fill();
  ctx.stroke();

  // Horizontal track rail
  ctx.strokeStyle = "rgba(148, 163, 184, 0.42)";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(padX, midY);
  ctx.lineTo(padX + trackW, midY);
  ctx.stroke();

  // Sector dividers (S1 / S2 / S3)
  const sectors = state?.session.sectors;
  const sectorPcts = sectors && sectors.length > 1 ? sectors.slice(1).map((s) => s.startPct) : [0.333, 0.666];
  ctx.strokeStyle = "rgba(148, 163, 184, 0.34)";
  ctx.lineWidth = 1.1;
  for (const sp of sectorPcts) {
    if (sp <= 0.02 || sp >= 0.98) continue;
    const sx = padX + sp * trackW;
    ctx.beginPath();
    ctx.moveTo(sx, midY - 7);
    ctx.lineTo(sx, midY + 7);
    ctx.stroke();
  }

  // Subtle sector labels in top strip
  const boundaries = [0, ...sectorPcts.filter((sp) => sp > 0.02 && sp < 0.98), 1];
  ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
  ctx.font = "700 7px ui-monospace, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let s = 0; s < boundaries.length - 1 && s < 4; s++) {
    const cx = padX + ((boundaries[s] + boundaries[s + 1]) / 2) * trackW;
    ctx.fillText(`S${s + 1}`, cx, 9.5);
  }

  // Start / Finish markers
  const drawSF = (x: number) => {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(x, midY - 9);
    ctx.lineTo(x, midY + 9);
    ctx.stroke();
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x, midY - 8);
    ctx.lineTo(x, midY + 8);
    ctx.stroke();
  };
  drawSF(padX);
  drawSF(padX + trackW);
  ctx.restore();

  if (!state) return;

  const myIdx = state.camCarIdx ?? 0;
  const drivers = state.session.driverInfo?.drivers || {};
  const myDrv = drivers[myIdx];
  const pcts = state.frame.carIdxLapDistPct || [];
  const onPit = state.frame.carIdxOnPitRoad || [];
  const classPos = state.frame.carIdxClassPosition || [];
  const overallPos = state.frame.carIdxPosition || [];
  const myPct = pcts[myIdx] ?? -1;
  const centerMode = Boolean(opts?.centerOnPlayer);

  const mapPctToX = (pct: number): number => {
    const norm = ((pct % 1) + 1) % 1;
    if (!centerMode || myPct < 0) return padX + norm * trackW;
    let rel = norm - myPct + 0.5;
    rel = ((rel % 1) + 1) % 1;
    return padX + rel * trackW;
  };

  interface MarkerItem {
    idx: number;
    x: number;
    drv: Driver;
    inPit: boolean;
    isTeammate: boolean;
    isLeader: boolean;
    priority: number;
  }

  const markers: MarkerItem[] = [];
  for (let i = 0; i < pcts.length; i++) {
    if (i === myIdx) continue;
    const pct = pcts[i];
    if (pct === undefined || !Number.isFinite(pct) || pct < 0 || pct > 1) continue;
    const drv = drivers[i];
    if (!drv || drv.isSpectator || drv.isPaceCar) continue;
    const inPit = Boolean(onPit[i]);
    const isTeammate = isTeammateDriver(drv, myDrv);
    const isLeader = classPos[i] === 1 || (classPos[i] === undefined && overallPos[i] === 1);
    const priority = inPit ? 0 : isTeammate ? 3 : isLeader ? 2 : 1;
    markers.push({ idx: i, x: mapPctToX(pct), drv, inPit, isTeammate, isLeader, priority });
  }

  // Draw back-to-front: pit cars -> traffic -> class leaders -> MMT teammates -> own car
  markers.sort((a, b) => a.priority - b.priority);

  for (const m of markers) {
    const cls = (m.drv.carClassShortName || "").toUpperCase();
    const classColor =
      m.drv.carClassColor ||
      (cls.includes("GTP") ? "#facc15" : cls.includes("LMP2") ? "#38bdf8" : cls.includes("GT3") ? "#a855f7" : "#ef4444");
    const fillColor = m.isTeammate ? "#38bdf8" : classColor;
    const radius = m.inPit ? 4.8 : m.isTeammate ? 6.6 : m.isLeader ? 6.2 : 5.6;

    ctx.save();
    ctx.globalAlpha = m.inPit ? 0.36 : 0.96;

    if (m.isLeader && !m.inPit && !m.isTeammate) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(m.x, midY, radius + 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = fillColor;
    ctx.strokeStyle = m.isTeammate ? "#ffffff" : "#090b0f";
    ctx.lineWidth = m.isTeammate ? 1.6 : 1.4;
    ctx.beginPath();
    ctx.arc(m.x, midY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!m.inPit) {
      ctx.fillStyle = m.isTeammate || cls.includes("GTP") ? "#04141c" : "#ffffff";
      ctx.font = "800 6.5px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(m.drv.carNumber || m.idx), m.x, midY + 0.4);
    }
    ctx.restore();
  }

  // Own car bubble (always on top in MMT emerald + crisp white ring)
  if (Number.isFinite(myPct) && myPct >= 0 && myPct <= 1) {
    const px = mapPctToX(myPct);
    ctx.save();
    ctx.fillStyle = "rgba(16, 185, 129, 0.28)";
    ctx.beginPath();
    ctx.arc(px, midY, 10.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#10b981";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px, midY, 7.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#04140d";
    ctx.font = "900 7.5px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(myDrv?.carNumber || myIdx), px, midY + 0.4);
    ctx.restore();
  }
}
