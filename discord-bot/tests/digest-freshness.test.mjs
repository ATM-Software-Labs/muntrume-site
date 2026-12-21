import test from "node:test";
import assert from "node:assert/strict";
import {
  filterFreshDispatch,
  buildWeeklyDispatch,
  shouldSendDailyDigest,
} from "../../workers/muntru-bot/digest-freshness.mjs";

const NOW = new Date("2026-12-21T10:00:00.000Z"); // Monday

test("filterFreshDispatch omits stale Le Mans 2026-11-04 dispatch", () => {
  const stale = { title: "Le Mans", date: "2026-11-04" };
  assert.equal(filterFreshDispatch(stale, { mode: "latest-fresh", maxAgeDays: 7, now: NOW }), null);
  assert.equal(filterFreshDispatch(stale, { mode: "off", maxAgeDays: 7, now: NOW }), null);
});

test("filterFreshDispatch keeps fresh dispatch within 7 days", () => {
  const fresh = { title: "Spa Endurance", date: "2026-12-19" };
  assert.deepEqual(filterFreshDispatch(fresh, { mode: "latest-fresh", maxAgeDays: 7, now: NOW }), fresh);
});

test("buildWeeklyDispatch summarizes team results including Mateo Berbis", () => {
  const res = buildWeeklyDispatch(
    [
      { driver: "Alberto Trujillo", track: "Spa", irDelta: 48, incidents: 2 },
      { driver: "Mateo Berbis", track: "Spa", irDelta: -12, incidents: 4 },
    ],
    { now: NOW },
  );
  assert.equal(res.count, 2);
  assert.equal(res.totalIrDelta, 36);
  assert.equal(res.totalIncidents, 6);
  assert.match(res.summary, /2 carreras/);
  assert.match(res.summary, /iR \+36/);
  assert.match(res.summary, /Mateo Berbis/);
});

test("buildWeeklyDispatch returns null when no recent results exist", () => {
  assert.equal(buildWeeklyDispatch([], { now: NOW }), null);
});

test("shouldSendDailyDigest suppresses unchanged or empty runs and respects weekly/off", () => {
  assert.equal(shouldSendDailyDigest({ previousFingerprint: "a", nextFingerprint: "a", racesCount: 3, now: NOW }), false);
  assert.equal(shouldSendDailyDigest({ previousFingerprint: "a", nextFingerprint: "b", racesCount: 0, now: NOW }), false);
  assert.equal(shouldSendDailyDigest({ previousFingerprint: "a", nextFingerprint: "b", racesCount: 2, now: NOW }), true);
  assert.equal(shouldSendDailyDigest({ previousFingerprint: "a", nextFingerprint: "b", racesCount: 2, frequency: "off", now: NOW }), false);
  assert.equal(shouldSendDailyDigest({ previousFingerprint: "a", nextFingerprint: "b", racesCount: 0, frequency: "weekly", now: NOW }), true);
  const tuesday = new Date("2026-12-22T10:00:00.000Z");
  assert.equal(shouldSendDailyDigest({ previousFingerprint: "a", nextFingerprint: "b", racesCount: 2, frequency: "weekly", now: tuesday }), false);
});
