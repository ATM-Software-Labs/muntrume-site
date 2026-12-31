import assert from "node:assert/strict";
import {
  buildSessionMetricView,
  classifySessionKind,
  formatDeltaSafe,
  formatLapSafe,
  uniqueFinite,
} from "../src/telemetry/session-metrics.ts";
import { documentsCandidates, iracingSetupsCandidates } from "../src/sync/documents-path.ts";

console.log("➡️  Telemetry NaN guards + session views...");

assert.equal(classifySessionKind("Lone Qualify"), "qualy");
assert.equal(classifySessionKind("Race"), "race");
assert.equal(classifySessionKind("Practice"), "practice");

assert.equal(formatLapSafe(Number.NaN), "--:--.---");
assert.equal(formatLapSafe(undefined), "--:--.---");
assert.equal(formatDeltaSafe(Number.POSITIVE_INFINITY), "—");
assert.deepEqual(uniqueFinite([1, 1, Number.NaN, 2, undefined]), [1, 2]);

const emptyCopy = {
  practice: "vacío práctica",
  qualy: "vacío qualy",
  race: "vacío carrera",
};

for (const kind of ["Practice", "Qualify", "Race"] as const) {
  const empty = buildSessionMetricView({ sessionType: kind, lapTimes: [Number.NaN], bestLap: Number.NaN }, emptyCopy);
  assert.equal(empty.empty, true);
  const blob = JSON.stringify(empty);
  assert.equal(/NaN|undefined|Infinity/.test(blob), false, blob);
}

const filled = buildSessionMetricView(
  {
    sessionType: "Race",
    lapTimes: [120.4, 120.4, 120.9],
    bestLap: 120.4,
    lastLap: 120.9,
    sectors: [32, 44, Number.NaN],
    bestSectors: [31.8, 43.9, 44.6],
    fuelL: 28.4,
    fuelPerLap: 3.18,
    tireWearPct: [82, 80, 78, 77],
    balance: 0.21,
    bopDelta: 0.32,
  },
  emptyCopy,
);
assert.equal(filled.empty, false);
assert.equal(filled.lapCount, 2, "No duplica vueltas idénticas");
assert.equal(/NaN|undefined/.test(JSON.stringify(filled)), false);

const docs = documentsCandidates({ USERPROFILE: "C:/Users/piloto", HOME: "/home/piloto" });
assert.ok(docs.some((d) => d.endsWith("/Documents")));
assert.ok(docs.some((d) => d.endsWith("/Documentos")));
const setups = iracingSetupsCandidates({ MMT_MY_DOCUMENTS: "D:/Docs" });
assert.ok(setups[0].includes("D:/Docs/iRacing/setups"));

console.log("   ✅ Telemetría: vacíos limpios, sin NaN ni duplicados.");
