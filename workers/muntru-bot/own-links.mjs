/**
 * Muntru Bot · Prefer own-domain links (muntru.me and trujillomingorance.com) when an equivalent page exists.
 * Verified HTTP 200 on 2026-12-31: /, /setups/, /calendar/, /bop/, /tracks/, /noticias/, /overlay/,
 * /overlay/brands/, /endurance/, /join/, /docs/, /guides/, /recursos/, skins.muntru.me, bot.muntru.me.
 * Do not emit /newsletter/ or /blog/ (both 404). Newsletter lives at /noticias/#newsletter.
 */

export const SITE_ORIGIN = "https://muntru.me";
export const OWN_HOSTS = Object.freeze([
  "muntru.me",
  "skins.muntru.me",
  "bot.muntru.me",
  "ai.muntru.me",
  "support.muntru.me",
  "trujillomingorance.com",
  "www.trujillomingorance.com",
  "ai.trujillomingorance.com",
]);

export const OWN_PAGES = Object.freeze({
  site: SITE_ORIGIN + "/",
  setups: SITE_ORIGIN + "/setups/",
  calendar: SITE_ORIGIN + "/calendar/",
  bop: SITE_ORIGIN + "/bop/",
  tracks: SITE_ORIGIN + "/tracks/",
  news: SITE_ORIGIN + "/noticias/",
  newsletter: SITE_ORIGIN + "/noticias/#newsletter",
  overlay: SITE_ORIGIN + "/overlay/",
  brands: SITE_ORIGIN + "/overlay/brands/",
  endurance: SITE_ORIGIN + "/endurance/",
  skins: "https://skins.muntru.me/",
  join: SITE_ORIGIN + "/join/",
  docs: SITE_ORIGIN + "/docs/",
  guides: SITE_ORIGIN + "/guides/",
  resources: SITE_ORIGIN + "/recursos/",
  bot: "https://bot.muntru.me/",
  studio: "https://trujillomingorance.com/",
});

export function hostOf(url) {
  try { return new URL(String(url || "")).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

export function isOwnUrl(url) {
  const host = hostOf(url);
  return Boolean(host) && OWN_HOSTS.some((h) => host === h.replace(/^www\./, "") || host.endsWith("." + h.replace(/^www\./, "")));
}

/**
 * Maps an external URL to an own-domain equivalent when one exists.
 * Official iRacing news is mirrored on /noticias/; track/setup/BoP/calendar pages live on muntru.me.
 * YouTube / Garage 61 / Reddit stay external (no equivalent page).
 */
export function preferOwnUrl(url, { title = "", origin = SITE_ORIGIN } = {}) {
  const raw = String(url || "").trim();
  if (!raw) return OWN_PAGES.site;
  if (isOwnUrl(raw)) return raw;
  const site = String(origin || SITE_ORIGIN).replace(/\/+$/, "");
  const blob = (raw + " " + title).toLowerCase();
  let path = "";
  try { path = new URL(raw).pathname.toLowerCase(); } catch { path = raw.toLowerCase(); }

  if (/iracing\.com/.test(blob) && (/\/news\b|\/special-event|this week|novedad|noticia/.test(blob) || /\/\d{4}\/\d{2}\//.test(path))) {
    return site + "/noticias/";
  }
  if (/\/tracks?\b|circuit|raceway|speedway/.test(blob) && /iracing\.com/.test(blob)) return site + "/tracks/";
  if (/\bbop\b|balance of performance/.test(blob)) return site + "/bop/";
  if (/\bsetups?\b/.test(blob) && !/garage61/.test(blob)) return site + "/setups/";
  if (/\bcalendar|schedule|season/.test(blob) && /iracing\.com/.test(blob)) return site + "/calendar/";
  if (/tradingpaints|iracing\.com\/.*paint|livery|skin/.test(blob)) return "https://skins.muntru.me/";
  return raw;
}

/** Rewrites a radar/news item so Discord posts the own-domain URL when an equivalent exists. */
export function preferOwnItem(item, origin = SITE_ORIGIN) {
  if (!item || typeof item !== "object") return item;
  const next = preferOwnUrl(item.url, { title: item.title || "", origin });
  if (next === item.url) return item;
  return { ...item, url: next, sourceUrl: item.url };
}
