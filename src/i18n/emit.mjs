import { writeFileSync } from "node:fs";
import { dict } from "./dict.mjs";

const langs = ["en", "ca", "fr", "pt", "it", "de"];
for (const lang of langs) {
  const out = {};
  for (const [key, value] of Object.entries(dict)) {
    const direct = value && typeof value[lang] === "string" ? value[lang] : "";
    const fallback = value && typeof value.en === "string" ? value.en : "";
    if (!direct) {
      if (lang === "en") throw new Error(`Missing ${lang} for ${key}`);
      if (!fallback) continue;
      out[key] = fallback;
      continue;
    }
    out[key] = direct;
  }
  writeFileSync(new URL(`../../public/assets/i18n/${lang}.json`, import.meta.url), JSON.stringify(out));
}
writeFileSync(new URL("../../public/assets/i18n/es.json", import.meta.url), "{}\n");
console.log(`[i18n] ${Object.keys(dict).length} keys → en, ca, fr, pt, it, de`);
