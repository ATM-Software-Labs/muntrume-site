/**
 * Muntrume Motorsport · Official Sponsors & Partners Registry (muntru.me/sponsors).
 * Supports adding future sponsors by tier (`principal` | `tecnico` | `comunidad`) without touching layout code.
 */

export type SponsorTier = "principal" | "tecnico" | "comunidad";

export interface SponsorEntry {
  id: string;
  name: string;
  tier: SponsorTier;
  badge: string;
  tagline: string;
  description: string;
  highlights: string[];
  url: string;
  rel: string;
  transparencyNote: string;
  ctaLabel: string;
  secondaryCta?: {
    label: string;
    href: string;
  };
  logos: {
    darkSvg: string;
    darkPngFallback: string;
    lightSvg: string;
    width: number;
    height: number;
    alt: string;
  };
}

export interface FutureSponsorSlot {
  id: string;
  tier: SponsorTier;
  badge: string;
  title: string;
  description: string;
}

export const OFFICIAL_SPONSORS: SponsorEntry[] = [
  {
    id: "liveryhaus",
    name: "Liveryhaus",
    tier: "principal",
    badge: "Partner Oficial",
    tagline: "Recursos gráficos de motorsport, packs verificados e integración nativa en Skins Studio.",
    description:
      "Liveryhaus colabora con Muntrume Motorsport aportando activos oficiales verificados, recursos de diseño de liveries e integración nativa dentro de skins.muntru.me con validación UV local.",
    highlights: [
      "Catálogo oficial integrado en skins.muntru.me con contraste automático por luminancia UV.",
      "Activos vectoriales SVG y PNG con canal alfa verificado y margen de seguridad >= 15 %.",
      "Compatible al 100 % con flujos locales para iRacing y Trading Paints.",
    ],
    url: "https://liveryhaus.app/muntrume",
    rel: "noopener noreferrer sponsored",
    transparencyNote: "Enlace de patrocinio / afiliado oficial",
    ctaLabel: "Visitar Liveryhaus ↗",
    secondaryCta: {
      label: "Usar en Skins Studio",
      href: "https://skins.muntru.me/?sponsor=liveryhaus",
    },
    logos: {
      darkSvg: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.svg",
      darkPngFallback: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-white-and-coral.png",
      lightSvg: "/assets/sponsors/liveryhaus/1-wordmark/liveryhaus-cuts-and-lines-ink-and-coral.svg",
      width: 480,
      height: 63,
      alt: "Liveryhaus — Partner Oficial de Muntrume Motorsport",
    },
  },
];

export const FUTURE_SPONSOR_SLOTS: FutureSponsorSlot[] = [
  {
    id: "slot-tecnico",
    tier: "tecnico",
    badge: "Disponible · Partner Técnico",
    title: "Hardware, telemetría o software de simracing",
    description:
      "Integración directa en guías de setups, comparativas técnicas, overlays MMT Sync y mención en nuestra flota oficial de iRacing.",
  },
  {
    id: "slot-equipo",
    tier: "comunidad",
    badge: "Disponible · Partner de Equipo",
    title: "Presencia en liveries oficiales y eventos endurance",
    description:
      "Espacio dedicado en los coches de Muntrume Motorsport (GT3, GT4, Porsche Cup y 24H), página de equipo y retransmisiones.",
  },
];
