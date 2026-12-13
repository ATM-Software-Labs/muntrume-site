#!/usr/bin/env node
/**
 * Registers ALL guild commands (/alta + assistant + /autosort + "Reenviar a…") in one bulk PUT (idempotent).
 *   DISCORD_BOT_TOKEN=... DISCORD_APPLICATION_ID=... DISCORD_GUILD_ID=... node workers/muntru-bot/register.mjs [--print]
 */
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { AUTOSORT_COMMANDS } from "./commands.mjs";

const all = [...ALL_COMMANDS, ...AUTOSORT_COMMANDS];
if (process.argv.includes("--print")) { console.log(JSON.stringify(all, null, 2)); process.exit(0); }
const { DISCORD_BOT_TOKEN: token, DISCORD_APPLICATION_ID: app, DISCORD_GUILD_ID: guild } = process.env;
if (process.argv.includes("--global")) {
  if (!token || !app) { console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID"); process.exit(0); }
  const dmCommands = ALL_COMMANDS.filter((c) => c.dm_permission === true);
  const res = await fetch("https://discord.com/api/v10/applications/" + app + "/commands", {
    method: "PUT", headers: { Authorization: "Bot " + token, "Content-Type": "application/json" }, body: JSON.stringify(dmCommands),
  });
  if (res.ok) console.log("[register] " + dmCommands.length + " global DM/server commands registered");
  else { console.log("[register] global failed: HTTP " + res.status); process.exitCode = 1; }
  process.exit();
}
if (!token || !app || !guild) { console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID"); process.exit(0); }
const res = await fetch("https://discord.com/api/v10/applications/" + app + "/guilds/" + guild + "/commands", {
  method: "PUT", headers: { Authorization: "Bot " + token, "Content-Type": "application/json" }, body: JSON.stringify(all),
});
if (res.ok) console.log("[register] " + all.length + " commands registered: " + all.map((c) => c.name).join(", "));
else { console.log("[register] failed: HTTP " + res.status); process.exitCode = 1; }
