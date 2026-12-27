/**
 * Race overlay performance & telemetry guard.
 * - Enforces click-through while driving (`!editMode`).
 * - Auto-hides overlays in menus / pause / garage when `hideOffTrack` is enabled.
 * - Soft-degrades target FPS under heavy traffic or rain to prevent Chromium/RAM/GPU spikes.
 * - Signals clean shutdown when the simulator closes (`simConnected === false`).
 */

export function computeOverlayPlan(state = {}) {
  const simConnected = Boolean(state.simConnected);
  const onTrack = Boolean(state.onTrack);
  const paused = Boolean(state.paused);
  const hideOffTrack = state.hideOffTrack !== false;
  const editMode = Boolean(state.editMode);
  const nearbyCars = Math.max(0, Number(state.nearbyCars) || 0);
  const rainIntensity = Math.max(0, Math.min(1, Number(state.rainIntensity) || 0));

  if (!simConnected && !editMode) {
    return { visible: false, clickThrough: true, targetFps: 0, tier: "idle_shutdown", shouldShutdown: true };
  }
  if ((paused || !onTrack) && hideOffTrack && !editMode) {
    return { visible: false, clickThrough: true, targetFps: 0, tier: "hidden_menu", shouldShutdown: false };
  }

  let targetFps = 60;
  let tier = "normal";
  if (nearbyCars >= 20 || rainIntensity >= 0.65) {
    targetFps = 15;
    tier = "degraded_heavy";
  } else if (nearbyCars >= 10 || rainIntensity >= 0.3) {
    targetFps = 30;
    tier = "degraded_light";
  }

  return {
    visible: true,
    clickThrough: !editMode,
    targetFps,
    tier,
    shouldShutdown: false,
  };
}
