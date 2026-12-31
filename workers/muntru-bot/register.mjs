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

const DISCORD_META_KEYS = new Set([
  "id",
  "application_id",
  "guild_id",
  "version",
  "name_localized",
  "description_localized",
]);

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

export function commandBody(cmd) {
  const src = cmd || {};
  const rest = {};
  for (const key of Object.keys(src)) {
    if (!DISCORD_META_KEYS.has(key)) rest[key] = src[key];
  }
  return rest;
}

function stripLocalized(value) {
  if (Array.isArray(value)) return value.map(stripLocalized);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const key of Object.keys(value)) {
    if (key === "name_localized" || key === "description_localized") continue;
    out[key] = stripLocalized(value[key]);
  }
  return out;
}

function stableNormalize(value) {
  if (Array.isArray(value)) return value.map(stableNormalize);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] === undefined) continue;
    out[key] = stableNormalize(value[key]);
  }
  return out;
}

export function canonicalizeCommand(cmd) {
  const body = stripLocalized(commandBody(cmd));
  if (body.type === undefined) body.type = 1;
  if (body.nsfw === undefined) body.nsfw = false;
  if (body.options === undefined) body.options = [];
  return stableNormalize(body);
}

export function commandsUnchanged(existing, desired) {
  return JSON.stringify(canonicalizeCommand(existing)) === JSON.stringify(canonicalizeCommand(desired));
}

export function retryDelayMs(headers, data) {
  let seconds = null;
  if (data && typeof data.retry_after === "number" && Number.isFinite(data.retry_after)) {
    seconds = data.retry_after;
  } else if (headers && typeof headers.get === "function") {
    const header = headers.get("retry-after");
    if (header !== null && header !== undefined && header !== "") {
      const parsed = Number(header);
      if (Number.isFinite(parsed)) seconds = parsed;
    }
  }
  if (seconds === null || seconds < 0) seconds = 1;
  const ms = Math.ceil(seconds * 1000);
  if (ms > 60000) return 60000;
  return ms;
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function discordJson(method, url, body, deps = {}) {
  const fetchFn = deps.fetchFn || fetch;
  const sleepFn = deps.sleepFn || defaultSleep;
  const token = deps.token;
  const maxRetries = deps.maxRetries === undefined ? 5 : deps.maxRetries;
  let attempt = 0;
  while (true) {
    const res = await fetchFn(url, {
      method,
      headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try {
      data = res.status === 204 ? null : await res.json();
    } catch {
      data = null;
    }
    if (res.status === 429 && attempt < maxRetries) {
      const waitMs = retryDelayMs(res.headers, data);
      await sleepFn(waitMs);
      attempt += 1;
      continue;
    }
    return { ok: res.ok, status: res.status, data };
  }
}

export async function upsertCommands(label, url, payload, deps = {}) {
  const request = deps.discordJson || ((method, target, body) => discordJson(method, target, body, deps));
  const log = deps.log || console.log;
  const listed = await request("GET", url);
  if (!listed.ok) {
    if (listed.status === 401) {
      log("[register] " + label + " skipped: HTTP 401 (token missing or expired)");
      return { ok: false, created: 0, updated: 0, skipped: 0 };
    }
    log("[register] " + label + " list failed: HTTP " + listed.status);
    return { ok: false, created: 0, updated: 0, skipped: 0 };
  }
  const existing = Array.isArray(listed.data) ? listed.data : [];
  const byKey = new Map(existing.map((c) => [String(c.type || 1) + ":" + String(c.name || "").toLowerCase(), c]));
  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const cmd of payload) {
    const key = String(cmd.type || 1) + ":" + String(cmd.name || "").toLowerCase();
    const prev = byKey.get(key);
    const body = commandBody(cmd);
    if (prev && prev.id) {
      if (commandsUnchanged(prev, cmd)) {
        skipped += 1;
        continue;
      }
      const patched = await request("PATCH", url + "/" + prev.id, body);
      if (!patched.ok) {
        log("[register] " + label + " PATCH " + cmd.name + " failed: HTTP " + patched.status);
        return { ok: false, created, updated, skipped };
      }
      updated += 1;
    } else {
      const posted = await request("POST", url, body);
      if (!posted.ok) {
        log("[register] " + label + " POST " + cmd.name + " failed: HTTP " + posted.status);
        return { ok: false, created, updated, skipped };
      }
      created += 1;
    }
  }
  log("[register] " + label + ": upsert " + payload.length + " commands (created " + created + ", updated " + updated + ", unchanged " + skipped + "; leftover commands kept)");
  return { ok: true, created, updated, skipped };
}

async function main() {
  const { guildPayload: all, globalPayload: globalCommands } = buildDeduplicatedCommandSets(ALL_COMMANDS, AUTOSORT_COMMANDS);

  if (process.argv.includes("--print")) {
    console.log(JSON.stringify(all, null, 2));
    process.exit(0);
  }
  const env = loadEnvFallback();
  const { DISCORD_BOT_TOKEN: token, DISCORD_APPLICATION_ID: app = "1581452035994292278", DISCORD_GUILD_ID: guild = "1188239582865661992" } = env;
  const deps = { token };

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
