/**
 * Muntru Hub · Shared Race Strategy Calculators & Ecosystem Links.
 * Pure, zero-dependency helpers usable across muntru.me and Muntru Bot.
 * Explicit assumptions: calculations are estimates derived strictly from user inputs.
 */

import { OFFICIAL_BRAND, OFFICIAL_SOCIAL } from "./social-links";

export interface FuelPlanInput {
  raceMinutes: number;
  avgLapSeconds: number;
  fuelPerLapLiters: number;
  tankCapacityLiters: number;
  marginPercent?: number;
}

export interface FuelPlanResult {
  estimatedLaps: number;
  baseFuelLiters: number;
  recommendedFuelLiters: number;
  pitStops: number;
  marginPercent: number;
  note: string;
}

export function calculateFuelPlan(input: FuelPlanInput): FuelPlanResult {
  const raceSec = Math.max(1, input.raceMinutes * 60);
  const lapSec = Math.max(1, input.avgLapSeconds);
  const fuelPerLap = Math.max(0.01, input.fuelPerLapLiters);
  const tank = Math.max(1, input.tankCapacityLiters);
  const marginPct = typeof input.marginPercent === "number" ? Math.max(0, input.marginPercent) : 5;

  const estimatedLaps = Math.ceil(raceSec / lapSec);
  const baseFuelLiters = Number((estimatedLaps * fuelPerLap).toFixed(2));
  const recommendedFuelLiters = Number((baseFuelLiters * (1 + marginPct / 100)).toFixed(2));
  const pitStops = Math.max(0, Math.ceil(recommendedFuelLiters / tank) - 1);

  return {
    estimatedLaps,
    baseFuelLiters,
    recommendedFuelLiters,
    pitStops,
    marginPercent: marginPct,
    note: "Estimacion calculada exclusivamente con los parametros introducidos (incluye margen de seguridad).",
  };
}

export function convertUnits(value: number, kind: "kmh_to_mph" | "mph_to_kmh" | "l_to_gal" | "gal_to_l" | "c_to_f" | "f_to_c" | "bar_to_psi" | "psi_to_bar"): number {
  switch (kind) {
    case "kmh_to_mph": return Number((value * 0.621371).toFixed(2));
    case "mph_to_kmh": return Number((value / 0.621371).toFixed(2));
    case "l_to_gal": return Number((value * 0.264172).toFixed(2));
    case "gal_to_l": return Number((value / 0.264172).toFixed(2));
    case "c_to_f": return Number(((value * 9) / 5 + 32).toFixed(1));
    case "f_to_c": return Number((((value - 32) * 5) / 9).toFixed(1));
    case "bar_to_psi": return Number((value * 14.5038).toFixed(2));
    case "psi_to_bar": return Number((value / 14.5038).toFixed(2));
  }
}

export const MUNTRU_HUB_LINKS = {
  brand: OFFICIAL_BRAND.name,
  home: "https://muntru.me/",
  official: "https://muntru.me/official/",
  skins: "https://skins.muntru.me/",
  skinsGuide: "https://skins.muntru.me/guide/",
  overlay: "https://muntru.me/overlay/",
  overlayBrands: "https://muntru.me/overlay/brands/",
  setups: "https://muntru.me/setups/",
  garage: "https://muntru.me/garage/",
  docs: "https://docs.muntru.me/",
  ai: "https://ai.muntru.me/",
  app: "https://app.muntru.me/",
  bot: "https://bot.muntru.me/health",
  apiMeta: "https://api.muntru.me/v1/meta",
  discord: OFFICIAL_SOCIAL.discord.url,
  instagram: OFFICIAL_SOCIAL.instagram.url,
  garage61: OFFICIAL_SOCIAL.garage61.url,
} as const;
