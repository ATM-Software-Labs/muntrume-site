import test from "node:test";
import assert from "node:assert/strict";
import {
  radarDigestAllowed, isImportantRaceEvent, runRadarCycle,
  RADAR_INTERVAL_MS, RADAR_DIGEST_MIN_GAP_MS, RADAR_DIGEST_MAX_PER_WEEK, RADAR_DIGEST_LOG_KEY,
} from "../../workers/muntru-bot/radar.mjs";

const H = 3600_000;

test("radar limit: RACES digest at most once per 24 h and 3 per 7 days; polling no longer every 6 h", () => {
  assert.ok(RADAR_INTERVAL_MS >= 12 * H);
  assert.equal(RADAR_DIGEST_MIN_GAP_MS, 24 * H);
  assert.equal(RADAR_DIGEST_MAX_PER_WEEK, 3);
  const now = Date.parse("2026-12-17T12:00:00Z");
  assert.equal(radarDigestAllowed([], now).ok, true);
  const gap = radarDigestAllowed([now - 6 * H], now);
  assert.equal(gap.ok, false);
  assert.equal(gap.reason, "min_gap");
  assert.equal(gap.nextInMin, 18 * 60);
  const cap = radarDigestAllowed([now - 150 * H, now - 100 * H, now - 50 * H], now);
  assert.equal(cap.ok, false);
  assert.equal(cap.reason, "weekly_cap");
  assert.equal(radarDigestAllowed([now - 200 * H, now - 100 * H, now - 50 * H], now).ok, true); // oldest left the window
});

test("radar limit: RACE FORUM only for important races / special events", () => {
  assert.equal(isImportantRaceEvent({ title: "Creator Series | 4h of Daytona" }), true);
  assert.equal(isImportantRaceEvent({ title: "Petit Le Mans special event 2027" }), true);
  assert.equal(isImportantRaceEvent({ title: "Rolex 24 at Daytona · iRacing Special Event" }), true);
  assert.equal(isImportantRaceEvent({ title: "2027 Season 1 Patch 2 release notes" }), false);
  assert.equal(isImportantRaceEvent({ title: "Snapshot BoP 2027 Season 1 · GT3" }), false);
  assert.equal(isImportantRaceEvent({ title: "GT3 Monza hotlap clip" }), false);
  assert.equal(isImportantRaceEvent(null), false);
});

function harness() {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  const api = async (method, route) => {
    calls.push({ method, route });
    if (method === "GET") return { ok: true, status: 200, data: { type: 15, available_tags: [] } };
    if (route.includes("/threads")) return { ok: true, status: 201, data: { id: "th1" } };
    return { ok: true, status: 200, data: { id: "dg1" } };
  };
  return { mem, store, calls, api };
}

test("radar limit: generic news posts a digest but never opens a RACE FORUM thread", async () => {
  const h = harness();
  const feed = { items: [
    { id: "p1", source: "iracing", title: "iRacing 2027 Season 1 GT3 patch notes", url: "https://iracing.com/p1" },
    { id: "p2", source: "youtube", title: "IMSA GT3 Watkins Glen onboard", url: "https://youtube.com/watch?v=aaaaaaaaaaa" },
  ] };
  const r = await runRadarCycle({ env: {}, api: h.api, store: h.store, fallbackFeed: feed, fetchImpl: null, now: new Date("2026-12-17T08:00:00Z") });
  assert.equal(r.skipped, false);
  assert.equal(r.forumThreadId, null);
  assert.equal(h.calls.some((c) => c.route.includes("1351882142078079017")), false);
  assert.equal(h.mem.get(RADAR_DIGEST_LOG_KEY).length, 1);

  // 13 h later the polling cooldown is over but the 24 h RACES limit still holds
  const feed2 = { items: [{ id: "p3", source: "iracing", title: "IMSA 2027 S1 hotfix GT3", url: "https://iracing.com/p3" }] };
  const r2 = await runRadarCycle({ env: {}, api: h.api, store: h.store, fallbackFeed: feed2, fetchImpl: null, now: new Date("2026-12-17T21:00:00Z") });
  assert.equal(r2.skipped, true);
  assert.equal(r2.reason, "races_digest_limit");
  assert.equal(h.calls.filter((c) => c.method === "POST").length, 1);
});
