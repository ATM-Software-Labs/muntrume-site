/**
 * Official iRacing Nose Emblem & Clean Number Plate Kits for MMT Skins Studio.
 * - ZERO white IMSA / IMSA GTP / WeatherTech boxes or PREVIEW watermarks.
 * - Places ONLY the official iRacing nose badge on the front/nose position when requested,
 *   plus optional clean iRacing number plates when explicitly toggled by the user.
 */

import type { LibraryDecalItem } from "./decals-library";
import type { DecalLayer, ZoneKey, ZoneRect } from "./types";

export type SeriesProfileId =
  | "gtp_iracing"
  | "lmp2_iracing"
  | "lmp3_iracing"
  | "gt3_iracing"
  | "pcup"
  | "ferrari_challenge"
  | "gt4_iracing"
  | "formula_f4"
  | "formula_f3"
  | "formula_sf"
  | "formula_club"
  | "tcr"
  | "production";

export interface CarSeriesProfile {
  id: SeriesProfileId;
  championshipName: string;
  kitButtonLabel: string;
  platesButtonLabel: string;
  useImsaOfficialLayer: boolean;
  seriesDecals: LibraryDecalItem[];
  plateHeader: string;
  plateFooter: string;
  plateHeaderColor: string;
  plateAccentColor: string;
  frontBadgeText: string;
  frontBadgeColor: string;
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Clean official-style iRacing nose emblem (transparent background, crisp motorsport silhouette,
 * zero white rectangular background blocks or IMSA/PREVIEW marks).
 */
export function makeOfficialIracingNoseBadgeSvg(): string {
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 72">` +
      `<polygon points="16,8 268,8 256,64 6,64" fill="#0b101b" fill-opacity="0.92" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2.5"/>` +
      `<polygon points="18,12 72,12 62,60 10,60" fill="#1d4ed8"/>` +
      `<polygon points="214,12 264,12 254,60 204,60" fill="#dc2626"/>` +
      `<text x="140" y="46" text-anchor="middle" font-family="'Arial Black','Inter',Impact,sans-serif" font-style="italic" font-weight="900" font-size="30" fill="#ffffff" letter-spacing="1.5">iRACING</text>` +
      `</svg>`,
  );
}

function makeCleanIracingPlateSvg(accent = "#dc2626"): string {
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 200">` +
      `<rect x="6" y="6" width="248" height="188" rx="10" fill="#0b101b" fill-opacity="0.9" stroke="#ffffff" stroke-opacity="0.4" stroke-width="4"/>` +
      `<rect x="6" y="6" width="248" height="38" rx="8" fill="#1d4ed8"/>` +
      `<rect x="130" y="6" width="124" height="38" rx="0" fill="${accent}"/>` +
      `<text x="130" y="31" text-anchor="middle" font-family="'Arial Black','Inter',sans-serif" font-style="italic" font-weight="900" font-size="18" fill="#ffffff" letter-spacing="1.6">iRACING</text>` +
      `</svg>`,
  );
}

export function makeCleanImsaBadgeSvg(variant: "light" | "emerald" = "light"): string {
  if (variant === "emerald") {
    return svgDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 104">` +
        `<polygon points="14,10 330,10 318,94 6,94" fill="#090d14" stroke="#00e699" stroke-width="4"/>` +
        `<polygon points="18,14 50,14 40,90 10,90" fill="#00e699"/>` +
        `<polygon points="54,14 68,14 58,90 44,90" fill="#dc2626"/>` +
        `<text x="192" y="59" text-anchor="middle" fill="#ffffff" font-family="'Arial Black','Inter',Arial,sans-serif" font-style="italic" font-weight="900" font-size="46" letter-spacing="5">IMSA</text>` +
        `<text x="192" y="82" text-anchor="middle" fill="#00e699" font-family="'Inter',Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">ENDURANCE · MMT</text>` +
        `</svg>`,
    );
  }
  return svgDataUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 340 104">` +
      `<polygon points="14,10 330,10 318,94 6,94" fill="#0b1120" fill-opacity="0.9" stroke="#ffffff" stroke-width="3.5"/>` +
      `<polygon points="18,14 48,14 38,90 10,90" fill="#dc2626"/>` +
      `<polygon points="52,14 68,14 58,90 42,90" fill="#2563eb"/>` +
      `<text x="192" y="59" text-anchor="middle" fill="#ffffff" font-family="'Arial Black','Inter',Arial,sans-serif" font-style="italic" font-weight="900" font-size="46" letter-spacing="5">IMSA</text>` +
      `<text x="192" y="82" text-anchor="middle" fill="#cbd5e1" font-family="'Inter',Arial,sans-serif" font-weight="800" font-size="13" letter-spacing="5">SPORTSCAR SERIES</text>` +
      `</svg>`,
  );
}

