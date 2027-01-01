/**
 * Muntru Bot · Cloudflare Worker (Discord HTTP interactions + Gateway presence).
 * - POST /interactions: Ed25519-verified (Web Crypto), PING -> PONG, routes /alta and the assistant commands to the
 *   shared logic (scripts/discord-onboarding-bot.mjs -> scripts/discord-assistant.mjs -> scripts/assistant/core.mjs).
 *   Slow commands answer "deferred" within 3 s and finish with ctx.waitUntil + the follow-up webhook.
 * - Gateway Durable Object keeps the bot online (presence) with heartbeat/resume driven by alarms; a cron re-checks it.
 * - 0 D1, no KV: site JSON and news use caches.default. Secret: DISCORD_BOT_TOKEN (wrangler secret put). Never logged.
 */
import { handleDiscordInteraction } from "../../scripts/discord-onboarding-bot.mjs";
import { handleRacesTranslateInteraction } from "./races-translate.mjs";
import { createAssistant, createMemoryStore, createSiteData, safeEqual } from "../../scripts/discord-assistant.mjs";
import { stripLeadingEmoji } from "../../discord-bot/inactivity-watcher.mjs";
import { cacheDisk } from "./node-io.worker.mjs";
import { verifySignature } from "./verify.mjs";
import { handleAutosortInteraction } from "./commands.mjs";
import { CODE_REV } from "./gateway.mjs";
import { BOT_FAVICON_SVG, renderBotLandingHtml, renderBotPanelHtml } from "./landing.mjs";
import {
  handleDiscordLogin,
  handleDiscordCallback,
  handleLogout,
  requirePanelAuth,
  getOAuthConfig,
} from "./auth.mjs";
import { getActiveWindowStatus } from "./schedule-window.mjs";
import { handleSemanaBriefingInteraction } from "./weekly-briefing.mjs";
import weeklyBriefingData from "virtual:weekly-briefing-data";
import { handleNovedadesSetupsInteraction } from "./setup-updates.mjs";
import setupsUpdatesSnapshot from "virtual:setups-updates-snapshot";
import { handleRadarInteraction } from "./radar.mjs";
import raceForumFeed from "virtual:race-forum-feed";
import { handleSelfRoleInteraction, guardSelfRoleWrite } from "./self-roles.mjs";
import { handleLanguageOnboardingInteraction } from "./welcome-guide.mjs";
import { handleCondicionesInteraction } from "./event-conditions.mjs";
import eventConditionsData from "virtual:event-conditions-data";
import { handleTeamCommandInteraction, isPersistedAssistantCommand } from "./team-commands.mjs";
import { handleBopLapsInteraction, handleBopLapsAutocomplete, isRealisticBopLapMs, IMSA_EXCLUDED_BRANDS } from "./bop-laps.mjs";
import { processIracingProtest, verifyProtestWebhookAuth } from "./iracing-protest.mjs";
import { handleIncomingBotEmail } from "./bot-email.mjs";
import { publishLiveryToDesigns } from "./liveries-sync.mjs";
import { guardDiscordWrite, enforceEphemeralInGeneral } from "./channel-roles.mjs";
import { classifySelfRoleReply } from "./owner-digest.mjs";
import { isOwnerOpsInteraction } from "./owner-ops.mjs";
export { GatewayBot } from "./gateway.mjs";

async function discordRestApi(env, method, route, body, reason) {
  const blocked = guardDiscordWrite(method, route, body, { env }) || guardSelfRoleWrite(method, route, reason, { env });
  if (blocked) return { ok: false, status: 403, data: { blocked } };
  const res = await fetch("https://discord.com/api/v10" + route, {
    method,
    headers: {
      "Authorization": "Bot " + String(env.DISCORD_BOT_TOKEN || ""),
      "User-Agent": "DiscordBot (https://muntru.me, 1.0)",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = res.status === 204 ? null : await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}

let assistant = null; // per isolate (in-memory prefs; no D1/KV)
function getAssistant(env) {
  if (assistant) return assistant;
  const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
  const site = createSiteData({ origin, disk: cacheDisk(), ttlMs: (Number(env.ASSISTANT_CACHE_TTL_SECONDS) || 900) * 1000 });
  assistant = createAssistant({ env, store: createMemoryStore(), site });
  return assistant;
}
const BOT_SEC_HEADERS = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};
const makeReqId = () => {
  try { return crypto.randomUUID().slice(0, 12); } catch { return Date.now().toString(36); }
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Request-Id": makeReqId(),
    ...BOT_SEC_HEADERS,
  },
});

