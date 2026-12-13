#!/usr/bin/env node
/**
 * Registers ALL guild commands (/alta + assistant + /autosort + "Reenviar a…") in one bulk PUT (idempotent).
 *   DISCORD_BOT_TOKEN=... DISCORD_APPLICATION_ID=... DISCORD_GUILD_ID=... node workers/muntru-bot/register.mjs [--print]
 */
import fs from "node:fs";
import path from "node:path";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { AUTOSORT_COMMANDS } from "./commands.mjs";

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

const all = [...ALL_COMMANDS, ...AUTOSORT_COMMANDS];
const globalCommands = ALL_COMMANDS
  .filter((c) => c.dm_permission === true || (Array.isArray(c.contexts) && c.contexts.includes(1)))
  .map(({ dm_permission: _drop, ...rest }) => ({
    ...rest,
    integration_types: [0, 1],
    contexts: [0, 1, 2],
  }));

if (process.argv.includes("--print")) { console.log(JSON.stringify(all, null, 2)); process.exit(0); }
const env = loadEnvFallback();
const { DISCORD_BOT_TOKEN: token, DISCORD_APPLICATION_ID: app = "1581452035994292278", DISCORD_GUILD_ID: guild = "1188239582865661992" } = env;

async function putCommands(label, url, payload) {
  const res = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    console.log("[register] " + label + ": " + payload.length + " commands registered (" + payload.map((c) => c.name).join(", ") + ")");
    return true;
  }
  let detail = "";
  try { detail = " " + JSON.stringify(await res.json()).slice(0, 300); } catch {}
  console.log("[register] " + label + " failed: HTTP " + res.status + detail);
  process.exitCode = 1;
  return false;
}

if (process.argv.includes("--global") || process.argv.includes("--all")) {
  if (!token || !app) { console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID"); process.exit(0); }
  await putCommands("global (DM+server)", "https://discord.com/api/v10/applications/" + app + "/commands", globalCommands);
  if (!process.argv.includes("--all")) process.exit();
}
if (!token || !app || !guild) { console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID"); process.exit(0); }
await putCommands("guild " + guild, "https://discord.com/api/v10/applications/" + app + "/guilds/" + guild + "/commands", all);
