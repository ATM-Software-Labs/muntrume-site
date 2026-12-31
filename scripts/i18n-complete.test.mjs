import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dict } from "../src/i18n/dict.mjs";

const LANGS = ["en", "ca", "fr", "pt", "it", "de"];
const ALL = ["es", ...LANGS];
const PAGES = [
  ["/", "_site/index.html"],
  ["/join/", "_site/join/index.html"],
  ["/about/", "_site/about/index.html"],
];
const NAV_KEYS = ["nav.home", "nav.motorsport", "nav.community", "nav.about", "nav.products"];
const EN_NAV = ["HOME", "MOTORSPORT", "COMMUNITY", "ABOUT", "PRODUCTS"];

function textFor(key, lang, htmlFallback) {
  if (lang === "es") return htmlFallback;
  const entry = dict[key];
  return entry && typeof entry[lang] === "string" ? entry[lang] : "";
}

function extractNavLabels(html) {
  const labels = [];
  const re = /class="nav-label"[^>]*data-i18n="([^"]+)"[^>]*>([^<]*)</g;
  let m;
  while ((m = re.exec(html))) labels.push({ key: m[1], text: m[2].trim() });
  const re2 = /data-i18n="([^"]+)"[^>]*class="nav-label"[^>]*>([^<]*)</g;
  while ((m = re2.exec(html))) labels.push({ key: m[1], text: m[2].trim() });
  return labels;
}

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

test("chrome keys exist for nav, cookies, footer and AI widget", () => {
  const needed = [
    ...NAV_KEYS,
    "cookie.title", "cookie.accept", "cookie.reject", "cookie.config",
    "ai.widget.sub", "ai.open", "ft.col.start", "ft.forum", "ft.node.eu",
  ];
  for (const key of needed) {
    assert.ok(dict[key], "missing chrome key " + key);
    for (const lang of LANGS) assert.ok(String(dict[key][lang] || "").trim(), key + ":" + lang);
  }
});

test("built HTML of /, /join/ and /about/ has translated nav in every language", { skip: !existsSync("_site/index.html") }, () => {
  for (const [route, file] of PAGES) {
    assert.ok(existsSync(file), "missing built page " + route);
    const html = readFileSync(file, "utf8");
    const labels = extractNavLabels(html);
    assert.ok(labels.length >= 5, route + " is missing nav labels");
    for (const lang of ALL) {
      const rendered = labels.map((row) => textFor(row.key, lang, row.text).toUpperCase());
      if (lang === "es") {
        for (const leftover of EN_NAV) {
          assert.equal(rendered.includes(leftover), false, route + " ES still shows English nav label " + leftover);
        }
        assert.ok(rendered.includes("INICIO"), route + " ES nav should say Inicio");
        assert.ok(rendered.includes("PRODUCTOS"), route + " ES nav should say Productos");
      } else if (lang === "en") {
        assert.ok(rendered.includes("HOME"), route + " EN nav should say Home");
        assert.ok(rendered.includes("PRODUCTS"), route + " EN nav should say Products");
      } else {
        for (const key of NAV_KEYS) {
          const expected = String(dict[key][lang] || "").toUpperCase();
          const english = String(dict[key].en || "").toUpperCase();
          assert.ok(rendered.includes(expected), route + " " + lang + " missing nav label " + expected);
          if (expected !== english) {
            assert.equal(rendered.includes(english), false, route + " " + lang + " still shows English nav label " + english);
          }
        }
      }
    }
    assert.match(html, /data-i18n="cookie\.accept"/);
    assert.match(html, /data-i18n="ft\.col\.start"/);
    if (route === "/") assert.match(html, /data-i18n="ai\.widget\.sub"/);
  }
});
