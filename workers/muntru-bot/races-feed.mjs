/**
 * Muntru Bot · RACES feed guard: one short, clean message per real race (0 Cloudflare D1 reads).
 *
 * - Noise filter: test notifications ("Test notification from ...", "test", "prueba"), edited messages,
 *   weekly summaries / recaps nobody asked for, the bot's own messages.
 * - Dedupe in isolate memory (TTL) by results URL / content fingerprint / message id.
 * - Driver detection in "Driver 1: <name>" / "Drivers" fields, title or description, and real Discord mention:
 *   explicit <@id> in the field -> local alias map (env DRIVER_DISCORD_MAP JSON) -> in-memory member cache filled by
 *   a bounded REST search (TTL, negative cache). No safe match -> clean name, never an invented mention.
 * - allowed_mentions only ever lists that one resolved user (never @everyone / @here / roles).
 */

export const MEMBER_CACHE_TTL_MS = 6 * 3600_000;
export const NEGATIVE_CACHE_TTL_MS = 30 * 60_000;
export const DEDUPE_TTL_MS = 36 * 3600_000;
export const RESOLVE_TIMEOUT_MS = 6000;

/** Local, versioned driver -> Discord user id map (public ids only). Extend with env DRIVER_DISCORD_MAP='{"name":"id"}'. */
export const DRIVER_ALIASES = Object.freeze({
  "alberto trujillo": "796514179707437089",
});

const TEST_RE = /\btest\s+notification\b|^\s*(?:test|testing|prueba|proba)\s*[.!]*\s*$|\bnotificaci[oó]n\s+de\s+prueba\b|\bmensaje\s+de\s+prueba\b|\bthis\s+is\s+a\s+test\b/i;
const WEEKLY_RE = /\b(?:weekly\s+(?:summary|recap|report|digest)|resumen\s+semanal|resum\s+setmanal|week(?:ly)?\s+in\s+review)\b/i;
const MARKUP_RE = /[*_\x60~|]/g;

