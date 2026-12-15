import test from "node:test";
import assert from "node:assert/strict";
import {
  detectOutreachLang,
  isOptOutMessage,
  recordOptOut,
  evaluateOutreachSend,
  diagnoseSetupIssue,
  SETUP_NOTES_SIGNATURE,
} from "../../workers/muntru-bot/outreach-optout.mjs";

test("outreach-optout: detects ES/EN from bio or prior messages (0 D1)", () => {
  assert.equal(detectOutreachLang({ bio: "Simracer from UK, love endurance race pace and setups" }), "en");
  assert.equal(detectOutreachLang({ bio: "Piloto de iRacing, carreras de resistencia y GT3" }), "es");
  assert.equal(detectOutreachLang({ bio: "", recentMessages: ["thanks mate, great lap times"] }), "en");
});

test("outreach-optout: immediate opt-out on ES/EN refusals permanently blocks further outreach", async () => {
  for (const phrase of [
    "no me interesa",
    "no",
    "no gracias",
    "paso",
    "déjalo",
    "no me escribas",
    "not interested",
    "no thanks",
    "stop",
    "unsubscribe",
  ]) {
    assert.equal(isOptOutMessage(phrase), true, `expected opt-out for: ${phrase}`);
  }
  assert.equal(isOptOutMessage("quiero probar el setup de Monza"), false);

  const kv = new Map();
  const store = { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v) };

  // First welcome allowed
  const s1 = await evaluateOutreachSend({
    userId: "u-100",
    kind: "welcome",
    bio: "GT3 driver, thanks!",
    store,
    nowMs: 10_000_000,
  });
  assert.equal(s1.allowed, true);
  assert.equal(s1.lang, "en");
  assert.equal(s1.d1Reads, 0);

  // Cooldown blocks immediate second outreach
  const sCool = await evaluateOutreachSend({
    userId: "u-100",
    kind: "promo",
    store,
    nowMs: 10_000_000 + 60_000,
  });
  assert.equal(sCool.allowed, false);
  assert.equal(sCool.reason, "cooldown_active");

  // User replies "no me interesa" -> permanent opt-out
  await recordOptOut({ userId: "u-100", reason: "dm_opt_out", store });
  const sBlocked = await evaluateOutreachSend({
    userId: "u-100",
    kind: "return",
    store,
    nowMs: 10_000_000 + 30 * 24 * 60 * 60_000,
  });
  assert.equal(sBlocked.allowed, false);
  assert.equal(sBlocked.reason, "opted_out");
});

test("outreach-optout: diagnoseSetupIssue gives practical advice and official Muntrume signature", () => {
  const diag = diagnoseSetupIssue("El coche tiene subviraje y falta subir a Garage 61");
  assert.equal(diag.missingG61, true);
  assert.equal(diag.d1Reads, 0);
  assert.match(diag.reply, /ARB delantero/i);
  assert.match(diag.reply, /Garage 61/i);
  assert.ok(diag.reply.includes(SETUP_NOTES_SIGNATURE));
});
