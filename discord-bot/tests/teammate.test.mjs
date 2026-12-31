import test from "node:test";
import assert from "node:assert/strict";
import {
  pickTeammateReaction,
  canReactInChannel,
  pickMilestoneComment,
  pickRaceOutcomeReply,
  classifyRaceOutcome,
  pickUnmentionedReply,
  computeHumanTypingDelayMs,
  sendHumanReply,
  buildTeammateOpinion,
  isTeammateOpinionPrompt,
  createQuestionRescueTracker,
  detectChatLang,
  buildConversationalReply,
  runAutonomousPulse,
} from "../../workers/muntru-bot/teammate.mjs";
import { AUTOSORT_COMMANDS, buildDeduplicatedCommandSets } from "../../workers/muntru-bot/commands.mjs";
import { ALL_COMMANDS as ONBOARDING_COMMANDS } from "../../scripts/discord-onboarding-bot.mjs";
import { GENERAL_CHANNEL_ID } from "../../workers/muntru-bot/channel-policy.mjs";

test("teammate: reaction keywords & strict #general + cooldown guard", () => {
  assert.equal(pickTeammateReaction("¡Pole y P1 en GT Sprint!"), "🏆");
  assert.equal(pickTeammateReaction("Subido el nuevo setup .sto de Monza"), "🔧");
  assert.equal(pickTeammateReaction("Arranca el stint de 24h en box"), "🏁");
  assert.equal(pickTeammateReaction("hola"), null);

  assert.equal(canReactInChannel({ channelId: GENERAL_CHANNEL_ID, lastReactMs: 0, nowMs: 1_000_000 }), false);
  assert.equal(canReactInChannel({ channelId: "1218987338600939590", isBot: true, lastReactMs: 0 }), false);
  assert.equal(canReactInChannel({ channelId: "1218987338600939590", lastReactMs: 900_000, nowMs: 1_000_000 }), false);
  assert.equal(canReactInChannel({ channelId: "1218987338600939590", lastReactMs: 500_000, nowMs: 1_000_000 }), true);
});

test("teammate: opinion prompt detection and concise output without leading emoji", () => {
  assert.equal(isTeammateOpinionPrompt("<@123> qué opinas del BoP en Monza?"), true);
  const opinion = buildTeammateOpinion("qué opinas del consumo de combustible y lift & coast?");
  assert.ok(opinion.length > 20);
  assert.equal(/^[\p{Extended_Pictographic}]/u.test(opinion), false);
});

test("teammate: unanswered question rescue respects active window, #general block, and human replies", () => {
  const tracker = createQuestionRescueTracker({ delayMs: 10_000, maxAgeMs: 60_000, cooldownMs: 30_000 });
  // #general must never be queued
  tracker.onMessage({ id: "m0", guild_id: "g1", channel_id: GENERAL_CHANNEL_ID, author: { id: "u1" }, content: "¿Alguien tiene setup?" }, { nowMs: 1000 });
  assert.equal(tracker.pendingByChannel.size, 0);

  // Permitted channel question
  tracker.onMessage({ id: "m1", guild_id: "g1", channel_id: "1218987338600939590", author: { id: "u1" }, content: "¿Qué presión va mejor en Monza?" }, { nowMs: 1000 });
  assert.equal(tracker.collectDueRescues({ nowMs: 5000, isActiveWindow: true }).length, 0);
  assert.equal(tracker.collectDueRescues({ nowMs: 15000, isActiveWindow: false }).length, 0);

  const due = tracker.collectDueRescues({ nowMs: 15000, isActiveWindow: true });
  assert.equal(due.length, 1);
  assert.equal(due[0].channelId, "1218987338600939590");
  assert.equal(due[0].replyToMessageId, "m1");

  // If another human replies, pending question is cleared
  tracker.onMessage({ id: "m2", guild_id: "g1", channel_id: "1374758830977712148", author: { id: "u1" }, content: "¿Hay setup para IMSA?" }, { nowMs: 20000 });
  tracker.onMessage({ id: "m3", guild_id: "g1", channel_id: "1374758830977712148", author: { id: "u2" }, content: "Sí, míralo en setups" }, { nowMs: 25000 });
  assert.equal(tracker.collectDueRescues({ nowMs: 40000, isActiveWindow: true }).length, 0);
});

