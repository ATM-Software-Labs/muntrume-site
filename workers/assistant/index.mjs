/**
 * Muntrume Assistant · Cloudflare Worker variant (READY, NOT DEPLOYED).
 * Same Fetch-style app as the Node server (scripts/assistant/http.mjs): /assistant/health, /assistant/chat, /assistant/news,
 * /assistant/api/*, /assistant/mcp, /assistant/telegram. No D1, no KV: site JSON and news are cached with caches.default.
 * Agenda/ICS feed need persistent storage and are only served by the Node process (the web page keeps its agenda locally).
 * Secrets (wrangler secret put): ASSISTANT_AI_BASE_URL, ASSISTANT_AI_API_KEY, [ASSISTANT_AI_MODEL], [ASSISTANT_API_TOKEN],
 * [ASSISTANT_MCP_TOKEN], [TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET], [X_BEARER_TOKEN].
 */
import { createEngine, createSiteData, createAi } from "../../scripts/assistant/core.mjs";
import { createHttpApp } from "../../scripts/assistant/http.mjs";
import { createTelegram } from "../../scripts/assistant/connectors.mjs";
import { createXFeed } from "../../scripts/assistant/x.mjs";
import knowledge from "../../discord-bot/knowledge.json";
import xSources from "../../assistant/config/x-sources.json";

/** Last-good copies in the colo cache (no KV). */
function cacheDisk() {
  const url = (k) => "https://assistant-cache.invalid/" + encodeURIComponent(k);
  return {
    async read(k) { const r = await caches.default.match(url(k)); return r ? (await r.json()).data : null; },
    async write(k, data) { await caches.default.put(url(k), new Response(JSON.stringify({ data }), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=604800" } })); },
  };
}
let svc = null;
function services(env) {
  if (svc) return svc;
  const disk = cacheDisk();
  const site = createSiteData({ origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me", disk, ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000 });
  const ai = createAi({ env });
  const news = createXFeed({ env, config: xSources, disk });
  const engine = createEngine({ env, site, knowledge, ai, news });
  const telegram = createTelegram({ env, engine, store: null });
  svc = { app: createHttpApp({ env, engine, store: null, telegram }) };
  return svc;
}
export default {
  async fetch(request, env) {
    // ai.muntru.me/asistente -> the static page on Pages (the existing AI studio at ai.muntru.me/ stays untouched)
    const url = new URL(request.url);
    if (url.pathname === "/asistente" || url.pathname.startsWith("/asistente/")) return Response.redirect((env.PUBLIC_SITE_ORIGIN || "https://muntru.me") + "/asistente/" + url.search, 302);
    const ip = request.headers.get("CF-Connecting-IP") || "0.0.0.0";
    const res = await services(env).app.handle(request, { ip });
    return res || new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "Content-Type": "application/json" } });
  },
};
