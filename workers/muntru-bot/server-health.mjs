/**
 * Muntru Bot · Periodic Server Health & Order Audit (0 Cloudflare D1 reads, 100% non-destructive).
 *
 * Responsibilities:
 * 1. Maintain a single up-to-date pinned index message in the main/welcome channel (`1188239583478022167`)
 *    with quick links to muntru.me, Race Forum, Garage 61 sync instructions, and active bot commands.
 *    Updates in-place via PATCH when content changes; never deletes historical messages.
 * 2. Detect inactive channels (> 14 days) and duplicate active threads (normalized title within same parent)
 *    and report findings cleanly to `#bot-log` (`1581462727489232987`) once per 24h cycle.
 * 3. Persist state exclusively in Durable Object / local JSON storage (0 Cloudflare D1 reads).
 *    Never starts messages or titles with an emoji; wraps bare URLs in <...>; zero external brands.
 */
import { auditChannelUtility } from "./archive-organizer.mjs";
import { toMarkdownLog } from "./log-format.mjs";

export const SERVER_HEALTH_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function normalizeThreadTitle(name) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Builds the clean, pinned index message for `#general` / welcome channel.
 * No leading emoji; all URLs wrapped in <...>.
 */
export function buildPinnedIndexPayload({ origin = "https://muntru.me", raceForumId = "1351882142078079017", setupsChannelId = "1218987338600939590" } = {}) {
  const base = String(origin || "https://muntru.me").replace(/\/+$/, "");
  const content = [
    "Índice rápido · Muntrume Motorsport (2027 Season 1)",
    "",
    "**Enlaces del equipo**",
    `• Web oficial: <${base}> · Setups: <${base}/setups/> · Calendario: <${base}/calendar/> · BoP: <${base}/bop/>`,
    `• Race Forum: <#${raceForumId}> · Canal de setups: <#${setupsChannelId}> · Bot: <https://bot.muntru.me>`,
    "",
    "**Sincronización de setups en Garage 61**",
    "• Abre **Garage 61 Telemetry Agent** -> `Settings -> Setup Sync -> Muntrume Motorsport` y déjalo en segundo plano para descargar automáticamente las variantes `_Q`, `_R`, `_END` y `_W`.",
    "",
    "**Comandos activos de Muntru Bot (servidor y DM)**",
    "• `/semana` — Briefing semanal 2027 S1 (GT Sprint, IMSA y NEC en Semana 13)",
    "• `/novedades-setups` — Último lote de setups publicado y guía de Garage 61",
    "• `/radar` — Novedades filtradas de iRacing, YouTube, X, Reddit y BoP (solo road/formula)",
    "• `/setups-semana` · `/consejo` · `/preguntar` · `/iracing` · `/salud` · `/estado` · `/ayuda`",
  ].join("\n");

  return {
    hash: fnv1a(content),
    payload: {
      content,
      flags: 4,
      allowed_mentions: { parse: [] },
    },
  };
}

/**
 * Finds duplicate active threads (normalized title appearing >= 2 times under the same parent channel).
 * Pure read-only detection; never deletes or modifies any thread.
 */
export function detectDuplicateThreads(threads = []) {
  const groups = new Map();
  for (const th of Array.isArray(threads) ? threads : []) {
    if (!th || !th.id || !th.name) continue;
    const parentId = String(th.parent_id || "unknown");
    const norm = normalizeThreadTitle(th.name);
    if (!norm) continue;
    const key = `${parentId}::${norm}`;
    const list = groups.get(key) || [];
    list.push({ id: String(th.id), name: String(th.name), parentId });
    groups.set(key, list);
  }
  const duplicates = [];
  for (const [, list] of groups.entries()) {
    if (list.length >= 2) {
      duplicates.push({
        parentId: list[0].parentId,
        title: list[0].name,
        count: list.length,
        threadIds: list.map((x) => x.id),
      });
    }
  }
  return duplicates;
}

/**
 * Ensures the pinned index message exists and is up to date in the main channel without creating duplicates.
 */
