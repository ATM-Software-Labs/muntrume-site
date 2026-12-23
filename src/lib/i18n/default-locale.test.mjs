import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LOCALE, buildPrereleaseTag, resolveLocale } from "./default-locale.mjs";

test("resolveLocale defaults to English unless user saved a supported locale", () => {
  assert.equal(DEFAULT_LOCALE, "en");
  assert.equal(resolveLocale({}), "en");
  assert.equal(resolveLocale({ savedLocale: "" }), "en");
  assert.equal(resolveLocale({ savedLocale: "xx" }), "en");
  assert.equal(resolveLocale({ savedLocale: "es" }), "es");
});

test("buildPrereleaseTag formats v*-beta.N tags", () => {
  assert.equal(buildPrereleaseTag("1.0.0", 1), "v1.0.0-beta.1");
  assert.equal(buildPrereleaseTag("v1.2.0", 3), "v1.2.0-beta.3");
});
