import type { APIRoute, GetStaticPaths } from "astro";
import { absoluteWallpaperUrl, getWallpaperCatalog, type WallpaperItem } from "../../../lib/wallpaper-catalog";
import { linkTo } from "../../../lib/site-links";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = async () => {
  const catalog = await getWallpaperCatalog();
  const builtSeries = new Set(catalog.series.map((s) => s.slug));
  return catalog.items.map((item) => ({
    params: { id: item.id },
    props: { item, hasSeriesPage: builtSeries.has(item.seriesSlug) },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { item, hasSeriesPage } = props as { item: WallpaperItem; hasSeriesPage: boolean };
  const payload = {
    ...item,
    absoluteImg: absoluteWallpaperUrl(item.img),
    url: linkTo.wallpaperItem(item.id),
    seriesUrl: hasSeriesPage ? linkTo.wallpaperSeries(item.seriesSlug) : "/wallpapers/?q=" + encodeURIComponent(item.seriesName || item.seriesSlug),
    apiUrl: `/api/wallpapers/${item.id}.json`,
  };
  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
