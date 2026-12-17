import test from "node:test";
import assert from "node:assert/strict";
import { resolveInteractionLang, resolveMessageLang, ui, mentionFallbackReply, withReplyTimeout, SUPPORTED_LANGS } from "../../workers/muntru-bot/lang.mjs";

test("lang: es / en / ca by explicit option > preference > locale > guild_locale > es", () => {
  assert.deepEqual([...SUPPORTED_LANGS], ["es", "en", "ca"]);
  assert.equal(resolveInteractionLang({ locale: "en-US" }), "en");
  assert.equal(resolveInteractionLang({ locale: "ca" }), "ca");
  assert.equal(resolveInteractionLang({ locale: "es-419" }), "es");
  assert.equal(resolveInteractionLang({ locale: "fr", guild_locale: "en-GB" }), "en");
  assert.equal(resolveInteractionLang({ locale: "de", guild_locale: "ja" }), "es");
  assert.equal(resolveInteractionLang({}), "es");
  assert.equal(resolveInteractionLang({ locale: "en-US", muntruPrefs: { lang: "ca" } }), "ca");
  assert.equal(resolveMessageLang({ prefs: { lang: "en" }, detected: "ca", locale: "es-ES" }), "en");
  assert.equal(resolveMessageLang({ detected: "ca", locale: "en-US" }), "ca");
  assert.equal(resolveMessageLang({ detected: "zz", locale: null }), "es");
});

test("lang: clean deterministic fallback (no FAQ menu, no greeting) and short timeouts", async () => {
  assert.match(ui("staffOnly", "en"), /^Staff only/);
  assert.equal(ui("staffOnly", "xx"), ui("staffOnly", "es"));
  const es = mentionFallbackReply("es", "https://muntru.me/");
  assert.match(es, /^Ahora mismo no tengo una respuesta fiable/);
  assert.match(es, /<https:\/\/muntru\.me\/setups\/>/);
  assert.match(mentionFallbackReply("ca"), /^Ara mateix/);
  assert.equal(mentionFallbackReply("fr"), mentionFallbackReply("es"));
  assert.doesNotMatch(es, /FAQ|hola|hello/i);
  assert.equal(await withReplyTimeout(() => new Promise(() => {}), 20), null);
  assert.equal(await withReplyTimeout(() => { throw new Error("x"); }, 20), null);
  assert.equal(await withReplyTimeout(async () => "ok", 50), "ok");
});
