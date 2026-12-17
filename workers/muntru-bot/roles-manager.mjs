import { toMarkdownLog } from "./log-format.mjs";
/**
 * Muntru Bot · Discord Roles Audit & iRacing Consolidation (0 Cloudflare D1 reads).
 *
 * - Always creates a full backup snapshot in Durable Object JSON storage BEFORE modifying any role.
 * - Never touches `@everyone`, managed bot/integration roles (`managed === true`), or roles at/above Muntru Bot's position.
 * - Reassigns members from obsolete non-iRacing simulator roles to the community iRacing role before removing old roles.
 * - Keeps a clean Spanish structure of at most 4–5 core iRacing roles.
 */

/**
 * Roles protegidos: ninguna acción del panel o del bot puede borrarlos, renombrarlos ni recolorearlos.
 * Se comparan por ID y, como respaldo, por nombre normalizado.
 */
export const PROTECTED_ROLES = Object.freeze([
  Object.freeze({ id: "1188244948546506843", name: "Team Admin", preserve: true }),
]);

export function isProtectedRole(role) {
  if (!role) return false;
  const id = String(role.id || "");
  const key = String(role.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return PROTECTED_ROLES.some((p) => p.preserve && ((id && id === p.id) || (key && key === p.name.toLowerCase())));
}

const OTHER_SIM_RE = /^(?:ac|acc|lmu|rf2|rfactor2?)$/i;
const OTHER_SIM_PARTIAL_RE = /\b(acc|assetto\s*corsa|competizione|lmu|le\s*mans\s*ultimate|rfactor2?|rf2|f1\s*2\d|formula\s*1\s*game|gt7|gran\s*turismo|forza|ams2|automobilista|raceroom|rrre|wrc|dirt\s*rally|ea\s*wrc|rennsport|project\s*cars|pcars|beamng|valorant|cs2|minecraft|rocket\s*league|fortnite|cod|warzone)\b/i;
const CORE_ADMIN_RE = /\b(admin|administrador|direcci[oó]n|founder|fundador|owner|due[nñ]o|staff|mod|moderador|team\s*principal|jefe)\b/i;
const CORE_ENGINEER_RE = /\b(ingenier[oa]|engineer|setup|setups|telemetr[ií]a|telemetry|estrategia|strategy)\b/i;
const CORE_DRIVER_RE = /\b(piloto|driver|equipo|team|iracing|gt3|imsa|endurance|oficial|pro|academy|academia)\b/i;
const CORE_MEMBER_RE = /\b(miembro|member|comunidad|community|paddock|rookie|invitado|guest|verified|verificado)\b/i;

export function classifyRole(role, memberCount = 0) {
  const name = String(role?.name || "");
  if (name === "@everyone" || role?.managed) {
    return { category: "system_managed", reason: role?.managed ? "managed_integration_or_bot" : "everyone", memberCount };
  }
  if (OTHER_SIM_RE.test(name.trim()) || OTHER_SIM_PARTIAL_RE.test(name)) {
    return { category: "other_sim", reason: "non_iracing_simulator", memberCount };
  }
  if (CORE_ADMIN_RE.test(name)) {
    return { category: "core_admin", reason: "admin_or_staff", memberCount };
  }
  if (CORE_ENGINEER_RE.test(name)) {
    return { category: "core_engineer", reason: "engineer_or_setups", memberCount };
  }
  if (CORE_DRIVER_RE.test(name)) {
    return { category: "core_driver", reason: "iracing_driver_or_team", memberCount };
  }
  if (CORE_MEMBER_RE.test(name)) {
    return { category: "core_member", reason: "community_member", memberCount };
  }
  return { category: "other_custom", reason: "unclassified_custom", memberCount };
}

/**
 * Fetches all guild roles and members (up to 1000) and builds a complete backup snapshot (0 D1).
 */
export async function auditGuildRoles({ env = {}, api, store }) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const [rolesRes, membersRes] = await Promise.all([
    api("GET", `/guilds/${guildId}/roles`),
    api("GET", `/guilds/${guildId}/members?limit=1000`),
  ]);

  const rawRoles = rolesRes?.ok && Array.isArray(rolesRes.data) ? rolesRes.data : [];
  const rawMembers = membersRes?.ok && Array.isArray(membersRes.data) ? membersRes.data : [];

  const counts = new Map();
  const memberRoleMap = {};
  for (const m of rawMembers) {
    const uid = String(m?.user?.id || "");
    const rids = Array.isArray(m?.roles) ? m.roles.map(String) : [];
    if (uid) memberRoleMap[uid] = rids;
    for (const rid of rids) counts.set(rid, (counts.get(rid) || 0) + 1);
  }

  const roles = rawRoles
    .slice()
    .sort((a, b) => Number(b.position || 0) - Number(a.position || 0))
    .map((r) => {
      const id = String(r.id);
      const count = r.name === "@everyone" ? rawMembers.length : (counts.get(id) || 0);
      const cls = classifyRole(r, count);
      return {
        id,
        name: String(r.name || ""),
        position: Number(r.position || 0),
        managed: Boolean(r.managed),
        color: Number(r.color || 0),
        permissions: String(r.permissions || "0"),
        memberCount: count,
        category: cls.category,
        reason: cls.reason,
      };
    });

  const backup = {
    auditedAt: new Date().toISOString(),
    guildId,
    d1Reads: 0,
    totalRoles: roles.length,
    totalMembersFetched: rawMembers.length,
    membersStatus: membersRes?.status || 0,
    roles,
    memberRoleMap,
  };

  if (store) {
    await store.put("roles_audit_latest", {
      auditedAt: backup.auditedAt,
      guildId,
      totalRoles: backup.totalRoles,
      totalMembersFetched: backup.totalMembersFetched,
      roles,
    });
    const existingFirst = await store.get("roles_backup_initial");
    if (!existingFirst) {
      await store.put("roles_backup_initial", backup);
    }
  }

  return backup;
}

