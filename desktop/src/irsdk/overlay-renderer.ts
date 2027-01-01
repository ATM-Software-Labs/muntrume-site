/**
 * MMT Sync — Standings V2 / Relatives compacto overlay renderers (Bloque 1 & 2)
 * High performance 60 FPS GPU-accelerated renderers, tabular numeric typography,
 * SVG local brand mappers, Driver Tags badges, Streamer Mode,
 * Radar 360°, Pitbox Helper, and DigiFlag.
 */

import type { IrsdkComputedState, LeaderboardEntry, RelativeEntry } from "./types";
import { getCarBrandSvg } from "./brand-helper";
import { SmartLayoutManager } from "./smart-layouts";
import { GpuPedalsEngine, type PedalsSample } from "./gpu-pedals";
import { Radar360Engine, type RadarInputState } from "./radar-360";
import { PitboxHelperEngine, type PitboxInputState } from "./pitbox-helper";
import { DigiFlagEngine } from "./digi-flag";
import { ThemeEngine } from "../theme/theme-engine";
import { computeClassSof, estimateAllDriversIRatingDeltas } from "./irating-calc";
import { evaluateRaceStrategy } from "../strategy-engine.mjs";
import { I18nManager } from "../i18n/i18n-manager";

function ot(key: string, fallback: string): string {
  try {
    return I18nManager.getInstance().t(key, fallback);
  } catch {
    return fallback;
  }
}

function localizeStrategyBadge(badge: string): string {
  const raw = String(badge || "");
  if (raw === "KEEP") return ot("fuel.keep", "MANTENER");
  if (raw === "PUSH") return ot("fuel.push", "APRETAR");
  if (raw.startsWith("SAVE ")) return `${ot("fuel.save", "AHORRAR")} ${raw.slice(5)}`;
  if (raw === "BOX SC") return ot("fuel.box_sc", "BOX SC");
  if (raw === "BOX TIRES") return ot("fuel.box_tires", "BOX NEUM.");
  if (raw === "SHORT-FILL") return ot("fuel.short_fill", "REPO. CORTO");
  if (raw === "UNDERCUT") return ot("fuel.undercut", "UNDERCUT");
  if (raw === "SIN DATOS") return ot("fuel.no_data", "SIN DATOS");
  return raw;
}

function localizeStrategySummary(summary: string): string {
  return String(summary || "")
    .replace(/mantener dry/gi, ot("fuel.keep_dry", "mantener seco"))
    .replace(/mantener wet/gi, ot("fuel.keep_wet", "mantener lluvia"))
    .replace(/superávit PUSH/gi, ot("fuel.surplus_push", "superávit para apretar"))
    .replace(/superávit/gi, ot("fuel.surplus", "superávit"))
    .replace(/res\. rebufo/gi, ot("fuel.draft_reserve", "res. rebufo"))
    .replace(/\bPUSH\b/g, ot("fuel.push", "APRETAR"))
    .replace(/\bKEEP\b/g, ot("fuel.keep", "MANTENER"));
}

export interface OverlayCustomCols {
  posDelta: boolean;
  pitBox: boolean;
  gapInt: boolean;
}

export function loadOverlayCustomCols(): OverlayCustomCols {
  try {
    if (typeof localStorage !== "undefined") {
      const raw = localStorage.getItem("mmt_overlay_custom_cols_v1");
      if (raw) {
        const p = JSON.parse(raw);
        return {
          posDelta: p.posDelta !== false,
          pitBox: p.pitBox !== false,
          gapInt: p.gapInt !== false,
        };
      }
    }
  } catch {}
  return { posDelta: true, pitBox: true, gapInt: true };
}

const lastRenderedHtml = new WeakMap<HTMLElement, string>();
function setHtmlIfChanged(container: HTMLElement, html: string): void {
  if (lastRenderedHtml.get(container) === html) return;
  lastRenderedHtml.set(container, html);
  container.innerHTML = html;
}


const gpuPedalsEngine = new GpuPedalsEngine();
const radar360Engine = new Radar360Engine();
const pitboxEngine = new PitboxHelperEngine();

const digiFlagEngine = new DigiFlagEngine();


// ---------------------------------------------------------------------------
// Standings V2 + Relatives compacto — shared helpers (memory-only, no storage)
// ---------------------------------------------------------------------------
const V2_STYLE_ID = "mmt-ov-v2-style";
const V2_NUM_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const V2_TXT_FONT = 'Inter, "Segoe UI", Roboto, system-ui, -apple-system, sans-serif';
const V2_CSS = `
.mmt-v2{font-family:${V2_TXT_FONT};color:#f1f5f9;font-size:11.5px;line-height:1;-webkit-font-smoothing:antialiased;text-shadow:0 1px 1px rgba(0,0,0,.55);user-select:none}
.mmt-v2 span{font-size:inherit;font-family:inherit;font-weight:inherit;font-style:normal;line-height:inherit;letter-spacing:inherit;text-transform:none;margin:0;padding:0;border:0;background:transparent;width:auto;min-width:0;max-width:none;box-shadow:none}
.mmt-v2 b{font:inherit;font-weight:800}
.mmt-v2 .n{font-family:${V2_NUM_FONT};font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.mmt-v2-std{display:flex;flex-direction:column;gap:7px;width:max-content;padding:1px}
.mmt-v2-block{display:flex;flex-direction:column;gap:3px}
.mmt-v2-head{display:flex;align-self:stretch;align-items:center;gap:6px;height:22px;margin-top:2px;padding:0 7px 0 8px;border-radius:5px;background:linear-gradient(90deg,color-mix(in srgb,var(--cls,#38bdf8) 22%,rgba(8,11,16,.96)),rgba(8,11,16,.94) 46%);border:1px solid rgba(255,255,255,.08);border-left:3px solid var(--cls,#38bdf8);font-weight:700;font-size:11px;white-space:nowrap;box-shadow:0 1px 0 rgba(255,255,255,.04) inset,0 6px 16px rgba(0,0,0,.28)}
.mmt-v2-head:first-child{margin-top:0}
.mmt-v2 .mmt-v2-sess{display:inline-flex;align-items:center;justify-content:center;min-width:14px;height:14px;border-radius:3px;background:rgba(253,230,138,.12);font-weight:800;color:#fde68a}
.mmt-v2 .mmt-v2-sess.s-Q{color:#fbbf24;background:rgba(251,191,36,.12)}.mmt-v2 .mmt-v2-sess.s-P,.mmt-v2 .mmt-v2-sess.s-T{color:#7dd3fc;background:rgba(125,211,252,.12)}
.mmt-v2 .mmt-v2-clsname{font-weight:800;letter-spacing:.04em;color:var(--cls,#f8fafc)}
.mmt-v2 .mmt-v2-hi{display:inline-flex;align-items:center;gap:3px;height:15px;padding:0 5px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.06);color:#f8fafc}
.mmt-v2-hi b{font-weight:800;letter-spacing:.04em;font-size:9px;color:#cbd5e1}
.mmt-v2-hi svg{opacity:.9}
.mmt-v2-card{display:flex;flex-direction:column;border-radius:6px;overflow:hidden;background:rgba(9,12,18,.94);border:1px solid rgba(255,255,255,.08);border-left:3px solid var(--cls,#38bdf8);box-shadow:0 8px 18px rgba(0,0,0,.28)}
.mmt-v2-row{position:relative;display:flex;align-items:center;gap:6px;height:22px;padding:0 6px 0 6px;background:transparent;white-space:nowrap;overflow:hidden}
.mmt-v2-row:nth-child(even){background:rgba(255,255,255,.035)}
.mmt-v2-row.has-own-cls::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--cls,#38bdf8)}
.mmt-v2-row.is-self{background:linear-gradient(90deg,rgba(16,185,129,.42),rgba(16,185,129,.18) 62%,rgba(6,24,18,.92));box-shadow:inset 3px 0 0 #34d399,inset 0 0 0 1px rgba(52,211,153,.38)}
.mmt-v2-row.is-self .c-name,.mmt-v2-row.is-self .c-num,.mmt-v2-row.is-self .c-pos{color:#f0fdf4}
.mmt-v2-row.is-dnf{opacity:.48}
.mmt-v2-row.is-dnf .c-name{text-decoration:line-through;text-decoration-color:rgba(248,113,113,.7)}
.mmt-v2 .c-poslot{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;width:18px}
.mmt-v2 .c-poslot.has-pd{width:48px}
.mmt-v2 .c-pos{width:18px;height:16px;display:inline-flex;align-items:center;justify-content:center;text-align:center;font-weight:800;flex-shrink:0;border-radius:3px}
.mmt-v2-row.is-p1 .c-pos{background:#f5c542;color:#1c1403}
.mmt-v2-row.is-p2 .c-pos{background:#d6dde6;color:#111827}
.mmt-v2-row.is-p3 .c-pos{background:#c9844a;color:#1c1008}
.mmt-v2 .c-flash{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;border-radius:3px}
.mmt-v2 .c-flash.up{color:#4ade80}.mmt-v2 .c-flash.down{color:#f87171}
.mmt-v2 .c-pd{width:24px;display:inline-flex;align-items:center;justify-content:center;gap:1px;font-weight:700;font-size:10.5px;flex-shrink:0}
.mmt-v2 .up{color:#4ade80}.mmt-v2 .down{color:#f87171}.mmt-v2 .flat{color:rgba(255,255,255,.24)}
.mmt-v2 .c-num{width:22px;text-align:right;font-weight:800;flex-shrink:0}
.mmt-v2 .c-name{width:124px;min-width:0;overflow:hidden;white-space:nowrap;font-weight:600;font-size:11.5px;-webkit-mask-image:linear-gradient(90deg,#000 88%,transparent 100%);mask-image:linear-gradient(90deg,#000 88%,transparent 100%)}
.mmt-v2 .c-brand{width:22px;height:14px;padding:0;box-sizing:border-box;flex-shrink:0;overflow:visible;border-radius:2px;margin:0 6px 0 3px;display:inline-flex;align-items:center;justify-content:center;opacity:1;filter:none}
.mmt-v2 .c-brand.is-round{width:22px;height:14px}
.mmt-v2.logo-white{--mmt-logo-color:#f8fafc}
.mmt-v2.logo-black{--mmt-logo-color:#0f172a}
.mmt-v2.logo-black .c-brand{background:rgba(248,250,252,.88);border-radius:3px;padding:1px}
.mmt-v2.logo-white .c-brand{color:#f8fafc;--mmt-logo-color:#f8fafc}
.mmt-v2.logo-black .c-brand{color:#0f172a;--mmt-logo-color:#0f172a}
.mmt-v2.logo-white .c-brand svg,.mmt-v2.logo-black .c-brand svg,.mmt-v2.logo-original .c-brand svg,.mmt-v2.logo-color .c-brand svg,.mmt-v2 .c-brand svg{filter:none;opacity:1}
.mmt-v2.is-replay .mmt-v2-head{opacity:.86}
.mmt-v2.is-replay .mmt-v2-card{opacity:.94}
.mmt-v2 .mmt-v2-rbadge{display:inline-flex;align-items:center;padding:1px 5px;border-radius:999px;background:rgba(148,163,184,.22);color:#cbd5e1;font-size:8.5px;font-weight:800;letter-spacing:.04em}
.mmt-v2 .c-brand .mmt-brand-svg{display:inline-flex;align-items:center;justify-content:center;width:22px;height:14px;max-width:22px;max-height:14px}
.mmt-v2 .c-brand svg,.mmt-v2 .c-brand img{display:block;width:100%;height:100%;max-width:22px;max-height:14px;object-fit:contain}
.mmt-v2-logotgl{appearance:none;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#e2e8f0;border-radius:999px;padding:1px 5px;margin-left:1px;font:700 9px/1.15 ${V2_TXT_FONT};letter-spacing:.02em;cursor:pointer}
.mmt-v2-logotgl:hover{background:rgba(255,255,255,.16)}
.mmt-v2 .c-tag{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;min-width:42px;height:15px;padding:0 4px;border-radius:4px;font-size:8.5px;font-weight:800;letter-spacing:.02em;font-variant-numeric:tabular-nums}
.mmt-v2 .t-pit{background:rgba(245,158,11,.24);color:#fcd34d}.mmt-v2 .t-out{background:rgba(14,165,233,.24);color:#7dd3fc}
.mmt-v2 .t-bad{background:rgba(239,68,68,.28);color:#fca5a5}.mmt-v2 .t-dim{background:rgba(148,163,184,.20);color:#cbd5e1}
.mmt-v2 .c-licir{display:inline-flex;align-items:center;gap:4px;flex-shrink:0}
.mmt-v2 .c-lic{display:inline-flex;align-items:center;justify-content:center;height:16px;min-width:38px;padding:0 6px;border-radius:999px;font-size:10px;font-weight:800;font-variant-numeric:tabular-nums;color:#fff;background:#0153db;text-shadow:none;border:0;box-sizing:border-box}
.mmt-v2 .lic-A{background:#0153db;color:#fff}.mmt-v2 .lic-B{background:#00c702;color:#052e16}.mmt-v2 .lic-C{background:#feec04;color:#0f172a}
.mmt-v2 .lic-D{background:#fc8a27;color:#0f172a}.mmt-v2 .lic-R{background:#fc0706;color:#fff}.mmt-v2 .lic-P{background:#7c3aed;color:#fff}
.mmt-v2 .c-ir{display:inline-flex;align-items:center;gap:3px;height:16px;padding:0 5px;border-radius:4px;background:rgba(255,255,255,.08);font-size:10px;font-weight:800;font-variant-numeric:tabular-nums;color:#f8fafc;border:0;box-sizing:border-box}
.mmt-v2 .c-ir .d{display:inline-flex;align-items:center;gap:1px;color:#e2e8f0}
.mmt-v2 .c-ir .d.up svg{color:#4ade80}.mmt-v2 .c-ir .d.down svg{color:#f87171}
.mmt-v2-std .c-ir{min-width:72px;flex-shrink:0;justify-content:space-between;font-variant-numeric:tabular-nums}
.mmt-v2-rrow .c-ir{min-width:58px;flex-shrink:0;justify-content:space-between;font-variant-numeric:tabular-nums}
.mmt-v2 .c-gap,.mmt-v2 .c-int{width:36px;text-align:right;font-weight:700;flex-shrink:0;font-variant-numeric:tabular-nums}
.mmt-v2 .c-gap.lbl,.mmt-v2 .c-int.lbl{font-family:${V2_TXT_FONT};font-weight:800;font-size:9px;letter-spacing:.06em;color:#94a3b8}
.mmt-v2 .c-gap.lapdown{color:#7dd3fc}.mmt-v2 .c-gap.lapup{color:#fb923c}
.mmt-v2 .c-lap{width:48px;text-align:right;font-weight:600;padding-bottom:1px;border-bottom:2px solid transparent;flex-shrink:0}
.mmt-v2 .c-lap.sb{color:#f5d0fe;border-bottom-color:#c026d3;background:linear-gradient(0deg,rgba(192,38,211,.30),transparent 75%)}
.mmt-v2 .c-lap.pb{color:#dcfce7;border-bottom-color:#16a34a;background:linear-gradient(0deg,rgba(22,163,74,.26),transparent 75%)}
.mmt-v2 .c-rl{width:22px;text-align:right;font-weight:600;font-size:10.5px;flex-shrink:0}
.mmt-v2 .c-rl.g{color:#4ade80}.mmt-v2 .c-rl.a{color:#fbbf24}.mmt-v2 .c-rl.r{color:#f87171}.mmt-v2 .c-rl.p{color:#e879f9}.mmt-v2 .c-rl.x{color:rgba(255,255,255,.26)}
.mmt-v2-rel{width:328px;padding:6px 6px 5px;border-radius:7px;background:rgba(8,11,16,.95);border:1px solid rgba(255,255,255,.09);box-shadow:0 8px 18px rgba(0,0,0,.3);box-sizing:border-box}
.mmt-v2-rtop,.mmt-v2-rfoot{display:flex;align-items:center;justify-content:space-between;gap:4px;padding:0 2px;font-size:10.5px;font-weight:700;white-space:nowrap}
.mmt-v2-rtop{height:20px;margin-bottom:4px;padding-bottom:3px;border-bottom:1px solid rgba(255,255,255,.07)}
.mmt-v2-rfoot{height:18px;margin-top:4px;padding-top:3px;border-top:1px solid rgba(255,255,255,.07);color:#f8fafc}
.mmt-v2-rfoot .race{color:#fca5a5}
.mmt-v2-rrow{display:flex;align-items:center;gap:4px;height:22px;padding:0 5px;border-radius:4px;white-space:nowrap;overflow:hidden;border-left:2px solid transparent}
.mmt-v2-rrow.is-alt{background:rgba(255,255,255,.03)}
.mmt-v2-rrow.is-ahead{border-left-color:#38bdf8;background:rgba(56,189,248,.07)}
.mmt-v2-rrow.is-behind{border-left-color:#fb7185;background:rgba(251,113,133,.06)}
.mmt-v2-rrow.is-lapping{border-left-color:#fb923c;background:rgba(251,146,60,.10)}
.mmt-v2-rrow.is-lapped{border-left-color:#7dd3fc;background:rgba(125,211,252,.08)}
.mmt-v2-rrow.is-self{background:linear-gradient(90deg,rgba(16,185,129,.36),rgba(16,185,129,.12));box-shadow:inset 3px 0 0 #34d399,inset 0 0 0 1px rgba(52,211,153,.32);border-left-color:#34d399}
.mmt-v2-rrow.is-pit{opacity:.52}
.mmt-v2-rrow .r-pos{width:18px;text-align:right;font-weight:700;flex-shrink:0}
.mmt-v2-rrow .r-num{width:28px;text-align:right;font-weight:800;flex-shrink:0}
.mmt-v2-rrow .r-name{flex:1 1 0%;min-width:0;overflow:hidden;white-space:nowrap;font-weight:700;font-size:11.5px;-webkit-mask-image:linear-gradient(90deg,#000 88%,transparent 100%);mask-image:linear-gradient(90deg,#000 88%,transparent 100%)}
.mmt-v2-rrow .r-tags{display:inline-flex;gap:2px;flex-shrink:0}
.mmt-v2-rrow .c-lic{height:15px;min-width:34px;font-size:9.5px;padding:0 5px;border-radius:999px}
.mmt-v2-rrow .c-ir{height:15px;border-radius:4px;background:rgba(255,255,255,.08);color:#f8fafc;text-shadow:none;font-size:9.5px;padding:0 4px}
.mmt-v2-rrow .r-delta{width:40px;text-align:right;font-weight:800;flex-shrink:0;font-variant-numeric:tabular-nums}
.mmt-v2-empty{padding:9px 11px;border-radius:6px;background:rgba(15,19,26,.90);font-size:11px;color:rgba(255,255,255,.55);text-align:center}
`;

