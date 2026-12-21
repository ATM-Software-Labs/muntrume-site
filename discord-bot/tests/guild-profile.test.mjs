import test from "node:test";
import assert from "node:assert/strict";
import { createGuildProfileStore, shouldRunAutoOnboarding } from "../../workers/muntru-bot/guild-profile.mjs";

test("new guild receives neutral zero-spam defaults without D1 or prior config", async () => {
  const store = createGuildProfileStore({ ttlMs: 60_000 });
  const profile = await store.getGuildProfile("999000111222333");
  assert.equal(profile.guildId, "999000111222333");
  assert.equal(profile.onboardingMode, "lazy");
  assert.equal(profile.autoCreateChannels, false);
  assert.equal(profile.autoCreateEmojis, false);
  assert.equal(profile.autoSendWelcome, false);
  assert.equal(profile.emailEnabled, false);
  assert.equal(profile.source, "defaults");
});

test("in-memory TTL cache avoids redundant loader calls", async () => {
  const store = createGuildProfileStore({ ttlMs: 10_000 });
  let calls = 0;
  const loader = async () => {
    calls++;
    return { digestFrequency: "weekly" };
  };
  const p1 = await store.getGuildProfile("123", { loader, now: 1000 });
  const p2 = await store.getGuildProfile("123", { loader, now: 5000 });
  const p3 = await store.getGuildProfile("123", { loader, now: 12_000 });
  assert.equal(p1.cacheHit, false);
  assert.equal(p2.cacheHit, true);
  assert.equal(p3.cacheHit, false);
  assert.equal(calls, 2);
});

test("loader failure falls back cleanly to neutral defaults", async () => {
  const store = createGuildProfileStore({ ttlMs: 60_000 });
  const profile = await store.getGuildProfile("456", {
    loader: async () => {
      throw new Error("D1 unavailable");
    },
  });
  assert.equal(profile.source, "fallback");
  assert.equal(profile.autoCreateChannels, false);
});

test("shouldRunAutoOnboarding requires explicit /setup-wizard command", () => {
  assert.equal(shouldRunAutoOnboarding({ onboardingMode: "lazy" }), false);
  assert.equal(shouldRunAutoOnboarding({ onboardingMode: "lazy" }, { explicitCommand: false }), false);
  assert.equal(shouldRunAutoOnboarding({ onboardingMode: "lazy" }, { explicitCommand: true }), true);
});
