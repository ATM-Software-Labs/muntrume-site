/**
 * Muntru Bot · Game-style progressive channel unlocks (0 Cloudflare D1 reads).
 *
 * Hard rules:
 * - AUTOMATED, RACES, SETUPS, RACE FORUM and COMMUNITY are NEVER hidden from @everyone: they stay readable.
 *   Levels only unlock POSTING there. Only non-protected sections listed in UNLOCK_GATED_CATEGORY_IDS
 *   may be gated by visibility.
 * - #general is never touched. RACES / AUTOMATED are bot-fed and left unchanged.
 * - Bots (this bot's role, any managed bot role, any bot user) are never gated: every generated overwrite
 *   gives them full allow and never a deny (validatePlan + guardBotDenyWrite).
 * - Progress counters live in the existing Durable Object storage (one key per member). No D1.
 * - Nothing is applied to Discord unless UNLOCKS_ENABLED=1 AND UNLOCKS_APPLY=1 (default: dry-run plan only).
 */

import { ROLES, resolveChannelRole, isProtectedPublicChannel, DEFAULT_ROLE_BY_CHANNEL_ID } from "./channel-roles.mjs";
import { CHANNEL_ROUTES, GENERAL_CHANNEL_ID } from "./channel-policy.mjs";

export const P = Object.freeze({
  ADD_REACTIONS: 1n << 6n,
  VIEW: 1n << 10n,
  SEND: 1n << 11n,
  EMBED: 1n << 14n,
  ATTACH: 1n << 15n,
  READ_HISTORY: 1n << 16n,
  CONNECT: 1n << 20n,
  SPEAK: 1n << 21n,
  MANAGE_ROLES: 1n << 28n,
  CREATE_PUBLIC_THREADS: 1n << 35n,
  SEND_IN_THREADS: 1n << 38n,
  ADMINISTRATOR: 1n << 3n,
});

const POST_BITS = P.SEND | P.SEND_IN_THREADS | P.CREATE_PUBLIC_THREADS | P.ATTACH | P.EMBED;
const READ_BITS = P.VIEW | P.READ_HISTORY | P.ADD_REACTIONS;
export const BOT_ALLOW = READ_BITS | POST_BITS | P.CONNECT | P.SPEAK;

export const MUNTRU_BOT_ROLE_ID = "1581453516483067918";
export const PROGRESS_KEY_PREFIX = "unlock_u:";
export const COUNT_THROTTLE_MS = 60_000;

/** Phases. Each milestone uses only signals the Gateway already delivers (messages, attachments, member roles, mentions). */
export const LEVELS = Object.freeze([
  Object.freeze({ level: 0, key: "rookie", name: "Rookie", unlock: "Lee todo lo público y escribe en COMMUNITY", milestone: "Entrar al servidor" }),
  Object.freeze({ level: 1, key: "piloto", name: "Piloto", unlock: "Escribir en RACE FORUM", milestone: "10 mensajes en COMMUNITY en 2 días distintos, o cuenta muntru.me vinculada (rol vinculado de Discord)" }),
  Object.freeze({ level: 2, key: "competidor", name: "Competidor", unlock: "Escribir y compartir .sto en SETUPS", milestone: "Nivel 1 + 5 mensajes en RACE FORUM, o primer resultado de carrera donde el feed de RACES te menciona" }),
  Object.freeze({ level: 3, key: "ingeniero", name: "Ingeniero", unlock: "Ver las secciones extra configuradas (no protegidas)", milestone: "Nivel 2 + primer setup .sto compartido en SETUPS o RACE FORUM" }),
]);

export const MILESTONES = Object.freeze({ communityMsgs: 10, communityDays: 2, forumMsgs: 5, raceMentions: 1, stoShared: 1 });