test("teammate: ES / EN / CA language detection and varied non-repeating conversational replies", () => {
  assert.equal(detectChatLang("Bon dia, com anem pel pàdoc?"), "ca");
  assert.equal(detectChatLang("Hey mate, how are you doing today?"), "en");
  assert.equal(detectChatLang("Buenas, qué tal por boxes?"), "es");

  // Consecutive greetings in same channel must not repeat verbatim
  const g1 = buildConversationalReply("hola", { channelKey: "ch-es-1" });
  const g2 = buildConversationalReply("hola", { channelKey: "ch-es-1" });
  assert.ok(g1 && g2);
  assert.notEqual(g1, g2);

  // Catalan greeting & banter
  const caGreet = buildConversationalReply("Bon dia!", { channelKey: "ch-ca-1" });
  assert.match(caGreet, /mur|pàdoc|boxes|Bones/i);
  const caBanter = buildConversationalReply("som-hi a fons haha", { lang: "ca", channelKey: "ch-ca-1" });
  assert.ok(caBanter && caBanter.length > 15);

  // English banter & casual fallback without robotic 'No tengo dato confirmado'
  const enBanter = buildConversationalReply("lol skill issue send it", { channelKey: "ch-en-1" });
  assert.ok(enBanter && !/No tengo dato confirmado/i.test(enBanter));

  const c1 = buildConversationalReply("qué día más raro hace hoy", { channelKey: "ch-cas-1", allowCasualFallback: true });
  const c2 = buildConversationalReply("qué día más raro hace hoy", { channelKey: "ch-cas-1", allowCasualFallback: true });
  assert.ok(c1 && c2);
  assert.notEqual(c1, c2);
  assert.doesNotMatch(c1, /No tengo dato confirmado/i);
  assert.equal(/^[\p{Extended_Pictographic}]/u.test(c1), false);
});

test("teammate: runAutonomousPulse posts spaced non-repeating updates in allowed channels only (0 D1)", async () => {
  const kv = new Map();
  const store = { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v) };
  const posted = [];
  const api = async (method, route, body) => {
    posted.push({ method, route, body });
    return { ok: true, status: 200, data: { id: `m-${posted.length}` } };
  };

  // Outside active window -> skipped
  const rSleep = await runAutonomousPulse({ isActiveWindow: false, api, store, nowMs: 1_000_000 });
  assert.equal(rSleep.skipped, true);
  assert.equal(rSleep.reason, "outside_active_window");

  // First active run -> posts week_state in RACES (never #general)
  const r1 = await runAutonomousPulse({ isActiveWindow: true, api, store, nowMs: 10_000_000 });
  assert.equal(r1.ok, true);
  assert.equal(r1.published, true);
  assert.equal(r1.d1Reads, 0);
  assert.notEqual(r1.channelId, GENERAL_CHANNEL_ID);

  // Too soon -> skipped by cooldown
  const rCool = await runAutonomousPulse({ isActiveWindow: true, api, store, nowMs: 10_000_000 + 60_000 });
  assert.equal(rCool.skipped, true);
  assert.equal(rCool.reason, "cooldown");

  // After 9 hours -> rotates to next topic (never repeats r1.topicId)
  const r2 = await runAutonomousPulse({ isActiveWindow: true, api, store, nowMs: 10_000_000 + 9 * 60 * 60_000 });
  assert.equal(r2.ok, true);
  assert.equal(r2.published, true);
  assert.notEqual(r2.topicId, r1.topicId);
  assert.notEqual(r2.channelId, GENERAL_CHANNEL_ID);
  assert.equal(posted.length, 2);
});