export function normName(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

function allText(msg) {
  const parts = [String((msg && msg.content) || "")];
  for (const e of Array.isArray(msg && msg.embeds) ? msg.embeds : []) {
    if (!e) continue;
    parts.push(String(e.title || ""), String(e.description || ""));
    for (const f of Array.isArray(e.fields) ? e.fields : []) parts.push(String((f && f.name) || ""), String((f && f.value) || ""));
  }
  return parts.join("\n");
}

/** Why a RACES message must be ignored, or null when it may be a real race. */
export function raceNoiseReason(msg, { selfId = null, isUpdate = false } = {}) {
  if (!msg || typeof msg !== "object") return "empty";
  if (isUpdate) return "edited"; // MESSAGE_UPDATE: never answer edits
  if (selfId && msg.author && String(msg.author.id) === String(selfId)) return "self";
  const content = String(msg.content || "");
  const embeds = Array.isArray(msg.embeds) ? msg.embeds : [];
  if (TEST_RE.test(content)) return "test";
  for (const e of embeds) {
    if (TEST_RE.test(String((e && e.title) || "")) || TEST_RE.test(String((e && e.description) || ""))) return "test";
  }
  if (WEEKLY_RE.test(allText(msg))) return "weekly_summary";
  if (!content.trim() && !embeds.length) return "empty";
  return null;
}

/** iRacing subsession id from a results URL (…subsessionid=123 / …/subsession/123), or null. */
export function subsessionIdFromUrl(url) {
  const m = String(url || "").match(/subsession(?:[_-]?id)?[=\/:](\d{5,12})/i);
  return m ? m[1] : null;
}

/** Stable, order-independent tag of the drivers listed in a results message ("" when none are listed). */
function driverKeyTag(msg) {
  return extractDrivers(msg)
    .map((d) => normName(d.name) || (d.userId ? "id" + d.userId : ""))
    .filter(Boolean)
    .sort()
    .join(",");
}

/**
 * Stable key of one race result: results URL (subsession) + the driver(s) listed in that message.
 * Several teammates share one subsessionId, so the key must include the driver or the 2nd/3rd teammate's
 * result would be dropped as a "duplicate". The same driver in the same subsession still dedupes (edits, replays, catch-up).
 */
export function raceResultKey(msg) {
  const emb = (Array.isArray(msg && msg.embeds) ? msg.embeds : []).find((e) => e && /race\s*results?/i.test(String(e.title || "")));
  const tag = driverKeyTag(msg);
  if (emb && emb.url) return "u:" + String(emb.url) + (tag ? "|d:" + tag : "");
  if (emb) {
    const fp = [emb.title, ...(Array.isArray(emb.fields) ? emb.fields : []).filter((f) => !/race\s*date/i.test(String(f && f.name))).map((f) => (f && f.name) + "=" + (f && f.value))].join("|");
    let h = 2166136261;
    for (let i = 0; i < fp.length; i++) { h ^= fp.charCodeAt(i); h = Math.imul(h, 16777619); }
    return "f:" + (h >>> 0).toString(16);
  }
  return "m:" + String((msg && msg.id) || "");
}

/** In-memory dedupe with TTL and a size cap (no storage). */
export function createRaceDedupe({ ttlMs = DEDUPE_TTL_MS, max = 300 } = {}) {
  const seen = new Map();
  const prune = (now) => {
    for (const [k, at] of seen) if (now - at > ttlMs) seen.delete(k);
    while (seen.size > max) seen.delete(seen.keys().next().value);
  };
  const has = (key, now = Date.now()) => { const at = seen.get(key); return at != null && now - at <= ttlMs; };
  const mark = (key, now = Date.now()) => { seen.set(key, now); prune(now); };
  return {
    has, mark,
    /** true the first time a key is seen (and marks it). */
    claim(key, now = Date.now()) { if (has(key, now)) return false; mark(key, now); return true; },
    /** Un-claims a key when the reply could not be sent, so the catch-up / next event can still answer it. */
    release(key) { seen.delete(key); },
    size() { return seen.size; },
  };
}

const MENTION_RE = /<@!?(\d{15,22})>/;

/** Drivers found in "Driver 1: X" / "Drivers" fields, title or description. [{ name, userId }] */
export function extractDrivers(msg) {
  const out = [];
  const push = (name, userId) => {
    const n = String(name || "").replace(MENTION_RE, "").replace(MARKUP_RE, "").trim();
    if (!n && !userId) return;
    if (out.some((d) => (userId && d.userId === userId) || (n && normName(d.name) === normName(n)))) return;
    out.push({ name: n, userId: userId || null });
  };
  for (const e of Array.isArray(msg && msg.embeds) ? msg.embeds : []) {
    if (!e) continue;
    for (const f of Array.isArray(e.fields) ? e.fields : []) {
      const k = String((f && f.name) || "").trim();
      const v = String((f && f.value) || "");
      const m1 = k.match(/^drivers?\s*\d*\s*[:\-–]\s*(.+)$/i);
      if (m1) { push(m1[1], (v.match(MENTION_RE) || [])[1]); continue; }
      if (/^drivers?\s*\d*$/i.test(k)) {
        for (const line of v.split(/\r?\n|,|;/)) {
          const id = (line.match(MENTION_RE) || [])[1];
          const nm = line.replace(MENTION_RE, "").split(/\||·|\(/)[0].trim();
          if (/^(sr|ir|incidents?|laps?)\b/i.test(nm)) continue;
          if (nm || id) push(nm, id);
        }
      }
    }
    for (const src of [e.title, e.description]) {
      const re = /drivers?\s*\d*\s*:\s*([^\n|·]+)/gi;
      let m;
      while ((m = re.exec(String(src || "")))) push(m[1], (m[1].match(MENTION_RE) || [])[1]);
    }
  }
  const cre = /drivers?\s*\d*\s*:\s*([^\n|·]+)/gi;
  let c;
  while ((c = cre.exec(String((msg && msg.content) || "")))) push(c[1], (c[1].match(MENTION_RE) || [])[1]);
  return out;
}

export function parseAliasMap(env = {}) {
  const map = new Map(Object.entries(DRIVER_ALIASES));
  try {
    const extra = env && env.DRIVER_DISCORD_MAP ? (typeof env.DRIVER_DISCORD_MAP === "string" ? JSON.parse(env.DRIVER_DISCORD_MAP) : env.DRIVER_DISCORD_MAP) : null;
    if (extra && typeof extra === "object") for (const [k, v] of Object.entries(extra)) if (/^\d{15,22}$/.test(String(v))) map.set(normName(k), String(v));
  } catch {}
  return map;
}

async function bounded(fn, ms) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((r) => { timer = setTimeout(() => r({ ok: false, status: 0, data: { error: "timeout" } }), ms); })]);
  } catch (e) { return { ok: false, status: 0, data: { error: String((e && e.message) || e).slice(0, 80) } }; }
  finally { clearTimeout(timer); }
}

