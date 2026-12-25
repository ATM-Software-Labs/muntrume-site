/**
 * Muntru Bot · Shared self-selectable roles (/roles command + roles-channel buttons). 0 Cloudflare D1 reads.
 *
 * - ONE allowlist (SELF_ROLES) feeds /roles, the pinned roles-channel message, and welcome-guide selfrole buttons.
 * - Anyone can add or remove an allowlisted role from /roles, the roles channel, or the welcome guide.
 * - Server-side guard at assignment time (guardSelfRoleWrite, wired into the REST layer): admin / founder /
 *   staff roles, level-unlock roles, bot / integration roles and any role with dangerous permissions are
 *   refused even if a crafted button or command reaches the bot.
 * - Role metadata comes from Discord REST (GET /guilds/:id/roles, cached 5 min) or GUILD_CREATE; never D1.
 */

import { resolveInteractionLang } from "./lang.mjs";
import { GENERAL_CHANNEL_ID } from "./channel-policy.mjs";

export const SELF_ROLE_REASON = "Muntru self-role";

/** The single shared allowlist. Add a role here and it appears in /roles and in the roles channel. */
export const SELF_ROLES = Object.freeze([
  Object.freeze({
    key: "iracing",
    id: "1218981826954006692",
    label: "iRacing",
    es: "Desbloquea la zona iRacing (salas de práctica y entrenamiento).",
    en: "Unlocks the iRacing zone (practice and training rooms).",
    ca: "Desbloqueja la zona iRacing (sales de pràctica i entrenament).",
  }),
  Object.freeze({
    key: "endurance",
    id: "1329876396650139709",
    label: "Endurance Team",
    es: "Te apuntas a las carreras de resistencia del equipo (stints y coordinación).",
    en: "Join the team's endurance races (stints and coordination).",
    ca: "T'apuntes a les curses de resistència de l'equip (stints i coordinació).",
  }),
  Object.freeze({
    key: "setups",
    id: "1581788273653715037",
    label: "Ingeniería",
    es: "Te interesan los setups, la telemetría y la ingeniería del coche.",
    en: "You are into setups, telemetry and car engineering.",
    ca: "T'interessen els setups, la telemetria i l'enginyeria del cotxe.",
  }),
  Object.freeze({
    key: "partners",
    id: "1586088157340766289",
    label: "Partners",
    emoji: "🤝",
    style: 3,
    es: "Sigues o colaboras con los partners del equipo.",
    en: "Follow or collaborate with the team's partners.",
    ca: "Segueixes o col·labores amb els partners de l'equip.",
  }),
  Object.freeze({
    key: "fan",
    id: "1218983961569529876",
    label: "Fans",
    es: "Sigues al equipo como fan: carreras, resultados y comunidad.",
    en: "Follow the team as a fan: races, results and community.",
    ca: "Segueixes l'equip com a fan: curses, resultats i comunitat.",
  }),
]);

/** Retired self-roles: no longer selectable; people who still have them may only remove them. */
export const RETIRED_SELF_ROLES = Object.freeze([]);

/** Never self-assignable, whatever the button or command says. */
export const PROTECTED_ROLE_IDS = Object.freeze({
  teamAdmin: "1188244948546506843",
  muntruBot: "1581453516483067918",
  muted: "1310644651337973860",
});

export const DANGEROUS_PERMISSIONS = Object.freeze({
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  ADMINISTRATOR: 1n << 3n,
  MANAGE_CHANNELS: 1n << 4n,
  MANAGE_GUILD: 1n << 5n,
  MANAGE_MESSAGES: 1n << 13n,
  MENTION_EVERYONE: 1n << 17n,
  MANAGE_ROLES: 1n << 28n,
  MANAGE_WEBHOOKS: 1n << 29n,
  MODERATE_MEMBERS: 1n << 40n,
});
const DANGEROUS_MASK = Object.values(DANGEROUS_PERMISSIONS).reduce((a, b) => a | b, 0n);
const ADMIN_NAME_RE = /\b(admin|administrador|administrator|founder|fundador|co[-\s]?founder|owner|due[nñ]o|staff|mod|moderador|moderator|direcci[oó]n|team\s*principal|jefe)\b/i;

