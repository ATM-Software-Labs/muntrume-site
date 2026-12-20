/**
 * Muntrume Motorsport · Idempotent Discord Simracing Emoji Sync Script.
 *
 * Defaults to --dry-run (zero API writes).
 * Use --apply with DISCORD_BOT_TOKEN and DISCORD_GUILD_ID in env to upload missing emojis.
 *
 * Usage (PowerShell 5.1):
 *   node scripts/discord-emojis-sync.mjs --dry-run
 *   node scripts/discord-emojis-sync.mjs --apply
 */
import fs from "node:fs";
import path from "node:path";

export const SIMRACING_EMOJI_PACK = Object.freeze([
  { name: "mmt_gt3", label: "GT3", color: "#e11d48", description: "GT3 class badge" },
  { name: "mmt_p1", label: "P1", color: "#facc15", description: "1st place finish" },
  { name: "mmt_p2", label: "P2", color: "#cbd5e1", description: "2nd place finish" },
  { name: "mmt_p3", label: "P3", color: "#d97706", description: "3rd place finish" },
  { name: "mmt_dnf", label: "DNF", color: "#ef4444", description: "Did not finish" },
  { name: "mmt_box", label: "BOX", color: "#f97316", description: "Pit stop call" },
  { name: "mmt_fuel", label: "FUEL", color: "#22c55e", description: "Fuel strategy" },
  { name: "mmt_setup", label: "STO", color: "#38bdf8", description: "Car setup (.sto)" },
  { name: "mmt_telemetry", label: "TEL", color: "#818cf8", description: "Telemetry / laps" },
  { name: "mmt_wet", label: "WET", color: "#0ea5e9", description: "Wet track / rain" },
  { name: "mmt_flag_checkered", label: "FIN", color: "#f8fafc", description: "Checkered flag" },
  { name: "mmt_warning", label: "WRN", color: "#eab308", description: "Track / automod warning" },
]);

const DEFAULT_ASSETS_DIR = path.join(process.cwd(), "public", "assets", "discord-emojis");
const DEFAULT_WRANGLER_CONFIG = path.join(process.cwd(), "workers", "muntru-bot", "muntru-bot.wrangler.jsonc");

/**
 * Reads DISCORD_GUILD_ID from muntru-bot.wrangler.jsonc as a non-secret fallback.
 */
export function readGuildIdFromConfig(configPath = DEFAULT_WRANGLER_CONFIG) {
  try {
    if (!fs.existsSync(configPath)) return "";
    const raw = fs.readFileSync(configPath, "utf8");
    const match = raw.match(/"DISCORD_GUILD_ID"\s*:\s*"(\d+)"/);
    return match ? match[1] : "";
  } catch {
    return "";
  }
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

/**
 * Pure idempotent planner: returns which emojis would be created vs skipped.
 */
export function planEmojiSync(existingNames = [], pack = SIMRACING_EMOJI_PACK) {
  const existing = new Set(existingNames.map((n) => String(n || "").trim().toLowerCase()));
  const toCreate = [];
  const skipped = [];
  for (const item of pack) {
    if (existing.has(item.name.toLowerCase())) {
      skipped.push(item.name);
    } else {
      toCreate.push(item);
    }
  }
  return { toCreate, skipped };
}

/**
 * Uploads missing emojis from local 128x128 PNGs in assetsDir if present.
 */
export async function syncGuildEmojis({
  guildId = process.env.DISCORD_GUILD_ID || "",
  token = process.env.DISCORD_BOT_TOKEN || "",
  dryRun = true,
  assetsDir = DEFAULT_ASSETS_DIR,
  fetchImpl = globalThis.fetch,
  pack = SIMRACING_EMOJI_PACK,
} = {}) {
  if (!guildId || !token) {
    const plan = planEmojiSync([], pack);
    return {
      dryRun: true,
      note: "Missing DISCORD_GUILD_ID or DISCORD_BOT_TOKEN; showing full pack plan.",
      ...plan,
      uploaded: [],
    };
  }

  const listRes = await fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/emojis`, {
    method: "GET",
    headers: { Authorization: `Bot ${token}` },
  });
  if (!listRes.ok) {
    throw new Error(`Failed to list guild emojis: HTTP ${listRes.status}`);
  }
  const existing = await listRes.json();
  const plan = planEmojiSync(
    Array.isArray(existing) ? existing.map((e) => e.name) : [],
    pack,
  );

  if (dryRun) {
    return { dryRun: true, ...plan, uploaded: [] };
  }

  const uploaded = [];
  for (const item of plan.toCreate) {
    const pngPath = path.join(assetsDir, `${item.name}.png`);
    if (!fs.existsSync(pngPath)) {
      uploaded.push({ name: item.name, status: "missing_png", path: pngPath });
      continue;
    }
    const buf = fs.readFileSync(pngPath);
    if (buf.length >= 256 * 1024) {
      uploaded.push({ name: item.name, status: "too_large", bytes: buf.length });
      continue;
    }
    const dataUri = `data:image/png;base64,${buf.toString("base64")}`;
    const createRes = await fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/emojis`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: item.name, image: dataUri }),
    });
    uploaded.push({
      name: item.name,
      status: createRes.ok ? "created" : `http_${createRes.status}`,
    });
  }

  return { dryRun: false, ...plan, uploaded };
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isCli) {
  const apply = process.argv.includes("--apply");
  const tokenFromStdin = process.argv.includes("--token-stdin");
  const guildId = process.env.DISCORD_GUILD_ID || readGuildIdFromConfig();

  Promise.resolve(tokenFromStdin ? readTokenFromStdin() : (process.env.DISCORD_BOT_TOKEN || ""))
    .then((token) => syncGuildEmojis({ guildId, token, dryRun: !apply }))
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err) => {
      console.error(err?.message || err);
      process.exitCode = 1;
    });
}
