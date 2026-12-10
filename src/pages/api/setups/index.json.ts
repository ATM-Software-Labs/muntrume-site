import type { APIRoute } from "astro";
import { buildSetupRoutePairs } from "../../../lib/setups-seo";

export const prerender = true;

export const GET: APIRoute = () => {
  const items = buildSetupRoutePairs().map(({ car, carSlug, track }) => ({
    id: `${carSlug}/${track.slug}`,
    car: `${car.brand} ${car.model}`,
    carFolder: car.carFolder,
    carClass: car.carClass,
    carSlug,
    track: track.name,
    trackSlug: track.slug,
    url: `/setups/${carSlug}/${track.slug}/`,
    apiUrl: `/api/setups/${carSlug}/${track.slug}.json`,
  }));

  return new Response(JSON.stringify({ count: items.length, items }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
