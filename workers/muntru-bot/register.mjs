#!/usr/bin/env node
/**
 * Registers guild commands by upsert (GET + POST new + PATCH existing). Does not bulk-replace,
 * so commands registered by a parallel change are left in place.
 *   DISCORD_BOT_TOKEN=... DISCORD_APPLICATION_ID=... DISCORD_GUILD_ID=... node workers/muntru-bot/register.mjs [--print]
 */
import fs from "node:fs";
import path from "node:path";
import { ALL_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { AUTOSORT_COMMANDS, buildDeduplicatedCommandSets } from "./commands.mjs";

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

const { guildPayload: all, globalPayload: globalCommands } = buildDeduplicatedCommandSets(ALL_COMMANDS, AUTOSORT_COMMANDS);

if (process.argv.includes("--print")) { console.log(JSON.stringify(all, null, 2)); process.exit(0); }
const env = loadEnvFallback();
const { DISCORD_BOT_TOKEN: token, DISCORD_APPLICATION_ID: app = "1581452035994292278", DISCORD_GUILD_ID: guild = "1188239582865661992" } = env;

function commandBody(cmd) {
  const { id, application_id, guild_id, version, ...rest } = cmd || {};
  return rest;
}

async function discordJson(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = res.status === 204 ? null : await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
}

async function upsertCommands(label, url, payload) {
  const listed = await discordJson("GET", url);
  if (!listed.ok) {
    if (listed.status === 401) {
      console.log("[register] " + label + " skipped: HTTP 401 (token missing or expired)");
      return false;
    }
    console.log("[register] " + label + " list failed: HTTP " + listed.status);
    process.exitCode = 1;
    return false;
  }
  const existing = Array.isArray(listed.data) ? listed.data : [];
  const byKey = new Map(existing.map((c) => [String(c.type || 1) + ":" + String(c.name || "").toLowerCase(), c]));
  let created = 0;
  let updated = 0;
  for (const cmd of payload) {
    const key = String(cmd.type || 1) + ":" + String(cmd.name || "").toLowerCase();
    const prev = byKey.get(key);
    const body = commandBody(cmd);
    if (prev && prev.id) {
      const patched = await discordJson("PATCH", url + "/" + prev.id, body);
      if (!patched.ok) {
        console.log("[register] " + label + " PATCH " + cmd.name + " failed: HTTP " + patched.status);
        process.exitCode = 1;
        return false;
      }
      updated += 1;
    } else {
      const posted = await discordJson("POST", url, body);
      if (!posted.ok) {
        console.log("[register] " + label + " POST " + cmd.name + " failed: HTTP " + posted.status);
        process.exitCode = 1;
        return false;
      }
      created += 1;
    }
  }
  console.log("[register] " + label + ": upsert " + payload.length + " commands (created " + created + ", updated " + updated + "; leftover commands kept)");
  return true;
}

if (process.argv.includes("--global") || process.argv.includes("--all")) {
  if (!token || !app) { console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID"); process.exit(0); }
  await upsertCommands("global (DM+server)", "https://discord.com/api/v10/applications/" + app + "/commands", globalCommands);
  if (!process.argv.includes("--all")) process.exit();
}
if (!token || !app || !guild) { console.log("[register] missing env: DISCORD_BOT_TOKEN, DISCORD_APPLICATION_ID, DISCORD_GUILD_ID"); process.exit(0); }
await upsertCommands("guild " + guild, "https://discord.com/api/v10/applications/" + app + "/guilds/" + guild + "/commands", all);
