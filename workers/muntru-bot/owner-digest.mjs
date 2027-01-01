import { formatNewsletterResult } from "./newsletter-trigger.mjs";
/**
 * Muntrume Motorsport · Daily owner digest by DM (0 D1 reads).
 *
 * Every day at 21:00 Europe/Madrid the Gateway Durable Object sends ONE compact Spanish embed to the owner
 * (OWNER_USER_ID, hard-guarded: any other recipient is refused). Counters live only in the existing Gateway
 * Durable Object storage (key "owner_digest_counters_v1"); nothing is read from D1. Sections with zero values
 * are omitted and no number is ever estimated. After a successful send the counters restart and the last
 * digest is kept in "owner_digest_last_v1".
 */

export const OWNER_DIGEST_COUNTERS_KEY = "owner_digest_counters_v1";
export const OWNER_DIGEST_LAST_KEY = "owner_digest_last_v1";
export const OWNER_DIGEST_COLOR = 0x00e699;
export const OWNER_DIGEST_HOUR_MADRID = 21;
const SNOWFLAKE_RE = /^\d{15,22}$/;

export function emptyCounters(nowMs = Date.now()) {
  return {
    since: new Date(nowMs).toISOString(),
    reposts: {},
    autosort: 0,
    rolesAdded: {},
    rolesRemoved: {},
    rolesBlocked: 0,
    invitesSent: 0,
    optOuts: 0,
    promosSent: 0,
    setupDiagnoses: 0,
    setupRequests: 0,
    g61Queued: 0,
    levelUps: 0,
    guardBlocks: 0,
    errors: 0,
    lastError: null,
    membersJoined: 0,
    membersLeft: 0,
  };
}

function normalize(raw, nowMs) {
  const base = emptyCounters(nowMs);
  if (!raw || typeof raw !== "object") return base;
  const out = { ...base, ...raw };
  for (const k of ["reposts", "rolesAdded", "rolesRemoved"]) out[k] = raw[k] && typeof raw[k] === "object" ? { ...raw[k] } : {};
  return out;
}

/** Storage-backed counters (DO storage only). Writes are serialized so concurrent events don't lose increments. */
export function createOwnerCounters({ store, now = () => Date.now() } = {}) {
  let chain = Promise.resolve();
  const load = async () => normalize(store ? await store.get(OWNER_DIGEST_COUNTERS_KEY).catch(() => null) : null, now());
  async function bump(fn) {
    const run = chain.then(async () => {
      const c = await load();
      fn(c);
      if (store) await store.put(OWNER_DIGEST_COUNTERS_KEY, c);
      return c;
    });
    chain = run.catch(() => {});
    return run;
  }
  const incMap = (obj, key, n = 1) => { const k = String(key || "?"); obj[k] = (Number(obj[k]) || 0) + n; };
  return {
    load,
    bump,
    repost: (channelId) => bump((c) => incMap(c.reposts, channelId)),
    autosort: () => bump((c) => { c.autosort += 1; }),
    role: (label, added, ok = true) => bump((c) => { if (!ok) c.rolesBlocked += 1; else incMap(added ? c.rolesAdded : c.rolesRemoved, label); }),
    invite: () => bump((c) => { c.invitesSent += 1; }),
    optOut: () => bump((c) => { c.optOuts += 1; }),
    promo: () => bump((c) => { c.promosSent += 1; }),
    diagnosis: () => bump((c) => { c.setupDiagnoses += 1; }),
    setupRequest: () => bump((c) => { c.setupRequests += 1; }),
    g61: () => bump((c) => { c.g61Queued += 1; }),
    levelUp: () => bump((c) => { c.levelUps += 1; }),
    guardBlock: () => bump((c) => { c.guardBlocks += 1; }),
    error: (text) => bump((c) => { c.errors += 1; c.lastError = String(text || "error").slice(0, 160); }),
    memberJoin: () => bump((c) => { c.membersJoined += 1; }),
    memberLeave: () => bump((c) => { c.membersLeft += 1; }),
    async reset() {
      const run = chain.then(async () => { const c = emptyCounters(now()); if (store) await store.put(OWNER_DIGEST_COUNTERS_KEY, c); return c; });
      chain = run.catch(() => {});
      return run;
    },
  };
}

