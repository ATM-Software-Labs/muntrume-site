import type { APIRoute } from "astro";
import { buildSetupRoutePairs, getProgrammaticSetupCars } from "../../../lib/setups-seo";
import { getWallpaperCatalog } from "../../../lib/wallpaper-catalog";
import discordData from "../../../data/discord-channels.json";
import { API_PAGES, biText } from "../../../lib/api-catalog";

export const prerender = true;

export const GET: APIRoute = async () => {
  const setupPairs = buildSetupRoutePairs();
  const skinCars = getProgrammaticSetupCars();
  const wallpapers = await getWallpaperCatalog();

  const body = {
    generated_at: new Date().toISOString(),
    source: "static-build",
    d1_reads: 0,
    endpoints: {
      setups: {
        count: setupPairs.length,
        index: "/api/setups/index.json",
        item_template: "/api/setups/{car}/{track}.json",
        frontend_template: "/setups/{car}/{track}/",
      },
      skins: {
        count: skinCars.length,
        index: "/api/skins/index.json",
        item_template: "/api/skins/{slug}.json",
        frontend_template: "/skins/{slug}/",
      },
      wallpapers: {
        count: wallpapers.items.length,
        index: "/api/wallpapers/index.json",
        item_template: "/api/wallpapers/{id}.json",
        frontend_template: "/wallpapers/item/{id}/",
      },
      discord: {
        count: discordData.channels.length,
        index: "/api/discord/index.json",
        item_template: "/api/discord/{slug}.json",
        frontend_template: "/discord/{slug}/",
      },
      index: { index: "/api/index.json" },
      calendar: { index: "/api/calendar/index.json" },
      schedules: {
        active: "/data/season_schedule_2027_s1.json",
        archive_2026s4: "/data/season_schedule_2026_s4.json",
        bop_2027s1: "/data/reddit-bop-2027s1.json",
      },
    },
    pages: API_PAGES.map((p) => ({ id: p.id, path: p.href, title: biText(p.tKey), description: biText(p.dKey) })),
  };

  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