function ensureV2Styles(): void {
  if (typeof document === "undefined") return;
  if (document.getElementById(V2_STYLE_ID)) return;
  const el = document.createElement("style");
  el.id = V2_STYLE_ID;
  el.textContent = V2_CSS;
  (document.head || document.documentElement).appendChild(el);
}

const V2_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function v2Esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => V2_ESC[c] || c);
}

const V2_CHEVRON_UP = '<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 6.8L5 3.2l3.5 3.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const V2_CHEVRON_DOWN = '<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.2L5 6.8l3.5-3.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const V2_ARROW_UP = '<svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.2L10.8 6.4H7.6V10.8H4.4V6.4H1.2Z" fill="currentColor"/></svg>';
const V2_ARROW_DOWN = '<svg width="13" height="13" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 10.8L10.8 5.6H7.6V1.2H4.4V5.6H1.2Z" fill="currentColor"/></svg>';
const V2_ICON_TRACK = '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 12.5C5.5 9 4 6.5 6.5 4.5S11 3 11.5 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M1.5 12.5h11" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const V2_ICON_AIR = '<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><path d="M1.5 5h7.2a2 2 0 1 0-2-2M1.5 8.5h9.5a2 2 0 1 1-2 2M1.5 12h4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const V2_ICON_CAR = '<svg width="14" height="13" viewBox="0 0 16 14" aria-hidden="true"><path d="M3 9.5V7.2L4.6 3.6c.2-.5.7-.8 1.2-.8h4.4c.5 0 1 .3 1.2.8L13 7.2v2.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M2 9.5h12v2H2z" fill="currentColor"/><circle cx="4.6" cy="12.2" r="1.3" fill="currentColor"/><circle cx="11.4" cy="12.2" r="1.3" fill="currentColor"/></svg>';
const V2_ICON_CLOCK = '<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M7 3.8V7l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

function v2Clock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function v2DurationLabel(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.round((s % 3600) / 60);
    if (m === 0 || m === 60) return `${m === 60 ? h + 1 : h}h`;
    return `${h}h${String(m).padStart(2, "0")}`;
  }
  return `${Math.max(1, Math.round(s / 60))}m`;
}

/** Lap time as m:ss.t (tenths), e.g. 1:40.2 */
export function formatLapTenths(sec: number): string {
  if (!(sec > 0) || !Number.isFinite(sec)) return "--:--.-";
  const tenths = Math.round(sec * 10);
  const m = Math.floor(tenths / 600);
  const rest = (tenths % 600) / 10;
  return `${m}:${rest.toFixed(1).padStart(4, "0")}`;
}

export function formatIrCompact(ir: number): string {
  if (!(ir > 0)) return "—";
  return ir >= 1000 ? `${(ir / 1000).toFixed(1)}k` : String(Math.round(ir));
}

