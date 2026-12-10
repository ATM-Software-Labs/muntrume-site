import type { APIRoute, GetStaticPaths } from "astro";
import type { CarMetadata } from "../../../../desktop/src/cars/catalog";
import { getCarSlug, getProgrammaticSetupCars } from "../../../lib/setups-seo";

export const prerender = true;

export const getStaticPaths: GetStaticPaths = () => {
  return getProgrammaticSetupCars().map((car) => {
    const slug = getCarSlug(car);
    return {
      params: { slug },
      props: { car, slug },
    };
  });
};

export const GET: APIRoute = ({ props }) => {
  const { car, slug } = props as { car: CarMetadata; slug: string };
  const payload = {
    slug,
    carFolder: car.carFolder,
    brand: car.brand,
    model: car.model,
    carClass: car.carClass,
    previewImg: car.previewImg || null,
    url: `/skins/${slug}/`,
    studioUrl: `/skins/?car=${encodeURIComponent(car.carFolder)}`,
    apiUrl: `/api/skins/${slug}.json`,
    formats: ["TGA", "PNG", "PSD"],
    specMap: true,
    localOnly: true,
  };

  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
