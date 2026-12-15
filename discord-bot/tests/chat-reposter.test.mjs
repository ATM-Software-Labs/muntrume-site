import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyAndFormatRepost,
  createChatReposter,
  cleanTechnicalNoise,
  COLOR_GT_SPRINT,
  COLOR_IMSA,
  SETUP_SIGNATURE,
} from "../../workers/muntru-bot/chat-reposter.mjs";
import { CHANNEL_ROUTES, GENERAL_CHANNEL_ID } from "../../workers/muntru-bot/channel-policy.mjs";

test("chat-reposter: cleans (_R) suffix, stamps setup signature, and routes .sto to SETUPS", () => {
  assert.equal(cleanTechnicalNoise("Cadillac V-Series.R GTP 1:35.438 (_R)"), "Cadillac V-Series.R GTP 1:35.438");

  const item = classifyAndFormatRepost({
    id: "m-setup-1",
    channel_id: GENERAL_CHANNEL_ID,
    author: { id: "u1", username: "alberto" },
    content: "Os dejo el setup base del Porsche 911 GT3 R (992) para Monza con 1:45.719 (_R)",
    attachments: [{ filename: "MMT_P911_MNZ_R.sto" }],
  });

  assert.ok(item);
  assert.equal(item.kind, "setup");
  assert.equal(item.targetChannelId, CHANNEL_ROUTES.setups);
  assert.equal(item.payload.embeds[0].color, COLOR_GT_SPRINT);
  assert.equal(item.payload.embeds[0].footer.text, SETUP_SIGNATURE);
  assert.doesNotMatch(item.payload.embeds[0].description, /\(_R\)/);
});

test("chat-reposter: routes valid lap to #bop-laps without driver names and blocks fake/short-layout times", () => {
  const validLap = classifyAndFormatRepost({
    id: "m-lap-1",
    channel_id: "1374758830977712148",
    author: { id: "u1", username: "alberto" },
    content: "Cadillac V-Series.R GTP en Monza 1:35.438 (_R) buena tanda",
  });
  assert.ok(validLap);
  assert.equal(validLap.kind, "lap");
  assert.equal(validLap.targetChannelId, "1581819115767599194");
  assert.equal(validLap.payload.embeds[0].color, COLOR_IMSA);
  assert.match(validLap.payload.embeds[0].description, /`1:35\.438`/);
  assert.doesNotMatch(validLap.payload.embeds[0].description, /alberto|\(_R\)/i);

  // Impossible Le Mans 24h time (Bugatti 1:34.993) must be blocked
  const fakeLeMans = classifyAndFormatRepost({
    id: "m-lap-fake",
    channel_id: "1374758830977712148",
    author: { id: "u1" },
    content: "Chevrolet Corvette Z06 GT3.R en Le Mans 1:34.993",
  });
  assert.equal(fakeLeMans, null);

  // Short Bugatti layout must be blocked
  const bugatti = classifyAndFormatRepost({
    id: "m-lap-bugatti",
    channel_id: "1374758830977712148",
    author: { id: "u1" },
    content: "Track: Circuit des 24 Heures du Mans (Bugatti Circuit) · Ferrari 296 GT3 · 1:35.100",
  });
  assert.equal(bugatti, null);
});

test("chat-reposter: routes race alerts to RACES and strategy debriefs to RACE FORUM, never #general", () => {
  const alert = classifyAndFormatRepost({
    id: "m-race-1",
    channel_id: GENERAL_CHANNEL_ID,
    author: { id: "u1" },
    content: "Alerta de sesión en Watkins Glen IMSA: lluvia en pista prevista a mitad de stint en Semana 1.",
  });
  assert.ok(alert);
  assert.equal(alert.kind, "race_alert");
  assert.equal(alert.targetChannelId, CHANNEL_ROUTES.series);
  assert.equal(alert.payload.embeds[0].color, COLOR_IMSA);

  const strategy = classifyAndFormatRepost({
    id: "m-forum-1",
    channel_id: GENERAL_CHANNEL_ID,
    author: { id: "u1" },
    content:
      "Resumen del día y estrategia en Monza GT Sprint: con degradación moderada en el delantero izquierdo conviene estirar el primer stint dos vueltas más y preparar el undercut en aire limpio cuidando el consumo de combustible en las frenadas fuertes de la primera chicane.",
  });
  assert.ok(strategy);
  assert.equal(strategy.kind, "forum_note");
  assert.equal(strategy.targetChannelId, CHANNEL_ROUTES.raceForum);
  assert.equal(strategy.payload.embeds[0].color, COLOR_GT_SPRINT);
});

test("chat-reposter: deduplicates in memory and Durable Object store with 0 D1 reads", async () => {
  const kv = new Map();
  const store = { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v) };
  const posted = [];
  const api = async (method, route, body) => {
    posted.push({ method, route, body });
    return { ok: true, status: 200, data: { id: `rep-${posted.length}` } };
  };

  const reposter = createChatReposter();
  const msg = {
    id: "m-dup-1",
    channel_id: GENERAL_CHANNEL_ID,
    author: { id: "u1" },
    content: "Ferrari 296 GT3 en Monza 1:45.323",
  };

  const r1 = await reposter.processMessage(msg, { api, store });
  assert.equal(r1.ok, true);
  assert.equal(r1.reposted, true);
  assert.equal(r1.d1Reads, 0);
  assert.equal(posted.length, 1);

  // Same message -> deduped in memory
  const r2 = await reposter.processMessage(msg, { api, store });
  assert.equal(r2.skipped, true);
  assert.equal(r2.reason, "duplicate_memory");
  assert.equal(posted.length, 1);

  // Fresh reposter instance with same DO store -> deduped via DO store
  const reposter2 = createChatReposter();
  const r3 = await reposter2.processMessage({ ...msg, id: "m-dup-2" }, { api, store });
  assert.equal(r3.skipped, true);
  assert.equal(r3.reason, "duplicate_store");
  assert.equal(posted.length, 1);
});
