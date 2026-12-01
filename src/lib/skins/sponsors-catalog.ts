import type { ZoneKey } from "./types";

export type SponsorCategory = "tires" | "fuel" | "parts" | "simracing" | "lifestyle";

export interface IracingSponsorItem {
  id: string;
  name: string;
  subtitle?: string;
  category: SponsorCategory;
  suggestedZone: ZoneKey;
  mirrorSides?: boolean;
  defaultScale: number;
  badgeBg?: string;
  badgeText?: string;
  accent: string;
}

export const SPONSOR_CATEGORY_LABELS: Record<SponsorCategory | "all", string> = {
  all: "Todos",
  tires: "Neumáticos",
  fuel: "Combustible",
  parts: "Frenos & Equipo",
  simracing: "SimRacing",
  lifestyle: "Tech & Relojes",
};

export const IRACING_SPONSORS_CATALOG: IracingSponsorItem[] = [
  // Neumáticos
  { id: "sp-michelin", name: "MICHELIN", subtitle: "MOTORSPORT", category: "tires", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13, badgeBg: "#003da5", badgeText: "#facc15", accent: "#facc15" },
  { id: "sp-pirelli", name: "PIRELLI", subtitle: "P ZERO", category: "tires", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#facc15", badgeText: "#dc2626", accent: "#facc15" },
  { id: "sp-goodyear", name: "GOODYEAR", subtitle: "EAGLE", category: "tires", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#0033a0", badgeText: "#facc15", accent: "#facc15" },
  { id: "sp-dunlop", name: "DUNLOP", subtitle: "RACING", category: "tires", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#111827", badgeText: "#facc15", accent: "#facc15" },
  { id: "sp-hankook", name: "HANKOOK", subtitle: "VENTUS", category: "tires", suggestedZone: "frontBumper", defaultScale: 0.13, badgeBg: "#f97316", badgeText: "#ffffff", accent: "#f97316" },
  { id: "sp-yokohama", name: "YOKOHAMA", subtitle: "ADVAN", category: "tires", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },

  // Combustible & Aceites
  { id: "sp-mobil1", name: "Mobil 1", subtitle: "RACING OILS", category: "fuel", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#0f172a", badgeText: "#ef4444", accent: "#ef4444" },
  { id: "sp-shell", name: "Shell V-Power", subtitle: "NITRO+", category: "fuel", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#facc15", badgeText: "#dc2626", accent: "#facc15" },
  { id: "sp-castrol", name: "Castrol EDGE", subtitle: "MOTORSPORT", category: "fuel", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.15, badgeBg: "#16a34a", badgeText: "#ffffff", accent: "#22c55e" },
  { id: "sp-motul", name: "MOTUL", subtitle: "300V RACING", category: "fuel", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.14, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-petronas", name: "PETRONAS", subtitle: "SYNTIUM", category: "fuel", suggestedZone: "rearWing", defaultScale: 0.18, badgeBg: "#00a19b", badgeText: "#ffffff", accent: "#00d2be" },
  { id: "sp-total", name: "TotalEnergies", subtitle: "EXCELLIUM", category: "fuel", suggestedZone: "hood", defaultScale: 0.15, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8" },
  { id: "sp-valvoline", name: "Valvoline", subtitle: "VR1 RACING", category: "fuel", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#1d4ed8", badgeText: "#ef4444", accent: "#3b82f6" },
  { id: "sp-gulf", name: "GULF", subtitle: "RACING", category: "fuel", suggestedZone: "hood", defaultScale: 0.14, badgeBg: "#f97316", badgeText: "#0f172a", accent: "#fb923c" },

  // Frenos, Ruedas & Equipamiento
  { id: "sp-brembo", name: "brembo", subtitle: "BRAKING SYSTEMS", category: "parts", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.12, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-sparco", name: "sparco", subtitle: "RACING", category: "parts", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8" },
  { id: "sp-omp", name: "OMP", subtitle: "SAFETY", category: "parts", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.11, badgeBg: "#ef4444", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-recaro", name: "RECARO", subtitle: "AUTOMOTIVE", category: "parts", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#111827", badgeText: "#ffffff", accent: "#e2e8f0" },
  { id: "sp-bbs", name: "BBS", subtitle: "MOTORSPORT", category: "parts", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.11, badgeBg: "#ca8a04", badgeText: "#090b0f", accent: "#facc15" },
  { id: "sp-oz", name: "OZ RACING", subtitle: "WHEELS", category: "parts", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-akrapovic", name: "AKRAPOVIČ", subtitle: "EXHAUST", category: "parts", suggestedZone: "rearBumper", defaultScale: 0.14, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-bilstein", name: "BILSTEIN", subtitle: "SUSPENSION", category: "parts", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#facc15", badgeText: "#0284c7", accent: "#facc15" },
  { id: "sp-kw", name: "KW", subtitle: "SUSPENSIONS", category: "parts", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.12, badgeBg: "#7c3aed", badgeText: "#facc15", accent: "#facc15" },
  { id: "sp-bosch", name: "BOSCH", subtitle: "MOTORSPORT", category: "parts", suggestedZone: "frontBumper", defaultScale: 0.13, badgeBg: "#111827", badgeText: "#ef4444", accent: "#ef4444" },

  // SimRacing & Hardware
  { id: "sp-iracing", name: "iRACING", subtitle: "MOTORSPORT SIMULATIONS", category: "simracing", suggestedZone: "rearWing", defaultScale: 0.17, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#38bdf8" },
  { id: "sp-fanatec", name: "FANATEC", subtitle: "SIMRACING", category: "simracing", suggestedZone: "rearWing", defaultScale: 0.17, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-simucube", name: "SIMUCUBE", subtitle: "DIRECT DRIVE", category: "simracing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#f97316", badgeText: "#ffffff", accent: "#fb923c" },
  { id: "sp-moza", name: "MOZA RACING", subtitle: "HARDWARE", category: "simracing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#0ea5e9", badgeText: "#ffffff", accent: "#38bdf8" },
  { id: "sp-heusinkveld", name: "HEUSINKVELD", subtitle: "ENGINEERING", category: "simracing", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.14, badgeBg: "#f59e0b", badgeText: "#090b0f", accent: "#f59e0b" },
  { id: "sp-simlab", name: "SIM-LAB", subtitle: "COCKPITS", category: "simracing", suggestedZone: "rearBumper", defaultScale: 0.14, badgeBg: "#0284c7", badgeText: "#ffffff", accent: "#38bdf8" },
  { id: "sp-asetek", name: "ASETEK", subtitle: "SIMSPORTS", category: "simracing", suggestedZone: "hood", defaultScale: 0.15, badgeBg: "#f97316", badgeText: "#ffffff", accent: "#fb923c" },
  { id: "sp-garage61", name: "GARAGE 61", subtitle: "TELEMETRY", category: "simracing", suggestedZone: "frontBumper", mirrorSides: true, defaultScale: 0.13, badgeBg: "#00e699", badgeText: "#05120d", accent: "#00e699" },
  { id: "sp-tradingpaints", name: "TRADING PAINTS", subtitle: "LIVERIES", category: "simracing", suggestedZone: "rearBumper", defaultScale: 0.14, badgeBg: "#6366f1", badgeText: "#ffffff", accent: "#818cf8" },

  // Relojes, Tech & Bebidas
  { id: "sp-rolex", name: "ROLEX", subtitle: "OFFICIAL TIMEPIECE", category: "lifestyle", suggestedZone: "hood", defaultScale: 0.15, badgeBg: "#006039", badgeText: "#facc15", accent: "#facc15" },
  { id: "sp-tagheuer", name: "TAG Heuer", subtitle: "SWISS AVANT-GARDE", category: "lifestyle", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.13, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#22c55e" },
  { id: "sp-aws", name: "aws", subtitle: "CLOUD TELEMETRY", category: "lifestyle", suggestedZone: "rearWing", defaultScale: 0.16, badgeBg: "#0f172a", badgeText: "#f59e0b", accent: "#f59e0b" },
  { id: "sp-crowdstrike", name: "CROWDSTRIKE", subtitle: "MOTORSPORT", category: "lifestyle", suggestedZone: "hood", defaultScale: 0.16, badgeBg: "#dc2626", badgeText: "#ffffff", accent: "#ef4444" },
  { id: "sp-redbull", name: "Red Bull", subtitle: "RACING", category: "lifestyle", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.15, badgeBg: "#1e3a8a", badgeText: "#facc15", accent: "#ef4444" },
  { id: "sp-monster", name: "MONSTER", subtitle: "ENERGY", category: "lifestyle", suggestedZone: "leftSide", mirrorSides: true, defaultScale: 0.15, badgeBg: "#090b0f", badgeText: "#84cc16", accent: "#84cc16" },
  { id: "sp-oakley", name: "OAKLEY", subtitle: "OPTICS", category: "lifestyle", suggestedZone: "frontBumper", defaultScale: 0.12, badgeBg: "#111827", badgeText: "#ffffff", accent: "#e2e8f0" },
];

function escXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Generates a high-resolution transparent SVG data URL for any iRacing sponsor
 * so 2K/4K UV canvas renders and .TGA/.PNG/.PSD exports stay razor-sharp.
 */
export function buildSponsorSvgDataUrl(sponsor: IracingSponsorItem, inkColor = "#ffffff"): string {
  const name = escXml(sponsor.name);
  const sub = sponsor.subtitle ? escXml(sponsor.subtitle) : "";
  const accent = sponsor.accent || "#00e699";
  const badgeBg = sponsor.badgeBg || "#0f172a";
  const badgeText = sponsor.badgeText || "#ffffff";
  const fontSize = sponsor.name.length > 11 ? 30 : sponsor.name.length > 8 ? 35 : 40;
  const tagChar = escXml(sponsor.name.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "M");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="520" height="108" viewBox="0 0 520 108">
    <rect x="6" y="14" width="64" height="80" rx="10" fill="${badgeBg}" stroke="${accent}" stroke-width="3"/>
    <text x="38" y="66" text-anchor="middle" fill="${badgeText}" font-family="Inter,Arial,Helvetica,sans-serif" font-weight="900" font-size="30" letter-spacing="1">${tagChar}</text>
    <text x="86" y="58" fill="${inkColor}" font-family="Inter,Arial,Helvetica,sans-serif" font-weight="900" font-size="${fontSize}" letter-spacing="2.2">${name}</text>
    ${sub ? `<text x="88" y="86" fill="${accent}" font-family="Inter,Arial,Helvetica,sans-serif" font-weight="800" font-size="16" letter-spacing="4.5">${sub}</text>` : ""}
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
