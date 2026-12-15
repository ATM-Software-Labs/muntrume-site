/**
 * Muntru Bot · Per-channel teammate roles + hard Discord write guards (0 Cloudflare D1 reads).
 *
 * Roles:
 * - setups     -> SETUPS: .sto requests, "setup va mal" diagnosis, Garage 61 upload queue (trace only).
 * - races      -> RACES: ordered race summaries, iR/SR, alerts, clean reposts (no "(_R)", no fake times).
 * - automated  -> AUTOMATED: bot feeds only; the bot never chats there, it only receives clean reposts.
 * - raceForum  -> RACE FORUM: natural teammate tone, restrained reactions, curated useful contributions.
 * - community  -> COMMUNITY: same tone as the forum; useful contributions are curated into RACE FORUM.
 * - general    -> #general: the bot NEVER posts, edits, reacts or opens threads there (hard guard).
 *
 * Privacy guard: AUTOMATED, RACES, SETUPS, RACE FORUM and COMMUNITY stay public. Any write that would
 * deny VIEW_CHANNEL to @everyone on them is refused before it reaches Discord.
 */

import { GENERAL_CHANNEL_ID, CHANNEL_ROUTES } from "./channel-policy.mjs";

export const ROLES = Object.freeze({
  SETUPS: "setups",
  RACES: "races",
  AUTOMATED: "automated",
  RACE_FORUM: "raceForum",
  COMMUNITY: "community",
  GENERAL: "general",
  OTHER: "other",
});

export const PUBLIC_PROTECTED_ROLES = Object.freeze([
  ROLES.SETUPS,
  ROLES.RACES,
  ROLES.AUTOMATED,
  ROLES.RACE_FORUM,
  ROLES.COMMUNITY,
]);

/** What the bot is allowed to do in each role (consumed by the Gateway message handler). */
export const ROLE_BEHAVIOR = Object.freeze({
  setups: Object.freeze({ diagnose: true, setupRequests: true, g61Queue: true, chat: true, curateTo: null }),
  races: Object.freeze({ diagnose: false, setupRequests: false, g61Queue: false, chat: false, curateTo: null }),
  automated: Object.freeze({ diagnose: false, setupRequests: false, g61Queue: false, chat: false, curateTo: null }),
  raceForum: Object.freeze({ diagnose: false, setupRequests: true, g61Queue: false, chat: true, curateTo: null }),
  community: Object.freeze({ diagnose: false, setupRequests: true, g61Queue: false, chat: true, curateTo: "raceForum" }),
  general: Object.freeze({ diagnose: false, setupRequests: false, g61Queue: false, chat: false, curateTo: null }),
  other: Object.freeze({ diagnose: false, setupRequests: false, g61Queue: false, chat: false, curateTo: null }),
});

const VIEW_CHANNEL = 1024n;

/** Known channel ids (fallback when the Gateway has not cached the guild channel tree yet). */
export const DEFAULT_ROLE_BY_CHANNEL_ID = Object.freeze({
  [CHANNEL_ROUTES.setups]: ROLES.SETUPS,
  [CHANNEL_ROUTES.series]: ROLES.RACES,
  "1302272941643272243": ROLES.RACES, // #laps
  [CHANNEL_ROUTES.raceForum]: ROLES.RACE_FORUM,
  "1581819115767599194": ROLES.AUTOMATED, // #bop-laps
  "1310645521664311328": ROLES.COMMUNITY, // clips
  "1581462690357051534": ROLES.COMMUNITY, // off-topic
  "1310649303009853542": ROLES.COMMUNITY, // free games
});

const NAME_RULES = [
  { re: /\bsetups?\b|reglajes?|garage\s*61|\bg61\b/i, role: ROLES.SETUPS },
  { re: /automat|bot[-_\s]?feed|bop[-_\s]?laps?|alert/i, role: ROLES.AUTOMATED },
  { re: /race[-_\s]*forum|foro|f[oò]rum/i, role: ROLES.RACE_FORUM },
  { re: /\braces?\b|carreras?|curses|result|resultad|\blaps?\b|series/i, role: ROLES.RACES },
  { re: /communit|comunidad|comunitat|off[-_\s]?topic|clips?|free[-_\s]?games|paddock/i, role: ROLES.COMMUNITY },
];

function roleFromName(name) {
  const n = String(name || "");
  if (!n) return null;
  for (const r of NAME_RULES) if (r.re.test(n)) return r.role;
  return null;
}

function generalId(env = {}) {
  return String(env?.GENERAL_CHANNEL_ID || env?.DISCORD_CH_PADDOCK_GENERAL || GENERAL_CHANNEL_ID).trim();
}

/**
 * In-memory guild channel tree (filled from GUILD_CREATE / CHANNEL_* / THREAD_* Gateway events).
 * Map<channelId, { name, parentId, type }>. No storage, no D1.
 */
