#!/usr/bin/env node
/**
 * Muntrume Motorsport · Safe bot-message editor & preview cleaner (0 D1 reads, non-destructive).
 *
 * Strictly operates ONLY on messages authored by the bot itself (author.id === botId).
 * Never edits or deletes any human user's message.
 *
 * Modes
 *   --edit --channel=<id> --message=<id> --text="..."     # edit one bot message (<url>, flags: 4, embeds: [])
 *   --clean-previews --channel=<id> [--limit=20]          # strip heavy embeds & wrap bare URLs on bot's own messages
 *   --prune-bot --channel=<id> [--limit=20] --confirm     # delete ONLY bot's own test messages (requires --confirm)
 *   --dry-run                                             # offline simulation (no network) or read-only preview
 */

import fs from "node:fs";
import path from "node:path";
import { suppressLinkPreviews } from "./inactivity-watcher.mjs";

const DISCORD_API = "https://discord.com/api/v10";
const SNOWFLAKE_RE = /^\d{15,22}$/;

/** Loads DISCORD_BOT_TOKEN from env or local gitignored .dev.vars/.env without ever printing values. */
export function loadLocalToken(env = process.env, cwd = process.cwd()) {
  if (env.DISCORD_BOT_TOKEN) return env.DISCORD_BOT_TOKEN;
  for (const rel of [".dev.vars", ".env", "discord-bot/.env", "workers/muntru-bot/.dev.vars"]) {
    const p = path.join(cwd, rel);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*DISCORD_BOT_TOKEN\s*=\s*(.+?)\s*$/);
      if (m) {
        const val = m[1].replace(/^['"]|['"]$/g, "");
        if (val) return val;
      }
    }
  }
  return "";
}

function makeApi(token, fetchImpl = fetch) {
  const headers = { Authorization: "Bot " + token, "Content-Type": "application/json" };
  return async (method, route, body) => {
    const res = await fetchImpl(DISCORD_API + route, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try { data = res.status === 204 ? null : await res.json(); } catch {}
    return { ok: res.ok, status: res.status, data };
  };
}

/** Strips embeds and wraps bare URLs in <...> for a single bot-authored message. */
export async function editOwnMessage({ api, botId, channelId, messageId, text, dryRun = false }) {
  if (!SNOWFLAKE_RE.test(channelId) || !SNOWFLAKE_RE.test(messageId)) {
    return { ok: false, reason: "invalid_id" };
  }
  const msg = await api("GET", `/channels/${channelId}/messages/${messageId}`);
  if (!msg || !msg.ok || !msg.data) return { ok: false, reason: "fetch_failed", status: msg ? msg.status : 0 };
  if (!msg.data.author || String(msg.data.author.id) !== String(botId)) {
    return { ok: false, reason: "not_bot_message" };
  }
  const nextContent = suppressLinkPreviews(text !== undefined ? text : (msg.data.content || ""));
  const payload = { content: nextContent, embeds: [], flags: 4, allowed_mentions: { parse: [] } };
  if (dryRun) return { ok: true, action: "dry_run_edit", messageId, content: nextContent };
  const upd = await api("PATCH", `/channels/${channelId}/messages/${messageId}`, payload);
  return upd && upd.ok ? { ok: true, action: "edited", messageId, content: nextContent } : { ok: false, reason: "patch_failed", status: upd ? upd.status : 0 };
}

/** Scans recent channel messages and cleans ONLY bot-authored messages that have embeds or bare URLs. */
export async function cleanOwnPreviews({ api, botId, channelId, limit = 20, dryRun = false }) {
  if (!SNOWFLAKE_RE.test(channelId)) return { ok: false, reason: "invalid_channel", cleaned: [] };
  const cap = Math.max(1, Math.min(50, Number(limit) || 20));
  const res = await api("GET", `/channels/${channelId}/messages?limit=${cap}`);
  if (!res || !res.ok || !Array.isArray(res.data)) return { ok: false, reason: "fetch_failed", cleaned: [] };

  const cleaned = [];
  for (const m of res.data) {
    if (!m || !m.author || String(m.author.id) !== String(botId)) continue; // never touch human messages
    const hasEmbeds = Array.isArray(m.embeds) && m.embeds.length > 0;
    const orig = String(m.content || "");
    const next = suppressLinkPreviews(orig);
    const hasBareUrl = next !== orig;
    if (!hasEmbeds && !hasBareUrl) continue;
    const fallbackText = next || (hasEmbeds && m.embeds[0] && (m.embeds[0].description || m.embeds[0].title) ? suppressLinkPreviews(m.embeds[0].description || m.embeds[0].title) : "");
    if (!fallbackText) continue;
    if (dryRun) {
      cleaned.push({ messageId: m.id, action: "dry_run_clean", content: fallbackText });
      continue;
    }
    const upd = await api("PATCH", `/channels/${channelId}/messages/${m.id}`, {
      content: fallbackText.slice(0, 1900),
      embeds: [],
      flags: 4,
      allowed_mentions: { parse: [] },
    });
    cleaned.push({ messageId: m.id, action: upd && upd.ok ? "cleaned" : "failed" });
  }
  return { ok: true, cleaned };
}

/** Deletes ONLY bot-authored messages in a channel when explicitly confirmed (--confirm). */
export async function pruneOwnMessages({ api, botId, channelId, limit = 20, confirm = false, dryRun = false }) {
  if (!SNOWFLAKE_RE.test(channelId)) return { ok: false, reason: "invalid_channel", deleted: [] };
  const cap = Math.max(1, Math.min(50, Number(limit) || 20));
  const res = await api("GET", `/channels/${channelId}/messages?limit=${cap}`);
  if (!res || !res.ok || !Array.isArray(res.data)) return { ok: false, reason: "fetch_failed", deleted: [] };

  const deleted = [];
  for (const m of res.data) {
    if (!m || !m.author || String(m.author.id) !== String(botId)) continue; // strictly bot-only
    if (dryRun || !confirm) {
      deleted.push({ messageId: m.id, action: "dry_run_delete" });
      continue;
    }
    const del = await api("DELETE", `/channels/${channelId}/messages/${m.id}`);
    deleted.push({ messageId: m.id, action: del && del.ok ? "deleted" : "failed" });
  }
  return { ok: true, confirmed: Boolean(confirm && !dryRun), deleted };
}

function arg(name) {
  const hit = process.argv.find((a) => a === "--" + name || a.startsWith("--" + name + "="));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, "$1"));
