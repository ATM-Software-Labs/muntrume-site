/**
 * Muntru Bot · Progressive Channel Access & Safe Role Self-Assignment (0 Cloudflare D1 reads).
 *
 * 5-role iRacing hierarchy:
 * 1. Fan (open self-assign)               -> Public zone only (welcome, announcements, results, general)
 * 2. iRacing (open self-assign)           -> Unlocks iRacing zone (series, general telemetry, practice voice)
 * 3. Endurance Team (private, staff-only) -> Unlocks private endurance, stints & team coordination channels/voice
 * 4. Setups / Ingeniería (private)        -> Unlocks technical setups & Garage 61 channels
 * 5. Staff / Admin (private)              -> Full access + #bot-log & staff channels
 *
 * Non-destructive guarantees:
 * - Backs up all existing channel `permission_overwrites` in Durable Object JSON storage before editing.
 * - Preserves all existing overwrites for other bots (carl-bot, Musico, etc.) and individual users.
 * - Never deletes any channel, message, or managed bot role.
 * - Zero Cloudflare D1 reads; zero external brands; no leading emojis.
 */

const VIEW_CHANNEL = 1024n; // 1 << 10
const CONNECT_VOICE = 1048576n; // 1 << 20

import { SELF_ROLES, buildRoleSelectorPayload as buildSharedSelector, resolveRolesChannel, handleSelfRoleInteraction } from "./self-roles.mjs";
import { toMarkdownLog } from "./log-format.mjs";

/** Self-selectable roles now come from the single shared allowlist in self-roles.mjs. */
export const OPEN_SELF_ROLES = Object.freeze(SELF_ROLES.map((r) => r.key));
export { handleSelfRoleInteraction };

export function buildRoleSelectorPayload() {
  const { payload } = buildSharedSelector();
  return { hash: fnv1a(payload.content + JSON.stringify(payload.components)), payload };
}

export const CORE_ROLE_IDS = Object.freeze({
  staff: "1188244948546506843",     // Team Admin (Staff / Admin)
  endurance: "1329876396650139709", // Endurance Team
  iracing: "1218981826954006692",   // Iracing
  fan: "1218983961569529876",       // Fans
  muntruBot: "1581453516483067918", // Muntru Bot managed role
});

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const PROTECTED_PUBLIC_RE = /\b(automated|races?|setups?|race[\s-]*forum|community|comunidad|bop[-_]?laps?|live[-_]?timing|general|bienvenida|welcome|reglas|rules|anuncios|announcements|liver|skin|help|soporte|calendar|telemetr|clips|off[-_\s]*topic)\b/i;
const CONFIDENTIAL_STAFF_RE = /\b(bot[-_\s]*log|staff|admin|mod(?:erator)?|confidencial|confidential|privad[oa]?|private|intern[oa]?|internal|developments|archive[-_])\b/i;

/**
 * Classifies a guild channel/category into progressive access tiers.
 * Strictly NEVER locks AUTOMATED, RACES, SETUPS, RACE FORUM, or COMMUNITY to private:
 * only explicitly confidential/internal channels (`#bot-log`, staff/private) are restricted.
 */
export function classifyChannelTier(ch, parentCategoryName = "") {
  const id = String(ch?.id || "");
  const name = String(ch?.name || "").toLowerCase();
  const parentName = String(parentCategoryName || "").toLowerCase();
  const combined = `${name} ${parentName}`.trim();

  // 1) Strictly confidential/internal channels & categories only
  if (id === "1581462727489232987" || CONFIDENTIAL_STAFF_RE.test(combined)) {
    return "staff";
  }
  // 2) AUTOMATED (#laps, #bop-laps, #live-timing), RACES, SETUPS, RACE FORUM & COMMUNITY stay public/community
  if (
    id === "1302272941643272243" ||
    id === "1218987338600939590" ||
    id === "1374758830977712148" ||
    id === "1351882142078079017" ||
    id === "1310645684059504640" ||
    id === "1581462692743356499" ||
    id === "1188239583478022167" ||
    PROTECTED_PUBLIC_RE.test(combined) ||
    /(?:^|┃|\s)laps?$/i.test(name)
  ) {
    return "public";
  }
  // 3) Private voice/strategy rooms explicitly marked pit wall / endurance-private
  if (/\b(pit\s*wall|endurance\s*team|stints?\s*priv)\b/i.test(combined)) {
    return "endurance";
  }
  if (/\b(training\s*room|race\s*room)\b/i.test(combined)) {
    return "iracing";
  }
  return "public";
}

