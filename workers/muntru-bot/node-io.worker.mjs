/** Worker replacement for scripts/assistant/node-io.mjs (no filesystem): same exports, data bundled at build time. */
import { createMemoryStore, createSiteData as createSiteDataCore } from "../../scripts/assistant/core.mjs";
import knowledge from "../../discord-bot/knowledge.json";
import xSources from "../../assistant/config/x-sources.json";
import links from "virtual:site-links";

export const ROOT = "/";
export const loadSiteLinks = () => links;
export const loadKnowledge = () => knowledge;
export const loadXSources = () => xSources;
/** Last-good copies in the colo cache (no KV, 0 D1). */
export function cacheDisk() {
  const url = (k) => "https://muntru-bot-cache.invalid/" + encodeURIComponent(k);
  return {
    async read(k) { const r = await caches.default.match(url(k)); return r ? (await r.json()).data : null; },
    async write(k, data) { await caches.default.put(url(k), new Response(JSON.stringify({ data }), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=604800" } })); },
  };
}
export const fileDisk = () => cacheDisk();
export function createFileStore() { return createMemoryStore(); }
export function createSiteData(opts = {}) {
  const { cacheDir, ...rest } = opts;
  return createSiteDataCore({ ...rest, disk: rest.disk || cacheDisk() });
}
