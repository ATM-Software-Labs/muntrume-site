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

export const OPEN_SELF_ROLES = Object.freeze(["fan", "iracing"]);
export const PRIVATE_ROLES = Object.freeze(["endurance", "setups", "staff"]);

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
 * Ensures the `Setups / Ingeniería` role exists in the guild (0 D1; ID cached in DO storage).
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
  let setupsRole = guildRoles.find((r) => !r.managed && /\b(setups?\s*\/\s*ingenier|ingenier[ií]a|setups)\b/i.test(String(r.name || "")));

  let createdSetupsRole = false;
  if (!setupsRole && !dryRun) {
    const createRes = await api("POST", `/guilds/${guildId}/roles`, {
      name: "Setups / Ingeniería",
      color: 0x0EA5E9,
      hoist: true,
      mentionable: false,
    });
    if (createRes?.ok && createRes.data?.id) {
      setupsRole = createRes.data;
      createdSetupsRole = true;
    }
  }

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
 * Applies progressive permissionOverwrites across guild categories & channels after backing up originals (0 D1).
 */
export async function applyProgressiveAccess({ env = {}, api, store, dryRun = false }) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const botLogId = String(env.AUTOSORT?.targets?.log || "1581462727489232987");
  const { roles, createdSetupsRole } = await ensureFiveCoreRoles({ env, api, store, dryRun });

  const chRes = await api("GET", `/guilds/${guildId}/channels`);
  const channels = chRes?.ok && Array.isArray(chRes.data) ? [...chRes.data] : [];

  // Ensure dedicated Garage 61 / Bot channels exist with emoji names (non-destructive, 0 D1)
  const lapsCh = channels.find((c) => String(c.id) === "1302272941643272243") || null;
  const setupsCh = channels.find((c) => String(c.id) === "1218987338600939590") || null;
  const parentCatId = lapsCh?.parent_id || setupsCh?.parent_id || null;

  let bopLapsCh = channels.find((c) => /\bbop[-_]?laps?\b/i.test(String(c.name || ""))) || null;
  let liveTimingCh = channels.find((c) => /\blive[-_]?timing\b/i.test(String(c.name || ""))) || null;

  if (!dryRun) {
    if (!bopLapsCh) {
      const payload = {
        name: "📊┃bop-laps",
        type: 0,
        topic: "Tablas BoP semanales por categoría y marca (A–Z, sin nombres de piloto) · 2027 Season 1 · /bop-laps",
        permission_overwrites: mergeProgressiveOverwrites({ existingOverwrites: [], tier: "public", guildId, roles }),
      };
      if (parentCatId) payload.parent_id = parentCatId;
      const cr = await api("POST", `/guilds/${guildId}/channels`, payload);
      if (cr?.ok && cr.data?.id) {
        bopLapsCh = cr.data;
        channels.push(cr.data);
      }
    }
    if (!liveTimingCh) {
      const payload = {
        name: "📡┃live-timing",
        type: 0,
        topic: "Canal dedicado a Live Timing de Garage 61.",
        permission_overwrites: mergeProgressiveOverwrites({ existingOverwrites: [], tier: "public", guildId, roles }),
      };
      if (parentCatId) payload.parent_id = parentCatId;
      const cr = await api("POST", `/guilds/${guildId}/channels`, payload);
      if (cr?.ok && cr.data?.id) {
        liveTimingCh = cr.data;
        channels.push(cr.data);
      }
    }
  }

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

  // Publish or update the pinned role selector message in #general
  const selectorResult = await syncRoleSelectorMessage({ env, api, store, dryRun });

  let botLogStatus = 0;
  if (!dryRun && botLogId) {
    const report = [
      `Acceso progresivo por roles iRacing aplicado (${new Date().toISOString()})`,
      `• Roles principales (5): Fan · iRacing · Endurance Team · Setups / Ingeniería${createdSetupsRole ? " (creado)" : ""} · Staff / Admin`,
      `• Canales actualizados: ${updated.length} (fallos: ${failed.length}) · Zona pública intacta: ${summary.public.length}`,
      `• Niveles privados: iRacing (${summary.iracing.length}) · Endurance (${summary.endurance.length}) · Setups (${summary.setups.length}) · Staff (${summary.staff.length})`,
      `• Selector de roles fijado: ${selectorResult.action} (ID ${selectorResult.messageId || "n/a"}) · Respaldo previo guardado en DO (0 D1).`,
    ].join("\n");
    const logRes = await api("POST", `/channels/${botLogId}/messages`, {
      content: report,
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

/**
 * Builds the pinned role selector message with buttons for open roles (`Fan` & `iRacing`).
 * Private roles (`Endurance Team`, `Setups / Ingeniería`, `Staff / Admin`) cannot be self-assigned.
 */
export function buildRoleSelectorPayload() {
  const content = [
    "Selector de roles · Muntrume Motorsport (iRacing)",
    "",
    "Pulsa un botón (o usa `/rol`) para activar o quitar tus roles abiertos:",
    "• **Fan** — Acceso a zona pública (bienvenida, anuncios, resultados y general).",
    "• **iRacing** — Desbloquea la zona iRacing (series, telemetría general, liveries y voz de práctica).",
    "",
    "Los roles privados (**Endurance Team**, **Setups / Ingeniería** y **Staff / Admin**) solo los asigna la dirección del equipo.",
  ].join("\n");

  return {
    hash: fnv1a(content),
    payload: {
      content,
      flags: 4,
      allowed_mentions: { parse: [] },
      components: [
        {
          type: 1,
          components: [
            { type: 2, style: 2, custom_id: "selfrole:fan", label: "Fan (Zona pública)" },
            { type: 2, style: 1, custom_id: "selfrole:iracing", label: "iRacing (Series y práctica)" },
          ],
        },
      ],
    },
  };
}

export async function syncRoleSelectorMessage({ env = {}, api, store, dryRun = false }) {
  const channelId = String(env.SERVER_INDEX_CHANNEL_ID || env.DISCORD_CH_PADDOCK_GENERAL || "1188239583478022167").trim();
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

/**
 * Handles `/rol` slash command and `selfrole:*` button clicks safely.
 * Blocks any attempt to self-assign private roles (`endurance`, `setups`, `staff`).
 */
export async function handleSelfRoleInteraction(interaction, { env = {}, api } = {}) {
  const isCmd = interaction?.type === 2 && interaction?.data?.name === "rol";
  const cid = String(interaction?.data?.custom_id || "");
  const isBtn = interaction?.type === 3 && cid.startsWith("selfrole:");
  if (!isCmd && !isBtn) return null;

  const locale = String(interaction.locale || interaction.guild_locale || "es").toLowerCase();
  const isEn = locale.startsWith("en");

  if (!interaction.guild_id || !interaction.member?.user?.id) {
    return {
      response: {
        type: 4,
        data: {
          flags: 64,
          content: isEn
            ? "Use `/rol` or the pinned buttons inside the Muntrume Motorsport server."
            : "Usa `/rol` o los botones fijados dentro del servidor de Muntrume Motorsport.",
        },
      },
    };
  }

  let requestedKey = "";
  let action = "toggle";
  if (isBtn) {
    requestedKey = cid.slice("selfrole:".length).toLowerCase();
  } else {
    const opts = Array.isArray(interaction.data?.options) ? interaction.data.options : [];
    requestedKey = String((opts.find((o) => o.name === "rol" || o.name === "role")?.value || "")).toLowerCase();
    action = String((opts.find((o) => o.name === "accion" || o.name === "action")?.value || "toggle")).toLowerCase();
  }

  if (!OPEN_SELF_ROLES.includes(requestedKey)) {
    return {
      response: {
        type: 4,
        data: {
          flags: 64,
          content: isEn
            ? "That role is private (`Endurance Team`, `Setups / Ingeniería`, `Staff / Admin`) and can only be assigned by team staff."
            : "Ese rol es privado (`Endurance Team`, `Setups / Ingeniería`, `Staff / Admin`) y solo lo puede asignar la dirección del equipo.",
        },
      },
    };
  }

  const roleId = requestedKey === "fan" ? CORE_ROLE_IDS.fan : CORE_ROLE_IDS.iracing;
  const roleLabel = requestedKey === "fan" ? "Fan" : "iRacing";
  const guildId = String(interaction.guild_id);
  const userId = String(interaction.member.user.id);
  const currentRoles = Array.isArray(interaction.member.roles) ? interaction.member.roles.map(String) : [];
  const hasRole = currentRoles.includes(roleId);

  const shouldAdd = action === "poner" || action === "add" ? true : action === "quitar" || action === "remove" ? false : !hasRole;

  if (typeof api !== "function") {
    return {
      response: {
        type: 4,
        data: {
          flags: 64,
          content: isEn ? `Role request received for **${roleLabel}**.` : `Solicitud de rol recibida para **${roleLabel}**.`,
        },
      },
    };
  }

  const res = await api(shouldAdd ? "PUT" : "DELETE", `/guilds/${guildId}/members/${userId}/roles/${roleId}`);
  if (!res?.ok) {
    const hierarchyHint = res?.status === 403
      ? (isEn
        ? " (Staff note: move the Muntru Bot role above Fan/iRacing in Server Settings -> Roles)."
        : " (Aviso para Staff: sube el rol Muntru Bot por encima de Fan/iRacing en Ajustes del servidor -> Roles).")
      : "";
    return {
      response: {
        type: 4,
        data: {
          flags: 64,
          content: (isEn
            ? `Could not update role **${roleLabel}** right now (HTTP ${res?.status || 0}).`
            : `No se pudo actualizar el rol **${roleLabel}** ahora mismo (HTTP ${res?.status || 0}).`) + hierarchyHint,
        },
      },
    };
  }

  return {
    response: {
      type: 4,
      data: {
        flags: 64,
        content: shouldAdd
          ? (isEn ? `Role **${roleLabel}** assigned. Your channels are now unlocked.` : `Rol **${roleLabel}** activado. Ya tienes desbloqueados sus canales.`)
          : (isEn ? `Role **${roleLabel}** removed.` : `Rol **${roleLabel}** retirado.`),
      },
    },
  };
}
