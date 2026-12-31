import test from "node:test";
import assert from "node:assert/strict";
import { createDailyDigest } from "../../workers/muntru-bot/daily-digest.mjs";
import { AUTOSORT_COMMANDS, handleAutosortInteraction, buildAnnouncementPayload } from "../../workers/muntru-bot/commands.mjs";

function memStore() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } };
}

test("daily digest: tracks activity, auto-locates Alberto Trujillo II, enforces 24h anti-duplicate & supports dry-run", async () => {
  const tNow = Date.parse("2026-12-13T20:30:00Z");
  const calls = [];
  const fakeApi = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.includes("/members/search")) {
      return { ok: true, status: 200, data: [{ nick: "Alberto Trujillo II", user: { id: "300000000000000001", username: "alberto" } }] };
    }
    if (route === "/users/@me/channels") {
      return { ok: true, status: 200, data: { id: "dm-owner" } };
    }
    return { ok: true, status: 200, data: { id: "msg-1" } };
  };

  const digest = createDailyDigest({
    env: {
      DAILY_DIGEST_ENABLED: "1",
      DAILY_DIGEST_DRY_RUN: "0",
      DAILY_DIGEST_HOUR_UTC: "20",
      DISCORD_GUILD_ID: "1188239582865661992",
    },
    api: fakeApi,
    store: memStore(),
    now: () => tNow,
    log: () => {},
  });

  await digest.recordMessage({ channel_id: "1188239583478022167", author: { id: "200000000000000001", bot: false }, content: "Alguien tiene setup de GT3 para Spa?" });
  await digest.recordCommand({ name: "preguntar", userId: "200000000000000001", query: "estrategia fuel endurance", isAi: true });

  const sent = await digest.maybeSendDaily();
  assert.equal(sent.action, "sent");
  assert.equal(sent.ownerId, "300000000000000001");
  assert.match(sent.content, /Parte diario · Muntru Bot/);
  assert.match(sent.content, /Consultas Muntrume AI:\*\* 1/);
  assert.match(sent.content, /<https:\/\/bot\.muntru\.me\/status>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(sent.content), "no bare URLs allowed");
  const dmPost = calls.find((c) => c.route === "/channels/dm-owner/messages");
  assert.equal(dmPost.body.flags, 4);

  // Second run same day -> blocked by 24h anti-duplicate
  const dup = await digest.maybeSendDaily();
  assert.equal(dup.action, "skip");
  assert.equal(dup.reason, "already_sent_today");
});

test("/anunciar: admin-only single-language announcement with Español, English & Català buttons returning ephemeral no-preview guides", async () => {
  assert.ok(AUTOSORT_COMMANDS.some((c) => c.name === "anunciar"));
  const payload = buildAnnouncementPayload();
  assert.equal(payload.flags, 4);
  assert.match(payload.content, /Muntru Bot.*está activo/);
  assert.doesNotMatch(payload.content, /is live|Full guide/); // one language per shared notice
  assert.ok(payload.content.split("\n").length <= 4);
  assert.match(payload.content, /<https:\/\/bot\.muntru\.me>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(payload.content));
  const btns = payload.components[0].components;
  assert.equal(btns[0].label, "Español");
  assert.equal(btns[1].label, "English");
  assert.equal(btns[2].label, "Català");

  // Non-admin refused
  const denied = handleAutosortInteraction({
    type: 2,
    member: { permissions: "0" },
    data: { name: "anunciar", options: [] },
  }, { env: {} });
  assert.equal(denied.response.data.flags, 64);

  // Admin dry-run preview
  const preview = handleAutosortInteraction({
    type: 2,
    channel_id: "1188239583478022167",
    member: { permissions: "8" },
    data: { name: "anunciar", options: [{ name: "modo", value: "dry" }] },
  }, { env: {} });
  assert.equal(preview.response.data.flags, 68);
  assert.match(preview.response.data.content, /Muntru Bot/);

  // Button click: Español (ephemeral flags: 68, no bare URLs)
  const esClick = handleAutosortInteraction({
    type: 3,
    data: { custom_id: "ann_lang:es" },
  }, { env: { PUBLIC_SITE_ORIGIN: "https://muntru.me", BOT_PUBLIC_URL: "https://bot.muntru.me" } });
  assert.equal(esClick.response.type, 4);
  assert.equal(esClick.response.data.flags, 68);
  assert.match(esClick.response.data.content, /Muntru Bot · guía rápida/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(esClick.response.data.content));

  // Button click: English (ephemeral flags: 68, no bare URLs)
  const enClick = handleAutosortInteraction({
    type: 3,
    data: { custom_id: "ann_lang:en" },
  }, { env: { PUBLIC_SITE_ORIGIN: "https://muntru.me", BOT_PUBLIC_URL: "https://bot.muntru.me" } });
  assert.equal(enClick.response.type, 4);
  assert.equal(enClick.response.data.flags, 68);
  assert.match(enClick.response.data.content, /Muntru Bot · quick guide/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(enClick.response.data.content));
});

test("/combustible answers the registered option names and the assistant aliases", () => {
  const registered = handleAutosortInteraction({
    type: 2,
    data: { name: "combustible", options: [
      { name: "minutos", value: 60 },
      { name: "tiempo_vuelta_seg", value: 100 },
      { name: "litros_vuelta", value: 2.5 },
      { name: "deposito_max", value: 100 },
    ] },
  }, { env: {} });
  assert.match(registered.response.data.content, /Vueltas estimadas/);
  assert.match(registered.response.data.content, /100 L/);

  const alias = handleAutosortInteraction({
    type: 2,
    data: { name: "combustible", options: [
      { name: "minutos", value: 60 },
      { name: "tiempo_vuelta", value: "1:40" },
      { name: "consumo", value: 2.5 },
      { name: "deposito", value: 100 },
    ] },
  }, { env: {} });
  assert.match(alias.response.data.content, /Vueltas estimadas/);

  const bop = handleAutosortInteraction({ type: 2, data: { name: "bop", options: [] } }, { env: { PUBLIC_SITE_ORIGIN: "https://muntru.me" } });
  assert.match(bop.response.data.content, /muntru\.me\/bop/);
  const opina = handleAutosortInteraction({ type: 2, data: { name: "opina", options: [{ name: "tema", value: "Monza GT3" }] } }, { env: {} });
  assert.ok(opina && opina.response && opina.response.data.content);
});