function v2IrValue(exact?: number, str?: string): number {
  if (typeof exact === "number" && exact > 0) return Math.round(exact);
  const raw = (str || "").trim().toLowerCase();
  const n = parseFloat(raw.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(raw.endsWith("k") ? n * 1000 : n);
}

/** License badge text: letter + safety rating with the given decimals (A3.45 / A3.4). */
export function formatLicenseBadge(lic: string | undefined, decimals: 1 | 2): { letter: string; text: string } {
  const raw = (lic || "").trim();
  const first = (raw.charAt(0) || "R").toUpperCase();
  const letter = ["A", "B", "C", "D", "R", "P"].includes(first) ? first : "R";
  const sr = parseFloat(raw.slice(1).trim());
  if (!Number.isFinite(sr)) return { letter, text: letter };
  const factor = Math.pow(10, decimals);
  return { letter, text: `${letter}${(Math.floor(sr * factor + 1e-6) / factor).toFixed(decimals)}` };
}

function v2LicIr(lic: string | undefined, decimals: 1 | 2, ir: number, irDelta: number | null, showLic: boolean, showIr: boolean, compactIr: boolean): string {
  const parts: string[] = [];
  if (showLic) {
    const b = formatLicenseBadge(lic, decimals);
    const licTitle = b.letter === "P" ? ' title="Licencia P · Demo/Esports"' : "";
    parts.push(`<span class="c-lic n lic-${b.letter}${showIr && ir > 0 ? "" : " solo"}"${licTitle}>${b.text}</span>`);
  }
  if (showIr && ir > 0) {
    let d = "";
    if (irDelta === null || !Number.isFinite(irDelta)) {
      d = `<span class="d" data-ir-mode="sim" data-shadow-ir-delta="0" title="Sesión no oficial / simulada">±0</span>`;
    } else {
      const v = Math.round(irDelta);
      d = `<span class="d" data-ir-mode="locked" data-shadow-ir-delta="${v}" title="iRating congelado en carrera">±0</span>`;
    }
    parts.push(`<span class="c-ir n"><span>${compactIr ? formatIrCompact(ir) : ir}</span>${d}</span>`);
  }
  return parts.length ? `<span class="c-licir">${parts.join("")}</span>` : "";
}

export interface V2SessionSummary {
  sessChar: "R" | "Q" | "P" | "T";
  sessLabel: string;
  isLoneQualify: boolean;
  lap: number;
  /** "6/≈35.80" (timed) or "6/35" (lap-limited) or "6" */
  lapText2: string;
  /** Same with one decimal: "6/≈35.8" */
  lapText1: string;
  /** "50:24/1h", "50:24" or "--:--" */
  timeText: string;
  trackTemp: string;
  airTemp: string;
}

export function summarizeSessionV2(state: IrsdkComputedState): V2SessionSummary {
  const sessLower = (state.session?.sessionType || "").toLowerCase();
  const sessChar: V2SessionSummary["sessChar"] = sessLower.includes("qual")
    ? "Q"
    : sessLower.includes("race")
      ? "R"
      : sessLower.includes("test") || sessLower.includes("offline")
        ? "T"
        : "P";
  const sessLabel = sessChar === "R" ? "Race" : sessChar === "Q" ? "Qualy" : sessChar === "T" ? "Test" : "Practice";
  const rawLap = state.frame.carIdxLap?.[state.camCarIdx] ?? 0;
  const leaderLap = state.leaderboard?.[0]?.lapsCompleted ?? 0;
  const lap = Math.max(0, rawLap > 0 ? rawLap : leaderLap);

  const remainLaps = state.frame.sessionLapsRemainEx;
  const rawRem = state.frame.sessionTimeRemain;
  const remSec = typeof rawRem === "number" && Number.isFinite(rawRem) && rawRem > 0 && rawRem < 86400 ? rawRem : 0;
  let lapText2 = String(lap);
  let lapText1 = String(lap);
  if (typeof remainLaps === "number" && Number.isFinite(remainLaps) && remainLaps > 0 && remainLaps < 5000) {
    const total = Math.round(lap + remainLaps);
    lapText2 = `${lap}/${total}`;
    lapText1 = lapText2;
  } else {
    const camEst = state.session?.driverInfo?.drivers?.[state.camCarIdx]?.carClassEstLapTime ?? 0;
    const estLap = camEst > 15 ? camEst : (state.session?.driverInfo?.driverCarEstLapTime ?? 0);
    if (remSec > 0 && estLap > 15) {
      const est = lap + remSec / estLap;
      if (est > lap && est < 2000) {
        lapText2 = `${lap}/≈${est.toFixed(2)}`;
        lapText1 = `${lap}/≈${est.toFixed(1)}`;
      }
    }
  }
  const elapsed = typeof state.frame.sessionTime === "number" && Number.isFinite(state.frame.sessionTime) && state.frame.sessionTime > 0 ? state.frame.sessionTime : 0;
  const timeText = remSec > 0
    ? elapsed > 0 ? `${v2Clock(remSec)}/${v2DurationLabel(elapsed + remSec)}` : v2Clock(remSec)
    : "--:--";
  const t = state.frame.trackTempC;
  const a = state.frame.airTempC;
  return {
    sessChar,
    sessLabel,
    isLoneQualify: sessLower.includes("lone"),
    lap,
    lapText2,
    lapText1,
    timeText,
    trackTemp: typeof t === "number" && t > -20 ? `${t.toFixed(0)}°C` : "--°C",
    airTemp: typeof a === "number" && a > -20 ? `${a.toFixed(0)}°C` : "--°C",
  };
}

const v2ClassAccent = (cls: string, fallback: string): string => {
  const u = (cls || "").toUpperCase();
  if (u.includes("GTP") || u.includes("LMDH") || u.includes("LMH") || u.includes("LMP1")) return "#facc15";
  if (u.includes("LMP2")) return "#38bdf8";
  if (u.includes("GT3")) return "#a855f7";
  if (u.includes("GT4")) return "#fb923c";
  if (u.includes("TCR") || u.includes("CUP")) return "#10b981";
  return fallback || "#22d3ee";
};

/** Short-lived memory of class positions to flash ▲/▼ when a car just moved (in-memory, max 64 cars). */
const v2PosMemory = new Map<number, { pos: number; dir: 1 | -1 | 0; at: number }>();
const V2_FLASH_MS = 6000;
function v2PositionFlash(carIdx: number, pos: number, now: number): 1 | -1 | 0 {
  if (v2PosMemory.size > 64) v2PosMemory.clear();
  const prev = v2PosMemory.get(carIdx);
  if (!prev) {
    v2PosMemory.set(carIdx, { pos, dir: 0, at: 0 });
    return 0;
  }
  if (prev.pos !== pos) {
    const dir: 1 | -1 = pos < prev.pos ? 1 : -1;
    v2PosMemory.set(carIdx, { pos, dir, at: now });
    return dir;
  }
  return prev.dir !== 0 && now - prev.at < V2_FLASH_MS ? prev.dir : 0;
}

/** Colour class for a recent lap compared to the driver's own best lap. */
export function recentLapTone(lap: number, ownBest: number, sessionBest: number): "p" | "g" | "a" | "r" | "x" {
  if (!(lap > 0)) return "x";
  if (sessionBest > 0 && Math.abs(lap - sessionBest) < 0.002) return "p";
  if (!(ownBest > 0)) return "a";
  const d = lap - ownBest;
  if (d < 0.5) return "g";
  if (d < 1.2) return "a";
  return "r";
}

/**
 * Renders the Relative Radar widget into target DOM container
 */
export function renderRelativeWidget(container: HTMLElement, state: IrsdkComputedState | null): void {
  ensureV2Styles();
  if (!state || !state.frame || !state.session || !state.relative || !Array.isArray(state.relative.entries) || state.relative.entries.length === 0) {
    setHtmlIfChanged(container, '<div class="mmt-v2 mmt-v2-empty" style="width:340px">Relative · esperando telemetría…</div>');
    return;
  }

  const { entries } = state.relative;
  const isStreamer = SmartLayoutManager.getInstance().isStreamerMode();
  const cols = ThemeEngine.getInstance().getColumnsConfig().relative;
  const irDeltas = estimateAllDriversIRatingDeltas(state);
  const sum = summarizeSessionV2(state);
  const isPractice = sum.sessChar === "P" || (state.session.sessionType || "").toLowerCase().includes("warmup");
  const posByCarIdx = new Map<number, number>();
  (state.leaderboard ?? []).forEach((entry) => posByCarIdx.set(entry.carIdx, entry.position));

  const selfIdx = entries.findIndex((e) => e.isActiveCam);
  const displayEntries = selfIdx >= 0 ? entries.slice(Math.max(0, selfIdx - 3), selfIdx + 4) : entries.slice(0, 7);

  const rowsHtml = displayEntries
    .map((e: RelativeEntry, rowIdx: number) => {
      const isSelf = e.isActiveCam;
      const lapDiff = !isSelf ? (e.lapDelta ?? 0) : 0;
      // Same lap: white · lapping us (lap ahead): red-orange · lapped (lap behind): blue · own car: amber/gold
      const tone = isSelf ? "#fbbf24" : lapDiff > 0 ? "#fb7185" : lapDiff < 0 ? "#38bdf8" : "#f8fafc";
      const classColor = v2ClassAccent(e.carClassShortName, e.carClassColor);
      const relPos = e.position && e.position > 0 ? e.position : (posByCarIdx.get(e.carIdx) ?? 0);
      const displayName = isStreamer ? (isSelf ? "Piloto (Tú)" : `Piloto #${e.carNumber}`) : (e.driverName || e.abbrevName);

      const flags = e.sessionFlags ?? 0;
      const tags: string[] = [];
      if ((flags & 0x00010000) !== 0) tags.push('<span class="c-tag t-bad" title="Bandera negra">BF</span>');
      if ((flags & 0x00080000) !== 0) tags.push('<span class="c-tag t-pit" title="Slow down">SD</span>');
      if (cols.pitStatus && e.onPitRoad) tags.push('<span class="c-tag t-pit">PIT</span>');

      const ir = v2IrValue(e.iRatingExact, e.iRatingStr);
      const irDelta = isPractice ? null : Math.round(irDeltas.get(e.carIdx) ?? 0);
      const licIr = cols.license ? v2LicIr(e.licString, 1, ir, irDelta, true, true, true) : "";
      const signedDelta = Number.isFinite(e.deltaSeconds) ? e.deltaSeconds : parseFloat(e.deltaStr) || 0;
      const deltaText = isSelf
        ? "0.0"
        : `${signedDelta > 0 ? "+" : signedDelta < 0 ? "−" : ""}${Math.abs(signedDelta).toFixed(1)}`;
      const deltaCell = cols.delta ? `<span class="r-delta n" style="color:${tone}">${deltaText}</span>` : "";
      const relState = isSelf
        ? " is-self"
        : lapDiff > 0
          ? " is-lapping"
          : lapDiff < 0
            ? " is-lapped"
            : e.isAhead || signedDelta < 0
              ? " is-ahead"
              : " is-behind";

      const rowCls = `mmt-v2-rrow${relState}${!isSelf && rowIdx % 2 === 1 ? " is-alt" : ""}${e.onPitRoad && !isSelf ? " is-pit" : ""}`;
      return `<div class="${rowCls}" data-car-idx="${e.carIdx}">
        <span class="r-pos n" style="color:${tone}">${relPos > 0 ? relPos : "–"}</span>
        ${cols.carNumber ? `<span class="r-num n" style="color:${classColor}">#${v2Esc(e.carNumber)}</span>` : ""}
        ${cols.driverName ? `<span class="r-name" style="color:${tone}">${v2Esc(displayName)}</span>` : `<span class="r-name"></span>`}
        ${tags.length ? `<span class="r-tags">${tags.join("")}</span>` : ""}
        ${licIr}
        ${deltaCell}
      </div>`;
    })
    .join("");

  const allDrv = Object.values(state.session.driverInfo?.drivers ?? {}).filter((d) => !d.isPaceCar && !d.isSpectator && d.iRating > 0);
  const sof = allDrv.length > 0 ? computeClassSof(allDrv.map((d) => d.iRating)) : 0;
  const incCur = Math.max(0, Math.round(state.frame.playerCarTeamIncidentCount ?? state.frame.playerCarMyIncidentCount ?? 0));
  const inc = resolveDynamicIncidentTier(incCur, Math.max(0, Math.round(state.session.weekendInfo?.incidentLimit ?? 0)));
  const incColor = inc.limit - inc.current <= 2 ? "#f87171" : inc.current >= inc.limit * 0.5 ? "#fbbf24" : "#f8fafc";
  const d = new Date();
  const clock = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

  const topHtml = `
    <div class="mmt-v2-rtop">
      <span class="mmt-v2-hi" title="Temperatura del aire">${V2_ICON_AIR}<span class="n">${sum.airTemp}</span></span>
      <span class="mmt-v2-hi" title="Temperatura de pista">${V2_ICON_TRACK}<span class="n">${sum.trackTemp}</span></span>
      ${sof > 0 ? `<span class="mmt-v2-hi" title="Strength of field"><b>SOF</b><span class="n">${formatIrCompact(sof)}</span></span>` : ""}
      <span class="mmt-v2-hi" title="Incidentes ${inc.current}/${inc.limit}" style="color:${incColor}"><b>✕</b><span class="n">${inc.current}/${inc.limit}</span></span>
      <span class="mmt-v2-hi" title="Hora local">${V2_ICON_CLOCK}<span class="n">${clock}</span></span>
    </div>
  `;
  const footHtml = `
    <div class="mmt-v2-rfoot">
      <span>${ot("rel.lap", "Vuelta")}: <span class="n">${sum.lapText1}</span></span>
      <span>${sum.sessLabel}: <span class="n race">${sum.timeText}</span></span>
    </div>
  `;

  const logoMode = getOverlayLogoMode();
  const replayCls = state.isReplayPlaying ? " is-replay" : "";
  setHtmlWithFlipAnimation(container, `<div class="mmt-v2 mmt-v2-rel logo-${logoMode}${replayCls}">${topHtml}${rowsHtml}${footHtml}</div>`);
}

export type CompactStandingsRow =
  | { kind: "entry"; entry: LeaderboardEntry; rankIdx: number }
  | { kind: "separator" };

/**
 * Compact Standings window: Top 3 fixed + subtle divider + ±3 around CamCarIdx (max 11 rows total).
 */
export function buildCompactStandingsWindow(leaderboard: LeaderboardEntry[]): CompactStandingsRow[] {
  if (!leaderboard || leaderboard.length === 0) return [];
  if (leaderboard.length <= 10) {
    return leaderboard.map((entry, rankIdx) => ({ kind: "entry", entry, rankIdx }));
  }

  const selfIdx = leaderboard.findIndex((e) => e.isActiveCam);
  if (selfIdx <= 6) {
    return leaderboard.slice(0, 10).map((entry, rankIdx) => ({ kind: "entry", entry, rankIdx }));
  }

  const rows: CompactStandingsRow[] = leaderboard
    .slice(0, 3)
    .map((entry, rankIdx) => ({ kind: "entry", entry, rankIdx }));

  const winStart = Math.max(3, selfIdx - 3);
  const winEnd = Math.min(leaderboard.length, selfIdx + 4);
  if (winStart > 3) {
    rows.push({ kind: "separator" });
  }
  for (let i = winStart; i < winEnd && rows.length < 11; i++) {
    rows.push({ kind: "entry", entry: leaderboard[i], rankIdx: i });
  }
  return rows;
}

export interface MulticlassStandingsBlock {
  classKey: string;
  className: string;
  color: string;
  isPlayerClass: boolean;
  totalActive: number;
  rows: CompactStandingsRow[];
  classBestLap: number;
}

const classSpeedOrder = (cls: string): number => {
  const u = cls.toUpperCase();
  if (u.includes("GTP") || u.includes("LMDH") || u.includes("HYP") || u.includes("LMH") || u.includes("963") || u.includes("499P")) return 1;
  if (u.includes("LMP2") || u.includes("P217")) return 2;
  if (u.includes("LMP3") || u.includes("P320")) return 3;
  if (u.includes("GTE")) return 4;
  if (u.includes("GT3") || u.includes("IMSA")) return 5;
  if (u.includes("GT4")) return 6;
  if (u.includes("TCR")) return 7;
  if (u.includes("MX")) return 8;
  return 9;
};

const resolveClassAccentColor = (cls: string, fallback: string): string => {
  const u = cls.toUpperCase();
  if (u.includes("GTP") || u.includes("LMDH") || u.includes("LMH")) return "#facc15";
  if (u.includes("LMP2")) return "#38bdf8";
  if (u.includes("GT3") || u.includes("IMSA")) return "#a855f7";
  return fallback || "#38bdf8";
};

/**
 * Multiclass Standings window:
 * - Other classes (e.g. GTP, LMP2): Top 3
 * - Player's class (e.g. GT3/IMSA): Top 10 + player ±1 if outside Top 10
 */
export function buildMulticlassStandingsGroups(leaderboard: LeaderboardEntry[]): MulticlassStandingsBlock[] {
  if (!leaderboard || leaderboard.length === 0) return [];
  const active = leaderboard.find((e) => e.isActiveCam);
  const activeKey = active ? (active.carClassShortName || "ALL").toUpperCase() : "";

  const grouped = new Map<string, { name: string; color: string; entries: LeaderboardEntry[] }>();
  for (const e of leaderboard) {
    const clsName = (e.carClassShortName || "ALL").toUpperCase();
    const g = grouped.get(clsName) ?? {
      name: clsName,
      color: resolveClassAccentColor(clsName, e.carClassColor),
      entries: [],
    };
    g.entries.push(e);
    grouped.set(clsName, g);
  }

  return Array.from(grouped.entries())
    .sort((a, b) => classSpeedOrder(a[1].name) - classSpeedOrder(b[1].name))
    .map(([classKey, g]) => {
      const isPlayerClass = !activeKey || classKey === activeKey;
      let classBestLap = 0;
      for (const e of g.entries) {
        if (e.bestLapTime > 0 && (classBestLap === 0 || e.bestLapTime < classBestLap)) {
          classBestLap = e.bestLapTime;
        }
      }
      const rows: CompactStandingsRow[] = [];
      if (!isPlayerClass) {
        const top3 = g.entries.slice(0, 3);
        top3.forEach((entry, rankIdx) => rows.push({ kind: "entry", entry, rankIdx }));
      } else {
        const selfIdx = g.entries.findIndex((e) => e.isActiveCam);
        if (selfIdx < 0 || g.entries.length <= 6) {
          g.entries.slice(0, 6).forEach((entry, rankIdx) => rows.push({ kind: "entry", entry, rankIdx }));
        } else {
          // Union of Top 3 (0,1,2) and ±2 around player (selfIdx-2 .. selfIdx+2)
          const winStart = Math.max(0, selfIdx - 2);
          const winEnd = Math.min(g.entries.length - 1, selfIdx + 2);
          const topEnd = Math.min(2, g.entries.length - 1);
          for (let i = 0; i <= topEnd; i++) {
            rows.push({ kind: "entry", entry: g.entries[i], rankIdx: i });
          }
          if (winStart > topEnd + 1) {
            rows.push({ kind: "separator" });
          }
          const bodyStart = Math.max(topEnd + 1, winStart);
          for (let i = bodyStart; i <= winEnd; i++) {
            rows.push({ kind: "entry", entry: g.entries[i], rankIdx: i });
          }
        }
      }
      return {
        classKey,
        className: g.name,
        color: g.color,
        isPlayerClass,
        totalActive: g.entries.length,
        rows,
        classBestLap,
      };
    });
}

/**
 * Zero-Bloat Standings (legacy helper kept compatible for tests; includes all classes)
 */
export function buildZeroBloatStandings(leaderboard: LeaderboardEntry[]): CompactStandingsRow[] {
  return buildMulticlassStandingsGroups(leaderboard).flatMap((b) => b.rows);
}

/**
 * Renders the Multiclass Standings widget into target DOM container
 */
export interface DynamicIncidentInfo {
  current: number;
  limit: number;
  baseLimit: number;
  escalated: boolean;
}

export function resolveDynamicIncidentTier(currentInc: number, sessionLimit: number): DynamicIncidentInfo {
  const current = Math.max(0, Math.round(currentInc || 0));
  const baseLimit = sessionLimit > 0 ? Math.round(sessionLimit) : 17;
  const ENDURANCE_TIERS = [17, 25, 33, 41, 50, 60, 75, 100];

  if (current < baseLimit) {
    return { current, limit: baseLimit, baseLimit, escalated: false };
  }

  for (const tier of ENDURANCE_TIERS) {
    if (tier > baseLimit && current < tier) {
      return { current, limit: tier, baseLimit, escalated: true };
    }
  }
  const stepped = Math.ceil((current + 1) / 10) * 10;
  return { current, limit: Math.max(baseLimit + 8, stepped), baseLimit, escalated: true };
}

function renderIncidentPill(state: IrsdkComputedState, compact = false): string {
  const cur = Math.max(
    0,
    Math.round(
      state.frame.playerCarTeamIncidentCount ??
      state.frame.playerCarMyIncidentCount ??
      0
    )
  );
  const rawLimit = Math.max(0, Math.round(state.session.weekendInfo?.incidentLimit ?? 0));
  const info = resolveDynamicIncidentTier(cur, rawLimit);
  const prefix = compact ? "×" : "INC";
  const label = `${prefix} ${info.current}/${info.limit}x`;
  const title = info.escalated
    ? `Incidentes escalados (${info.baseLimit}x → ${info.limit}x) · Actual: ${info.current}x`
    : `Incidentes de sesión: ${info.current} / ${info.limit}x`;

  let colorStyle = "color:#34d399;border-color:rgba(16,185,129,0.38);background:rgba(16,185,129,0.12);";
  if (info.limit - info.current <= 2) {
    colorStyle = "color:#f87171;border-color:rgba(239,68,68,0.58);background:rgba(239,68,68,0.18);";
  } else if (info.escalated || info.current >= info.limit * 0.5) {
    colorStyle = "color:#fbbf24;border-color:rgba(245,158,11,0.50);background:rgba(245,158,11,0.14);";
  }
  return `<span class="mmt-inc-pill" style="${colorStyle}" title="${title}">${label}</span>`;
}

export type OverlayLogoMode = "original" | "white" | "black";
const LOGO_MODE_KEY = "mmt.overlay.logoMode";

function normalizeLogoMode(raw: string | null | undefined): OverlayLogoMode {
  if (raw === "color" || raw === "original") return "original";
  if (raw === "black") return "black";
  return "white";
}

export function getOverlayLogoMode(): OverlayLogoMode {
  try {
    const stored = localStorage.getItem(LOGO_MODE_KEY);
    if (stored) return normalizeLogoMode(stored);
  } catch {
    // ignore storage errors
  }
  return "white";
}

export function setOverlayLogoMode(mode: OverlayLogoMode | "color"): void {
  const next = normalizeLogoMode(mode);
  try {
    localStorage.setItem(LOGO_MODE_KEY, next);
  } catch {
    // ignore storage errors
  }
  try {
    ThemeEngine.getInstance().setBrandLogoMode(next);
  } catch {
    // ignore theme sync errors outside DOM
  }
}

const v2PitEnteredAt = new Map<number, number>();

export function renderStandingsWidget(container: HTMLElement, state: IrsdkComputedState | null): void {
  ensureV2Styles();
  // Null guards: session transitions can briefly deliver a state without frame/session/leaderboard.
  if (!state || !state.frame || !state.session || !Array.isArray(state.leaderboard) || state.leaderboard.length === 0) {
    setHtmlIfChanged(container, '<div class="mmt-v2 mmt-v2-empty">Clasificación · esperando datos de sesión…</div>');
    return;
  }

  const { leaderboard } = state;
  const isStreamer = SmartLayoutManager.getInstance().isStreamerMode();
  const cols = ThemeEngine.getInstance().getColumnsConfig().leaderboard;
  const custCols = loadOverlayCustomCols();
  const sum = summarizeSessionV2(state);
  const isPractice = sum.sessChar === "P" || (state.session.sessionType || "").toLowerCase().includes("warmup");
  const isRaceSession = sum.sessChar === "R";
  const now = Date.now();

  const classBlocks = buildMulticlassStandingsGroups(leaderboard);
  const playerCarIdx = typeof state.playerCarIdx === "number" && state.playerCarIdx >= 0 ? state.playerCarIdx : (state.session.driverInfo?.driverCarIdx ?? -1);
  const overallBestLap = leaderboard.reduce((best, x) => (x.bestLapTime > 0 && (best === 0 || x.bestLapTime < best) ? x.bestLapTime : best), 0);
  const trackSurface = state.frame.carIdxTrackSurface ?? [];
  const irDeltas = estimateAllDriversIRatingDeltas(state);
  const classSofMap = new Map<string, { iRatings: number[]; registered: number }>();
  for (const d of Object.values(state.session.driverInfo?.drivers ?? {})) {
    if (d.isPaceCar || d.isSpectator) continue;
    const key = (d.carClassShortName || "ALL").toUpperCase();
    const cur = classSofMap.get(key) ?? { iRatings: [], registered: 0 };
    cur.registered += 1;
    if (d.iRating > 0) cur.iRatings.push(d.iRating);
    classSofMap.set(key, cur);
  }

  const isReplay = Boolean(state.isReplayPlaying);
  const logoMode = getOverlayLogoMode();
  // Reserve the position-change column for every class so GTP/LMP2/GT3 stay aligned.
  const hasAnyPosDelta = !isPractice && custCols.posDelta && classBlocks.some((group) =>
    group.rows.some((r) => r.kind === "entry" && (r.entry.posDelta ?? 0) !== 0),
  );
  const blocksHtml = classBlocks
    .map((group, blockIdx) => {
      const accent = v2ClassAccent(group.className, group.color);
      const sofData = classSofMap.get(group.classKey);
      const clsSof = sofData && sofData.iRatings.length > 0 ? computeClassSof(sofData.iRatings) : 0;
      const clsCars = Math.max(group.totalActive, sofData?.registered ?? 0);
      const logoGlyph = logoMode === "original" ? "●" : logoMode === "black" ? "◐" : "○";
      const logoBtn = blockIdx === 0
        ? `<button type="button" class="mmt-v2-logotgl" data-mmt-logo-toggle="1" title="Logos: Blanco / Original / Negro" aria-label="Cambiar modo de logos">${logoGlyph}</button>`
        : "";
      const replayBadge = blockIdx === 0 && isReplay
        ? '<span class="mmt-v2-rbadge" title="Modo Replay activo">REPLAY</span>'
        : "";
      const headHtml = `
        <div class="mmt-v2-head" style="--cls:${accent}">
          <span class="mmt-v2-sess s-${sum.sessChar}" title="${sum.sessLabel}">${sum.sessChar}</span>
          <span class="mmt-v2-clsname">${v2Esc(group.className)}</span>
          <span class="mmt-v2-hi n" title="Vuelta actual / estimadas">${sum.lapText2}</span>
          <span class="mmt-v2-hi n" title="Tiempo restante / total">${sum.timeText}</span>
          <span class="mmt-v2-hi" title="Temperatura del aire">${V2_ICON_AIR}<span class="n">${sum.airTemp}</span></span>
          <span class="mmt-v2-hi" title="Temperatura de pista">${V2_ICON_TRACK}<span class="n">${sum.trackTemp}</span></span>
          ${clsSof > 0 ? `<span class="mmt-v2-hi" title="Strength of field de la clase"><b>SOF</b><span class="n">${clsSof}</span></span>` : ""}
          <span class="mmt-v2-hi" title="Coches en la clase">${V2_ICON_CAR}<span class="n">${clsCars}</span></span>
          ${replayBadge}${logoBtn}
        </div>
      `;

      const hasAnyRecent = group.rows.some((r) => r.kind === "entry" && (r.entry.recentLaps ?? []).some((x) => x > 0));
      const hasAnyTag = custCols.pitBox && group.rows.some((r) => {
        if (r.kind !== "entry") return false;
        const p = r.entry.pitStatus || "";
        const dnf = isRaceSession && !p && trackSurface[r.entry.carIdx] === -1;
        return dnf || Boolean(p);
      });

      const renderEntryRow = (entry: LeaderboardEntry, rankIdx: number, clsIdx: number): string => {
        const e = entry;
        const clsPos = e.classPosition > 0 ? e.classPosition : rankIdx + 1;
        const isLeader = clsPos === 1;
        const isLocalName = !isStreamer && /alberto\s+trujillo/i.test(e.driverName || "");
        const isSelf = e.isActiveCam || (playerCarIdx >= 0 && e.carIdx === playerCarIdx) || isLocalName;
        const isDnf = isRaceSession && !e.pitStatus && trackSurface[e.carIdx] === -1;
        const lapDelta = !isSelf && !isPractice ? (e.lapDelta ?? 0) : 0;
        const useOwnCls = group.className === "ALL" && Boolean(e.carClassColor && /^#[0-9a-f]{6}$/i.test(e.carClassColor));
        const rowColor = useOwnCls ? e.carClassColor : accent;

        // Position (or a short ▲/▼ flash right after a position change)
        const flash = v2PositionFlash(e.carIdx, clsPos, now);
        const posCell = cols.position
          ? flash > 0
            ? `<span class="c-pos"><span class="c-flash up" title="Sube a P${clsPos}">${V2_ARROW_UP}</span></span>`
            : flash < 0
              ? `<span class="c-pos"><span class="c-flash down" title="Baja a P${clsPos}">${V2_ARROW_DOWN}</span></span>`
              : `<span class="c-pos n">${clsPos}</span>`
          : "";

        // Positions gained/lost since the start (aligned across class; collapsed when entire class is unchanged)
        const pd = isPractice ? 0 : (e.posDelta ?? 0);
        const startTag = e.posDeltaSource === "grid" ? "Grid" : "Qualy";
        const pdCell = !hasAnyPosDelta
          ? ""
          : pd > 0
            ? `<span class="c-pd n up" title="${startTag}: posiciones ganadas ${pd}">${V2_CHEVRON_UP}${pd}</span>`
            : pd < 0
              ? `<span class="c-pd n down" title="${startTag}: posiciones perdidas ${Math.abs(pd)}">${V2_CHEVRON_DOWN}${Math.abs(pd)}</span>`
              : `<span class="c-pd n" title="${startTag}"></span>`;
        const posSlot = `<span class="c-poslot${hasAnyPosDelta ? " has-pd" : ""}">${posCell}${pdCell}</span>`;

        const numCell = `<span class="c-num n">${v2Esc(e.carNumber)}</span>`;
        const displayName = isStreamer
          ? isSelf ? "Piloto (Tú)" : `Piloto #${e.carNumber}`
          : (e.driverName || e.abbrevName);
        const nameColor = isSelf ? "#ffffff" : lapDelta < 0 ? "#7dd3fc" : lapDelta > 0 ? "#fb923c" : "#f8fafc";
        const nameCell = cols.driverName
          ? `<span class="c-name" style="color:${nameColor}${isSelf ? ";font-weight:800" : ""}">${v2Esc(displayName)}</span>`
          : "";
        const brandCell = cols.brandIcon
          ? `<span class="c-brand">${getCarBrandSvg(e.carPath, 14, e.carScreenName)}</span>`
          : "";

        // Pit / state tag (compact, last column, with elapsed timer like Kapps: PIT 15 / PIT 1:21)
        let tag = "";
        const pitState = e.pitStatus || "";
        if (pitState === "PIT" || pitState === "TOW") {
          if (v2PitEnteredAt.size > 64) v2PitEnteredAt.clear();
          if (!v2PitEnteredAt.has(e.carIdx)) v2PitEnteredAt.set(e.carIdx, now);
        } else {
          v2PitEnteredAt.delete(e.carIdx);
        }
        const pitElapsedSec = v2PitEnteredAt.has(e.carIdx)
          ? Math.max(0, Math.floor((now - (v2PitEnteredAt.get(e.carIdx) as number)) / 1000))
          : 0;
        const pitTimeText = pitElapsedSec >= 60
          ? `${Math.floor(pitElapsedSec / 60)}:${String(pitElapsedSec % 60).padStart(2, "0")}`
          : String(pitElapsedSec);

        if (hasAnyTag) {
          if (isDnf) tag = '<span class="c-tag t-bad" title="Retirado">DNF</span>';
          else if (pitState === "PIT") tag = `<span class="c-tag t-pit" title="En boxes (${pitTimeText})">PIT ${pitTimeText}</span>`;
          else if (pitState === "OUT") tag = '<span class="c-tag t-out" title="Saliendo de boxes">OUT</span>';
          else if (pitState === "TOW") tag = `<span class="c-tag t-pit" title="Remolque a boxes (${pitTimeText})">TOW ${pitTimeText}</span>`;
          else if (pitState === "DQ" || pitState === "PEN" || pitState === "BF") tag = `<span class="c-tag t-bad">${pitState}</span>`;
          else if (pitState === "REP" || pitState === "OFF") tag = `<span class="c-tag t-dim">${pitState}</span>`;
          else tag = '<span class="c-tag"></span>';
        }

        const ir = v2IrValue(e.iRatingExact, e.iRatingStr);
        const irDelta = isPractice ? null : Math.round(irDeltas.get(e.carIdx) ?? 0);
        const licIrCell = v2LicIr(e.licString, 2, ir, irDelta, true, cols.iRating !== false, false);

        // GAP / INT (leader shows the column labels, like a header)
        const lapsBehind = /l/i.test(e.gapStr || "");
        let gapText = !lapsBehind && Number.isFinite(e.gapSeconds) && e.gapSeconds > 0 ? e.gapSeconds.toFixed(1) : (e.gapStr || "");
        let intText = !/l/i.test(e.intervalStr || "") && Number.isFinite(e.intervalSeconds) && e.intervalSeconds > 0 ? e.intervalSeconds.toFixed(1) : (e.intervalStr || "");
        if (!isRaceSession && !isLeader) {
          const leaderBest = group.rows.find((r) => r.kind === "entry")?.kind === "entry"
            ? (group.rows.find((r) => r.kind === "entry") as { kind: "entry"; entry: LeaderboardEntry }).entry.bestLapTime
            : 0;
          const prev = clsIdx > 0 && group.rows[clsIdx - 1]?.kind === "entry"
            ? (group.rows[clsIdx - 1] as { kind: "entry"; entry: LeaderboardEntry }).entry.bestLapTime
            : 0;
          gapText = leaderBest > 0 && e.bestLapTime > 0 ? (e.bestLapTime - leaderBest).toFixed(1) : "";
          intText = prev > 0 && e.bestLapTime > 0 ? (e.bestLapTime - prev).toFixed(1) : "";
        }
        gapText = gapText.replace(/^\+/, "").replace(/s$/, "");
        intText = intText.replace(/^\+/, "").replace(/s$/, "");
        const gapCls = lapDelta < 0 ? " lapdown" : lapDelta > 0 ? " lapup" : "";
        const gapCells = custCols.gapInt
          ? isLeader
            ? '<span class="c-gap lbl">GAP</span><span class="c-int lbl">INT</span>'
            : `<span class="c-gap n${gapCls}">${v2Esc(gapText)}</span><span class="c-int n">${v2Esc(intText)}</span>`
          : "";

        // Last (race) or best (qualy/practice) lap — purple = session record, green = personal best
        const lapSec = isRaceSession
          ? (e.lastLapTime > 0 ? e.lastLapTime : e.bestLapTime)
          : (e.bestLapTime > 0 ? e.bestLapTime : e.lastLapTime);
        const isSessionBest = overallBestLap > 0 && lapSec > 0 && Math.abs(lapSec - overallBestLap) < 0.002;
        const isPersonalBest = !isSessionBest && e.bestLapTime > 0 && lapSec > 0 && Math.abs(lapSec - e.bestLapTime) < 0.002 && isRaceSession;
        const lapCell = `<span class="c-lap n${isSessionBest ? " sb" : isPersonalBest ? " pb" : ""}"${isSessionBest ? ' title="Récord de la sesión"' : isPersonalBest ? ' title="Mejor vuelta personal"' : ""}>${formatLapTenths(lapSec)}</span>`;

        // Three most recent laps, coloured against the driver's own best (aligned across class)
        const validRecent = (e.recentLaps ?? []).filter((x) => x > 0).slice(-3);
        const recentCells = hasAnyRecent
          ? [0, 1, 2]
              .map((idx) => {
                const lap = validRecent[idx];
                if (!lap) return '<span class="c-rl n"></span>';
                const tone = recentLapTone(lap, e.bestLapTime, overallBestLap);
                const txt = Math.max(0, lap - (e.bestLapTime > 0 ? e.bestLapTime : lap)).toFixed(1);
                return `<span class="c-rl n ${tone}" title="${formatLapTenths(lap)}">${txt}</span>`;
              })
              .join("")
          : "";

        const podium = clsPos === 1 ? " is-p1" : clsPos === 2 ? " is-p2" : clsPos === 3 ? " is-p3" : "";
        const rowCls = `mmt-v2-row${isSelf ? " is-self" : ""}${isDnf ? " is-dnf" : ""}${useOwnCls ? " has-own-cls" : ""}${podium}`;
        return `<div class="${rowCls}" data-car-idx="${e.carIdx}" style="--cls:${rowColor}">${posSlot}${numCell}${nameCell}${brandCell}${licIrCell}${gapCells}${lapCell}${recentCells}${tag}</div>`;
      };

      // Split rows on separator so Top-3 and mid-pack window render as crisp rounded cards (Kapps style)
      const segments: string[][] = [[]];
      group.rows.forEach((row, clsIdx) => {
        if (row.kind === "separator") {
          if (segments[segments.length - 1].length > 0) segments.push([]);
          return;
        }
        segments[segments.length - 1].push(renderEntryRow(row.entry, row.rankIdx, clsIdx));
      });
      const cardsHtml = segments
        .filter((seg) => seg.length > 0)
        .map((seg) => `<div class="mmt-v2-card" style="--cls:${accent}">${seg.join("")}</div>`)
        .join("");

      return `<div class="mmt-v2-block" data-class="${v2Esc(group.classKey)}">${headHtml}${cardsHtml}</div>`;
    })
    .join("");

  const replayCls = isReplay ? " is-replay" : "";
  setHtmlWithFlipAnimation(container, `<div class="mmt-v2 mmt-v2-std logo-${logoMode}${replayCls}">${blocksHtml}</div>`);
  const tgl = container.querySelector<HTMLButtonElement>("[data-mmt-logo-toggle]");
  if (tgl && !tgl.dataset.bound) {
    tgl.dataset.bound = "1";
    tgl.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const cur = getOverlayLogoMode();
      const next: OverlayLogoMode = cur === "white" ? "original" : cur === "original" ? "black" : "white";
      setOverlayLogoMode(next);
      const scope = container.ownerDocument || document;
      scope.querySelectorAll<HTMLElement>(".mmt-v2-std, .mmt-v2-rel").forEach((root) => {
        root.classList.remove("logo-color", "logo-original", "logo-white", "logo-black");
        root.classList.add(`logo-${next}`);
      });
      tgl.textContent = next === "original" ? "●" : next === "black" ? "◐" : "○";
    });
  }
}

