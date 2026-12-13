/**
 * Muntru Bot · Cloudflare Worker (Discord HTTP interactions + Gateway presence).
 * - POST /interactions: Ed25519-verified (Web Crypto), PING -> PONG, routes /alta and the assistant commands to the
 *   shared logic (scripts/discord-onboarding-bot.mjs -> scripts/discord-assistant.mjs -> scripts/assistant/core.mjs).
 *   Slow commands answer "deferred" within 3 s and finish with ctx.waitUntil + the follow-up webhook.
 * - Gateway Durable Object keeps the bot online (presence) with heartbeat/resume driven by alarms; a cron re-checks it.
 * - 0 D1, no KV: site JSON and news use caches.default. Secret: DISCORD_BOT_TOKEN (wrangler secret put). Never logged.
 */
import { handleDiscordInteraction } from "../../scripts/discord-onboarding-bot.mjs";
import { createAssistant, createMemoryStore, createSiteData, safeEqual } from "../../scripts/discord-assistant.mjs";
import { stripLeadingEmoji } from "../../discord-bot/inactivity-watcher.mjs";
import { cacheDisk } from "./node-io.worker.mjs";
import { verifySignature } from "./verify.mjs";
import { handleAutosortInteraction } from "./commands.mjs";
import { CODE_REV } from "./gateway.mjs";
export { GatewayBot } from "./gateway.mjs";

