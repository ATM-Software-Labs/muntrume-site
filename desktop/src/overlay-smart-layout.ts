/**
 * MMT Sync — Auto-colocación inteligente de overlays (EM-40).
 *
 * Motor puro y determinista (sin DOM, sin storage): decide el mejor sitio de cada
 * overlay activo con reglas simples:
 *   - no tapar la visibilidad en pista (corredor central de visión / ápices);
 *   - no tapar el retrovisor virtual (franja superior central);
 *   - en «Modo Streamer / OBS»: no tapar la webcam ni las alertas/chat de OBS.
 * Cada widget prueba primero sus posiciones preferidas según su rol y, si chocan,
 * busca el hueco periférico libre más cercano con 0 solapes.
 */

export interface SmartBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SmartViewport {
  w: number;
  h: number;
  /** Origen del área útil (por defecto 0,0). */
  x?: number;
  y?: number;
}

export type WebcamCorner = "bottom-left" | "bottom-right" | "top-right";

export interface SmartLayoutOptions {
  /** Modo Streamer / OBS: reserva webcam y alertas. */
  streamerMode?: boolean;
  webcamCorner?: WebcamCorner;
  /** Modo replay: oculta inputs/volante y historical laps por defecto. */
  replayMode?: boolean;
  /** Margen con el borde de pantalla (px). */
  margin?: number;
  /** Separación mínima entre widgets (px). */
  gap?: number;
}

export type ProtectedZoneId = "track_sightline" | "virtual_mirror" | "obs_webcam" | "obs_alerts";

export interface ProtectedZone extends SmartBox {
  id: ProtectedZoneId;
  label: string;
}

export interface SmartWidget {
  id: string;
  w: number;
  h: number;
}

export type SmartZoneName =
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "fallback";

export interface SmartPlacement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Banda periférica donde quedó colocado. */
  zone: SmartZoneName;
  /** true si la posición preferida estaba ocupada / protegida y se reubicó. */
  relocated: boolean;
  /** Zonas protegidas que bloqueaban la posición preferida. */
  blockedBy: ProtectedZoneId[];
  /** true si no hubo ningún hueco libre (caso extremo) y se usó el de menor solape. */
  forced: boolean;
  /**
   * Escala aplicada (1 = tamaño original). < 1 solo si el widget no cabía al 100 %
   * en ninguna franja segura libre (auto-escala suave, mínimo MIN_SMART_SCALE).
   */
  scale: number;
}

/** Escala mínima legible para la auto-escala suave. */
export const MIN_SMART_SCALE = 0.85;

const LABELS: Record<ProtectedZoneId, string> = {
  track_sightline: "Visibilidad pista",
  virtual_mirror: "Retrovisor virtual",
  obs_webcam: "OBS Webcam",
  obs_alerts: "OBS Alertas",
};

function pct(v: SmartViewport, fx: number, fy: number, fw: number, fh: number): SmartBox {
  const ox = v.x ?? 0;
  const oy = v.y ?? 0;
  return { x: ox + v.w * fx, y: oy + v.h * fy, w: v.w * fw, h: v.h * fh };
}

/** Zonas que ningún overlay debe tapar. */
export function getProtectedZones(viewport: SmartViewport, options: SmartLayoutOptions = {}): ProtectedZone[] {
  const aspect = viewport.w / Math.max(1, viewport.h);
  // 16:9 → corredor 24 %–76 %. En ultrawide / triple el centro se estrecha en proporción
  // para aprovechar los laterales (mínimo 30 % del ancho).
  const baseWidth = 0.52;
  const sightWidth = aspect > 16 / 9 + 0.05 ? Math.max(0.3, (baseWidth * (16 / 9)) / aspect) : baseWidth;
  const sightLeft = 0.5 - sightWidth / 2;
  const zones: ProtectedZone[] = [
    { id: "virtual_mirror", label: LABELS.virtual_mirror, ...pct(viewport, 0.3, 0, 0.4, 0.13) },
    { id: "track_sightline", label: LABELS.track_sightline, ...pct(viewport, sightLeft, 0.2, sightWidth, 0.46) },
  ];
  if (options.streamerMode) {
    const corner = options.webcamCorner ?? "bottom-left";
    const m = 0.01;
    const cw = 0.18;
    const ch = 0.24;
    const cam =
      corner === "bottom-right"
        ? pct(viewport, 1 - cw - m, 1 - ch - m, cw + m, ch + m)
        : corner === "top-right"
          ? pct(viewport, 1 - cw - m, 0, cw + m, ch + m)
          : pct(viewport, 0, 1 - ch - m, cw + m, ch + m);
    zones.push({ id: "obs_webcam", label: LABELS.obs_webcam, ...cam });
    zones.push({ id: "obs_alerts", label: LABELS.obs_alerts, ...pct(viewport, 0.8, 0, 0.2, 0.16) });
  }
  return zones;
}

