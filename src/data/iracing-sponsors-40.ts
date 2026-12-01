import type { ZoneKey } from "../lib/skins/types";

export type SponsorSeriesOrigin = "GT World Challenge" | "iRacing" | "IMSA" | "FIA WEC";
export type SponsorColorVariant = "original" | "white" | "black";

export interface IracingSponsor40Item {
  id: string;
  name: string;
  subtitle: string;
  seriesOrigin: SponsorSeriesOrigin;
  suggestedZone: ZoneKey;
  mirrorSides?: boolean;
  defaultScale: number;
  badgeBg: string;
  badgeText: string;
  accent: string;
  wordmarkColor: string;
  monogram: string;
}

export const SPONSOR_SERIES_TABS: Array<{ id: "all" | SponsorSeriesOrigin; label: string }> = [
  { id: "all", label: "Todos (40)" },
  { id: "GT World Challenge", label: "GT World Challenge" },
  { id: "iRacing", label: "iRacing" },
  { id: "IMSA", label: "IMSA" },
  { id: "FIA WEC", label: "FIA WEC" },
];

export const IRACING_SPONSORS_40: IracingSponsor40Item[] = [
  // ── GT World Challenge Europe (10) ─────────────────────────────────────────
  { id: "gtwc-aws", name: "AWS", subtitle: "CLOUD TELEMETRY", seriesOrigin: "GT World Challenge", suggestedZone: "rearWing", defaultScale: 0.17, badgeBg: "#0f172a", badgeText: "#ff9900", accent: "#ff9900", wordmarkColor: "#ffffff", monogram: "AWS" },
  { id: "gtwc-pirelli", name: "PIRELLI", subtitle: "P ZERO", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#facc15", badgeText: "#dc2626", accent: "#facc15", wordmarkColor: "#facc15", monogram: "P" },
  { id: "gtwc-fanatec", name: "FANATEC", subtitle: "SIMRACING", seriesOrigin: "GT World Challenge", suggestedZone: "rearWing", defaultScale: 0.17, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "F" },
  { id: "gtwc-crowdstrike", name: "CROWDSTRIKE", subtitle: "CYBERSECURITY", seriesOrigin: "GT World Challenge", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "CS" },
  { id: "gtwc-elf", name: "elf", subtitle: "LUBRICANTS", seriesOrigin: "GT World Challenge", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12, badgeBg: "#e11d48", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "elf" },
  { id: "gtwc-ravenol", name: "RAVENOL", subtitle: "MOTORSPORT OIL", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#facc15", badgeText: "#1d4ed8", accent: "#facc15", wordmarkColor: "#ffffff", monogram: "R" },
  { id: "gtwc-sro", name: "SRO", subtitle: "MOTORSPORTS GROUP", seriesOrigin: "GT World Challenge", suggestedZone: "frontBumper", defaultScale: 0.13, badgeBg: "#0f172a", badgeText: "#ef4444", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "SRO" },
  { id: "gtwc-sparco", name: "sparco", subtitle: "RACING", seriesOrigin: "GT World Challenge", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "S" },
  { id: "gtwc-akrapovic", name: "AKRAPOVIČ", subtitle: "EXHAUST", seriesOrigin: "GT World Challenge", suggestedZone: "rearBumper", defaultScale: 0.14, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "AK" },
  { id: "gtwc-brembo", name: "brembo", subtitle: "BRAKING SYSTEMS", seriesOrigin: "GT World Challenge", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "b" },

  // ── iRacing Partners (10) ──────────────────────────────────────────────────
  { id: "ir-iracing", name: "iRACING", subtitle: "MOTORSPORT SIMULATIONS", seriesOrigin: "iRacing", suggestedZone: "rearWing", defaultScale: 0.17, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "iR" },
  { id: "ir-simucube", name: "SIMUCUBE", subtitle: "DIRECT DRIVE", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#f97316", badgeText: "#ffffff", accent: "#fb923c", wordmarkColor: "#ffffff", monogram: "SC" },
  { id: "ir-moza", name: "MOZA RACING", subtitle: "SIM HARDWARE", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#0ea5e9", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "MZ" },
  { id: "ir-heusinkveld", name: "HEUSINKVELD", subtitle: "ENGINEERING", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#f59e0b", badgeText: "#090b0f", accent: "#f59e0b", wordmarkColor: "#ffffff", monogram: "HE" },
  { id: "ir-asetek", name: "ASETEK", subtitle: "SIMSPORTS", seriesOrigin: "iRacing", suggestedZone: "hood", defaultScale: 0.15, badgeBg: "#f97316", badgeText: "#ffffff", accent: "#fb923c", wordmarkColor: "#ffffff", monogram: "AS" },
  { id: "ir-simlab", name: "SIM-LAB", subtitle: "COCKPITS", seriesOrigin: "iRacing", suggestedZone: "rearBumper", defaultScale: 0.14, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "SL" },
  { id: "ir-logitechg", name: "Logitech G", subtitle: "KEEP PLAYING", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "G" },
  { id: "ir-thrustmaster", name: "THRUSTMASTER", subtitle: "ESPORTS", seriesOrigin: "iRacing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#111827", badgeText: "#facc15", accent: "#facc15", wordmarkColor: "#ffffff", monogram: "TM" },
  { id: "ir-garage61", name: "GARAGE 61", subtitle: "TELEMETRY", seriesOrigin: "iRacing", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13, badgeBg: "#00e699", badgeText: "#05120d", accent: "#00e699", wordmarkColor: "#ffffff", monogram: "61" },
  { id: "ir-tradingpaints", name: "TRADING PAINTS", subtitle: "LIVERIES", seriesOrigin: "iRacing", suggestedZone: "rearBumper", defaultScale: 0.14, badgeBg: "#6366f1", badgeText: "#ffffff", accent: "#818cf8", wordmarkColor: "#ffffff", monogram: "TP" },

  // ── IMSA Partners (10) ─────────────────────────────────────────────────────
  { id: "imsa-weathertech", name: "WeatherTech", subtitle: "SPORTSCAR CHAMPIONSHIP", seriesOrigin: "IMSA", suggestedZone: "hood", defaultScale: 0.17, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "WT" },
  { id: "imsa-michelin", name: "MICHELIN", subtitle: "MOTORSPORT", seriesOrigin: "IMSA", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13, badgeBg: "#003da5", badgeText: "#facc15", accent: "#facc15", wordmarkColor: "#ffffff", monogram: "M" },
  { id: "imsa-rolex", name: "ROLEX", subtitle: "OFFICIAL TIMEPIECE", seriesOrigin: "IMSA", suggestedZone: "hood", defaultScale: 0.15, badgeBg: "#006039", badgeText: "#facc15", accent: "#facc15", wordmarkColor: "#facc15", monogram: "♛" },
  { id: "imsa-vpracing", name: "VP RACING", subtitle: "FUELS", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#dc2626", badgeText: "#facc15", accent: "#facc15", wordmarkColor: "#ffffff", monogram: "VP" },
  { id: "imsa-motul", name: "MOTUL", subtitle: "300V RACING", seriesOrigin: "IMSA", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.14, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "M" },
  { id: "imsa-bosch", name: "BOSCH", subtitle: "MOTORSPORT", seriesOrigin: "IMSA", suggestedZone: "frontBumper", defaultScale: 0.13, badgeBg: "#111827", badgeText: "#ef4444", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "B" },
  { id: "imsa-omp", name: "OMP", subtitle: "RACING SAFETY", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12, badgeBg: "#ef4444", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "OMP" },
  { id: "imsa-recaro", name: "RECARO", subtitle: "AUTOMOTIVE", seriesOrigin: "IMSA", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#111827", badgeText: "#ffffff", accent: "#e2e8f0", wordmarkColor: "#ffffff", monogram: "RC" },
  { id: "imsa-bbs", name: "BBS", subtitle: "MOTORSPORT", seriesOrigin: "IMSA", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12, badgeBg: "#ca8a04", badgeText: "#090b0f", accent: "#facc15", wordmarkColor: "#facc15", monogram: "BBS" },
  { id: "imsa-mobil1", name: "Mobil 1", subtitle: "RACING OILS", seriesOrigin: "IMSA", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#0f172a", badgeText: "#ef4444", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "1" },

  // ── FIA WEC Partners (10) ──────────────────────────────────────────────────
  { id: "wec-totalenergies", name: "TotalEnergies", subtitle: "EXCELLIUM RACING", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "TE" },
  { id: "wec-goodyear", name: "GOODYEAR", subtitle: "EAGLE", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#0033a0", badgeText: "#facc15", accent: "#facc15", wordmarkColor: "#facc15", monogram: "GY" },
  { id: "wec-dhl", name: "DHL", subtitle: "OFFICIAL LOGISTICS", seriesOrigin: "FIA WEC", suggestedZone: "rearWing", defaultScale: 0.17, badgeBg: "#facc15", badgeText: "#dc2626", accent: "#dc2626", wordmarkColor: "#facc15", monogram: "DHL" },
  { id: "wec-tagheuer", name: "TAG Heuer", subtitle: "SWISS AVANT-GARDE", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#22c55e", wordmarkColor: "#ffffff", monogram: "TH" },
  { id: "wec-shell", name: "Shell V-Power", subtitle: "NITRO+", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#facc15", badgeText: "#dc2626", accent: "#facc15", wordmarkColor: "#ffffff", monogram: "S" },
  { id: "wec-castrol", name: "Castrol EDGE", subtitle: "MOTORSPORT", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.15, badgeBg: "#16a34a", badgeText: "#ffffff", accent: "#22c55e", wordmarkColor: "#ffffff", monogram: "C" },
  { id: "wec-gulf", name: "GULF", subtitle: "RACING", seriesOrigin: "FIA WEC", suggestedZone: "hood", defaultScale: 0.14, badgeBg: "#f97316", badgeText: "#0f172a", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "G" },
  { id: "wec-ozracing", name: "OZ RACING", subtitle: "WHEELS", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444", wordmarkColor: "#ffffff", monogram: "OZ" },
  { id: "wec-bilstein", name: "BILSTEIN", subtitle: "SUSPENSION", seriesOrigin: "FIA WEC", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#facc15", badgeText: "#0284c7", accent: "#facc15", wordmarkColor: "#ffffff", monogram: "BI" },
  { id: "wec-fiawec", name: "FIA WEC", subtitle: "ENDURANCE CHAMPIONSHIP", seriesOrigin: "FIA WEC", suggestedZone: "rearBumper", defaultScale: 0.15, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8", wordmarkColor: "#ffffff", monogram: "WEC" },
];

function escXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Renders a crisp, zero-CORS vector SVG data URL for any of the 40 official sponsors
 * in 3 color variants: Original, White (for dark paint), or Black (for light paint).
 */
export function buildSponsor40SvgDataUrl(
  sponsor: IracingSponsor40Item,
  variant: SponsorColorVariant = "original",
): string {
  const name = escXml(sponsor.name);
  const sub = escXml(sponsor.subtitle);
  const mono = escXml(sponsor.monogram);
  const fontSize = sponsor.name.length > 12 ? 28 : sponsor.name.length > 9 ? 34 : 40;
  const monoSize = sponsor.monogram.length >= 3 ? 21 : 28;

  const badgeBg = variant === "white" ? "#ffffff" : variant === "black" ? "#090d14" : sponsor.badgeBg;
  const badgeText = variant === "white" ? "#090d14" : variant === "black" ? "#ffffff" : sponsor.badgeText;
  const stroke = variant === "white" ? "#ffffff" : variant === "black" ? "#090d14" : sponsor.accent;
  const wordInk = variant === "white" ? "#ffffff" : variant === "black" ? "#090d14" : sponsor.wordmarkColor;
  const subInk = variant === "white" ? "#e2e8f0" : variant === "black" ? "#334155" : sponsor.accent;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="112" viewBox="0 0 520 112">
    <rect x="6" y="14" width="70" height="84" rx="11" fill="${badgeBg}" stroke="${stroke}" stroke-width="3.5"/>
    <text x="41" y="67" text-anchor="middle" fill="${badgeText}" font-family="Inter,Arial,Helvetica,sans-serif" font-weight="900" font-size="${monoSize}" letter-spacing="0.5">${mono}</text>
    <text x="92" y="58" fill="${wordInk}" font-family="Inter,Arial,Helvetica,sans-serif" font-weight="900" font-size="${fontSize}" letter-spacing="2">${name}</text>
    <text x="94" y="88" fill="${subInk}" font-family="Inter,Arial,Helvetica,sans-serif" font-weight="800" font-size="15" letter-spacing="4">${sub}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
