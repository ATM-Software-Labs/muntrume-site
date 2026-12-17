/**
 * Single source of truth for site links (see docs/content-map.md).
 * Internal links are root-relative so eu.muntru.me stays on eu; canonicals are built from CANONICAL_ORIGIN.
 */
import { getBuiltTrackSlugs, hasCarPage } from "./route-guards";

export const CANONICAL_ORIGIN = "https://muntru.me";

export const ROUTES = {
  about: "/about/",
  admin: "/admin/",
  adminGallery: "/admin/gallery/",
  ai: "/ai/",
  aiDocs: "/ai-docs/",
  aiDocsApi: "/ai-docs/api/",
  aiDocsArtefactos: "/ai-docs/artefactos/",
  aiDocsMmtSync: "/ai-docs/mmt-sync/",
  aiDocsModelos: "/ai-docs/modelos/",
  aiDocsSeguridad: "/ai-docs/seguridad/",
  aiDocsSeoLlms: "/ai-docs/seo-llms/",
  albums: "/albums/",
  api: "/api/",
  app: "/app/",
  asistente: "/asistente/",
  appAvanzado: "/app/avanzado/",
  appComparativa: "/app/comparativa/",
  appInstall: "/app/install/",
  appMobile: "/app/mobile/",
  appVincular: "/app/vincular/",
  avisoLegal: "/aviso-legal/",
  bop: "/bop/",
  bot: "/bot/",
  botPrivacy: "/bot/privacy/",
  botTerms: "/bot/terms/",
  calendar: "/calendar/",
  calendarContent: "/calendar/content/",
  calendarSpecialEvents: "/calendar/special-events/",
  cars: "/cars/",
  chat: "/chat/",
  circuits: "/circuits/",
  contact: "/contact/",
  cookies: "/cookies/",
  developers: "/developers/",
  discord: "/discord/",
  docs: "/docs/",
  drivers: "/drivers/",
  emailPreferences: "/email-preferences/",
  endurance: "/endurance/",
  gallery: "/gallery/",
  garage: "/garage/",
  guides: "/guides/",
  home: "/",
  join: "/join/",
  legal: "/legal/",
  legalFuentes: "/legal/fuentes/",
  legalRetirada: "/legal/retirada/",
  login: "/login/",
  logros: "/logros/",
  mail: "/mail/",
  news: "/news/",
  noticias: "/noticias/",
  overlay: "/overlay/",
  overlayBrands: "/overlay/brands/",
  paddock: "/paddock/",
  paddockActividad: "/paddock/actividad/",
  paddockMarca: "/paddock/marca/",
  marca: "/marca/",
  paddockPass: "/paddock/pass/",
  paddockSala: "/paddock/sala/",
  pilotos: "/pilotos/",
  pocket: "/pocket/",
  privacidad: "/privacidad/",
  privacy: "/privacy/",
  recursos: "/recursos/",
  removeImage: "/remove-image/",
  retirada: "/retirada/",
  rewards: "/rewards/",
  series: "/series/",
  settings: "/settings/",
  setupBuilder: "/setup-builder/",
  setups: "/setups/",
  setupsExplorer: "/setups/explorer/",
  skins: "/skins/",
  supportNew: "/support/new/",
  telemetry: "/telemetry/",
  terminos: "/terminos/",
  terms: "/terms/",
  tracks: "/tracks/",
  wallpapers: "/wallpapers/",
};

export type RouteKey = keyof typeof ROUTES;

export const EXTERNAL = {
  ai: "https://ai.muntru.me/",
  api: "https://api.muntru.me/",
  bot: "https://bot.muntru.me/",
  botInvite: "https://discord.com/oauth2/authorize?client_id=1581452035994292278&permissions=274878286912&scope=bot%20applications.commands",
  docs: "https://docs.muntru.me/",
  skinsStudio: "https://skins.muntru.me/",
  support: "https://support.muntru.me/",
  forum: "https://forum.muntru.me/",
} as const;

type Seg = string | number;
const seg = (v: Seg): string => encodeURIComponent(String(v).trim());

/** Appends ?k=v (skips empty values). */
export function withQuery(path: string, params: Record<string, Seg | null | undefined>): string {
  const q = Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && String(v) !== "")
    .map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(String(v)))
    .join("&");
  return q ? path + (path.includes("?") ? "&" : "?") + q : path;
}
/** Appends #hash. */
export function withHash(path: string, hash: string): string {
  return path + "#" + hash.replace(/^#/, "");
}

/** Direct URL builders: every catalog item gets exactly one root-relative URL. */
export const linkTo = {
  setupCar: (carSlug: Seg): string => "/setups/" + seg(carSlug) + "/",
  setup: (carSlug: Seg, trackSlug: Seg): string => "/setups/" + seg(carSlug) + "/" + seg(trackSlug) + "/",
  skin: (slug: Seg): string => "/skins/" + seg(slug) + "/",
  skinStudio: (carFolder: Seg): string => "/skins/?car=" + seg(carFolder),
  wallpaperItem: (id: Seg): string => "/wallpapers/item/" + seg(id) + "/",
  wallpaperSeries: (seriesSlug: Seg): string => "/wallpapers/" + seg(seriesSlug) + "/",
  discordChannel: (slug: Seg): string => "/discord/" + seg(slug) + "/",
  resourceGroup: (groupId: Seg): string => "/recursos/#" + seg(groupId),
  series: (id: Seg): string => "/series/" + seg(id) + "/",
  car: (folder: Seg): string => "/car/" + seg(folder) + "/",
  track: (slug: Seg): string => "/tracks/" + seg(slug) + "/",
  driver: (slug: Seg): string => "/drivers/" + seg(slug) + "/",
  doc: (slug?: Seg, lang: "es" | "en" = "es"): string => "/docs/" + (lang === "en" ? "en/" : "") + (slug ? seg(slug) + "/" : ""),
  driverCard: (slug: Seg): string => "/d/" + seg(slug) + "/",
  logro: (slug: Seg): string => "/logros/" + seg(slug) + "/",
  specialEvent: (slug: Seg): string => "/calendar/special-events/" + seg(slug) + "/",
  brand: (slug: Seg): string => "/" + seg(slug) + "/",
  contact: (to: Seg): string => withQuery(ROUTES.contact, { to }),
  login: (next: string): string => withQuery(ROUTES.login, { next }),
  garage: (q: { car?: Seg; track?: Seg; q?: Seg }): string => withQuery(ROUTES.garage, q),
  gallery: (q: { car?: Seg }): string => withQuery(ROUTES.gallery, q),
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