/**
 * Consolidates guild roles to a clean 4–5 role iRacing structure in Spanish.
 * - Always backs up roles & member assignments first.
 * - Never touches `@everyone`, managed roles, or roles >= bot's highest role position.
 * - Reassigns members from removed roles to `fallbackRoleId` (community iRacing role) so nobody loses access.
 * - Deletes only roles listed in `removeRoleIds` (or classified as `other_sim` when `removeRoleIds` is omitted).
 */
export async function consolidateGuildRoles({
  env = {},
  api,
  store,
  botUserId = null,
  removeRoleIds = null,
  fallbackRoleId = null,
  renameMap = null,
  dryRun = true,
}) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const botLogId = String(env.AUTOSORT?.targets?.log || "1581462727489232987");
  const audit = await auditGuildRoles({ env, api, store });

  // Determine bot's highest role position so we never attempt illegal hierarchy edits
  const botMemberRoles = botUserId && audit.memberRoleMap[String(botUserId)] ? audit.memberRoleMap[String(botUserId)] : [];
  let botMaxPos = -1;
  for (const r of audit.roles) {
    if (botMemberRoles.includes(r.id) || (r.managed && /muntru/i.test(r.name))) {
      if (r.position > botMaxPos) botMaxPos = r.position;
    }
  }

  const targetRemoveIds = new Set(
    Array.isArray(removeRoleIds)
      ? removeRoleIds.map(String)
      : audit.roles
          .filter((r) => !r.managed && r.name !== "@everyone" && r.category === "other_sim")
          .map((r) => r.id)
  );

  // Pick fallback community/driver role for members whose obsolete role is being removed
  const chosenFallback =
    fallbackRoleId ||
    audit.roles.find((r) => !targetRemoveIds.has(r.id) && r.category === "core_member")?.id ||
    audit.roles.find((r) => !targetRemoveIds.has(r.id) && r.category === "core_driver")?.id ||
    null;

  const coreKeepIds = new Set(
    audit.roles
      .filter((r) => !targetRemoveIds.has(r.id) && r.category.startsWith("core_"))
      .map((r) => r.id)
  );

  const reassignments = [];
  const deletions = [];
  const renames = [];
  const skipped = [];

  for (const r of audit.roles) {
    if (!targetRemoveIds.has(r.id)) continue;
    if (isProtectedRole(r)) {
      skipped.push({ id: r.id, name: r.name, reason: "protected_preserve" });
      continue;
    }
    if (r.managed || r.name === "@everyone") {
      skipped.push({ id: r.id, name: r.name, reason: "protected_system_or_managed" });
      continue;
    }
    if (botMaxPos >= 0 && r.position > botMaxPos) {
      skipped.push({ id: r.id, name: r.name, reason: "above_bot_hierarchy" });
      continue;
    }

    // Reassign members who only had this obsolete role (no core iRacing role yet)
    if (chosenFallback) {
      for (const [uid, rids] of Object.entries(audit.memberRoleMap)) {
        if (!rids.includes(r.id)) continue;
        const hasCore = rids.some((id) => coreKeepIds.has(id));
        if (!hasCore) {
          let status = 0;
          if (!dryRun) {
            const res = await api("PUT", `/guilds/${guildId}/members/${uid}/roles/${chosenFallback}`);
            status = res?.status || 0;
          }
          reassignments.push({ userId: uid, fromRole: r.name, toRoleId: chosenFallback, status: dryRun ? "dry_run" : status });
        }
      }
    }

    let delStatus = 0;
    if (!dryRun) {
      const delRes = await api("DELETE", `/guilds/${guildId}/roles/${r.id}`);
      delStatus = delRes?.status || 0;
    }
    deletions.push({ id: r.id, name: r.name, memberCount: r.memberCount, status: dryRun ? "dry_run" : delStatus });
  }

  // Optional clean Spanish renames for kept core roles
  if (renameMap && typeof renameMap === "object") {
    for (const [rid, newName] of Object.entries(renameMap)) {
      const role = audit.roles.find((r) => r.id === String(rid));
      if (!role || role.managed || role.name === "@everyone" || role.name === newName) continue;
      if (isProtectedRole(role)) {
        skipped.push({ id: role.id, name: role.name, reason: "protected_preserve" });
        continue;
      }
      if (botMaxPos >= 0 && role.position >= botMaxPos) {
        skipped.push({ id: role.id, name: role.name, reason: "rename_above_bot_hierarchy" });
        continue;
      }
      let status = 0;
      if (!dryRun) {
        const res = await api("PATCH", `/guilds/${guildId}/roles/${role.id}`, { name: String(newName) });
        status = res?.status || 0;
      }
      renames.push({ id: role.id, from: role.name, to: String(newName), status: dryRun ? "dry_run" : status });
    }
  }

  const remainingHumanRoles = audit.roles
    .filter((r) => !r.managed && r.name !== "@everyone" && !deletions.some((d) => d.id === r.id))
    .map((r) => {
      const rn = renames.find((x) => x.id === r.id);
      return { id: r.id, name: rn ? rn.to : r.name, memberCount: r.memberCount, category: r.category };
    });

  let botLogStatus = 0;
  if (!dryRun && botLogId && (deletions.length > 0 || renames.length > 0 || reassignments.length > 0)) {
    const content = [
      `Consolidación de roles a iRacing (${new Date().toISOString()})`,
      `• Roles eliminados (${deletions.length}): ${deletions.map((d) => d.name).join(", ") || "ninguno"}`,
      `• Miembros reasignados a rol iRacing: ${reassignments.length}`,
      `• Roles principales activos (${remainingHumanRoles.length}): ${remainingHumanRoles.map((r) => r.name).join(" · ")}`,
      "• Respaldo guardado en JSON del Durable Object (0 D1).",
    ].join("\n");
    const logRes = await api("POST", `/channels/${botLogId}/messages`, {
      content: toMarkdownLog(content),
      flags: 4,
      allowed_mentions: { parse: [] },
    });
    botLogStatus = logRes?.status || 0;
  }

  return {
    ok: true,
    dryRun,
    d1Reads: 0,
    botMaxPos,
    fallbackRoleId: chosenFallback,
    totalRolesBefore: audit.totalRoles,
    reassignments,
    deletions,
    renames,
    skipped,
    remainingHumanRoles,
    botLogStatus,
  };
}

