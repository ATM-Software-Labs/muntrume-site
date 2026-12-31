/**
 * Muntru Bot · Strict `#general` Silence Policy, Channel Routing & Concrete-Data Guard (0 D1 reads).
 *
 * Channel routing:
 * - Logs, audits & tests           -> `#bot-log` (1581462727489232987, Staff / Admin only)
 * - `.sto` & Garage 61 updates     -> `#setups` (1218987338600939590, Setups / Ingeniería & Endurance Team)
 * - Event conditions & briefing    -> `#races` / endurance (1374758830977712148)
 * - YouTube/X/Reddit/iRacing radar -> `#race-forum` (1351882142078079017) + `#races` (1374758830977712148)
 * - `#general` (1188239583478022167): ZERO automated posts; only explicit @mentions (with anti-spam cooldown)
 *   or public slash commands.
 */

import { rewriteDiscordInvites } from "./invite-links.mjs";

export const GENERAL_CHANNEL_ID = "1188239583478022167";
export const DEFAULT_GENERAL_COOLDOWN_MS = 120_000; // 2 minutes anti-spam in #general

export const CHANNEL_ROUTES = Object.freeze({
  general: GENERAL_CHANNEL_ID,
  logs: "1581462727489232987",
  setups: "1218987338600939590",
  series: "1374758830977712148",
  raceForum: "1351882142078079017",
});

const BANNED_FILLER_RE = /^(?:\*{0,2}radio\s+check[^.\n]*\.?\*{0,2}\s*|no\s+encuentro\s+nada\s+claro\s+sobre\s+eso\.?\s*)/i;
const LEADING_EMOJI_RE = /^(?:[\p{Extended_Pictographic}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u2705\u26A0\u2713\u2714\u2717][\uFE0E\uFE0F\u200D]*\s*)+/gu;

export function isGeneralChannel(channelId, env = {}) {
  const genId = String(env?.GENERAL_CHANNEL_ID || env?.DISCORD_CH_PADDOCK_GENERAL || GENERAL_CHANNEL_ID).trim();
  return Boolean(channelId && String(channelId).trim() === genId);
}

/**
 * Blocks any automated notification/log/test/digest from posting into `#general`.
 */
export function isAutomatedPostBlocked(channelId, env = {}) {
  if (String(env?.GENERAL_SILENCE_POLICY || "strict").toLowerCase() === "off") return false;
  return isGeneralChannel(channelId, env);
}

/**
 * Anti-spam cooldown for explicit `@mention` replies in `#general`.
 */
export function canReplyToGeneralMention(lastReplyMs, nowMs = Date.now(), cooldownMs = DEFAULT_GENERAL_COOLDOWN_MS) {
  const last = Number(lastReplyMs || 0);
  const cd = Math.max(10_000, Number(cooldownMs || DEFAULT_GENERAL_COOLDOWN_MS));
  return !last || (nowMs - last) >= cd;
}

/**
 * Strips banned filler openers and leading emojis from bot text.
 */
export function sanitizeBotText(text) {
  if (typeof text !== "string") return "";
  return rewriteDiscordInvites(text)
    .replace(LEADING_EMOJI_RE, "")
    .replace(BANNED_FILLER_RE, "")
    .trimStart();
}
