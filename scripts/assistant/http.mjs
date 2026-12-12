/**
 * HTTP surface of Muntrume Assistant, written against the Fetch API (Request -> Response) so the same code runs in
 * Node (assistant:serve / discord:serve) and in the Worker variant (workers/assistant/). Pure module.
 *
 *   GET  /assistant/health                 public: { ok, ai, mode } (never secrets)
 *   GET  /assistant/news                   public community news (X connector; CORS + per-IP rate limit)
 *   POST /assistant/chat                   public (CORS allowlist + per-IP rate limit + caps): { message, profile, history }
 *   GET  /assistant/ics/<token>.ics        per-user calendar feed (ASSISTANT_FEED_SECRET)
 *   *    /assistant/api/...                inbound API for integrations (Authorization: Bearer ASSISTANT_API_TOKEN)
 *   POST /assistant/mcp                    MCP over HTTP (Bearer ASSISTANT_MCP_TOKEN, or ASSISTANT_API_TOKEN)
 *   POST /assistant/telegram               Telegram webhook (X-Telegram-Bot-Api-Secret-Token = TELEGRAM_WEBHOOK_SECRET)
 */
import { cleanText, buildIcs, verifyFeedToken, safeEqual, ASSISTANT_NAME, TIP_TOPICS, CLASSES } from "./core.mjs";
import { createMcp, agendaOps, parseStart } from "./mcp.mjs";

export const DEFAULT_ORIGINS = ["https://muntru.me", "https://www.muntru.me", "https://eu.muntru.me", "https://ai.muntru.me"];
export function allowedOrigin(origin, env = {}) {
  if (!origin) return null;
  const extra = String(env.ASSISTANT_CORS_ORIGINS || "").split(/[\s,]+/).filter(Boolean);
  if (DEFAULT_ORIGINS.includes(origin) || extra.includes(origin)) return origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(origin)) return origin;
  return null;
}
const has = (env, k) => typeof env[k] === "string" && env[k].trim() !== "";