/** Interprets a self-role interaction reply: { label, added } on success, { blocked: true } on guard refusal, null otherwise. */
export function classifySelfRoleReply(out) {
  const text = String(out?.response?.data?.content ?? out?.data?.content ?? "");
  let m = text.match(/Rol \*\*(.+?)\*\* activado|Role \*\*(.+?)\*\* added/);
  if (m) return { label: m[1] || m[2], added: true };
  m = text.match(/Rol \*\*(.+?)\*\* retirado|Role \*\*(.+?)\*\* removed/);
  if (m) return { label: m[1] || m[2], added: false };
  if (/no se puede elegir|can't be self-assigned/.test(text)) return { blocked: true };
  return null;
}

/** Features that are currently off or inert, from the Worker vars (read-only; never turns anything on). */
export function listDisabledFeatures(env = {}, { intents = null, connected = null } = {}) {
  const off = [];
  if (env.UNLOCKS_ENABLED !== "1") off.push("niveles progresivos (UNLOCKS_ENABLED)");
  else if (env.UNLOCKS_APPLY !== "1") off.push("aplicar permisos por nivel (UNLOCKS_APPLY, solo plan)");
  const membersIntent = intents === null ? null : (Number(intents) & 2) !== 0;
  if (env.DISCORD_ENGAGE_ENABLED !== "1") off.push("engagement de miembros (DISCORD_ENGAGE_ENABLED=0)");
  if (membersIntent === false) off.push("intent de miembros: sin GUILD_MEMBER_ADD/REMOVE, invitaciones al entrar y altas/bajas no llegan");
  if (env.INVITES_ENABLED === "0" || env.INVITE_ON_JOIN === "0") off.push("invitaciones al entrar");
  if (env.DISCORD_IDLE_ENABLED === "0") off.push("avisos por inactividad (DISCORD_IDLE_ENABLED=0)");
  if (env.DAILY_DIGEST_DRY_RUN !== "0") off.push("parte diario antiguo en dry-run (no se envía)");
  if (env.RADAR_X_ENABLED !== "1") off.push("radar en X (RADAR_X_ENABLED=0)");
  if (env.DISCORD_INTRO_DRY_RUN === "1") off.push("intro en canales de voz (dry-run)");
  if (env.PROMO_ENABLED === "0") off.push("promos (PROMO_ENABLED=0)");
  if (env.TEAM_ROLES_ENABLED === "0") off.push("roles por canal / setup doctor (TEAM_ROLES_ENABLED=0)");
  if (env.DRY_RUN === "1") off.push("modo prueba global (DRY_RUN=1)");
  if (connected === false) off.push("Gateway desconectado ahora (fuera de 09:00–23:00 duerme)");
  return off;
}

const sumMap = (m) => Object.values(m || {}).reduce((a, b) => a + (Number(b) || 0), 0);
const fmtMap = (m, wrap = (k) => k) => Object.entries(m || {}).filter(([, n]) => Number(n) > 0).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => wrap(k) + " " + n).join(" · ");

function madridStamp(ms) {
  return new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
}
export function madridHour(ms = Date.now()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date(ms)));
}
export function madridDate(ms = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}
function fmtDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return null;
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? h + " h " + m + " min" : m + " min";
}

function formatFooterStamp(ms) {
  const utc = new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
  return `${utc} · ${madridStamp(ms)} CET`;
}

/**
 * Builds a minimalist, aligned Discord Embed (zero emojis, structured inline-code counters, <= 5 visual lines).
 * `extra` carries live snapshots:
 * { g61: {total, pending}|null, gateway: {connected, lastReady, lastError}|null, disabled: string[], title?, lapsCount? }
 */