function overlaps(a: SmartBox, b: SmartBox, gap: number): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y;
}

function overlapArea(a: SmartBox, b: SmartBox): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

type Pref = { x: number; y: number };

/** Orden de colocación: los widgets grandes / prioritarios eligen primero. */
const PRIORITY: string[] = [
  "standings",
  "relative",
  "inputs",
  "cluster",
  "delta",
  "laptimes",
  "fuel",
  "trackmap",
  "pit",
  "tires",
  "sessionBar",
  "flatmap",
  "weather",
  "lapTimer",
  "electronics",
  "traffic",
  "spotter",
  "flagMatrix",
  "radar",
  "tachometer",
  "wheel",
  "conditions",
];

function priorityOf(id: string): number {
  const i = PRIORITY.indexOf(id);
  return i < 0 ? PRIORITY.length : i;
}

/** Posiciones preferidas por rol (en orden). Coordenadas del área útil. */
function preferredFor(id: string, w: number, h: number, vp: Required<SmartViewport>, m: number, mirrorBottom: number, replayMode: boolean = false): Pref[] {
  const L = vp.x + m;
  const R = vp.x + vp.w - w - m;
  const T = vp.y + m;
  const B = vp.y + vp.h - h - m;
  const C = vp.x + (vp.w - w) / 2;
  const midY = vp.y + (vp.h - h) / 2;
  const belowMirror = Math.max(T, mirrorBottom + m);
  switch (id) {
    case "standings":
      // En replay, keeps stable offset top-left sin bajar cuando aparece la barra inferior
      return replayMode ? [{ x: L, y: T }] : [{ x: L, y: T }, { x: L, y: B }];
    case "relative":
      // Abajo a la izquierda, o arriba a la izquierda si la clasificación ya ocupa esa esquina.
      // La esquina inferior derecha queda para el historial de vueltas.
      return replayMode ? [{ x: L, y: B }, { x: L, y: T }] : [{ x: L, y: B }, { x: L, y: T }, { x: L, y: midY }];
    case "inputs":
    case "cluster":
    case "tachometer":
    case "wheel":
    case "radar": {
      const leftish = vp.x + Math.max(m, vp.w * 0.24);
      return [{ x: leftish, y: B }, { x: C, y: B }, { x: R, y: B }, { x: L, y: B }];
    }
    case "delta":
      return [{ x: C, y: belowMirror }, { x: L, y: T }, { x: R, y: T }];
    case "sessionBar":
      return [{ x: L, y: T }, { x: C, y: belowMirror }, { x: R, y: T }];
    case "flatmap":
    case "traffic":
    case "spotter":
    case "flagMatrix":
    case "conditions":
      return [{ x: C, y: belowMirror }, { x: C, y: B }, { x: L, y: midY }];
    case "laptimes":
      return [{ x: R, y: B }, { x: R, y: midY }, { x: L, y: B }];
    case "fuel": {
      // Encima del historial de vueltas, en la columna derecha.
      const aboveLaps = Math.max(T, B - 96);
      return [{ x: R, y: aboveLaps }, { x: R, y: T }, { x: R, y: B }, { x: L, y: B }];
    }
    case "trackmap":
      return [{ x: R, y: T }, { x: R, y: midY }, { x: R, y: B }];
    case "pit":
    case "electronics":
      return [{ x: L, y: B }, { x: L, y: midY }, { x: R, y: B }];
    case "tires":
    case "weather":
    case "lapTimer":
      return [{ x: R, y: B }, { x: R, y: midY }, { x: R, y: T }];
    default:
      return [{ x: R, y: T }, { x: L, y: T }, { x: R, y: B }, { x: L, y: B }];
  }
}

