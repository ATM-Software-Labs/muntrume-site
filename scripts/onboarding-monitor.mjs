#!/usr/bin/env node
/**
 * Muntrume Motorsport · onboarding monitor.
 *
 * Checks, at a prudent interval (default 15 min, minimum 5 min):
 *   - site:    GET <site>/join/ answers 200 (public page, no D1)
 *   - endpoint: POST <ONBOARDING_ENDPOINT>/validate-invite with a dummy token answers 400 invalid_format (if configured)
 *   - token:   sign + verify + tamper self-test with INVITE_SIGNING_SECRET (if set; local, no network)
 *   - discord: bot token valid (GET /users/@me) and staff/welcome channels readable (if DISCORD_BOT_TOKEN set)
 * Notifies a webhook (Discord or Slack-compatible JSON) only when the overall state changes (fail / recovered).
 * Secrets come only from environment variables and are never printed.
 *
 * Usage
 *   node scripts/onboarding-monitor.mjs --once --dry-run           # one pass, print results, never POST
 *   node scripts/onboarding-monitor.mjs --interval=15              # loop every 15 min
 *   node scripts/onboarding-monitor.mjs --once --webhook=<url>     # or env ONBOARDING_MONITOR_WEBHOOK_URL
 *   node scripts/onboarding-monitor.mjs --site=https://eu.muntru.me
 * Exit code (with --once): 0 all ok, 1 a check failed, 2 bad usage.
 */

import { randomBytes } from "node:crypto";
import { signInvite, verifyInvite } from "../src/lib/invite-token.ts";

const DISCORD_API = "https://discord.com/api/v10";
const MIN_INTERVAL_MIN = 5;

function arg(name) {
  const hit = process.argv.find((a) => a === "--" + name || a.startsWith("--" + name + "="));
  if (!hit) return undefined;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
}

const env = process.env;
const DRY = Boolean(arg("dry-run"));
const ONCE = Boolean(arg("once"));
const site = String(arg("site") || env.ONBOARDING_MONITOR_SITE || env.PUBLIC_SITE_ORIGIN || "https://muntru.me").replace(/\/+$/, "");
const endpoint = String(arg("endpoint") || env.ONBOARDING_ENDPOINT || "").replace(/\/+$/, "");
const webhook = String(arg("webhook") || env.ONBOARDING_MONITOR_WEBHOOK_URL || "");
const intervalMin = Number(arg("interval") || env.ONBOARDING_MONITOR_INTERVAL_MIN || 15);
const timeoutMs = 10_000;

if (!Number.isFinite(intervalMin) || intervalMin < MIN_INTERVAL_MIN) {
  console.error("[onboarding-monitor] --interval must be >= " + MIN_INTERVAL_MIN + " minutes");
  process.exit(2);
}
if (webhook && !/^https:\/\//.test(webhook)) {
  console.error("[onboarding-monitor] webhook must be an https URL");
  process.exit(2);
}

async function timed(fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    return { ok: true, ms: Date.now() - t0, detail };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, detail: String((e && e.message) || e).slice(0, 160) };
  }
}
async function get(url, init = {}) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

async function runChecks() {
  const results = {};
  results.site = await timed(async () => {
    const r = await get(site + "/join/", { headers: { "User-Agent": "mmt-onboarding-monitor" } });
    if (r.status !== 200) throw new Error("HTTP " + r.status);
    return "200";
  });
  if (endpoint) {
    results.endpoint = await timed(async () => {
      const r = await get(endpoint + "/validate-invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ invite: "monitor-probe" }) });
      const j = await r.json().catch(() => ({}));
      if (r.status !== 400 || j.reason !== "invalid_format") throw new Error("unexpected HTTP " + r.status);
      return "400 invalid_format (expected)";
    });
  } else results.endpoint = { ok: true, skipped: true, detail: "ONBOARDING_ENDPOINT unset" };

  if (env.INVITE_SIGNING_SECRET) {
    results.token = await timed(async () => {
      const { token } = await signInvite({ discordId: "100000000000000000", dorsal: 1, role: "GT3", perm: "community", ttlSeconds: 900 }, env.INVITE_SIGNING_SECRET);
      const good = await verifyInvite(token, env.INVITE_SIGNING_SECRET);
      const forged = await verifyInvite(token, randomBytes(32).toString("base64url"));
      if (!good.valid || forged.valid) throw new Error("sign/verify self-test failed");
      return "sign/verify ok";
    });
  } else results.token = { ok: true, skipped: true, detail: "INVITE_SIGNING_SECRET unset" };

  if (env.DISCORD_BOT_TOKEN) {
    const auth = { headers: { Authorization: "Bot " + env.DISCORD_BOT_TOKEN } };
    results.discord = await timed(async () => {
      const me = await get(DISCORD_API + "/users/@me", auth);
      if (!me.ok) throw new Error("bot auth HTTP " + me.status);
      for (const [label, id] of [["staff", env.DISCORD_STAFF_CHANNEL_ID], ["welcome", env.DISCORD_WELCOME_CHANNEL_ID]]) {
        if (!id) continue;
        const c = await get(DISCORD_API + "/channels/" + id, auth);
        if (!c.ok) throw new Error(label + " channel HTTP " + c.status);
      }
      return "bot + channels ok";
    });
  } else results.discord = { ok: true, skipped: true, detail: "DISCORD_BOT_TOKEN unset" };
  return results;
}

function summary(results) {
  return Object.entries(results).map(([k, v]) => k + ": " + (v.skipped ? "skipped (" + v.detail + ")" : (v.ok ? "ok" : "FAIL") + " · " + v.detail + (v.ms !== undefined ? " · " + v.ms + " ms" : ""))).join("\n");
}

async function notify(text) {
  if (!webhook) return "no webhook configured";
  if (DRY) return "dry-run: webhook not called";
  const r = await get(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: text.slice(0, 1900), text: text.slice(0, 1900), allowed_mentions: { parse: [] } }) });
  return r.ok ? "webhook sent" : "webhook HTTP " + r.status;
}

let lastOk = null;
async function tick() {
  const results = await runChecks();
  const allOk = Object.values(results).every((v) => v.ok);
  const stamp = new Date().toISOString();
  console.log("[onboarding-monitor] " + stamp + " · " + (allOk ? "OK" : "FAIL") + (DRY ? " · dry-run" : ""));
  console.log(summary(results));
  if (lastOk === null ? !allOk : lastOk !== allOk) {
    const head = allOk ? "✅ MMT onboarding recovered" : "⚠️ MMT onboarding check failed";
    console.log("[onboarding-monitor] " + (await notify(head + " · " + site + "\n" + summary(results))));
  }
  lastOk = allOk;
  return allOk;
}

if (ONCE) {
  process.exit((await tick()) ? 0 : 1);
} else {
  console.log("[onboarding-monitor] every " + intervalMin + " min · site " + site + (webhook ? " · webhook set" : " · no webhook") + (DRY ? " · dry-run" : ""));
  await tick();
  setInterval(() => { tick().catch((e) => console.error("[onboarding-monitor] tick error:", String((e && e.message) || e).slice(0, 160))); }, intervalMin * 60_000);
}
