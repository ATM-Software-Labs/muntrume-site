#!/usr/bin/env node
/**
 * Muntrume Motorsport · Fixed VOICE channel naming & controlled initial intro sender (0 D1 reads).
 *
 * - VOICE_CHANNELS: canonical 6 voice rooms (Paddock Lounge, Training Room, Race Room, Pit Wall 1, Pit Wall 2, Pit Lane AFK).
 * - sendControlledIntro: restricted strictly to explicit Snowflake IDs in DISCORD_INTRO_CHANNEL_IDS,
 *   defaults to dry-run (DISCORD_INTRO_DRY_RUN !== "0"), minimalist text with <url> no-preview and flags: 4.
 *
 * Usage
 *   node workers/muntru-bot/voice-and-intro.mjs --dry-run
 *   node workers/muntru-bot/voice-and-intro.mjs --live   # only sends to DISCORD_INTRO_CHANNEL_IDS when DISCORD_BOT_TOKEN is set
 */

import path from "node:path";
import { suppressLinkPreviews } from "../../discord-bot/inactivity-watcher.mjs";
import { loadLocalToken } from "../../discord-bot/manage-bot-messages.mjs";

const DISCORD_API = "https://discord.com/api/v10";
const SNOWFLAKE_RE = /^\d{15,22}$/;

export const VOICE_CHANNELS = [
  { key: "paddockLounge", name: "Paddock Lounge", es: "Salón del Paddock", en: "Paddock Lounge", role: { es: "Charla abierta del equipo", en: "Open team voice chat" } },
  { key: "trainingRoom", name: "Training Room", es: "Sala de Entreno", en: "Training Room", role: { es: "Prácticas y tandas de setup", en: "Practice & setup runs" } },
  { key: "raceRoom", name: "Race Room", es: "Sala de Carrera", en: "Race Room", role: { es: "Sesiones oficiales y especiales", en: "Official & special races" } },
  { key: "pitWall1", name: "Pit Wall 1", es: "Muro de Boxes 1", en: "Pit Wall 1", role: { es: "Ingeniería / Equipo 1 (Endurance)", en: "Engineering / Squad 1 (Endurance)" } },
  { key: "pitWall2", name: "Pit Wall 2", es: "Muro de Boxes 2", en: "Pit Wall 2", role: { es: "Ingeniería / Equipo 2 (Endurance)", en: "Engineering / Squad 2 (Endurance)" } },
  { key: "pitLaneAfk", name: "Pit Lane AFK", es: "Pit Lane AFK", en: "Pit Lane AFK", role: { es: "Canal inactivo (AFK)", en: "AFK channel" } },
];

export const VOICE_CHANNEL_NAMES = VOICE_CHANNELS.map((v) => v.name);

export const INTRO_ENV_KEYS = [
  "DISCORD_INTRO_CHANNEL_IDS",
  "DISCORD_INTRO_DRY_RUN",
];

export function parseIntroChannelIds(raw) {
  if (!raw) return [];
  const seen = new Set();
  const out = [];
  for (const tok of String(raw).split(/[\s,;]+/)) {
    const id = tok.trim();
    if (SNOWFLAKE_RE.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/** Builds a short, minimalist ES/EN intro message with <url> no-preview formatting. */
export function buildIntroMessage({ lang = "es", origin = "https://muntru.me", botUrl = "https://bot.muntru.me" } = {}) {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const voiceList = VOICE_CHANNEL_NAMES.join(" · ");
  const text = lang === "en"
    ? [
        "**Muntru Bot online** — DM & server ready (0 D1 · no link previews)",
        "Commands: `/tip`, `/ask-ai`, `/iracing`, `/setups`, `/quick`, `/channels`, `/status`",
        `Voice rooms: ${voiceList}`,
        `Links: <${bot}> · <${site}/setups/> · <${site}/calendar/> · <${site}/endurance/>`,
      ].join("\n")
    : [
        "**Muntru Bot operativo** — disponible en DM y servidor (0 D1 · sin previews)",
        "Comandos: `/consejo`, `/preguntar`, `/iracing`, `/setups`, `/rapido`, `/canales`, `/estado`",
        `Salas de voz: ${voiceList}`,
        `Enlaces: <${bot}> · <${site}/setups/> · <${site}/calendar/> · <${site}/endurance/>`,
      ].join("\n");
  return suppressLinkPreviews(text);
}

/**
 * Controlled initial send: ONLY targets explicit Snowflake IDs in DISCORD_INTRO_CHANNEL_IDS.
 * Defaults to dryRun=true unless explicitly disabled (DISCORD_INTRO_DRY_RUN="0" and dryRun !== true).
 */
export async function sendControlledIntro({ env = {}, api, dryRun, lang = "es" } = {}) {
  const ids = parseIntroChannelIds(env.DISCORD_INTRO_CHANNEL_IDS);
  const effectiveDry = dryRun !== undefined ? Boolean(dryRun) : (env.DISCORD_INTRO_DRY_RUN !== "0");
  const content = buildIntroMessage({
    lang,
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    botUrl: env.BOT_PUBLIC_URL || env.PUBLIC_BOT_ORIGIN || "https://bot.muntru.me",
  });
  if (!ids.length) {
    return { ok: true, dryRun: effectiveDry, reason: "no_channels_configured", results: [], content };
  }
  const results = [];
  for (const channelId of ids) {
    if (effectiveDry) {
      results.push({ channelId, action: "dry_run", content });
      continue;
    }
    const r = await api("POST", `/channels/${channelId}/messages`, {
      content,
      flags: 4, // SUPPRESS_EMBEDS
      allowed_mentions: { parse: [] },
    });
    results.push({ channelId, action: r && r.ok ? "sent" : "failed", status: r ? r.status : 0 });
  }
  return { ok: true, dryRun: effectiveDry, results, content };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  const live = process.argv.includes("--live");
  const dryRun = !live || process.argv.includes("--dry-run");
  const env = { ...process.env };
  if (dryRun) {
    const out = await sendControlledIntro({
      env: { ...env, DISCORD_INTRO_CHANNEL_IDS: env.DISCORD_INTRO_CHANNEL_IDS || "1188239583478022167" },
      dryRun: true,
      lang: String(env.ONBOARDING_LANG || "es").toLowerCase().startsWith("en") ? "en" : "es",
    });
    console.log("[voice-and-intro] dry-run (posted=0):");
    console.log(out.content);
    process.exit(0);
  }
  const token = loadLocalToken();
  if (!token) {
    console.error("[voice-and-intro] missing DISCORD_BOT_TOKEN in env or .dev.vars/.env");
    process.exit(1);
  }
  const api = async (method, route, body) => {
    const res = await fetch(DISCORD_API + route, {
      method,
      headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: res.ok, status: res.status };
  };
  const out = await sendControlledIntro({ env, api, dryRun: false });
  console.log("[voice-and-intro] live result:", JSON.stringify({ ok: out.ok, reason: out.reason, results: out.results }));
}
