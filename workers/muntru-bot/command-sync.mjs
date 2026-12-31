/**
 * Discord slash-command sync helpers. Upsert by default: create missing, patch changed,
 * and leave commands that are not in the payload. Pass prune=true to delete leftovers.
 */

const DISCORD_META_KEYS = new Set([
  "id",
  "application_id",
  "guild_id",
  "version",
  "name_localized",
  "description_localized",
]);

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

export function commandKey(cmd) {
  return String(cmd?.type || 1) + ":" + String(cmd?.name || "").toLowerCase();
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

/** Prefer an injected requester (tests, gateway). Otherwise call Discord with deps.token. */
export function resolveCommandRequest(deps = {}) {
  if (typeof deps.discordJson === "function") return deps.discordJson;
  if (typeof deps.request === "function") return deps.request;
  if (deps.token) return (method, url, body) => discordJson(method, url, body, deps);
  return null;
}

export async function upsertCommands(label, url, payload, deps = {}) {
  const request = resolveCommandRequest(deps);
  const log = deps.log || (() => {});
  const prune = deps.prune === true;
  if (typeof request !== "function") {
    log("[register] " + label + " skipped: missing Discord requester");
    return { ok: false, created: 0, updated: 0, skipped: 0, deleted: 0 };
  }
  const listed = await request("GET", url);
  if (!listed.ok) {
    if (listed.status === 401) {
      log("[register] " + label + " skipped: HTTP 401 (token missing or expired)");
      return { ok: false, status: 401, created: 0, updated: 0, skipped: 0, deleted: 0 };
    }
    log("[register] " + label + " list failed: HTTP " + listed.status);
    return { ok: false, status: listed.status, created: 0, updated: 0, skipped: 0, deleted: 0 };
  }
  const existing = Array.isArray(listed.data) ? listed.data : [];
  const byKey = new Map(existing.map((c) => [commandKey(c), c]));
  const wanted = new Set((payload || []).map((c) => commandKey(c)));
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let deleted = 0;
  for (const cmd of payload || []) {
    const key = commandKey(cmd);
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
        return { ok: false, created, updated, skipped, deleted };
      }
      updated += 1;
    } else {
      const posted = await request("POST", url, body);
      if (!posted.ok) {
        log("[register] " + label + " POST " + cmd.name + " failed: HTTP " + posted.status);
        return { ok: false, created, updated, skipped, deleted };
      }
      created += 1;
    }
  }
  if (prune) {
    for (const prev of existing) {
      if (!prev?.id || wanted.has(commandKey(prev))) continue;
      const removed = await request("DELETE", url + "/" + prev.id);
      if (!removed.ok) {
        log("[register] " + label + " DELETE " + prev.name + " failed: HTTP " + removed.status);
        return { ok: false, created, updated, skipped, deleted };
      }
      deleted += 1;
    }
  }
  log("[register] " + label + ": upsert " + (payload || []).length + " commands (created " + created + ", updated " + updated + ", unchanged " + skipped + ", deleted " + deleted + (prune ? "" : "; leftover commands kept") + ")");
  return { ok: true, created, updated, skipped, deleted };
}

/** Sync guild commands and, only when the global payload is non-empty, global commands. Never bulk-PUT. */
export async function syncRegisteredCommands({ guildUrl, globalUrl, guildPayload, globalPayload, prune = false, request, token, fetchFn, log }) {
  const deps = { request, token, fetchFn, log, prune };
  const guild = await upsertCommands("guild", guildUrl, guildPayload || [], deps);
  if (!guild.ok) {
    return { ok: false, guild, global: { ok: true, skippedScope: true, created: 0, updated: 0, skipped: 0, deleted: 0 } };
  }
  if (!Array.isArray(globalPayload) || globalPayload.length === 0) {
    return {
      ok: true,
      guild,
      global: { ok: true, skippedScope: true, created: 0, updated: 0, skipped: 0, deleted: 0 },
    };
  }
  const global = await upsertCommands("global", globalUrl, globalPayload, deps);
  return { ok: Boolean(guild.ok && global.ok), guild, global };
}