/**
 * Renders the Fuel Computer widget into target DOM container
 */
export function renderFuelWidget(container: HTMLElement, state: IrsdkComputedState | null): void {
  if (!state) {
    container.innerHTML = "";
    return;
  }

  const fuel = state.fuel;
  const remL = Math.max(0, fuel.fuelRemainingL || 0);
  const avgBurn = Math.max(0, fuel.avgBurnPerLap || 0);
  const lastBurn = Math.max(0, (fuel as any).lastLapBurnL || avgBurn * 1.01);
  const maxBurn = Math.max(avgBurn, lastBurn * 1.03);
  const stintLaps = fuel.stintLapsRemaining ?? (avgBurn > 0 ? remL / avgBurn : 0);
  const validRemainLaps =
    typeof state.frame.sessionLapsRemainEx === "number" &&
    Number.isFinite(state.frame.sessionLapsRemainEx) &&
    state.frame.sessionLapsRemainEx > 0 &&
    state.frame.sessionLapsRemainEx < 5000
      ? state.frame.sessionLapsRemainEx
      : 0;
  const raceLapsRem = Math.max(0, validRemainLaps > 0 ? validRemainLaps : stintLaps);
  const curLap = Math.max(0, state.frame.carIdxLap?.[state.camCarIdx] ?? 0);
  const totalLaps = validRemainLaps > 0 ? Math.round(curLap + validRemainLaps) : 0;

  const tankPct = Math.max(0, Math.min(100, Math.round((remL / Math.max(remL, 60)) * 100)));
  const toFinishL = avgBurn > 0 && raceLapsRem > 0 ? avgBurn * raceLapsRem : 0;

  const calcRow = (label: string, burn: number) => {
    const rLaps = burn > 0 ? remL / burn : 0;
    const need = burn > 0 && raceLapsRem > 0 ? Math.max(0, burn * raceLapsRem - remL) : 0;
    const endL = burn > 0 && raceLapsRem > 0 ? remL - burn * raceLapsRem : 0;
    const endColor = endL >= 0 ? "#10b981" : "#ef4444";
    return `
      <div class="grid grid-cols-[minmax(4.8rem,1.35fr)_repeat(4,minmax(0,1fr))] text-[10px] py-0.5 tabular-nums">
        <span class="text-white/50 font-bold whitespace-nowrap">${label}</span>
        <span class="text-right text-white/90">${burn > 0 ? burn.toFixed(2) : "--"}</span>
        <span class="text-right text-white/80">${rLaps > 0 ? rLaps.toFixed(2) : "--"}</span>
        <span class="text-right text-amber-300 font-bold">${need > 0 ? need.toFixed(2) : "0.00"}</span>
        <span class="text-right font-bold" style="color:${endColor}">${endL >= 0 ? "+" : ""}${endL.toFixed(2)}</span>
      </div>
    `;
  };

  const barColor = stintLaps <= 2 ? "#ef4444" : stintLaps <= 5 ? "#f59e0b" : "#10b981";
  const wearArr = Array.isArray(state.frame.tireWearPct) ? state.frame.tireWearPct.filter((n) => typeof n === "number" && n > 0) : [];
  const minWear = wearArr.length > 0 ? Math.min(...wearArr) : null;
  const wetness = typeof state.frame.trackWetness === "number" ? state.frame.trackWetness : null;
  if (wetness !== null && lastFuelWetness !== null && Math.abs(wetness - lastFuelWetness) >= 1) {
    pendingTireConfirmLaps = 0;
  } else if (wetness !== null && lastFuelLap !== curLap && curLap > lastFuelLap) {
    pendingTireConfirmLaps += 1;
  }
  lastFuelWetness = wetness;
  lastFuelLap = curLap;
  const tightMode = typeof localStorage !== "undefined" && localStorage.getItem("mmt-fuel-tight-mode") === "1";
  const strat = evaluateRaceStrategy({
    currentCompound: "dry",
    trackWetness: wetness,
    precipTrend: 0,
    lapsRemaining: raceLapsRem,
    currentFuelLiters: remL,
    burnPerLap: avgBurn,
    lapsInStint: curLap,
    tireWearPct: minWear,
    pendingConfirmLaps: pendingTireConfirmLaps,
    confirmLapsRequired: 2,
    tightMode,
    safetyMarginL: fuel.safetyMarginL,
    baseNoDraftBurnPerLap: maxBurn > avgBurn + 0.01 ? maxBurn : null,
    draftLossReserveLaps: 1,
    caution: ((state.frame.sessionFlags ?? 0) & 0x00004000) !== 0,
    rivals: (state.relative?.entries ?? [])
      .filter((e) => !e.isActiveCam)
      .map((e) => ({ gapSec: e.deltaSeconds, pitted: Boolean(e.onPitRoad) })),
  });
  const marginL = strat.fuel.fuelDeltaLiters;
  const spareColor = marginL <= 0 ? "#10b981" : "#ef4444";
  const stratColor = strat.action.startsWith("BOX") ? "#f59e0b" : strat.action === "SAVE_FUEL" ? "#38bdf8" : "#10b981";
  const stratRow = state.isReplayPlaying
    ? ""
    : `<div class="flex items-center justify-between gap-1 px-1.5 py-0.5 border-t border-white/10 text-[9px] tabular-nums" style="background:rgba(12,16,24,0.92);">
        <span class="px-1 py-[1px] rounded font-extrabold tracking-wide shrink-0" style="background:${stratColor}26;color:${stratColor}">${v2Esc(localizeStrategyBadge(strat.badge))}</span>
        <span class="text-white/75 leading-tight">${v2Esc(localizeStrategySummary(strat.summary))}</span>
      </div>`;

  setHtmlIfChanged(container, `
    <div class="mmt-fuel font-mono tabular-nums select-none text-white" style="background:rgba(8,11,16,0.96);border:1px solid rgba(255,255,255,0.10);border-radius:6px;overflow:hidden;box-shadow:0 8px 18px rgba(0,0,0,.28);">
      <div class="flex items-center justify-between px-2 py-1 border-b border-white/10 text-[10px] tabular-nums" style="background:linear-gradient(90deg,rgba(16,185,129,.16),rgba(8,11,16,.2));">
        <span class="font-bold tracking-wide text-white/80">${totalLaps > 0 ? `L${curLap} / ${totalLaps}` : ot("fuel.title", "COMBUSTIBLE")}</span>
        <span class="font-extrabold text-white">${remL > 0 ? `${remL.toFixed(2)} L` : "-- L"}</span>
        <span class="font-bold" style="color:${barColor}">${stintLaps > 0 ? `${stintLaps.toFixed(1)} ${ot("fuel.laps_word", "vueltas")}` : "--"}</span>
      </div>
      <div class="h-[4px] w-full bg-white/10"><div style="width:${tankPct}%;height:100%;background:${barColor};transition:width .25s;"></div></div>
      <div class="px-2 py-1.5 flex items-end justify-between border-b border-white/10 tabular-nums">
        <div>
          <span class="block text-[8px] uppercase tracking-wider text-white/45">${ot("fuel.laps_left", "Vueltas restantes")}</span>
          <strong class="text-[16px] font-black leading-none" style="color:${barColor}">${stintLaps > 0 ? stintLaps.toFixed(1) : "--"}</strong>
        </div>
        <div class="text-center">
          <span class="block text-[8px] uppercase tracking-wider text-white/45">${ot("fuel.per_lap", "Por vuelta")}</span>
          <strong class="text-[12px] font-extrabold text-white">${avgBurn > 0 ? `${avgBurn.toFixed(2)} L` : "--"}</strong>
        </div>
        <div class="text-right">
          <span class="block text-[8px] uppercase tracking-wider text-white/45">${ot("fuel.to_finish", "Para terminar")}</span>
          <strong class="text-[12px] font-extrabold text-white">${toFinishL > 0 ? `${toFinishL.toFixed(2)} L` : "--"}</strong>
        </div>
      </div>
      <div class="px-1.5 py-0.5">
        <div class="grid grid-cols-5 text-[8.5px] uppercase tracking-wider text-white/40 pb-0.5 border-b border-white/5">
          <span>${ot("fuel.usage", "Uso")}</span><span class="text-right">${ot("fuel.per_lap_short", "/vuelta")}</span><span class="text-right">${ot("fuel.rem", "Rest.")}</span><span class="text-right">${ot("fuel.refuel", "Repostar")}</span><span class="text-right">${ot("fuel.at_end", "Al final")}</span>
        </div>
        ${calcRow(ot("fuel.last", "Última"), lastBurn)}
        ${calcRow(ot("fuel.five_lap", "5 vueltas"), avgBurn)}
        ${calcRow(ot("fuel.max", "Máx"), maxBurn)}
      </div>
      <div class="flex items-center justify-between px-1.5 py-0.5 border-t border-white/10 text-[10px] tabular-nums" style="background:rgba(15,20,28,0.85);">
        <span class="text-white/55">${ot("fuel.margin", "MARGEN")}</span>
        <strong style="color:${spareColor}">${localizeStrategyBadge(strat.fuel.fuelBadge)}${strat.fuel.draftLossReserveL > 0 ? ` · ${ot("fuel.draft", "rebufo")} +${strat.fuel.draftLossReserveL.toFixed(2)} L` : ""}</strong>
      </div>
      ${stratRow}
    </div>
  `);
}

