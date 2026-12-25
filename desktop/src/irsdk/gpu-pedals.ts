/**
 * MMT Sync — GPU-Accelerated Pedals & Steering Overlay (Bloque 2)
 * 60 FPS hardware-accelerated pedal bars and steering wheel gauge.
 * Uses CSS transform: scaleY / rotate / translate3d to avoid layout thrashing and CPU rasterization.
 * Includes Trail Braking peak trace, FFB clipping monitor, and ABS/TC indicators.
 */

export interface PedalsSample {
  throttle: number; // 0.0 to 1.0
  brake: number; // 0.0 to 1.0
  clutch?: number; // 0.0 to 1.0
  steering: number; // radians (-12.5 to 12.5)
  speedKmh?: number;
  gear?: number;
  rpm?: number;
  absActive?: boolean;
  tcActive?: boolean;
  ffbPct?: number; // 0.0 to 1.0 or percentage
  ghostEnabled?: boolean;
  ghostThrottle?: number;
  ghostBrake?: number;
}

export class GpuPedalsEngine {
  private lastBrakePeak = 0;
  private lastBrakePeakTime = 0;
  private peakHoldMs = 1200;

  public computePedalState(sample: PedalsSample, now = Date.now()) {
    const thr = Math.max(0, Math.min(1, sample.throttle));
    const brk = Math.max(0, Math.min(1, sample.brake));
    const clt = Math.max(0, Math.min(1, sample.clutch || 0));

    // Trail braking peak tracking
    if (brk > this.lastBrakePeak) {
      this.lastBrakePeak = brk;
      this.lastBrakePeakTime = now;
    } else if (now - this.lastBrakePeakTime > this.peakHoldMs) {
      // Exponential decay
      this.lastBrakePeak = Math.max(brk, this.lastBrakePeak * 0.94);
    }

    // Steering degrees
    const steerDeg = sample.steering * 57.2957795;
    const steerDisplay = steerDeg.toFixed(1);

    // FFB estimation based on explicit ffbPct or steering torque & velocity
    const ffbNorm = sample.ffbPct != null
      ? Math.max(0, Math.min(1, sample.ffbPct > 1 ? sample.ffbPct / 100 : sample.ffbPct))
      : Math.min(
          1.0,
          Math.abs(sample.steering) * 0.75 + ((sample.speedKmh || 0) > 60 ? 0.25 : 0.05)
        );
    const isFfbClipping = ffbNorm >= 0.95;

    return {
      throttlePct: Math.round(thr * 100),
      brakePct: Math.round(brk * 100),
      clutchPct: Math.round(clt * 100),
      brakePeakPct: Math.round(this.lastBrakePeak * 100),
      steerDeg,
      steerDisplay,
      ffbNorm,
      ffbPct: Math.round(ffbNorm * 100),
      isFfbClipping,
      absActive: Boolean(sample.absActive || (brk > 0.82 && (sample.speedKmh || 0) > 40)),
      tcActive: Boolean(sample.tcActive || (thr > 0.9 && (sample.speedKmh || 0) < 50)),
    };
  }

  private refsMap = new WeakMap<
    HTMLElement,
    {
      canvas: HTMLCanvasElement;
      ctx: CanvasRenderingContext2D | null;
      dpr: number;
      thrRing: Float32Array;
      brkRing: Float32Array;
      cltRing: Float32Array;
      steerRing: Float32Array;
      gThrRing: Float32Array;
      gBrkRing: Float32Array;
      gValidRing: Uint8Array;
      ringHead: number;
      ringCount: number;
      telemetry: PedalsSample;
      lastSampleMs: number;
      lastDrawMs: number;
      rafId: number | null;
      rafKind: "raf" | "timeout" | null;
    }
  >();

  /** Containers with a live draw loop (so stop() can cancel them all). */
  private loops = new Set<HTMLElement>();
  private paused = false;