export async function syncPinnedIndex({ env = {}, api, store, dryRun = false }) {
  const channelId = String(
    env.SERVER_INDEX_CHANNEL_ID ||
    env.DISCORD_CH_PADDOCK_GENERAL ||
    "1188239583478022167"
  ).trim();
  const raceForumId = String(env.AUTOSORT?.targets?.raceForum || "1351882142078079017");
  const setupsChannelId = String(env.DISCORD_CH_FIXED_SETUPS || "1218987338600939590");

  const { hash, payload } = buildPinnedIndexPayload({
    origin: env.PUBLIC_SITE_ORIGIN || "https://muntru.me",
    raceForumId,
    setupsChannelId,
  });

  const storageKey = "server_index_message";
  const prev = store ? await store.get(storageKey) : null;

  if (prev && prev.channelId === channelId && prev.messageId && prev.hash === hash) {
    return { ok: true, action: "unchanged", channelId, messageId: prev.messageId, hash };
  }

  if (dryRun) {
    return { ok: true, dryRun: true, action: prev?.messageId ? "would_update" : "would_create_and_pin", channelId, hash, payload };
  }

  // Try updating existing bot index message in-place first
  if (prev && prev.channelId === channelId && prev.messageId) {
    const patchRes = await api("PATCH", `/channels/${channelId}/messages/${prev.messageId}`, payload);
    if (patchRes?.ok) {
      const pinRes = await api("PUT", `/channels/${channelId}/pins/${prev.messageId}`);
      const record = { channelId, messageId: prev.messageId, hash, updatedAt: new Date().toISOString() };
      if (store) await store.put(storageKey, record);
      return { ok: true, action: "updated", status: patchRes.status, pinStatus: pinRes?.status || 0, ...record };
    }
  }

  // Otherwise post fresh index message and pin it
  const postRes = await api("POST", `/channels/${channelId}/messages`, payload);
  if (!postRes?.ok || !postRes.data?.id) {
    return { ok: false, action: "post_failed", status: postRes?.status || 0, channelId, hash };
  }
  const messageId = String(postRes.data.id);
  const pinRes = await api("PUT", `/channels/${channelId}/pins/${messageId}`);
  const record = { channelId, messageId, hash, updatedAt: new Date().toISOString() };
  if (store) await store.put(storageKey, record);
  return { ok: true, action: "created_and_pinned", status: postRes.status, pinStatus: pinRes?.status || 0, ...record };
}

/**
 * Runs one periodic 24h server health & order audit (0 D1 reads, 100% non-destructive).
 */
export async function runServerHealthAudit({
  env = {},
  api,
  store,
  force = false,
  dryRun = false,
  now = new Date(),
}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const lastRunMs = store ? Number((await store.get("server_health_last_run_ms")) || 0) : 0;
  if (!force && lastRunMs && nowMs - lastRunMs < SERVER_HEALTH_INTERVAL_MS) {
    return {
      ok: true,
      skipped: true,
      reason: "cooldown",
      nextRunInMin: Math.ceil((SERVER_HEALTH_INTERVAL_MS - (nowMs - lastRunMs)) / 60000),
    };
  }

  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const botLogId = String(env.AUTOSORT?.targets?.log || "1581462727489232987");

  // 1) Sync pinned index message in main channel
  const indexResult = await syncPinnedIndex({ env, api, store, dryRun });

  // 2) Audit channels for inactivity & active threads for duplicates (read-only, zero deletions)
  const [chRes, thRes] = await Promise.all([
    api("GET", `/guilds/${guildId}/channels`),
    api("GET", `/guilds/${guildId}/threads/active`),
  ]);

  const channels = chRes?.ok && Array.isArray(chRes.data) ? chRes.data : [];
  const activeThreads = thRes?.ok && Array.isArray(thRes.data?.threads) ? thRes.data.threads : [];

  const utility = auditChannelUtility(channels);
  const duplicateThreads = detectDuplicateThreads(activeThreads);

  const inactiveNames = utility.reviewCandidates.map((c) => c.name);
  const dupLines = duplicateThreads.map((d) => `• <#${d.parentId}>: "${d.title}" (${d.count} hilos)`);

  const reportContent = [
    `Revisión periódica de salud y orden del servidor (${new Date(nowMs).toISOString()})`,
    `• Índice fijado en <#${indexResult.channelId}>: ${indexResult.action}${indexResult.messageId ? ` (ID ${indexResult.messageId})` : ""}`,
    `• Canales de texto/foro (${utility.totalTextAndForum}): ${utility.active.length} activos · ${utility.quietEssential.length} estructurales · ${inactiveNames.length} sin actividad reciente`,
    inactiveNames.length ? `  Candidatos a revisar (sin borrar nada): ${inactiveNames.join(", ")}` : "  Todos los canales no estructurales muestran actividad reciente.",
    `• Hilos activos revisados (${activeThreads.length}): ${duplicateThreads.length} duplicados detectados`,
    ...(dupLines.length ? dupLines.slice(0, 5) : []),
    "• Política: 100% no destructiva (0 mensajes ni canales borrados) · Persistencia JSON en Durable Object (0 D1).",
  ].join("\n");

  let botLogStatus = 0;
  let botLogMessageId = null;
  if (!dryRun && botLogId) {
    const logRes = await api("POST", `/channels/${botLogId}/messages`, {
      content: toMarkdownLog(reportContent, { at: nowMs }),
      flags: 4,
      allowed_mentions: { parse: [] },
    });
    botLogStatus = logRes?.status || 0;
    botLogMessageId = logRes?.data?.id || null;
    if (store) {
      await store.put("server_health_last_run_ms", nowMs);
      await store.put("server_health_last_report", {
        at: new Date(nowMs).toISOString(),
        inactiveCount: inactiveNames.length,
        duplicateThreadsCount: duplicateThreads.length,
        indexAction: indexResult.action,
      });
    }
  }

  return {
    ok: true,
    skipped: false,
    dryRun,
    index: indexResult,
    channelsAudited: utility.totalTextAndForum,
    inactiveChannels: inactiveNames,
    activeThreadsAudited: activeThreads.length,
    duplicateThreads,
    botLogStatus,
    botLogMessageId,
  };
}
