/**
 * Muntru Bot · Shared DM-to-owner helper (0 D1 reads, existing Gateway DO storage only).
 *
 * Resolves Alberto the same way the daily summary does:
 *   OWNER_USER_ID / DISCORD_OWNER_USER_ID, else guild member search for DISCORD_OWNER_QUERY
 *   ("Alberto Trujillo II"), cached as dailyOwnerId.
 * Rate limit, per-kind cooldown and mute live in DO storage key owner_dm_state_v1.
 */

import { emailOwnerSafe } from "./owner-mail.mjs";

export const OWNER_DM_STATE_KEY = "owner_dm_state_v1";
export const OWNER_DM_RATE_MAX = 12;
export const OWNER_DM_RATE_WINDOW_MS = 10 * 60 * 1000;
export const OWNER_EMBED_ACCENT = 0x00e699;
export const OWNER_EMBED_DARK = 0x141a19;
export const OWNER_EMBED_WARN = 0xe1251b;
const SNOWFLAKE_RE = /^\d{15,22}$/;
const DEFAULT_OWNER_QUERY = "Alberto Trujillo II";
const DEFAULT_GUILD_ID = "1188239582865661992";

/** Discreet UTC + CET timestamp for minimalist Discord embed footers (zero emojis). */
export function formatOwnerFooterStamp(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const utc = d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  let cet = "";
  try {
    cet = new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(d) + " CET";
  } catch {}
  return cet ? `Muntru Bot · ${utc} · ${cet}` : `Muntru Bot · ${utc}`;
}

export function emptyOwnerDmState() {
  return { muteUntil: 0, sends: [], lastByKind: {} };
}

function normalizeState(raw) {
  const base = emptyOwnerDmState();
  if (!raw || typeof raw !== "object") return base;
  return {
    muteUntil: Number(raw.muteUntil) || 0,
    sends: Array.isArray(raw.sends) ? raw.sends.map(Number).filter((n) => Number.isFinite(n)) : [],
    lastByKind: raw.lastByKind && typeof raw.lastByKind === "object" ? { ...raw.lastByKind } : {},
  };
}

export async function loadOwnerDmState(store) {
  if (!store) return emptyOwnerDmState();
  return normalizeState(await store.get(OWNER_DM_STATE_KEY).catch(() => null));
}

export async function saveOwnerDmState(store, state) {
  if (store) await store.put(OWNER_DM_STATE_KEY, normalizeState(state));
}

/** Same resolution order as daily-digest.mjs, plus the wrangler OWNER_USER_ID already used by the owner digest. */
export async function resolveOwnerId({ env = {}, api = null, store = null } = {}) {
  const explicit = String(env.OWNER_USER_ID || env.DISCORD_OWNER_USER_ID || "").trim();
  if (SNOWFLAKE_RE.test(explicit)) return explicit;
  const cached = store ? await store.get("dailyOwnerId").catch(() => null) : null;
  if (cached && SNOWFLAKE_RE.test(String(cached))) return String(cached);
  const guildId = String(env.DISCORD_GUILD_ID || DEFAULT_GUILD_ID).trim();
  const ownerQuery = String(env.DISCORD_OWNER_QUERY || DEFAULT_OWNER_QUERY).trim();
  if (!api || !SNOWFLAKE_RE.test(guildId) || !ownerQuery) return null;
  const res = await api("GET", "/guilds/" + guildId + "/members/search?query=" + encodeURIComponent(ownerQuery) + "&limit=5");
  if (!res || !res.ok || !Array.isArray(res.data)) return null;
  const targetLow = ownerQuery.toLowerCase();
  const match = res.data.find((m) => {
    const names = [m?.nick, m?.user?.global_name, m?.user?.username].filter(Boolean).map((s) => String(s).toLowerCase());
    return names.some((n) => n === targetLow || n.includes(targetLow));
  }) || res.data[0];
  const id = match && match.user && match.user.id ? String(match.user.id) : null;
  if (id && SNOWFLAKE_RE.test(id) && store) await store.put("dailyOwnerId", id);
  return id;
}