export function buildOwnerDigestEmbed(counters, extra = {}, nowMs = Date.now()) {
  const c = normalize(counters, nowMs);
  const fields = [];
  const addInline = (name, value) => { if (value) fields.push({ name, value: String(value).slice(0, 1024), inline: true }); };
  const addBlock = (name, value) => { if (value) fields.push({ name, value: String(value).slice(0, 1024), inline: false }); };

  const repostEntries = Object.entries(c.reposts || {}).filter(([, n]) => Number(n) > 0);
  const rolesAddedEntries = Object.entries(c.rolesAdded || {}).filter(([, n]) => Number(n) > 0);
  const rolesRemovedEntries = Object.entries(c.rolesRemoved || {}).filter(([, n]) => Number(n) > 0);
  const repostTotal = sumMap(c.reposts);
  const lapsTotal = Number(extra.lapsCount || 0) + repostTotal;

  // Gateway (solo cuando se reporta estado real)
  if (extra.gateway) {
    const g = extra.gateway;
    const stateTag = g.connected ? "`ONLINE`" : "`SLEEP`";
    const readyMs = g.lastReady ? Date.parse(g.lastReady) : NaN;
    const up = g.connected && Number.isFinite(readyMs) ? fmtDuration(nowMs - readyMs) : null;
    addInline("Gateway", up ? `${stateTag} · \`${up}\`` : stateTag);
  }

  // Reposts por canal (omite canales con 0)
  if (repostEntries.length > 0) {
    addBlock("Reposts por canal", repostEntries.map(([ch, n]) => `<#${ch}> ${n}`).join(" · "));
  }

  // Roles autoasignados (omite 0)
  if (rolesAddedEntries.length > 0 || rolesRemovedEntries.length > 0) {
    const parts = [
      ...rolesAddedEntries.map(([r, n]) => `+${r} \`${n}\``),
      ...rolesRemovedEntries.map(([r, n]) => `-${r} \`${n}\``),
    ];
    addBlock("Roles autoasignados", parts.join(" · "));
  }

  // Vueltas registradas (solo si > 0)
  if (Number(extra.lapsCount || 0) > 0) {
    addInline("Vueltas", `\`${lapsTotal}\``);
  }

  // Miembros (+altas / -bajas)
  if (c.membersJoined > 0 || c.membersLeft > 0) {
    addInline("Miembros", `\`+${c.membersJoined}\` / \`-${c.membersLeft}\``);
  }

  // Setups & diagnósticos (solo si > 0)
  const setupsOps = c.setupDiagnoses + c.setupRequests + c.g61Queued;
  if (setupsOps > 0 || (extra.g61 && Number(extra.g61.total) > 0)) {
    const g61Total = extra.g61 ? Number(extra.g61.total || 0) : 0;
    addInline("Setups", `\`${setupsOps}\` · G61 \`${g61Total}\``);
  }

  // AutoSort / Invites / Opt-outs (solo si > 0)
  if (c.autosort > 0 || c.invitesSent > 0 || c.optOuts > 0) {
    const bits = [];
    if (c.autosort > 0) bits.push(`AS \`${c.autosort}\``);
    if (c.invitesSent > 0) bits.push(`Inv \`${c.invitesSent}\``);
    if (c.optOuts > 0) bits.push(`Bajas \`${c.optOuts}\``);
    addInline("Operaciones", bits.join(" · "));
  }

  // Campaña: interesados (opt-in explícito, solo si hay interesados)
  if (extra.campaign && Array.isArray(extra.campaign.interested) && extra.campaign.interested.length > 0) {
    addBlock(
      "Campaña: interesados",
      extra.campaign.interested.map((u) => `<@${typeof u === "string" ? u : u.id}>`).join(" · "),
    );
  }

  // Errores (compacto, solo si hay)
  const lastErr = c.lastError || extra.gateway?.lastError || null;
  if (c.errors > 0 || lastErr) {
    addBlock("Errores", `\`${c.errors}\`` + (lastErr ? ` · ${String(lastErr).slice(0, 120)}` : ""));
  }

  if (extra.newsletter !== undefined) {
    addBlock("Newsletter", formatNewsletterResult(extra.newsletter));
  }

  // Funciones apagadas (solo si se informan)
  const disabledList = Array.isArray(extra.disabled) ? extra.disabled.filter(Boolean) : [];
  if (disabledList.length > 0) {
    addBlock("Funciones apagadas", disabledList.join(" · "));
  }

  const hasActivity = fields.some((f) => f.name !== "Funciones apagadas");
  const sinceMs = Date.parse(c.since);
  const period = Number.isFinite(sinceMs)
    ? `Periodo \`${madridStamp(sinceMs)}\` — \`${madridStamp(nowMs)}\` CET`
    : "";
  const description = hasActivity
    ? period
    : (period ? `Sin actividad registrada. ${period}` : "Sin actividad registrada.");

  return {
    title: extra.title || "Resumen diario · Muntru Bot",
    color: c.errors > 0 || !hasActivity ? 0xe1251b : OWNER_DIGEST_COLOR,
    description: description.slice(0, 240),
    fields: fields.slice(0, 8),
    footer: { text: `Muntru Bot · 0 D1 · ${formatFooterStamp(nowMs)}` },
  };
}

