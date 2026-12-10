import type { APIRoute } from "astro";
import { getCarSlug, getProgrammaticSetupCars } from "../../../lib/setups-seo";

export const prerender = true;

export const GET: APIRoute = () => {
  const items = getProgrammaticSetupCars().map((car) => {
    const slug = getCarSlug(car);
    return {
      slug,
      carFolder: car.carFolder,
      brand: car.brand,
      model: car.model,
      carClass: car.carClass,
      previewImg: car.previewImg || null,
      url: `/skins/${slug}/`,
      studioUrl: `/skins/?car=${encodeURIComponent(car.carFolder)}`,
      apiUrl: `/api/skins/${slug}.json`,
    };
  });

  return new Response(JSON.stringify({ count: items.length, items }), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
