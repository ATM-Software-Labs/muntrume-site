import test from "node:test";
import assert from "node:assert/strict";
import { RADIO_CLIPS, RADIO_CATEGORIES, RADIO_VISIBILITY, buildRadioTipPayload, handleRadioTipComponent } from "../radio-tips.mjs";
import { createAssistant, createMemoryStore, ASSISTANT_COMMANDS } from "../../scripts/discord-assistant.mjs";
import { handleDiscordInteraction } from "../../scripts/discord-onboarding-bot.mjs";

test("radio tips bank: ES/EN clips with Alonso, Endurance, Traffic & Simracing, no bare URLs or external brands", () => {
  assert.ok(RADIO_CLIPS.length >= 16);
  assert.equal(RADIO_CATEGORIES.length, 5);
  assert.equal(RADIO_VISIBILITY.length, 2);
  for (const clip of RADIO_CLIPS) {
    assert.ok(clip.radio.es.length > 20 && clip.radio.en.length > 20);
    assert.ok(clip.context.es.length > 20 && clip.context.en.length > 20);
    assert.ok(!/hymo/i.test(clip.radio.es + clip.radio.en + clip.context.es + clip.context.en));
  }
  const cmd = ASSISTANT_COMMANDS.find((c) => c.name === "consejo");
  assert.ok(cmd);
  assert.equal(cmd.options.find((o) => o.name === "visibilidad").choices.length, 2);
  assert.equal(cmd.options.find((o) => o.name === "tema").choices.length, 5);
});

test("/consejo: Solo para mí (ephemeral 68) vs Para todos (public 4) and interactive buttons (Siguiente corte, Contexto real, Copy that)", async () => {
  const asst = createAssistant({
    env: { PUBLIC_SITE_ORIGIN: "https://muntru.me" },
    store: createMemoryStore(),
    fetchImpl: async () => ({ ok: false, status: 404 }),
  });

  // Private (Solo para mí)
  const priv = await handleDiscordInteraction({
    type: 2,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { name: "consejo", options: [{ name: "visibilidad", value: "private" }, { name: "tema", value: "alonso" }] },
  }, { PUBLIC_SITE_ORIGIN: "https://muntru.me" }, async () => ({ ok: true }), asst);
  assert.equal(priv.response.type, 4);
  assert.equal(priv.response.data.flags, 68);
  assert.equal(priv.response.data.embeds, undefined);
  assert.match(priv.response.data.content, /Fernando Alonso/);
  const btns = priv.response.data.components[0].components;
  assert.equal(btns.length, 3);
  assert.equal(btns[0].label, "Siguiente corte");
  assert.equal(btns[1].label, "Contexto real");
  assert.equal(btns[2].label, "Copy that");

  // Click "Contexto real"
  const ctxRes = await handleDiscordInteraction({
    type: 3,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { custom_id: btns[1].custom_id },
  }, { PUBLIC_SITE_ORIGIN: "https://muntru.me" }, async () => ({ ok: true }), asst);
  assert.equal(ctxRes.response.type, 7);
  assert.match(ctxRes.response.data.content, /Contexto real:/);

  // Click "Siguiente corte"
  const nextRes = await handleDiscordInteraction({
    type: 3,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { custom_id: btns[0].custom_id },
  }, { PUBLIC_SITE_ORIGIN: "https://muntru.me" }, async () => ({ ok: true }), asst);
  assert.equal(nextRes.response.type, 7);
  assert.notEqual(nextRes.response.data.content, priv.response.data.content);

  // Click "Copy that"
  const copyRes = await handleDiscordInteraction({
    type: 3,
    locale: "es-ES",
    user: { id: "200000000000000010", global_name: "Alberto" },
    data: { custom_id: btns[2].custom_id },
  }, { PUBLIC_SITE_ORIGIN: "https://muntru.me" }, async () => ({ ok: true }), asst);
  assert.equal(copyRes.response.type, 7);
  assert.match(copyRes.response.data.content, /Copy that/);
  assert.equal(copyRes.response.data.components[0].components[2].disabled, true);

  // Public (Para todos) in EN with link wrapped in <...>
  const pub = buildRadioTipPayload({ cat: "simracing", index: 3, lang: "en", visibility: "public", showContext: true });
  assert.equal(pub.flags, 4);
  assert.match(pub.content, /<https:\/\/muntru\.me\/setups\/>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(pub.content), "no bare URLs allowed");
  assert.equal(handleRadioTipComponent("invalid:id"), null);
});
