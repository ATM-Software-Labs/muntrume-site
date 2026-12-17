/**
 * Muntrume Motorsport · Non-destructive Archive & Channel Organizer (0 D1 reads).
 *
 * - Reads historical messages from archive channels (#archive-general, #archive-strategies) without
 *   ever deleting or editing original messages.
 * - Splits long content into clean structured embeds (<= 3800 chars/embed, zero truncation) with
 *   DO-storage deduplication (archive_organized_ids) and logs progress to #bot-log.
 * - Audits server channels against the coherent Muntrume Motorsport structure (road-only 2027 S1).
 */
import { stripLeadingEmoji, suppressLinkPreviews } from "../../discord-bot/inactivity-watcher.mjs";
import { toMarkdownLog } from "./log-format.mjs";

const MAX_EMBED_DESC = 3800;

export const CANONICAL_CHANNEL_ORDER = [
  { group: "INFO", channels: ["welcome", "rules", "roles", "announcements-and-news"] },
  { group: "COMMUNITY", channels: ["general", "off-topic", "clips-and-streams", "designs-and-liveries", "free-games"] },
  { group: "RACING", channels: ["races", "setups", "laps", "race-forum", "help"] },
  { group: "VOICE", channels: ["Paddock Lounge", "Training Room", "Race Room", "Pit Wall 1", "Pit Wall 2", "Pit Lane AFK"] },
  { group: "ARCHIVE", channels: ["archive-general", "archive-strategies"] },
];