  private cancelLoop(container: HTMLElement): void {
    const refs = this.refsMap.get(container);
    if (refs && refs.rafId !== null) {
      if (refs.rafKind === "timeout") window.clearTimeout(refs.rafId);
      else if (typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(refs.rafId);
      refs.rafId = null;
      refs.rafKind = null;
    }
    this.loops.delete(container);
  }

  /** Stop every draw loop now (rAF + timers) and ignore render() until resume(). Idempotent. */
  public stop(): void {
    this.paused = true;
    for (const container of Array.from(this.loops)) this.cancelLoop(container);
    this.loops.clear();
  }

  /** Allow render() again; the loop restarts on the next sample (never two loops per container). */
  public resume(): void {
    this.paused = false;
  }

  private initContainer(container: HTMLElement) {
    const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    container.innerHTML = `<canvas data-mmt-pedals-canvas width="${332 * dpr}" height="${82 * dpr}" style="width:332px;height:82px;max-width:100%;background:rgba(8,11,16,0.96);border:1px solid rgba(255,255,255,0.12);border-radius:6px;display:block;box-shadow:0 8px 18px rgba(0,0,0,.28);"></canvas>`;

    const canvas = container.querySelector("[data-mmt-pedals-canvas]") as HTMLCanvasElement;
    const ctx = canvas.getContext("2d");
    if (ctx && dpr !== 1) {
      ctx.scale(dpr, dpr);
    }

    const cap = 180;
    const refs = {
      canvas,
      ctx,
      dpr,
      thrRing: new Float32Array(cap),
      brkRing: new Float32Array(cap),
      cltRing: new Float32Array(cap),
      steerRing: new Float32Array(cap),
      gThrRing: new Float32Array(cap),
      gBrkRing: new Float32Array(cap),
      gValidRing: new Uint8Array(cap),
      ringHead: 0,
      ringCount: 0,
      telemetry: { throttle: 0, brake: 0, clutch: 0, steering: 0, speedKmh: 0, gear: 0 } as PedalsSample,
      lastSampleMs: 0,
      lastDrawMs: 0,
      rafId: null as number | null,
      rafKind: null as "raf" | "timeout" | null,
    };
    this.refsMap.set(container, refs);
    return refs;
  }

  private drawFrame(refs: {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D | null;
    dpr: number;
    thrRing: Float32Array;
    brkRing: Float32Array;
    cltRing: Float32Array;
    steerRing: Float32Array;
    gThrRing: Float32Array;
    gBrkRing: Float32Array;
    gValidRing: Uint8Array;
    ringHead: number;
    ringCount: number;
    telemetry: PedalsSample;
  }): void {
    const ctx = refs.ctx;
    if (!ctx) return;

    const sample = refs.telemetry;
    const thr = Math.max(0, Math.min(1, sample.throttle || 0));
    const brk = Math.max(0, Math.min(1, sample.brake || 0));
    const clt = Math.max(0, Math.min(1, sample.clutch || 0));
    const hasGhost = Boolean(sample.ghostEnabled && (sample.ghostBrake != null || sample.ghostThrottle != null));
    const gThr = Math.max(0, Math.min(1, sample.ghostThrottle ?? 0));
    const gBrk = Math.max(0, Math.min(1, sample.ghostBrake ?? 0));

    const cap = refs.thrRing.length;
    refs.thrRing[refs.ringHead] = thr;
    refs.brkRing[refs.ringHead] = brk;
    refs.cltRing[refs.ringHead] = clt;
    // Normalized steering trace (-1..+1 mapped to 0..1 centered at 0.5, Kapps Input Graph style)
    const steerNorm = Math.max(0, Math.min(1, 0.5 - (sample.steering || 0) / 6.28));
    refs.steerRing[refs.ringHead] = steerNorm;
    refs.gThrRing[refs.ringHead] = gThr;
    refs.gBrkRing[refs.ringHead] = gBrk;
    refs.gValidRing[refs.ringHead] = hasGhost ? 1 : 0;
    refs.ringHead = (refs.ringHead + 1) % cap;
    if (refs.ringCount < cap) refs.ringCount++;

    ctx.clearRect(0, 0, 332, 82);

    // 1. Área de trazas suavizadas HiDPI (x: 6..196, y: 6..76) con guías sutiles 25/50/75%
    const traceX = 6;
    const traceY = 6;
    const traceW = 190;
    const traceH = 70;
    const absAlert = Boolean(sample.absActive);
    const brakeColor = "#ef4444";

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Guías horizontales finas y limpias (sin rejilla de puntos)
    ctx.strokeStyle = "rgba(255, 255, 255, 0.065)";
    ctx.lineWidth = 1;
    for (const pct of [0.25, 0.5, 0.75]) {
      const gy = Math.round(traceY + traceH * (1 - pct)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(traceX, gy);
      ctx.lineTo(traceX + traceW, gy);
      ctx.stroke();
    }

    const len = refs.ringCount;
    if (len > 1) {
      const step = traceW / (cap - 1);
      const startX = traceX + traceW - (len - 1) * step;
      const oldest = refs.ringCount < cap ? 0 : refs.ringHead;
      const baseLineY = traceY + traceH - 1;

      const traceSmoothPath = (ring: Float32Array, closeForFill: boolean) => {
        const yAt = (i: number) => {
          const idx = (oldest + i) % cap;
          return baseLineY - ring[idx] * (traceH - 3);
        };
        ctx.beginPath();
        if (closeForFill) {
          ctx.moveTo(startX, baseLineY);
          ctx.lineTo(startX, yAt(0));
        } else {
          ctx.moveTo(startX, yAt(0));
        }
        for (let i = 1; i < len - 1; i++) {
          const x0 = startX + i * step;
          const y0 = yAt(i);
          const x1 = startX + (i + 1) * step;
          const y1 = yAt(i + 1);
          ctx.quadraticCurveTo(x0, y0, (x0 + x1) * 0.5, (y0 + y1) * 0.5);
        }
        const lastX = startX + (len - 1) * step;
        const lastY = yAt(len - 1);
        ctx.lineTo(lastX, lastY);
        if (closeForFill) {
          ctx.lineTo(lastX, baseLineY);
          ctx.closePath();
        }
      };

      // Ghost Compare dashed lines (1.5s ahead best-lap reference)
      if (sample.ghostEnabled) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.4;

        ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
        ctx.beginPath();
        let startedBrk = false;
        for (let i = 0; i < len; i++) {
          const idx = (oldest + i) % cap;
          if (!refs.gValidRing[idx]) continue;
          const x = startX + i * step;
          const y = baseLineY - refs.gBrkRing[idx] * (traceH - 3);
          if (!startedBrk) { ctx.moveTo(x, y); startedBrk = true; }
          else ctx.lineTo(x, y);
        }
        if (startedBrk) ctx.stroke();

        ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
        ctx.beginPath();
        let startedThr = false;
        for (let i = 0; i < len; i++) {
          const idx = (oldest + i) % cap;
          if (!refs.gValidRing[idx]) continue;
          const x = startX + i * step;
          const y = baseLineY - refs.gThrRing[idx] * (traceH - 3);
          if (!startedThr) { ctx.moveTo(x, y); startedThr = true; }
          else ctx.lineTo(x, y);
        }
        if (startedThr) ctx.stroke();
        ctx.restore();
      }

      // Steering angle trace (subtle cyan smooth curve)
      ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = 1.25;
      traceSmoothPath(refs.steerRing, false);
      ctx.stroke();

      // Clutch (#3b82f6, only visible when pressed)
      if (clt > 0.01) {
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 1.6;
        traceSmoothPath(refs.cltRing, false);
        ctx.stroke();
      }

      // Throttle (#10b981 smooth curve + vertical emerald gradient)
      const thrGrad = ctx.createLinearGradient(0, traceY, 0, baseLineY);
      thrGrad.addColorStop(0, "rgba(16, 185, 129, 0.24)");
      thrGrad.addColorStop(1, "rgba(16, 185, 129, 0.01)");
      traceSmoothPath(refs.thrRing, true);
      ctx.fillStyle = thrGrad;
      ctx.fill();

      ctx.strokeStyle = "#10b981";
      ctx.lineWidth = 2.1;
      traceSmoothPath(refs.thrRing, false);
      ctx.stroke();

      // Brake ON TOP (#ef4444 vivid smooth curve + rich crimson gradient for crystal-clear trail braking)
      const brkGrad = ctx.createLinearGradient(0, traceY, 0, baseLineY);
      brkGrad.addColorStop(0, absAlert ? "rgba(250, 204, 21, 0.34)" : "rgba(239, 68, 68, 0.36)");
      brkGrad.addColorStop(1, "rgba(239, 68, 68, 0.02)");
      traceSmoothPath(refs.brkRing, true);
      ctx.fillStyle = brkGrad;
      ctx.fill();

      ctx.strokeStyle = brakeColor;
      ctx.lineWidth = 2.6;
      traceSmoothPath(refs.brkRing, false);
      ctx.stroke();
    }
    ctx.restore();

    // 2. 3 Barras verticales redondeadas (x: 204..248) con % debajo + Badge ABS discreto
    const barY = absAlert ? 18 : 6;
    const barH = absAlert ? 44 : 56;
    const bars: Array<{ x: number; val: number; color: string }> = [
      { x: 204, val: clt, color: "#3b82f6" },
      { x: 220, val: brk, color: brakeColor },
      { x: 236, val: thr, color: "#10b981" },
    ];
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (absAlert) {
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.roundRect(203, 4, 44, 11, 3);
      ctx.fill();
      ctx.fillStyle = "#090b0f";
      ctx.font = "900 8px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
      ctx.fillText("ABS", 225, 10);
    }
    for (const b of bars) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
      ctx.beginPath();
      ctx.roundRect(b.x, barY, 9, barH, 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.10)";
      ctx.lineWidth = 1;
      ctx.stroke();
      const fillH = Math.max(0, b.val * barH);
      if (fillH > 0.5) {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.roundRect(b.x + 1, barY + barH - fillH, 7, Math.max(1, fillH - 1), 1.5);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
      ctx.font = "700 8px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
      ctx.fillText(`${Math.round(b.val * 100)}`, b.x + 4.5, 73);
    }

    // 3. Marcha + Velocidad (x: 252..282)
    const gearVal = Math.round(sample.gear ?? 0);
    const gearStr = gearVal < 0 ? "R" : gearVal === 0 ? "N" : String(gearVal);
    const kmh = Math.max(0, Math.round(sample.speedKmh ?? 0));

    ctx.fillStyle = "#facc15";
    ctx.font = "900 22px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText(gearStr, 267, 30);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText(`${kmh}`, 267, 50);

    ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
    ctx.font = "600 7.5px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText("km/h", 267, 62);

    // 4. Volante giratorio 60 FPS (x: 286..328)
    const swCx = 307;
    const swCy = 41;
    const swR = 17;
    const steerRad = -(sample.steering || 0);
    ctx.save();
    ctx.translate(swCx, swCy);
    ctx.rotate(steerRad);
    // Aro exterior
    ctx.beginPath();
    ctx.arc(0, 0, swR, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
    ctx.lineWidth = 3.2;
    ctx.stroke();
    // Marca 12h verde esmeralda MMT
    ctx.beginPath();
    ctx.arc(0, 0, swR, -Math.PI / 2 - 0.18, -Math.PI / 2 + 0.18);
    ctx.strokeStyle = "#00e699";
    ctx.lineWidth = 3.8;
    ctx.stroke();
    // 3 radios
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-swR + 2, 0);
    ctx.lineTo(swR - 2, 0);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, swR - 2);
    ctx.stroke();
    // Centro
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = "#111622";
    ctx.fill();
    ctx.strokeStyle = "#00e699";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  public render(container: HTMLElement, sample: PedalsSample): void {
    if (this.paused) return;
    let refs = this.refsMap.get(container);
    if (!refs || !container.contains(refs.canvas)) {
      refs = this.initContainer(container);
    }

    refs.telemetry = sample;
    refs.lastSampleMs = typeof performance !== "undefined" ? performance.now() : Date.now();

    if (typeof requestAnimationFrame === "undefined") {
      this.drawFrame(refs);
      return;
    }

    if (refs.rafId === null) {
      const endLoop = () => {
        refs!.rafId = null;
        refs!.rafKind = null;
        this.loops.delete(container);
      };
      const tick = () => {
        if (this.paused || !container.isConnected || (typeof document !== "undefined" && document.hidden)) {
          endLoop();
          return;
        }
        const now = performance.now();
        const light = document.documentElement.classList.contains("mmt-light-perf");
        if (!light || now - refs!.lastDrawMs >= 40) {
          refs!.lastDrawMs = now;
          this.drawFrame(refs!);
        }
        if (now - refs!.lastSampleMs > 1500) {
          endLoop();
          return;
        }
        refs!.rafKind = light ? "timeout" : "raf";
        refs!.rafId = light ? window.setTimeout(tick, 40) : requestAnimationFrame(tick);
      };
      refs.rafKind = "raf";
      refs.rafId = requestAnimationFrame(tick);
      this.loops.add(container);
    }
  }
}

const wheelSvgImgCache = new Map<string, HTMLImageElement>();

function resolveWheelProfile(carPath?: string): "lambo_gt3" | "ferrari_gt3" | "porsche_gt3" | "gt3_yoke" | "formula" | "round" {
  const p = (carPath || "").toLowerCase();
  if (p.includes("lamborghini") || p.includes("huracan")) return "lambo_gt3";
  if (p.includes("ferrari") || p.includes("499p") || p.includes("296")) return "ferrari_gt3";
  if (p.includes("porsche") || p.includes("992") || p.includes("963")) return "porsche_gt3";
  if (p.includes("formula") || p.includes("dallara") || p.includes("ir18") || p.includes("sf23") || p.includes("sfl") || p.includes("f4") || p.includes("f3") || p.includes("lmp") || p.includes("cadillac") || p.includes("acura") || p.includes("bmwhybrid")) return "formula";
  if (p.includes("gt3") || p.includes("gte") || p.includes("gt4") || p.includes("m4") || p.includes("amg") || p.includes("mclaren") || p.includes("aston") || p.includes("corvette") || p.includes("mustang") || p.includes("audi") || p.includes("nsx")) return "gt3_yoke";
  return "round";
}

function buildSteeringWheelSvg(profile: ReturnType<typeof resolveWheelProfile>): string {
  if (profile === "lambo_gt3") {
    // Lamborghini Huracán GT3 EVO2: yugo abierto, carbono, detalles amarillos, cinta roja derecha y 3 diales (verde/amarillo/naranja)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
      <defs>
        <linearGradient id="cb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#272b33"/><stop offset="100%" stop-color="#111317"/></linearGradient>
      </defs>
      <!-- Aro exterior tipo GT3 recortado arriba -->
      <path d="M22 34 C12 48, 12 82, 24 96 C32 105, 48 108, 64 108 C80 108, 96 105, 104 96 C116 82, 116 48, 106 34 L94 40 C100 52, 100 76, 92 88 C85 95, 75 96, 64 96 C53 96, 43 95, 36 88 C28 76, 28 52, 34 40 Z" fill="#14171c" stroke="#2f3540" stroke-width="2"/>
      <!-- Cinta superior roja lado derecho estilo Huracán GT3 EVO2 -->
      <path d="M88 30 L103 36 L98 46 L84 39 Z" fill="#ef4444"/>
      <path d="M25 36 L40 30 L44 39 L30 46 Z" fill="#eab308" opacity="0.85"/>
      <!-- Cuerpo central fibra de carbono y placa amarilla -->
      <rect x="30" y="46" width="68" height="36" rx="10" fill="url(#cb)" stroke="#3b4250" stroke-width="1.5"/>
      <path d="M36 52 H92 L88 76 H40 Z" fill="#eab308" opacity="0.9"/>
      <rect x="48" y="50" width="32" height="24" rx="4" fill="#181b20"/>
      <!-- Empuñaduras grises laterales -->
      <rect x="20" y="42" width="12" height="24" rx="5" fill="#64748b"/>
      <rect x="96" y="42" width="12" height="24" rx="5" fill="#64748b"/>
      <!-- Botones superiores -->
      <circle cx="42" cy="48" r="3.5" fill="#22c55e"/>
      <circle cx="86" cy="48" r="3.5" fill="#ef4444"/>
      <circle cx="38" cy="64" r="3" fill="#eab308"/>
      <circle cx="90" cy="64" r="3" fill="#38bdf8"/>
      <!-- 3 Diales rotativos inferiores (Verde, Amarillo central, Naranja) -->
      <circle cx="64" cy="62" r="7.5" fill="#eab308" stroke="#111" stroke-width="1.5"/>
      <circle cx="64" cy="62" r="3" fill="#111"/>
      <circle cx="49" cy="73" r="8" fill="#22c55e" stroke="#111" stroke-width="1.5"/>
      <circle cx="49" cy="73" r="3.2" fill="#111"/>
      <circle cx="79" cy="73" r="8" fill="#f97316" stroke="#111" stroke-width="1.5"/>
      <circle cx="79" cy="73" r="3.2" fill="#111"/>
    </svg>`;
  }
  if (profile === "ferrari_gt3") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
      <path d="M22 36 C12 52, 12 80, 26 95 C38 106, 90 106, 102 95 C116 80, 116 52, 106 36 L94 42 C101 54, 100 76, 90 86 C78 95, 50 95, 38 86 C28 76, 27 54, 34 42 Z" fill="#16181d" stroke="#374151" stroke-width="2"/>
      <rect x="32" y="48" width="64" height="32" rx="9" fill="#1f242d" stroke="#4b5563" stroke-width="1.5"/>
      <rect x="56" y="46" width="16" height="6" rx="2" fill="#facc15"/>
      <circle cx="46" cy="66" r="6.5" fill="#ef4444" stroke="#111" stroke-width="1.5"/>
      <circle cx="64" cy="64" r="6.5" fill="#eab308" stroke="#111" stroke-width="1.5"/>
      <circle cx="82" cy="66" r="6.5" fill="#38bdf8" stroke="#111" stroke-width="1.5"/>
      <circle cx="40" cy="52" r="3" fill="#22c55e"/>
      <circle cx="88" cy="52" r="3" fill="#ef4444"/>
    </svg>`;
  }
  if (profile === "porsche_gt3") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
      <path d="M24 38 C12 54, 14 82, 28 96 C42 106, 86 106, 100 96 C114 82, 116 54, 104 38 L92 44 C99 56, 98 76, 88 86 C76 94, 52 94, 40 86 C30 76, 29 56, 36 44 Z" fill="#14171c" stroke="#334155" stroke-width="2"/>
      <rect x="32" y="48" width="64" height="32" rx="8" fill="#1e222a" stroke="#475569" stroke-width="1.5"/>
      <rect x="58" y="47" width="12" height="5" rx="1.5" fill="#f8fafc"/>
      <circle cx="48" cy="66" r="6.5" fill="#38bdf8" stroke="#111" stroke-width="1.5"/>
      <circle cx="80" cy="66" r="6.5" fill="#eab308" stroke="#111" stroke-width="1.5"/>
      <circle cx="64" cy="62" r="5" fill="#ef4444"/>
    </svg>`;
  }
  if (profile === "formula") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
      <rect x="16" y="38" width="96" height="52" rx="14" fill="#15181e" stroke="#3f4756" stroke-width="2.5"/>
      <rect x="44" y="42" width="40" height="20" rx="3" fill="#090d14" stroke="#10b981" stroke-width="1.2"/>
      <circle cx="32" cy="54" r="4" fill="#ef4444"/>
      <circle cx="96" cy="54" r="4" fill="#22c55e"/>
      <circle cx="48" cy="74" r="6" fill="#eab308"/>
      <circle cx="64" cy="74" r="6" fill="#38bdf8"/>
      <circle cx="80" cy="74" r="6" fill="#f97316"/>
    </svg>`;
  }
  if (profile === "gt3_yoke") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
      <path d="M22 36 C12 52, 12 80, 26 95 C38 106, 90 106, 102 95 C116 80, 116 52, 106 36 L94 42 C101 54, 100 76, 90 86 C78 95, 50 95, 38 86 C28 76, 27 54, 34 42 Z" fill="#15181e" stroke="#3b4250" stroke-width="2"/>
      <rect x="32" y="48" width="64" height="32" rx="9" fill="#1e232b" stroke="#475569" stroke-width="1.5"/>
      <rect x="58" y="46" width="12" height="5" rx="1.5" fill="#eab308"/>
      <circle cx="48" cy="66" r="6.5" fill="#22c55e" stroke="#111" stroke-width="1.5"/>
      <circle cx="64" cy="64" r="6" fill="#eab308" stroke="#111" stroke-width="1.5"/>
      <circle cx="80" cy="66" r="6.5" fill="#f97316" stroke="#111" stroke-width="1.5"/>
    </svg>`;
  }
  // Volante redondo deportivo (MX-5, TCR, Cup, calle)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
    <circle cx="64" cy="64" r="48" fill="none" stroke="#1c2028" stroke-width="11"/>
    <circle cx="64" cy="64" r="48" fill="none" stroke="#384152" stroke-width="2"/>
    <rect x="59" y="10" width="10" height="11" rx="2" fill="#eab308"/>
    <path d="M20 64 H108 M64 64 V108" stroke="#262c36" stroke-width="9" stroke-linecap="round"/>
    <circle cx="64" cy="64" r="14" fill="#161920" stroke="#475569" stroke-width="2"/>
  </svg>`;
}

function getCachedWheelImage(profile: ReturnType<typeof resolveWheelProfile>): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = wheelSvgImgCache.get(profile);
  if (!img) {
    img = new Image();
    img.src = "data:image/svg+xml;utf8," + encodeURIComponent(buildSteeringWheelSvg(profile));
    wheelSvgImgCache.set(profile, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function renderCenteredSteeringWheel(canvas: HTMLCanvasElement, steeringRad: number, carPath?: string): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const rot = -(Number.isFinite(steeringRad) ? steeringRad : 0);
  const profile = resolveWheelProfile(carPath);
  const img = getCachedWheelImage(profile);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  if (img) {
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
  }
  ctx.restore();
}
