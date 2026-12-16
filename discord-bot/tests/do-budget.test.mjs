import { test } from "node:test";
import assert from "node:assert/strict";
import { createCachedDoStore, createAlarmScheduler } from "../../workers/muntru-bot/do-budget.mjs";
import { createDailyDigest } from "../../workers/muntru-bot/daily-digest.mjs";
import { buildTeammateOpinion, canReactInChannel } from "../../workers/muntru-bot/teammate.mjs";

function makeMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const counts = { get: 0, put: 0, del: 0 };
  return {
    counts,
    async get(keyOrKeys) {
      counts.get += 1;
      if (Array.isArray(keyOrKeys)) {
        const res = new Map();
        for (const k of keyOrKeys) {
          if (map.has(k)) res.set(k, map.get(k));
        }
        return res;
      }
      return map.get(keyOrKeys);
    },
    async put(keyOrObj, val) {
      counts.put += 1;
      if (keyOrObj && typeof keyOrObj === "object" && !Array.isArray(keyOrObj)) {
        for (const [k, v] of Object.entries(keyOrObj)) map.set(k, v);
      } else {
        map.set(keyOrObj, val);
      }
    },
    async delete(keyOrKeys) {
      counts.del += 1;
      const keys = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
      for (const k of keys) map.delete(k);
    },
  };
}

test("do-budget: createCachedDoStore caches reads and skips no-op writes", async () => {
  const raw = makeMockStorage({ active_window_config: { startHour: 9, endHour: 23 } });
  const store = createCachedDoStore(raw);

  // First read hits underlying DO storage once; subsequent reads are pure in-memory cache hits
  const v1 = await store.get("active_window_config");
  const v2 = await store.get("active_window_config");
  assert.deepEqual(v1, { startHour: 9, endHour: 23 });
  assert.deepEqual(v2, v1);
  assert.equal(raw.counts.get, 1);

  // Writing an identical value skips storage.put completely
  const wroteSame = await store.put("active_window_config", { startHour: 9, endHour: 23 });
  assert.equal(wroteSame, false);
  assert.equal(raw.counts.put, 0);

  // Writing a changed value persists once; repeating skips again
  const wroteChanged = await store.put("active_window_config", { startHour: 8, endHour: 23 });
  assert.equal(wroteChanged, true);
  assert.equal(raw.counts.put, 1);

  // Batch put skips unchanged keys and writes only dirty keys
  const wroteBatchSame = await store.put({ active_window_config: { startHour: 8, endHour: 23 } });
  assert.equal(wroteBatchSame, false);
  assert.equal(raw.counts.put, 1);

  // Delete invalidates cache
  await store.delete("active_window_config");
  assert.equal(await store.get("active_window_config"), undefined);
  assert.equal(raw.counts.del, 1);
  assert.equal(raw.counts.get, 2);

  const st = store.stats();
  assert.ok(st.cacheHits >= 1);
  assert.ok(st.skippedWrites >= 2);
});

test("do-budget: createAlarmScheduler throttles heavy maintenance and seq writes across 41s heartbeats", () => {
  const sched = createAlarmScheduler({
    maintenanceIntervalMs: 15 * 60_000,
    fastIntervalMs: 2 * 60_000,
    seqPersistIntervalMs: 10 * 60_000,
  });

  const t0 = 1_700_000_000_000;
  let fastRuns = 0;
  let maintRuns = 0;
  let seqWrites = 0;

  // Simulate 22 Discord heartbeats (~15 minutes at 41.25s each)
  for (let i = 0; i < 22; i++) {
    const now = t0 + i * 41_250;
    const seq = 100 + Math.floor(i / 3); // seq changes every ~2 min
    if (sched.shouldRunFast(now)) fastRuns += 1;
    if (sched.shouldRunMaintenance(now)) maintRuns += 1;
    if (sched.shouldPersistSeq(seq, now)) seqWrites += 1;
  }

  // Heavy maintenance runs once (not 22 times!), seq persists at most twice, fast runs ~7-8 times
  assert.equal(maintRuns, 1);
  assert.ok(seqWrites <= 2, `expected <= 2 seq writes, got ${seqWrites}`);
  assert.ok(fastRuns >= 6 && fastRuns <= 9, `expected ~7 fast runs, got ${fastRuns}`);

  // Unchanged seq (equal to lastPersistedSeq) never triggers a write, even when forced
  const lastSeq = sched.snapshot().lastPersistedSeq;
  assert.equal(sched.shouldPersistSeq(lastSeq, t0 + 25 * 60_000, { force: true }), false);
  // New seq forced on sleep/close persists immediately
  assert.equal(sched.shouldPersistSeq(lastSeq + 1, t0 + 25 * 60_000 + 1000, { force: true }), true);
});

test("do-budget: daily-digest coalesces chat burst writes and ignores bots/webhooks", async () => {
  let clock = Date.parse("2026-12-16T12:00:00Z");
  const raw = makeMockStorage();
  const store = createCachedDoStore(raw);
  const digest = createDailyDigest({
    env: { DAILY_DIGEST_ENABLED: "1", DAILY_DIGEST_PERSIST_MS: "300000" },
    store,
    now: () => clock,
    log: () => {},
  });

  // Bot and webhook messages cause 0 writes and 0 reads
  await digest.recordMessage({ channel_id: "123", author: { id: "9", bot: true }, content: "bot msg" });
  await digest.recordMessage({ channel_id: "123", webhook_id: "8", author: { id: "7" }, content: "hook" });
  assert.equal(raw.counts.put, 0);

  // 10 human messages within 30 seconds -> only 1 initial write (rest coalesced in memory)
  for (let i = 0; i < 10; i++) {
    clock += 3_000;
    await digest.recordMessage({
      channel_id: "1218987338600939590",
      author: { id: "1001", bot: false },
      content: `Probando setup GT3 vuelta ${i}`,
    });
  }
  assert.equal(raw.counts.put, 1);
  const snap = await digest.snapshot();
  assert.equal(snap.messages, 10);

  // Explicit flush before sleep persists the coalesced state once
  assert.equal(await digest.flush(), true);
  assert.equal(raw.counts.put, 2);
  // Second flush with no new changes is a no-op
  assert.equal(await digest.flush(), false);
  assert.equal(raw.counts.put, 2);
});

test("do-budget: teammate responses stay agile in ES/EN/CA while #general stays strictly protected", () => {
  const es = buildTeammateOpinion("¿Qué opinas del desgaste en Spa con GT3?", { channelKey: "ch-setups" });
  const en = buildTeammateOpinion("What do you think about fuel saving at Monza?", { channelKey: "ch-races" });
  const ca = buildTeammateOpinion("Què opines del ritme de cursa a Monza amb el GT3?", { channelKey: "ch-community" });
  assert.ok(es.length > 15 && !/\bhymo\b/i.test(es));
  assert.ok(en.length > 15 && !/\bhymo\b/i.test(en));
  assert.ok(ca.length > 15 && !/\bhymo\b/i.test(ca));

  const env = { GENERAL_CHANNEL_ID: "1188239583478022167" };
  assert.equal(
    canReactInChannel({ channelId: "1188239583478022167", isBot: false, isDm: false, lastReactMs: 0, nowMs: 1_000_000, env }),
    false,
  );
  assert.equal(
    canReactInChannel({ channelId: "1218987338600939590", isBot: false, isDm: false, lastReactMs: 0, nowMs: 1_000_000, env }),
    true,
  );
});