let pendingTireConfirmLaps = 0;
let lastFuelLap = -1;
let lastFuelWetness: number | null = null;

const trackTempHistory: Array<{ t: number; temp: number }> = [];

/**
 * Renders the compact 360x24 Track Conditions, Flags, Temp Trend & Wetness bar
 */
export function renderTrackConditionsWidget(container: HTMLElement, state: IrsdkComputedState | null): void {
  if (!state) {
    setHtmlIfChanged(container, "");
    return;
  }

  const frame = state.frame;
  const flags = frame.sessionFlags ?? 0;
  const now = Date.now();
  const temp = typeof frame.trackTempC === "number" && frame.trackTempC > 0 ? frame.trackTempC : 0;

  if (temp > 0) {
    if (trackTempHistory.length === 0 || now - trackTempHistory[trackTempHistory.length - 1].t >= 10_000) {
      trackTempHistory.push({ t: now, temp });
    }
    const cutoff = now - 5 * 60 * 1000;
    while (trackTempHistory.length > 1 && trackTempHistory[0].t < cutoff) {
      trackTempHistory.shift();
    }
  }

  const baseTemp = trackTempHistory.length > 0 ? trackTempHistory[0].temp : temp;
  const tempDelta = temp > 0 && baseTemp > 0 ? temp - baseTemp : 0;
  const trendStr = Math.abs(tempDelta) >= 0.1
    ? ` <span class="${tempDelta < 0 ? "text-sky-400" : "text-amber-400"}">${tempDelta < 0 ? "▼" : "▲"} ${tempDelta > 0 ? "+" : ""}${tempDelta.toFixed(1)}°C</span>`
    : "";

  const wetMap: Record<number, { label: string; cls: string }> = {
    0: { label: ot("wet.dry", "Seco"), cls: "text-white/70" },
    1: { label: ot("wet.dry", "Seco"), cls: "text-white/70" },
    2: { label: ot("wet.mostly_dry", "Casi seco"), cls: "text-sky-200" },
    3: { label: ot("wet.damp", "Húmedo"), cls: "text-sky-300 font-bold" },
    4: { label: ot("wet.wet", "Mojado"), cls: "text-sky-400 font-black" },
    5: { label: ot("wet.very_wet", "Muy mojado"), cls: "text-blue-400 font-black" },
  };
  const wet = wetMap[frame.trackWetness ?? 1] ?? { label: "Dry", cls: "text-white/70" };

  let flagHtml = `<span class="text-emerald-400 font-bold">${ot("flag.green", "VERDE")}</span>`;
  if (flags & 0x00020000) flagHtml = `<span class="px-1.5 rounded-[2px] bg-rose-600 text-white font-black">${ot("flag.dq", "DESC.")}</span>`;
  else if (flags & 0x00200000) flagHtml = `<span class="px-1.5 rounded-[2px] bg-orange-600 text-white font-black">${ot("flag.meat", "CARNE")}</span>`;
  else if (flags & 0x00010000) flagHtml = `<span class="px-1.5 rounded-[2px] bg-black border border-rose-500 text-rose-400 font-black">${ot("flag.black", "NEGRA")}</span>`;
  else if (flags & 0x00080000) flagHtml = `<span class="px-1.5 rounded-[2px] bg-amber-500 text-black font-black">${ot("flag.slow", "LENTO")}</span>`;
  else if ((flags & 0x00004100) !== 0) flagHtml = `<span class="px-1.5 rounded-[2px] bg-yellow-500 text-black font-black">${ot("flag.caution", "PRECAUCIÓN")}</span>`;
  else if (flags & 0x00000008) flagHtml = `<span class="px-1.5 rounded-[2px] bg-yellow-400 text-black font-black">${ot("flag.yellow", "AMARILLA")}</span>`;
  else if (flags & 0x00000020) flagHtml = `<span class="px-1.5 rounded-[2px] bg-blue-600 text-white font-black">${ot("flag.blue", "AZUL")}</span>`;
  else if (flags & 0x00000002) flagHtml = `<span class="px-1.5 rounded-[2px] bg-white text-black font-black">ÚLTIMA VUELTA</span>`;
  else if (flags & 0x00000001) flagHtml = `<span class="px-1.5 rounded-[2px] bg-white text-black font-black">CUADROS</span>`;

  const tempHtml = temp > 0 ? `<span>🌡 ${temp.toFixed(1)}°C${trendStr}</span>` : `<span>🌡 --°C</span>`;
  const wetness = frame.trackWetness ?? 1;
  const playerCompound = frame.carIdxTireCompound?.[state.camCarIdx];
  const optPill =
    wetness >= 4
      ? `<span class="px-1.5 py-0.5 rounded-[2px] bg-[#0ea5e9] text-white font-black text-[9.5px] tracking-wider">${playerCompound === 0 ? "⚠ WET" : "WET"}</span>`
      : wetness === 3
        ? `<span class="px-1.5 py-0.5 rounded-[2px] bg-[#f59e0b] text-black font-black text-[9.5px] tracking-wider animate-pulse">CROSSOVER</span>`
        : "";

  setHtmlIfChanged(container, `
    <div class="h-[26px] rounded-[2px] border border-white/10 text-white font-mono text-[13px] font-semibold tabular-nums flex items-center whitespace-nowrap select-none" style="width: max-content; padding: 3px 10px; gap: 10px; background: rgba(8, 10, 14, 0.88);">
      ${flagHtml}
      ${tempHtml}
      <span class="${wet.cls}">💧 ${wet.label}</span>
      ${optPill}
      ${renderIncidentPill(state)}
    </div>
  `);
}