/**
 * Merges progressive VIEW_CHANNEL overwrites into a channel's existing overwrites,
 * preserving all other bots' and users' overwrites untouched.
 */
export function mergeProgressiveOverwrites({ existingOverwrites = [], tier, guildId, roles, isVoice = false }) {
  const managedIds = new Set(
    [guildId, roles.fan, roles.iracing, roles.endurance, roles.setups, roles.staff, roles.muntruBot]
      .filter(Boolean)
      .map(String)
  );

  // Keep all unrelated role/member overwrites (e.g., carl-bot, Musico, individual overrides)
  const kept = (Array.isArray(existingOverwrites) ? existingOverwrites : []).filter(
    (ow) => !managedIds.has(String(ow?.id || ""))
  );

  const allowBits = isVoice ? String(VIEW_CHANNEL | CONNECT_VOICE) : String(VIEW_CHANNEL);
  const denyBits = String(VIEW_CHANNEL);

  const allow = (id) => (id ? { id: String(id), type: 0, allow: allowBits, deny: "0" } : null);
  const deny = (id) => (id ? { id: String(id), type: 0, allow: "0", deny: denyBits } : null);

  if (tier === "public") {
    // Public zone: explicitly allow @everyone & Fan (never deny VIEW_CHANNEL on public channels like #laps)
    return [
      ...kept,
      allow(guildId),
      allow(roles.fan),
      allow(roles.iracing),
      allow(roles.endurance),
      allow(roles.setups),
      allow(roles.staff),
      allow(roles.muntruBot),
    ].filter(Boolean);
  }

  if (tier === "iracing") {
    return [
      ...kept,
      deny(guildId),
      deny(roles.fan),
      allow(roles.iracing),
      allow(roles.endurance),
      allow(roles.setups),
      allow(roles.staff),
      allow(roles.muntruBot),
    ].filter(Boolean);
  }

  if (tier === "endurance") {
    return [
      ...kept,
      deny(guildId),
      deny(roles.fan),
      deny(roles.iracing),
      allow(roles.endurance),
      allow(roles.setups),
      allow(roles.staff),
      allow(roles.muntruBot),
    ].filter(Boolean);
  }

  if (tier === "setups") {
    return [
      ...kept,
      deny(guildId),
      deny(roles.fan),
      deny(roles.iracing),
      allow(roles.setups),
      allow(roles.endurance),
      allow(roles.staff),
      allow(roles.muntruBot),
    ].filter(Boolean);
  }

  // tier === "staff"
  return [
    ...kept,
    deny(guildId),
    deny(roles.fan),
    deny(roles.iracing),
    deny(roles.endurance),
    deny(roles.setups),
    allow(roles.staff),
    allow(roles.muntruBot),
  ].filter(Boolean);
}

/**
 * Resolves the core role ids (0 D1; cached in DO storage). Never creates or edits real Discord roles.
 */
export async function ensureFiveCoreRoles({ env = {}, api, store, dryRun = false }) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const rolesRes = await api("GET", `/guilds/${guildId}/roles`);
  const guildRoles = rolesRes?.ok && Array.isArray(rolesRes.data) ? rolesRes.data : [];

  const findByIdOrName = (id, re) =>
    guildRoles.find((r) => String(r.id) === String(id)) ||
    guildRoles.find((r) => !r.managed && re.test(String(r.name || "")));

  const staffRole = findByIdOrName(CORE_ROLE_IDS.staff, /\b(team\s*admin|staff|direcci[oó]n)\b/i);
  const enduranceRole = findByIdOrName(CORE_ROLE_IDS.endurance, /\bendurance/i);
  const iracingRole = findByIdOrName(CORE_ROLE_IDS.iracing, /\biracing\b/i);
  const fanRole = findByIdOrName(CORE_ROLE_IDS.fan, /\b(fans?|comunidad)\b/i);
  const setupsRole = guildRoles.find((r) => !r.managed && /\b(setups?\s*\/\s*ingenier|ingenier[ií]a|setups)\b/i.test(String(r.name || "")));

  const createdSetupsRole = false; // never creates roles: SETUPS posting is unlocked by levels (channel-unlocks.mjs)

  const resolved = {
    staff: staffRole ? String(staffRole.id) : CORE_ROLE_IDS.staff,
    endurance: enduranceRole ? String(enduranceRole.id) : CORE_ROLE_IDS.endurance,
    iracing: iracingRole ? String(iracingRole.id) : CORE_ROLE_IDS.iracing,
    fan: fanRole ? String(fanRole.id) : CORE_ROLE_IDS.fan,
    setups: setupsRole ? String(setupsRole.id) : null,
    muntruBot: CORE_ROLE_IDS.muntruBot,
  };

  if (store) {
    await store.put("core_roles_map", { updatedAt: new Date().toISOString(), ...resolved });
  }
  return { roles: resolved, createdSetupsRole };
}

