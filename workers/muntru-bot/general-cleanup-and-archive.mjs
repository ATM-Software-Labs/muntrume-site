/**
 * Muntru Bot · `#general` Bot-Only Cleanup, Historical Era Archive & Abandoned Channel Audit (0 D1 reads).
 *
 * Non-destructive guarantees:
 * - In `#general`, ONLY deletes messages authored by Muntru Bot itself (never human messages, never other bots).
 * - Preserves pinned messages (`!m.pinned`) by default so pinned index & role selector stay intact.
 * - Uses Discord `bulk-delete` for bot messages < 14 days old and rate-limited individual DELETE for older ones.
 * - Era archive copies/indexes useful human messages by era into `#archive-general` / `#archive-strategies`
 *   with direct `jumpUrl` links while keeping ALL original messages intact in their source channels.
 * - Deduplicates archived message IDs in Durable Object JSON storage (`era_archive_indexed_ids`, 0 D1 reads).
 * - Reports abandoned/empty channels strictly to `#bot-log` before deleting any channel.
 */
import { auditChannelUtility } from "./archive-organizer.mjs";
import { CHANNEL_ROUTES } from "./channel-policy.mjs";
import { toMarkdownLog } from "./log-format.mjs";

const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000 - 60_000; // safe margin under 14 days
const ENDURANCE_RE = /\b(24h|12h|6h|endurance|nec|le\s*mans|daytona|spa\s*24|stint|estrateg|pit\s*stop|combustible|fuel)\b/i;

export const ERA_LABELS = Object.freeze({
  pre_2026: "Etapas anteriores (Pre-2026)",
  s1_s3_2026: "2026 Seasons 1–3",
  s4_2026: "2026 Season 4",
  s1_2027: "2027 Season 1",
  endurance_special: "Eventos Especiales / Endurance",
});

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Classifies a message into its historical era based on timestamp and content.
 */
export function classifyEra(timestampIso, content = "") {
  const txt = String(content || "");
  if (ENDURANCE_RE.test(txt)) return "endurance_special";
  if (/\b(2027\s*s1|2027\s*season\s*1|27s1)\b/i.test(txt)) return "s1_2027";

  const ms = Date.parse(String(timestampIso || ""));
  if (!Number.isFinite(ms)) return "s1_2027";
  if (ms < Date.parse("2026-01-01T00:00:00Z")) return "pre_2026";
  if (ms < Date.parse("2026-09-15T00:00:00Z")) return "s1_s3_2026";
  if (ms < Date.parse("2026-12-15T00:00:00Z")) return "s4_2026";
  return "s1_2027";
}

/**
 * Cleans ONLY Muntru Bot's own messages in `#general` (never touches human messages or other bots).
 */
export async function cleanupBotMessagesInGeneral({
  env = {},
  api,
  botUserId,
  dryRun = false,
  keepPinned = true,
  maxPages = 5,
  now = new Date(),
}) {
  const generalId = String(env.GENERAL_CHANNEL_ID || CHANNEL_ROUTES.general);
  const selfId = String(botUserId || env.DISCORD_APPLICATION_ID || "").trim();
  if (!selfId) return { ok: false, reason: "missing_bot_user_id", deletedCount: 0 };

  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const botMsgs = [];
  let scannedTotal = 0;
  let before = null;

  for (let page = 0; page < maxPages; page++) {
    const qs = before ? `?limit=100&before=${before}` : "?limit=100";
    const res = await api("GET", `/channels/${generalId}/messages${qs}`);
    if (!res?.ok || !Array.isArray(res.data) || res.data.length === 0) break;
    scannedTotal += res.data.length;
    for (const m of res.data) {
      if (String(m?.author?.id || "") !== selfId) continue;
      if (keepPinned && m.pinned) continue;
      botMsgs.push({
        id: String(m.id),
        timestampMs: Date.parse(String(m.timestamp || "")) || nowMs,
      });
    }
    if (res.data.length < 100) break;
    before = String(res.data[res.data.length - 1].id);
  }

  const recent = botMsgs.filter((m) => (nowMs - m.timestampMs) < FOURTEEN_DAYS_MS);
  const older = botMsgs.filter((m) => (nowMs - m.timestampMs) >= FOURTEEN_DAYS_MS);

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      generalId,
      scannedTotal,
      foundBotMessages: botMsgs.length,
      recentCount: recent.length,
      olderCount: older.length,
      deletedCount: 0,
    };
  }

  let deletedCount = 0;
  let bulkCalls = 0;
  let singleCalls = 0;

  // Bulk delete recent (< 14 days) in chunks of up to 100
  for (let i = 0; i < recent.length; i += 100) {
    const chunk = recent.slice(i, i + 100).map((m) => m.id);
    if (chunk.length >= 2) {
      const r = await api("POST", `/channels/${generalId}/messages/bulk-delete`, { messages: chunk });
      bulkCalls++;
      if (r?.ok) deletedCount += chunk.length;
    } else if (chunk.length === 1) {
      const r = await api("DELETE", `/channels/${generalId}/messages/${chunk[0]}`);
      singleCalls++;
      if (r?.ok) deletedCount += 1;
    }
  }

  // Individual delete with safe pause for messages >= 14 days
  for (const m of older) {
    const r = await api("DELETE", `/channels/${generalId}/messages/${m.id}`);
    singleCalls++;
    if (r?.ok) deletedCount += 1;
    await sleep(350);
  }

  return {
    ok: true,
    dryRun: false,
    generalId,
    scannedTotal,
    foundBotMessages: botMsgs.length,
    deletedCount,
    bulkCalls,
    singleCalls,
  };
}

