/**
 * Muntru Bot · `skins.muntru.me` + Trading Paints -> `#designs-and-liveries` Publisher (0 Cloudflare D1 reads).
 *
 * Publishes or updates exported/uploaded liveries into Discord `#designs-and-liveries` (`1310645684059504640`),
 * deduplicated in Durable Object storage (`liveries_published_map`, max 200 entries, 0 D1 reads).
 *
 * Strict rules:
 * - NEVER posts to `#general` (`1188239583478022167`) or privatizes any channel.
 * - Uses official series colors `0xE1251B` (GT Sprint) and `0x0057B8` (IMSA).
 * - Preserves Trading Paints link previews (does NOT set `flags: 4` when a Showroom URL is present).
 * - Rejects forbidden external brand mentions and never stores secrets.
 */
import { isGeneralChannel, sanitizeBotText } from "./channel-policy.mjs";

export const DESIGNS_CHANNEL_ID = "1310645684059504640";
export const COLOR_GT_SPRINT = 0xE1251B;
export const COLOR_IMSA = 0x0057B8;

const FORBIDDEN_EXTERNAL_RE = /\b(hymo|vrs|cda|coach\s*dave|grid\s*and\s*go|p1doks|majors\s*garage|apex\s*racing\s*academy)\b/i;
const TP_URL_RE = /^https:\/\/(?:www\.)?tradingpaints\.com\/(?:showroom\/view\/(\d+)(?:\/[^\s<>]*)?|[^\s<>]+)$/i;

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function extractTradingPaintsId(url) {
  const m = String(url || "").trim().match(TP_URL_RE);
  return m && m[1] ? m[1] : "";
}

export function normalizeLiveryPayload(input = {}) {
  const car = sanitizeBotText(String(input.car || "").trim()).slice(0, 80);
  const title = sanitizeBotText(String(input.title || input.liveryName || "").trim()).slice(0, 90);
  const rawUrl = String(input.tradingPaintsUrl || input.url || "").trim();
  const seriesRaw = String(input.series || "").trim();
  const finish = sanitizeBotText(String(input.finish || "").trim()).slice(0, 40);
  const mode = sanitizeBotText(String(input.mode || "").trim()).slice(0, 40);
  const notes = sanitizeBotText(String(input.notes || "").trim()).slice(0, 320);
  const files = Array.isArray(input.files)
    ? input.files.map((f) => String(f || "").trim()).filter((f) => /\.(tga|png|psd|mip)$/i.test(f)).slice(0, 6)
    : [];
  const previewUrl = /^https:\/\/[^\s<>]+$/i.test(String(input.previewUrl || "").trim())
    ? String(input.previewUrl).trim()
    : "";

  if (!car && !title) return { valid: false, reason: "missing_car_or_title" };
  if (FORBIDDEN_EXTERNAL_RE.test(`${car} ${title} ${notes}`)) {
    return { valid: false, reason: "forbidden_external_brand" };
  }

  let tradingPaintsUrl = "";
  let tradingPaintsId = "";
  if (rawUrl) {
    if (!TP_URL_RE.test(rawUrl)) {
      return { valid: false, reason: "invalid_trading_paints_url" };
    }
    tradingPaintsUrl = rawUrl;
    tradingPaintsId = extractTradingPaintsId(rawUrl);
  }

  const isImsa = /\b(imsa|gtp|lmp2|endurance|24h|12h|6h|daytona|sebring|watkins)\b/i.test(`${seriesRaw} ${car} ${title}`);
  const series = seriesRaw || (isImsa ? "IMSA" : "GT Sprint");
  const color = isImsa ? COLOR_IMSA : COLOR_GT_SPRINT;

  const dedupeKey = tradingPaintsId
    ? `tp:${tradingPaintsId}`
    : `skin:${slugify(car || "iracing")}:${slugify(title || "livery")}`;

  return {
    valid: true,
    car: car || "iRacing",
    title: title || `Livery ${car}`,
    series,
    color,
    finish,
    mode,
    notes,
    files,
    previewUrl,
    tradingPaintsUrl,
    tradingPaintsId,
    dedupeKey,
  };
}