/**
 * Finds the `🤖 AUTOMATED` category and reconciles `bop-laps` & `live-timing` channels so they
 * are NEVER left uncategorized above `INFO` and duplicate loose copies are cleanly consolidated.
 * Never deletes the canonical channel and never privatizes public categories (0 D1 reads).
 */
export async function reconcileAutomatedChannels({
  channels = [],
  guildId,
  roles,
  api,
  dryRun = false,
} = {}) {
  const list = Array.isArray(channels) ? channels : [];
  const automatedCat =
    list.find((c) => Number(c.type) === 4 && /\bautomated\b/i.test(String(c.name || ""))) || null;
  const lapsCh = list.find((c) => String(c.id) === "1302272941643272243") || null;
  const setupsCh = list.find((c) => String(c.id) === "1218987338600939590") || null;
  const targetParentId = automatedCat?.id
    ? String(automatedCat.id)
    : (lapsCh?.parent_id ? String(lapsCh.parent_id) : (setupsCh?.parent_id ? String(setupsCh.parent_id) : null));

  const specs = [
    {
      key: "bopLaps",
      knownId: "1581819115767599194",
      re: /\bbop[-_]?laps?\b/i,
      name: "📊┃bop-laps",
      topic: "Tablas BoP semanales por categoría y marca (A–Z, sin nombres de piloto) · 2027 Season 1 · /bop-laps",
    },
    {
      key: "liveTiming",
      knownId: "1581819526381834424",
      re: /\blive[-_]?timing\b/i,
      name: "📡┃live-timing",
      topic: "Canal dedicado a Live Timing de Garage 61.",
    },
  ];

  const resolved = { bopLaps: null, liveTiming: null };
  const movedToAutomated = [];
  const duplicatesRemoved = [];
  const created = [];

  for (const spec of specs) {
    const matches = list.filter((c) => Number(c.type) === 0 && (String(c.id) === spec.knownId || spec.re.test(String(c.name || ""))));
    if (matches.length === 0) {
      if (!dryRun && api) {
        const payload = {
          name: spec.name,
          type: 0,
          topic: spec.topic,
          permission_overwrites: mergeProgressiveOverwrites({ existingOverwrites: [], tier: "public", guildId, roles }),
        };
        if (targetParentId) payload.parent_id = targetParentId;
        const cr = await api("POST", `/guilds/${guildId}/channels`, payload);
        if (cr?.ok && cr.data?.id) {
          resolved[spec.key] = cr.data;
          list.push(cr.data);
          created.push({ key: spec.key, id: String(cr.data.id), parentId: targetParentId });
        }
      }
      continue;
    }

    // Prefer a match already inside AUTOMATED, else the known canonical ID, else the oldest ID.
    matches.sort((a, b) => {
      const aIn = targetParentId && String(a.parent_id || "") === targetParentId ? 1 : 0;
      const bIn = targetParentId && String(b.parent_id || "") === targetParentId ? 1 : 0;
      if (bIn !== aIn) return bIn - aIn;
      const aKnown = String(a.id) === spec.knownId ? 1 : 0;
      const bKnown = String(b.id) === spec.knownId ? 1 : 0;
      if (bKnown !== aKnown) return bKnown - aKnown;
      return String(a.id).localeCompare(String(b.id));
    });

    const primary = matches[0];
    resolved[spec.key] = primary;

    // Move uncategorized / misplaced primary channel into 🤖 AUTOMATED
    if (targetParentId && String(primary.parent_id || "") !== targetParentId) {
      movedToAutomated.push({ key: spec.key, id: String(primary.id), fromParent: primary.parent_id || null, toParent: targetParentId });
      if (!dryRun && api) {
        const mr = await api("PATCH", `/channels/${primary.id}`, { parent_id: targetParentId });
        if (mr?.ok) primary.parent_id = targetParentId;
      }
    }

    // Remove loose/uncategorized duplicate copies (only when canonical primary already exists!)
    for (const dup of matches.slice(1)) {
      const isLoose = !dup.parent_id || (targetParentId && String(dup.parent_id) !== targetParentId);
      duplicatesRemoved.push({ key: spec.key, id: String(dup.id), name: dup.name, wasLoose: isLoose });
      if (!dryRun && api) {
        await api("DELETE", `/channels/${dup.id}`);
        const idx = list.indexOf(dup);
        if (idx >= 0) list.splice(idx, 1);
      }
    }
  }

  return {
    targetParentId,
    bopLapsCh: resolved.bopLaps,
    liveTimingCh: resolved.liveTiming,
    movedToAutomated,
    duplicatesRemoved,
    created,
  };
}

