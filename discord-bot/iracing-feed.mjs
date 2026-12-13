#!/usr/bin/env node
/**
 * Muntrume Motorsport · Muntrume AI client + iRacing public status & X.com feed (0 D1 reads).
 *
 * - askMuntrumeAi: queries Muntrume AI (https://ai.muntru.me/api/ai, SSE) with clean timeout,
 *   strips <think> reasoning tags, keeps replies short/sober and wraps URLs in <...>.
 * - createIracingFeed: reads iRacing public Statuspage JSON (status.iracing.com/api/v2/summary.json)
 *   and optional X.com feed/accounts with in-memory TTL cache (0 D1 reads).
 *
 * Usage
 *   node discord-bot/iracing-feed.mjs --dry-run
 */

import path from "node:path";
import { suppressLinkPreviews } from "./inactivity-watcher.mjs";

const DEFAULT_AI_ENDPOINT = "https://ai.muntru.me/api/ai";
const DEFAULT_IRACING_STATUS_URL = "https://status.iracing.com/api/v2/summary.json";

export const AI_IRACING_ENV_KEYS = [
  "MUNTRUME_AI_ENDPOINT",
  "MUNTRUME_AI_TIER",
  "IRACING_FEED_TTL_SECONDS",
  "IRACING_STATUS_URL",
  "DISCORD_X_ACCOUNTS",
];

/** Parses Muntrume AI SSE body ("data: {\"token\":\"...\"}") and strips <think> blocks. */
export function parseMuntrumeAiSse(rawText) {
  let out = "";
  let model = "";
  let provider = "";
  for (const line of String(rawText || "").split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    try {
      const obj = JSON.parse(payload);
      if (typeof obj.token === "string") out += obj.token;
      else if (typeof obj.delta === "string") out += obj.delta;
      if (obj.meta) {
        if (obj.meta.model) model = String(obj.meta.model);
        if (obj.meta.provider) provider = String(obj.meta.provider);
      }
    } catch {}
  }
  const clean = out
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text: clean, model, provider };
}

/**
 * Queries Muntrume AI (ai.muntru.me/api/ai) and returns a concise, no-preview answer or null on failure.
 */
export async function askMuntrumeAi({ question, lang = "es", env = {}, fetchImpl = globalThis.fetch, timeoutMs = 12000 } = {}) {
  const endpoint = String(env.MUNTRUME_AI_ENDPOINT || DEFAULT_AI_ENDPOINT).trim();
  if (!endpoint || endpoint === "0" || endpoint.toLowerCase() === "off") return null;
  const tier = String(env.MUNTRUME_AI_TIER || "lite").trim().toLowerCase();
  const q = String(question || "").trim().slice(0, 500);
  if (!q) return null;

  const langHint = lang === "en"
    ? "Answer concisely in English (max 90 words), race-engineer tone, no fluff."
    : "Responde breve en español (máx. 90 palabras), tono sobrio de ingeniero de carrera, sin relleno.";
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({
        tier: tier === "pro" || tier === "ultra" ? tier : "lite",
        mode: "general",
        messages: [{ role: "user", content: `${q}\n\n[${langHint}]` }],
      }),
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined,
    });
    if (!res || !res.ok) return null;
    const raw = await res.text();
    const parsed = parseMuntrumeAiSse(raw);
    if (!parsed.text) return null;
    return {
      text: suppressLinkPreviews(parsed.text.slice(0, 1200)),
      model: parsed.model,
      provider: parsed.provider,
    };
  } catch {
    return null;
  }
}

function parseAccountList(raw) {
  if (!raw) return [];
  const seen = new Set();
  const out = [];
  for (const tok of String(raw).split(/[\s,;]+/)) {
    const h = tok.trim().replace(/^@/, "");
    if (/^[A-Za-z0-9_]{1,15}$/.test(h) && !seen.has(h.toLowerCase())) {
      seen.add(h.toLowerCase());
      out.push(h);
    }
  }
  return out;
}

/**
 * Lightweight in-memory cached reader for iRacing public Statuspage & X.com updates (0 D1 reads).
 */
