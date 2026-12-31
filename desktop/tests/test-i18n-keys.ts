import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { I18nManager, REQUIRED_LOCALES } from "../src/i18n/i18n-manager.ts";

const localesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "locales");
const langs = ["es", "ca", "en", "fr", "pt", "it", "de"] as const;

console.log("➡️  i18n 7 idiomas, claves completas...");

assert.deepEqual([...REQUIRED_LOCALES].sort(), [...langs].sort());

const dicts: Record<string, Record<string, string>> = {};
for (const lang of langs) {
  dicts[lang] = JSON.parse(readFileSync(join(localesDir, `${lang}.json`), "utf8"));
}

const baseKeys = Object.keys(dicts.es).sort();
assert.ok(baseKeys.length >= 80, "El catálogo debe cubrir la UI visible");

for (const lang of langs) {
  const keys = Object.keys(dicts[lang]).sort();
  assert.deepEqual(keys, baseKeys, `Faltan o sobran claves en ${lang}`);
  for (const key of baseKeys) {
    const value = dicts[lang][key];
    assert.equal(typeof value, "string");
    assert.ok(value.trim().length > 0, `${lang}.${key} vacío`);
  }
}

const i18n = I18nManager.getInstance();
i18n.setLocale("ca");
assert.equal(i18n.t("nav.telemetry"), "Telemetria");
i18n.setLocale("en");
assert.equal(i18n.t("nav.settings"), "Settings");
i18n.setLocale("de");
assert.equal(i18n.t("tel.race"), "Rennen");
i18n.setLocale("es");
assert.equal(i18n.t("spotter.clear"), "PISTA DESPEJADA");

const englishLeftovers = ["Settings", "Waiting for iRacing", "Interface language"];
for (const lang of ["es", "ca", "fr", "pt", "it", "de"] as const) {
  const values = Object.values(dicts[lang]);
  for (const leftover of englishLeftovers) {
    assert.equal(values.includes(leftover), false, `${lang} deja '${leftover}' en inglés`);
  }
}

console.log("   ✅ i18n: ES/CA/EN/FR/PT/IT/DE sin claves ausentes.");