if (isMain) {
  const dryRun = Boolean(arg("dry-run"));
  const channelId = String(arg("channel") || "");
  if (dryRun && !channelId) {
    const botId = "1581452035994292278";
    const fakeApi = async () => ({
      ok: true,
      status: 200,
      data: [
        { id: "1001", author: { id: botId }, content: "Revisa https://muntru.me/setups/", embeds: [{ title: "Big Preview" }] },
        { id: "1002", author: { id: "999999999999999999" }, content: "Human message untouched https://muntru.me", embeds: [] },
      ],
    });
    const out = await cleanOwnPreviews({ api: fakeApi, botId, channelId: "1188239583478022167", dryRun: true });
    console.log("[manage-bot-messages] offline dry-run:", JSON.stringify(out));
    process.exit(0);
  }
  const token = loadLocalToken();
  if (!token) {
    console.error("[manage-bot-messages] missing DISCORD_BOT_TOKEN in env or .dev.vars/.env");
    process.exit(1);
  }
  const api = makeApi(token);
  const me = await api("GET", "/users/@me");
  if (!me.ok || !me.data || !me.data.id) {
    console.error("[manage-bot-messages] bot auth failed: HTTP " + me.status);
    process.exit(1);
  }
  const botId = String(me.data.id);
  if (arg("edit")) {
    console.log(JSON.stringify(await editOwnMessage({ api, botId, channelId, messageId: String(arg("message") || ""), text: String(arg("text") || ""), dryRun })));
  } else if (arg("clean-previews")) {
    console.log(JSON.stringify(await cleanOwnPreviews({ api, botId, channelId, limit: Number(arg("limit") || 20), dryRun })));
  } else if (arg("prune-bot")) {
    console.log(JSON.stringify(await pruneOwnMessages({ api, botId, channelId, limit: Number(arg("limit") || 20), confirm: Boolean(arg("confirm")), dryRun })));
  } else {
    console.log("Usage: node discord-bot/manage-bot-messages.mjs --dry-run | --edit --channel=<id> --message=<id> --text=\"...\" | --clean-previews --channel=<id> | --prune-bot --channel=<id> --confirm");
  }
}
