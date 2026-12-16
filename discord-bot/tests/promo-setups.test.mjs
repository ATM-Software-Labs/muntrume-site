import { test } from "node:test";
import assert from "node:assert/strict";
import { reconcileAutomatedChannels } from "../../workers/muntru-bot/progressive-access.mjs";
import { createPromoSetupsManager } from "../../workers/muntru-bot/promo-setups.mjs";
import { buildPreStintBrief, buildQuickSetupHelp } from "../../workers/muntru-bot/conversation-engine.mjs";
import { createCachedDoStore } from "../../workers/muntru-bot/do-budget.mjs";

function makeMemStorage() {
  const m = new Map();
  const counts = { get: 0, put: 0 };
  return {
    counts,
    async get(k) { counts.get += 1; return m.get(k); },
    async put(k, v) { counts.put += 1; m.set(k, v); },
    async delete(k) { m.delete(k); },
  };
}

test("progressive-access: reconcileAutomatedChannels moves uncategorized bop-laps/live-timing into AUTOMATED and removes loose duplicates", async () => {
  const apiCalls = [];
  const fakeApi = async (method, route, body) => {
    apiCalls.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "new-1" } };
  };
  const channels = [
    { id: "cat-info", type: 4, name: "INFO" },
    { id: "cat-auto", type: 4, name: "🤖 AUTOMATED" },
    { id: "1302272941643272243", type: 0, name: "⏱️┃laps", parent_id: "cat-auto" },
    // Canonical bop-laps sitting uncategorized above INFO + a loose duplicate
    { id: "1581819115767599194", type: 0, name: "📊┃bop-laps", parent_id: null },
    { id: "999000111", type: 0, name: "bop-laps", parent_id: null },
    // Canonical live-timing inside AUTOMATED + a loose duplicate above INFO
    { id: "1581819526381834424", type: 0, name: "📡┃live-timing", parent_id: "cat-auto" },
    { id: "999000222", type: 0, name: "live-timing", parent_id: null },
  ];

  const out = await reconcileAutomatedChannels({
    channels,
    guildId: "1188239582865661992",
    roles: { staff: "1", endurance: "2", iracing: "3", fan: "4", muntruBot: "5" },
    api: fakeApi,
    dryRun: false,
  });

  assert.equal(out.targetParentId, "cat-auto");
  assert.equal(out.bopLapsCh.id, "1581819115767599194");
  assert.equal(out.liveTimingCh.id, "1581819526381834424");
  assert.equal(out.movedToAutomated.length, 1);
  assert.equal(out.movedToAutomated[0].id, "1581819115767599194");
  assert.equal(out.duplicatesRemoved.length, 2);
  assert.ok(apiCalls.some((c) => c.method === "PATCH" && c.route === "/channels/1581819115767599194" && c.body.parent_id === "cat-auto"));
  assert.ok(apiCalls.some((c) => c.method === "DELETE" && c.route === "/channels/999000111"));
  assert.ok(apiCalls.some((c) => c.method === "DELETE" && c.route === "/channels/999000222"));
  // Canonical channels were NEVER deleted
  assert.ok(!apiCalls.some((c) => c.method === "DELETE" && (c.route.includes("1581819115767599194") || c.route.includes("1581819526381834424"))));
});

test("promo-setups: 1 pack per car with 14-day expiration, merit lock & unlock, and 0 DO writes for non-promo users (0 D1)", async () => {
  let clock = Date.parse("2026-12-16T12:00:00Z");
  const raw = makeMemStorage();
  const store = createCachedDoStore(raw);
  const mgr = createPromoSetupsManager({
    store,
    env: { PROMO_SETUP_TRIAL_DAYS: "14", PROMO_SETUP_REQUIRED_MERIT: "2" },
    now: () => clock,
  });

  // Non-promo user contribution -> 0 DO writes!
  const noGrant = await mgr.recordContribution({ userId: "user-random", kind: "debrief" });
  assert.equal(noGrant.credited, false);
  assert.equal(noGrant.d1Reads, 0);
  assert.equal(raw.counts.put, 0);

  // Claim 1 pack for Chevy Z06 GT3.R -> active for 14 days
  const claimed = await mgr.claimPack({ userId: "u1", car: "Chevy Z06 GT3.R" });
  assert.equal(claimed.ok, true);
  assert.equal(claimed.d1Reads, 0);
  assert.equal(claimed.grant.status, "active");
  assert.equal(claimed.grant.daysLeft, 14);
  assert.equal(raw.counts.put, 1);

  // Second car claim blocked (1 pack per user)
  const secondCar = await mgr.claimPack({ userId: "u1", car: "Porsche 911 GT3 R" });
  assert.equal(secondCar.ok, false);
  assert.equal(secondCar.reason, "already_claimed");

  // Fast-forward 15 days without merit -> expired & locked!
  clock += 15 * 86_400_000;
  const expired = await mgr.getStatus({ userId: "u1" });
  assert.equal(expired.status, "expired_locked");
  assert.equal(expired.hasAccess, false);

  // Trying to renew without merit -> blocked
  const cantRenew = await mgr.renewOrUnlock({ userId: "u1" });
  assert.equal(cantRenew.ok, false);
  assert.equal(cantRenew.reason, "insufficient_merit");
  assert.equal(cantRenew.missing, 2);

  // Credit 1st contribution (debrief); immediate duplicate same kind hits 12h cooldown (0 writes)
  const c1 = await mgr.recordContribution({ userId: "u1", kind: "debrief" });
  assert.equal(c1.credited, true);
  assert.equal(c1.justUnlocked, false);
  const c1Dup = await mgr.recordContribution({ userId: "u1", kind: "debrief" });
  assert.equal(c1Dup.credited, false);
  assert.equal(c1Dup.reason, "cooldown");

  // Credit 2nd contribution (setup_help) -> automatically unlocks!
  const c2 = await mgr.recordContribution({ userId: "u1", kind: "setup_help" });
  assert.equal(c2.credited, true);
  assert.equal(c2.justUnlocked, true);
  assert.equal(c2.grant.status, "unlocked");
  assert.equal(c2.grant.hasAccess, true);
});

test("conversation-engine: pre-stint brief and quick setup help work in ES/EN/CA with 0 D1 reads", () => {
  const esPre = buildPreStintBrief("Voy a salir a pista en Monza con el Chevy en lluvia", "es");
  assert.ok(esPre && /MMT_Z06_MNZ_R_WET/.test(esPre));

  const enPre = buildPreStintBrief("Ready for my stint at Monza in the dry", "en");
  assert.ok(enPre && /Pre-stint/i.test(enPre));

  const caSetup = buildQuickSetupHelp("Necessito setup per a Monza, el cotxe se me va de atrás", "ca");
  assert.ok(caSetup && caSetup.length > 15 && !/\bhymo\b/i.test(caSetup));
});