test("teammate: combinatorial lexicon generates high variety across ES / EN / CA and racing topics", () => {
  for (const [lang, msg] of [
    ["es", "hola"],
    ["en", "hey there"],
    ["ca", "bon dia"],
  ]) {
    const replies = new Set();
    let prev = "";
    for (let i = 0; i < 6; i++) {
      const r = buildConversationalReply(msg, { lang, channelKey: `var-${lang}` });
      assert.ok(r && r.length > 15);
      assert.notEqual(r, prev, `back-to-back duplicate in ${lang}`);
      assert.doesNotMatch(r, /\bhymo\b/i);
      assert.equal(/^[\p{Extended_Pictographic}]/u.test(r), false);
      replies.add(r);
      prev = r;
    }
    assert.ok(replies.size >= 5, `expected high variety in ${lang}, got ${replies.size}`);
  }

  // Domain-specific racing topics in ES / EN / CA
  const pitEs = buildConversationalReply("cómo cuadramos el pit stop en GT Sprint?", { lang: "es", channelKey: "top-1", allowCasualFallback: true });
  assert.match(pitEs, /pit stop|undercut|box/i);
  const deltaEn = buildConversationalReply("losing time in sector 2 on the delta", { lang: "en", channelKey: "top-2", allowCasualFallback: true });
  assert.match(deltaEn, /delta|sector|split|brake/i);
  const qualyCa = buildConversationalReply("algun consell per la classificació?", { lang: "ca", channelKey: "top-3", allowCasualFallback: true });
  assert.match(qualyCa, /classificaci[oó]|volta|outlap|qualy/i);
  const protestEs = buildConversationalReply("me han tirado fuera, pongo protesta?", { lang: "es", channelKey: "top-4", allowCasualFallback: true });
  assert.match(protestEs, /protesta|replay|Sporting Code|clip/i);
});

test("teammate: contextual reactions (6 categories + attachments) & milestone comments with cooldowns", () => {
  assert.equal(pickTeammateReaction("¡Pole y P1 en GT Sprint!"), "🏆");
  assert.equal(pickTeammateReaction("Nuevo PB y vuelta rápida en Monza"), "⏱️");
  assert.equal(pickTeammateReaction("Setup actualizado para Watkins Glen"), "🔧");
  assert.equal(pickTeammateReaction("", { attachments: [{ filename: "MMT_P911_MNZ_R.sto" }] }), "🔧");
  assert.equal(pickTeammateReaction("Os dejo la nueva livery del Ferrari"), "🎨");
  assert.equal(pickTeammateReaction("", { attachments: [{ filename: "monza_shot.png" }] }), "🎨");
  assert.equal(pickTeammateReaction("Resolución de protesta recibida de stewards"), "⚖️");
  assert.equal(pickTeammateReaction("Arranca el stint de endurance en box"), "🏁");

  // Milestone comments: blocked in #general, blocked for bots, respects cooldown
  assert.equal(pickMilestoneComment({ content: "He bajado 4 décimas, nuevo PB!", channelId: GENERAL_CHANNEL_ID }), null);
  assert.equal(pickMilestoneComment({ content: "He bajado 4 décimas, nuevo PB!", channelId: "1374758830977712148", isBot: true }), null);

  const m1 = pickMilestoneComment({
    content: "He bajado 4 décimas, nuevo PB en Monza!",
    channelId: "1374758830977712148",
    lastCommentMs: 0,
    nowMs: 10_000_000,
  });
  assert.ok(m1 && m1.kind === "pb" && m1.content.length > 15);
  assert.equal(/^[\p{Extended_Pictographic}]/u.test(m1.content), false);

  // Cooldown blocks immediate second milestone comment
  assert.equal(
    pickMilestoneComment({
      content: "Os dejo el setup de carrera",
      channelId: "1374758830977712148",
      lastCommentMs: 10_000_000,
      nowMs: 10_000_000 + 60_000,
    }),
    null,
  );

  // After cooldown -> allowed for .sto share, weather shift, and team shoutout (CA/EN)
  const m2 = pickMilestoneComment({
    content: "Aquí va el de Monza",
    attachments: [{ filename: "MMT_P911_MNZ_R.sto" }],
    channelId: "1218987338600939590",
    lastCommentMs: 0,
    nowMs: 20_000_000,
  });
  assert.ok(m2 && m2.kind === "setupShared");

  const m3 = pickMilestoneComment({
    content: "Som-hi Muntrume! Bon dia a tots!",
    channelId: "1374758830977712148",
    lastCommentMs: 0,
    nowMs: 30_000_000,
  });
  assert.ok(m3 && m3.kind === "teamShoutout" && m3.lang === "ca");
});