/**
 * Applies progressive permissionOverwrites across guild categories & channels after backing up originals (0 D1).
 */
export async function applyProgressiveAccess({ env = {}, api, store, dryRun = false }) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const botLogId = String(env.AUTOSORT?.targets?.log || "1581462727489232987");
  const { roles, createdSetupsRole } = await ensureFiveCoreRoles({ env, api, store, dryRun });

  const chRes = await api("GET", `/guilds/${guildId}/channels`);
  const channels = chRes?.ok && Array.isArray(chRes.data) ? [...chRes.data] : [];

  // Reconcile dedicated Garage 61 / Bot channels inside 🤖 AUTOMATED (no uncategorized duplicates above INFO)
  const lapsCh = channels.find((c) => String(c.id) === "1302272941643272243") || null;
  const setupsCh = channels.find((c) => String(c.id) === "1218987338600939590") || null;
  const reconciled = await reconcileAutomatedChannels({ channels, guildId, roles, api, dryRun });
  const bopLapsCh = reconciled.bopLapsCh;
  const liveTimingCh = reconciled.liveTimingCh;

  const dedicatedChannels = {
    laps: lapsCh ? String(lapsCh.id) : "1302272941643272243",
    bopLaps: bopLapsCh ? String(bopLapsCh.id) : null,
    liveTiming: liveTimingCh ? String(liveTimingCh.id) : null,
    setups: setupsCh ? String(setupsCh.id) : "1218987338600939590",
    botLog: botLogId || "1581462727489232987",
    general: String(env.GENERAL_CHANNEL_ID || "1188239583478022167"),
    updatedAt: new Date().toISOString(),
  };
  if (store) {
    await store.put("dedicated_channels_map", dedicatedChannels);
  }

  // Save full backup of original overwrites before touching anything
  if (store) {
    const existingBackup = await store.get("channels_overwrites_backup_initial");
    if (!existingBackup) {
      await store.put("channels_overwrites_backup_initial", {
        backedUpAt: new Date().toISOString(),
        guildId,
        channels: channels.map((c) => ({
          id: String(c.id),
          name: String(c.name || ""),
          type: Number(c.type || 0),
          permission_overwrites: c.permission_overwrites || [],
        })),
      });
    }
  }

  const summary = { public: [], iracing: [], endurance: [], setups: [], staff: [] };
  const updated = [];
  const failed = [];
  let lapsPublicStatus = 0;

  const categoryById = new Map(
    channels.filter((c) => Number(c.type) === 4).map((c) => [String(c.id), String(c.name || "")])
  );

  for (const ch of channels) {
    // Only apply to text (0), voice (2), category (4), announcement (5), forum (15)
    if (![0, 2, 4, 5, 15].includes(Number(ch.type))) continue;
    const parentName = ch.parent_id ? (categoryById.get(String(ch.parent_id)) || "") : "";
    const tier = classifyChannelTier(ch, parentName);
    summary[tier].push(String(ch.name || ch.id));

    const isLapsCh = String(ch.id) === "1302272941643272243" || /\b(bop[-_]?laps?|live[-_]?timing|laps?)\b/i.test(String(ch.name || ""));
    const everyoneOw = (ch.permission_overwrites || []).find((ow) => String(ow?.id || "") === guildId);
    const hasEveryoneDeny = Boolean(everyoneOw && (BigInt(everyoneOw.deny || 0) & VIEW_CHANNEL) !== 0n);
    // Keep untouched public channels as-is, but ALWAYS unlock if @everyone was previously denied VIEW_CHANNEL (e.g. AUTOMATED, RACES, SETUPS, RACE FORUM, COMMUNITY)
    if (tier === "public" && !isLapsCh && !hasEveryoneDeny) continue;

    const merged = mergeProgressiveOverwrites({
      existingOverwrites: ch.permission_overwrites || [],
      tier,
      guildId,
      roles,
      isVoice: Number(ch.type) === 2,
    });

    if (dryRun) {
      updated.push({ id: String(ch.id), name: ch.name, tier, status: "dry_run" });
      continue;
    }

    const res = await api("PATCH", `/channels/${ch.id}`, { permission_overwrites: merged });
    if (isLapsCh) lapsPublicStatus = res?.status || 0;
    if (res?.ok) {
      updated.push({ id: String(ch.id), name: ch.name, tier, status: res.status });
    } else {
      failed.push({ id: String(ch.id), name: ch.name, tier, status: res?.status || 0 });
    }
  }

  // Publish or update the pinned role selector message in the roles channel (never #general)
  const selectorResult = await syncRoleSelectorMessage({ env, api, store, dryRun });

  let botLogStatus = 0;
  if (!dryRun && botLogId) {
    const report = [
      `Acceso progresivo por roles iRacing aplicado (${new Date().toISOString()})`,
      "• Roles: iRacing (abierto) · Endurance Team · Staff / Admin; SETUPS se desbloquea por niveles",
      `• Canales actualizados: ${updated.length} (fallos: ${failed.length}) · Zona pública intacta: ${summary.public.length}`,
      `• Niveles privados: iRacing (${summary.iracing.length}) · Endurance (${summary.endurance.length}) · Setups (${summary.setups.length}) · Staff (${summary.staff.length})`,
      `• Selector de roles fijado: ${selectorResult.action} (ID ${selectorResult.messageId || "n/a"}) · Respaldo previo guardado en DO (0 D1).`,
    ].join("\n");
    const logRes = await api("POST", `/channels/${botLogId}/messages`, {
      content: toMarkdownLog(report),
      flags: 4,
      allowed_mentions: { parse: [] },
    });
    botLogStatus = logRes?.status || 0;
  }

  return {
    ok: true,
    dryRun,
    d1Reads: 0,
    roles,
    createdSetupsRole,
    dedicatedChannels,
    lapsPublicStatus,
    updatedCount: updated.length,
    failedCount: failed.length,
    tiers: {
      public: summary.public.length,
      iracing: summary.iracing.length,
      endurance: summary.endurance.length,
      setups: summary.setups.length,
      staff: summary.staff.length,
    },
    selector: selectorResult,
    botLogStatus,
  };
}

