import test from "node:test";
import assert from "node:assert/strict";
import { computeOverlayPlan } from "./overlay-perf-guard.mjs";

test("computeOverlayPlan shuts down cleanly when sim closes", () => {
  const plan = computeOverlayPlan({ simConnected: false, onTrack: false, editMode: false });
  assert.equal(plan.visible, false);
  assert.equal(plan.shouldShutdown, true);
  assert.equal(plan.targetFps, 0);
});

test("computeOverlayPlan hides in menus/pause when hideOffTrack is enabled", () => {
  const plan = computeOverlayPlan({ simConnected: true, onTrack: false, paused: true, hideOffTrack: true, editMode: false });
  assert.equal(plan.visible, false);
  assert.equal(plan.tier, "hidden_menu");
  assert.equal(plan.clickThrough, true);
});

test("computeOverlayPlan enforces click-through while driving and degrades FPS in traffic/rain", () => {
  const normal = computeOverlayPlan({ simConnected: true, onTrack: true, editMode: false, nearbyCars: 2, rainIntensity: 0 });
  assert.equal(normal.visible, true);
  assert.equal(normal.clickThrough, true);
  assert.equal(normal.targetFps, 60);

  const light = computeOverlayPlan({ simConnected: true, onTrack: true, editMode: false, nearbyCars: 12, rainIntensity: 0.1 });
  assert.equal(light.targetFps, 30);
  assert.equal(light.tier, "degraded_light");

  const heavy = computeOverlayPlan({ simConnected: true, onTrack: true, editMode: false, nearbyCars: 24, rainIntensity: 0.7 });
  assert.equal(heavy.targetFps, 15);
  assert.equal(heavy.tier, "degraded_heavy");
});
