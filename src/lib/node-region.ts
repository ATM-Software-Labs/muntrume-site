/**
 * Domain-aware node detection: eu.muntru.me (AWS EU-North) vs muntru.me (Global Hub).
 */

export type RegionNode = "eu" | "global";

export interface NodeProfile {
  node: RegionNode;
  badge: string;
  timeZone: string;
  tzLabel: string;
  defaultLang: "es" | "auto";
  featuredTracks: string[];
  switchHref: string;
  switchLabel: string;
}

export const EU_ENDURANCE_TRACKS = [
  "Barcelona-Catalunya",
  "Spa-Francorchamps",
  "Monza",
  "Nürburgring",
  "Le Mans",
  "Portimão",
];

export function detectRegionNode(hostname?: string): NodeProfile {
  const host = (hostname || (typeof window !== "undefined" ? window.location.hostname : "")).toLowerCase();
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const isEu = host === "eu.muntru.me" || host.endsWith(".amplify.app") || env.PUBLIC_REGION_NODE === "eu";

  if (isEu) {
    return {
      node: "eu",
      badge: "NODO EU · LOW LATENCY",
      timeZone: "Europe/Madrid",
      tzLabel: "CET/CEST",
      defaultLang: "es",
      featuredTracks: EU_ENDURANCE_TRACKS,
      switchHref: "https://muntru.me/",
      switchLabel: "Portal Global (muntru.me)",
    };
  }

  return {
    node: "global",
    badge: "GLOBAL HUB",
    timeZone: "UTC",
    tzLabel: "UTC",
    defaultLang: "auto",
    featuredTracks: [],
    switchHref: "https://eu.muntru.me/overlay/",
    switchLabel: "Nodo Europeo (eu.muntru.me/overlay)",
  };
}
