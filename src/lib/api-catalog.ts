/**
 * Single catalogue of the public static API (muntru.me/api/ page + /api/index.json).
 * Build-time only: no D1, no runtime fetches. Texts come from src/i18n/dict.mjs (ES/EN).
 */
import { dict } from "../i18n/dict.mjs";
import { ROUTES } from "./site-links";

type Dict = Record<string, { es?: string; en?: string }>;

export interface ApiEndpoint {
  id: string;
  path: string;
  tKey: string;
  dKey: string;
}

export interface ApiTemplate {
  id: string;
  path: string;
  tKey: string;
  dKey: string;
}

export interface ApiPage {
  id: string;
  href: string;
  tKey: string;
  dKey: string;
}

export const API_ENDPOINTS: ApiEndpoint[] = [
  { id: "index", path: "/api/index.json", tKey: "api.ep.index.t", dKey: "api.ep.index.d" },
  { id: "resources", path: "/api/resources/index.json", tKey: "api.ep.resources.t", dKey: "api.ep.resources.d" },
  { id: "setups", path: "/api/setups/index.json", tKey: "api.ep.setups.t", dKey: "api.ep.setups.d" },
  { id: "skins", path: "/api/skins/index.json", tKey: "api.ep.skins.t", dKey: "api.ep.skins.d" },
  { id: "wallpapers", path: "/api/wallpapers/index.json", tKey: "api.ep.wallpapers.t", dKey: "api.ep.wallpapers.d" },
  { id: "discord", path: "/api/discord/index.json", tKey: "api.ep.discord.t", dKey: "api.ep.discord.d" },
  { id: "calendar", path: "/api/calendar/index.json", tKey: "api.ep.calendar.t", dKey: "api.ep.calendar.d" },
];

export const API_TEMPLATES: ApiTemplate[] = [
  { id: "setup", path: "/api/setups/{car}/{track}.json", tKey: "api.tpl.setup.t", dKey: "api.tpl.setup.d" },
  { id: "skin", path: "/api/skins/{slug}.json", tKey: "api.tpl.skin.t", dKey: "api.tpl.skin.d" },
  { id: "wallpaper", path: "/api/wallpapers/{id}.json", tKey: "api.tpl.wallpaper.t", dKey: "api.tpl.wallpaper.d" },
  { id: "discord", path: "/api/discord/{slug}.json", tKey: "api.tpl.discord.t", dKey: "api.tpl.discord.d" },
];

export const API_PAGES: ApiPage[] = [
  { id: "docs", href: ROUTES.docs, tKey: "api.pg.docs.t", dKey: "api.pg.docs.d" },
  { id: "endurance", href: ROUTES.endurance, tKey: "api.pg.endurance.t", dKey: "api.pg.endurance.d" },
  { id: "calendar", href: ROUTES.calendar, tKey: "api.pg.calendar.t", dKey: "api.pg.calendar.d" },
  { id: "recursos", href: ROUTES.recursos, tKey: "api.pg.recursos.t", dKey: "api.pg.recursos.d" },
];

/** Spanish is the source; English comes from the dictionary. */
export function biText(key: string): { es: string; en: string } {
  const entry = (dict as Dict)[key];
  return { es: entry?.es ?? "", en: entry?.en ?? "" };
}
