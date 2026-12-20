import test from "node:test";
import assert from "node:assert/strict";
import {
  CACHE_CONTROL_HEADER,
  normalizeDorsal,
  normalizePilotPayload,
  buildPilotosResponse,
} from "../../workers/pilotos-proxy/normalizer.mjs";

const FALLBACK_DRIVERS = [
  { slug: "albertot", custId: 993381, number: "#16", shortName: "Alberto T", fullName: "Alberto Trujillo", role: "Team Principal", badge: "FOUNDER", flag: "🇪🇸" },
  { slug: "mateob", custId: 1134615, number: "#1", shortName: "Mateo B", fullName: "Mateo Berbis", role: "GT3 Endurance", badge: "DRIVER", flag: "🇪🇸" },
  { slug: "pilot22", custId: 2200001, number: "22", shortName: "Pilot 22", fullName: "Pilot Twenty-Two", role: "GT3 Sprint", badge: "DRIVER", flag: "🇪🇸" },
];

const FIXED_NOW = () => new Date("2026-12-20T10:45:00.000Z");

test("normalizeDorsal formats numbers consistently with # prefix", () => {
  assert.equal(normalizeDorsal("#16"), "#16");
  assert.equal(normalizeDorsal("16"), "#16");
  assert.equal(normalizeDorsal(1), "#1");
  assert.equal(normalizeDorsal("  #22 "), "#22");
  assert.equal(normalizeDorsal("01"), "#1");
  assert.equal(normalizeDorsal(""), "");
  assert.equal(normalizeDorsal(null), "");
});

test("normalizePilotPayload merges iRacePlan stats onto fallback snapshot", () => {
  const upstream = {
    updatedAt: "2026-12-20T10:40:00.000Z",
    drivers: [
      { custId: 993381, carNumber: "16", iRating: 3420, safetyRating: 4.12, lastRaceDelta: 48 },
      { number: "#1", irating: 2890, sr: 3.85, delta: -12 },
    ],
  };

  const merged = normalizePilotPayload(upstream, FALLBACK_DRIVERS);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].dorsal, "#16");
  assert.equal(merged[0].irating, 3420);
  assert.equal(merged[0].safetyRating, 4.12);
  assert.equal(merged[0].lastRaceDelta, 48);
  assert.equal(merged[1].dorsal, "#1");
  assert.equal(merged[1].irating, 2890);
  assert.equal(merged[1].safetyRating, 3.85);
  assert.equal(merged[1].lastRaceDelta, -12);
  assert.equal(merged[2].dorsal, "#22");
  assert.equal(merged[2].irating, null);
});

test("buildPilotosResponse returns fallback when IRACEPLAN_API_KEY is missing", async () => {
  const res = await buildPilotosResponse({
    env: {},
    fallbackDrivers: FALLBACK_DRIVERS,
    snapshotUpdated: "2026-11-07",
    now: FIXED_NOW,
  });
  assert.equal(res.ok, true);
  assert.equal(res.source, "fallback");
  assert.equal(res.reason, "missing_api_key");
  assert.equal(res.updatedAt, "2026-12-20T10:45:00.000Z");
  assert.equal(res.drivers[0].dorsal, "#16");
  assert.match(CACHE_CONTROL_HEADER, /s-maxage=120/);
});

test("buildPilotosResponse returns iraceplan source on HTTP 200", async () => {
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      updatedAt: "2026-12-20T10:44:00.000Z",
      drivers: [{ custId: 993381, irating: 3500, safetyRating: 4.5, lastRaceDelta: 65 }],
    }),
  });
  const res = await buildPilotosResponse({
    env: { IRACEPLAN_API_KEY: "test-key" },
    fetchImpl: fakeFetch,
    fallbackDrivers: FALLBACK_DRIVERS,
    now: FIXED_NOW,
  });
  assert.equal(res.ok, true);
  assert.equal(res.source, "iraceplan");
  assert.equal(res.reason, null);
  assert.equal(res.drivers[0].irating, 3500);
  assert.equal(res.drivers[0].lastRaceDelta, 65);
});

for (const [status, expectedReason] of [
  [401, "http_401"],
  [403, "http_403"],
  [429, "http_429"],
  [503, "http_5xx"],
]) {
  test(`buildPilotosResponse falls back cleanly on HTTP ${status}`, async () => {
    const fakeFetch = async () => ({ ok: false, status });
    const res = await buildPilotosResponse({
      env: { IRACEPLAN_API_KEY: "test-key" },
      fetchImpl: fakeFetch,
      fallbackDrivers: FALLBACK_DRIVERS,
      now: FIXED_NOW,
    });
    assert.equal(res.ok, true);
    assert.equal(res.source, "fallback");
    assert.equal(res.reason, expectedReason);
    assert.equal(res.drivers.length, 3);
  });
}

test("buildPilotosResponse falls back cleanly on timeout/abort", async () => {
  const fakeFetch = async () => {
    const err = new Error("The operation was aborted.");
    err.name = "AbortError";
    throw err;
  };
  const res = await buildPilotosResponse({
    env: { IRACEPLAN_API_KEY: "test-key" },
    fetchImpl: fakeFetch,
    fallbackDrivers: FALLBACK_DRIVERS,
    now: FIXED_NOW,
  });
  assert.equal(res.ok, true);
  assert.equal(res.source, "fallback");
  assert.equal(res.reason, "timeout");
});