const memberNames = (m) => [m && m.nick, m && m.user && m.user.global_name, m && m.user && m.user.username].filter(Boolean).map(normName);

/**
 * Resolves a driver to a Discord user id. Never throws, never hangs (one bounded REST call per unknown name,
 * results — misses included — cached in memory). Returns { userId, via }.
 */
export function createMemberResolver({ api = null, guildId = "", env = {}, ttlMs = MEMBER_CACHE_TTL_MS, negativeTtlMs = NEGATIVE_CACHE_TTL_MS, timeoutMs = RESOLVE_TIMEOUT_MS, now = () => Date.now() } = {}) {
  const aliases = parseAliasMap(env);
  const cache = new Map();
  return {
    async resolve(driver) {
      if (!driver) return { userId: null, via: "none" };
      if (driver.userId && /^\d{15,22}$/.test(driver.userId)) return { userId: driver.userId, via: "embed" };
      const key = normName(driver.name);
      if (!key) return { userId: null, via: "none" };
      if (aliases.has(key)) return { userId: aliases.get(key), via: "alias" };
      const hit = cache.get(key);
      const t = now();
      if (hit && t - hit.at < (hit.userId ? ttlMs : negativeTtlMs)) return { userId: hit.userId, via: hit.userId ? "cache" : "none" };
      if (!api || !guildId) return { userId: null, via: "none" };
      const q = encodeURIComponent(key.split(" ")[0].slice(0, 32));
      const res = await bounded(() => api("GET", "/guilds/" + guildId + "/members/search?query=" + q + "&limit=10"), timeoutMs);
      let userId = null;
      if (res && res.ok && Array.isArray(res.data)) {
        const exact = res.data.filter((m) => m && m.user && !m.user.bot && memberNames(m).includes(key));
        if (exact.length === 1) userId = String(exact[0].user.id); // only a unique exact match is safe
      }
      cache.set(key, { userId, at: t });
      return { userId, via: userId ? "search" : "none" };
    },
    cacheSize() { return cache.size; },
  };
}

/** Display prefix and allowed_mentions for a resolved driver (only that user can be pinged). */
export function driverMention(driver, resolved) {
  const id = resolved && resolved.userId ? String(resolved.userId) : null;
  if (id) return { prefix: "<@" + id + ">", allowed_mentions: { parse: [], users: [id], replied_user: false } };
  const name = String((driver && driver.name) || "").replace(/[@<>]/g, "").replace(MARKUP_RE, "").replace(/\s+/g, " ").trim();
  return { prefix: name ? "**" + name.slice(0, 40) + "**" : "", allowed_mentions: { parse: [], replied_user: false } };
}
