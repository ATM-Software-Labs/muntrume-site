import assert from "node:assert/strict";
import test from "node:test";
import { buildPilotosResponse, normalizePilotPayload } from "./normalizer.mjs";

const ROSTER = [
  { slug: "alberto", custId: 1001, number: 16, name: "Alberto", irating: 2100 },
  { slug: "mateo", custId: 1002, number: 1, name: "Mateo", irating: null },
];

test("normalizePilotPayload tolerates nested iRacePlan schemas and keeps partial matches isolated", () => {
  const upstream = {
    roster: [
      {
        cust_id: 1001,
        licenses: { sports_car: { irating: 2450, safety_rating: 3.85 } },
        irating_delta: 42,
      },
    ],
  };

  const merged = normalizePilotPayload(upstream, ROSTER);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].irating, 2450);
  assert.equal(merged[0].safetyRating, 3.85);
  assert.equal(merged[0].lastRaceDelta, 42);
  assert.equal(merged[0].dataSource, "live");
  assert.equal(merged[0].status, "ok");

  assert.equal(merged[1].dataSource, "fallback");
  assert.equal(merged[1].status, "no_data");
});

test("buildPilotosResponse falls back cleanly on missing API key without leaking secrets", async () => {
  const res = await buildPilotosResponse({
    env: {},
    fallbackDrivers: ROSTER,
    now: () => new Date("2026-12-22T12:00:00.000Z"),
  });
  assert.equal(res.ok, true);
  assert.equal(res.source, "fallback");
  assert.equal(res.reason, "missing_api_key");
  assert.equal(res.drivers[0].status, "ok");
  assert.equal(res.drivers[1].status, "no_data");
});