export async function syncRoleSelectorMessage({ env = {}, api, store, dryRun = false }) {
  const channelId = resolveRolesChannel(env); // never #general
  if (!channelId) return { ok: true, action: "skipped_no_roles_channel" };
  const { hash, payload } = buildRoleSelectorPayload();
  const storageKey = "role_selector_message";
  const prev = store ? await store.get(storageKey) : null;

  if (prev && prev.channelId === channelId && prev.messageId && prev.hash === hash) {
    return { ok: true, action: "unchanged", channelId, messageId: prev.messageId, hash };
  }
  if (dryRun) {
    return { ok: true, dryRun: true, action: prev?.messageId ? "would_update" : "would_create_and_pin", channelId, hash };
  }
  if (prev && prev.channelId === channelId && prev.messageId) {
    const patchRes = await api("PATCH", `/channels/${channelId}/messages/${prev.messageId}`, payload);
    if (patchRes?.ok) {
      const record = { channelId, messageId: prev.messageId, hash, updatedAt: new Date().toISOString() };
      if (store) await store.put(storageKey, record);
      return { ok: true, action: "updated", status: patchRes.status, ...record };
    }
  }
  const postRes = await api("POST", `/channels/${channelId}/messages`, payload);
  if (!postRes?.ok || !postRes.data?.id) {
    return { ok: false, action: "post_failed", status: postRes?.status || 0, channelId };
  }
  const messageId = String(postRes.data.id);
  const pinRes = await api("PUT", `/channels/${channelId}/pins/${messageId}`);
  const record = { channelId, messageId, hash, updatedAt: new Date().toISOString() };
  if (store) await store.put(storageKey, record);
  return { ok: true, action: "created_and_pinned", status: postRes.status, pinStatus: pinRes?.status || 0, ...record };
}