function csv(v) { return String(v || "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean); }
function big(v) { try { return BigInt(v || 0); } catch { return 0n; } }

function levelRoleIds(env = {}) {
  const raw = env.UNLOCK_ROLE_IDS;
  if (!raw) return [];
  if (typeof raw === "object") return Object.values(raw).map(String);
  const s = String(raw).trim();
  if (s.startsWith("{")) { try { return Object.values(JSON.parse(s)).map(String); } catch { return []; } }
  return csv(s).map((p) => p.split(":")[1]).filter(Boolean);
}

/** Every role id that must never be self-assigned (static part; dynamic checks use role metadata). */
export function blockedRoleIds(env = {}) {
  return new Set([
    ...Object.values(PROTECTED_ROLE_IDS),
    ...csv(env.ADMIN_ROLE_IDS), ...csv(env.FOUNDER_ROLE_IDS), ...csv(env.BOT_ROLE_IDS),
    ...csv(env.UNLOCK_LINKED_ROLE_IDS), ...levelRoleIds(env),
    String(env.DISCORD_ROLE_STAFF || ""),
  ].filter(Boolean));
}

export function findSelfRole(keyOrId) {
  const k = String(keyOrId || "").toLowerCase();
  return SELF_ROLES.find((r) => r.key === k || r.id === k) || null;
}

/** Role metadata cache (per guild, 5 minutes), filled from REST or GUILD_CREATE. */
const ROLE_CACHE = new Map();
export const ROLE_CACHE_TTL_MS = 5 * 60_000;
export function setRoleCache(guildId, roles, nowMs = Date.now()) {
  if (!guildId || !Array.isArray(roles)) return;
  ROLE_CACHE.set(String(guildId), { at: nowMs, roles: new Map(roles.map((r) => [String(r.id), { id: String(r.id), name: String(r.name || ""), permissions: String(r.permissions || "0"), managed: Boolean(r.managed), tags: r.tags || null, position: Number(r.position || 0) }])) });
}
export function getCachedRole(guildId, roleId, nowMs = Date.now()) {
  const c = ROLE_CACHE.get(String(guildId || ""));
  if (!c || nowMs - c.at > ROLE_CACHE_TTL_MS) return null;
  return c.roles.get(String(roleId)) || null;
}
export function clearRoleCache() { ROLE_CACHE.clear(); }

/**
 * Decides whether a role may be self-assigned (add) or self-removed (remove). Fail-closed when metadata is missing.
 */
export function evaluateSelfRole(roleId, { env = {}, roleMeta = null, action = "add" } = {}) {
  const id = String(roleId || "");
  if (!id) return { ok: false, reason: "invalid_role" };
  if (blockedRoleIds(env).has(id)) return { ok: false, reason: "protected_role" };
  const entry = SELF_ROLES.find((r) => r.id === id);
  const retired = RETIRED_SELF_ROLES.find((r) => r.id === id);
  if (!entry && !(retired && action === "remove")) return { ok: false, reason: "not_self_assignable" };
  if (!roleMeta) return { ok: false, reason: "role_unverified" };
  if (String(roleMeta.id) === String(env.DISCORD_GUILD_ID || "")) return { ok: false, reason: "protected_role" };
  if (roleMeta.managed || roleMeta.tags?.bot_id || roleMeta.tags?.integration_id) return { ok: false, reason: "bot_role" };
  if ((big(roleMeta.permissions) & DANGEROUS_MASK) !== 0n) return { ok: false, reason: "dangerous_permissions" };
  if (ADMIN_NAME_RE.test(String(roleMeta.name || ""))) return { ok: false, reason: "protected_role" };
  return { ok: true, entry: entry || retired };
}

/**
 * Central REST guard for self-role writes (calls tagged with SELF_ROLE_REASON). Returns a reason or null.
 */
export function guardSelfRoleWrite(method, route, reason, { env = {}, nowMs = Date.now() } = {}) {
  if (!String(reason || "").startsWith(SELF_ROLE_REASON)) return null;
  const m = String(method || "").toUpperCase();
  const match = String(route || "").match(/^\/guilds\/(\d+)\/members\/(\d+)\/roles\/(\d+)$/);
  if (!match || (m !== "PUT" && m !== "DELETE")) return "self_role_route_invalid";
  const ev = evaluateSelfRole(match[3], { env, roleMeta: getCachedRole(match[1], match[3], nowMs), action: m === "PUT" ? "add" : "remove" });
  return ev.ok ? null : "self_role_blocked:" + ev.reason;
}

async function loadRoles(api, guildId, nowMs) {
  const c = ROLE_CACHE.get(String(guildId));
  if (c && nowMs - c.at <= ROLE_CACHE_TTL_MS) return true;
  const res = await api("GET", "/guilds/" + guildId + "/roles");
  if (res?.ok && Array.isArray(res.data)) { setRoleCache(guildId, res.data, nowMs); return true; }
  return false;
}

/** Pinned roles-channel message built from the same allowlist. */
export function buildRoleSelectorPayload() {
  const content = [
    "Roles de Muntrume Motorsport · Muntrume Motorsport roles",
    "",
    "Pulsa un botón para ponerte o quitarte un rol (o usa /roles). Todo lo público ya lo ves sin rol.",
    ...SELF_ROLES.map((r) => "• **" + r.label + "**: " + r.es),
    "",
    "Press a button to add or remove a role (or use /roles). You already see everything public without a role.",
    "Los roles de staff y nivel no se eligen aquí · Staff and level roles are not self-assigned.",
  ].join("\n");
  const buttons = SELF_ROLES.slice(0, 25).map((r, i) => {
    const btn = { type: 2, style: r.style || (i === 0 ? 1 : 2), custom_id: "selfrole:" + r.key, label: r.label };
    if (r.emoji) btn.emoji = { name: r.emoji };
    return btn;
  });
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push({ type: 1, components: buttons.slice(i, i + 5) });
  return { payload: { content, flags: 4, allowed_mentions: { parse: [] }, components: rows } };
}

/** Roles channel: ROLES_CHANNEL_ID, else SERVER_INDEX_CHANNEL_ID; never #general. */
export function resolveRolesChannel(env = {}) {
  const gen = String(env.GENERAL_CHANNEL_ID || env.DISCORD_CH_PADDOCK_GENERAL || GENERAL_CHANNEL_ID);
  const id = String(env.ROLES_CHANNEL_ID || env.SERVER_INDEX_CHANNEL_ID || "").trim();
  return id && id !== gen ? id : null;
}

/** /roles slash command definition (any member; options from the shared allowlist). */
export function buildRolesCommand() {
  return {
    name: "roles",
    description: "Ponte o quítate roles abiertos (los mismos que en el canal de roles)",
    description_localizations: { "en-US": "Add or remove open roles (same as the roles channel)", "en-GB": "Add or remove open roles (same as the roles channel)" },
    contexts: [0],
    integration_types: [0],
    options: [
      { type: 3, name: "rol", description: "Rol abierto", required: false, choices: SELF_ROLES.slice(0, 25).map((r) => ({ name: r.label, value: r.key })) },
      { type: 3, name: "accion", description: "Poner, quitar o alternar", required: false, choices: [{ name: "Alternar", value: "alternar" }, { name: "Poner", value: "poner" }, { name: "Quitar", value: "quitar" }] },
    ],
  };
}

const eph = (content) => ({ response: { type: 4, data: { flags: 64, content, allowed_mentions: { parse: [] } } } });
const REASON_TEXT = {
  es: { protected_role: "es un rol protegido (admin, fundadores, staff, equipo o nivel)", not_self_assignable: "no es un rol que se pueda elegir", role_unverified: "no he podido verificar el rol ahora mismo", bot_role: "es un rol de bot o integración", dangerous_permissions: "tiene permisos de moderación o administración", invalid_role: "no existe" },
  en: { protected_role: "it is a protected role (admin, founders, staff, team or level)", not_self_assignable: "it is not a self-selectable role", role_unverified: "I could not verify the role right now", bot_role: "it is a bot or integration role", dangerous_permissions: "it has moderation or admin permissions", invalid_role: "it does not exist" },
  ca: { protected_role: "és un rol protegit (admin, fundadors, staff, equip o nivell)", not_self_assignable: "no és un rol que es pugui triar", role_unverified: "no s'ha pogut verificar el rol ara mateix", bot_role: "és un rol de bot o integració", dangerous_permissions: "té permisos de moderació o administració", invalid_role: "no existeix" },
};

/**
 * Handles /roles (and legacy /rol) plus selfrole:* buttons from the roles channel or the welcome guide.
 * Returns null when the interaction is not ours.
 */
export async function handleSelfRoleInteraction(interaction, { env = {}, api, nowMs = Date.now() } = {}) {
  const name = interaction?.data?.name;
  const isCmd = interaction?.type === 2 && (name === "roles" || name === "rol");
  const cid = String(interaction?.data?.custom_id || "");
  const isBtn = interaction?.type === 3 && cid.startsWith("selfrole:");
  if (!isCmd && !isBtn) return null;
  const L = resolveInteractionLang(interaction);
  const en = L === "en";
  const T3 = (es, enT, ca) => (L === "ca" ? ca : en ? enT : es);
  const userId = String(interaction.member?.user?.id || "");
  if (!interaction.guild_id || !userId) return eph(T3("Usa /roles o los botones del canal de roles dentro del servidor.", "Use /roles or the roles-channel buttons inside the server.", "Fes servir /roles o els botons del canal de rols dins del servidor."));
  if (interaction.member?.user?.bot) return eph(T3("Los bots mantienen sus propios roles.", "Bots keep their own roles.", "Els bots mantenen els seus propis rols."));
  const guildId = String(interaction.guild_id);
  const current = (interaction.member.roles || []).map(String);
  let key = "", action = "alternar";
  if (isBtn) key = cid.slice("selfrole:".length).toLowerCase();
  else {
    const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
    key = String(opts.find((o) => o.name === "rol" || o.name === "role")?.value || "").toLowerCase();
    action = String(opts.find((o) => o.name === "accion" || o.name === "action")?.value || "alternar").toLowerCase();
  }
  if (!key) {
    const lines = SELF_ROLES.map((r) => "• **" + r.label + "**" + (current.includes(r.id) ? T3(" (activo)", " (active)", " (actiu)") : "") + ": " + (en ? r.en : (L === "ca" && r.ca) || r.es));
    return eph(T3("Roles abiertos (usa /roles rol:<rol>):\n", "Open roles (use /roles rol:<role>):\n", "Rols oberts (fes servir /roles rol:<rol>):\n") + lines.join("\n"));
  }
  const entry = findSelfRole(key) || RETIRED_SELF_ROLES.find((r) => r.key === key) || null;
  const roleId = entry ? entry.id : (/^\d{5,}$/.test(key) ? key : "");
  const hasRole = roleId && current.includes(roleId);
  const add = action === "poner" || action === "add" ? true : action === "quitar" || action === "remove" ? false : !hasRole;
  if (typeof api !== "function") return eph(T3("Servicio de roles no disponible.", "Role service unavailable.", "Servei de rols no disponible."));
  await loadRoles(api, guildId, nowMs).catch(() => false);
  const ev = evaluateSelfRole(roleId, { env, roleMeta: getCachedRole(guildId, roleId, nowMs), action: add ? "add" : "remove" });
  if (!ev.ok) return eph(T3("Ese rol no se puede elegir: ", "That role can't be self-assigned: ", "Aquest rol no es pot triar: ") + (REASON_TEXT[L][ev.reason] || ev.reason) + ".");
  const label = ev.entry.label;
  if (add === Boolean(hasRole)) return eph(add ? T3("Ya tienes **" + label + "**.", "You already have **" + label + "**.", "Ja tens **" + label + "**.") : T3("No tienes **" + label + "**.", "You don't have **" + label + "**.", "No tens **" + label + "**."));
  const res = await api(add ? "PUT" : "DELETE", "/guilds/" + guildId + "/members/" + userId + "/roles/" + roleId, undefined, SELF_ROLE_REASON);
  if (!res?.ok) {
    const hint = res?.status === 403 && !res?.data?.blocked ? T3(" (Staff: sube el rol Muntru Bot por encima de " + label + ".)", " (Staff: move the Muntru Bot role above " + label + ".)", " (Staff: puja el rol Muntru Bot per sobre de " + label + ".)") : "";
    return eph(T3("No se pudo actualizar **" + label + "** (HTTP ", "Could not update **" + label + "** (HTTP ", "No s'ha pogut actualitzar **" + label + "** (HTTP ") + (res?.status || 0) + ")." + hint);
  }
  return eph(add ? T3("Rol **" + label + "** activado.", "Role **" + label + "** added.", "Rol **" + label + "** activat.") : T3("Rol **" + label + "** retirado.", "Role **" + label + "** removed.", "Rol **" + label + "** retirat."));
}