function zoneName(box: SmartBox, vp: Required<SmartViewport>): SmartZoneName {
  const cx = (box.x + box.w / 2 - vp.x) / vp.w;
  const cy = (box.y + box.h / 2 - vp.y) / vp.h;
  const col = cx < 0.34 ? "left" : cx > 0.66 ? "right" : "center";
  const row = cy < 0.34 ? "top" : cy > 0.66 ? "bottom" : "middle";
  if (col === "center") return row === "top" ? "top" : row === "bottom" ? "bottom" : "fallback";
  if (row === "middle") return col;
  return (row + "-" + col) as SmartZoneName;
}

/**
 * Calcula la mejor posición {x, y} de cada widget activo.
 * Devuelve un array en el mismo orden que `widgets`.
 */
interface Attempt {
  chosen: Pref;
  preferredIndex: number;
  blockedBy: ProtectedZoneId[];
  w: number;
  h: number;
}

/** Busca posición a un tamaño dado. Devuelve null si no hay hueco libre. */
function tryPlace(
  widget: SmartWidget,
  vp: Required<SmartViewport>,
  zones: ProtectedZone[],
  taken: SmartBox[],
  margin: number,
  gap: number,
  mirrorBottom: number,
  scale: number,
  replayMode = false,
): Attempt | null {
  const step = 8;
  const w = Math.max(1, Math.min(widget.w * scale, vp.w - margin * 2));
  const h = Math.max(1, Math.min(widget.h * scale, vp.h - margin * 2));
  const left = vp.x + margin;
  const right = vp.x + vp.w - w - margin;
  const top = vp.y + margin;
  const bottom = vp.y + vp.h - h - margin;
  if (right < left || bottom < top) return null;
  const clampP = (p: Pref): Pref => ({
    x: Math.max(left, Math.min(right, p.x)),
    y: Math.max(top, Math.min(bottom, p.y)),
  });
  const prefs = preferredFor(widget.id, w, h, vp, margin, mirrorBottom, replayMode).map(clampP);
  const primary = prefs[0];
  const blockers = (p: Pref): ProtectedZoneId[] =>
    zones.filter((z) => overlaps({ ...p, w, h }, z, 0)).map((z) => z.id);
  const hitsWidget = (p: Pref): boolean => taken.some((t) => overlaps({ ...p, w, h }, t, gap));
  const blockedBy = blockers(primary);

  for (let i = 0; i < prefs.length; i += 1) {
    const p = prefs[i];
    if (blockers(p).length === 0 && !hitsWidget(p)) return { chosen: p, preferredIndex: i, blockedBy, w, h };
  }
  let chosen: Pref | null = null;
  let best = Number.POSITIVE_INFINITY;
  for (let y = top; y <= bottom + 0.5; y += step) {
    for (let x = left; x <= right + 0.5; x += step) {
      const p = { x: Math.min(x, right), y: Math.min(y, bottom) };
      const d = (p.x - primary.x) ** 2 + (p.y - primary.y) ** 2;
      if (d >= best) continue;
      if (blockers(p).length > 0 || hitsWidget(p)) continue;
      best = d;
      chosen = p;
    }
  }
  for (const p of [
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
    { x: left, y: top },
    { x: Math.max(left, Math.min(right, vp.x + (vp.w - w) / 2)), y: bottom },
  ]) {
    const d = (p.x - primary.x) ** 2 + (p.y - primary.y) ** 2;
    if (d < best && blockers(p).length === 0 && !hitsWidget(p)) {
      best = d;
      chosen = p;
    }
  }
  return chosen ? { chosen, preferredIndex: -1, blockedBy, w, h } : null;
}