let configuredKey = "";
let bopPublicMemCache = { ts: 0, body: "" };
const BOP_PUBLIC_CACHE_TTL_MS = 120_000;
/** Pushes this deploy's vars to the long-lived Gateway object (once per isolate and revision). */
async function configureGateway(env) {
  if (!env.GATEWAY) return null;
  const conf = {
    codeRev: CODE_REV,
    rev: String(env.AUTOSORT_REV || ""),
    vars: {
      AUTO_SORT: env.AUTO_SORT, DRY_RUN: env.DRY_RUN, AUTOSORT: env.AUTOSORT,
      BOT_PUBLIC_URL: env.BOT_PUBLIC_URL,
      DISCORD_STAFF_CHANNEL_ID: env.DISCORD_STAFF_CHANNEL_ID,
      MUNTRUME_AI_ENDPOINT: env.MUNTRUME_AI_ENDPOINT, MUNTRUME_AI_TIER: env.MUNTRUME_AI_TIER,
      MUNTRUME_AI_CONTEXT_URL: env.MUNTRUME_AI_CONTEXT_URL, AI_FEEDBACK_ENABLED: env.AI_FEEDBACK_ENABLED, AI_SYNC_COOLDOWN_MS: env.AI_SYNC_COOLDOWN_MS,
      IRACING_FEED_TTL_SECONDS: env.IRACING_FEED_TTL_SECONDS, IRACING_STATUS_URL: env.IRACING_STATUS_URL, DISCORD_X_ACCOUNTS: env.DISCORD_X_ACCOUNTS,
      DAILY_DIGEST_ENABLED: env.DAILY_DIGEST_ENABLED, DAILY_DIGEST_DRY_RUN: env.DAILY_DIGEST_DRY_RUN,
      DAILY_DIGEST_HOUR_UTC: env.DAILY_DIGEST_HOUR_UTC, DISCORD_OWNER_USER_ID: env.DISCORD_OWNER_USER_ID, DISCORD_OWNER_QUERY: env.DISCORD_OWNER_QUERY,
      OWNER_USER_ID: env.OWNER_USER_ID, OWNER_DIGEST_ENABLED: env.OWNER_DIGEST_ENABLED,
      PROMO_CAMPAIGN_ENABLED: env.PROMO_CAMPAIGN_ENABLED, PROMO_CAMPAIGN_DRY_RUN: env.PROMO_CAMPAIGN_DRY_RUN, ADMIN_ROLE_IDS: env.ADMIN_ROLE_IDS, FOUNDER_ROLE_IDS: env.FOUNDER_ROLE_IDS,
      DISCORD_IDLE_ENABLED: env.DISCORD_IDLE_ENABLED, DISCORD_IDLE_CHANNELS: env.DISCORD_IDLE_CHANNELS,
      DISCORD_IDLE_AFTER_MINUTES: env.DISCORD_IDLE_AFTER_MINUTES, DISCORD_IDLE_COOLDOWN_MINUTES: env.DISCORD_IDLE_COOLDOWN_MINUTES,
      DISCORD_IDLE_DRY_RUN: env.DISCORD_IDLE_DRY_RUN,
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

export default {
  async fetch(request, env, ctx) {
    try {
    const url = new URL(request.url);
    const origin = String(env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
    const botUrl = String(env.BOT_PUBLIC_URL || env.PUBLIC_BOT_ORIGIN || "https://bot.muntru.me").replace(/\/+$/, "");
    const appId = env.DISCORD_APPLICATION_ID || "1581452035994292278";
    const inviteUrl = "https://discord.com/oauth2/authorize?client_id=" + appId + "&permissions=274878286912&scope=bot%20applications.commands";
    if (url.pathname === "/favicon.svg" || url.pathname === "/favicon.ico") {
      return new Response(BOT_FAVICON_SVG, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (url.pathname === "/") {
      const accept = String(request.headers.get("Accept") || "");
      if (accept.includes("text/html")) {
        return new Response(renderBotLandingHtml({ appId, origin, botUrl, inviteUrl }), {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Content-Security-Policy": "default-src 'self' https://muntru.me; style-src 'self' 'unsafe-inline'; img-src 'self' https://muntru.me data:; frame-ancestors 'none'",
            "X-Request-Id": makeReqId(),
          },
        });
      }
    }
    if (url.pathname === "/auth/discord") {
      return await handleDiscordLogin(request, env);
    }
    if (url.pathname === "/auth/discord/callback") {
      return await handleDiscordCallback(request, env);
    }
    if (url.pathname === "/auth/logout") {
      return handleLogout(request, env);
    }
    if (url.pathname === "/api/bop/public") {
      // Edge & isolate cache so public muntru.me/bop/ visits do not wake the GatewayBot DO on every request (0 D1).
      const cacheKey = new Request(url.origin + "/api/bop/public", { method: "GET" });
      if (typeof caches !== "undefined" && caches.default) {
        const edgeHit = await caches.default.match(cacheKey).catch(() => null);
        if (edgeHit) return edgeHit;
      }
      if (bopPublicMemCache.body && Date.now() - bopPublicMemCache.ts < BOP_PUBLIC_CACHE_TTL_MS) {
        return new Response(bopPublicMemCache.body, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=120",
            "X-DO-Cache": "isolate-hit",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      const stub = env.GATEWAY ? await configureGateway(env) : null;
      const cache = stub ? await stub.getBopLapsCache({ refreshIfStale: false }).catch(() => null) : null;
      const state = stub ? await stub.getPanelState().catch(() => null) : null;
      const extractTrack = (l) => {
        if (l.track) return String(l.track).trim();
        const m = String(l.rawLower || "").match(/(?:\*\*track\*\*|track)\s*:\s*([^\n\r]+)/i);
        return m ? m[1].trim() : "";
      };
      const normTrackKey = (t) =>
        String(t || "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
      const nonBopLayoutRe = /\((?:[^)]*\b(?:bugatti|cup|short|oval|club|national|legends|infield|rallycross|school)\b[^)]*)\)/i;
      const rawLaps = Array.isArray(cache?.parsedLaps) ? cache.parsedLaps : [];
      const laps = [];
      for (const l of rawLaps) {
        let cat = String(l.category || "GT3");
        const raw = `${l.model || ""} ${l.rawLower || ""}`;
        if (cat === "GT3" && /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i.test(raw)) {
          if (/\b(valkyrie|amr[-\s]*lmh)\b/i.test(raw)) cat = "GTP";
          else continue;
        }
        const track = extractTrack(l);
        if (nonBopLayoutRe.test(track)) continue;
        if (!isRealisticBopLapMs(track, cat, l.lapMs)) continue;
        const isImsaLap = cat === "GTP" || /\bimsa\b/i.test(String(l.rawLower || ""));
        if (isImsaLap && IMSA_EXCLUDED_BRANDS.has(l.brand)) continue;
        laps.push({
          category: cat,
          brand: l.brand,
          model: l.model,
          track,
          lapMs: l.lapMs,
          lapFormatted: l.lapFormatted,
          timestampMs: l.timestampMs || null,
        });
      }
      const bestByCategoryTrackBrand = {};
      const bestByCategoryBrand = {};
      const groupedCatTrack = {};
      for (const l of laps) {
        const cat = String(l.category || "GT3");
        const tKey = normTrackKey(l.track);
        const tbKey = `${cat}::${tKey}::${l.brand || ""}`;
        if (!bestByCategoryTrackBrand[tbKey] || l.lapMs < bestByCategoryTrackBrand[tbKey].lapMs) {
          bestByCategoryTrackBrand[tbKey] = { lapMs: l.lapMs, lapFormatted: l.lapFormatted, track: l.track || "" };
        }
        if (tKey) {
          const ctKey = `${cat}::${tKey}`;
          if (!groupedCatTrack[ctKey]) groupedCatTrack[ctKey] = { category: cat, track: l.track || tKey, brands: {} };
          if (!groupedCatTrack[ctKey].brands[l.brand] || l.lapMs < groupedCatTrack[ctKey].brands[l.brand].lapMs) {
            groupedCatTrack[ctKey].brands[l.brand] = { lapMs: l.lapMs, lapFormatted: l.lapFormatted };
          }
        }
        if (cat === "GT3" && tKey && !tKey.includes("monza")) continue;
        const k = `${cat}::${l.brand || ""}`;
        if (!bestByCategoryBrand[k] || l.lapMs < bestByCategoryBrand[k].lapMs) {
          bestByCategoryBrand[k] = { lapMs: l.lapMs, lapFormatted: l.lapFormatted, track: l.track || "" };
        }
      }
      const bopByCategoryTrack = {};
      for (const [ctKey, info] of Object.entries(groupedCatTrack)) {
        const entries = Object.entries(info.brands);
        if (!entries.length) continue;
        const sortedMs = entries.map(([, v]) => v.lapMs).sort((a, b) => a - b);
        const anchorMs = sortedMs.length >= 3 ? sortedMs[Math.floor(sortedMs.length / 2)] : sortedMs[0];
        const valid = entries.filter(([, v]) => Math.abs(v.lapMs - anchorMs) <= 8000);
        if (!valid.length) continue;
        const refMs = Math.min(...valid.map(([, v]) => v.lapMs));
        bopByCategoryTrack[ctKey] = {
          category: info.category,
          track: info.track,
          refMs,
          brands: valid
            .sort(([a], [b]) => a.localeCompare(b, "es"))
            .map(([brand, v]) => {
              const diffSec = (v.lapMs - refMs) / 1000;
              const bopScore =
                diffSec <= 0.0005 ? 99
                  : diffSec <= 0.25 ? Math.round(98 - diffSec * 20)
                  : diffSec <= 0.65 ? Math.round(92 - (diffSec - 0.25) * 25)
                  : diffSec <= 1.2 ? Math.round(81 - (diffSec - 0.65) * 22)
                  : Math.max(45, Math.round(68 - (diffSec - 1.2) * 15));
              const bopTier = diffSec <= 0.25 ? "S" : diffSec <= 0.65 ? "A" : diffSec <= 1.2 ? "B" : "C";
              return { brand, lapMs: v.lapMs, lapFormatted: v.lapFormatted, deltaSec: Number(diffSec.toFixed(3)), bopScore, bopTier };
            }),
        };
      }
      const guildCount = Math.max(1, Array.isArray(state?.guilds) ? state.guilds.length : 1);
      const payload = {
        ok: true,
        d1Reads: 0,
        scope: "cross-guild",
        guildCount,
        updatedAt: cache?.updatedAt || null,
        parsedLapsCount: laps.length,
        bestByCategoryBrand,
        bestByCategoryTrackBrand,
        bopByCategoryTrack,
        laps,
        dedicatedChannels: state?.dedicatedChannels || null,
      };
      const serializedBop = JSON.stringify(payload);
      bopPublicMemCache = { ts: Date.now(), body: serializedBop };
      const resp = new Response(serializedBop, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public, max-age=120",
          "X-Content-Type-Options": "nosniff",
        },
      });
      if (typeof caches !== "undefined" && caches.default && ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(caches.default.put(cacheKey, resp.clone()).catch(() => {}));
      }
      return resp;
    }
    if (url.pathname === "/api/races/summaries") {
      const stub = env.GATEWAY ? await configureGateway(env) : null;
      const summary = stub ? await stub.getRaceSummaries().catch(() => null) : null;
      return new Response(
        JSON.stringify({ ok: true, d1Reads: 0, ...(summary || { totalRaces: 0, byDay: {}, bySeason: {}, byCar: {} }) }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=120",
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }
    if (url.pathname === "/api/liveries/public") {
      const stub = env.GATEWAY ? await configureGateway(env) : null;
      const items = stub ? await stub.getPublishedLiveries().catch(() => []) : [];
      return new Response(JSON.stringify({ ok: true, d1Reads: 0, count: items.length, items }), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "public, max-age=120",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (url.pathname === "/api/liveries/publish") {
      const reqOrigin = request.headers.get("Origin") || "";
      const allowedOrigins = new Set(["https://skins.muntru.me", "https://muntru.me", "http://localhost:4321"]);
      const corsOrigin = allowedOrigins.has(reqOrigin) ? reqOrigin : "https://skins.muntru.me";
      const corsHeaders = {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Liveries-Secret",
        "X-Content-Type-Options": "nosniff",
      };
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
      if (request.method !== "POST") return new Response(JSON.stringify({ ok: false, error: "method_not_allowed", d1Reads: 0 }), { status: 405, headers: corsHeaders });

      const secret = String(env.LIVERIES_WEBHOOK_SECRET || "").trim();
      const hdrSecret = String(request.headers.get("X-Liveries-Secret") || "").trim();
      const authHdr = String(request.headers.get("Authorization") || "");
      const bearer = authHdr.toLowerCase().startsWith("bearer ") ? authHdr.slice(7).trim() : "";
      const hasSecretMatch = Boolean(secret && (hdrSecret === secret || bearer === secret));
      const panelAuth = hasSecretMatch ? { ok: true } : await requirePanelAuth(request, env).catch(() => ({ ok: false }));
      const trustedOriginAllowed = allowedOrigins.has(reqOrigin) && env.LIVERIES_PUBLIC_SKINS_ORIGIN !== "0";
      if (!hasSecretMatch && !panelAuth.ok && !trustedOriginAllowed) {
        return new Response(JSON.stringify({ ok: false, error: "unauthorized", d1Reads: 0 }), { status: 401, headers: corsHeaders });
      }

      let payload = {};
      try {
        const raw = await request.text();
        if (raw) payload = JSON.parse(raw);
      } catch {
        return new Response(JSON.stringify({ ok: false, error: "invalid_json", d1Reads: 0 }), { status: 400, headers: corsHeaders });
      }

      const result = env.GATEWAY
        ? await (await configureGateway(env)).publishLivery(payload)
        : await publishLiveryToDesigns({
            payload,
            env,
            api: (m, r, b) => discordRestApi(env, m, r, b),
            dryRun: Boolean(payload.dryRun),
          });
      return new Response(JSON.stringify(result), { status: result.ok ? 200 : 400, headers: corsHeaders });
    }
    if (url.pathname === "/api/webhooks/iracing-protest") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      const auth = verifyProtestWebhookAuth(request, env);
      if (!auth.ok) return json({ ok: false, error: auth.error, d1Reads: 0 }, auth.status);
      let payload = {};
      try {
        const raw = await request.text();
        if (raw) payload = JSON.parse(raw);
      } catch {
        return json({ ok: false, error: "invalid_json", d1Reads: 0 }, 400);
      }
      if (env.GATEWAY) {
        const stub = await configureGateway(env);
        const result = await stub.publishIracingProtest(payload);
        return json(result, result.ok ? 200 : 400);
      }
      const result = await processIracingProtest({
        payload,
        env,
        api: (m, r, b) => discordRestApi(env, m, r, b),
        dryRun: Boolean(payload.dryRun),
      });
      return json(result, result.ok ? 200 : 400);
    }
    if (url.pathname === "/api/panel/session") {
      const auth = await requirePanelAuth(request, env);
      const oauthCfg = getOAuthConfig(env, request.url);
      if (!auth.ok) return json({ ok: false, authenticated: false, oauthConfigured: oauthCfg.configured, error: auth.error }, auth.status);
      return json({ ok: true, authenticated: true, oauthConfigured: oauthCfg.configured, mode: auth.mode, user: auth.session, d1Reads: 0 });
    }
    if (url.pathname.startsWith("/api/panel/")) {
      const auth = await requirePanelAuth(request, env);
      if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      const stub = await configureGateway(env);
      if (url.pathname === "/api/panel/state" && request.method === "GET") {
        return json(await stub.getPanelState());
      }
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.pathname === "/api/panel/radar-config") return json(await stub.setRadarConfig(opts));
      if (url.pathname === "/api/panel/active-window") return json(await stub.setActiveWindow(opts));
      if (url.pathname === "/api/panel/bot-persona") return json(await stub.setBotPersona(opts));
      const guildId = opts.guildId ? String(opts.guildId).trim() : undefined;
      if (url.pathname === "/api/panel/bop-sync") return json(await stub.syncBopLaps({ force: true, dryRun: Boolean(opts.dryRun), guildId }));
      if (url.pathname === "/api/panel/radar-run") return json(await stub.runRadar({ force: true, dryRun: Boolean(opts.dryRun), guildId }));
      if (url.pathname === "/api/panel/channels-repair") return json(await stub.applyProgressiveAccess({ dryRun: Boolean(opts.dryRun), guildId }));
      if (url.pathname === "/api/panel/roles-colors") return json(await stub.syncRoleColors({ dryRun: Boolean(opts.dryRun), guildId }));
      if (url.pathname === "/api/panel/wake") return json(await stub.wake());
      if (url.pathname === "/api/panel/register-commands") return json(await stub.registerSlashCommands({ guildId, prune: opts.prune === true }));
      return json({ ok: false, error: "not_found" }, 404);
    }
    if (url.pathname === "/panel" || url.pathname === "/panel/") {
      return new Response(renderBotPanelHtml({ appId, origin, botUrl }), {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (url.pathname === "/" || url.pathname === "/health") {
      const activeWindow = getActiveWindowStatus({ now: new Date(), env });
      return json({
        ok: true,
        name: "Muntru Bot",
        appId: env.DISCORD_APPLICATION_ID || "1581452035994292278",
        url: botUrl,
        activeWindow,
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
    if (url.pathname === "/tasks/run") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      const stub = await configureGateway(env);
      const run = await stub.runScheduledTasks();
      await stub.scheduleTasks();
      return json({ ok: true, run, tasks: await stub.tasksStatus() });
    }
    if (url.pathname === "/automations/now") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      const stub = await configureGateway(env);
      return json(await stub.runImmediateAutomations({ dryRun: Boolean(opts.dryRun), tasks: Array.isArray(opts.tasks) ? opts.tasks.map(String) : null }));
    }
    if (url.pathname === "/wake") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      const stub = await configureGateway(env);
      return json(await stub.wakeTemporary("http_wake"));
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
    if (url.pathname === "/organize-archive") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (opts.dryRun === undefined) opts.dryRun = url.searchParams.get("live") !== "1";
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      const stub = await configureGateway(env);
      return json(await stub.organizeArchive(opts));
    }
    if (url.pathname === "/weekly-briefing") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      if (url.searchParams.get("force") === "1") opts.force = true;
      if (url.searchParams.get("week")) opts.weekNum = Number(url.searchParams.get("week"));
      const stub = await configureGateway(env);
      return json(await stub.sendWeeklyBriefing(opts));
    }
    if (url.pathname === "/setups-updates") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      if (url.searchParams.get("force") === "1") opts.force = true;
      const stub = await configureGateway(env);
      return json(await stub.checkSetupsUpdates(opts));
    }
    if (url.pathname === "/radar") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      if (url.searchParams.get("force") === "1") opts.force = true;
      const stub = await configureGateway(env);
      return json(await stub.runRadar(opts));
    }
    if (url.pathname === "/server-health") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      if (url.searchParams.get("force") === "1") opts.force = true;
      const stub = await configureGateway(env);
      return json(await stub.runServerHealth(opts));
    }
    if (url.pathname === "/roles-audit") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      const stub = await configureGateway(env);
      return json(await stub.auditRoles());
    }
    if (url.pathname === "/roles-consolidate") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (opts.dryRun === undefined) opts.dryRun = url.searchParams.get("live") !== "1";
      const stub = await configureGateway(env);
      return json(await stub.consolidateRoles(opts));
    }
    if (url.pathname === "/progressive-access") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      const stub = await configureGateway(env);
      return json(await stub.applyProgressiveAccess(opts));
    }
    if (url.pathname === "/bop-laps") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      if (url.searchParams.get("week")) opts.weekNum = Number(url.searchParams.get("week"));
      const stub = await configureGateway(env);
      return json(await stub.syncBopLaps(opts));
    }
    if (url.pathname === "/general-maintenance") {
      if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
      if (!isAuthorizedAdmin(request, env)) return json({ ok: false, error: "unauthorized" }, 401);
      if (!env.GATEWAY) return json({ ok: false, error: "gateway_disabled" }, 503);
      let opts = {};
      try { const txt = await request.text(); if (txt) opts = JSON.parse(txt); } catch {}
      if (url.searchParams.get("dry") === "1") opts.dryRun = true;
      const stub = await configureGateway(env);
      return json(await stub.runGeneralMaintenance(opts));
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
      // Read-only: never connects or wakes the Gateway (the DO stays asleep/hibernated).
      const stub = await configureGateway(env); // pushes config / code rev only; does not connect
      const full = await stub.status();
      if (isAuthorizedAdmin(request, env)) {
        return json(full);
      }
      // Public redacted summary: never expose internal Discord channel IDs, audits or DO budget to anonymous callers.
      return json({
        ok: true,
        connected: Boolean(full?.connected),
        codeRev: full?.codeRev || CODE_REV,
        activeWindow: getActiveWindowStatus({ now: new Date(), env }),
        d1Reads: 0,
        redacted: true,
      });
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
      const cmdName = interaction?.data?.name || "";
      const cid = String(interaction?.data?.custom_id || "");
      const needsDoStub =
        cmdName === "autosort" ||
        cmdName === "anunciar" ||
        cmdName === "invitar" ||
        cmdName === "niveles" ||
        cmdName === "organizar" ||
        cmdName === "estado-bot" ||
        cmdName === "pack-promo" ||
        cmdName === "Reenviar a…" ||
        cmdName === "alerts" ||
        cmdName === "digest" ||
        isPersistedAssistantCommand(interaction) ||
        cid.startsWith("fwd:") ||
        /^ann_lang:(es|en|ca)$/.test(cid) ||
        cid.startsWith("help:alberto:");
      // Never block fast slash commands (/rapido, /salud, /estado, /ayuda, /consejo, etc.) on DO RPC!
      const stub = needsDoStub && env.GATEWAY ? await configureGateway(env) : null;
      if (env.GATEWAY && interaction.type === 2 && cmdName) {
        const uid = interaction.member?.user?.id || interaction.user?.id || "";
        const qOpt = (interaction.data.options || []).find((o) => o.name === "consulta" || o.name === "texto" || o.name === "tema");
        ctx.waitUntil((async () => {
          const s = stub || env.GATEWAY.getByName("main");
          if (s) await s.trackCommand({ name: cmdName, userId: uid, query: qOpt ? String(qOpt.value || "") : "", isAi: cmdName === "preguntar" || cmdName === "pregunta" });
        })().catch(() => {}));
      }
      // Saved language preference (isolate memory store, 0 D1) for the fast-path handlers' language resolver.
      try { const p = getAssistant(env).userPrefs(interaction.member?.user?.id || interaction.user?.id || ""); if (p && p.lang) interaction.muntruPrefs = { lang: p.lang }; } catch {}
      const racesTr = await handleRacesTranslateInteraction(interaction);
      if (racesTr) return json(racesTr); // #races translate button: ephemeral, only for the person who pressed it
      const bopAutoOut = interaction.type === 4 ? handleBopLapsAutocomplete(interaction, weeklyBriefingData) : null;
      if (bopAutoOut) return json(bopAutoOut.response);
      if (isOwnerOpsInteraction(interaction) && env.GATEWAY) {
        ctx.waitUntil((async () => {
          const s = stub || await configureGateway(env);
          const persisted = s && typeof s.handleOwnerOpsRemote === "function"
            ? await s.handleOwnerOpsRemote(interaction)
            : { type: 4, data: { flags: 64, content: "No se pudo completar. · Could not complete." } };
          const data = persisted && persisted.data ? persisted.data : persisted;
          const appId = String(env.DISCORD_APPLICATION_ID || "");
          await fetch("https://discord.com/api/v10/webhooks/" + appId + "/" + interaction.token + "/messages/@original", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ allowed_mentions: { parse: [] }, ...data }),
          });
        })().catch((e) => console.error(JSON.stringify({ msg: "owner_ops_followup_failed", error: String(e && e.message).slice(0, 120) }))));
        return json({ type: 5, data: { flags: 64 } });
      }
      const own = handleAutosortInteraction(interaction, { stub, env });
      const selfRoleOut = own ? null : await handleSelfRoleInteraction(interaction, { env, api: (m, r, b, why) => discordRestApi(env, m, r, b, why) });
      if (selfRoleOut && env.GATEWAY) {
        const roleChange = classifySelfRoleReply(selfRoleOut);
        if (roleChange) ctx.waitUntil((async () => {
          const s = stub || env.GATEWAY.getByName("main");
          if (s && typeof s.countSelfRoleRemote === "function") await s.countSelfRoleRemote(roleChange);
        })().catch(() => {}));
      }
      const langOut = (own || selfRoleOut) ? null : await handleLanguageOnboardingInteraction(interaction, { api: (m, r, b, why) => discordRestApi(env, m, r, b, why) });
      if (langOut && env.GATEWAY) {
        ctx.waitUntil((async () => {
          const s = stub || env.GATEWAY.getByName("main");
          if (s && typeof s.noteOnboardingInteraction === "function") await s.noteOnboardingInteraction(interaction, langOut);
        })().catch(() => {}));
      }
      const bopStub = cmdName === "bop-laps" && env.GATEWAY ? await configureGateway(env) : null;
      const cachedLaps = bopStub ? await bopStub.getBopLapsCache({ refreshIfStale: false }).catch(() => null) : null;
      if (bopStub) ctx.waitUntil(bopStub.getBopLapsCache({ refreshIfStale: true }).catch(() => null));
      const briefingOut = (own || selfRoleOut || langOut) ? null : (handleSemanaBriefingInteraction(interaction, weeklyBriefingData, env) || handleNovedadesSetupsInteraction(interaction, setupsUpdatesSnapshot, env) || handleRadarInteraction(interaction, raceForumFeed, { ...env, weeklyData: weeklyBriefingData }) || handleCondicionesInteraction(interaction, eventConditionsData, env) || handleBopLapsInteraction(interaction, { weeklyData: weeklyBriefingData, cachedLaps, env }) || handleTeamCommandInteraction(interaction, { weeklyData: weeklyBriefingData, conditions: eventConditionsData, env }));
      if (!own && !selfRoleOut && !langOut && !briefingOut && isPersistedAssistantCommand(interaction) && env.GATEWAY) {
        ctx.waitUntil((async () => {
          const s = stub || await configureGateway(env);
          const persisted = s && typeof s.handlePersistedAssistant === "function"
            ? await s.handlePersistedAssistant(interaction)
            : { type: 4, data: { flags: 64, content: "No se pudo guardar. · Could not save." } };
          const data = persisted && persisted.data ? persisted.data : { flags: 64, content: "No se pudo guardar. · Could not save." };
          const appId = String(env.DISCORD_APPLICATION_ID || "");
          await fetch("https://discord.com/api/v10/webhooks/" + appId + "/" + interaction.token + "/messages/@original", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ allowed_mentions: { parse: [] }, ...data }),
          });
        })().catch((e) => console.error(JSON.stringify({ msg: "persist_followup_failed", error: String(e && e.message).slice(0, 120) }))));
        return json({ type: 5, data: { flags: 64 } });
      }
      if (!own && !selfRoleOut && !langOut && !briefingOut && interaction.type === 2 && cmdName === "alta") {
        ctx.waitUntil((async () => {
          const altaOut = await handleDiscordInteraction(interaction, env, undefined, getAssistant(env));
          const altaData = altaOut && altaOut.response && altaOut.response.data ? altaOut.response.data : { flags: 64, content: "No se pudo enviar tu solicitud al staff." };
          const appId = String(env.DISCORD_APPLICATION_ID || "");
          await fetch("https://discord.com/api/v10/webhooks/" + appId + "/" + interaction.token + "/messages/@original", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ allowed_mentions: { parse: [] }, ...altaData }),
          });
          if (altaOut && typeof altaOut.after === "function") await altaOut.after();
        })().catch((e) => console.error(JSON.stringify({ msg: "alta_followup_failed", error: String(e && e.message).slice(0, 120) }))));
        return json({ type: 5, data: { flags: 64 } });
      }
      const out = own || selfRoleOut || langOut || briefingOut || await handleDiscordInteraction(interaction, env, undefined, getAssistant(env));
      if (out && typeof out.after === "function") ctx.waitUntil(Promise.resolve().then(out.after).catch((e) => console.error(JSON.stringify({ msg: "followup_failed", error: String(e && e.message).slice(0, 120) }))));
      const resp = enforceEphemeralInGeneral(interaction, out && out.response ? out.response : { type: 4, data: { flags: 64, content: "…" } }, env);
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
    // Owner digest cron (if a cron slot is ever free): the DO sends only at 21:00 Madrid and once per day.
    if (env.GATEWAY && env.OWNER_DIGEST_ENABLED !== "0") ctx.waitUntil((async () => (await configureGateway(env)).runOwnerDigestNow({ mode: "scheduled" }))().catch(() => {}));
  },
  /** Cloudflare Email Worker handler for `bot@muntru.me`: routes `protest@iracing.com` to private Discord channel and auto-replies in ES/EN/CA via Brevo/Resend (0 D1 reads). */
  async email(message, env) {
    const rawText = await new Response(message.raw).text();
    const subject = message.headers?.get?.("subject") || "";
    const from = String(message.from || message.headers?.get?.("from") || "");
    const to = String(message.to || message.headers?.get?.("to") || "");
    await handleIncomingBotEmail({
      from,
      to,
      subject,
      rawText,
      headers: message.headers || null,
      env,
      publishProtest: async (payload) => {
        if (env.GATEWAY) {
          const stub = await configureGateway(env);
          return stub.publishIracingProtest(payload);
        }
        return processIracingProtest({
          payload,
          env,
          api: (m, r, b) => discordRestApi(env, m, r, b),
        });
      },
    });
  },
};
