#!/usr/bin/env node
/**
 * Registers guild commands by upsert (GET + POST new + PATCH existing). Does not bulk-replace,
 * so commands registered by a parallel change are left in place.
 *   DISCORD_BOT_TOKEN=... DISCORD_APPLICATION_ID=... DISCORD_GUILD_ID=... node workers/muntru-bot/register.mjs [--print]
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { AUTOSORT_COMMANDS, buildDeduplicatedCommandSets } from "./commands.mjs";
import { upsertCommands } from "./command-sync.mjs";

export { commandBody, commandsUnchanged, discordJson, retryDelayMs, upsertCommands } from "./command-sync.mjs";

function loadEnvFallback() {
  const out = { ...process.env };
  for (const rel of [".dev.vars", ".env", "discord-bot/.env", "workers/muntru-bot/.dev.vars"]) {
    const p = path.resolve(rel);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*(DISCORD_BOT_TOKEN|DISCORD_APPLICATION_ID|DISCORD_GUILD_ID)\s*=\s*(.+?)\s*$/);
      if (m && !out[m[1]]) out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
  return out;
}

export async function main() {
  const { guildPayload: all, globalPayload: globalCommands } = buildDeduplicatedCommandSets(ALL_COMMANDS, AUTOSORT_COMMANDS);

  if (process.argv.includes("--print")) {
    console.log(JSON.stringify(all, null, 2));
    process.exit(0);
  }
  const env = loadEnvFallback();
  const { DISCORD_BOT_TOKEN: token, DISCORD_APPLICATION_ID: app = "1581452035994292278", DISCORD_GUILD_ID: guild = "1188239582865661992" } = env;
  const deps = { token, prune: process.argv.includes("--prune") };

  if (process.argv.includes("--global") || process.argv.includes("--all")) {
    if (!token || !app) {
      console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID");
      process.exit(0);
    }
    const globalResult = await upsertCommands("global (DM+server)", "https://discord.com/api/v10/applications/" + app + "/commands", globalCommands, deps);
    if (!globalResult.ok) process.exitCode = 1;
    if (!process.argv.includes("--all")) process.exit();
  }
  if (!token || !app || !guild) {
    console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID");
    process.exit(0);
  }
  const guildResult = await upsertCommands("guild " + guild, "https://discord.com/api/v10/applications/" + app + "/guilds/" + guild + "/commands", all, deps);
  if (!guildResult.ok) process.exitCode = 1;
}

const isDirect = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirect) {
  await main();
}