export function createIracingFeed({ env = {}, fetchImpl = globalThis.fetch, now = () => Date.now(), news = null } = {}) {
  const statusUrl = String(env.IRACING_STATUS_URL || DEFAULT_IRACING_STATUS_URL).trim();
  const ttlMs = Math.max(60, Number(env.IRACING_FEED_TTL_SECONDS) || 300) * 1000;
  const extraAccounts = parseAccountList(env.DISCORD_X_ACCOUNTS);
  let cache = null;

  async function fetchStatus() {
    const tNow = now();
    if (cache && tNow - cache.at < ttlMs) return { ...cache.data, cached: true };
    try {
      const res = await fetchImpl(statusUrl, {
        headers: { Accept: "application/json", "User-Agent": "MuntruBot-Status/1.0" },
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
      });
      if (!res || !res.ok) throw new Error("HTTP " + (res ? res.status : 0));
      const j = await res.json();
      const indicator = String(j?.status?.indicator || "none");
      const description = String(j?.status?.description || "All Systems Operational");
      const incidents = Array.isArray(j?.incidents)
        ? j.incidents.slice(0, 3).map((i) => ({ name: String(i.name || ""), status: String(i.status || "") }))
        : [];
      const maintenances = Array.isArray(j?.scheduled_maintenances)
        ? j.scheduled_maintenances.slice(0, 2).map((m) => ({ name: String(m.name || ""), scheduledFor: String(m.scheduled_for || "") }))
        : [];
      const data = { ok: true, indicator, description, incidents, maintenances, stale: false };
      cache = { at: tNow, data };
      return { ...data, cached: false };
    } catch {
      if (cache) return { ...cache.data, stale: true, cached: true };
      return { ok: false, indicator: "unknown", description: "Status unavailable", incidents: [], maintenances: [], stale: true, cached: false };
    }
  }

  async function fetchNewsItems() {
    if (!news || typeof news.latest !== "function") return [];
    try {
      const r = await news.latest({ sim: "iracing", limit: 3 });
      return Array.isArray(r && r.items) ? r.items.slice(0, 3) : [];
    } catch {
      return [];
    }
  }

  async function formatSummary({ lang = "es", section = "all", origin = "https://muntru.me" } = {}) {
    const en = lang === "en";
    const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
    const lines = [en ? "**iRacing · Status & Updates**" : "**iRacing · Estado y Novedades**"];

    if (section === "all" || section === "estado" || section === "status") {
      const st = await fetchStatus();
      const stateTag = st.indicator === "none" ? "[OK]" : st.indicator === "minor" ? (en ? "[Minor]" : "[Aviso]") : st.indicator === "major" || st.indicator === "critical" ? (en ? "[Alert]" : "[Incidencia]") : "[--]";
      const label = st.ok ? st.description : (en ? "Could not reach status portal" : "No se pudo consultar el portal de estado");
      lines.push(`**${en ? "Servers" : "Servidores"} ${stateTag}:** ${label}${st.stale ? (en ? " _(cached)_" : " _(caché)_") : ""}`);
      for (const inc of st.incidents) {
        if (inc.name) lines.push(`• ${inc.name} (${inc.status})`);
      }
      for (const m of st.maintenances) {
        if (m.name) lines.push(`• ${en ? "Maintenance" : "Mantenimiento"}: ${m.name}`);
      }
    }

    if (section === "all" || section === "noticias" || section === "news") {
      const items = await fetchNewsItems();
      if (items.length) {
        lines.push(en ? "**Recent X.com / community updates:**" : "**Novedades recientes en X.com:**");
        for (const it of items) {
          const snippet = String(it.text || "").replace(/\s+/g, " ").trim().slice(0, 110);
          lines.push(`• ${snippet}${it.url ? ` (<${it.url}>)` : ""}`);
        }
      } else if (extraAccounts.length) {
        lines.push((en ? "X feeds: " : "Fuentes X: ") + extraAccounts.map((h) => `<https://x.com/${h}>`).join(" · "));
      }
    }

    lines.push(
      (en ? "Portals: " : "Portales: ") +
      `<https://status.iracing.com> · <https://www.iracing.com/news/> · <${site}/calendar/> · <${site}/setups/>`
    );
    return suppressLinkPreviews(lines.join("\n"));
  }

  return { fetchStatus, formatSummary, ttlMs };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  if (process.argv.includes("--dry-run")) {
    const fakeFetch = async (url) => {
      if (String(url).includes("status.iracing.com")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: { indicator: "none", description: "All Systems Operational" },
            incidents: [],
            scheduled_maintenances: [{ name: "Season Patch Deploy", scheduled_for: "2026-12-15T13:00:00Z" }],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => 'data: {"token":"<think>check</think>Para Spa GT3 empieza con la base en https://muntru.me/setups/ y vigila presiones."}\n\ndata: {"meta":{"provider":"workers-ai","model":"llama-4"}}\n\n',
      };
    };
    const feed = createIracingFeed({ fetchImpl: fakeFetch });
    const ai = await askMuntrumeAi({ question: "Consejo rápido para Spa GT3", fetchImpl: fakeFetch });
    console.log("[iracing-feed] offline dry-run (ES):");
    console.log(await feed.formatSummary({ lang: "es" }));
    console.log("\n[muntrume-ai] offline dry-run:");
    console.log(ai ? ai.text : "null");
  } else {
    console.log("Usage: node discord-bot/iracing-feed.mjs --dry-run");
  }
}
