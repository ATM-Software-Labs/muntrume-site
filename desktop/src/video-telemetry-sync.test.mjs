import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lapDistToVideoTime, videoTimeToLapDist } from "./video-telemetry-sync.mjs";

describe("video-telemetry-sync", () => {
  it("maps video time to lapDistPct with manual offset and clamps cleanly", () => {
    assert.equal(videoTimeToLapDist({ videoTimeSec: 55, lapDurationSec: 100, offsetSec: 5 }), 0.5);
    assert.equal(videoTimeToLapDist({ videoTimeSec: 2, lapDurationSec: 100, offsetSec: 5 }), 0);
    assert.equal(videoTimeToLapDist({ videoTimeSec: 120, lapDurationSec: 100, offsetSec: 5 }), 1);
    assert.equal(videoTimeToLapDist({ videoTimeSec: 10, lapDurationSec: 0 }), null);
  });

  it("maps lapDistPct back to video time bidirectionally", () => {
    const t = lapDistToVideoTime({ lapDistPct: 0.5, lapDurationSec: 100, offsetSec: 5 });
    assert.equal(t, 55);
    assert.equal(videoTimeToLapDist({ videoTimeSec: t, lapDurationSec: 100, offsetSec: 5 }), 0.5);
  });

  it("supports negative offset and loop wrap-around (0.99 -> 0.01)", () => {
    assert.equal(videoTimeToLapDist({ videoTimeSec: 10, lapDurationSec: 100, offsetSec: -5 }), 0.15);
    assert.equal(videoTimeToLapDist({ videoTimeSec: 99, lapDurationSec: 100, offsetSec: 0, loop: true }), 0.99);
    assert.equal(videoTimeToLapDist({ videoTimeSec: 101, lapDurationSec: 100, offsetSec: 0, loop: true }), 0.01);
    assert.equal(lapDistToVideoTime({ lapDistPct: 0.25, lapDurationSec: 0 }), null);
  });
});