function csv(v) { return String(v || "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean); }

/** UNLOCK_ROLE_IDS: "1:<roleId>,2:<roleId>,3:<roleId>" or JSON {"1":"id",...}. */
export function parseLevelRoleIds(env = {}) {
  const raw = env.UNLOCK_ROLE_IDS;
  const out = {};
  if (!raw) return out;
  if (typeof raw === "object") { for (const [k, v] of Object.entries(raw)) if (/^\d+$/.test(String(v))) out[Number(k)] = String(v); return out; }
  const s = String(raw).trim();
  if (s.startsWith("{")) { try { return parseLevelRoleIds({ UNLOCK_ROLE_IDS: JSON.parse(s) }); } catch { return out; } }
  for (const part of csv(s)) { const m = part.match(/^(\d):(\d{5,})$/); if (m) out[Number(m[1])] = m[2]; }
  return out;
}

export function madridDay(nowMs = Date.now()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(nowMs));
}

export function emptyProgress() { return { c: 0, d: [], f: 0, r: 0, s: 0, l: 0, lk: false, at: 0 }; }

/** Pure level computation (cumulative; a level is never lost). */
export function computeLevel(p = emptyProgress()) {
  let lvl = 0;
  const l1 = (p.c >= MILESTONES.communityMsgs && (p.d || []).length >= MILESTONES.communityDays) || Boolean(p.lk);
  if (l1) lvl = 1;
  if (lvl >= 1 && (p.f >= MILESTONES.forumMsgs || p.r >= MILESTONES.raceMentions)) lvl = 2;
  if (lvl >= 2 && p.s >= MILESTONES.stoShared) lvl = 3;
  return Math.max(lvl, Number(p.l || 0));
}

export function nextMilestone(p = emptyProgress()) {
  const lvl = computeLevel(p);
  if (lvl === 0) return p.lk ? null : { level: 1, need: "COMMUNITY: " + Math.min(p.c, MILESTONES.communityMsgs) + "/" + MILESTONES.communityMsgs + " mensajes, " + Math.min((p.d || []).length, MILESTONES.communityDays) + "/" + MILESTONES.communityDays + " días" };
  if (lvl === 1) return { level: 2, need: "RACE FORUM: " + Math.min(p.f, MILESTONES.forumMsgs) + "/" + MILESTONES.forumMsgs + " mensajes, o 1 resultado de carrera con mención" };
  if (lvl === 2) return { level: 3, need: "Compartir 1 setup .sto en SETUPS o RACE FORUM" };
  return null;
}

const hasSto = (msg) => (msg?.attachments || []).some((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")));
const isBotLike = (msg) => Boolean(msg?.author?.bot || msg?.webhook_id);

/**
 * Progress tracker over the existing DO storage ({get, put}); one key per member, written only on change.
 */
export function createUnlockTracker({ store } = {}) {
  const cache = new Map();
  const lastCount = new Map();
  async function get(uid) {
    const id = String(uid || "");
    if (!id) return emptyProgress();
    if (cache.has(id)) return cache.get(id);
    let p = null;
    try { p = store ? await store.get(PROGRESS_KEY_PREFIX + id) : null; } catch { p = null; }
    p = p && typeof p === "object" ? { ...emptyProgress(), ...p } : emptyProgress();
    if (cache.size > 2000) cache.delete(cache.keys().next().value);
    cache.set(id, p);
    return p;
  }
  async function save(uid, p) { cache.set(String(uid), p); if (store) await store.put(PROGRESS_KEY_PREFIX + uid, p); }

  /** Human message in a guild channel. Returns { changed, prev, level, levelUp }. */
  async function observe(msg, { role, linkedRoleIds = [], nowMs = Date.now() } = {}) {
    if (!msg?.guild_id || isBotLike(msg)) return { changed: false, skipped: "bot_or_dm" };
    if (role === ROLES.GENERAL) return { changed: false, skipped: "general" };
    const uid = String(msg.author?.id || "");
    if (!uid) return { changed: false };
    const p = { ...(await get(uid)) };
    p.d = [...(p.d || [])];
    const prev = computeLevel(p);
    let changed = false;
    const roles = (msg.member?.roles || []).map(String);
    if (!p.lk && linkedRoleIds.length && roles.some((r) => linkedRoleIds.includes(r))) { p.lk = true; changed = true; }
    const text = String(msg.content || "").trim();
    const meaningful = text.length >= 3 || (msg.attachments || []).length > 0;
    const throttleKey = uid + ":" + role;
    const canCount = meaningful && nowMs - (lastCount.get(throttleKey) || 0) >= COUNT_THROTTLE_MS;
    if (canCount && role === ROLES.COMMUNITY) {
      p.c += 1; changed = true;
      const day = madridDay(nowMs);
      if (!p.d.includes(day)) p.d = [...p.d, day].slice(-7);
    } else if (canCount && role === ROLES.RACE_FORUM) { p.f += 1; changed = true; }
    if (canCount) lastCount.set(throttleKey, nowMs);
    if (hasSto(msg) && (role === ROLES.SETUPS || role === ROLES.RACE_FORUM)) { p.s += 1; changed = true; }
    if (!changed) return { changed: false, prev, level: prev, levelUp: false };
    const level = computeLevel(p);
    p.l = level; p.at = nowMs;
    await save(uid, p);
    return { changed: true, prev, level, levelUp: level > prev, uid };
  }

  /** Bot/webhook result post in RACES/AUTOMATED that mentions members: first race result milestone. */
  async function observeFeed(msg, { role, nowMs = Date.now() } = {}) {
    if (!isBotLike(msg) || (role !== ROLES.RACES && role !== ROLES.AUTOMATED)) return [];
    const ups = [];
    for (const u of (msg.mentions || []).slice(0, 25)) {
      if (!u?.id || u.bot) continue;
      const p = { ...(await get(u.id)) };
      const prev = computeLevel(p);
      p.r += 1;
      const level = computeLevel(p); p.l = level; p.at = nowMs;
      await save(String(u.id), p);
      ups.push({ uid: String(u.id), prev, level, levelUp: level > prev });
    }
    return ups;
  }
  return { get, observe, observeFeed, cache };
}

/** Bot identities from GUILD_CREATE (managed roles tagged bot_id, bot members), self id and env lists. */
export function collectBotIds({ guild = null, env = {}, selfId = null, extraUserIds = [] } = {}) {
  const roleIds = new Set([MUNTRU_BOT_ROLE_ID, ...csv(env.BOT_ROLE_IDS)]);
  const userIds = new Set([...csv(env.BOT_USER_IDS), ...extraUserIds.map(String)]);
  if (selfId) userIds.add(String(selfId));
  if (env.DISCORD_APPLICATION_ID) userIds.add(String(env.DISCORD_APPLICATION_ID));
  for (const r of guild?.roles || []) if (r?.tags && r.tags.bot_id) { roleIds.add(String(r.id)); userIds.add(String(r.tags.bot_id)); }
  for (const m of guild?.members || []) if (m?.user?.bot) userIds.add(String(m.user.id));
  return { roleIds, userIds, all: new Set([...roleIds, ...userIds]) };
}

function big(v) { try { return BigInt(v || 0); } catch { return 0n; } }

/** Forces full allow / zero deny for every bot target in a list of overwrites. */
export function sanitizeOverwritesForBots(overwrites = [], botIds) {
  const all = botIds?.all || new Set();
  return overwrites.map((ow) => all.has(String(ow.id)) ? { ...ow, allow: String(big(ow.allow) | BOT_ALLOW), deny: "0" } : ow);
}

/** Central REST guard: no system-generated overwrite may deny anything to a bot. */
export function guardBotDenyWrite(method, route, body, botIds) {
  const m = String(method || "").toUpperCase();
  const all = botIds?.all;
  if (!all || !all.size) return null;
  const r = String(route || "");
  const perm = r.match(/^\/channels\/\d+\/permissions\/(\d+)$/);
  if (perm && m === "PUT" && all.has(perm[1]) && big(body?.deny) !== 0n) return "bot_deny_blocked";
  const ch = r.match(/^\/channels\/\d+$/);
  if (ch && (m === "PATCH" || m === "POST") && Array.isArray(body?.permission_overwrites)) {
    if (body.permission_overwrites.some((ow) => all.has(String(ow?.id)) && big(ow?.deny) !== 0n)) return "bot_deny_blocked";
  }
  const guildCh = r.match(/^\/guilds\/\d+\/channels$/);
  if (guildCh && m === "POST" && Array.isArray(body?.permission_overwrites)) {
    if (body.permission_overwrites.some((ow) => all.has(String(ow?.id)) && big(ow?.deny) !== 0n)) return "bot_deny_blocked";
  }
  return null;
}

const TEXTLIKE = new Set([0, 5, 15, 16]);

/**
 * Builds the permission plan (pure). Protected channels: only posting bits change; VIEW is always allowed
 * to @everyone. Non-protected sections are gated by visibility only when listed in UNLOCK_GATED_CATEGORY_IDS.
 */
export function buildUnlockPlan({ meta = null, env = {}, guildId = "", botIds = null } = {}) {
  const gid = String(guildId || env.DISCORD_GUILD_ID || "");
  const levelRoles = parseLevelRoleIds(env);
  const roleRef = (lvl) => levelRoles[lvl] || ("level:" + lvl);
  const bots = botIds || collectBotIds({ env });
  const general = String(env.GENERAL_CHANNEL_ID || env.DISCORD_CH_PADDOCK_GENERAL || GENERAL_CHANNEL_ID);
  const channels = [];
  if (meta?.map && meta.map.size) {
    for (const [id, c] of meta.map) channels.push({ id, name: c.name, type: c.type, parentId: c.parentId });
  } else {
    for (const id of Object.keys(DEFAULT_ROLE_BY_CHANNEL_ID)) channels.push({ id, name: "", type: 0, parentId: null });
    channels.push({ id: general, name: "general", type: 0, parentId: null });
  }
  const ops = [], skipped = [], rejected = [];
  const botOverwrites = () => [
    ...[...bots.roleIds].map((id) => ({ id, type: 0, allow: String(BOT_ALLOW), deny: "0", bot: true })),
    ...[...bots.userIds].map((id) => ({ id, type: 1, allow: String(BOT_ALLOW), deny: "0", bot: true })),
  ];
  const levelOw = (lvl, allow) => ({ id: roleRef(lvl), type: 0, allow: String(allow), deny: "0", level: lvl, unresolved: !levelRoles[lvl] });
  for (const ch of channels) {
    if (ch.type === 4 || ch.type === 11 || ch.type === 12 || ch.type === 10) continue; // categories & threads inherit
    if (ch.id === general) { skipped.push({ channelId: ch.id, reason: "general_untouched" }); continue; }
    if (!TEXTLIKE.has(ch.type) && ch.type !== -1) continue;
    const role = resolveChannelRole(ch.id, { env, meta });
    if (role === ROLES.GENERAL) { skipped.push({ channelId: ch.id, reason: "general_untouched" }); continue; }
    if (role === ROLES.RACES || role === ROLES.AUTOMATED) { skipped.push({ channelId: ch.id, reason: "bot_fed_unchanged" }); continue; }
    const base = { channelId: ch.id, name: ch.name, role };
    if (role === ROLES.COMMUNITY) {
      ops.push({ ...base, level: 0, overwrites: [{ id: gid, type: 0, allow: String(READ_BITS | P.SEND | P.SEND_IN_THREADS), deny: "0", everyone: true }, ...botOverwrites()] });
    } else if (role === ROLES.RACE_FORUM) {
      ops.push({ ...base, level: 1, overwrites: [{ id: gid, type: 0, allow: String(READ_BITS), deny: String(POST_BITS), everyone: true }, levelOw(1, POST_BITS), ...botOverwrites()] });
    } else if (role === ROLES.SETUPS) {
      ops.push({ ...base, level: 2, overwrites: [{ id: gid, type: 0, allow: String(READ_BITS), deny: String(POST_BITS), everyone: true }, levelOw(2, POST_BITS), ...botOverwrites()] });
    }
  }
  for (const cid of csv(env.UNLOCK_GATED_CATEGORY_IDS)) {
    const c = meta?.get ? meta.get(cid) : null;
    const name = c?.name || "";
    const prot = cid === general || isProtectedPublicChannel(cid, { env, meta }) || /automat|races?|setups?|race[\s-]*forum|communit|comunidad|general/i.test(name);
    if (prot) { rejected.push({ channelId: cid, reason: "protected_never_hidden" }); continue; }
    ops.push({ channelId: cid, name, role: "gated", level: 3, overwrites: [{ id: gid, type: 0, allow: "0", deny: String(P.VIEW), everyone: true }, levelOw(3, READ_BITS | POST_BITS | P.CONNECT | P.SPEAK), ...botOverwrites()] });
  }
  const plan = { dryRun: true, guildId: gid, levels: LEVELS, milestones: MILESTONES, ops, skipped, rejected, levelRoles, unresolvedLevels: [1, 2, 3].filter((l) => !levelRoles[l]) };
  plan.errors = validatePlan(plan, { env, meta, botIds: bots });
  return plan;
}

/** Hard checks: protected channels never lose VIEW for @everyone, #general never touched, bots never denied. */
export function validatePlan(plan, { env = {}, meta = null, botIds = null } = {}) {
  const errors = [];
  const general = String(env.GENERAL_CHANNEL_ID || env.DISCORD_CH_PADDOCK_GENERAL || GENERAL_CHANNEL_ID);
  const all = botIds?.all || new Set();
  for (const op of plan.ops || []) {
    if (op.channelId === general) errors.push({ channelId: op.channelId, error: "general_touched" });
    const prot = isProtectedPublicChannel(op.channelId, { env, meta });
    for (const ow of op.overwrites || []) {
      const deny = big(ow.deny);
      if (String(ow.id) === String(plan.guildId) && prot && (deny & P.VIEW) !== 0n) errors.push({ channelId: op.channelId, error: "protected_hidden" });
      if (all.has(String(ow.id)) && deny !== 0n) errors.push({ channelId: op.channelId, error: "bot_denied", target: ow.id });
    }
  }
  return errors;
}

function merge(existing, ow) {
  const a = big(ow.allow), d = big(ow.deny);
  const oa = big(existing?.allow), od = big(existing?.deny);
  return { allow: String((oa | a) & ~d), deny: String((od | d) & ~a) };
}

/**
 * Applies the plan only when UNLOCKS_ENABLED=1 and UNLOCKS_APPLY=1 and the plan validates.
 * Merges with each channel's existing overwrites (other roles, users and bots are preserved).
 */
export async function applyUnlockPlan({ plan, api, env = {}, meta = null, botIds = null, dryRun = true } = {}) {
  const live = !dryRun && env.UNLOCKS_ENABLED === "1" && env.UNLOCKS_APPLY === "1";
  if (!live) return { applied: 0, dryRun: true, ops: (plan?.ops || []).length };
  const errs = validatePlan(plan, { env, meta, botIds });
  if (errs.length) return { applied: 0, refused: "plan_invalid", errors: errs };
  let applied = 0; const failures = [];
  for (const op of plan.ops) {
    const cur = await api("GET", "/channels/" + op.channelId);
    const existing = (cur?.data?.permission_overwrites || []);
    for (const ow of sanitizeOverwritesForBots(op.overwrites, botIds)) {
      if (ow.unresolved || !/^\d+$/.test(String(ow.id))) continue;
      const m = merge(existing.find((e) => String(e.id) === String(ow.id)), ow);
      if (ow.everyone && op.role !== "gated") { m.deny = String(big(m.deny) & ~P.VIEW); m.allow = String(big(m.allow) | P.VIEW); }
      const res = await api("PUT", "/channels/" + op.channelId + "/permissions/" + ow.id, { type: ow.type, allow: m.allow, deny: m.deny }, "Muntru unlocks: nivel " + op.level);
      if (res && res.ok) applied++; else failures.push({ channelId: op.channelId, target: ow.id, status: res?.status });
    }
  }
  return { applied, failures, dryRun: false };
}

/** Grants the level role (cumulative) only with both flags on and a configured role id. */
export async function grantLevelRole({ api, env = {}, guildId, userId, level, botIds = null } = {}) {
  const rid = parseLevelRoleIds(env)[level];
  if (!rid) return { action: "skip", reason: "role_not_configured" };
  if (botIds?.userIds?.has(String(userId))) return { action: "skip", reason: "bot_never_gated" };
  if (!(env.UNLOCKS_ENABLED === "1" && env.UNLOCKS_APPLY === "1")) return { action: "dry_run", roleId: rid };
  const res = await api("PUT", "/guilds/" + guildId + "/members/" + userId + "/roles/" + rid, undefined, "Muntru unlocks: nivel " + level);
  return { action: res && res.ok ? "granted" : "error", status: res?.status, roleId: rid };
}

/**
 * Checks Manage Roles and hierarchy from GUILD_CREATE roles: the bot's highest role must sit above every level role.
 */
export function checkBotRequirements({ roles = [], selfId = null, env = {} } = {}) {
  const levelRoles = parseLevelRoleIds(env);
  const botRoles = roles.filter((r) => String(r.id) === MUNTRU_BOT_ROLE_ID || (selfId && r?.tags?.bot_id && String(r.tags.bot_id) === String(selfId)));
  const everyone = roles.find((r) => String(r.id) === String(env.DISCORD_GUILD_ID || ""));
  let perms = big(everyone?.permissions);
  for (const r of botRoles) perms |= big(r.permissions);
  const admin = (perms & P.ADMINISTRATOR) !== 0n;
  const manageRoles = admin || (perms & P.MANAGE_ROLES) !== 0n;
  const botTop = botRoles.reduce((mx, r) => Math.max(mx, Number(r.position || 0)), -1);
  const hierarchy = Object.entries(levelRoles).map(([lvl, id]) => {
    const r = roles.find((x) => String(x.id) === String(id));
    return { level: Number(lvl), roleId: id, found: Boolean(r), below: r ? Number(r.position || 0) < botTop : false };
  });
  const missingGrantBits = admin ? [] : Object.entries({ View: P.VIEW, Send: P.SEND, Attach: P.ATTACH, Embed: P.EMBED, ReadHistory: P.READ_HISTORY, AddReactions: P.ADD_REACTIONS, Threads: P.SEND_IN_THREADS | P.CREATE_PUBLIC_THREADS, Connect: P.CONNECT }).filter(([, b]) => (perms & b) !== b).map(([k]) => k);
  return { known: botRoles.length > 0, manageRoles, admin, botTopPosition: botTop, hierarchy, missingGrantBits, ok: manageRoles && hierarchy.every((h) => h.found && h.below) && missingGrantBits.length === 0 };
}

export function formatPlanSummary(plan, req = null) {
  const lines = ["**Plan de desbloqueos** (dry-run, no se aplica nada)"];
  for (const l of LEVELS) lines.push("Nivel " + l.level + " · " + l.name + ": " + l.unlock + " — hito: " + l.milestone);
  const by = (lvl) => plan.ops.filter((o) => o.level === lvl).length;
  lines.push("Canales: COMMUNITY " + by(0) + ", RACE FORUM " + by(1) + ", SETUPS " + by(2) + ", secciones extra " + by(3) + "; sin tocar " + plan.skipped.length + "; rechazados " + plan.rejected.length + ".");
  lines.push("Bots: acceso completo en cada canal del plan, nunca denegados.");
  if (plan.unresolvedLevels.length) lines.push("Faltan roles de nivel en UNLOCK_ROLE_IDS: " + plan.unresolvedLevels.join(", ") + ".");
  if (plan.errors.length) lines.push("ERRORES de validación: " + plan.errors.map((e) => e.error).join(", "));
  if (req) lines.push("Bot: Manage Roles " + (req.manageRoles ? "sí" : "NO") + "; jerarquía " + (req.hierarchy.length ? (req.hierarchy.every((h) => h.found && h.below) ? "ok" : "rol del bot por debajo o rol no encontrado") : "sin roles configurados") + (req.missingGrantBits.length ? "; le faltan permisos: " + req.missingGrantBits.join(", ") : "") + ".");
  return lines.join("\n");
}

export function formatMemberLevel(p, { isBot = false } = {}) {
  if (isBot) return "Bot: acceso completo, nunca tiene niveles ni restricciones.";
  const lvl = computeLevel(p);
  const L = LEVELS[lvl];
  const next = nextMilestone(p);
  return "Nivel " + lvl + " · " + L.name + " (" + L.unlock + ")\nCOMMUNITY " + p.c + " msgs / " + (p.d || []).length + " días · RACE FORUM " + p.f + " · resultados " + p.r + " · .sto " + p.s + (p.lk ? " · cuenta vinculada" : "") + (next ? "\nSiguiente: nivel " + next.level + " — " + next.need : "\nNivel máximo.");
}