/**
 * Renders the hardware-accelerated GPU Pedals & Steering widget
 */
let gpuPedalsEnabled = true;

/** Pedales & Marcha off → no draw at all (no canvas work, no layout) until re-enabled. */
export function setGpuPedalsEnabled(enabled: boolean): void {
  if (enabled === gpuPedalsEnabled) return;
  gpuPedalsEnabled = enabled;
  // Off: cancel the engine's own rAF/timer loops right now. On: just allow render() again.
  if (enabled) gpuPedalsEngine.resume();
  else gpuPedalsEngine.stop();
}

export function isGpuPedalsEnabled(): boolean {
  return gpuPedalsEnabled;
}

export function renderGpuPedalsWidget(container: HTMLElement, sample: PedalsSample): void {
  if (!gpuPedalsEnabled) return;
  if (typeof document !== "undefined" && document.hidden) return;
  if (container.offsetParent === null) return;
  gpuPedalsEngine.render(container, sample);
}

/**
 * Renders the 360° Proximity Radar & Spotter widget
 */
export function renderRadarWidget(container: HTMLElement, state: RadarInputState): void {
  radar360Engine.render(container, state);
}

/**
 * Renders the Pitbox Helper & Speed Limiter widget
 */
export function renderPitboxWidget(container: HTMLElement, state: PitboxInputState): void {
  pitboxEngine.render(container, state);
}

/**
 * Renders the DigiFlag LED flag matrix widget
 */
export function renderDigiFlagWidget(container: HTMLElement, sessionFlags: number): void {
  digiFlagEngine.render(container, sessionFlags);
}

/**
 * Renders the compact 260x68 Tire IMO, Wear & ABS/TC Electronics monitor (Prompt 104)
 */
export function renderTireStatusWidget(container: HTMLElement, state: IrsdkComputedState | null): void {
  if (!state) {
    setHtmlIfChanged(container, "");
    return;
  }

  const frame = state.frame;
  const isOtherCar = state.camCarIdx !== state.playerCarIdx || Boolean(state.isReplayPlaying);
  if (isOtherCar) {
    const camEntry = state.leaderboard.find((e) => e.carIdx === state.camCarIdx);
    const stintLaps = camEntry?.lapsSincePit ?? camEntry?.lapsCompleted ?? 0;
    const pits = camEntry?.pitCount ?? 0;
    setHtmlIfChanged(container, `
      <div class="w-[260px] h-[68px] p-2 rounded-[2px] border border-white/10 text-white font-mono tabular-nums flex flex-col justify-between select-none" style="background: rgba(8, 10, 14, 0.88);">
        <div class="flex items-center justify-between text-[10px]">
          <span class="text-white/70 font-bold">NEUMÁTICOS</span>
          <span class="text-sky-300 font-bold">Stint: L${stintLaps} · Pits: ${pits}</span>
        </div>
        <div class="flex items-center justify-between text-[9.5px] text-white/60">
          <span>#${camEntry?.carNumber || "--"} ${camEntry?.abbrevName || ""}</span>
          <span class="px-1.5 py-0.5 rounded bg-white/10 text-white/75">Telemetría privada de rival</span>
        </div>
      </div>
    `);
    return;
  }
  const temps = frame.tireTempsC && frame.tireTempsC.length === 12
    ? frame.tireTempsC
    : null;
  const wear = frame.tireWearPct && frame.tireWearPct.length === 4
    ? frame.tireWearPct
    : null;

  const tempColor = (c: number): string => {
    if (c < 65) return "#38bdf8";
    if (c <= 92) return "#10b981";
    if (c <= 100) return "#f59e0b";
    return "#ef4444";
  };

  const renderCorner = (label: string, tIdx: number, wIdx: number) => {
    if (!temps || !wear) {
      return `
      <div class="flex items-center justify-between gap-1 px-1 py-0.5 rounded-[2px] bg-white/[0.04] border border-white/10">
        <span class="text-[8px] font-bold text-white/60 w-4">${label}</span>
        <span class="text-[9px] font-bold text-white/40 tabular-nums">—</span>
      </div>`;
    }
    const i = temps[tIdx] ?? 0;
    const m = temps[tIdx + 1] ?? 0;
    const o = temps[tIdx + 2] ?? 0;
    const w = Math.round(wear[wIdx] ?? 100);
    return `
      <div class="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-[2px] bg-white/[0.04] border border-white/10">
        <span class="text-[8.5px] font-bold text-white/60 w-4">${label}</span>
        <div class="flex items-center gap-0.5">
          <span class="w-3 h-2.5 rounded-[1px] text-[7.5px] font-bold text-black flex items-center justify-center" style="background:${tempColor(i)}">${Math.round(i)}</span>
          <span class="w-3 h-2.5 rounded-[1px] text-[7.5px] font-bold text-black flex items-center justify-center" style="background:${tempColor(m)}">${Math.round(m)}</span>
          <span class="w-3 h-2.5 rounded-[1px] text-[7.5px] font-bold text-black flex items-center justify-center" style="background:${tempColor(o)}">${Math.round(o)}</span>
        </div>
        <span class="text-[8.5px] font-bold ${w > 60 ? "text-emerald-400" : w > 30 ? "text-amber-400" : "text-rose-400"}">${w}%</span>
      </div>
    `;
  };

  const absOn = Boolean(frame.brakeAbsActive);
  const tcOn = ((frame.engineWarnings ?? 0) & 0x10) !== 0 || ((frame.engineWarnings ?? 0) & 0x04) !== 0;

  setHtmlIfChanged(container, `
    <div class="w-[260px] h-[68px] p-1 rounded-[2px] border border-white/10 text-white font-mono tabular-nums flex items-center gap-1.5 select-none" style="background: rgba(8, 10, 14, 0.88);">
      <div class="flex-1 grid grid-cols-2 gap-1">
        ${renderCorner("FL", 0, 0)}
        ${renderCorner("FR", 3, 1)}
        ${renderCorner("RL", 6, 2)}
        ${renderCorner("RR", 9, 3)}
      </div>
      <div class="w-7 flex flex-col gap-1 shrink-0">
        <span class="h-6 rounded-[2px] flex items-center justify-center text-[8.5px] font-black ${absOn ? "bg-amber-400 text-black animate-pulse" : "bg-white/5 text-white/30"}">ABS</span>
        <span class="h-6 rounded-[2px] flex items-center justify-center text-[8.5px] font-black ${tcOn ? "bg-sky-400 text-black animate-pulse" : "bg-white/5 text-white/30"}">TC</span>
      </div>
    </div>
  `);
}

