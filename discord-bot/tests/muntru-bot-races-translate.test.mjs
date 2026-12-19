import test from "node:test";
import assert from "node:assert/strict";
import {
  RACES_TRANSLATE_ID, racesTranslateButton, withRacesTranslateButton, findRacesPhrases, racesTranslateLang, handleRacesTranslateInteraction,
} from "../../workers/muntru-bot/races-translate.mjs";
import { RESULT_PHRASES, catchUpRacePhrases, RESULT_BOT_IDS } from "../../workers/muntru-bot/race-phrases.mjs";
import { maybeSendRacesMotivation, PHRASES } from "../../workers/muntru-bot/races-motivation.mjs";
import { resolveInteractionLang } from "../../workers/muntru-bot/lang.mjs";

const countButtons = (components) => (components || []).reduce((n, r) => n + (r.components || []).filter((c) => c.custom_id === RACES_TRANSLATE_ID).length, 0);

test("translate button: single discreet secondary button, keeps existing components intact", () => {
  const b = racesTranslateButton();
  assert.equal(b.style, 2); assert.equal(b.label, "EN"); assert.equal(b.emoji.name, "\u{1F310}");
  assert.equal(countButtons(withRacesTranslateButton([])), 1);
  const link = { type: 1, components: [{ type: 2, style: 5, label: "Web", url: "https://muntru.me/" }] };
  const withLink = withRacesTranslateButton([link]);
  assert.deepEqual(withLink[0].components[0], link.components[0], "existing link button untouched");
  assert.equal(countButtons(withLink), 1);
  const select = { type: 1, components: [{ type: 3, custom_id: "pick", options: [{ label: "a", value: "a" }] }] };
  const withSelect = withRacesTranslateButton([select]);
  assert.deepEqual(withSelect[0], select, "select row untouched");
  assert.equal(withSelect.length, 2); assert.equal(countButtons(withSelect), 1);
  assert.equal(countButtons(withRacesTranslateButton(withSelect)), 1, "idempotent");
  const full = { type: 1, components: Array.from({ length: 5 }, (_, i) => ({ type: 2, style: 2, custom_id: "b" + i })) };
  const withFull = withRacesTranslateButton([full]);
  assert.equal(withFull[0].components.length, 5); assert.equal(withFull.length, 2);
});

test("button press: ephemeral reply with the same phrase in English; Catalan only for a Catalan client locale", async () => {
  const content = "<@1> · **P16/30** · Monza GP\nRemontada de las buenas. A guardar esta referencia de setup.";
  const press = (locale) => handleRacesTranslateInteraction({ type: 3, locale, guild_locale: "es-ES", data: { custom_id: RACES_TRANSLATE_ID }, message: { content } });
  const en = await press("en-US");
  assert.equal(en.type, 4); assert.equal(en.data.flags, 64, "ephemeral: only the presser sees it");
  assert.equal(en.data.content, "Proper climb through the field. Save that setup reference.");
  assert.equal((await press("es-ES")).data.content, "Proper climb through the field. Save that setup reference.", "Spanish locale: English, the useful alternative");
  assert.equal((await press(undefined)).data.content, "Proper climb through the field. Save that setup reference.");
  assert.equal((await press("ca")).data.content, "Remuntada de les bones. Guardeu aquesta referència de setup.");
  assert.equal(await handleRacesTranslateInteraction({ type: 3, data: { custom_id: "other" } }), null);
  assert.equal(await handleRacesTranslateInteraction({ type: 2, data: { name: "semana" } }), null);
});

test("every Spanish result phrase has an English and Catalan equivalent", async () => {
  for (const o of Object.values(RESULT_PHRASES)) {
    for (const p of o.es) {
      const [v] = await findRacesPhrases(p);
      assert.ok(v && o.en.includes(v.en), "en for: " + p);
      assert.ok(o.ca.includes(v.ca), "ca for: " + p);
    }
  }
});

test("weekly #races sessions post: all session phrases translated in order", async () => {
  const content = "**Sesiones**\n1. NEC\n   _" + PHRASES.es[0] + "_\n2. GT\n   _" + PHRASES.es[1] + "_";
  const r = await handleRacesTranslateInteraction({ type: 3, locale: "en-GB", data: { custom_id: RACES_TRANSLATE_ID }, message: { content } });
  assert.equal(r.data.content, PHRASES.en[0] + "\n" + PHRASES.en[1]);
});

test("EN button on an already-published message works without interaction token or stored state", async () => {
  const content = "**Sesiones**\n1. NEC\n   _" + PHRASES.es[2] + "_";
  const r = await handleRacesTranslateInteraction({ type: 3, data: { custom_id: RACES_TRANSLATE_ID }, message: { id: "123456789012345678", timestamp: "2026-12-01T10:00:00Z", content } });
  assert.equal(r.type, 4);
  assert.equal(r.data.flags, 64);
  assert.equal(r.data.content, PHRASES.en[2]);
  assert.doesNotMatch(r.data.content, /\/alta/);
});

test("new #races result replies and motivation posts carry the button and stay in Spanish", async () => {
  const SELF = "1581452035994292278";
  const msg = { id: "898", timestamp: "2026-12-17T11:04:43Z", author: { id: RESULT_BOT_IDS[0], bot: true }, content: "", embeds: [{ title: "🏁 Race Results: P1/27", fields: [
    { name: "Track", value: "Monza" }, { name: "Start Position", value: "P20" },
    { name: "Driver 1: Alberto", value: "<@796514179707437089> | SR: 1.56 (+0.37) | iR: 3429 (+87) | Incidents: 0 | Laps: 22" }] }] };
  const posts = [];
  const api = async (m, r, b) => { if (m === "GET" && r.includes("/messages?")) return { ok: true, status: 200, data: [msg] }; if (m === "POST") posts.push(b); return { ok: true, status: 200, data: m === "GET" ? [] : { id: "x" } }; };
  const mk = () => { const st = new Map(); return { get: async (k) => st.get(k), put: async (k, v) => st.set(k, v) }; };
  const r = await catchUpRacePhrases({ env: { DISCORD_APPLICATION_ID: SELF }, api, store: mk(), now: Date.parse("2026-12-17T12:30:00Z"), rand: () => 0 });
  assert.equal(r.sent, 1);
  const reply = posts.find((p) => p.message_reference);
  assert.ok(reply && countButtons(reply.components) === 1);
  const phrase = reply.content.split("\n").pop();
  assert.ok(Object.values(RESULT_PHRASES).some((o) => o.es.includes(phrase)), "public reply stays Spanish");

  const mposts = [];
  const m = await maybeSendRacesMotivation({ api: async (mm, rr, b) => { mposts.push(b); return { ok: true, status: 200, data: { id: "m" } }; }, store: mk(), now: () => Date.parse("2026-12-17T18:00:00Z"), channelBusy: async () => false });
  assert.equal(m.sent, true);
  assert.equal(countButtons(mposts[0].components), 1);
  assert.ok(PHRASES.es.includes(mposts[0].content), "motivation stays Spanish");
});

test("command replies follow the interacting user's locale (en -> en), guild default es otherwise", () => {
  assert.equal(resolveInteractionLang({ locale: "en-US", guild_locale: "es-ES" }), "en");
  assert.equal(resolveInteractionLang({ locale: "ca", guild_locale: "es-ES" }), "ca");
  assert.equal(resolveInteractionLang({ locale: "es-ES", guild_locale: "es-ES" }), "es");
  assert.equal(resolveInteractionLang({ guild_locale: "es-ES" }), "es");
  assert.equal(racesTranslateLang({ locale: "en-US" }), "en");
});
