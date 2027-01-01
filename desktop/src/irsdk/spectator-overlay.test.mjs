import test from "node:test";
import assert from "node:assert/strict";
import { buildSpectatorOverlayModel, detectSpectatorFocus } from "./spectator-overlay.ts";
import { resolveStartPosition, positionsGained } from "./qualify-start.ts";

test("resolveStartPosition uses qualy or grid and NEVER carNumber (dorsal)", () => {
  const fromQualy = resolveStartPosition({
    carIdx: 4,
    qualify: [{ carIdx: 4, position: 3, classPosition: 3, fastestTime: 105.42 }],
    gridClassPos: 8,
    carNumber: "99",
  });
  assert.deepEqual(fromQualy, { startPos: 3, source: "qualy" });
  assert.equal(positionsGained(fromQualy.startPos, 1), 2);

  const fromGrid = resolveStartPosition({
    carIdx: 5,
    qualify: [{ carIdx: 5, position: 12, classPosition: 12, fastestTime: 0 }],
    gridClassPos: 7,
    carNumber: "16",
  });
  assert.deepEqual(fromGrid, { startPos: 7, source: "grid" });

  const noStart = resolveStartPosition({
    carIdx: 6,
    qualify: [],
    carNumber: "42",
  });
  assert.equal(noStart, null);
});

test("buildSpectatorOverlayModel computes live iRating delta and qualy posDelta for spectated driver", () => {
  const state = {
    playerCarIdx: 1,
    camCarIdx: 2,
    isReplayPlaying: false,
    session: {
      sessionType: "Race",
      qualifyResults: {
        1: { carIdx: 1, position: 1, classPosition: 1, fastestTime: 105.1 },
        2: { carIdx: 2, position: 5, classPosition: 5, fastestTime: 105.9 },
        3: { carIdx: 3, position: 2, classPosition: 2, fastestTime: 105.3 },
      },
      driverInfo: {
        driverCarIdx: 1,
        drivers: {
          1: { userId: 1001, abbrevName: "A. Trujillo", iRating: 3567, isSpectator: false },
          2: { userId: 2002, abbrevName: "M. Berbis", iRating: 3191, isSpectator: false },
          3: { userId: 3003, abbrevName: "E. Chongkan", iRating: 1843, isSpectator: false },
        },
      },
    },
    frame: { carIdxTrackSurface: [3, 3, 3, 3] },
    leaderboard: [
      { carIdx: 2, position: 1, classPosition: 1, carClassShortName: "GT3", carNumber: "99", iRatingExact: 3191, pitStatus: "ON_TRACK" },
      { carIdx: 1, position: 2, classPosition: 2, carClassShortName: "GT3", carNumber: "16", iRatingExact: 3567, pitStatus: "ON_TRACK" },
      { carIdx: 3, position: 3, classPosition: 3, carClassShortName: "GT3", carNumber: "22", iRatingExact: 1843, pitStatus: "ON_TRACK" },
    ],
  };

  const focus = detectSpectatorFocus(state);
  assert.equal(focus.spectating, true);
  assert.equal(focus.focusedCarIdx, 2);

  const model = buildSpectatorOverlayModel(state, "Grid");
  assert.ok(model);
  assert.equal(model.focusedName, "M. Berbis");
  assert.equal(model.startPos, 5);
  assert.equal(model.startSource, "qualy");
  assert.equal(model.posDelta, 4);
  assert.equal(model.posDeltaText, "+4");
  assert.ok(typeof model.iRatingDelta === "number" && model.iRatingDelta > 0);
});
