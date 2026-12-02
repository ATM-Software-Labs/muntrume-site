/**
 * MMT Sync — Live Delta Bar (<canvas> 240x24px, HiDPI 60 FPS)
 * Renders LapDeltaToSessionBestLap with smooth rounded bidirectional green/red bar and crisp 2-decimal readout.
 */

export function renderLiveDeltaCanvas(
  canvas: HTMLCanvasElement,
  deltaSeconds: number,
  isOk: boolean
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const cssW = 260;
  const cssH = 26;
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  ctx.clearRect(0, 0, cssW, cssH);

  // Clean dark telemetry pill backdrop
  ctx.fillStyle = "rgba(9, 12, 18, 0.94)";
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, cssW - 1, cssH - 1, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  ctx.stroke();

  const barX = 10;
  const barW = 172;
  const barY = 8;
  const barH = 10;
  const midX = barX + barW / 2;

  // Rounded bar track
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 5);
  ctx.fill();

  const valid = isOk && Number.isFinite(deltaSeconds);
  const clamped = valid ? Math.max(-2.0, Math.min(2.0, deltaSeconds)) : 0;
  const isFaster = valid && clamped <= 0;

  if (valid && Math.abs(clamped) > 0.005) {
    const fillW = Math.max(3, (Math.abs(clamped) / 2.0) * (barW / 2));
    ctx.fillStyle = isFaster ? "#22c55e" : "#ef4444";
    ctx.beginPath();
    if (isFaster) {
      ctx.roundRect(midX, barY, fillW, barH, [0, 5, 5, 0]);
    } else {
      ctx.roundRect(midX - fillW, barY, fillW, barH, [5, 0, 0, 5]);
    }
    ctx.fill();
  }

  // Crisp center zero marker
  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.fillRect(midX - 0.75, barY - 2, 1.5, barH + 4);

  // Delta numeric readout
  const label = valid
    ? `${clamped > 0 ? "+" : ""}${clamped.toFixed(2)}s`
    : "--.--s";
  ctx.font = "800 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = !valid
    ? "rgba(255, 255, 255, 0.5)"
    : isFaster
    ? "#4ade80"
    : "#f87171";
  ctx.fillText(label, cssW - 10, cssH / 2 + 0.5);
}
