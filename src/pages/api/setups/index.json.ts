import type { APIRoute } from "astro";
import { buildSetupRoutePairs } from "../../../lib/setups-seo";
import manifest2027S1 from "../../../../public/data/setups-2027-s1-manifest.json";

export const prerender = true;

interface ManifestItem {
  id: string;
  file: string;
  setupHash: string;
  weeks?: number[];
}

export const GET: APIRoute = () => {
  const byId = new Map<string, ManifestItem>();
  for (const m of (manifest2027S1.items || []) as ManifestItem[]) {
    byId.set(m.id, m);
  }

  const items = buildSetupRoutePairs().map(({ car, carSlug, track }) => {
    const id = `${carSlug}/${track.slug}`;
    const sto = byId.get(id);
    return {
      id,
      car: `${car.brand} ${car.model}`,
      carFolder: car.carFolder,
      carClass: car.carClass,
      carSlug,
      track: track.name,
      trackSlug: track.slug,
      url: `/setups/${carSlug}/${track.slug}/`,
      apiUrl: `/api/setups/${carSlug}/${track.slug}.json`,
      stoUrl: sto ? sto.file : null,
      setupHash: sto ? sto.setupHash : null,
    };
  });

  return new Response(
    JSON.stringify({
      count: items.length,
      season2027S1: {
        totalRoadSetups: manifest2027S1.stats.totalRoadSetups,
        manifestUrl: "/data/setups-2027-s1-manifest.json",
        d1Reads: 0,
      },
      items,
    }),
    {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    }
  );
};
