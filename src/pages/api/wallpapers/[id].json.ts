import type { APIRoute, GetStaticPaths } from "astro";
import { absoluteWallpaperUrl, getWallpaperCatalog, type WallpaperItem } from "../../../lib/wallpaper-catalog";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = async () => {
  const catalog = await getWallpaperCatalog();
  return catalog.items.map((item) => ({
    params: { id: item.id },
    props: { item },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { item } = props as { item: WallpaperItem };
  const payload = {
    ...item,
    absoluteImg: absoluteWallpaperUrl(item.img),
    url: `/wallpapers/item/${item.id}/`,
    seriesUrl: `/wallpapers/${item.seriesSlug}/`,
    apiUrl: `/api/wallpapers/${item.id}.json`,
  };
  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