let assistant = null; // per isolate (in-memory prefs; no D1/KV)
function getAssistant(env) {
  if (assistant) return assistant;
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  const site = createSiteData({ origin, disk: cacheDisk(), ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000 });
  assistant = createAssistant({ env, store: createMemoryStore(), site });
  return assistant;
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

let configuredKey = "";
/** Pushes this deploy's vars to the long-lived Gateway object (once per isolate and revision). */
async function configureGateway(env) {
  if (!env.GATEWAY) return null;
  const conf = {
    codeRev: CODE_REV,
    rev: String(env.AUTOSORT_REV || ""),
    vars: {
      AUTO_SORT: env.AUTO_SORT, DRY_RUN: env.DRY_RUN, AUTOSORT: env.AUTOSORT,
      BOT_PUBLIC_URL: env.BOT_PUBLIC_URL,
      MUNTRUME_AI_ENDPOINT: env.MUNTRUME_AI_ENDPOINT, MUNTRUME_AI_TIER: env.MUNTRUME_AI_TIER,
      MUNTRUME_AI_CONTEXT_URL: env.MUNTRUME_AI_CONTEXT_URL, AI_FEEDBACK_ENABLED: env.AI_FEEDBACK_ENABLED, AI_SYNC_COOLDOWN_MS: env.AI_SYNC_COOLDOWN_MS,
      IRACING_FEED_TTL_SECONDS: env.IRACING_FEED_TTL_SECONDS, IRACING_STATUS_URL: env.IRACING_STATUS_URL, DISCORD_X_ACCOUNTS: env.DISCORD_X_ACCOUNTS,
      DAILY_DIGEST_ENABLED: env.DAILY_DIGEST_ENABLED, DAILY_DIGEST_DRY_RUN: env.DAILY_DIGEST_DRY_RUN,
      DAILY_DIGEST_HOUR_UTC: env.DAILY_DIGEST_HOUR_UTC, DISCORD_OWNER_USER_ID: env.DISCORD_OWNER_USER_ID, DISCORD_OWNER_QUERY: env.DISCORD_OWNER_QUERY,
      DISCORD_IDLE_ENABLED: env.DISCORD_IDLE_ENABLED, DISCORD_IDLE_CHANNELS: env.DISCORD_IDLE_CHANNELS,
      DISCORD_IDLE_AFTER_MINUTES: env.DISCORD_IDLE_AFTER_MINUTES, DISCORD_IDLE_COOLDOWN_MINUTES: env.DISCORD_IDLE_COOLDOWN_MINUTES,
      DISCORD_IDLE_POLL_MINUTES: env.DISCORD_IDLE_POLL_MINUTES, DISCORD_IDLE_LANG: env.DISCORD_IDLE_LANG, DISCORD_IDLE_DRY_RUN: env.DISCORD_IDLE_DRY_RUN,
      DISCORD_ENGAGE_ENABLED: env.DISCORD_ENGAGE_ENABLED, DISCORD_ENGAGE_WELCOME_DM: env.DISCORD_ENGAGE_WELCOME_DM,
      DISCORD_ENGAGE_FALLBACK_CHANNEL_ID: env.DISCORD_ENGAGE_FALLBACK_CHANNEL_ID, DISCORD_ENGAGE_ACTIVE_CHANNELS: env.DISCORD_ENGAGE_ACTIVE_CHANNELS,
      DISCORD_ENGAGE_USER_COOLDOWN_MINUTES: env.DISCORD_ENGAGE_USER_COOLDOWN_MINUTES, DISCORD_ENGAGE_CHANNEL_COOLDOWN_MINUTES: env.DISCORD_ENGAGE_CHANNEL_COOLDOWN_MINUTES,
      DISCORD_ENGAGE_ACTIVE_MIN_MESSAGES: env.DISCORD_ENGAGE_ACTIVE_MIN_MESSAGES, DISCORD_ENGAGE_LANG: env.DISCORD_ENGAGE_LANG, DISCORD_ENGAGE_DRY_RUN: env.DISCORD_ENGAGE_DRY_RUN,
    },
  };
  const key = conf.codeRev + ":" + conf.rev;
  const stub = env.GATEWAY.getByName("main");
  if (configuredKey !== key) { const r = await stub.configure(conf); if (r && r.ok) configuredKey = key; }
  return stub;
}

function isAuthorizedAdmin(request, env) {
  const expected = String(env.SEED_SECRET || env.DISCORD_BOT_TOKEN || "").trim();
  if (!expected) return false;
  const auth = String(request.headers.get("Authorization") || "");
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const header = String(request.headers.get("X-Bot-Secret") || "").trim();
  const provided = bearer || header;
  return Boolean(provided && safeEqual(provided, expected));
}

function renderMinimalLandingFallback(botUrl, origin, appId, inviteUrl) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Muntru Bot · Muntrume Motorsport</title><style>body{margin:0;background:#07090b;color:#f4f7f6;font-family:system-ui,-apple-system,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px}main{max-width:560px;width:100%;border:1px solid rgba(255,255,255,.1);border-radius:16px;background:#0d1216;padding:28px}h1{margin:0 0 10px;font-size:1.5rem}p{color:#b7c4c0;line-height:1.55;margin:0 0 18px}a.btn{display:inline-flex;align-items:center;gap:8px;background:#00e5a0;color:#05130f;font-weight:700;padding:11px 18px;border-radius:10px;text-decoration:none}nav{margin-top:18px;display:flex;gap:14px;flex-wrap:wrap;font-size:.85rem}nav a{color:#6ee7b7;text-decoration:none}</style></head><body><main><h1>Muntru Bot</h1><p>Asistente de Discord para Muntrume Motorsport (App ${appId}). Radios reales, setups de la semana y ayuda en lenguaje natural en español e inglés.</p><a class="btn" href="${inviteUrl}" target="_blank" rel="noopener noreferrer"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>Añadir a tu servidor</a><nav><a href="${origin}/bot/">Guía completa</a><a href="${botUrl}/health">Estado JSON</a><a href="${origin}/bot/terms/">Condiciones</a><a href="${origin}/bot/privacy/">Privacidad</a></nav></main></body></html>`;
}

export default {
  async fetch(request, env, ctx) {
    try {
    const url = new URL(request.url);
    const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
    const botUrl = String(env.BOT_PUBLIC_URL || env.PUBLIC_BOT_ORIGIN || "https://bot.muntru.me").replace(/\/+$/, "");
    const appId = env.DISCORD_APPLICATION_ID || "1581452035994292278";
    const inviteUrl = "https://discord.com/oauth2/authorize?client_id=" + appId + "&permissions=274878286912&scope=bot%20applications.commands";
    if (url.pathname === "/") {
      const accept = String(request.headers.get("Accept") || "");
      if (accept.includes("text/html")) {
        try {
          const upstream = await fetch(origin + "/bot/", {
            headers: { "User-Agent": "MuntruBot-LandingProxy/1.0" },
            signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined,
          });
          if (upstream.ok) {
            const html = await upstream.text();
            return new Response(html, {
              status: 200,
              headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "public, max-age=300",
                "X-Content-Type-Options": "nosniff",
              },
            });
          }
        } catch {}
        return new Response(renderMinimalLandingFallback(botUrl, origin, appId, inviteUrl), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=60",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }
    if (url.pathname === "/" || url.pathname === "/health") {
      if (env.GATEWAY && env.GATEWAY_ENABLED !== "0") {
        ctx.waitUntil((async () => { const s = await configureGateway(env); if (s) await s.wake(); })().catch(() => {}));
      }
      return json({
        ok: true,
        name: "Muntru Bot",
        appId: env.DISCORD_APPLICATION_ID || "1581452035994292278",
        url: botUrl,
        inviteUrl: "https://discord.com/oauth2/authorize?client_id=" + (env.DISCORD_APPLICATION_ID || "1581452035994292278") + "&permissions=274878286912&scope=bot%20applications.commands",
        interactions: botUrl + "/interactions",
        status: botUrl + "/status",
        gatewayStatus: botUrl + "/gateway/status",
        wake: botUrl + "/wake",
        seedChannels: botUrl + "/seed-channels",
        linkedRoles: botUrl + "/linked-roles",
        terms: origin + "/bot/terms/",
        privacy: origin + "/bot/privacy/",
        docs: origin + "/bot/",
        storage: "durable-object-json",
        d1Reads: 0,
      });
    }
    if (url.pathname === "/wake") {
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      const stub = await configureGateway(env);
      return json(await stub.wake());
    }
    if (url.pathname === "/seed-channels") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      // Safe by default: dry-run unless explicitly requested with { dryRun: false } or ?live=1.
      if (opts.dryRun === undefined) {
        opts.dryRun = url.searchParams.get("live") !== "1";
      }
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      const stub = await configureGateway(env);
      return json(await stub.seedChannels(opts));
    }
    if (url.pathname === "/terms") return Response.redirect(origin + "/bot/terms/", 302);
    if (url.pathname === "/privacy") return Response.redirect(origin + "/bot/privacy/", 302);
    if (url.pathname === "/linked-roles") {
      return json({
        ok: true,
        name: "Muntru Bot Linked Roles",
        appId: env.DISCORD_APPLICATION_ID || "1581452035994292278",
        mode: "signed-invite-0-d1",
        joinUrl: origin + "/join/",
        docsUrl: origin + "/bot/",
        termsUrl: origin + "/bot/terms/",
        privacyUrl: origin + "/bot/privacy/",
      });
    }
    if (url.pathname === "/gateway/status" || url.pathname === "/status") {
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      const stub = await configureGateway(env);
      if (env.GATEWAY_ENABLED !== "0") await stub.ensure(); // idempotent: (re)connects only when it is down
      return json(await stub.status());
    }
    if (url.pathname !== "/interactions") return json({ ok: false, error: "not_found" }, 404);
    if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
    const body = await request.text();
    if (body.length > 64 * 1024) return json({ ok: false, error: "payload_too_large" }, 413);
    const ok = await verifySignature(env.DISCORD_PUBLIC_KEY || "", request.headers.get("X-Signature-Ed25519"), request.headers.get("X-Signature-Timestamp") || "", body);
    if (!ok) return new Response("invalid request signature", { status: 401 });
    let interaction;
    try { interaction = JSON.parse(body); } catch { return json({ ok: false, error: "invalid_json" }, 400); }
    if (interaction.type === 1) return json({ type: 1 });
    try {
      const stub = env.GATEWAY ? await configureGateway(env) : null;
      if (stub && interaction.type === 2 && interaction.data && interaction.data.name) {
        const uid = interaction.member?.user?.id || interaction.user?.id || "";
        const qOpt = (interaction.data.options || []).find((o) => o.name === "consulta" || o.name === "texto" || o.name === "tema");
        ctx.waitUntil(stub.trackCommand({ name: interaction.data.name, userId: uid, query: qOpt ? String(qOpt.value || "") : "", isAi: interaction.data.name === "preguntar" || interaction.data.name === "pregunta" }).catch(() => {}));
      }
      const own = stub ? handleAutosortInteraction(interaction, { stub, env }) : null;
      const out = own || await handleDiscordInteraction(interaction, env, undefined, getAssistant(env));
      if (out && typeof out.after === "function") ctx.waitUntil(Promise.resolve().then(out.after).catch((e) => console.error(JSON.stringify({ msg: "followup_failed", error: String(e && e.message).slice(0, 120) }))));
      const resp = out && out.response ? out.response : { type: 4, data: { flags: 64, content: "…" } };
      if (resp && resp.data && typeof resp.data.content === "string") {
        resp.data.content = stripLeadingEmoji(resp.data.content);
      }
      return json(resp);
    } catch (e) {
      console.error(JSON.stringify({ msg: "interaction_failed", command: interaction?.data?.name, error: String(e && e.message).slice(0, 120) }));
      return json({ type: 4, data: { flags: 64, content: "Error interno, inténtalo de nuevo en un momento. · Internal error, please try again shortly." } });
    }
    } catch (e) {
      console.error(JSON.stringify({ msg: "worker_unhandled_error", error: String(e && e.message).slice(0, 120) }));
      return json({ ok: false, error: "internal_error" }, 500);
    }
  },
  /** If a cron is ever added (Paid plan): make sure the Gateway connection (presence) is alive. Cheap no-op when it is. */
  async scheduled(_event, env, ctx) {
    if (env.GATEWAY && env.GATEWAY_ENABLED !== "0") ctx.waitUntil((async () => (await configureGateway(env)).ensure())());
  },
};
