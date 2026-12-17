/**
 * Muntru Bot · reply language for interactions (es / en / ca, fallback es). Pure, 0 D1 reads, no storage writes.
 *
 * Priority: explicit command option (idioma / language / lang) -> saved user preference (assistant profile kept in
 * DO / isolate memory, passed as interaction.muntruPrefs) -> interaction.locale -> interaction.guild_locale -> "es".
 * Locales are mapped: ca / ca-ES -> ca · en / en-US / en-GB -> en · es / es-ES / es-419 -> es.
 */
import { normalizeLocale, explicitLangOption, pickLang } from "../../scripts/assistant/core.mjs";

export { normalizeLocale, explicitLangOption, pickLang };
export const SUPPORTED_LANGS = Object.freeze(["es", "en", "ca"]);

export function resolveInteractionLang(interaction, { prefs = null } = {}) {
  const p = prefs || (interaction && interaction.muntruPrefs) || null;
  return explicitLangOption(interaction)
    || normalizeLocale(p && p.lang)
    || normalizeLocale(interaction && interaction.locale)
    || normalizeLocale(interaction && interaction.guild_locale)
    || "es";
}

/** Short shared UI strings for interactive replies (one language per reply, no greetings or sign-offs). */
export const UI = Object.freeze({
  staffOnly: { es: "Solo el staff puede usar esto.", en: "Staff only.", ca: "Només l'staff pot fer servir això." },
  adminOnly: { es: "Solo administradores pueden usar `/anunciar`.", en: "Administrators only (`/anunciar`).", ca: "Només administradors poden fer servir `/anunciar`." },
  cooldown: { es: "Espera unos segundos antes de repetir.", en: "Wait a few seconds before repeating.", ca: "Espera uns segons abans de repetir." },
  error: { es: "No se pudo completar la acción. Inténtalo de nuevo.", en: "The action could not be completed. Try again.", ca: "No s'ha pogut completar l'acció. Torna-ho a provar." },
  busy: { es: "Procesando…", en: "Working…", ca: "Processant…" },
});

/** Text of a UI key in the resolved language. */
export function ui(key, lang) {
  return pickLang(lang, UI[key] || {});
}
