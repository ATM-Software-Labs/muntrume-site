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

assert.equal(dicts.es["fuel.laps_left"], "Vueltas restantes");
assert.equal(dicts.de["fuel.laps_left"], "Runden übrig");
assert.equal(dicts.fr["widget.standings"], "Classement");
assert.equal(dicts.es["overlay.gap_int"], "Hueco/Int");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const overlaySources = [
  "src/irsdk/overlay-renderer.ts",
  "src/studio-controls.ts",
  "index.html",
];
const forbidden = [
  "LAPS LEFT",
  "Laps left",
  "PER LAP",
  "Per lap",
  "TO FINISH",
  "To finish",
  "Click-Through",
  "GAP/INT",
  ">USAGE<",
  ">REFUEL<",
  ">Presets<",
  "BRAKE BIAS",
  ">GREEN<",
  "BLACK FLAG",
  "MEATBALL",
];
for (const rel of overlaySources) {
  const src = readFileSync(join(root, rel), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  for (const literal of forbidden) {
    assert.equal(src.includes(literal), false, `${rel} deja el literal visible '${literal}'`);
  }
}

const fuelSrc = readFileSync(join(root, "src/irsdk/overlay-renderer.ts"), "utf8");
assert.equal(fuelSrc.includes('ot("fuel.laps_left"'), true, "El widget de combustible debe usar claves i18n");
assert.equal(/\blaps\b/.test(fuelSrc) && fuelSrc.includes("} laps`"), false, "El combustible no debe dejar 'laps' sin traducir");

console.log("   ✅ i18n: ES/CA/EN/FR/PT/IT/DE sin claves ausentes ni literales de overlay.");
