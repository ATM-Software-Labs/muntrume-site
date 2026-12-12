/** Node glue: builds every assistant service from env and adapts node:http to the Fetch-style app. */
import http from "node:http";
import path from "node:path";
import { createEngine, createAi } from "./core.mjs";
import { createSiteData, createFileStore, loadKnowledge, loadSiteLinks, loadXSources, fileDisk, ROOT } from "./node-io.mjs";
import { createXFeed } from "./x.mjs";
import { createHttpApp } from "./http.mjs";
import { createTelegram, createWebhooks, createDigest, dispatchReminders } from "./connectors.mjs";

export function defaultDataDir(env) { return env.ASSISTANT_DATA_DIR || path.join(ROOT, "discord-bot", "data"); }

export function buildServices(env = process.env, { store, fetchImpl = globalThis.fetch, now = () => Date.now(), site, knowledge, links, news } = {}) {
  const dataDir = defaultDataDir(env);
  store = store || createFileStore(dataDir);
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  site = site || createSiteData({ origin, fetchImpl, now, ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000, cacheDir: dataDir });
  const ai = createAi({ env, fetchImpl, now });
  news = news || createXFeed({ env, config: loadXSources(), fetchImpl, now, disk: fileDisk(dataDir) });
  const engine = createEngine({ env, site, knowledge: knowledge || loadKnowledge(), links: links || loadSiteLinks(), now, fetchImpl, ai, news });
  const telegram = createTelegram({ env, engine, store, fetchImpl, now });
  const webhooks = createWebhooks({ env, fetchImpl });
  const digest = createDigest({ env, engine, store, webhooks, telegram, now });
  const app = createHttpApp({ env, engine, store, telegram, now });
  return { store, site, ai, news, engine, telegram, webhooks, digest, app, dataDir };
}

/** node:http handler for /assistant/* (returns false when the path is not ours). */
export function nodeHandler(app, env = {}) {
  return async (req, res) => {
    if (!String(req.url || "").startsWith("/assistant")) return false;
    const chunks = [];
    let size = 0;
    for await (const c of req) { size += c.length; if (size > 64 * 1024) { res.writeHead(413).end(); return true; } chunks.push(c); }
    const fwd = env.ASSISTANT_TRUST_PROXY === "1" ? String(req.headers["cf-connecting-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim() : "";
    const ip = fwd || req.socket.remoteAddress || "0.0.0.0";
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
    const method = req.method || "GET";
    const request = new Request("http://localhost" + req.url, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : Buffer.concat(chunks) });
    const response = await app.handle(request, { ip });
    if (!response) return false;
    const out = {};
    response.headers.forEach((v, k) => { out[k] = v; });
    res.writeHead(response.status, out);
    res.end(Buffer.from(await response.arrayBuffer()));
    return true;
  };
}

/** Background jobs: Telegram long-poll (no webhook secret), Telegram reminders, Monday digest. */
export function startBackground(svc, env = process.env) {
  const timers = [];
  if (svc.telegram.enabled && !svc.telegram.webhookMode) svc.telegram.poll().catch(() => {});
  timers.push(setInterval(() => { dispatchReminders({ store: svc.store, telegram: svc.telegram }).catch(() => {}); }, 60000));
  if (svc.digest.enabled) timers.push(setInterval(() => { svc.digest.tick().catch(() => {}); }, 10 * 60000));
  for (const t of timers) t.unref?.();
  return () => timers.forEach(clearInterval);
}

export function serveAssistant(env = process.env, svc = buildServices(env)) {
  const port = Number(env.ASSISTANT_PORT) || 8788;
  const handler = nodeHandler(svc.app, env);
  const server = http.createServer(async (req, res) => {
    try { if (!(await handler(req, res))) res.writeHead(404, { "Content-Type": "application/json" }).end('{"error":"not_found"}'); }
    catch { if (!res.headersSent) res.writeHead(500).end(); }
  });
  startBackground(svc, env);
  server.listen(port, () => console.log("[assistant] listening on :" + port + " (/assistant/health, /assistant/chat" + (svc.ai.enabled() ? ", AI on" : ", local mode") + ")"));
  return server;
}
