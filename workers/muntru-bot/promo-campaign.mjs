/**
 * Muntrume Motorsport · One-time, opt-in DM campaign to CURRENT server members (0 D1 reads).
 *
 * Legal / anti-spam contract:
 * - Audience: current members of guild 1188239582865661992 only (Discord lets bots DM users who share a server).
 *   Excluded: bots, the server owner, admins (Administrator permission or admin roles), anyone opted out (invite
 *   registry optedOut or outreach opt-out map), anyone who already got the welcome invitation, and the campaign owner.
 *   No emails, no D1 users, no scraped lists, no ex-members.
 * - Exactly ONE message per person, ever. No reminders. A failed DM (closed DMs) is closed with no retry.
 * - Throttle: at most one DM every 45 s and at most 20 per Madrid day; only inside the Gateway active window.
 * - Replies: "me interesa" -> interested (only Alberto is notified, by DM and in the daily digest);
 *   "no" / any opt-out phrase -> declined; no reply after 30 days -> expired. declined/expired/failed are
 *   permanently closed and the person is marked opted out, so nothing is ever sent again.
 * - Kill switch PROMO_CAMPAIGN_ENABLED (off unless "1"); dry-run by default (PROMO_CAMPAIGN_DRY_RUN !== "0") only counts.
 * - State lives in the EXISTING Gateway Durable Object storage (key "promo_campaign_v1").
 */

import { isOptOut } from "./invite-flow.mjs";
import { sendOwnerDm } from "./owner-digest.mjs";

export const PROMO_CAMPAIGN_KEY = "promo_campaign_v1";
export const CAMPAIGN_MIN_INTERVAL_MS = 45_000;
export const CAMPAIGN_DAILY_CAP = 20;
export const CAMPAIGN_EXPIRY_MS = 30 * 24 * 60 * 60_000;
export const CAMPAIGN_LINKS = Object.freeze({ join: "https://muntru.me/join/", bot: "https://bot.muntru.me/" });
const CLOSED = new Set(["declined", "expired", "failed"]);

const TEXT = {
  es: (name) =>
    "¡Hola" + name + "! Soy Muntru Bot, el bot de Muntrume Motorsport. Te escribo una sola vez porque estás en nuestro servidor de Discord.\n\n" +
    "Qué hago: ayudo con setups y telemetría, resumo resultados de carreras y respondo dudas sobre iRacing y el equipo.\n" +
    "Para conocerme: " + CAMPAIGN_LINKS.join + "\nQué puedo hacer: " + CAMPAIGN_LINKS.bot + "\n\n" +
    "Si te interesa, responde «me interesa» y te cuento más. Si respondes «no», o si no respondes, no volveré a escribirte.",
  en: (name) =>
    "Hi" + name + "! I'm Muntru Bot, the Muntrume Motorsport bot. I'm messaging you just once because you're in our Discord server.\n\n" +
    "What I do: I help with setups and telemetry, summarise race results and answer questions about iRacing and the team.\n" +
    "Get to know me: " + CAMPAIGN_LINKS.join + "\nWhat I can do: " + CAMPAIGN_LINKS.bot + "\n\n" +
    "If you're interested, reply \"I'm interested\" and I'll tell you more. If you reply \"no\", or don't reply, I won't message you again.",
};