test("teammate: unmentioned replies respond naturally in ES/EN/CA with anti-loop, cooldown and #general guard", () => {
  const env = { GENERAL_CHANNEL_ID: "1188239583478022167" };
  const setupsCh = "1218987338600939590";

  // ES greeting without @mention in allowed channel -> natural reply
  const es = pickUnmentionedReply({
    content: "Buenas!",
    channelId: setupsCh,
    userId: "u1",
    nowMs: 1_000_000,
    env,
  });
  assert.ok(es && es.lang === "es" && es.content.length > 5 && !/\bhymo\b/i.test(es.content));

  // EN question without @mention -> teammate opinion in EN
  const en = pickUnmentionedReply({
    content: "What do you think about tyre pressures at Monza?",
    channelId: "1374758830977712148",
    userId: "u2",
    nowMs: 1_000_000,
    env,
  });
  assert.ok(en && en.lang === "en" && en.content.length > 10);

  // CA greeting without @mention -> natural CA reply
  const ca = pickUnmentionedReply({
    content: "Bon dia equip!",
    channelId: "1351882142078079017",
    userId: "u3",
    nowMs: 1_000_000,
    env,
  });
  assert.ok(ca && ca.lang === "ca" && ca.content.length > 5);

  // Anti-loop: bot messages, #general, and cooldowns are blocked
  assert.equal(pickUnmentionedReply({ content: "Buenas!", channelId: setupsCh, userId: "b1", isBot: true, nowMs: 1_000_000, env }), null);
  assert.equal(pickUnmentionedReply({ content: "Buenas!", channelId: "1188239583478022167", userId: "u1", nowMs: 1_000_000, env }), null);
  assert.equal(pickUnmentionedReply({ content: "Buenas!", channelId: setupsCh, userId: "u1", lastChannelReplyMs: 990_000, nowMs: 1_000_000, env }), null);
  assert.equal(pickUnmentionedReply({ content: "Buenas!", channelId: setupsCh, userId: "u1", lastUserReplyMs: 990_000, nowMs: 1_000_000, env }), null);
});

test("teammate: race outcome reactions distinguish good vs bad races in ES/EN/CA and block #general", () => {
  const env = { GENERAL_CHANNEL_ID: "1188239583478022167" };
  const racesCh = "1374758830977712148";

  // Structured good report (P2, +48 iR, 0x) -> good congrats
  assert.equal(classifyRaceOutcome("", { finishPos: 2, startPos: 6, irDelta: 48, incidents: 0 }), "good");
  const goodReply = pickRaceOutcomeReply({
    content: "Gran carrera en Monza, P2 y +48 iR con 0x!",
    parsedReport: { finishPos: 2, startPos: 6, irDelta: 48, incidents: 0 },
    channelId: racesCh,
    nowMs: 2_000_000,
    env,
  });
  assert.ok(goodReply && goodReply.outcome === "good" && goodReply.lang === "es");

  // Structured bad report (-62 iR, 12x) -> constructive encouragement in EN
  assert.equal(classifyRaceOutcome("", { finishPos: 18, irDelta: -62, srDelta: -0.24, incidents: 12 }), "bad");
  const badEn = pickRaceOutcomeReply({
    content: "Terrible race, got wrecked on lap 1 and lost iR",
    parsedReport: { finishPos: 18, irDelta: -62, srDelta: -0.24, incidents: 12 },
    channelId: "1351882142078079017",
    nowMs: 2_000_000,
    env,
  });
  assert.ok(badEn && badEn.outcome === "bad" && badEn.lang === "en");

  // Catalan bad race comment -> CA encouragement
  const badCa = pickRaceOutcomeReply({
    content: "Mala cursa avui, em van tirar a la primera volta",
    channelId: "1302272941643272243",
    nowMs: 2_000_000,
    env,
  });
  assert.ok(badCa && badCa.outcome === "bad" && badCa.lang === "ca");

  // Never in #general, never self-bot, respects cooldown
  assert.equal(pickRaceOutcomeReply({ content: "Gané en Monza!", channelId: "1188239583478022167", nowMs: 2_000_000, env }), null);
  assert.equal(pickRaceOutcomeReply({ content: "Gané en Monza!", channelId: racesCh, isSelfBot: true, nowMs: 2_000_000, env }), null);
  assert.equal(pickRaceOutcomeReply({ content: "Gané en Monza!", channelId: racesCh, lastReplyMs: 1_990_000, nowMs: 2_000_000, env }), null);
});

