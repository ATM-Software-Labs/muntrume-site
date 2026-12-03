/**
 * Unit tests for WeekendInfo.TrackPitSpeedLimit parsing and pit-limiter alerts.
 */
import assert from "node:assert/strict";
import { parseSessionInfoYaml } from "../src/irsdk/yaml-parser.ts";
import { PitboxHelperEngine } from "../src/irsdk/pitbox-helper.ts";
import {
  brakingMarginMps,
  parseTrackPitSpeedLimit,
  resolveDisplayUnit,
} from "../src/irsdk/pit-speed.ts";

const kph72 = parseTrackPitSpeedLimit("72.00 kph");
assert.ok(kph72, "72.00 kph must parse");
assert.equal(kph72.sourceUnit, "kmh");
assert.ok(Math.abs(kph72.metersPerSecond - 20) < 0.001, `72 kph is 20 m/s, got ${kph72.metersPerSecond}`);

const quoted = parseTrackPitSpeedLimit('"45.00 mph"');
assert.ok(quoted);
assert.equal(quoted.sourceUnit, "mph");
assert.ok(Math.abs(quoted.metersPerSecond - 45 * 0.44704) < 0.001);

const kmh = parseTrackPitSpeedLimit("60 km/h");
assert.ok(kmh);
assert.equal(kmh.sourceUnit, "kmh");
assert.ok(Math.abs(kmh.metersPerSecond - 60 / 3.6) < 0.001);

assert.equal(parseTrackPitSpeedLimit(""), null);
assert.equal(parseTrackPitSpeedLimit("   "), null);
assert.equal(parseTrackPitSpeedLimit("n/a"), null);
assert.equal(parseTrackPitSpeedLimit("0.00 kph"), null);
assert.equal(parseTrackPitSpeedLimit("-12 kph"), null);

const yaml = parseSessionInfoYaml(`
WeekendInfo:
  TrackName: sebring international
  TrackPitSpeedLimit: '72.00 kph'
  TrackLength: 6.02 km
DriverInfo:
  DriverCarIdx: 0
  DriverPitTrkPct: 0.123
  Drivers:
  - CarIdx: 0
    UserName: Alberto Trujillo
    CarNumber: "16"
    CarPath: fordmustanggt3
    CarScreenName: Ford Mustang GT3
    CarIsPaceCar: 0
    IsSpectator: 0
`, 3);

assert.ok(yaml.weekendInfo.trackPitSpeedMps);
assert.ok(Math.abs((yaml.weekendInfo.trackPitSpeedMps ?? 0) - 20) < 0.001);
assert.equal(yaml.weekendInfo.trackPitSpeedUnit, "kmh");
assert.equal(yaml.driverInfo.drivers[0].carScreenName, "Ford Mustang GT3");
assert.equal(yaml.driverInfo.drivers[0].carPath, "fordmustanggt3");

const missing = parseSessionInfoYaml(`
WeekendInfo:
  TrackName: spa
DriverInfo:
  DriverCarIdx: 0
  Drivers:
  - CarIdx: 0
    UserName: Pilot
    CarNumber: "1"
    CarIsPaceCar: 0
    IsSpectator: 0
`, 1);
assert.equal(missing.weekendInfo.trackPitSpeedMps ?? null, null);

assert.equal(resolveDisplayUnit(null, 0, "kmh"), "mph");
assert.equal(resolveDisplayUnit(null, 1, "mph"), "kmh");
assert.equal(resolveDisplayUnit("mph", 1, "kmh"), "mph");
assert.equal(resolveDisplayUnit(null, null, "mph"), "mph");
assert.equal(resolveDisplayUnit(null, undefined, null), "kmh");

const pit = new PitboxHelperEngine();
const unknown = pit.evaluatePitState({
  onPitRoad: true,
  speedKmh: 90,
  pitSpeedLimitMps: null,
  distanceToStallMeters: 80,
}, 1000);
assert.equal(unknown.limitKnown, false);
assert.equal(unknown.isSpeeding, false, "unknown limit must not raise a speeding alert");
assert.equal(unknown.shouldBrakeNow, false);
assert.equal(unknown.limitLabel, "—");
assert.equal(unknown.limitKmh, 0);

const under = pit.evaluatePitState({
  onPitRoad: true,
  speedKmh: 58.5,
  pitSpeedLimitKmh: 60,
  distanceToStallMeters: 45,
}, 2000);
assert.equal(under.isSpeeding, false);
assert.equal(under.speedDelta, -1.5);
assert.equal(under.shouldBrakeNow, false);

const over = pit.evaluatePitState({
  onPitRoad: true,
  speedKmh: 80,
  pitSpeedLimitMps: 72 / 3.6,
  displayUnit: "kmh",
  distanceToStallMeters: 90,
}, 3000);
assert.equal(over.isSpeeding, true);
assert.equal(over.shouldBrakeNow, true, "overspeed brakes even far from the stall");
assert.equal(over.limitLabel, "72");
assert.ok(brakingMarginMps(72 / 3.6) >= 1.2);

const mph = pit.evaluatePitState({
  onPitRoad: true,
  speedKmh: 70,
  pitSpeedLimitMps: 45 * 0.44704,
  displayUnit: "mph",
  distanceToStallMeters: 40,
}, 4000);
assert.equal(mph.displayUnit, "mph");
assert.equal(mph.limitLabel, "45");

console.log("pit speed limit parsing ok");