export function buildLiveryDiscordBody(norm, { isForum = true } = {}) {
  const threadName = `[${norm.series}] ${norm.car} · ${norm.title}`.slice(0, 100);
  const lines = [
    `**Coche:** ${norm.car}`,
    `**Serie:** ${norm.series}`,
    norm.mode || norm.finish ? `**Acabado / Modo:** ${[norm.mode, norm.finish].filter(Boolean).join(" · ")}` : null,
    norm.files.length ? `**Archivos exportados:** ${norm.files.map((f) => `\`${f}\``).join(", ")}` : null,
    norm.tradingPaintsUrl ? `**Trading Paints:** ${norm.tradingPaintsUrl}` : null,
    norm.notes ? `**Notas:** ${norm.notes}` : null,
  ].filter(Boolean);

  const embed = {
    title: `${norm.car} · ${norm.title}`.slice(0, 200),
    description: lines.join("\n"),
    color: norm.color,
    ...(norm.tradingPaintsUrl ? { url: norm.tradingPaintsUrl } : {}),
    ...(norm.previewUrl ? { image: { url: norm.previewUrl } } : {}),
    footer: { text: "skins.muntru.me · Muntrume Motorsport" },
  };

  const messageBody = {
    content: norm.tradingPaintsUrl ? `Nueva livery disponible en Trading Paints: ${norm.tradingPaintsUrl}` : `Nueva livery exportada desde skins.muntru.me`,
    embeds: [embed],
    allowed_mentions: { parse: [] },
  };

  if (isForum) {
    return {
      name: threadName,
      auto_archive_duration: 10080, // 7 days
      message: messageBody,
    };
  }
  return messageBody;
}

export async function publishLiveryToDesigns({
  payload = {},
  env = {},
  api = null,
  store = null,
  dryRun = false,
} = {}) {
  const norm = normalizeLiveryPayload(payload);
  if (!norm.valid) {
    return { ok: false, skipped: true, reason: norm.reason, d1Reads: 0 };
  }

  const channelId = String(env.DISCORD_CH_LIVERIES_SKINS || DESIGNS_CHANNEL_ID).trim();
  if (!channelId || isGeneralChannel(channelId, env)) {
    return { ok: false, skipped: true, reason: "channel_blocked", channelId, d1Reads: 0 };
  }

  const stateMap = (store ? await store.get("liveries_published_map").catch(() => null) : null) || {};
  const existing = stateMap[norm.dedupeKey] || null;
  const contentSig = `${norm.car}|${norm.title}|${norm.tradingPaintsUrl}|${norm.files.join(",")}`;

  if (existing && existing.sig === contentSig) {
    return {
      ok: true,
      skipped: true,
      reason: "duplicate_livery",
      dedupeKey: norm.dedupeKey,
      channelId,
      threadId: existing.threadId || null,
      d1Reads: 0,
    };
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      action: existing ? "update" : "create",
      channelId,
      dedupeKey: norm.dedupeKey,
      normalized: norm,
      d1Reads: 0,
    };
  }

  if (!api) {
    return { ok: false, error: "discord_api_unavailable", d1Reads: 0 };
  }

  // If already published and now updated (e.g. Trading Paints URL added after export), post clean update in thread
  if (existing && existing.threadId) {
    const updateBody = buildLiveryDiscordBody(norm, { isForum: false });
    const res = await api("POST", `/channels/${existing.threadId}/messages`, updateBody);
    if (!res?.ok) {
      return { ok: false, error: "discord_update_failed", status: res?.status || 0, channelId, d1Reads: 0 };
    }
    if (store) {
      stateMap[norm.dedupeKey] = {
        ...existing,
        sig: contentSig,
        tradingPaintsUrl: norm.tradingPaintsUrl,
        updatedAt: new Date().toISOString(),
      };
      await store.put("liveries_published_map", stateMap).catch(() => {});
    }
    return {
      ok: true,
      updated: true,
      channelId,
      threadId: existing.threadId,
      messageId: res.data?.id || null,
      dedupeKey: norm.dedupeKey,
      d1Reads: 0,
    };
  }

  // Create new Forum thread in #designs-and-liveries (with fallback to regular channel message)
  let res = await api("POST", `/channels/${channelId}/threads`, buildLiveryDiscordBody(norm, { isForum: true }));
  let threadId = res?.ok ? String(res.data?.id || "") : "";
  if (!res?.ok && (res?.status === 400 || res?.status === 405)) {
    res = await api("POST", `/channels/${channelId}/messages`, buildLiveryDiscordBody(norm, { isForum: false }));
    threadId = "";
  }
  if (!res?.ok) {
    return { ok: false, error: "discord_post_failed", status: res?.status || 0, channelId, d1Reads: 0 };
  }

  if (store) {
    const entries = Object.entries(stateMap);
    const trimmed = entries.length >= 200 ? Object.fromEntries(entries.slice(-199)) : { ...stateMap };
    trimmed[norm.dedupeKey] = {
      car: norm.car,
      title: norm.title,
      series: norm.series,
      tradingPaintsUrl: norm.tradingPaintsUrl,
      sig: contentSig,
      threadId: threadId || null,
      messageId: String(res.data?.id || ""),
      publishedAt: new Date().toISOString(),
    };
    await store.put("liveries_published_map", trimmed).catch(() => {});
  }

  return {
    ok: true,
    published: true,
    channelId,
    threadId: threadId || null,
    messageId: String(res.data?.id || ""),
    dedupeKey: norm.dedupeKey,
    d1Reads: 0,
  };
}