test("commands: buildDeduplicatedCommandSets removes duplicates, keeps essentials and clears global overlap", () => {
  const withDupes = [
    ...AUTOSORT_COMMANDS,
    { name: "roles", description: "duplicado" },
    { name: "comando-obsoleto-extra", description: "no esencial" },
  ];
  const { guildPayload, globalPayload } = buildDeduplicatedCommandSets(ONBOARDING_COMMANDS, withDupes);
  const names = guildPayload.map((c) => c.name.toLowerCase());
  assert.equal(names.length, new Set(names).size, "no duplicate command names");
  assert.ok(names.includes("roles"));
  assert.ok(names.includes("invitar"));
  assert.ok(names.includes("niveles"));
  assert.ok(names.includes("pista"));
  assert.ok(names.includes("recordatorio"));
  assert.ok(names.includes("laps"));
  assert.ok(names.includes("tracks"));
  assert.ok(names.includes("cars"));
  assert.ok(names.includes("guia"));
  assert.ok(names.includes("onboarding"));
  assert.equal(names.filter((n) => n === "roles").length, 1);
  assert.deepEqual(globalPayload, [], "global payload stays empty to prevent 2x guild/global duplicates");
});

test("teammate: human typing indicator + natural length-scaled delay (0 D1, 0 DO writes, #general blocked)", async () => {
  const shortMs = computeHumanTypingDelayMs("Buenas!", { rng: () => 0.5 });
  const longMs = computeHumanTypingDelayMs("a".repeat(220), { rng: () => 0.5 });
  assert.ok(shortMs >= 700 && shortMs <= 2200);
  assert.ok(longMs >= shortMs && longMs <= 2200);

  const calls = [];
  const sleeps = [];
  const fakeApi = async (method, route, body) => {
    calls.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "m1" } };
  };
  const out = await sendHumanReply({
    channelId: "1218987338600939590",
    payload: { content: "Buen ritmo en Monza, guarda goma trasera." },
    api: fakeApi,
    env: { GENERAL_CHANNEL_ID: "1188239583478022167" },
    sleep: async (ms) => { sleeps.push(ms); },
    rng: () => 0.5,
  });
  assert.equal(out.ok, true);
  assert.equal(out.typingSent, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].route, "/channels/1218987338600939590/typing");
  assert.equal(calls[1].route, "/channels/1218987338600939590/messages");
  assert.equal(sleeps.length, 1);
  assert.ok(sleeps[0] >= 700 && sleeps[0] <= 2200);

  // Typing 401/error does not break message delivery
  const errCalls = [];
  const errOut = await sendHumanReply({
    channelId: "1374758830977712148",
    payload: { content: "A por el siguiente stint." },
    api: async (m, r) => {
      errCalls.push(r);
      if (r.endsWith("/typing")) return { ok: false, status: 401 };
      return { ok: true, status: 200 };
    },
    env: { GENERAL_CHANNEL_ID: "1188239583478022167" },
    sleep: async () => {},
  });
  assert.equal(errOut.ok, true);
  assert.equal(errOut.typingSent, false);
  assert.deepEqual(errCalls, ["/channels/1374758830977712148/typing", "/channels/1374758830977712148/messages"]);

  // #general is strictly blocked (0 typing, 0 messages)
  const genCalls = [];
  const genOut = await sendHumanReply({
    channelId: "1188239583478022167",
    payload: { content: "hola" },
    api: async (_m, r) => { genCalls.push(r); return { ok: true }; },
    env: { GENERAL_CHANNEL_ID: "1188239583478022167" },
    sleep: async () => {},
  });
  assert.equal(genOut.ok, false);
  assert.equal(genOut.skipped, true);
  assert.equal(genCalls.length, 0);
});
