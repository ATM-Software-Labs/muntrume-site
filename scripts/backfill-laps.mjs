/**
 * Muntrume Motorsport · Idempotent #laps Paginated History Backfill.
 *
 * Defaults to --dry-run (zero API writes, zero file writes).
 * Preserves driver/alias from embed author, fields, mentions, or message author.
 *
 * Usage (PowerShell 5.1):
 *   node scripts/backfill-laps.mjs --dry-run
 *   node scripts/backfill-laps.mjs --token-stdin --apply
 */
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_LAPS_CHANNEL_ID = "1302272941643272243";
export const DEFAULT_OUTPUT_PATH = path.join(process.cwd(), "public", "data", "laps-history.json");

/**
 * Extracts driver name/alias from a Discord message before marking it unknown.
 */
export function extractDriverFromMessage(msg = {}) {
  const embeds = Array.isArray(msg.embeds) ? msg.embeds : [];
  for (const emb of embeds) {
    if (emb?.author?.name && String(emb.author.name).trim()) {
      return String(emb.author.name).trim();
    }
    const fields = Array.isArray(emb?.fields) ? emb.fields : [];
    for (const f of fields) {
      if (/^(driver|piloto)$/i.test(String(f?.name || "").trim()) && String(f?.value || "").trim()) {
        return String(f.value).trim();
      }
    }
  }
  const content = String(msg.content || "");
  const m = content.match(/(?:driver|piloto)\s*[:\-]\s*([^\n,|]+)/i);
  if (m && m[1].trim()) return m[1].trim();
  if (Array.isArray(msg.mentions) && msg.mentions[0]?.username) {
    return String(msg.mentions[0].username).trim();
  }
  if (msg.author?.global_name) return String(msg.author.global_name).trim();
  if (msg.author?.username) return String(msg.author.username).trim();
  return "unknown";
}

/**
 * Groups parsed lap messages by track + car while preserving driver attribution.
 */
export function aggregateLapsHistory(messages = []) {
  const seen = new Set();
  const records = [];
  let unknownDrivers = 0;

  for (const msg of messages) {
    if (!msg || !msg.id || seen.has(msg.id)) continue;
    seen.add(msg.id);
    const driver = extractDriverFromMessage(msg);
    if (driver === "unknown") unknownDrivers++;
    records.push({
      id: String(msg.id),
      timestamp: msg.timestamp || null,
      driver,
      preview: String(msg.content || msg.embeds?.[0]?.title || "").slice(0, 140),
    });
  }

  return {
    totalRecords: records.length,
    unknownDrivers,
    attributedDrivers: records.length - unknownDrivers,
    lastMessageId: records[0]?.id || null,
    records,
  };
}

/**
 * Exports deduplicated lap records as JSONL (one JSON object per line, zero secrets).
 */
export function formatLapsJsonl(records = []) {
  return records.map((r) => JSON.stringify(r)).join("\n") + (records.length ? "\n" : "");
}

/**
 * Paginates backwards through a Discord channel using the `before` cursor.
 */
export async function fetchAllChannelMessages({
  channelId = DEFAULT_LAPS_CHANNEL_ID,
  token = "",
  maxPages = 10,
  pageSize = 100,
  fetchImpl = globalThis.fetch,
  sleepImpl = (ms) => new Promise((r) => setTimeout(r, ms)),
  telemetry = null,
} = {}) {
  const all = [];
  let before = "";
  let pagesRead = 0;
  let rateLimitHits = 0;

  for (let page = 0; page < maxPages; page++) {
    const qs = new URLSearchParams({ limit: String(pageSize) });
    if (before) qs.set("before", before);
    let res = await fetchImpl(
      `https://discord.com/api/v10/channels/${channelId}/messages?${qs.toString()}`,
      { headers: { Authorization: `Bot ${token}` } },
    );
    if (res.status === 429) {
      rateLimitHits++;
      const retryAfterSec = Number(res.headers?.get?.("retry-after")) || 1;
      await sleepImpl(Math.min(10_000, Math.max(50, retryAfterSec * 1000)));
      res = await fetchImpl(
        `https://discord.com/api/v10/channels/${channelId}/messages?${qs.toString()}`,
        { headers: { Authorization: `Bot ${token}` } },
      );
    }
    if (!res.ok) throw new Error(`Failed to fetch #laps page ${page + 1}: HTTP ${res.status}`);
    pagesRead++;
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    before = batch[batch.length - 1].id;
    if (batch.length < pageSize) break;
  }

  if (telemetry && typeof telemetry === "object") {
    telemetry.pagesRead = pagesRead;
    telemetry.rateLimitHits = rateLimitHits;
  }
  return all;
}

function readTokenFromStdin() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data.trim()));
    process.stdin.on("error", () => resolve(""));
  });
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isCli) {
  const apply = process.argv.includes("--apply");
  const tokenFromStdin = process.argv.includes("--token-stdin");
  Promise.resolve(tokenFromStdin ? readTokenFromStdin() : (process.env.DISCORD_BOT_TOKEN || ""))
    .then(async (token) => {
      if (!token) {
        console.log(JSON.stringify({
          dryRun: true,
          channelId: DEFAULT_LAPS_CHANNEL_ID,
          note: "Missing DISCORD_BOT_TOKEN; pass --token-stdin or env var.",
        }, null, 2));
        return;
      }
      const messages = await fetchAllChannelMessages({ token });
      const summary = aggregateLapsHistory(messages);
      if (apply) {
        fs.writeFileSync(DEFAULT_OUTPUT_PATH, JSON.stringify({
          updatedAt: new Date().toISOString(),
          channelId: DEFAULT_LAPS_CHANNEL_ID,
          ...summary,
        }, null, 2) + "\n", "utf8");
      }
      console.log(JSON.stringify({
        dryRun: !apply,
        totalRecords: summary.totalRecords,
        attributedDrivers: summary.attributedDrivers,
        unknownDrivers: summary.unknownDrivers,
        outputPath: apply ? DEFAULT_OUTPUT_PATH : null,
      }, null, 2));
    })
    .catch((err) => {
      console.error(err?.message || err);
      process.exitCode = 1;
    });
}
