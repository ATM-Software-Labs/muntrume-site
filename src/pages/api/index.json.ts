import type { APIRoute } from "astro";
import { API_ENDPOINTS, API_PAGES, API_TEMPLATES, biText } from "../../lib/api-catalog";

export const prerender = true;

export const GET: APIRoute = () => {
  const body = {
    service: "muntrume-api",
    source: "static-build",
    d1_reads: 0,
    format: "application/json; charset=utf-8",
    region: "Global · EU",
    languages: ["es", "en"],
    health: "https://api.muntru.me/api/health",
    endpoints: API_ENDPOINTS.map((ep) => ({
      id: ep.id,
      method: "GET",
      path: ep.path,
      title: biText(ep.tKey),
      description: biText(ep.dKey),
    })),
    item_templates: API_TEMPLATES.map((t) => ({
      id: t.id,
      method: "GET",
      path: t.path,
      title: biText(t.tKey),
      description: biText(t.dKey),
    })),
    pages: API_PAGES.map((p) => ({
      id: p.id,
      path: p.href,
      title: biText(p.tKey),
      description: biText(p.dKey),
    })),
  };
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