export function getCarSeriesProfile(carSlug: string, category?: string): CarSeriesProfile {
  const s = (carSlug || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const irNoseItem: LibraryDecalItem = {
    id: "ser-iracing-nose",
    label: "iRacing Oficial (Morro)",
    group: "series",
    defaultScale: 0.052,
    src: makeOfficialIracingNoseBadgeSvg(),
  };
  const imsaLightItem: LibraryDecalItem = {
    id: "ser-imsa-kit-light",
    label: "IMSA (Claro)",
    group: "series",
    defaultScale: 0.085,
    src: makeCleanImsaBadgeSvg("light"),
  };
  const imsaEmeraldItem: LibraryDecalItem = {
    id: "ser-imsa-kit-emerald",
    label: "IMSA (Oscuro / Esmeralda)",
    group: "series",
    defaultScale: 0.085,
    src: makeCleanImsaBadgeSvg("emerald"),
  };

  const makeProfile = (id: SeriesProfileId, className: string, accent = "#dc2626", includeImsa = false): CarSeriesProfile => ({
    id,
    championshipName: includeImsa ? `IMSA / iRacing · ${className}` : `iRacing Official · ${className}`,
    kitButtonLabel: "Distintivo iRacing (Morro)",
    platesButtonLabel: "Placas Dorsales iRacing",
    useImsaOfficialLayer: false,
    plateHeader: "iRACING",
    plateFooter: className.toUpperCase(),
    plateHeaderColor: "#1d4ed8",
    plateAccentColor: accent,
    frontBadgeText: "iRACING",
    frontBadgeColor: "#0b101b",
    seriesDecals: includeImsa ? [irNoseItem, imsaLightItem, imsaEmeraldItem] : [irNoseItem],
  });

  if (/porsche992cup|992.*cup|911.*cup/.test(s)) return makeProfile("pcup", "Porsche Cup", "#dc2626", true);
  if (/296challenge|challenge/.test(s)) return makeProfile("ferrari_challenge", "Challenge", "#dc2626", true);
  if (/963|499p|bmwlmdh|cadillac.*gtp|vseries|arx06|valkyrie/.test(s) || c.includes("gtp") || c.includes("hypercar")) {
    return makeProfile("gtp_iracing", "GTP Prototype", "#dc2626", true);
  }
  if (/p217|lmp2/.test(s)) return makeProfile("lmp2_iracing", "LMP2 Prototype", "#2563eb", true);
  if (/jsp320|lmp3/.test(s)) return makeProfile("lmp3_iracing", "LMP3 Prototype", "#f97316", true);
  if (/gt4/.test(s)) return makeProfile("gt4_iracing", "GT4 Series", "#00e699", true);
  if (/formulair04|ir04/.test(s)) return makeProfile("formula_f4", "Formula iR-04", "#ef4444");
  if (/dallaraf3|f312/.test(s)) return makeProfile("formula_f3", "Formula F3", "#dc2626");
  if (/superformula|sf23|lights324/.test(s)) return makeProfile("formula_sf", "Super Formula", "#dc2626");
  if (/raygr|formulavee|formula|indy|ir18|lotus/.test(s) || c.includes("fórmula") || c.includes("formula")) {
    return makeProfile("formula_club", "Open-Wheel", "#16a34a");
  }
  if (/elantra|rs3lms|civictyper|tcr|veloster/.test(s)) return makeProfile("tcr", "Touring Car", "#ea580c", true);
  if (/mx5|gr86|bmwm2/.test(s) || c.includes("producción")) return makeProfile("production", "Production Sim-Lab", "#dc2626", true);
  return makeProfile("gt3_iracing", "GT3 Series", "#dc2626", true);
}

export function buildChampionshipKitLayers(
  profile: CarSeriesProfile,
  carName: string,
  zones: Record<ZoneKey, ZoneRect>,
  layerId: string,
): DecalLayer[] {
  const hood = zones.hood || { x: 0.14, y: 0.48, w: 0.28, h: 0.22 };
  const roof = zones.roof || { x: 0.42, y: 0.48, w: 0.24, h: 0.22 };
  const frontB = zones.frontBumper || { x: 0.04, y: 0.03, w: 0.44, h: 0.16 };
  const isHorizNoseLeft = hood.x + hood.w * 0.5 < roof.x + roof.w * 0.5 - 0.04;
  const isHorizNoseRight = hood.x + hood.w * 0.5 > roof.x + roof.w * 0.5 + 0.04;

  // Nose badge ONLY (replaces former IMSA / IMSA GTP front block with clean official iRacing badge)
  if (!layerId.endsWith("series_blocks")) {
    const noseX = isHorizNoseLeft
      ? hood.x + hood.w * 0.14
      : isHorizNoseRight
        ? hood.x + hood.w * 0.86
        : frontB.x + frontB.w * 0.5;
    const noseY = isHorizNoseLeft || isHorizNoseRight ? hood.y + hood.h * 0.5 : frontB.y + frontB.h * 0.52;
    const noseRot = isHorizNoseLeft ? 90 : isHorizNoseRight ? -90 : 0;
    return [
      {
        id: layerId,
        name: `Distintivo iRacing Morro (${carName})`,
        kind: "custom",
        dataUrl: makeOfficialIracingNoseBadgeSvg(),
        color: "#ffffff",
        x: noseX,
        y: noseY,
        scale: 0.048,
        rotation: noseRot,
        opacity: 1,
        mirrorX: false,
        zoneHint: isHorizNoseLeft || isHorizNoseRight ? "hood" : "frontBumper",
      },
    ];
  }

  // Optional clean iRacing side number plates (zero white IMSA/WeatherTech blocks)
  const sideL = zones.leftSide || { x: 0.25, y: 0.72, w: 0.5, h: 0.16 };
  const sideR = zones.rightSide || { x: 0.25, y: 0.24, w: 0.5, h: 0.16 };
  const plateUrl = makeCleanIracingPlateSvg(profile.plateAccentColor);
  return [
    {
      id: layerId,
      name: `Placa Dorsal iRacing Izq. (${carName})`,
      kind: "custom",
      dataUrl: plateUrl,
      color: "#ffffff",
      x: sideL.x + sideL.w * 0.48,
      y: sideL.y + sideL.h * 0.52,
      scale: 0.054,
      rotation: 0,
      opacity: 1,
      mirrorX: false,
      zoneHint: "leftSide",
    },
    {
      id: `${layerId}-right`,
      name: `Placa Dorsal iRacing Der. (${carName})`,
      kind: "custom",
      dataUrl: plateUrl,
      color: "#ffffff",
      x: sideR.x + sideR.w * 0.48,
      y: sideR.y + sideR.h * 0.48,
      scale: 0.054,
      rotation: 180,
      opacity: 1,
      mirrorX: false,
      zoneHint: "rightSide",
    },
  ];
}
