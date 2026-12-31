/**
 * Muntru Bot · Discord Embed Thumbnail Sanitizer (0 Cloudflare D1 reads).
 *
 * Prevents broken thumbnail boxes in Discord ("No se ha podido cargar la imagen") on
 * Garage 61 team record embeds (Track, Car, Team, Old/New, Open Ranking) and Race Control
 * webhooks:
 * - Strictly validates HTTPS URL format and rejects empty, SVG, expiring S3/Backblaze, or
 *   broken Garage 61 proxy image URLs.
 * - Optional bounded HEAD probe verifying 2xx + raster image/* Content-Type.
 * - If invalid or unreachable, OMITS `thumbnail` completely (or uses a build-verified static
 *   raster fallback ONLY when explicitly provided and verified).
 */

export const VERIFIED_STATIC_FALLBACK_ICON = "https://muntru.me/assets/img/logo-128.png";

const EXPIRING_OR_BAD_THUMB_RE =
  /X-Amz-Expires=|X-Amz-Signature=|X-Amz-Credential=|backblazeb2\.com|\.svg(?:\?|#|$)|\/api\/.*\/image/i;
const GARAGE61_EMBED_RE =
  /garage61\.net|open\s+ranking|team\s+record|r[eé]cord\s+de\s+equipo/i;
const GARAGE61_RECORD_FIELDS = new Set(["track", "car", "team", "old", "new"]);

/**
 * Returns true if the embed looks like a Garage 61 team record / ranking embed
 * (e.g. Track, Car, Team, Old, New, Open Ranking).
 */
export function isGarage61RecordEmbed(embed) {
  if (!embed || typeof embed !== "object") return false;
  const hay = [
    embed.title,
    embed.description,
    embed.url,
    embed.author && embed.author.name,
    embed.footer && embed.footer.text,
  ]
    .filter(Boolean)
    .join(" ");
  if (GARAGE61_EMBED_RE.test(hay)) return true;

  const fields = Array.isArray(embed.fields) ? embed.fields : [];
  let matchedFieldCount = 0;
  for (const f of fields) {
    const n = String((f && f.name) || "")
      .trim()
      .toLowerCase()
      .replace(/[:*`]/g, "");
    if (GARAGE61_RECORD_FIELDS.has(n)) matchedFieldCount += 1;
    if (f && typeof f.value === "string" && GARAGE61_EMBED_RE.test(f.value)) return true;
  }
  return matchedFieldCount >= 3;
}

/**
 * Synchronous strict URL validation for Discord embed thumbnails.
 * Rejects empty strings, non-HTTPS URLs, SVGs, expiring presigned URLs, and invalid hosts.
 */
export function isValidThumbnailUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s || s.length > 2048) return false;
  if (!/^https:\/\//i.test(s)) return false;
  if (EXPIRING_OR_BAD_THUMB_RE.test(s)) return false;
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Bounded async HEAD probe confirming the remote thumbnail responds 2xx with a raster image/* MIME.
 */
export async function probeThumbnailHead(url, { fetchImpl = globalThis.fetch, timeoutMs = 2500 } = {}) {
  if (!isValidThumbnailUrl(url)) return false;
  if (typeof fetchImpl !== "function") return false;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timer;
  try {
    if (ctrl) timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetchImpl(url, {
      method: "HEAD",
      redirect: "follow",
      signal: ctrl ? ctrl.signal : undefined,
      headers: { "User-Agent": "MuntruBot-EmbedGuard/1.0" },
    });
    if (!res || !res.ok) return false;
    const ct = String((res.headers && res.headers.get && res.headers.get("content-type")) || "").toLowerCase();
    if (!ct) return true; // some CDNs omit content-type on HEAD
    if (ct.includes("svg")) return false;
    return ct.startsWith("image/");
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Pure synchronous thumbnail sanitization (zero network I/O).
 * If `thumbnail.url` is empty or invalid, omits `thumbnail` completely (or sets `fallbackUrl`
 * if provided and syntactically valid). Never mutates the original embed object.
 */
export function sanitizeEmbedThumbnailSync(embed, { fallbackUrl = null } = {}) {
  if (!embed || typeof embed !== "object") return { changed: false, embed };
  const hasThumbProp = Object.prototype.hasOwnProperty.call(embed, "thumbnail");
  const curUrl = embed.thumbnail && typeof embed.thumbnail.url === "string" ? embed.thumbnail.url.trim() : "";

  if (!hasThumbProp && !curUrl) return { changed: false, embed };

  if (isValidThumbnailUrl(curUrl)) {
    return { changed: false, embed };
  }

  const next = { ...embed };
  if (fallbackUrl && isValidThumbnailUrl(fallbackUrl)) {
    next.thumbnail = { url: fallbackUrl };
  } else {
    delete next.thumbnail;
  }
  return { changed: true, embed: next };
}

/**
 * Async thumbnail sanitization with optional HEAD verification.
 * When `probeHead` is true and the URL fails HEAD or returns non-image content,
 * `thumbnail` is omitted completely (or replaced with verified `fallbackUrl`).
 */
export async function sanitizeEmbedThumbnail(
  embed,
  { probeHead = true, fallbackUrl = null, fetchImpl = globalThis.fetch, timeoutMs = 2500 } = {},
) {
  if (!embed || typeof embed !== "object") return { changed: false, embed };
  const hasThumbProp = Object.prototype.hasOwnProperty.call(embed, "thumbnail");
  const curUrl = embed.thumbnail && typeof embed.thumbnail.url === "string" ? embed.thumbnail.url.trim() : "";

  if (!hasThumbProp && !curUrl) return { changed: false, embed };

  let valid = isValidThumbnailUrl(curUrl);
  if (valid && probeHead) {
    valid = await probeThumbnailHead(curUrl, { fetchImpl, timeoutMs });
  }
  if (valid) return { changed: false, embed };

  const next = { ...embed };
  if (fallbackUrl && isValidThumbnailUrl(fallbackUrl)) {
    const fbOk = probeHead ? await probeThumbnailHead(fallbackUrl, { fetchImpl, timeoutMs }) : true;
    if (fbOk) {
      next.thumbnail = { url: fallbackUrl };
      return { changed: curUrl !== fallbackUrl, embed: next };
    }
  }
  delete next.thumbnail;
  return { changed: true, embed: next };
}

/**
 * Sanitizes every embed in an array, returning `{ changed, embeds }`.
 */
export async function sanitizeEmbedsArray(embeds, opts = {}) {
  if (!Array.isArray(embeds) || embeds.length === 0) return { changed: false, embeds: embeds || [] };
  let anyChanged = false;
  const out = [];
  for (const emb of embeds) {
    const res = await sanitizeEmbedThumbnail(emb, opts);
    if (res.changed) anyChanged = true;
    out.push(res.embed);
  }
  return { changed: anyChanged, embeds: out };
}
