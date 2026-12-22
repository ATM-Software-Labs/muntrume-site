import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateBlindSpot,
  getFixedLayoutForMode,
  resolveOverlayMode,
  shouldShowLastLaps,
} from "./overlay-state-machine.mjs";

test("resolveOverlayMode separates race, replay, pit, menu, and offline", () => {
  assert.equal(resolveOverlayMode({ connected: false }), "offline");
  assert.equal(resolveOverlayMode({ isReplay: true }), "replay");
  assert.equal(resolveOverlayMode({ inGarageMenu: true }), "menu");
  assert.equal(resolveOverlayMode({ onPitRoad: true }), "pit");
  assert.equal(resolveOverlayMode({}), "race");
});

test("shouldShowLastLaps auto-hides after TTL and stays hidden in replay/menu", () => {
  assert.equal(
    shouldShowLastLaps({ mode: "race", lapNumber: 5, lastLapChangeMs: 1000, sessionTimeMs: 4000, ttlMs: 8000 }),
    true
  );
  assert.equal(
    shouldShowLastLaps({ mode: "race", lapNumber: 5, lastLapChangeMs: 1000, sessionTimeMs: 12000, ttlMs: 8000 }),
    false
  );
  assert.equal(
    shouldShowLastLaps({ mode: "replay", lapNumber: 5, lastLapChangeMs: 1000, sessionTimeMs: 2000, ttlMs: 8000 }),
    false
  );
  assert.equal(getFixedLayoutForMode("replay").locked, true);
  assert.equal(getFixedLayoutForMode("replay").lastLaps.hidden, true);
});

test("evaluateBlindSpot shows near-center alert in race only and respects TTL", () => {
  assert.deepEqual(evaluateBlindSpot({ mode: "race", leftDistM: 2.1, rightDistM: null, ageMs: 100 }), {
    visible: true,
    left: true,
    right: false,
  });
  assert.deepEqual(evaluateBlindSpot({ mode: "replay", leftDistM: 1.0, ageMs: 0 }), {
    visible: false,
    left: false,
    right: false,
  });
  assert.deepEqual(evaluateBlindSpot({ mode: "race", leftDistM: 1.0, ageMs: 900 }), {
    visible: false,
    left: false,
    right: false,
  });
});
