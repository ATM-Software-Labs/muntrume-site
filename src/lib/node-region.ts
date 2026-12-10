/**
 * Domain-aware node detection: eu.muntru.me (AWS EU-North) vs muntru.me (Global Hub).
 */

export type RegionNode = "eu" | "global";

export interface NodeProfile {
  node: RegionNode;
  isEu: boolean;
  badge: string;
  timeZone: string;
  tzLabel: string;
  defaultLang: "es" | "auto";
  featuredTracks: string[];
  switchHref: string;
  switchLabel: string;
  capabilities: {
    deepSetupComparator: boolean;
    edgeStaticCache: boolean;
    fullOverlayBridge: boolean;
  };
}

export const EU_ENDURANCE_TRACKS = [
  "Barcelona-Catalunya",
  "Spa-Francorchamps",
  "Monza",
  "Nürburgring",
  "Le Mans",
  "Portimão",
];

export function isEuNode(hostname?: string): boolean {
  const host = (hostname || (typeof window !== "undefined" ? window.location.hostname : "")).toLowerCase();
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  if (host === "eu.muntru.me" || host.endsWith(".amplifyapp.com") || host.endsWith(".amplify.app")) {
    return true;
  }
  if (env.PUBLIC_REGION_NODE === "eu") return true;
  if (typeof window !== "undefined") {
    try {
      const q = new URLSearchParams(window.location.search).get("node");
      if (q === "eu") return true;
    } catch {}
  }
  return false;
}

export function detectRegionNode(hostname?: string): NodeProfile {
  const eu = isEuNode(hostname);

  if (eu) {
    return {
      node: "eu",
      isEu: true,
      badge: "NODO EU PRO · AWS eu-north-1",
      timeZone: "Europe/Madrid",
      tzLabel: "CET/CEST",
      defaultLang: "es",
      featuredTracks: EU_ENDURANCE_TRACKS,
      switchHref: "https://muntru.me/",
      switchLabel: "Portal Global (muntru.me)",
      capabilities: {
        deepSetupComparator: true,
        edgeStaticCache: true,
        fullOverlayBridge: true,
      },
    };
  }

  return {
    node: "global",
    isEu: false,
    badge: "GLOBAL HUB",
    timeZone: "UTC",
    tzLabel: "UTC",
    defaultLang: "auto",
    featuredTracks: [],
    switchHref: "https://eu.muntru.me/",
    switchLabel: "Saltar al Nodo EU Pro (eu.muntru.me)",
    capabilities: {
      deepSetupComparator: false,
      edgeStaticCache: false,
      fullOverlayBridge: false,
    },
  };
}
