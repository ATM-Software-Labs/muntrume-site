/**
 * Muntrume Motorsport · Dedicated Cloudflare Worker for GET /api/pilotos.
 *
 * Completely separate from `workers/muntru-bot/` (0 impact on muntru-bot's 64 bindings/secrets limit).
 */
import pilotosSnapshot from "../../src/data/pilotos.json" with { type: "json" };
import { CACHE_CONTROL_HEADER, buildPilotosResponse } from "./normalizer.mjs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "https://muntru.me",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Accept, Content-Type",
};

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": CACHE_CONTROL_HEADER,
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname !== "/api/pilotos" && url.pathname !== "/api/pilotos/") {
      return jsonResponse({ ok: false, error: "Not found" }, 404, { "Cache-Control": "no-store" });
    }

    if (request.method !== "GET") {
      return jsonResponse({ ok: false, error: "Method not allowed" }, 405, { "Cache-Control": "no-store" });
    }

    const cache = typeof caches !== "undefined" ? caches.default : null;
    const cacheKey = new Request(url.toString(), { method: "GET" });

    if (cache) {
      const cached = await cache.match(cacheKey);
      if (cached) {
        try {
          const data = await cached.clone().json();
          if (data && data.ok) {
            return jsonResponse(
              { ...data, source: data.source === "fallback" ? "fallback" : "cache" },
              200,
              {
                "X-Pilotos-Cache": "HIT",
                "X-Data-Source": data.source === "fallback" ? "fallback" : "cache",
              },
            );
          }
        } catch {
          // ignore malformed cache entry and rebuild
        }
      }
    }

    const body = await buildPilotosResponse({
      env,
      fallbackDrivers: Array.isArray(pilotosSnapshot?.drivers) ? pilotosSnapshot.drivers : [],
      snapshotUpdated: pilotosSnapshot?.updated || null,
    });

    const response = jsonResponse(body, 200, {
      "X-Pilotos-Cache": "MISS",
      "X-Data-Source": body.source,
    });
    if (cache && ctx && typeof ctx.waitUntil === "function" && body.source === "iraceplan") {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }
    return response;
  },
};
