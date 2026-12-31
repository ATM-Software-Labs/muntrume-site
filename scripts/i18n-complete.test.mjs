import test from "node:test";
import assert from "node:assert/strict";
import { dict } from "../src/i18n/dict.mjs";

const LANGS = ["en", "ca", "fr", "pt", "it", "de"];

test("every i18n key has a non-empty string in en, ca, fr, pt, it and de", () => {
  const missing = [];
  for (const [key, value] of Object.entries(dict)) {
    for (const lang of LANGS) {
      const text = value && typeof value[lang] === "string" ? value[lang].trim() : "";
      if (!text) missing.push(key + ":" + lang);
    }
    if (value && Object.prototype.hasOwnProperty.call(value, "es")) {
      const es = typeof value.es === "string" ? value.es.trim() : "";
      if (!es) missing.push(key + ":es");
    }
  }
  assert.equal(missing.length, 0, "missing i18n keys:\n" + missing.slice(0, 40).join("\n"));
});
