import test from "node:test";
import assert from "node:assert/strict";
import {
  LANGUAGE_ROLES,
  LANGUAGE_ROLE_REASON,
  WELCOME_GUIDE_IDS,
  buildWelcomeGuidePayload,
  buildLanguageWelcomeGuide,
  handleLanguageOnboardingInteraction,
  syncWelcomeGuideMessage,
  hasCompletedOnboarding,
  enforceOnboardingGate,
  handleInterestOnboardingInteraction,
} from "../../workers/muntru-bot/welcome-guide.mjs";
import { SELF_ROLES, setRoleCache, clearRoleCache } from "../../workers/muntru-bot/self-roles.mjs";
import { handleSelfRoleInteraction } from "../../workers/muntru-bot/self-roles.mjs";

const G = WELCOME_GUIDE_IDS.guildId;
const USER = "111111111111111111";
const ES_ROLE = LANGUAGE_ROLES.es.id;
const EN_ROLE = LANGUAGE_ROLES.en.id;

function btn(custom_id, roles = []) {
  return {
    type: 3,
    guild_id: G,
    channel_id: WELCOME_GUIDE_IDS.welcomeChannelId,
    member: { user: { id: USER }, roles },
    data: { custom_id },
  };
}

function makeApi({ failStatus = 0 } = {}) {
  const calls = [];
  const api = async (method, route, body, reason) => {
    calls.push({ method, route, body, reason });
    if (failStatus) return { ok: false, status: failStatus, data: null };
    if (method === "PATCH" && String(route).includes("/messages/")) return { ok: true, status: 200, data: { id: route.split("/").pop() } };
    if (method === "POST") return { ok: true, status: 200, data: { id: "999999999999999999" } };
    return { ok: true, status: 204, data: null };
  };
  return { api, calls, writes: () => calls.filter((c) => c.method !== "GET") };
}

function guideText(out) {
  const embed = out?.response?.data?.embeds?.[0] || {};
  return [out?.response?.data?.content || "", embed.title || "", embed.description || ""].join("\n");
}

test("welcome guide builder is bilingual ES/EN with 3 buttons, no Catalan", () => {
  const { payload } = buildWelcomeGuidePayload();
  const buttons = payload.components[0].components;
  assert.deepEqual(buttons.map((b) => b.custom_id), ["lang:es", "lang:en", "onboard:profile"]);
  assert.equal(buttons[0].label, "Español");
  assert.equal(buttons[0].emoji?.name, "🇪🇸");
  assert.equal(buttons[1].label, "English");
  assert.equal(buttons[1].emoji?.name, "🇬🇧");
  assert.equal(buttons[2].label, "Ficha");
  const select = payload.components[1].components[0];
  assert.equal(select.custom_id, "onboard:interests");
  assert.deepEqual(select.options.map((o) => o.label), ["iRacing", "Endurance", "Ingenieria", "Partners", "Fans"]);
  assert.match(payload.embeds[0].description, /Tres botones/);
  assert.match(payload.embeds[0].description, /Three buttons/);
  assert.equal(LANGUAGE_ROLES.es.id, "1586100222948413440");
  assert.equal(LANGUAGE_ROLES.en.id, "1586100226240938227");
  assert.equal(WELCOME_GUIDE_IDS.welcomeChannelId, "1310642995489538168");
  assert.equal(WELCOME_GUIDE_IDS.welcomeMessageId, "1586092540350701700");
  const blob = JSON.stringify(payload);
  assert.match(blob, /1586100230473121983/);
  assert.match(blob, /1586100231966171176/);
  assert.match(blob, /1218986853147873331/);
  assert.match(blob, /1218986888275296447/);
  assert.match(blob, /1581462692743356499/);
  assert.match(blob, /https:\/\/muntru\.me/);
  assert.match(blob, /https:\/\/skins\.muntru\.me/);
  assert.doesNotMatch(blob, /Rookie \/ 1/);
  assert.match(blob, /iRacing/);
  assert.match(blob, /Endurance/);
  assert.match(blob, /Ingenieria/);
  assert.match(blob, /Partners/);
  assert.match(blob, /Fans/);
  assert.doesNotMatch(blob, /catal[aà]|lang:ca|Catalunya/i);
  assert.equal(payload.allowed_mentions.parse.length, 0);
});