/**
 * Unified CarTelemetryDock (340x118px): Large Fuel Computer + 2x2 4-Tire IMO & Wear Monitor (Prompt 151)
 */
export function renderCarTelemetryDock(container: HTMLElement, state: IrsdkComputedState | null): void {
  if (!state) {
    setHtmlIfChanged(container, `<div class="text-xs text-white/50 text-center py-8">Esperando telemetría de coche...</div>`);
    return;
  }

  const frame = state.frame;
  const isRemoteCam = state.camCarIdx !== frame.playerCarIdx || Boolean(state.isReplayPlaying);
  if (isRemoteCam) {
    const drv = state.activeDriver;
    const camEntry = state.leaderboard.find((e) => e.carIdx === state.camCarIdx);
    const stintLaps = camEntry?.lapsSincePit ?? camEntry?.lapsCompleted ?? 0;
    const pits = camEntry?.pitCount ?? 0;
    const pos = frame.carIdxPosition[state.camCarIdx] ?? 0;
    const lap = Math.max(0, frame.carIdxLap[state.camCarIdx] ?? 0);
    const lastSec = frame.carIdxLastLapTime[state.camCarIdx] ?? 0;
    const lastStr = lastSec > 0 ? `${Math.floor(lastSec / 60)}:${(lastSec % 60).toFixed(3).padStart(6, "0")}` : "--:--.---";
    setHtmlIfChanged(container, `
      <div class="space-y-2 select-none">
        <div class="flex items-center justify-between border-b border-white/10 pb-1.5">
          <span class="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/50 text-sky-300 text-[10px] font-bold">Stint: L${stintLaps} · Pits: ${pits}</span>
          <strong class="text-[13px] text-white truncate max-w-[200px]">#${drv?.carNumber || "?"} ${drv?.abbrevName || "Piloto"}</strong>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center py-2">
          <div><span class="block text-[9px] text-white/55">POSICIÓN</span><strong class="text-[15px] text-emerald-400">P${pos > 0 ? pos : "-"}</strong></div>
          <div><span class="block text-[9px] text-white/55">VUELTA</span><strong class="text-[15px] text-white">${lap}</strong></div>
          <div><span class="block text-[9px] text-white/55">ÚLTIMA</span><strong class="text-[13px] text-sky-300">${lastStr}</strong></div>
        </div>
        <p class="text-[10px] text-white/60 text-center">Telemetría privada de rival</p>
      </div>
    `);
    return;
  }

  const fuel = state.fuel;
  const fuelRemStr = fuel.fuelRemainingL > 0 ? `${fuel.fuelRemainingL.toFixed(1)} L` : "-- L";
  const lapsRemStr = fuel.isValid ? `${fuel.stintLapsRemaining.toFixed(1)} vtas` : "-- vtas";
  const avgStr = fuel.isValid ? `${fuel.avgBurnPerLap.toFixed(2)} L/vta` : "-- L/vta";
  const surplus = fuel.fuelSurplusL ?? 0;
  const needStop = fuel.isValid && fuel.fuelToAdd > 0;
  const pitPillCls = !fuel.isValid
    ? "bg-white/10 text-white/60"
    : needStop
      ? "bg-rose-500/25 border border-rose-400/60 text-rose-300"
      : "bg-emerald-500/20 border border-emerald-400/60 text-emerald-300";
  const pitPillTxt = !fuel.isValid
    ? "--"
    : needStop
      ? `+${fuel.fuelToAdd.toFixed(1)} L`
      : `OK · +${surplus.toFixed(1)} L`;

  const temps = frame.tireTempsC && frame.tireTempsC.length === 12
    ? frame.tireTempsC
    : [78, 80, 76, 80, 79, 75, 74, 76, 75, 75, 76, 74];
  const wear = frame.tireWearPct && frame.tireWearPct.length === 4
    ? frame.tireWearPct
    : [100, 100, 100, 100];

  const tempColor = (c: number): string => {
    if (c < 65) return "#38bdf8";
    if (c <= 92) return "#10b981";
    if (c <= 100) return "#f59e0b";
    return "#ef4444";
  };

  const renderTire = (label: string, tIdx: number, wIdx: number) => {
    const i = temps[tIdx] ?? 0;
    const m = temps[tIdx + 1] ?? 0;
    const o = temps[tIdx + 2] ?? 0;
    const avgT = Math.round((i + m + o) / 3);
    const w = Math.round(wear[wIdx] ?? 100);
    return `
      <div class="rounded-[3px] bg-white/[0.04] border border-white/10 px-2 py-1 space-y-1">
        <div class="flex items-baseline justify-between gap-1">
          <span class="text-[10px] font-bold text-white/60">${label}</span>
          <span class="text-[14px] font-black leading-none ${w > 60 ? "text-emerald-400" : w > 30 ? "text-amber-400" : "text-rose-400"}">${w}%</span>
          <span class="text-[11px] font-bold leading-none" style="color:${tempColor(avgT)}">${avgT}°C</span>
        </div>
        <div class="grid grid-cols-3 gap-1">
          <div class="h-[6px] rounded-[1px]" style="background:${tempColor(i)}" title="Int ${Math.round(i)}°C"></div>
          <div class="h-[6px] rounded-[1px]" style="background:${tempColor(m)}" title="Mid ${Math.round(m)}°C"></div>
          <div class="h-[6px] rounded-[1px]" style="background:${tempColor(o)}" title="Ext ${Math.round(o)}°C"></div>
        </div>
      </div>
    `;
  };

  const absOn = Boolean(frame.brakeAbsActive);
  const tcOn = ((frame.engineWarnings ?? 0) & 0x10) !== 0 || ((frame.engineWarnings ?? 0) & 0x04) !== 0;

  setHtmlIfChanged(container, `
    <div class="space-y-2 select-none">
      <div class="grid grid-cols-3 items-center gap-2 pb-1.5 border-b border-white/10">
        <div>
          <span class="block text-[9px] text-white/55 uppercase">Fuel Actual</span>
          <strong class="block text-[16px] font-black text-white leading-tight">${fuelRemStr}</strong>
          <span class="block text-[10px] text-white/70">${lapsRemStr}</span>
        </div>
        <div class="text-center">
          <span class="block text-[9px] text-white/55 uppercase">Consumo</span>
          <strong class="block text-[13px] font-bold text-sky-300 leading-tight">${avgStr}</strong>
        </div>
        <div class="text-right">
          <span class="block text-[9px] text-white/55 uppercase mb-0.5">Añadir en Box</span>
          <span class="inline-block px-2 py-0.5 rounded-[3px] text-[17px] font-black leading-none ${pitPillCls}">${pitPillTxt}</span>
        </div>
      </div>
      <div class="flex items-stretch gap-2">
        <div class="flex-1 grid grid-cols-2 gap-2">
          ${renderTire("FL", 0, 0)}
          ${renderTire("FR", 3, 1)}
          ${renderTire("RL", 6, 2)}
          ${renderTire("RR", 9, 3)}
        </div>
        <div class="flex flex-col justify-center gap-1.5 w-9 shrink-0">
          <span class="py-1 text-center rounded-[2px] text-[9.5px] font-black ${absOn ? "bg-amber-400 text-black animate-pulse" : "bg-white/5 text-white/30"}">ABS</span>
          <span class="py-1 text-center rounded-[2px] text-[9.5px] font-black ${tcOn ? "bg-sky-400 text-black animate-pulse" : "bg-white/5 text-white/30"}">TC</span>
        </div>
      </div>
    </div>
  `);
}

export function renderDigiFlagPanelWidget(container: HTMLElement, state: IrsdkComputedState, forcePreview = false): void {
  if (state.isReplayPlaying && !forcePreview) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }
  const flags = (state.frame.sessionFlags || 0) | (state.frame.carIdxSessionFlags?.[state.camCarIdx] ?? 0);
  let bg = "";
  let label = "";
  let sub = "";
  let extraStyle = "";

  if (flags & 0x00200000) {
    bg = "background:#ea580c;border-color:#fdba74;color:#fff;";
    label = ot("flag.meat", "CARNE");
    sub = ot("flag.box", "BOX");
  } else if (flags & 0x00010000) {
    bg = "background:#090b0f;border-color:#ef4444;color:#f87171;";
    label = ot("flag.black", "NEGRA");
    sub = ot("flag.pen", "SANCIÓN");
  } else if (flags & 0x00080000) {
    bg = "background:#f59e0b;border-color:#fef08a;color:#090b0f;";
    label = ot("flag.slow", "LENTO");
    sub = ot("flag.down", "REDUCE");
  } else if ((flags & 0x00004100) !== 0) {
    bg = "background:#eab308;border-color:#fef08a;color:#090b0f;";
    label = "FCY";
    sub = "SC";
  } else if (flags & 0x00000008) {
    bg = "background:#facc15;border-color:#fef9c3;color:#090b0f;";
    label = ot("flag.yellow", "AMARILLA");
    sub = ot("flag.warn", "AVISO");
  } else if (flags & 0x00000020) {
    bg = "background:#2563eb;border-color:#93c5fd;color:#fff;";
    extraStyle = "background-image:linear-gradient(135deg,transparent 42%,rgba(250,204,21,0.92) 42%,rgba(250,204,21,0.92) 58%,transparent 58%);";
    label = ot("flag.blue", "AZUL");
    sub = ot("flag.pass", "CEDE");
  } else if (flags & 0x00000002) {
    bg = "background:#f8fafc;border-color:#cbd5e1;color:#090b0f;";
    label = ot("flag.last", "ÚLTIMA");
    sub = ot("flag.lap", "VUELTA");
  } else if (flags & 0x00000001) {
    bg = "background:#111827;border-color:#fff;color:#fff;";
    extraStyle = "background-image:repeating-conic-gradient(#fff 0% 25%,#111827 0% 50%);background-size:16px 16px;";
    label = ot("flag.finish", "META");
    sub = ot("flag.check", "CUADROS");
  } else if ((flags & 0x00000004) || forcePreview) {
    bg = "background:#10b981;border-color:#6ee7b7;color:#052e16;";
    label = ot("flag.green", "VERDE");
    sub = ot("flag.track", "PISTA");
  }

  if (!label) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }
  container.style.display = "block";
  setHtmlIfChanged(container, `
    <div class="w-[64px] h-[64px] rounded-[6px] border-2 font-mono flex flex-col items-center justify-center shadow-2xl select-none" style="${bg}${extraStyle}">
      <span class="text-[14px] font-black leading-none tracking-tight drop-shadow">${label}</span>
      <span class="text-[9px] font-extrabold opacity-90 mt-0.5 drop-shadow">${sub}</span>
    </div>
  `);
}

export function renderRejoinHelperWidget(
  container: HTMLElement,
  state: IrsdkComputedState,
  speedKmh: number,
  forcePreview = false
): void {
  if (state.isReplayPlaying && !forcePreview) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }
  const surface = state.frame.carIdxTrackSurface?.[state.camCarIdx] ?? 3;
  const isOffTrackSlow = surface === 0 && speedKmh < 45;
  if (!isOffTrackSlow && !forcePreview) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }

  const behind = state.relative.entries
    .filter((r) => !r.isActiveCam && r.deltaSeconds < -0.05 && !r.onPitRoad)
    .sort((a, b) => b.deltaSeconds - a.deltaSeconds);
  const nearestSec = behind.length > 0 ? Math.abs(behind[0].deltaSeconds) : forcePreview ? 1.8 : 99;

  let cls = "border-emerald-500/70 bg-emerald-950/92 text-emerald-200";
  let msg = nearestSec >= 20 ? "✓ PISTA DESPEJADA (>20s)" : `✓ TRÁFICO LIBRE EN ${nearestSec.toFixed(1)}s`;
  if (nearestSec < 3.0) {
    cls = "border-rose-500 bg-rose-950/95 text-rose-100 animate-pulse";
    msg = `⚠ ¡NO ENTRAR! COCHE EN ${nearestSec.toFixed(1)}s`;
  } else if (nearestSec < 6.0) {
    cls = "border-amber-500 bg-amber-950/95 text-amber-100";
    msg = `PRECAUCIÓN · COCHE EN ${nearestSec.toFixed(1)}s`;
  }

  container.style.display = "block";
  setHtmlIfChanged(container, `
    <div class="px-3.5 py-2 rounded-[6px] border-2 font-mono text-[12px] font-black tracking-wide whitespace-nowrap shadow-2xl select-none ${cls}">
      ${msg}
    </div>
  `);
}

