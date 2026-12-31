import test from "node:test";
import assert from "node:assert/strict";
import { buildHelpReply, detectHelpTopic, handleHelpButton, HELP_BUTTON_PREFIX } from "../../workers/muntru-bot/driver-help.mjs";
import { LANGUAGE_ROLES } from "../../workers/muntru-bot/welcome-guide.mjs";
import { SELF_ROLES } from "../../workers/muntru-bot/self-roles.mjs";

const WEEK = {
  seasonStart: "2026-12-15",
  weeks: [{ weekNum: 3, tracks: ["Spa-Francorchamps", "Imola"], gtSprintTrack: "Spa-Francorchamps", imsaTrack: "Imola" }],
};
const NOW = new Date("2026-12-31T12:00:00Z");
const MEMBER = { roles: [LANGUAGE_ROLES.es.id, SELF_ROLES.find((r) => r.key === "iracing").id] };

test("realistic help questions get specific pages, week scope and the Alberto button", () => {
  const fuel = buildHelpReply({ text: "cuanto fuel para el Porsche en Spa esta carrera?", locale: "es-ES", messageId: "11", weeklyData: WEEK, member: MEMBER, now: NOW });
  assert.equal(fuel.topic, "fuel");
  assert.match(fuel.payload.content, /\/combustible/);
  assert.match(fuel.payload.content, /Spa/);
  assert.equal(fuel.payload.components[0].components[0].label, "Hablar con Alberto");

  const setup = buildHelpReply({ text: "which setup for this week's GT3 race?", locale: "en-US", messageId: "12", weeklyData: WEEK, member: MEMBER, now: NOW });
  assert.equal(setup.topic, "setups");
  assert.match(setup.payload.content, /\/setup/);
  assert.match(setup.payload.content, /muntru\.me\/setups/);
  assert.match(setup.payload.content, /Spa-Francorchamps/);
  assert.equal(setup.payload.components[0].components[0].label, "Talk to Alberto");

  const overlay = buildHelpReply({ text: "the overlay is not showing", locale: "en-GB", messageId: "13", weeklyData: WEEK, member: MEMBER, now: NOW });
  assert.equal(overlay.topic, "overlay");
  assert.match(overlay.payload.content, /muntru\.me\/overlay/);
  assert.match(overlay.payload.content, /Which widget/);

  const skin = buildHelpReply({ text: "como subo una skin?", locale: "es-ES", messageId: "14", weeklyData: WEEK, member: MEMBER, now: NOW });
  assert.equal(skin.topic, "skins");
  assert.match(skin.payload.content, /skins\.muntru\.me/);
  assert.match(skin.payload.content, /muntru\.me\/skins\/guide/);
  assert.match(skin.payload.content, /muntru\.me\/join/);
});

test("unknown week does not invent tracks; Talk to Alberto DMs the owner", async () => {
  const unknown = buildHelpReply({ text: "necesito setup", locale: "es", messageId: "15", weeklyData: { weeks: [] }, member: MEMBER, now: NOW });
  assert.match(unknown.payload.content, /calendario de esta semana|setup/i);
  assert.doesNotMatch(unknown.payload.content, /Watkins Glen/);
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route === "/users/@me/channels") return { ok: true, data: { id: "dm1", recipients: [{ id: body.recipient_id }] } };
    return { ok: true, data: { id: "m1" } };
  };
  const store = { m: new Map(), get: async function (k) { return this.m.get(k); }, put: async function (k, v) { this.m.set(k, v); } };
  const out = await handleHelpButton({
    type: 3, locale: "es", guild_id: "g", channel_id: "c",
    member: MEMBER,
    data: { custom_id: HELP_BUTTON_PREFIX + "15" },
  }, { api, env: { OWNER_USER_ID: "1056428300588818432" }, store, fetchMessage: async () => ({ content: "necesito setup" }) });
  assert.match(out.response.data.content, /Alberto/);
  const dm = calls.find((c) => c.body && c.body.content && /Ayuda piloto/.test(c.body.content));
  assert.ok(dm);
  assert.match(dm.body.content, /discord.com\/channels/);
  assert.equal(detectHelpTopic("hola"), null);
});
