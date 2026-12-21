/**
 * Muntrume Motorsport · Idempotent Discord Channels & Forums Sync Script.
 *
 * Defaults to --dry-run (zero API writes).
 * Use --apply with --token-stdin or DISCORD_BOT_TOKEN in env to create missing channels/forums.
 *
 * Usage (PowerShell 5.1):
 *   node scripts/discord-channels-sync.mjs --dry-run
 *   node scripts/discord-channels-sync.mjs --token-stdin --apply
 */
import path from "node:path";
import { readGuildIdFromConfig } from "./discord-emojis-sync.mjs";

// Discord channel types: 0 = GUILD_TEXT, 15 = GUILD_FORUM
export const MUNTRUME_CHANNELS = Object.freeze([
  { name: "setups", type: 15, topic: "Setups .sto y packs de Garage 61 por coche y circuito." },
  { name: "telemetria", type: 15, topic: "Análisis de telemetría, vueltas, deltas y hotlaps." },
  { name: "resultados-incidencias", type: 0, topic: "Resumen de carreras, resultados y protestas." },
  { name: "soporte-pc", type: 15, topic: "Soporte técnico, volantes, FFB, FOV, VR y PC." },
  { name: "archivo-general", type: 0, topic: "Mensajes útiles rescatados de #general." },
  { name: "staff-logs", type: 0, topic: "Logs discretos de automoderación y acciones de staff." },
]);

/**
 * Pure idempotent planner: returns which channels/forums would be created vs skipped.
 */
export function planChannelSync(existingChannels = [], desired = MUNTRUME_CHANNELS) {
  const existingNames = new Set(
    existingChannels
      .filter((c) => c && typeof c.name === "string")
      .map((c) => c.name.trim().toLowerCase()),
  );
  const toCreate = [];
  const skipped = [];
  for (const ch of desired) {
    if (existingNames.has(ch.name.toLowerCase())) {
      skipped.push(ch.name);
    } else {
      toCreate.push(ch);
    }
  }
  return { toCreate, skipped };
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

export async function syncGuildChannels({
  guildId = process.env.DISCORD_GUILD_ID || readGuildIdFromConfig(),
  token = process.env.DISCORD_BOT_TOKEN || "",
  dryRun = true,
  fetchImpl = globalThis.fetch,
  desired = MUNTRUME_CHANNELS,
} = {}) {
  if (!guildId || !token) {
    return {
      dryRun: true,
      note: "Missing DISCORD_GUILD_ID or DISCORD_BOT_TOKEN; showing full channel plan.",
      ...planChannelSync([], desired),
      created: [],
    };
  }

  const listRes = await fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
    method: "GET",
    headers: { Authorization: `Bot ${token}` },
  });
  if (!listRes.ok) {
    throw new Error(`Failed to list guild channels: HTTP ${listRes.status}`);
  }
  const existing = await listRes.json();
  const plan = planChannelSync(Array.isArray(existing) ? existing : [], desired);

  if (dryRun) {
    return { dryRun: true, ...plan, created: [] };
  }

  const created = [];
  for (const ch of plan.toCreate) {
    const res = await fetchImpl(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: ch.name,
        type: ch.type,
        topic: ch.topic,
      }),
    });
    created.push({
      name: ch.name,
      type: ch.type,
      status: res.ok ? "created" : `http_${res.status}`,
    });
  }

  return { dryRun: false, ...plan, created };
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isCli) {
  const apply = process.argv.includes("--apply");
  const tokenFromStdin = process.argv.includes("--token-stdin");
  const guildId = process.env.DISCORD_GUILD_ID || readGuildIdFromConfig();

  Promise.resolve(tokenFromStdin ? readTokenFromStdin() : (process.env.DISCORD_BOT_TOKEN || ""))
    .then((token) => syncGuildChannels({ guildId, token, dryRun: !apply }))
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err) => {
      console.error(err?.message || err);
      process.exitCode = 1;
    });
}