export function renderFasterCarAlertWidget(
  container: HTMLElement,
  state: IrsdkComputedState,
  forcePreview = false
): void {
  if (state.isReplayPlaying && !forcePreview) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }
  const myEst = state.activeDriver?.carClassEstLapTime || 100;
  const fasterBehind = state.relative.entries
    .filter((r) => !r.isActiveCam && r.deltaSeconds < 0 && r.deltaSeconds >= -1.5 && r.trackSurface > 0 && !r.onPitRoad)
    .find((r) => {
      const drv = state.session.driverInfo?.drivers[r.carIdx];
      const est = drv?.carClassEstLapTime || myEst;
      return myEst - est >= 2.5 || Boolean(state.frame.carIdxOnPitRoad?.[state.camCarIdx]);
    });

  if (!fasterBehind && !forcePreview) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }

  const clsName = fasterBehind?.carClassShortName || "GTP";
  const carNum = fasterBehind?.carNumber || "7";
  const gap = fasterBehind ? Math.abs(fasterBehind.deltaSeconds).toFixed(1) : "1.1";

  container.style.display = "block";
  setHtmlIfChanged(container, `
    <div class="px-3 py-1.5 rounded-[4px] border border-sky-400/70 bg-sky-950/90 text-sky-100 font-mono text-[11px] font-black whitespace-nowrap shadow-xl flex items-center gap-2 animate-pulse select-none">
      <span class="px-1.5 py-0.5 rounded-[2px] bg-sky-400 text-slate-950 text-[10px]">${clsName}</span>
      <span>▲ COCHE RÁPIDO #${carNum} EN ${gap}s</span>
    </div>
  `);
}

let prevInCar: { bb: number; tc: number; abs: number; map: number; init: boolean } = {
  bb: 0,
  tc: 0,
  abs: 0,
  map: 0,
  init: false,
};
let inCarToast: { title: string; value: string; untilMs: number } | null = null;

export function renderInCarControlsWidget(
  container: HTMLElement,
  state: IrsdkComputedState,
  nowMs: number,
  forcePreview = false
): void {
  const bb = Number((state.frame.dcBrakeBias ?? 0).toFixed(2));
  const tc = Math.round(state.frame.dcTractionControl ?? 0);
  const abs = Math.round(state.frame.dcABS ?? 0);
  const map = Math.round(state.frame.dcFuelMixture ?? 0);

  if (!prevInCar.init) {
    prevInCar = { bb, tc, abs, map, init: true };
  } else {
    if (bb > 0 && Math.abs(bb - prevInCar.bb) >= 0.05) {
      inCarToast = { title: ot("incar.bb", "REPARTO DE FRENO"), value: `${bb.toFixed(1)}%`, untilMs: nowMs + 3000 };
    } else if (tc !== prevInCar.tc && tc > 0) {
      inCarToast = { title: ot("incar.tc", "CONTROL DE TRACCIÓN"), value: `TC ${tc}`, untilMs: nowMs + 3000 };
    } else if (abs !== prevInCar.abs && abs > 0) {
      inCarToast = { title: ot("incar.abs", "AJUSTE ABS"), value: `ABS ${abs}`, untilMs: nowMs + 3000 };
    } else if (map !== prevInCar.map && map > 0) {
      inCarToast = { title: ot("incar.map", "MAPA DE MOTOR"), value: `MAP ${map}`, untilMs: nowMs + 3000 };
    }
    prevInCar = { bb, tc, abs, map, init: true };
  }

  const active = inCarToast && nowMs <= inCarToast.untilMs ? inCarToast : forcePreview ? { title: ot("incar.bb", "REPARTO DE FRENO"), value: "54.2%", untilMs: nowMs + 1 } : null;
  if (!active) {
    container.style.display = "none";
    setHtmlIfChanged(container, "");
    return;
  }

  container.style.display = "block";
  setHtmlIfChanged(container, `
    <div class="px-3.5 py-2 rounded-[5px] border border-emerald-400/60 bg-[#090b0f]/92 text-white font-mono flex items-center gap-3 shadow-2xl select-none">
      <span class="text-[10px] uppercase tracking-widest text-emerald-400 font-bold">${active.title}</span>
      <strong class="text-[16px] font-black text-white tabular-nums">${active.value}</strong>
    </div>
  `);
}

export interface LapHistoryEntry {
  lap: number;
  timeSec: number;
}

export function renderLapTimesWidget(
  container: HTMLElement,
  laps: LapHistoryEntry[],
  bestLapSec: number,
  optLapSec: number
): void {
  const recent = laps.slice(-5).reverse();
  const valid = laps.filter((l) => l.timeSec > 10);
  const avgSec = valid.length > 0 ? valid.reduce((a, b) => a + b.timeSec, 0) / valid.length : 0;

  const fmt = (sec: number) => {
    if (!(sec > 0)) return "--:--.---";
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(3).padStart(6, "0");
    return m > 0 ? `${m}:${s}` : s;
  };
  const rows =
    recent.length > 0
      ? recent
          .map((l) => {
            const delta = avgSec > 0 ? l.timeSec - avgSec : 0;
            const dStr = avgSec > 0 ? `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}s` : "—";
            const dCls = delta <= -0.05 ? "text-emerald-400" : delta >= 0.15 ? "text-rose-400" : "text-white/75";
            const isBest = bestLapSec > 0 && Math.abs(l.timeSec - bestLapSec) < 0.005;
            return `
              <div class="flex items-center justify-between text-[11px] leading-[17px] border-b border-white/[0.05]">
                <span class="text-white/60">V${l.lap}</span>
                <span class="font-bold ${isBest ? "text-fuchsia-400" : "text-white"}">${fmt(l.timeSec)}</span>
                <span class="${dCls} w-12 text-right">${dStr}</span>
              </div>
            `;
          })
          .join("")
      : `<div class="text-[10.5px] text-white/45 py-2 text-center">${ot("laps.empty", "Completa una vuelta para ver ritmo")}</div>`;

  setHtmlIfChanged(container, `
    <div class="w-[240px] rounded-[4px] border border-white/10 bg-[#080a0e]/88 p-2 font-mono text-white select-none tabular-nums">
      <div class="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-400 pb-1 mb-1 border-b border-white/10">
        <span>${ot("laps.history", "Historial de vueltas")}</span>
        <span class="text-white/60">${ot("laps.last5", "Últ. 5")}</span>
      </div>
      <div class="space-y-0.5">${rows}</div>
      <div class="mt-1.5 pt-1 border-t border-white/10 flex items-center justify-between text-[10px]">
        <span class="text-fuchsia-300">Mejor: <strong>${fmt(bestLapSec)}</strong></span>
        <span class="text-sky-300">Ópt: <strong>${fmt(optLapSec)}</strong></span>
      </div>
    </div>
  `);
}

const flipPrevOrder = new WeakMap<HTMLElement, Map<string, { top: number; idx: number }>>();

function setHtmlWithFlipAnimation(container: HTMLElement, html: string): void {
  const prev = new Map<string, { top: number; idx: number }>();
  const oldRows = container.querySelectorAll<HTMLElement>("[data-car-idx]");
  oldRows.forEach((row, idx) => {
    const id = row.dataset.carIdx;
    if (id) prev.set(id, { top: row.offsetTop, idx });
  });

  setHtmlIfChanged(container, html);

  const prevSnap = prev.size > 0 ? prev : flipPrevOrder.get(container);
  if (!prevSnap || prevSnap.size === 0) {
    const nextInit = new Map<string, { top: number; idx: number }>();
    container.querySelectorAll<HTMLElement>("[data-car-idx]").forEach((row, idx) => {
      if (row.dataset.carIdx) nextInit.set(row.dataset.carIdx, { top: row.offsetTop, idx });
    });
    flipPrevOrder.set(container, nextInit);
    return;
  }

  const moved: Array<{ row: HTMLElement; dy: number; gained: boolean; lost: boolean }> = [];
  const nextSnap = new Map<string, { top: number; idx: number }>();
  container.querySelectorAll<HTMLElement>("[data-car-idx]").forEach((row, idx) => {
    const id = row.dataset.carIdx;
    if (!id) return;
    const newTop = row.offsetTop;
    nextSnap.set(id, { top: newTop, idx });
    const old = prevSnap.get(id);
    if (old) {
      const dy = old.top - newTop;
      if (Math.abs(dy) >= 2 && Math.abs(dy) <= 180) {
        moved.push({ row, dy, gained: idx < old.idx, lost: idx > old.idx });
      }
    }
  });
  flipPrevOrder.set(container, nextSnap);

  if (moved.length > 0 && typeof requestAnimationFrame === "function") {
    for (const m of moved) {
      m.row.style.transition = "none";
      m.row.style.transform = `translateY(${m.dy}px)`;
      if (m.gained) m.row.style.backgroundColor = "rgba(16, 185, 129, 0.24)";
      else if (m.lost) m.row.style.backgroundColor = "rgba(239, 68, 68, 0.24)";
    }
    requestAnimationFrame(() => {
      for (const m of moved) {
        m.row.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 400ms ease";
        m.row.style.transform = "translateY(0)";
        setTimeout(() => {
          m.row.style.backgroundColor = "";
        }, 400);
      }
    });
  }
}

let dualDeltaMemory: {
  aheadCarIdx: number;
  aheadRefGap: number;
  aheadTrend: number;
  leaderRefGap: number;
  leaderTrend: number;
  lastSampleMs: number;
} = {
  aheadCarIdx: -1,
  aheadRefGap: 0,
  aheadTrend: 0,
  leaderRefGap: 0,
  leaderTrend: 0,
  lastSampleMs: 0,
};

export function renderRaceDualDeltaWidget(container: HTMLElement, state: IrsdkComputedState | null): void {
  if (!state || state.leaderboard.length === 0) {
    container.style.display = "none";
    return;
  }
  const sessLower = (state.session.sessionType || "").toLowerCase();
  if (sessLower.includes("practice") || sessLower.includes("qual") || sessLower.includes("warmup")) {
    container.style.display = "none";
    return;
  }

  const myIdx = state.camCarIdx;
  const me = state.leaderboard.find((e) => e.carIdx === myIdx);
  if (!me) {
    container.style.display = "none";
    return;
  }

  const sameClass = state.leaderboard.filter((e) => e.carClassShortName === me.carClassShortName);
  const myClassRank = sameClass.findIndex((e) => e.carIdx === myIdx);
  const carAhead = myClassRank > 0 ? sameClass[myClassRank - 1] : null;
  const classLeader = sameClass.length > 0 && myClassRank > 0 ? sameClass[0] : null;

  if (!carAhead && !classLeader) {
    container.style.display = "none";
    return;
  }

  const parseGapSec = (gapStr?: string): number => {
    if (!gapStr) return 0;
    const clean = gapStr.replace(/[+s]/g, "").trim();
    const val = parseFloat(clean);
    return Number.isFinite(val) ? val : 0;
  };

  const aheadGap = carAhead ? parseGapSec(me.intervalStr) || Math.max(0, parseGapSec(me.gapStr) - parseGapSec(carAhead.gapStr)) : 0;
  const leaderGap = classLeader ? parseGapSec(me.gapStr) : 0;

  const now = Date.now();
  if (now - dualDeltaMemory.lastSampleMs >= 1000) {
    if (carAhead && dualDeltaMemory.aheadCarIdx === carAhead.carIdx && dualDeltaMemory.aheadRefGap > 0) {
      dualDeltaMemory.aheadTrend = aheadGap - dualDeltaMemory.aheadRefGap;
    } else {
      dualDeltaMemory.aheadTrend = 0;
    }
    if (classLeader && dualDeltaMemory.leaderRefGap > 0) {
      dualDeltaMemory.leaderTrend = leaderGap - dualDeltaMemory.leaderRefGap;
    } else {
      dualDeltaMemory.leaderTrend = 0;
    }
    dualDeltaMemory.aheadCarIdx = carAhead?.carIdx ?? -1;
    dualDeltaMemory.aheadRefGap = aheadGap;
    dualDeltaMemory.leaderRefGap = leaderGap;
    dualDeltaMemory.lastSampleMs = now;
  }

  const fmtTrend = (val: number) => {
    const sign = val <= 0 ? "" : "+";
    const cls = val <= -0.02 ? "text-emerald-400" : val >= 0.02 ? "text-rose-400" : "text-white/60";
    return `<span class="${cls}">(${sign}${val.toFixed(2)}s)</span>`;
  };

  container.style.display = "block";
  setHtmlIfChanged(container, `
    <div class="px-3 py-1 rounded-[3px] border border-white/10 bg-[#080a0e]/88 text-white font-mono text-[14px] font-bold tabular-nums flex items-center gap-4 whitespace-nowrap select-none shadow-lg">
      ${carAhead ? `<span>DELANTE (P${carAhead.classPosition || myClassRank}): <strong class="text-white">+${aheadGap.toFixed(2)}s</strong> ${fmtTrend(dualDeltaMemory.aheadTrend)}</span>` : ""}
      ${classLeader ? `<span>LÍDER (P1): <strong class="text-amber-300">+${leaderGap.toFixed(2)}s</strong> ${fmtTrend(dualDeltaMemory.leaderTrend)}</span>` : ""}
    </div>
  `);
}


