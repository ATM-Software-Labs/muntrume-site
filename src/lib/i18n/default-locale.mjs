/**
 * Muntrume Motorsport · Default Locale Resolver (`en` by default).
 *
 * Ignores `navigator.language` unless the user has explicitly saved a manual preference.
 */

export const DEFAULT_LOCALE = "en";
export const SUPPORTED_LOCALES = Object.freeze(["en", "es", "fr", "de", "it", "pt"]);
export const LOCALE_STORAGE_KEY = "mmt_locale";

export function resolveLocale({ savedLocale = null } = {}) {
  const clean = String(savedLocale || "").trim().toLowerCase().slice(0, 2);
  if (clean && SUPPORTED_LOCALES.includes(clean)) {
    return clean;
  }
  return DEFAULT_LOCALE;
}

export function buildPrereleaseTag(baseVersion = "1.0.0", betaNumber = 1) {
  const v = String(baseVersion || "1.0.0").replace(/^v/i, "").trim();
  const n = Math.max(1, Math.floor(Number(betaNumber) || 1));
  return `v${v}-beta.${n}`;
}
