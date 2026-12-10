/**
 * Single source of truth for site links (see docs/content-map.md).
 * Internal links are root-relative so eu.muntru.me stays on eu; canonicals are built from CANONICAL_ORIGIN.
 */
import { getBuiltTrackSlugs, hasCarPage } from "./route-guards";

export const CANONICAL_ORIGIN = "https://muntru.me";

export const ROUTES = {
  about: "/about/",
  albums: "/albums/",
  app: "/app/",
  appInstall: "/app/install/",
  appMobile: "/app/mobile/",
  appVincular: "/app/vincular/",
  bop: "/bop/",
  calendar: "/calendar/",
  calendarSpecialEvents: "/calendar/special-events/",
  contact: "/contact/",
  cookies: "/cookies/",
  developers: "/developers/",
  emailPreferences: "/email-preferences/",
  garage: "/garage/",
  guides: "/guides/",
  home: "/",
  join: "/join/",
  legal: "/legal/",
  legalFuentes: "/legal/fuentes/",
  legalRetirada: "/legal/retirada/",
  login: "/login/",
  logros: "/logros/",
  noticias: "/noticias/",
  overlay: "/overlay/",
  paddock: "/paddock/",
  pilotos: "/pilotos/",
  pocket: "/pocket/",
  privacy: "/privacy/",
  recursos: "/recursos/",
  removeImage: "/remove-image/",
  series: "/series/",
  settings: "/settings/",
  setups: "/setups/",
  telemetry: "/telemetry/",
  terms: "/terms/",
  tracks: "/tracks/",
  wallpapers: "/wallpapers/",
};

export type RouteKey = keyof typeof ROUTES;

export const EXTERNAL = {
  ai: "https://ai.muntru.me/",
  skinsStudio: "https://skins.muntru.me/",
  support: "https://support.muntru.me/",
  forum: "https://forum.muntru.me/",
} as const;

const seg = (v: string): string => encodeURIComponent(String(v).trim());

/** Direct URL builders: every catalog item gets exactly one root-relative URL. */
export const linkTo = {
  setupCar: (carSlug: string): string => "/setups/" + seg(carSlug) + "/",
  setup: (carSlug: string, trackSlug: string): string => "/setups/" + seg(carSlug) + "/" + seg(trackSlug) + "/",
  skin: (slug: string): string => "/skins/" + seg(slug) + "/",
  skinStudio: (carFolder: string): string => "/skins/?car=" + seg(carFolder),
  wallpaperItem: (id: string): string => "/wallpapers/item/" + seg(id) + "/",
  wallpaperSeries: (seriesSlug: string): string => "/wallpapers/" + seg(seriesSlug) + "/",
  discordChannel: (slug: string): string => "/discord/" + seg(slug) + "/",
  resourceGroup: (groupId: string): string => "/recursos/#" + seg(groupId),
  series: (id: string): string => "/series/" + seg(id) + "/",
  car: (folder: string): string => "/car/" + seg(folder) + "/",
  track: (slug: string): string => "/tracks/" + seg(slug) + "/",
} as const;

/** Canonical (always muntru.me) for a root-relative path. */
export function canonicalFor(path: string): string {
  const p = path.startsWith("/") ? path : "/" + path;
  return CANONICAL_ORIGIN + p;
}

/** Guarded links: return null when the target page is not in the static build (avoids 404s). */
export function setupLinkIfBuilt(carSlug: string, trackSlug: string): string | null {
  return getBuiltTrackSlugs(carSlug).includes(trackSlug) ? linkTo.setup(carSlug, trackSlug) : null;
}
export function carLinkIfBuilt(folder: string): string | null {
  return hasCarPage(folder) ? linkTo.car(folder) : null;
}