/** Splits text cleanly on paragraph/line boundaries so no content is ever truncated. */
export function chunkForEmbeds(text, maxLen = MAX_EMBED_DESC) {
  const clean = stripLeadingEmoji(suppressLinkPreviews(String(text || "").trim()));
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const chunks = [];
  let rest = clean;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf("\n\n", maxLen);
    if (cut < maxLen * 0.4) cut = rest.lastIndexOf("\n", maxLen);
    if (cut < maxLen * 0.4) cut = rest.lastIndexOf(" ", maxLen);
    if (cut <= 0) cut = maxLen;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

/** Builds clean structured embeds for a batch of archived messages without truncating or duplicating. */
export function buildArchiveEmbeds({ channelName, messages = [], guildId = "" }) {
  const sorted = [...messages]
    .filter((m) => m && m.id && (String(m.content || "").trim() || (m.attachments && m.attachments.length)))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  const embeds = [];
  for (const m of sorted) {
    const author = m.author?.global_name || m.author?.username || "Piloto";
    const date = m.timestamp ? String(m.timestamp).slice(0, 10) : "";
    const jump = guildId && m.channel_id ? `<https://discord.com/channels/${guildId}/${m.channel_id}/${m.id}>` : "";
    const attach = (m.attachments || []).map((a) => `<${a.url}>`).join(" ");
    const fullBody = [String(m.content || "").trim(), attach, jump ? `Original: ${jump}` : ""].filter(Boolean).join("\n");
    const parts = chunkForEmbeds(fullBody);
    parts.forEach((part, idx) => {
      embeds.push({
        title: parts.length > 1
          ? `${channelName} · ${author} (${idx + 1}/${parts.length})`
          : `${channelName} · ${author}`,
        description: part,
        color: 0x00e5a0,
        footer: { text: [date, "Muntrume Archive · 0 D1"].filter(Boolean).join(" · ") },
      });
    });
  }
  return embeds;
}

const DISCORD_EPOCH = 1420070400000n;
function snowflakeMs(id) {
  try { return id ? Number((BigInt(id) >> 22n) + DISCORD_EPOCH) : 0; } catch { return 0; }
}

/** Classifies text/forum channels by real usage without ever deleting any channel. */
export function auditChannelUtility(guildChannels = []) {
  const now = Date.now();
  const textChs = guildChannels.filter((c) => c && (c.type === 0 || c.type === 5 || c.type === 15));
  const active = [];
  const quietEssential = [];
  const reviewCandidates = [];
  const essentialRe = /welcome|rules|roles|announcements|app-updates|guides|general|setups|races|laps|race-forum|help|bot-log|commands|designs|clips|archive/i;

  for (const c of textChs) {
    const lastMs = snowflakeMs(c.last_message_id);
    const daysSilent = lastMs ? Math.floor((now - lastMs) / 86400000) : 999;
    const name = String(c.name || "");
    if (daysSilent <= 14) active.push({ id: c.id, name, daysSilent });
    else if (essentialRe.test(name)) quietEssential.push({ id: c.id, name, daysSilent });
    else reviewCandidates.push({ id: c.id, name, daysSilent });
  }
  return { totalTextAndForum: textChs.length, active, quietEssential, reviewCandidates };
}

/**
 * Runs a non-destructive archive & channel organization pass (dry-run by default).
 * Never deletes or edits original messages; logs progress to #bot-log.
 */
export async function runArchiveOrganizer({
  env = {},
  api,
  store,
  scope = "all",
  dryRun = true,
  limitPerChannel = 25,
} = {}) {
  const guildId = String(env.DISCORD_GUILD_ID || "1188239582865661992");
  const botLogId = String(env.AUTOSORT?.targets?.log || "1581462727489232987");
  const seenList = (await store?.get?.("archive_organized_ids")) || [];
  const seen = new Set(Array.isArray(seenList) ? seenList : []);

  const report = {
    ok: true,
    dryRun: Boolean(dryRun),
    scope,
    d1Reads: 0,
    channelsAudited: 0,
    archiveChannelsFound: [],
    embedsPrepared: 0,
    embedsPosted: 0,
    skippedAlreadyOrganized: 0,
    channelAuditNotes: [],
  };

  const chRes = await api("GET", `/guilds/${guildId}/channels`);
  const guildChannels = chRes && chRes.ok && Array.isArray(chRes.data) ? chRes.data : [];
  report.channelsAudited = guildChannels.length;

  // 1) Coherent channel audit (read-only unless explicitly requested; never deletes channels)
  if (scope === "all" || scope === "channels") {
    const existingNames = new Set(guildChannels.map((c) => String(c.name || "").toLowerCase()));
    for (const grp of CANONICAL_CHANNEL_ORDER) {
      const present = grp.channels.filter((n) => [...existingNames].some((e) => e.includes(n.toLowerCase())));
      report.channelAuditNotes.push(`${grp.group}: ${present.length}/${grp.channels.length} presentes`);
    }
  }

  // 2) Archive channels review (#archive-general, #archive-strategies)
  if (scope === "all" || scope === "archive") {
    const archiveChs = guildChannels.filter((c) => /archive[-_]?(general|strategies)/i.test(String(c.name || "")));
    report.archiveChannelsFound = archiveChs.map((c) => ({ id: c.id, name: c.name }));

    for (const ch of archiveChs) {
      const msgRes = await api("GET", `/channels/${ch.id}/messages?limit=${Math.min(50, Math.max(5, Number(limitPerChannel) || 25))}`);
      const rawMsgs = msgRes && msgRes.ok && Array.isArray(msgRes.data) ? msgRes.data : [];
      const humanMsgs = rawMsgs.filter((m) => m && !m.author?.bot && !seen.has(m.id));
      report.skippedAlreadyOrganized += rawMsgs.filter((m) => m && seen.has(m.id)).length;

      const embeds = buildArchiveEmbeds({ channelName: ch.name, messages: humanMsgs, guildId });
      report.embedsPrepared += embeds.length;

      if (!dryRun && embeds.length) {
        // Post in batches of up to 5 embeds per message (Discord allows up to 10; 5 keeps total size safe)
        for (let i = 0; i < embeds.length; i += 5) {
          const batch = embeds.slice(i, i + 5);
          const post = await api("POST", `/channels/${ch.id}/messages`, {
            embeds: batch,
            allowed_mentions: { parse: [] },
          });
          if (post && post.ok) report.embedsPosted += batch.length;
        }
        for (const m of humanMsgs) seen.add(m.id);
      }
    }

    if (!dryRun && store?.put) {
      await store.put("archive_organized_ids", [...seen].slice(-2000));
    }
  }

  // 3) Log progress to #bot-log
  if (!dryRun && botLogId) {
    const logText = [
      `Revisión de archivo y canales (${scope}) completada:`,
      `• Canales auditados: ${report.channelsAudited} · Archivo encontrados: ${report.archiveChannelsFound.length}`,
      `• Embeds estructurados publicados: ${report.embedsPosted}/${report.embedsPrepared} (omitidos por duplicado: ${report.skippedAlreadyOrganized})`,
      ...report.channelAuditNotes.map((n) => `• ${n}`),
    ].join("\n");
    await api("POST", `/channels/${botLogId}/messages`, {
      content: toMarkdownLog(stripLeadingEmoji(logText)),
      flags: 4,
      allowed_mentions: { parse: [] },
    });
  }

  return report;
}
