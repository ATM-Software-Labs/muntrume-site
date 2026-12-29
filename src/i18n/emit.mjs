import { writeFileSync } from "node:fs";
import { dict } from "./dict.mjs";

const langs = ["en", "ca", "fr", "pt", "it", "de"];
for (const lang of langs) {
  const out = {};
  for (const [key, value] of Object.entries(dict)) {
    if (!value || typeof value[lang] !== "string" || !value[lang]) {
      // EN is mandatory; CA/FR may be missing (the Spanish HTML stays as the fallback).
      if (lang !== "en") continue;
      throw new Error(`Missing ${lang} for ${key}`);
    }
    out[key] = value[lang];
  }
  writeFileSync(new URL(`../../public/assets/i18n/${lang}.json`, import.meta.url), JSON.stringify(out));
}
writeFileSync(new URL("../../public/assets/i18n/es.json", import.meta.url), "{}\n");
console.log(`[i18n] ${Object.keys(dict).length} keys → en, ca, fr`);
