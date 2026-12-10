import type { APIRoute } from "astro";
import { absoluteWallpaperUrl, getWallpaperCatalog } from "../../../lib/wallpaper-catalog";
import { linkTo } from "../../../lib/site-links";

export const prerender = true;

export const GET: APIRoute = async () => {
  const catalog = await getWallpaperCatalog();
  // Only point to series pages that exist in the static build; otherwise fall back to a filtered gallery URL.
  const builtSeries = new Set(catalog.series.map((s) => s.slug));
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
    url: linkTo.wallpaperItem(item.id),
    seriesUrl: builtSeries.has(item.seriesSlug) ? linkTo.wallpaperSeries(item.seriesSlug) : "/wallpapers/?q=" + encodeURIComponent(item.seriesName || item.seriesSlug),
    apiUrl: `/api/wallpapers/${item.id}.json`,
  }));

  return new Response(JSON.stringify({ count: items.length, items }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