export const ROLE_COLOR_PALETTE = [
  { id: "1188244948546506843", name: "Team Admin", preserve: true, note: "mantener azul oscuro actual" },
  { name: "Muntru Bot", hex: "#F97316" },
  { name: "Endurance Team", hex: "#22C55E" },
  { name: "Iracing", hex: "#EF4444" },
  { name: "Setups / Ingeniería", hex: "#FACC15" },
  { name: "Fans", hex: "#38BDF8" },
  { name: "Free Stuff", hex: "#10B981" },
  { name: "Server Booster", hex: "#F472B6" },
  { name: "Radio 1", hex: "#A855F7" },
  { name: "Radio 2", hex: "#EC4899" },
  { name: "Musico", hex: "#60A5FA" },
  { name: "BOTS", hex: "#FB7185" },
  { name: "carl-bot", hex: "#14B8A6" },
  { name: "DisTube", hex: "#818CF8" },
  { name: "YAGPDB.xyz", hex: "#2DD4BF" },
  { name: "muted", hex: "#52525B" },
  { name: "@everyone", hex: "#A1A1AA" },
];

function normRoleKey(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function parseHexColor(hex) {
  const clean = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return Number.parseInt(clean, 16);
}

/**
 * On-demand sync of Discord role HEX colors (0 Cloudflare D1 reads).
 * Matches roles by ID or case/accent-insensitive name and reports updated,
 * unchanged, missing, and hierarchy/permission-blocked roles.
 */
export async function syncGuildRoleColors({
  env = {},
  api,
  store = null,
  botUserId = null,
  dryRun = false,
  palette = ROLE_COLOR_PALETTE,
} = {}) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const rolesRes = await api("GET", `/guilds/${guildId}/roles`);
  const rawRoles = rolesRes?.ok && Array.isArray(rolesRes.data) ? rolesRes.data : [];
  if (!rolesRes?.ok) {
    return {
      ok: false,
      d1Reads: 0,
      dryRun,
      status: rolesRes?.status || 0,
      error: "No se pudieron leer los roles del servidor.",
      updated: [],
      unchanged: [],
      missing: [],
      failed: [],
    };
  }

  let botMaxPos = 0;
  if (botUserId) {
    const botMember = await api("GET", `/guilds/${guildId}/members/${botUserId}`);
    const botRoleIds = new Set(Array.isArray(botMember?.data?.roles) ? botMember.data.roles.map(String) : []);
    for (const r of rawRoles) {
      if (botRoleIds.has(String(r.id)) || (r.managed && String(r?.tags?.bot_id || "") === String(botUserId))) {
        botMaxPos = Math.max(botMaxPos, Number(r.position || 0));
      }
    }
  }

  const byId = new Map(rawRoles.map((r) => [String(r.id), r]));
  const byNormName = new Map();
  for (const r of rawRoles) {
    const key = normRoleKey(r.name);
    if (key && !byNormName.has(key)) byNormName.set(key, r);
  }

  const updated = [];
  const unchanged = [];
  const missing = [];
  const failed = [];

  for (const spec of palette) {
    const role = (spec.id && byId.get(String(spec.id))) || byNormName.get(normRoleKey(spec.name)) || null;
    if (spec.preserve || isProtectedRole(role)) {
      if (role) unchanged.push({ id: String(role.id), name: String(role.name || spec.name), preserved: true });
      continue;
    }
    const targetColor = parseHexColor(spec.hex);
    if (targetColor === null) {
      failed.push({ name: spec.name, hex: spec.hex, reason: "invalid_hex", status: 0 });
      continue;
    }
    if (!role) {
      missing.push({ name: spec.name, hex: spec.hex });
      continue;
    }
    const roleName = String(role.name || spec.name);
    const roleId = String(role.id);
    if (roleName === "@everyone") {
      failed.push({ id: roleId, name: roleName, hex: spec.hex, reason: "everyone_color_unsupported_by_discord", status: 400 });
      continue;
    }
    if (Number(role.color || 0) === targetColor) {
      unchanged.push({ id: roleId, name: roleName, hex: spec.hex });
      continue;
    }
    if (botMaxPos > 0 && Number(role.position || 0) >= botMaxPos) {
      failed.push({ id: roleId, name: roleName, hex: spec.hex, reason: "role_hierarchy_above_or_equal_bot", status: 403 });
      continue;
    }
    if (dryRun) {
      updated.push({ id: roleId, name: roleName, hex: spec.hex, status: "dry_run" });
      continue;
    }
    const patchRes = await api("PATCH", `/guilds/${guildId}/roles/${roleId}`, { color: targetColor });
    if (patchRes?.ok) {
      updated.push({ id: roleId, name: roleName, hex: spec.hex, status: patchRes.status || 200 });
    } else {
      const apiMsg = patchRes?.data?.message ? String(patchRes.data.message) : "permission_or_hierarchy_error";
      failed.push({ id: roleId, name: roleName, hex: spec.hex, reason: apiMsg, status: patchRes?.status || 0 });
    }
  }

  const result = {
    ok: true,
    d1Reads: 0,
    dryRun,
    syncedAt: new Date().toISOString(),
    updated,
    unchanged,
    missing,
    failed,
  };

  if (store && typeof store.put === "function") {
    await store.put("roles_colors_last_sync", result);
  }

  return result;
}
