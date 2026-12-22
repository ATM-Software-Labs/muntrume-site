import assert from "node:assert/strict";
import test from "node:test";
import { backoffDelayMs, createFrameBuffer, shouldPauseOverlayLoop } from "./realtime-buffer.mjs";
import {
  OVERLAY_CONFIG_VERSION,
  buildCleanObsUrl,
  createDefaultOverlayConfig,
  validateOverlayConfig,
} from "./overlay-config.mjs";
import { compareLaps, normalizeTelemetryLap, resolveTelemetryState } from "./telemetry-pipeline.mjs";

test("createFrameBuffer tracks jitterMs, ageMs, and live/stale/offline states", () => {
  const buf = createFrameBuffer(5);
  assert.equal(buf.metrics(1000).state, "offline");

  buf.push({ sessionTimeMs: 1000 }, 1000);
  buf.push({ sessionTimeMs: 1050 }, 1065);
  const live = buf.metrics(1100);
  assert.equal(live.state, "live");
  assert.equal(live.jitterMs, 15);
  assert.equal(live.ageMs, 35);

  assert.equal(buf.metrics(2500).state, "stale");
  assert.equal(buf.metrics(6000).state, "offline");
  assert.equal(backoffDelayMs(0), 250);
  assert.equal(backoffDelayMs(10), 5000);
  assert.equal(shouldPauseOverlayLoop({ documentHidden: true }), true);
  assert.equal(shouldPauseOverlayLoop({ widgetVisible: false }), true);
  assert.equal(shouldPauseOverlayLoop({ mode: "menu" }), true);
  assert.equal(shouldPauseOverlayLoop({ documentHidden: false, widgetVisible: true, mode: "race" }), false);
});

test("overlay-config validates presets and builds clean OBS URLs", () => {
  const def = createDefaultOverlayConfig("1");
  assert.equal(def.version, OVERLAY_CONFIG_VERSION);
  assert.equal(def.driverKey, "1");
  assert.equal(validateOverlayConfig(def).valid, true);
  assert.equal(validateOverlayConfig({ driverKey: "99" }).valid, false);
  assert.equal(validateOverlayConfig({ driverKey: "16", opacity: 2 }).valid, false);

  const url = buildCleanObsUrl("https://muntru.me/", "hud-main", { clean: true, driverKey: "22" });
  assert.equal(url, "https://muntru.me/overlays/?overlay=hud-main&driver=22&clean=1");
});

test("telemetry-pipeline normalizes nulls and compares laps", () => {
  const norm = normalizeTelemetryLap({ lap_time_ms: 106200 });
  assert.equal(norm.car, "unassigned");
  assert.equal(norm.driver_key, "unassigned");
  assert.equal(norm.fuel_per_lap, null);

  const cmp = compareLaps(
    { lap_time_ms: 106500, fuel_per_lap: 3.2, car: "Ferrari 296 GT3", driver_key: "16" },
    { lap_time_ms: 106150, fuel_per_lap: 3.1, car: "Ferrari 296 GT3", driver_key: "1" }
  );
  assert.equal(cmp.deltaMs, -350);
  assert.equal(cmp.fuelDelta, -0.1);
  assert.equal(cmp.faster, true);
});

test("resolveTelemetryState detects waiting_irsdk, ibt_loaded, mismatch_ref, and error", () => {
  assert.equal(resolveTelemetryState({ hasError: true }).state, "error");
  assert.equal(resolveTelemetryState({ irsdkConnected: false, hasIbtSession: false }).state, "waiting_irsdk");
  assert.equal(resolveTelemetryState({ irsdkConnected: true, hasIbtSession: false }).state, "idle");

  const mismatch = resolveTelemetryState({
    hasIbtSession: true,
    sessionCar: "v8supercars holden2019",
    sessionTrack: "Knockhill Racing",
    refCar: "bmwm4gt3",
    refTrack: "fuji gp",
  });
  assert.equal(mismatch.state, "mismatch_ref");
  assert.equal(mismatch.compatible, false);

  const ok = resolveTelemetryState({
    hasIbtSession: true,
    sessionCar: "bmwm4gt3",
    sessionTrack: "fuji gp",
    refCar: "bmwm4gt3",
    refTrack: "fuji gp",
  });
  assert.equal(ok.state, "ibt_loaded");
  assert.equal(ok.compatible, true);
});
