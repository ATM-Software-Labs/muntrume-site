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

/** Language of a free-text message: explicit user/app preference -> text detection -> Discord locale -> "es". */
export function resolveMessageLang({ prefs = null, detected = null, locale = null } = {}) {
  return normalizeLocale(prefs && prefs.lang) || normalizeLocale(detected) || normalizeLocale(locale) || "es";
}

/** Deterministic one-line answer when the conversational engine fails or times out (no FAQ menu, no greeting). */
export const MENTION_FALLBACK = Object.freeze({
  es: "Ahora mismo no tengo una respuesta fiable. Datos de la semana: `/semana` · setups: <{origin}/setups/>.",
  en: "I don't have a reliable answer right now. This week: `/semana` · setups: <{origin}/setups/>.",
  ca: "Ara mateix no tinc una resposta fiable. Dades de la setmana: `/semana` · setups: <{origin}/setups/>.",
});

export function mentionFallbackReply(lang = "es", origin = "https://muntru.me") {
  const site = String(origin || "https://muntru.me").replace(/\/+$/, "");
  return pickLang(SUPPORTED_LANGS.includes(lang) ? lang : "es", MENTION_FALLBACK).replace("{origin}", site);
}

export const REPLY_TIMEOUT_MS = 8000;

/** Runs fn with a hard timeout. Resolves to null on timeout or error (callers then use the deterministic fallback). */
export async function withReplyTimeout(fn, ms = REPLY_TIMEOUT_MS) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn), new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); })]);
  } catch {
    return null;
  } finally { clearTimeout(timer); }
}