/** Hard guard: opens a DM and posts ONLY to the configured owner. */
export async function sendOwnerDm({ api, env = {}, recipientId, embed }) {
  const owner = String(env.OWNER_USER_ID || "").trim();
  if (!SNOWFLAKE_RE.test(owner)) return { ok: false, reason: "owner_not_configured" };
  if (recipientId !== undefined && recipientId !== null && String(recipientId) !== owner) return { ok: false, reason: "recipient_refused" };
  const dm = await api("POST", "/users/@me/channels", { recipient_id: owner });
  if (!dm || !dm.ok || !dm.data || !dm.data.id) return { ok: false, reason: "dm_open_failed", status: dm ? dm.status : 0 };
  if (dm.data.recipients && Array.isArray(dm.data.recipients) && dm.data.recipients.length && !dm.data.recipients.some((u) => String(u.id) === owner)) return { ok: false, reason: "recipient_refused" };
  const sent = await api("POST", "/channels/" + dm.data.id + "/messages", { embeds: [embed], allowed_mentions: { parse: [] } });
  if (!sent || !sent.ok) return { ok: false, reason: "dm_send_failed", status: sent ? sent.status : 0 };
  return { ok: true, messageId: sent.data?.id || null, recipientId: owner };
}

/**
 * One digest: build from DO counters + snapshots, DM the owner, then reset counters and keep the last digest.
 * mode: "scheduled" (only at 21:00 Madrid, once per Madrid day) or "manual" (admin trigger, sends now).
 */
export async function runOwnerDigest({ env = {}, store, api, counters, snapshots = async () => ({}), mode = "scheduled", now = () => Date.now(), log = () => {} }) {
  if (env.OWNER_DIGEST_ENABLED === "0") return { ok: true, action: "skip", reason: "disabled" };
  const t = now();
  const last = store ? await store.get(OWNER_DIGEST_LAST_KEY).catch(() => null) : null;
  if (mode === "scheduled") {
    if (madridHour(t) < OWNER_DIGEST_HOUR_MADRID) return { ok: true, action: "skip", reason: "not_time" }; // at/after 21:00 Madrid, allows same-day catch-up (dedupe by scheduledDate)
    if (last && last.scheduledDate === madridDate(t)) return { ok: true, action: "skip", reason: "already_sent_today" };
  }
  const c = await counters.load();
  const snap = await snapshots().catch(() => ({}));
  const embed = buildOwnerDigestEmbed(c, snap, t);
  const res = await sendOwnerDm({ api, env, embed });
  if (!res.ok) {
    log({ msg: "owner_digest_failed", reason: res.reason, status: res.status || 0 });
    return { ok: false, action: "error", reason: res.reason, status: res.status || 0 };
  }
  await counters.reset();
  if (store) {
    await store.put(OWNER_DIGEST_LAST_KEY, {
      sentAt: new Date(t).toISOString(),
      mode,
      messageId: res.messageId,
      scheduledDate: mode === "scheduled" ? madridDate(t) : (last && last.scheduledDate) || null,
      counters: c,
      embed,
    });
  }
  log({ msg: "owner_digest_sent", mode });
  return { ok: true, action: "sent", messageId: res.messageId, embed };
}