/**
 * Indexes useful human messages by historical era into `#archive-general` and `#archive-strategies`
 * with direct `jumpUrl` links, keeping ALL original messages untouched (0 D1 reads).
 */
export async function runEraArchiveIndex({ env = {}, api, store, botUserId, dryRun = false }) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const generalId = String(env.GENERAL_CHANNEL_ID || CHANNEL_ROUTES.general);
  const seriesId = String(env.WEEKLY_BRIEFING_CHANNEL_ID || CHANNEL_ROUTES.series);

  const chRes = await api("GET", `/guilds/${guildId}/channels`);
  const channels = chRes?.ok && Array.isArray(chRes.data) ? chRes.data : [];

  const archiveGeneralCh = channels.find((c) => /archive-general/i.test(String(c.name || "")));
  const archiveStrategiesCh = channels.find((c) => /archive-strategies/i.test(String(c.name || "")));

  const prevIds = store ? (await store.get("era_archive_indexed_ids")) : [];
  const indexedSet = new Set(Array.isArray(prevIds) ? prevIds : []);

  const sources = [
    { id: generalId, label: "general" },
    { id: seriesId, label: "series-endurance" },
  ];

  const byEra = {
    pre_2026: [],
    s1_s3_2026: [],
    s4_2026: [],
    s1_2027: [],
    endurance_special: [],
  };

  for (const src of sources) {
    const mRes = await api("GET", `/channels/${src.id}/messages?limit=50`);
    if (!mRes?.ok || !Array.isArray(mRes.data)) continue;
    for (const m of mRes.data) {
      if (!m || !m.id || m.author?.bot || String(m.author?.id || "") === String(botUserId || "")) continue;
      if (indexedSet.has(String(m.id))) continue;
      const clean = String(m.content || "").replace(/\s+/g, " ").trim();
      if (clean.length < 18) continue; // skip 1-word noise like "ok" or "hola"
      const era = classifyEra(m.timestamp, clean);
      byEra[era].push({
        id: String(m.id),
        channelId: src.id,
        author: String(m.author?.global_name || m.author?.username || "Piloto"),
        date: String(m.timestamp || "").slice(0, 10),
        excerpt: clean.slice(0, 120),
        jumpUrl: `https://discord.com/channels/${guildId}/${src.id}/${m.id}`,
      });
    }
  }

  const erasIndexed = [];
  let embedsPosted = 0;

  for (const [eraKey, entries] of Object.entries(byEra)) {
    if (!entries.length) continue;
    const targetCh = eraKey === "endurance_special"
      ? (archiveStrategiesCh || archiveGeneralCh)
      : (archiveGeneralCh || archiveStrategiesCh);
    if (!targetCh) continue;

    const slice = entries.slice(0, 10);
    const lines = slice.map((e) => `• **${e.date}** (${e.author}): ${e.excerpt} — [Ver original](${e.jumpUrl})`);
    const embed = {
      title: `Índice histórico · ${ERA_LABELS[eraKey]}`,
      description: lines.join("\n").slice(0, 3900),
      color: eraKey === "endurance_special" ? 0xF59E0B : 0x6366F1,
      footer: { text: `Muntru Bot · Archivo por épocas (${slice.length} referencias · originales intactos)` },
      timestamp: new Date().toISOString(),
    };

    if (!dryRun) {
      const postRes = await api("POST", `/channels/${targetCh.id}/messages`, {
        content: `Archivo histórico actualizado — ${ERA_LABELS[eraKey]} (mensajes originales intactos).`,
        embeds: [embed],
        flags: 4,
        allowed_mentions: { parse: [] },
      });
      if (postRes?.ok) {
        embedsPosted++;
        for (const e of slice) indexedSet.add(e.id);
      }
    }
    erasIndexed.push({ era: ERA_LABELS[eraKey], count: slice.length, targetChannel: targetCh.name });
  }

  if (store && !dryRun && embedsPosted > 0) {
    await store.put("era_archive_indexed_ids", [...indexedSet].slice(-500));
  }

  return { ok: true, dryRun, erasIndexed, embedsPosted, channels };
}

