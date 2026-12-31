import assert from "node:assert/strict";
import { parseSessionInfoYaml } from "../src/irsdk/yaml-parser.ts";
import { MOCK_SESSION_INFO_YAML } from "../src/irsdk/mock-telemetry.ts";
import {
  positionsGained,
  qualifyRowsFromResults,
  resolveStartPosition,
} from "../src/irsdk/qualify-start.ts";
import { LeaderboardEngine } from "../src/irsdk/leaderboard-engine.ts";
import { MockTelemetryProvider } from "../src/irsdk/mock-telemetry.ts";

console.log("➡️  Qualy / Grid start positions...");

const parsed = parseSessionInfoYaml(MOCK_SESSION_INFO_YAML, 1);
assert.ok(parsed.qualifyResults, "Debe parsear QualifyResultsInfo");
assert.ok((parsed.qualifyResults?.[3]?.fastestTime ?? 0) > 0, "El piloto 3 tiene tiempo de qualy");
assert.equal(parsed.qualifyResults?.[31]?.fastestTime ?? 0, 0, "Sin tiempo de qualy queda en 0");

const rows = qualifyRowsFromResults(parsed.qualifyResults);
const p3 = resolveStartPosition({ carIdx: 3, qualify: rows, gridClassPos: 8, carNumber: "16" });
assert.ok(p3);
assert.equal(p3?.source, "qualy");
assert.notEqual(p3?.startPos, 16, "Nunca usa el número de coche como posición");

const noTime = resolveStartPosition({
  carIdx: 31,
  qualify: rows,
  gridClassPos: 5,
  carNumber: "81",
});
assert.ok(noTime);
assert.equal(noTime?.source, "grid");
assert.equal(noTime?.startPos, 5);
assert.notEqual(noTime?.startPos, 81);

const fakeCarNumber = resolveStartPosition({
  carIdx: 99,
  qualify: [],
  carNumber: "16",
});
assert.equal(fakeCarNumber, null, "Sin qualy ni grid no inventa posición desde el número");

assert.equal(positionsGained(4, 2), 2);
assert.equal(positionsGained(2, 5), -3);

const provider = new MockTelemetryProvider();
const engine = new LeaderboardEngine();
const frame = provider.nextFrame();
const board = engine.compute(
  frame,
  provider.getSessionInfo().driverInfo,
  "Race",
  provider.getSessionInfo().sessionResults?.[2],
  provider.getSessionInfo().qualifyResults,
);
const me = board.find((e) => e.carIdx === 3);
assert.ok(me);
assert.equal(me?.posDeltaSource, "qualy");
assert.notEqual(String(me?.carNumber), String(me?.gridClassPos ?? ""), "grid no es el número de coche");

const noQualy = board.find((e) => e.carIdx === 31);
if (noQualy) {
  assert.equal(noQualy.posDeltaSource, "grid");
}

console.log("   ✅ Posiciones: qualy real, fallback Grid, nunca número de coche.");
