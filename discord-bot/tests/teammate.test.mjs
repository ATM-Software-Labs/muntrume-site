import test from "node:test";
import assert from "node:assert/strict";
import {
  pickTeammateReaction,
  canReactInChannel,
  buildTeammateOpinion,
  isTeammateOpinionPrompt,
  createQuestionRescueTracker,
} from "../../workers/muntru-bot/teammate.mjs";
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
