#!/usr/bin/env node
/**
 * Muntrume Motorsport · Recommended Discord channel structure (ES / EN, 0 D1 reads).
 *
 * Maps 9 clean channel roles (pit entry, paddock general, calendar & BoP, fixed setups,
 * endurance & stints, telemetry, liveries & skins, resources & brand, bot & support)
 * to configurable environment channel IDs, rendering minimalist no-preview (<url>) guides.
 *
 * Usage
 *   node discord-bot/channel-structure.mjs --dry-run
 */

import path from "node:path";
import { suppressLinkPreviews } from "./inactivity-watcher.mjs";
import { VOICE_CHANNEL_NAMES } from "../workers/muntru-bot/voice-and-intro.mjs";

const SNOWFLAKE_RE = /^\d{15,22}$/;

export const CHANNEL_STRUCTURE = [
  {
    key: "pitEntry",
    envKey: "DISCORD_CH_PIT_ENTRY",
    slug: { en: "pit-entry", es: "entrada-boxes" },
    label: { en: "Pit Entry", es: "Entrada a Boxes" },
    purpose: { en: "Welcome, rules & roles", es: "Bienvenida, normas y roles" },
    path: "/join/",
  },
  {
    key: "paddockGeneral",
    envKey: "DISCORD_CH_PADDOCK_GENERAL",
    slug: { en: "paddock-general", es: "paddock-general" },
    label: { en: "Paddock General", es: "Paddock General" },
    purpose: { en: "Main team chat & check-ins", es: "Charla general del equipo" },
    path: "/discord/",
  },
  {
    key: "calendarBop",
    envKey: "DISCORD_CH_CALENDAR_BOP",
    slug: { en: "calendar-bop", es: "calendario-bop" },
    label: { en: "Calendar & BoP", es: "Calendario y BoP" },
    purpose: { en: "Weekly schedule, series & BoP", es: "Calendario semanal, series y BoP" },
    path: "/calendar/",
  },
  {
    key: "fixedSetups",
    envKey: "DISCORD_CH_FIXED_SETUPS",
    slug: { en: "fixed-setups", es: "setups-fixed" },
    label: { en: "Fixed Setups", es: "Setups Fixed" },
    purpose: { en: "Baseline setups & balance notes", es: "Setups base y notas de balance" },
    path: "/setups/",
  },
  {
    key: "enduranceStints",
    envKey: "DISCORD_CH_ENDURANCE_STINTS",
    slug: { en: "endurance-stints", es: "resistencia-stints" },
    label: { en: "Endurance & Stints", es: "Resistencia y Stints" },
    purpose: { en: "Special events, squads & fuel", es: "Especiales, equipos y combustible" },
    path: "/endurance/",
  },
  {
    key: "telemetry",
    envKey: "DISCORD_CH_TELEMETRY",
    slug: { en: "telemetry", es: "telemetria" },
    label: { en: "Telemetry", es: "Telemetría" },
    purpose: { en: "Lap analysis & MMT Sync", es: "Análisis de vueltas y MMT Sync" },
    path: "/telemetry/",
  },
  {
    key: "liveriesSkins",
    envKey: "DISCORD_CH_LIVERIES_SKINS",
    slug: { en: "liveries-skins", es: "disenos-skins" },
    label: { en: "Liveries & Skins", es: "Diseños y Skins" },
    purpose: { en: "Paints, numbers & Skins Studio", es: "Pinturas, dorsales y Skins Studio" },
    url: "https://skins.muntru.me",
  },
  {
    key: "resourcesBrand",
    envKey: "DISCORD_CH_RESOURCES_BRAND",
    slug: { en: "resources-brand", es: "recursos-marca" },
    label: { en: "Resources & Brand", es: "Recursos y Marca" },
    purpose: { en: "Guides, brand kit & logos", es: "Guías, kit de marca y logos" },
    path: "/recursos/",
  },
  {
    key: "botSupport",
    envKey: "DISCORD_CH_BOT_SUPPORT",
    slug: { en: "bot-support", es: "bot-soporte" },
    label: { en: "Bot & Support", es: "Bot y Soporte" },
    purpose: { en: "Muntru Bot commands & help", es: "Comandos de Muntru Bot y ayuda" },
    path: "/bot/",
  },
];

export const CHANNEL_ENV_KEYS = CHANNEL_STRUCTURE.map((c) => c.envKey);

/**
 * Formats a minimalist, no-preview (<url>) server channel guide in ES or EN.
 * Links real <#channelId> mentions when configured in env; otherwise shows the recommended #slug.
 */
export function formatChannelGuide({ env = {}, lang = "es", origin = "https://muntru.me", botUrl = "https://bot.muntru.me" } = {}) {
  const en = lang === "en";
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const bot = String(botUrl || "https://bot.muntru.me").replace(/\/+$/, "");
  const header = en
    ? "**Muntrume Motorsport · Server Channels**"
    : "**Muntrume Motorsport · Canales del Servidor**";
  const lines = CHANNEL_STRUCTURE.map((c) => {
    const rawId = String(env[c.envKey] || "").trim();
    const ref = SNOWFLAKE_RE.test(rawId) ? `<#${rawId}>` : `\`#${c.slug.en}\``;
    const target = c.url ? c.url : site + c.path;
    return `• ${ref} **${en ? c.label.en : c.label.es}** — ${en ? c.purpose.en : c.purpose.es} (<${target}>)`;
  });
  const voiceLine = (en ? "**Voice:** " : "**Voz:** ") + VOICE_CHANNEL_NAMES.join(" · ");
  const footer = en
    ? `Bot: <${bot}> · Commands: \`/quick\`, \`/health\`, \`/test\`, \`/help\``
    : `Bot: <${bot}> · Comandos: \`/rapido\`, \`/salud\`, \`/probar\`, \`/ayuda\``;
  return suppressLinkPreviews([header, ...lines, voiceLine, footer].join("\n"));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  if (process.argv.includes("--dry-run")) {
    console.log("[channel-structure] offline dry-run (ES):");
    console.log(formatChannelGuide({ env: process.env, lang: "es" }));
    console.log("\n[channel-structure] offline dry-run (EN):");
    console.log(formatChannelGuide({ env: process.env, lang: "en" }));
  } else {
    console.log("Usage: node discord-bot/channel-structure.mjs --dry-run");
  }
}