export function createChannelMeta() {
  const map = new Map();
  function upsert(ch) {
    if (!ch || !ch.id) return;
    map.set(String(ch.id), {
      name: String(ch.name || ""),
      parentId: ch.parent_id ? String(ch.parent_id) : null,
      type: Number(ch.type ?? -1),
    });
  }
  function remove(id) { map.delete(String(id || "")); }
  function ingestGuild(guild) {
    for (const ch of guild?.channels || []) upsert(ch);
    for (const th of guild?.threads || []) upsert(th);
  }
  return { map, upsert, remove, ingestGuild, get: (id) => map.get(String(id || "")) || null };
}

/**
 * Resolves the teammate role for a channel: #general > explicit id map > category name > own name
 * (threads climb to their parent channel first).
 */
export function resolveChannelRole(channelId, { env = {}, meta = null } = {}) {
  const id = String(channelId || "").trim();
  if (!id) return ROLES.OTHER;
  if (id === generalId(env)) return ROLES.GENERAL;
  const custom = env?.CHANNEL_ROLE_MAP && typeof env.CHANNEL_ROLE_MAP === "object" ? env.CHANNEL_ROLE_MAP : null;
  const chain = [];
  let cur = id;
  for (let i = 0; i < 3 && cur; i++) {
    chain.push(cur);
    const m = meta && typeof meta.get === "function" ? meta.get(cur) : null;
    cur = m?.parentId || null;
  }
  for (const cid of chain) {
    if (cid === generalId(env)) return ROLES.GENERAL;
    if (custom && custom[cid] && Object.values(ROLES).includes(custom[cid])) return custom[cid];
    if (DEFAULT_ROLE_BY_CHANNEL_ID[cid]) return DEFAULT_ROLE_BY_CHANNEL_ID[cid];
  }
  // Category name wins over the channel name (e.g. "#tips" inside COMMUNITY is community).
  for (let i = chain.length - 1; i >= 0; i--) {
    const m = meta && typeof meta.get === "function" ? meta.get(chain[i]) : null;
    if (m && m.type === 4) {
      const r = roleFromName(m.name);
      if (r) return r;
    }
  }
  for (const cid of chain) {
    const m = meta && typeof meta.get === "function" ? meta.get(cid) : null;
    const r = roleFromName(m?.name);
    if (r) return r;
  }
  return ROLES.OTHER;
}

export function isProtectedPublicChannel(channelId, opts = {}) {
  return PUBLIC_PROTECTED_ROLES.includes(resolveChannelRole(channelId, opts));
}

function deniesEveryoneView(overwrite, guildId) {
  if (!overwrite || !guildId || String(overwrite.id || "") !== String(guildId)) return false;
  try { return (BigInt(overwrite.deny || 0) & VIEW_CHANNEL) !== 0n; } catch { return false; }
}

/**
 * Hard guard for every Discord REST write. Returns a reason string when the call must be refused,
 * or null when it is allowed.
 * - #general: no POST/PATCH/PUT on messages, reactions or threads (DELETE for cleanup stays allowed).
 * - Protected public channels: no overwrite that hides them from @everyone (no privatising).
 */
export function guardDiscordWrite(method, route, body, { env = {}, meta = null } = {}) {
  const m = String(method || "GET").toUpperCase();
  if (m === "GET" || m === "HEAD") return null;
  const r = String(route || "");
  const gen = generalId(env);
  const chMatch = r.match(/^\/channels\/(\d+)(\/.*)?$/);
  if (chMatch) {
    const chId = chMatch[1];
    const rest = chMatch[2] || "";
    if (chId === gen && m !== "DELETE" && /^\/(messages|threads|typing)/.test(rest)) return "general_channel_write_blocked";
    if (chId === gen && m === "PATCH" && rest === "" ) return "general_channel_edit_blocked";
    const guildId = String(env?.DISCORD_GUILD_ID || "").trim();
    const protectedCh = isProtectedPublicChannel(chId, { env, meta });
    if (protectedCh && m === "PATCH" && rest === "" && body && Array.isArray(body.permission_overwrites)) {
      if (body.permission_overwrites.some((ow) => deniesEveryoneView(ow, guildId))) return "protected_channel_privatize_blocked";
    }
    const permMatch = rest.match(/^\/permissions\/(\d+)$/);
    if (protectedCh && permMatch && m === "PUT" && deniesEveryoneView({ id: permMatch[1], deny: body?.deny }, guildId)) {
      return "protected_channel_privatize_blocked";
    }
  }
  return null;
}

/** Forces interaction replies that land in #general to be ephemeral (visible only to the caller). */
export function enforceEphemeralInGeneral(interaction, response, env = {}) {
  if (!response || typeof response !== "object") return response;
  const chId = String(interaction?.channel_id || interaction?.channel?.id || "");
  if (chId !== generalId(env)) return response;
  if (Number(response.type) !== 4) return response;
  const data = { ...(response.data || {}) };
  data.flags = (Number(data.flags || 0) | 64);
  return { ...response, data };
}
