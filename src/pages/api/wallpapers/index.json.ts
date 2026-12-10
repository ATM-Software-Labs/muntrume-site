import type { APIRoute } from "astro";
import { absoluteWallpaperUrl, getWallpaperCatalog } from "../../../lib/wallpaper-catalog";

export const prerender = true;

export const GET: APIRoute = async () => {
  const catalog = await getWallpaperCatalog();
  const items = catalog.items.map((item) => ({
    id: item.id,
    title: item.title || item.model,
    brand: item.brand,
    model: item.model,
    carSlug: item.carSlug,
    carClass: item.carClass,
    circuit: item.circuit,
    seriesSlug: item.seriesSlug,
    seriesName: item.seriesName,
    img: item.img,
    absoluteImg: absoluteWallpaperUrl(item.img),
    url: `/wallpapers/item/${item.id}/`,
    seriesUrl: `/wallpapers/${item.seriesSlug}/`,
    apiUrl: `/api/wallpapers/${item.id}.json`,
  }));

  return new Response(JSON.stringify({ count: items.length, items }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
