import test from "node:test";
import assert from "node:assert/strict";
import {
  validateLapRecord,
  validateTeamRecord,
  validateDriverProfile,
  validateDriverRatingsSnapshot,
  validateBopSnapshot,
  validateSyncHealth,
  validateSetupInventorySummary,
  mapApiErrorToUiMessage,
} from "./api-contracts.mjs";

test("validateLapRecord accepts valid lap and rejects null/NaN/missing fields", () => {
  const ok = validateLapRecord({
    track: "Autodromo Nazionale Monza (Grand Prix)",
    model: "Ford Mustang GT3",
    lapMs: 105792,
    lapFormatted: "1:45.792",
    timestampMs: 1796663981207,
  });
  assert.equal(ok.ok, true);

  const badNaN = validateLapRecord({ track: "Monza", car: "GT3", lapMs: Number.NaN });
  assert.equal(badNaN.ok, false);

  const badNull = validateLapRecord(null);
  assert.equal(badNull.ok, false);
});

test("validateTeamRecord enforces HTTPS thumbnail or omission and positive lapMs", () => {
  const ok = validateTeamRecord({
    track: "Suzuka",
    car: "Porsche 911 GT3 R (992)",
    team: "Muntrume Motorsport",
    oldLapMs: 118500,
    newLapMs: 117920,
  });
  assert.equal(ok.ok, true);

  const badThumb = validateTeamRecord({
    track: "Suzuka",
    car: "Porsche 911 GT3 R (992)",
    team: "Muntrume Motorsport",
    newLapMs: 117920,
    thumbnailUrl: "http://insecure.example/img.png",
  });
  assert.equal(badThumb.ok, false);
});

test("validateDriverProfile rejects synthetic Rookie/iRating=1 fallback and accepts real or TEST", () => {
  const okReal = validateDriverProfile({
    name: "Alberto Trujillo",
    number: 16,
    license: "A",
    sr: 3.57,
    irating: 3567,
    ttRating: 1419,
  });
  assert.equal(okReal.ok, true);

  const okTest = validateDriverProfile({
    name: "Piloto Practica",
    license: "TEST",
    irating: null,
    mode: "test",
  });
  assert.equal(okTest.ok, true);

  const badFallback = validateDriverProfile({
    name: "Piloto",
    license: "Rookie",
    irating: 1,
  });
  assert.equal(badFallback.ok, false);

  const badNaN = validateDriverProfile({
    name: "Piloto",
    license: "B",
    irating: Number.NaN,
  });
  assert.equal(badNaN.ok, false);
});

test("validateDriverRatingsSnapshot validates array of drivers", () => {
  const res = validateDriverRatingsSnapshot({
    updatedAt: "2026-12-26T14:08:00+01:00",
    drivers: [
      { name: "Mateo Berbis", number: 1, license: "B", sr: 2.09, irating: 3191, ttRating: 1093 },
    ],
  });
  assert.equal(res.ok, true);
  assert.equal(res.count, 1);

  assert.equal(validateDriverRatingsSnapshot({ updatedAt: "", drivers: [] }).ok, false);
});

test("validateBopSnapshot supports static catalog and live Muntru Bot BoP payload", () => {
  const staticOk = validateBopSnapshot({
    schemaVersion: 1,
    season: "2027 Season 1",
    cars: {
      "Ford Mustang GT3": { car: "Ford Mustang GT3", bopScore: 88, bopTier: "A" },
    },
  });
  assert.equal(staticOk.ok, true);

  const liveOk = validateBopSnapshot({
    ok: true,
    updatedAt: "2026-12-31T21:25:33.633Z",
    parsedLapsCount: 107,
    bestByCategoryBrand: {
      "GT3::Ford": { lapMs: 105792, track: "Monza" },
    },
  });
  assert.equal(liveOk.ok, true);

  assert.equal(validateBopSnapshot({ ok: false }).ok, false);
});

test("validateSyncHealth and validateSetupInventorySummary check required fields", () => {
  assert.equal(validateSyncHealth({ status: "healthy", service: "muntrume-api" }).ok, true);
  assert.equal(
    validateSyncHealth({
      ok: true,
      data: { service: "muntrume-api", version: "2.0.0" },
      meta: { timestamp: "2026-12-31T21:33:42.030Z" },
    }).ok,
    true
  );
  assert.equal(validateSyncHealth({ ok: false }).ok, false);

  assert.equal(
    validateSetupInventorySummary({
      generatedAtUtc: "2026-12-31T20:32:27Z",
      activeSeason: "2027S1",
      totalStoFiles: 666903,
      carsWithSetups: 118,
      topCars: [{ car: "fordmustanggt3", stoCount: 18917 }],
    }).ok,
    true
  );
});

test("mapApiErrorToUiMessage maps 401/403/404/429/503 d1_quota_exceeded/500 cleanly", () => {
  const e401 = mapApiErrorToUiMessage(401);
  assert.equal(e401.code, "unauthorized");
  assert.equal(e401.recoverable, false);

  const e403 = mapApiErrorToUiMessage(403);
  assert.equal(e403.code, "forbidden");

  const e404 = mapApiErrorToUiMessage(404);
  assert.equal(e404.code, "not_found");

  const e429 = mapApiErrorToUiMessage(429, { retryAfter: 20 });
  assert.equal(e429.code, "rate_limited");
  assert.equal(e429.recoverable, true);
  assert.equal(e429.retryAfterSec, 20);

  const e503Quota = mapApiErrorToUiMessage(503, { code: "d1_quota_exceeded" });
  assert.equal(e503Quota.code, "d1_quota_exceeded");
  assert.equal(e503Quota.recoverable, true);
  assert.match(e503Quota.message, /modo local/i);

  const e500 = mapApiErrorToUiMessage(500);
  assert.equal(e500.code, "server_unavailable");
  assert.equal(e500.recoverable, true);
});
