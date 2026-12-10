import type { APIRoute, GetStaticPaths } from "astro";
import { buildSetupRoutePairs, getSetupTechSheet } from "../../../../lib/setups-seo";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = () => {
  return buildSetupRoutePairs().map(({ car, carSlug, track }) => ({
    params: { car: carSlug, track: track.slug },
    props: { car, carSlug, track },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { car, carSlug, track } = props as ReturnType<typeof buildSetupRoutePairs>[number];
  const sheet = getSetupTechSheet(car, track);

  const payload = {
    id: `${carSlug}/${track.slug}`,
    url: `/setups/${carSlug}/${track.slug}/`,
    apiUrl: `/api/setups/${carSlug}/${track.slug}.json`,
    syncUri: `mmtsync://sync?car=${encodeURIComponent(car.carFolder)}&track=${encodeURIComponent(track.slug)}`,
    car: {
      slug: carSlug,
      brand: car.brand,
      model: car.model,
      carFolder: car.carFolder,
      carClass: car.carClass,
      previewImg: car.previewImg || null,
    },
    track: {
      slug: track.slug,
      name: track.name,
      img: track.img || track.thumb || null,
    },
    sheet,
  };

  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
