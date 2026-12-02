/**
 * Single Source of Truth for Muntrume Motorsport ecosystem metrics.
 * Consumed by Home (/), Garage (/garage), and App (/app) so counts never contradict.
 */
import catalog from "../../public/assets/data/catalog_index.json";
import desktopPkg from "../../desktop/package.json";
import { PILOTOS } from "./pilotos";

export interface SiteMetrics {
  driversCount: number;
  totalSetups: number;
  carsCount: number;
  circuitsCount: number;
  appVersion: string;
  currentSeason: string;
}

export const SITE_METRICS: SiteMetrics = {
  driversCount: PILOTOS.length,
  totalSetups: Number((catalog as { total_setups?: number }).total_setups || 0),
  carsCount: Array.isArray((catalog as { cars?: unknown[] }).cars) ? (catalog as { cars: unknown[] }).cars.length : 0,
  circuitsCount: Array.isArray((catalog as { circuits?: unknown[] }).circuits)
    ? (catalog as { circuits: unknown[] }).circuits.length
    : 0,
  appVersion: String(desktopPkg.version || "0.7.9"),
  currentSeason: "2026 S4",
};

export function formatMetricEs(n: number): string {
  return Number(n || 0).toLocaleString("es-ES");
}