/**
 * Full maintenance pass:
 * 1) Clean Muntru Bot's own unpinned messages in `#general`
 * 2) Index historical eras into `#archive-general` & `#archive-strategies` (originals untouched)
 * 3) Audit empty/abandoned channels & report everything strictly to `#bot-log` (0 D1 reads)
 */
export async function runFullGeneralMaintenance({ env = {}, api, store, botUserId, dryRun = false }) {
  const botLogId = String(env.AUTOSORT?.targets?.log || CHANNEL_ROUTES.logs);
  const cleanup = await cleanupBotMessagesInGeneral({ env, api, botUserId, dryRun, keepPinned: true });
  const archive = await runEraArchiveIndex({ env, api, store, botUserId, dryRun });

  const utility = auditChannelUtility(archive.channels || []);
  const emptyChannels = (archive.channels || [])
    .filter((c) => (c.type === 0 || c.type === 15) && !c.last_message_id)
    .map((c) => String(c.name || c.id));
  const abandonedCandidates = utility.reviewCandidates.map((c) => c.name);

  let botLogStatus = 0;
  let botLogMessageId = null;
  if (!dryRun && botLogId) {
    const erasText = archive.erasIndexed.length
      ? archive.erasIndexed.map((e) => `${e.era} (${e.count})`).join(" · ")
      : "sin entradas nuevas pendientes de indexar";
    const report = [
      `Mantenimiento de #general, archivo por épocas y canales (${new Date().toISOString()})`,
      `• Limpieza en <#${CHANNEL_ROUTES.general}>: ${cleanup.deletedCount} mensajes propios del bot eliminados (0 mensajes humanos tocados; pines conservados)`,
      `• Archivo histórico por épocas (originales intactos, 0 D1): ${erasText} (${archive.embedsPosted} índices publicados)`,
      `• Canales vacíos (${emptyChannels.length}): ${emptyChannels.join(", ") || "ninguno"}`,
      `• Canales sin actividad reciente propuestos para archivar/fusionar (${abandonedCandidates.length}): ${abandonedCandidates.join(", ") || "ninguno"}`,
      `• Enrutado activo: setups -> <#${CHANNEL_ROUTES.setups}> · series/briefing -> <#${CHANNEL_ROUTES.series}> · noticias -> <#${CHANNEL_ROUTES.raceForum}> · logs -> <#${CHANNEL_ROUTES.logs}>`,
    ].join("\n");
    const logRes = await api("POST", `/channels/${botLogId}/messages`, {
      content: toMarkdownLog(report),
      flags: 4,
      allowed_mentions: { parse: [] },
    });
    botLogStatus = logRes?.status || 0;
    botLogMessageId = logRes?.data?.id || null;
  }

  return {
    ok: true,
    dryRun,
    d1Reads: 0,
    cleanup,
    erasIndexed: archive.erasIndexed,
    embedsPosted: archive.embedsPosted,
    emptyChannels,
    abandonedCandidates,
    botLogStatus,
    botLogMessageId,
  };
}