export function buildCampaignMessage({ lang = "es", name = "" } = {}) {
  const l = lang === "en" ? "en" : "es";
  const nm = name ? " " + String(name).replace(/[@<>#*_\x60~|]/g, "").slice(0, 32) : "";
  return { content: TEXT[l](nm), lang: l };
}

function norm(text) {
  return String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s']/g, " ").replace(/\s+/g, " ").trim();
}
const INTERESTED = [
  /\bme interesa\b/, /\bestoy interesad[oa]\b/, /\bsi,? me interesa\b/, /\bcuentame mas\b/, /\bquiero saber mas\b/,
  /\b(i'm|im|i am) interested\b/, /\binterested\b/, /\btell me more\b/, /^(si|yes|yeah|vale|ok|claro)$/,
];

/** Classifies a reply to the campaign DM: "declined" | "interested" | null (unclear: left pending until 30 days). */
export function classifyCampaignReply(text) {
  const t = norm(text);
  if (!t) return null;
  if (/\bno\b/.test(t) && !/\bno hay problema\b/.test(t) && isOptOut(text, null, { isInviteReply: true })) return "declined";
  if (isOptOut(text, null, { isInviteReply: true })) return "declined";
  if (/\b(no|not)\b.*\binterest/.test(t)) return "declined";
  if (INTERESTED.some((re) => re.test(t))) return "interested";
  return null;
}

function emptyState() {
  return { users: {}, lastSendAt: 0, day: null, sentToday: 0, interestedNotified: 0 };
}

export function madridDay(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** Picks who may receive the single campaign DM. Pure function (testable). */
export function selectAudience({ members = [], roles = [], state, registryUsers = {}, outreachOptOut = {}, guildOwnerId = null, ownerUserId = null, adminRoleIds = [] } = {}) {
  const adminRoles = new Set(roles.filter((r) => (BigInt(r.permissions || "0") & 8n) !== 0n).map((r) => String(r.id)));
  for (const id of adminRoleIds) if (id) adminRoles.add(String(id));
  const out = { eligible: [], excluded: { bots: 0, admins: 0, opted_out: 0, already_invited: 0, already_campaigned: 0 } };
  for (const m of members) {
    const u = m && m.user;
    if (!u || !u.id) continue;
    const uid = String(u.id);
    if (u.bot) { out.excluded.bots++; continue; }
    if (uid === String(guildOwnerId || "") || uid === String(ownerUserId || "") || (m.roles || []).some((r) => adminRoles.has(String(r)))) { out.excluded.admins++; continue; }
    const reg = registryUsers[uid] || {};
    if (reg.optedOut || outreachOptOut[uid]) { out.excluded.opted_out++; continue; }
    const c = state && state.users ? state.users[uid] : null;
    if (c) { out.excluded.already_campaigned++; continue; }
    if (reg.invitedAt) { out.excluded.already_invited++; continue; }
    out.eligible.push({ id: uid, lang: reg.langHint || reg.lang || null, locale: null, name: m.nick || u.global_name || "" });
  }
  return out;
}

export function createPromoCampaign({ store, api, registry = null, env = {}, now = () => Date.now(), log = () => {}, isActive = () => true } = {}) {
  let st = null;
  async function load() {
    if (!st) {
      const saved = store ? await store.get(PROMO_CAMPAIGN_KEY).catch(() => null) : null;
      st = saved && typeof saved === "object" ? { ...emptyState(), ...saved, users: { ...(saved.users || {}) } } : emptyState();
    }
    return st;
  }
  async function save() { if (store) await store.put(PROMO_CAMPAIGN_KEY, st).catch(() => {}); }
  const guildId = () => String(env.DISCORD_GUILD_ID || "1188239582865661992");

  async function closeUser(uid, status, reason) {
    const s = await load();
    const r = s.users[uid] || (s.users[uid] = {});
    r.status = status; r.closedAt = now(); if (reason) r.reason = reason;
    await save();
    if (registry && typeof registry.markOptedOut === "function") await registry.markOptedOut(uid).catch(() => {});
  }

  /** Marks sent-but-unanswered records older than 30 days as expired (permanently closed). */
  async function expireOld() {
    const s = await load();
    let n = 0;
    for (const [uid, r] of Object.entries(s.users)) {
      if (r.status === "sent" && r.sentAt && now() - r.sentAt > CAMPAIGN_EXPIRY_MS) {
        await closeUser(uid, "expired", "no_reply_30d");
        n++;
      }
    }
    return n;
  }

  async function fetchAudience() {
    const [mem, rol, guild] = await Promise.all([
      api("GET", "/guilds/" + guildId() + "/members?limit=1000"),
      api("GET", "/guilds/" + guildId() + "/roles"),
      api("GET", "/guilds/" + guildId()),
    ]);
    if (!mem || !mem.ok || !Array.isArray(mem.data)) return { ok: false, reason: "members_unavailable", status: mem ? mem.status : 0 };
    if (registry) await registry.load();
    const registryUsers = registry && registry.users() ? registry.users() : {};
    const outreachOptOut = store ? ((await store.get("outreach_optout_map").catch(() => null)) || {}) : {};
    const s = await load();
    const adminRoleIds = [env.ADMIN_ROLE_IDS, env.FOUNDER_ROLE_IDS].flatMap((v) => String(v || "").split(/[\s,]+/)).concat(["1188244948546506843"]);
    const sel = selectAudience({
      members: mem.data, roles: rol && rol.ok && Array.isArray(rol.data) ? rol.data : [], state: s,
      registryUsers, outreachOptOut, guildOwnerId: guild && guild.ok ? guild.data?.owner_id : null,
      ownerUserId: env.OWNER_USER_ID || null, adminRoleIds,
    });
    return { ok: true, members: mem.data.length, ...sel };
  }

  /** Dry-run: counts only, sends nothing, writes nothing. */
  async function dryRun() {
    const a = await fetchAudience();
    if (!a.ok) return a;
    return { ok: true, dryRun: true, members: a.members, eligible: a.eligible.length, excluded: a.excluded, enabled: env.PROMO_CAMPAIGN_ENABLED === "1" };
  }

  /** One throttle step, called from the Gateway alarm. Sends at most ONE DM per call. */
  async function tick() {
    const expired = await expireOld();
    if (env.PROMO_CAMPAIGN_ENABLED !== "1") return { action: "skip", reason: "disabled", expired };
    if (env.PROMO_CAMPAIGN_DRY_RUN !== "0") return { action: "dry_run", ...(await dryRun()), expired };
    if (!isActive()) return { action: "skip", reason: "outside_active_window", expired };
    const s = await load();
    const t = now();
    if (t - (s.lastSendAt || 0) < CAMPAIGN_MIN_INTERVAL_MS) return { action: "skip", reason: "throttled", expired };
    const day = madridDay(t);
    if (s.day !== day) { s.day = day; s.sentToday = 0; }
    if (s.sentToday >= CAMPAIGN_DAILY_CAP) return { action: "skip", reason: "daily_cap", expired };
    const a = await fetchAudience();
    if (!a.ok) return { action: "skip", reason: a.reason, expired };
    const target = a.eligible[0];
    if (!target) return { action: "done", reason: "audience_exhausted", expired };
    // Reserve the slot BEFORE sending: one attempt per person, never retried.
    s.users[target.id] = { status: "sending", reservedAt: t };
    s.lastSendAt = t;
    await save();
    const lang = target.lang === "en" ? "en" : "es";
    const msg = buildCampaignMessage({ lang, name: target.name });
    let status = "failed", messageId = null, dmChannelId = null;
    const dm = await api("POST", "/users/@me/channels", { recipient_id: target.id });
    if (dm && dm.ok && dm.data && dm.data.id) {
      dmChannelId = String(dm.data.id);
      const res = await api("POST", "/channels/" + dmChannelId + "/messages", { content: msg.content, allowed_mentions: { parse: [] }, flags: 4 });
      if (res && res.ok) { status = "sent"; messageId = res.data?.id || null; }
    }
    if (status === "sent") {
      s.users[target.id] = { status: "sent", sentAt: now(), messageId, dmChannelId, lang };
      s.sentToday += 1;
      await save();
    } else {
      await closeUser(target.id, "failed", "dm_closed");
    }
    log({ msg: "promo_campaign", status });
    return { action: status, expired };
  }

  /** Handles a DM reply from someone who received the campaign message. */
  async function onDirectMessage(m) {
    if (!m || m.guild_id || !m.author || m.author.bot) return { handled: false };
    const uid = String(m.author.id);
    const s = await load();
    const r = s.users[uid];
    if (!r) return { handled: false };
    if (r.dmChannelId && String(r.dmChannelId) !== String(m.channel_id)) return { handled: false };
    if (CLOSED.has(r.status)) return { handled: true, status: r.status };
    if (r.status !== "sent" && r.status !== "interested") return { handled: false };
    if (r.status === "sent" && r.sentAt && now() - r.sentAt > CAMPAIGN_EXPIRY_MS) {
      await closeUser(uid, "expired", "no_reply_30d");
      return { handled: true, status: "expired" };
    }
    const verdict = classifyCampaignReply(m.content);
    if (verdict === "declined") {
      await closeUser(uid, "declined", "reply");
      if (m.id && m.channel_id) Promise.resolve(api("PUT", "/channels/" + m.channel_id + "/messages/" + m.id + "/reactions/" + encodeURIComponent("👍") + "/@me")).catch(() => {});
      return { handled: true, status: "declined" };
    }
    if (verdict === "interested" && r.status === "sent") {
      r.status = "interested"; r.interestedAt = now();
      await save();
      const who = String(m.author.global_name || m.author.username || uid).slice(0, 60);
      const embed = {
        title: "Campaña: alguien ha respondido «me interesa»",
        color: 0xe1251b,
        description: "**" + who.replace(/[*_\x60~|]/g, "") + "** (<@" + uid + ">) ha respondido que le interesa.\nRespuesta: «" + String(m.content || "").replace(/\s+/g, " ").slice(0, 300) + "»",
        footer: { text: "Muntru Bot · solo para ti" },
      };
      const n = await sendOwnerDm({ api, env, embed });
      log({ msg: "promo_campaign_interested", notified: n.ok });
      return { handled: true, status: "interested", notified: n.ok };
    }
    return { handled: true, status: r.status };
  }

  async function summary() {
    const s = await load();
    const counts = { sent: 0, interested: 0, declined: 0, expired: 0, failed: 0 };
    const interested = [];
    for (const [uid, r] of Object.entries(s.users)) {
      if (counts[r.status] !== undefined) counts[r.status]++;
      if (r.status === "interested") interested.push(uid);
    }
    return { enabled: env.PROMO_CAMPAIGN_ENABLED === "1", dryRun: env.PROMO_CAMPAIGN_DRY_RUN !== "0", counts, interested };
  }

  return { load, tick, dryRun, onDirectMessage, expireOld, summary, state: () => st };
}