test("lang:es assigns the Spanish role and replies ephemerally with the Spanish welcome guide", async () => {
  const { api, writes } = makeApi();
  const out = await handleLanguageOnboardingInteraction(btn("lang:es"), { api });
  assert.equal(out.response.type, 4);
  assert.equal(out.response.data.flags, 64);
  const text = guideText(out);
  assert.match(text, /Bienvenido a Muntrume Motorsport/);
  assert.match(text, /Español/);
  assert.match(text, /<#1586100230473121983>/);
  assert.match(text, /<#1218986853147873331>/);
  assert.match(text, /<#1218986888275296447>/);
  assert.match(text, /<#1581462692743356499>/);
  assert.match(text, /general/);
  assert.match(text, /<https:\/\/muntru\.me>/);
  assert.doesNotMatch(text, /catal[aà]/i);
  const w = writes();
  assert.equal(w.length, 1);
  assert.equal(w[0].method, "PUT");
  assert.equal(w[0].reason, LANGUAGE_ROLE_REASON);
  assert.equal(w[0].route, "/guilds/" + G + "/members/" + USER + "/roles/" + ES_ROLE);
});

test("lang:en assigns the English role and replies ephemerally with the English welcome guide", async () => {
  const { api, writes } = makeApi();
  const out = await handleLanguageOnboardingInteraction(btn("lang:en"), { api });
  assert.equal(out.response.data.flags, 64);
  const text = guideText(out);
  assert.match(text, /Welcome to Muntrume Motorsport/);
  assert.match(text, /English/);
  assert.match(text, /<#1586100231966171176>/);
  assert.match(text, /<#1218986853147873331>/);
  assert.match(text, /<#1218986888275296447>/);
  assert.match(text, /<#1581462692743356499>/);
  assert.match(text, /<https:\/\/muntru\.me>/);
  assert.doesNotMatch(text, /Bienvenido/);
  const w = writes();
  assert.equal(w.length, 1);
  assert.equal(w[0].route, "/guilds/" + G + "/members/" + USER + "/roles/" + EN_ROLE);
});

test("language buttons are idempotent and never remove the other language role", async () => {
  const alreadyEs = makeApi();
  const esAgain = await handleLanguageOnboardingInteraction(btn("lang:es", [ES_ROLE, EN_ROLE]), { api: alreadyEs.api });
  assert.equal(alreadyEs.writes().length, 0, "already has Español: no extra write");
  assert.equal(esAgain.response.data.flags, 64);
  assert.match(guideText(esAgain), /Español/);

  const addEn = makeApi();
  await handleLanguageOnboardingInteraction(btn("lang:en", [ES_ROLE]), { api: addEn.api });
  const w = addEn.writes();
  assert.deepEqual(w.map((c) => c.method), ["PUT"]);
  assert.ok(w[0].route.endsWith("/roles/" + EN_ROLE));
  assert.ok(!w.some((c) => c.method === "DELETE"), "never removes Español when adding English");
});

test("language handler ignores other buttons, including selfrole:partners", async () => {
  const { api, writes } = makeApi();
  assert.equal(await handleLanguageOnboardingInteraction(btn("selfrole:partners"), { api }), null);
  assert.equal(await handleLanguageOnboardingInteraction({ type: 2, data: { name: "roles" } }, { api }), null);
  assert.equal(writes().length, 0);
  const partners = await handleSelfRoleInteraction(btn("selfrole:partners"), { api: async () => ({ ok: true, status: 200, data: [] }) });
  assert.ok(partners, "Partners stays on the self-role handler");
});

test("language role assignment failure stays ephemeral and does not claim success", async () => {
  const { api } = makeApi({ failStatus: 403 });
  const out = await handleLanguageOnboardingInteraction(btn("lang:es"), { api });
  assert.equal(out.response.data.flags, 64);
  assert.match(out.response.data.content, /No se pudo asignar/);
  assert.equal(out.response.data.embeds, undefined);
});

test("syncWelcomeGuideMessage patches the pinned welcome message and never targets #general", async () => {
  const storeMap = new Map();
  const store = { get: async (k) => storeMap.get(k), put: async (k, v) => { storeMap.set(k, v); } };
  const { api, calls } = makeApi();
  const first = await syncWelcomeGuideMessage({ api, store });
  assert.equal(first.ok, true);
  assert.equal(first.action, "updated");
  assert.equal(first.channelId, "1310642995489538168");
  assert.equal(first.messageId, "1586092540350701700");
  assert.equal(calls[0].method, "PATCH");
  assert.equal(calls[0].route, "/channels/1310642995489538168/messages/1586092540350701700");
  assert.ok(!calls.some((c) => String(c.route).includes("1188239583478022167")));
  const second = await syncWelcomeGuideMessage({ api, store });
  assert.equal(second.action, "unchanged");
});

test("localized welcome guides stay ES or EN only", () => {
  const es = buildLanguageWelcomeGuide("es");
  const en = buildLanguageWelcomeGuide("en");
  assert.match(es.description, /desbloqueado/);
  assert.match(en.description, /unlocked/);
  assert.doesNotMatch(es.description + en.description, /catal[aà]/i);
});

test("onboarding gate blocks general until language and one interest role are set", async () => {
  assert.equal(hasCompletedOnboarding({ user: { bot: false }, roles: [] }), false);
  assert.equal(hasCompletedOnboarding({ user: { bot: false }, roles: [LANGUAGE_ROLES.es.id] }), false);
  assert.equal(hasCompletedOnboarding({ user: { bot: false }, roles: [SELF_ROLES[0].id] }), false);
  assert.equal(hasCompletedOnboarding({ user: { bot: false }, roles: [LANGUAGE_ROLES.es.id, SELF_ROLES[0].id] }), true);
  assert.equal(hasCompletedOnboarding({ user: { bot: true }, roles: [] }), true);

  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "POST" && route === "/users/@me/channels") return { ok: true, status: 200, data: { id: "dm1" } };
    return { ok: true, status: 200, data: { id: "x" } };
  };
  const blocked = await enforceOnboardingGate({
    id: "m1",
    channel_id: WELCOME_GUIDE_IDS.generalChannelId,
    author: { id: USER, bot: false },
    member: { roles: [], user: { id: USER, bot: false } },
  }, { api });
  assert.equal(blocked.action, "gated");
  assert.ok(calls.some((c) => c.method === "DELETE" && c.route.includes("/messages/m1")));

  const allowed = await enforceOnboardingGate({
    id: "m2",
    channel_id: WELCOME_GUIDE_IDS.generalChannelId,
    author: { id: USER, bot: false },
    member: { roles: [LANGUAGE_ROLES.en.id, SELF_ROLES.find((r) => r.key === "fan").id], user: { id: USER, bot: false } },
  }, { api });
  assert.equal(allowed.reason, "complete");
});

test("onboard:interests assigns allowlisted roles from the welcome select", async () => {
  clearRoleCache();
  setRoleCache(G, SELF_ROLES.map((r) => ({ id: r.id, name: r.label, permissions: "0" })));
  const calls = [];
  const api = async (method, route) => {
    calls.push({ method, route });
    if (method === "GET") return { ok: true, status: 200, data: SELF_ROLES.map((r) => ({ id: r.id, name: r.label, permissions: "0" })) };
    return { ok: true, status: 204, data: null };
  };
  const out = await handleInterestOnboardingInteraction({
    type: 3,
    guild_id: G,
    member: { user: { id: USER }, roles: [LANGUAGE_ROLES.es.id] },
    data: { custom_id: "onboard:interests", values: ["fan", "iracing"] },
  }, { api });
  assert.equal(out.response.data.flags, 64);
  assert.match(out.response.data.content, /Fans/);
  assert.match(out.response.data.content, /iRacing/);
  assert.ok(calls.some((c) => c.method === "PUT" && c.route.endsWith("/roles/" + SELF_ROLES.find((r) => r.key === "fan").id)));
});

test("optional profile modal never invents Rookie or car number 1", async () => {
  const { buildProfileModal, readProfileModal, PROFILE_BUTTON_ID, PROFILE_MODAL_ID } = await import("../../workers/muntru-bot/welcome-guide.mjs");
  const modal = buildProfileModal("es");
  assert.equal(modal.type, 9);
  const blob = JSON.stringify(modal);
  assert.doesNotMatch(blob, /Rookie/);
  assert.doesNotMatch(blob, /"value":/);
  const opened = await handleLanguageOnboardingInteraction(btn(PROFILE_BUTTON_ID), { api: async () => ({ ok: true }) });
  assert.equal(opened.response.type, 9);
  const empty = readProfileModal({ data: { custom_id: PROFILE_MODAL_ID, components: [] } });
  assert.deepEqual(empty, { iracing_name: "", license: "", dorsal: "", car: "" });
  const submitted = await handleLanguageOnboardingInteraction({
    type: 5,
    member: { user: { id: USER }, roles: [] },
    data: { custom_id: PROFILE_MODAL_ID, components: [] },
  }, { api: async () => ({ ok: true }) });
  assert.match(submitted.response.data.content, /vacía|empty/i);
  assert.doesNotMatch(submitted.response.data.content, /Rookie \/ 1/);
});

test("/onboarding test reports status without assigning roles", async () => {
  const { handleOnboardingTestInteraction } = await import("../../workers/muntru-bot/welcome-guide.mjs");
  const { api, writes } = makeApi();
  const out = handleOnboardingTestInteraction({
    type: 2,
    member: { user: { id: USER }, roles: [] },
    data: { name: "onboarding", options: [{ type: 1, name: "test" }] },
  });
  assert.equal(out.response.data.flags, 64);
  assert.match(out.response.data.content, /onboarding/i);
  assert.match(out.response.data.content, /\/laps/);
  assert.match(out.response.data.content, /\/tracks/);
  assert.match(out.response.data.content, /\/cars/);
  assert.match(out.response.data.content, /https:\/\/muntru\.me/);
  assert.match(out.response.data.content, /https:\/\/skins\.muntru\.me/);
  const viaHandler = await handleLanguageOnboardingInteraction({
    type: 2,
    member: { user: { id: USER }, roles: [] },
    data: { name: "onboarding", options: [{ type: 1, name: "test" }] },
  }, { api });
  assert.equal(viaHandler.response.data.flags, 64);
  assert.equal(writes().length, 0);
});
