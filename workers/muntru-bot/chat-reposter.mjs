/**
 * Muntru Bot · Structured Chat Reorder & Clean Reposter (0 Cloudflare D1 reads).
 *
 * Detects useful scattered messages in Discord chat (laps, pace references, `.sto` setup notes,
 * track/session alerts, or strategy notes), cleans technical suffixes like `(_R)` and invalid/fake
 * lap times, and reposts them cleanly formatted into their destination channel:
 *   - SETUPS     (`1218987338600939590`) — with `muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo`
 *   - AUTOMATED  (`1581819115767599194`, `#bop-laps`) — clean lap card WITHOUT driver names
 *   - RACES      (`1374758830977712148`) — session/weather/week alerts
 *   - RACE FORUM (`1351882142078079017`) — longer strategy/debrief notes
 *
 * Strictly NEVER posts to `#general`, NEVER deletes originals, deduplicates in memory + DO (0 D1),
 * and uses official series colors: `0xE1251B` (GT Sprint) and `0x0057B8` (IMSA).
 */
import { isGeneralChannel, isAutomatedPostBlocked, CHANNEL_ROUTES, sanitizeBotText } from "./channel-policy.mjs";
import { parseLapTimeMs, formatLapTimeMs, CATEGORY_BRANDS_AZ } from "./bop-laps.mjs";
import { sanitizeEmbedThumbnailSync } from "./embed-sanitizer.mjs";

export const COLOR_GT_SPRINT = 0xE1251B;
export const COLOR_IMSA = 0x0057B8;
export const SETUP_SIGNATURE = "muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo";

const NON_BOP_LAYOUT_RE =
  /\((?:[^)]*\b(?:bugatti|cup|short|oval|club|national|legends|infield|rallycross|school)\b[^)]*)\)/i;
const FORBIDDEN_EXTERNAL_RE = /\b(hymo|vrs|cda|coach\s*dave|grid\s*and\s*go|p1doks|majors\s*garage|apex\s*racing\s*academy)\b/i;
const SUFFIX_NOISE_RE = /\s*\(\s*_(?:R|Q|END|W)\s*\)/gi;

const TRACK_MIN_GT3_MS = [
  { re: /24 heures du mans|le mans/i, minMs: 215_000, maxMs: 270_000 },
  { re: /nordschleife/i, minMs: 360_000, maxMs: 540_000 },
  { re: /monza/i, minMs: 100_000, maxMs: 120_000 },
  { re: /watkins glen/i, minMs: 98_000, maxMs: 120_000 },
  { re: /suzuka/i, minMs: 112_000, maxMs: 135_000 },
  { re: /paul ricard/i, minMs: 115_000, maxMs: 142_000 },
  { re: /spa-?francorchamps/i, minMs: 128_000, maxMs: 155_000 },
  { re: /road atlanta/i, minMs: 74_000, maxMs: 92_000 },
  { re: /sebring/i, minMs: 112_000, maxMs: 138_000 },
  { re: /daytona/i, minMs: 98_000, maxMs: 122_000 },
];

