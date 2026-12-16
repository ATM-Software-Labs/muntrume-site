import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createConversationEngine,
  createChannelMemory,
  buildCompactSystemPrompt,
  buildNaturalFallbackReply,
} from "../../workers/muntru-bot/conversation-engine.mjs";

const RIGID_FAQ_RE = /esto es lo que encuentro|¿c[oó]mo cargo un setup|¿d[oó]nde est[aá]n las skins|no tengo dato confirmado para esa consulta concreta/i;

test("conversation-engine: answers via AI with compact Muntrume persona and rolling RAM memory (0 D1)", async () => {
  let seenBody = null;
  const fakeFetch = async (_url, opts) => {
    seenBody = JSON.parse(opts.body);
    return {
      ok: true,
      async json() {
        return { answer: "En Monza con el Chevy Z06 prueba MMT_Z06_MNZ_R y cuida la frenada de T1 sin bloquear delante." };
      },
    };
  };

  const engine = createConversationEngine({
    env: { MUNTRUME_AI_ENDPOINT: "https://ai.muntru.me/api/ai", MUNTRUME_AI_TIER: "lite" },
    fetchImpl: fakeFetch,
  });

  engine.remember("ch-setups", { author: "Alberto", text: "Estoy probando el Chevy en Monza", isBot: false });
  const out = await engine.reply({
    text: "<@1581452035994292278> ¿qué setup monto para carrera?",
    channelId: "ch-setups",
    authorName: "Alberto",
  });

  assert.equal(out.source, "ai");
  assert.equal(out.d1Reads, 0);
  assert.equal(out.lang, "es");
  assert.match(out.content, /MMT_Z06_MNZ_R/);
  assert.doesNotMatch(out.content, RIGID_FAQ_RE);
  assert.doesNotMatch(out.content, /\bhymo\b/i);
  assert.ok(seenBody && seenBody.system.includes("MMT_Z06_MNZ_R") && seenBody.system.includes("Estoy probando el Chevy en Monza"));
});

test("conversation-engine: safe natural fallback on AI timeout/error in ES/EN/CA without rigid FAQ menus", async () => {
  const failingFetch = async () => {
    throw new Error("timeout");
  };

  const engine = createConversationEngine({
    env: { MUNTRUME_AI_ENDPOINT: "https://ai.muntru.me/api/ai" },
    fetchImpl: failingFetch,
  });

  // 1) Chevy Monza question (ES)
  const chevyEs = await engine.reply({
    text: "¿Tenéis ya los setups del Chevy para Monza?",
    channelId: "ch-1",
  });
  assert.equal(chevyEs.source, "natural_fallback");
  assert.equal(chevyEs.d1Reads, 0);
  assert.match(chevyEs.content, /MMT_Z06_MNZ_R/);
  assert.doesNotMatch(chevyEs.content, RIGID_FAQ_RE);

  // 2) Strategy / tyre question (EN)
  const stratEn = await engine.reply({
    text: "What tyre pressure and brake bias tip do you have for a long stint in the rain?",
    channelId: "ch-2",
  });
  assert.equal(stratEn.source, "natural_fallback");
  assert.equal(stratEn.lang, "en");
  assert.ok(stratEn.content.length > 20);
  assert.doesNotMatch(stratEn.content, RIGID_FAQ_RE);
  assert.doesNotMatch(stratEn.content, /timeout|error|stack/i);

  // 3) Skins / livery question (CA)
  const skinsCa = await engine.reply({
    text: "On puc baixar les skins de l'equip per a Trading Paints?",
    channelId: "ch-3",
  });
  assert.equal(skinsCa.source, "natural_fallback");
  assert.equal(skinsCa.lang, "ca");
  assert.match(skinsCa.content, /skins\.muntru\.me/);
  assert.doesNotMatch(skinsCa.content, RIGID_FAQ_RE);

  // 4) Casual general conversation (ES)
  const casual = buildNaturalFallbackReply({ text: "Buenas, qué tal va el día?", channelId: "ch-4" });
  assert.ok(casual.length > 5);
  assert.doesNotMatch(casual, RIGID_FAQ_RE);
});

test("conversation-engine: filters out rigid FAQ or forbidden brand even if AI returns them", async () => {
  const badAiFetch = async () => ({
    ok: true,
    async json() {
      return { answer: "Esto es lo que encuentro: ¿Cómo cargo un setup? Prueba HYMO." };
    },
  });
  const engine = createConversationEngine({
    env: { MUNTRUME_AI_ENDPOINT: "https://ai.muntru.me/api/ai" },
    fetchImpl: badAiFetch,
  });
  const out = await engine.reply({ text: "¿Cómo cargo un setup en iRacing?", channelId: "ch-5" });
  assert.equal(out.source, "natural_fallback");
  assert.doesNotMatch(out.content, RIGID_FAQ_RE);
  assert.doesNotMatch(out.content, /\bhymo\b/i);
});

test("conversation-engine: RAM channel memory bounds channels and messages per channel", () => {
  const mem = createChannelMemory({ maxChannels: 2, maxMessagesPerChannel: 3 });
  for (let i = 1; i <= 5; i++) mem.remember("c1", { author: "P", text: `msg ${i}` });
  assert.equal(mem.recent("c1").length, 3);
  assert.equal(mem.recent("c1")[0].text, "msg 3");
  mem.remember("c2", { author: "P", text: "hola" });
  mem.remember("c3", { author: "P", text: "adeu" });
  assert.equal(mem.size(), 2);

  const prompt = buildCompactSystemPrompt({ lang: "ca", recentMessages: mem.recent("c3") });
  assert.match(prompt, /Catalan/);
  assert.match(prompt, /adeu/);
});