/**
 * Calcula la mejor posición {x, y} (y escala) de cada widget activo.
 * Devuelve un array en el mismo orden que `widgets`.
 */
export function computeSmartOverlayLayout(
  widgets: SmartWidget[],
  viewport: SmartViewport,
  options: SmartLayoutOptions = {},
): SmartPlacement[] {
  const vp: Required<SmartViewport> = { x: viewport.x ?? 0, y: viewport.y ?? 0, w: viewport.w, h: viewport.h };
  const margin = options.margin ?? 12;
  const gap = options.gap ?? 8;
  const replayMode = options.replayMode ?? false;
  const zones = getProtectedZones(viewport, options);
  const mirror = zones.find((z) => z.id === "virtual_mirror");
  const mirrorBottom = mirror ? mirror.y + mirror.h : vp.y;

  const order = widgets
    .map((widget, index) => ({ widget, index }))
    .sort((a, b) => priorityOf(a.widget.id) - priorityOf(b.widget.id) || a.index - b.index);

  const taken: SmartBox[] = [];
  const out: SmartPlacement[] = new Array(widgets.length);
  const step = 8;

  for (const { widget, index } of order) {
    let scale = 1;
    let attempt = tryPlace(widget, vp, zones, taken, margin, gap, mirrorBottom, 1);
    if (!attempt) {
      // Auto-escala suave: mayor escala (paso 1 %) que encaje en una franja segura libre.
      for (let s = 0.99; s >= MIN_SMART_SCALE - 1e-9; s = Math.round((s - 0.01) * 100) / 100) {
        const a = tryPlace(widget, vp, zones, taken, margin, gap, mirrorBottom, s);
        if (a) {
          attempt = a;
          scale = s;
          break;
        }
      }
    }

    let forced = false;
    if (!attempt) {
      // Caso extremo: sin hueco libre ni al mínimo. Menor solape total, priorizando zonas protegidas.
      forced = true;
      scale = MIN_SMART_SCALE;
      const w = Math.max(1, Math.min(widget.w * scale, vp.w - margin * 2));
      const h = Math.max(1, Math.min(widget.h * scale, vp.h - margin * 2));
      const left = vp.x + margin;
      const right = vp.x + vp.w - w - margin;
      const top = vp.y + margin;
      const bottom = vp.y + vp.h - h - margin;
      const primary = preferredFor(widget.id, w, h, vp, margin, mirrorBottom, replayMode)[0];
      let chosen: Pref | null = null;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let y = top; y <= bottom + 0.5; y += step) {
        for (let x = left; x <= right + 0.5; x += step) {
          const box = { x, y, w, h };
          let score = 0;
          for (const z of zones) score += overlapArea(box, z) * 3;
          for (const t of taken) score += overlapArea(box, t);
          score += Math.hypot(x - primary.x, y - primary.y) * 0.01;
          if (score < bestScore) {
            bestScore = score;
            chosen = { x, y };
          }
        }
      }
      attempt = {
        chosen: chosen ?? { x: left, y: top },
        preferredIndex: -1,
        blockedBy: zones.filter((z) => overlaps({ ...primary, w, h }, z, 0)).map((z) => z.id),
        w,
        h,
      };
    }

    const { chosen, w, h } = attempt;
    const box = { x: chosen.x, y: chosen.y, w, h };
    taken.push(box);
    out[index] = {
      id: widget.id,
      x: Math.round(chosen.x),
      y: Math.round(chosen.y),
      w,
      h,
      zone: forced ? "fallback" : zoneName(box, vp),
      relocated: forced || attempt.preferredIndex !== 0 || scale < 1,
      blockedBy: attempt.blockedBy,
      forced,
      scale,
    };
  }
  return out;
}

/** Utilidad de verificación: pares de cajas que se solapan. */
export function findOverlaps(boxes: Array<SmartBox & { id?: string }>, gap = 0): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (overlaps(boxes[i], boxes[j], gap)) pairs.push([i, j]);
    }
  }
  return pairs;
}