function fnv1a(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function cleanTechnicalNoise(text) {
  return sanitizeBotText(
    String(text || "")
      .replace(SUFFIX_NOISE_RE, "")
      .replace(/<@!?\d+>/g, "")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

export function isRealisticRepostLap(category, text, lapMs) {
  if (!Number.isFinite(lapMs) || lapMs < 45_000 || lapMs > 600_000) return false;
  if (NON_BOP_LAYOUT_RE.test(text)) return false;
  const scale = category === "GTP" ? 0.84 : category === "GT4" ? 1.04 : 1.0;
  for (const b of TRACK_MIN_GT3_MS) {
    if (b.re.test(text)) {
      const minMs = Math.round(b.minMs * scale);
      const maxMs = Math.round(b.maxMs * (category === "GT4" ? 1.25 : 1.0));
      return lapMs >= minMs && lapMs <= maxMs;
    }
  }
  return true;
}

function detectSeriesColor(text, category = "") {
  if (category === "GTP" || /\b(imsa|gtp|lmp2|watkins\s+glen|daytona|sebring|road\s+atlanta|endurance)\b/i.test(text)) {
    return COLOR_IMSA;
  }
  return COLOR_GT_SPRINT;
}

function detectBrandAndCategory(text) {
  const order = ["GTP", "GT4", "GT3"];
  for (const cat of order) {
    if (cat === "GT3" && /\b(valkyrie|lmh|499p|963|v-series|hybrid|arx)\b/i.test(text)) continue;
    const hit = (CATEGORY_BRANDS_AZ[cat] || []).find((b) => b.matchRe.test(text));
    if (hit) return { category: cat, brand: hit.brand, model: hit.model };
  }
  return null;
}

function extractTrackLabel(text) {
  const explicit = text.match(/(?:\*\*track\*\*|track|circuito)\s*:\s*([^\n\r|·]+)/i);
  if (explicit && explicit[1]) return explicit[1].trim();
  const known = text.match(
    /\b(Monza|Watkins\s+Glen|Suzuka|Paul\s+Ricard|Le\s+Mans|Road\s+Atlanta|Road\s+America|Spa(?:-Francorchamps)?|Sebring|Daytona|Imola|Barcelona|Silverstone|Fuji|Mugello|Red\s+Bull\s+Ring|Nordschleife)\b/i,
  );
  return known ? known[1].trim() : "Circuito activo 2027 S1";
}

/**
 * Classifies a scattered Discord message and builds a clean, structured repost payload
 * for SETUPS, AUTOMATED (#bop-laps), RACES, or RACE FORUM. Returns null if not actionable
 * or if it contains forbidden external brands / fake times / already lives in target channel.
 */
export function classifyAndFormatRepost(msg, { env = {}, origin = "https://muntru.me" } = {}) {
  if (!msg || msg.author?.bot) return null;
  const srcChannel = String(msg.channel_id || "").trim();
  const raw = String(msg.content || "").trim();
  const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
  if (!raw && atts.length === 0) return null;
  if (FORBIDDEN_EXTERNAL_RE.test(raw)) return null;

  const clean = cleanTechnicalNoise(raw);
  const stoFiles = atts.filter((a) => /\.sto$/i.test(String(a?.filename || a?.name || "")));

  const setupsCh = String(env.DISCORD_CH_SETUPS || CHANNEL_ROUTES.setups || "1218987338600939590").trim();
  const racesCh = String(env.DISCORD_CH_RACES || CHANNEL_ROUTES.series || "1374758830977712148").trim();
  const bopLapsCh = String(env.DISCORD_CH_BOP_LAPS || "1581819115767599194").trim();
  const forumCh = String(env.DISCORD_CH_RACE_FORUM || CHANNEL_ROUTES.raceForum || "1351882142078079017").trim();

  const brandHit = detectBrandAndCategory(clean);
  const color = detectSeriesColor(clean, brandHit?.category || "");
  const seriesLabel = color === COLOR_IMSA ? "IMSA" : "GT Sprint";

  // 1) Setups (.sto attachment or explicit setup note/config) -> SETUPS
  if (stoFiles.length > 0 || /\b(setup|\.sto|arb|camber|brake\s*bias|reparto\s+de\s+frenada|aler[oó]n|presiones\s+en\s+caliente)\b/i.test(clean)) {
    if (srcChannel === setupsCh) return null;
    if (isGeneralChannel(setupsCh, env) || isAutomatedPostBlocked(setupsCh, env)) return null;
    const filesList = stoFiles.map((f) => `\`${String(f.filename || f.name)}\``).join(", ");
    const desc = [
      brandHit ? `**Coche:** ${brandHit.model} (${brandHit.category})` : null,
      `**Circuito:** ${extractTrackLabel(clean)}`,
      filesList ? `**Archivo:** ${filesList}` : null,
      clean ? `**Notas:** ${clean.slice(0, 320)}` : null,
    ].filter(Boolean).join("\n");
    const dedupeKey = `setup:${msg.id || fnv1a(`${filesList}|${clean}`)}`;
    return {
      kind: "setup",
      targetChannelId: setupsCh,
      dedupeKey,
      payload: {
        embeds: [{
          title: `Setup reordenado · ${seriesLabel}`,
          description: desc,
          color,
          footer: { text: SETUP_SIGNATURE },
        }],
        allowed_mentions: { parse: [] },
      },
    };
  }

  // 2) Valid lap time + recognized car/brand -> AUTOMATED (#bop-laps), NO driver names, NO (_R)
  const lapMs = parseLapTimeMs(clean);
  if (lapMs && brandHit) {
    if (!isRealisticRepostLap(brandHit.category, clean, lapMs)) return null;
    if (srcChannel === bopLapsCh) return null;
    if (isGeneralChannel(bopLapsCh, env) || isAutomatedPostBlocked(bopLapsCh, env)) return null;
    const track = extractTrackLabel(clean);
    const formatted = formatLapTimeMs(lapMs);
    const dedupeKey = `lap:${brandHit.category}:${track.toLowerCase()}:${brandHit.brand}:${lapMs}`;
    return {
      kind: "lap",
      targetChannelId: bopLapsCh,
      dedupeKey,
      payload: {
        embeds: [{
          title: `Referencia de vuelta · ${brandHit.category} (${seriesLabel})`,
          description: [
            `**Circuito:** ${track}`,
            `**Marca / Modelo:** ${brandHit.brand} · ${brandHit.model}`,
            `**Mejor vuelta:** \`${formatted}\``,
          ].join("\n"),
          color,
          footer: { text: `Muntrume BoP · ${String(origin || "https://muntru.me").replace(/^https?:\/\//, "")}/bop/` },
        }],
        allowed_mentions: { parse: [] },
      },
    };
  }

  // 3) Longer strategy / debrief note -> RACE FORUM
  if (clean.length >= 140 && /\b(estrategia|strategy|stint|degradaci[oó]n|undercut|overcut|resumen\s+del\s+d[ií]a|debrief|consumo|combustible)\b/i.test(clean)) {
    if (srcChannel === forumCh) return null;
    if (isGeneralChannel(forumCh, env) || isAutomatedPostBlocked(forumCh, env)) return null;
    const dedupeKey = `forum:${msg.id || fnv1a(clean)}`;
    return {
      kind: "forum_note",
      targetChannelId: forumCh,
      dedupeKey,
      payload: {
        embeds: [{
          title: `Nota de estrategia · ${seriesLabel} · 2027 S1`,
          description: clean.slice(0, 900),
          color,
          footer: { text: "Muntrume Motorsport · Race Forum" },
        }],
        allowed_mentions: { parse: [] },
      },
    };
  }

  // 4) Session / weather / track incident / week alert -> RACES
  if (/\b(incidencia|alerta\s+de\s+sesi[oó]n|lluvia\s+en\s+pista|cambio\s+de\s+clima|temperatura\s+de\s+pista|track\s+temp|semana\s+\d{1,2}|week\s+\d{1,2}|pit\s+window|ventana\s+de\s+parada)\b/i.test(clean)) {
    if (srcChannel === racesCh) return null;
    if (isGeneralChannel(racesCh, env) || isAutomatedPostBlocked(racesCh, env)) return null;
    const dedupeKey = `race:${msg.id || fnv1a(clean)}`;
    return {
      kind: "race_alert",
      targetChannelId: racesCh,
      dedupeKey,
      payload: {
        embeds: [{
          title: `Aviso de sesión · ${seriesLabel} · 2027 S1`,
          description: [
            `**Circuito:** ${extractTrackLabel(clean)}`,
            clean.slice(0, 420),
          ].join("\n"),
          color,
          footer: { text: "Muntrume Motorsport · 2027 Season 1" },
        }],
        allowed_mentions: { parse: [] },
      },
    };
  }

  return null;
}

/**
 * Processes a Discord message for clean reordering & reposting with memory + DO deduplication (0 D1 reads).
 */
export function createChatReposter({ maxSeen = 300 } = {}) {
  const memSeen = new Set();

  async function processMessage(msg, { env = {}, api = null, store = null, origin = "https://muntru.me", dryRun = false } = {}) {
    const item = classifyAndFormatRepost(msg, { env, origin });
    if (!item) return { ok: true, skipped: true, reason: "not_actionable", d1Reads: 0 };

    const msgKey = msg?.id ? `msg:${msg.id}` : null;
    if (memSeen.has(item.dedupeKey) || (msgKey && memSeen.has(msgKey))) {
      return { ok: true, skipped: true, reason: "duplicate_memory", dedupeKey: item.dedupeKey, d1Reads: 0 };
    }

    let persisted = [];
    if (store) {
      const rawSeen = await store.get("reposter_seen_keys").catch(() => null);
      if (Array.isArray(rawSeen)) persisted = rawSeen;
      if (persisted.includes(item.dedupeKey) || (msgKey && persisted.includes(msgKey))) {
        memSeen.add(item.dedupeKey);
        if (msgKey) memSeen.add(msgKey);
        return { ok: true, skipped: true, reason: "duplicate_store", dedupeKey: item.dedupeKey, d1Reads: 0 };
      }
    }

    if (dryRun) {
      return { ok: true, dryRun: true, kind: item.kind, targetChannelId: item.targetChannelId, dedupeKey: item.dedupeKey, payload: item.payload, d1Reads: 0 };
    }

    if (!api) return { ok: false, error: "discord_api_unavailable", d1Reads: 0 };

    const safePayload = item.payload && Array.isArray(item.payload.embeds)
      ? { ...item.payload, embeds: item.payload.embeds.map((e) => sanitizeEmbedThumbnailSync(e).embed) }
      : item.payload;

    const res = await api("POST", `/channels/${item.targetChannelId}/messages`, safePayload);
    if (!res?.ok) {
      return { ok: false, error: "discord_post_failed", status: res?.status || 0, targetChannelId: item.targetChannelId, d1Reads: 0 };
    }

    memSeen.add(item.dedupeKey);
    if (msgKey) memSeen.add(msgKey);
    if (store) {
      const toAdd = msgKey ? [item.dedupeKey, msgKey] : [item.dedupeKey];
      const next = [...toAdd, ...persisted.filter((k) => !toAdd.includes(k))].slice(0, maxSeen);
      await store.put("reposter_seen_keys", next).catch(() => {});
    }

    return {
      ok: true,
      reposted: true,
      kind: item.kind,
      targetChannelId: item.targetChannelId,
      messageId: res.data?.id || null,
      dedupeKey: item.dedupeKey,
      d1Reads: 0,
    };
  }

  return { processMessage, memSeen };
}