export function createHttpApp({ env = {}, engine, store = null, telegram = null, now = () => Date.now() }) {
  const mcp = createMcp({ engine, store, env, now });
  const agenda = store ? agendaOps({ store, env, now }) : null;
  const hits = new Map();
  const perHour = () => Number(env.ASSISTANT_WEB_RATE_PER_HOUR) || 30;
  const maxBody = 16 * 1024;
  function limited(ip) {
    const list = (hits.get(ip) || []).filter((t) => now() - t < 3600000);
    if (list.length >= perHour()) { hits.set(ip, list); return true; }
    list.push(now()); hits.set(ip, list);
    if (hits.size > 5000) for (const k of hits.keys()) { hits.delete(k); if (hits.size < 4000) break; }
    return false;
  }
  function cors(request) {
    const o = allowedOrigin(request.headers.get("Origin"), env);
    return o ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "600", Vary: "Origin" } : { Vary: "Origin" };
  }
  const json = (request, status, data, extra = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...cors(request), ...extra } });
  const bearer = (request, token) => { const h = request.headers.get("Authorization") || ""; return !!token && h.startsWith("Bearer ") && safeEqual(h.slice(7).trim(), token); };
  async function body(request) {
    const raw = await request.text();
    if (raw.length > maxBody) return { tooBig: true };
    try { return { data: JSON.parse(raw || "{}") }; } catch { return { bad: true }; }
  }

  async function chat(request, ip) {
    if (request.headers.get("Origin") && !allowedOrigin(request.headers.get("Origin"), env)) return json(request, 403, { error: "origin_not_allowed" });
    if (limited("ip:" + ip)) return json(request, 429, { error: "rate_limited" }, { "Retry-After": "600" });
    const b = await body(request);
    if (b.tooBig) return json(request, 413, { error: "too_large" });
    if (b.bad || !b.data || typeof b.data.message !== "string") return json(request, 400, { error: "bad_request" });
    const p = b.data.profile && typeof b.data.profile === "object" ? b.data.profile : {};
    const profile = { name: cleanText(p.name, 40), cls: p.cls || p.class, car: cleanText(p.car, 80), carName: cleanText(p.carName, 80), tz: cleanText(p.tz, 60), lang: p.lang };
    const history = Array.isArray(b.data.history) ? b.data.history.slice(-6) : [];
    const r = await engine.reply({ key: "ip:" + ip, profile, text: b.data.message, history });
    return json(request, 200, { reply: r.text, source: r.source });
  }

  async function newsPayload(url) {
    const feed = engine.newsFeed;
    if (!feed || !feed.enabled) return { enabled: false, items: [] };
    const q = (k) => url.searchParams.get(k) || "";
    const items = await feed.latest({ sim: cleanText(q("sim"), 20), type: cleanText(q("type"), 10), limit: Math.min(30, Number(q("limit")) || 12) });
    return { enabled: true, items: items.map(({ id, handle, category, sims, type, text, createdAt, url: u }) => ({ id, source: handle, category, sims, type, text, createdAt, url: u })) };
  }
  async function api(request, url) {
    if (!has(env, "ASSISTANT_API_TOKEN")) return json(request, 404, { error: "not_found" });
    if (!bearer(request, env.ASSISTANT_API_TOKEN)) return json(request, 401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
    const route = url.pathname.replace(/^\/assistant\/api\/?/, "").replace(/\/+$/, "");
    const q = (k) => url.searchParams.get(k) || "";
    const lang = q("lang") === "en" ? "en" : "es";
    const cls = CLASSES.includes(q("class")) ? q("class") : null;
    const out = (r) => json(request, r.ok === false ? 503 : 200, { text: r.text, data: r.data || null });
    if (request.method === "GET" && route === "week") return out(await engine.week({ cls, week: Number(q("week")) || null, lang, tz: q("tz") || "Europe/Madrid" }));
    if (request.method === "GET" && route === "next-race") return out(await engine.nextRace({ cls, lang, tz: q("tz") || "Europe/Madrid" }));
    if (request.method === "GET" && route === "endurance") return out(await engine.endurance({ lang }));
    if (request.method === "GET" && route === "setup") return out(await engine.setup({ car: q("car"), track: q("track"), lang }));
    if (request.method === "GET" && route === "tip") return out(engine.tip({ topic: TIP_TOPICS.includes(q("topic")) ? q("topic") : "", lang, cls, seed: "api" }));
    if (request.method === "GET" && route === "digest") { const d = await engine.digest({ lang }); return d ? json(request, 200, d) : json(request, 503, { error: "site_down" }); }
    if (request.method === "GET" && route === "tools") return json(request, 200, { tools: mcp.tools });
    if (request.method === "GET" && route === "news") return json(request, 200, await newsPayload(url));
    if (request.method === "POST" && route === "ask") {
      const b = await body(request);
      if (b.tooBig) return json(request, 413, { error: "too_large" });
      if (b.bad || typeof (b.data && b.data.message) !== "string") return json(request, 400, { error: "bad_request" });
      const r = await engine.reply({ key: "api:" + cleanText(b.data.user || "anon", 64), profile: b.data.profile || {}, text: b.data.message });
      return json(request, 200, { reply: r.text, source: r.source });
    }
    if (route === "agenda") {
      if (!agenda) return json(request, 501, { error: "no_storage" });
      const user = cleanText(q("user"), 64);
      if (request.method === "GET") return user ? json(request, 200, { entries: agenda.list("api:" + user) }) : json(request, 400, { error: "user_required" });
      if (request.method === "DELETE") return json(request, 200, { removed: user ? agenda.remove("api:" + user, Number(q("id"))) : false });
      if (request.method === "POST") {
        const b = await body(request);
        if (b.tooBig || b.bad || !b.data) return json(request, 400, { error: "bad_request" });
        const u = cleanText(b.data.user, 64);
        const startMs = parseStart(b.data.start, b.data.timezone);
        const r = u ? agenda.add("api:" + u, { title: b.data.title, startMs, endMs: startMs + Math.min(48, Math.max(0.25, Number(b.data.hours) || 1)) * 3600000, url: cleanText(b.data.url, 200), leadMin: Math.max(0, Math.min(180, Number(b.data.minutes) || 0)) }) : { error: "user required" };
        return r.error ? json(request, 400, { error: r.error }) : json(request, 201, r.entry);
      }
    }
    return json(request, 404, { error: "not_found" });
  }

  async function handle(request, { ip = "0.0.0.0" } = {}) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith("/assistant/") && path !== "/assistant") return null;
    if (request.method === "OPTIONS") return new Response(null, { status: allowedOrigin(request.headers.get("Origin"), env) ? 204 : 403, headers: cors(request) });
    try {
      if (path === "/assistant/health" && request.method === "GET") return json(request, 200, { ok: true, name: ASSISTANT_NAME, ai: engine.ai.enabled(), mode: engine.ai.enabled() ? "ai" : "local" });
      if (path === "/assistant/chat" && request.method === "POST") return await chat(request, ip);
      if (path === "/assistant/news" && request.method === "GET") {
        if (request.headers.get("Origin") && !allowedOrigin(request.headers.get("Origin"), env)) return json(request, 403, { error: "origin_not_allowed" });
        if (limited("news:" + ip)) return json(request, 429, { error: "rate_limited" });
        return json(request, 200, await newsPayload(url));
      }
      if (path.startsWith("/assistant/api")) return await api(request, url);
      if (path.startsWith("/assistant/ics/") && request.method === "GET") {
        if (!has(env, "ASSISTANT_FEED_SECRET") || !store) return json(request, 404, { error: "not_found" });
        const userKey = await verifyFeedToken(env.ASSISTANT_FEED_SECRET, path.slice("/assistant/ics/".length).replace(/\.ics$/, ""));
        if (!userKey) return json(request, 404, { error: "not_found" });
        return new Response(buildIcs(store.listAgenda(userKey), now()), { status: 200, headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300" } });
      }
      if (path === "/assistant/mcp" && request.method === "POST") {
        const token = has(env, "ASSISTANT_MCP_TOKEN") ? env.ASSISTANT_MCP_TOKEN : has(env, "ASSISTANT_API_TOKEN") ? env.ASSISTANT_API_TOKEN : "";
        if (!token) return json(request, 404, { error: "not_found" });
        if (!bearer(request, token)) return json(request, 401, { error: "unauthorized" }, { "WWW-Authenticate": "Bearer" });
        const b = await body(request);
        if (b.tooBig || b.bad) return json(request, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
        if (Array.isArray(b.data)) { const res = (await Promise.all(b.data.map((m) => mcp.handle(m)))).filter(Boolean); return res.length ? json(request, 200, res) : new Response(null, { status: 202 }); }
        const r = await mcp.handle(b.data);
        return r ? json(request, 200, r) : new Response(null, { status: 202 });
      }
      if (path === "/assistant/telegram" && request.method === "POST") {
        if (!telegram || !telegram.enabled || !has(env, "TELEGRAM_WEBHOOK_SECRET")) return json(request, 404, { error: "not_found" });
        if (!safeEqual(request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "", env.TELEGRAM_WEBHOOK_SECRET)) return json(request, 401, { error: "unauthorized" });
        const b = await body(request);
        if (!b.bad && !b.tooBig) { try { await telegram.handleUpdate(b.data); } catch {} }
        return json(request, 200, { ok: true });
      }
      return json(request, 404, { error: "not_found" });
    } catch {
      return json(request, 500, { error: "internal" });
    }
  }
  return { handle, mcp };
}
