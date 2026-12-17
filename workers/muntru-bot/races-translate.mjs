/**
 * Muntru Bot · Discreet "translate" button for #races posts (0 D1 reads, no storage).
 *
 * Public #races messages stay in Spanish. Each result reply / motivation post carries ONE small secondary button
 * (globe + "EN"). Pressing it answers ONLY the person who pressed it (ephemeral) with the same phrase in English,
 * or in Catalan when that person's Discord client locale is Catalan. A Spanish locale also gets English, because the
 * Spanish text is already public and the button exists to read the phrase in another language.
 * The phrase is identified from the public message text itself, so no state is stored and older bot replies work too.
 */
import { normalizeLocale } from "../../scripts/assistant/core.mjs";

// Phrase tables are read lazily (race-phrases / races-motivation import this module to attach the button).
let TABLES = null;
async function loadTables() {
  if (TABLES) return TABLES;
  const [{ RESULT_PHRASES }, { PHRASES }] = await Promise.all([import("./race-phrases.mjs"), import("./races-motivation.mjs")]);
  TABLES = { RESULT_PHRASES, PHRASES };
  return TABLES;
}

export const RACES_TRANSLATE_ID = "races_tr";
export const EPHEMERAL = 64;

/** Older bot phrases no longer in the rotation (kept so recent replies can still be translated). */
const LEGACY_PHRASES = [
  { es: "Sin dramas y con datos nuevos. Buena base para la próxima.", en: "No drama, and new data. A good base for the next one.", ca: "Sense drames i amb dades noves. Bona base per a la pròxima." },
];

export function racesTranslateButton() {
  return { type: 2, style: 2, custom_id: RACES_TRANSLATE_ID, label: "EN", emoji: { name: "\u{1F310}" } };
}

const isTranslateButton = (c) => c && String(c.custom_id || "") === RACES_TRANSLATE_ID;

/**
 * Adds the single translate button without breaking existing components.
 * - already present -> unchanged; empty -> one new row.
 * - last row is a button row with < 5 items -> appended there; otherwise a new row (max 5 rows; if full, unchanged).
 */
export function withRacesTranslateButton(components) {
  const rows = Array.isArray(components) ? components.map((r) => ({ ...r, components: Array.isArray(r.components) ? r.components.slice() : [] })) : [];
  if (rows.some((r) => r.components.some(isTranslateButton))) return rows;
  const btn = racesTranslateButton();
  if (!rows.length) return [{ type: 1, components: [btn] }];
  const last = rows[rows.length - 1];
  const onlyButtons = last.components.every((c) => c && c.type === 2);
  if (onlyButtons && last.components.length < 5) { last.components.push(btn); return rows; }
  if (rows.length < 5) { rows.push({ type: 1, components: [btn] }); return rows; }
  return rows;
}

function allPhraseSets({ RESULT_PHRASES, PHRASES: MOTIVATION_PHRASES }) {
  const out = [];
  for (const outcome of Object.keys(RESULT_PHRASES)) out.push(RESULT_PHRASES[outcome]);
  out.push(MOTIVATION_PHRASES);
  for (const l of LEGACY_PHRASES) out.push({ es: [l.es], en: [l.en], ca: [l.ca] });
  return out;
}

/** Finds phrases (async: loads the phrase tables on demand). (in any language) contained in a message and returns their { es, en, ca } variants, in order of appearance. */
function findWith(tables, content) {
  const text = String(content || "");
  const hits = [];
  for (const set of allPhraseSets(tables)) {
    const n = Math.max(...["es", "en", "ca"].map((l) => (Array.isArray(set[l]) ? set[l].length : 0)));
    for (let i = 0; i < n; i++) {
      for (const l of ["es", "en", "ca"]) {
        const phrase = set[l] && set[l][i];
        if (!phrase) continue;
        const at = text.indexOf(phrase);
        if (at >= 0) {
          hits.push({ at, v: { es: (set.es && set.es[i]) || phrase, en: (set.en && set.en[i]) || phrase, ca: (set.ca && set.ca[i]) || phrase } });
          break;
        }
      }
    }
  }
  hits.sort((a, b) => a.at - b.at);
  const seen = new Set();
  return hits.map((h) => h.v).filter((v) => (seen.has(v.es) ? false : (seen.add(v.es), true)));
}

/** Language of the ephemeral translation: Catalan only when the presser's client locale is Catalan; otherwise English. */
export function racesTranslateLang(interaction) {
  return normalizeLocale(interaction && interaction.locale) === "ca" ? "ca" : "en";
}

const NONE = {
  en: "No translation is available for this message.",
  ca: "No hi ha traducció disponible per a aquest missatge.",
};

/** Handles the button press. Returns an interaction response (ephemeral) or null when it is not our button. */
export async function handleRacesTranslateInteraction(interaction) {
  if (!interaction || interaction.type !== 3) return null;
  if (String((interaction.data && interaction.data.custom_id) || "") !== RACES_TRANSLATE_ID) return null;
  const lang = racesTranslateLang(interaction);
  const msg = interaction.message || {};
  const phrases = findWith(await loadTables(), msg.content);
  const content = phrases.length ? phrases.map((v) => v[lang] || v.en).join("\n") : NONE[lang];
  return { type: 4, data: { flags: EPHEMERAL, content: content.slice(0, 1900), allowed_mentions: { parse: [] } } };
}

export async function findRacesPhrases(content) { return findWith(await loadTables(), content); }