export async function setOwnerMute({ store, minutes, now = () => Date.now() } = {}) {
  const mins = Math.max(0, Math.min(7 * 24 * 60, Number(minutes) || 0));
  const state = await loadOwnerDmState(store);
  state.muteUntil = mins > 0 ? now() + mins * 60_000 : 0;
  await saveOwnerDmState(store, state);
  return { muteUntil: state.muteUntil, minutes: mins };
}

export function muteStatus(state, nowMs = Date.now()) {
  const until = Number(state?.muteUntil) || 0;
  if (until > nowMs) return { muted: true, muteUntil: until, remainingMin: Math.ceil((until - nowMs) / 60_000) };
  return { muted: false, muteUntil: 0, remainingMin: 0 };
}

/**
 * Sends a text DM to the owner only. Honours mute (unless bypassMute), global rate limit and per-kind cooldown.
 * kind examples: alert, health, digest, help.
 */
export async function sendOwnerDmText({
  api,
  env = {},
  store = null,
  content = "",
  embed = null,
  kind = "alert",
  cooldownMs = 0,
  bypassMute = false,
  bypassRate = false,
  now = () => Date.now(),
} = {}) {
  const text = String(content || "").trim();
  if (!text && !embed) return { ok: false, reason: "empty" };
  if (typeof api !== "function") return { ok: false, reason: "no_api" };
  const t = now();
  const state = await loadOwnerDmState(store);
  if (!bypassMute && state.muteUntil > t) return { ok: false, reason: "muted", muteUntil: state.muteUntil };
  const windowStart = t - OWNER_DM_RATE_WINDOW_MS;
  state.sends = state.sends.filter((ms) => ms >= windowStart);
  if (!bypassRate && state.sends.length >= OWNER_DM_RATE_MAX) return { ok: false, reason: "rate_limited" };
  const lastKind = Number(state.lastByKind[kind] || 0);
  if (cooldownMs > 0 && lastKind && t - lastKind < cooldownMs) return { ok: false, reason: "cooldown", waitMs: cooldownMs - (t - lastKind) };

  const owner = await resolveOwnerId({ env, api, store });
  if (!owner) return { ok: false, reason: "owner_not_found" };

  const dm = await api("POST", "/users/@me/channels", { recipient_id: owner });
  if (!dm || !dm.ok || !dm.data || !dm.data.id) return { ok: false, reason: "dm_open_failed", status: dm ? dm.status : 0 };
  if (dm.data.recipients && Array.isArray(dm.data.recipients) && dm.data.recipients.length && !dm.data.recipients.some((u) => String(u.id) === owner)) {
    return { ok: false, reason: "recipient_refused" };
  }
  const msgBody = embed
    ? { embeds: [embed], allowed_mentions: { parse: [] } }
    : { content: text.slice(0, 1900), flags: 4, allowed_mentions: { parse: [] } };
  const sent = await api("POST", "/channels/" + dm.data.id + "/messages", msgBody);
  if (!sent || !sent.ok) return { ok: false, reason: "dm_send_failed", status: sent ? sent.status : 0 };

  state.sends.push(t);
  state.lastByKind[kind] = t;
  await saveOwnerDmState(store, state);
  const mailText = text || (embed && embed.title ? embed.title : "");
  const mail = await emailOwnerSafe({ env, subject: "Muntru Bot · " + kind, text: mailText });
  return { ok: true, messageId: sent.data?.id || null, recipientId: owner, email: mail, embed: embed || null };
}

export function isOwnerUser(userId, env = {}) {
  const uid = String(userId || "");
  const owner = String(env.OWNER_USER_ID || env.DISCORD_OWNER_USER_ID || "").trim();
  return Boolean(uid && owner && uid === owner);
}

export const TEAM_ADMIN_ROLE_ID = "1188244948546506843";

export function isOwnerOrTeamAdmin(interaction, env = {}) {
  const uid = String(interaction?.member?.user?.id || interaction?.user?.id || "");
  if (isOwnerUser(uid, env)) return true;
  const roles = (interaction?.member?.roles || []).map(String);
  if (roles.includes(TEAM_ADMIN_ROLE_ID)) return true;
  try {
    const p = BigInt(interaction?.member?.permissions || "0");
    if ((p & 8n) !== 0n) return true;
  } catch {}
  return false;
}
