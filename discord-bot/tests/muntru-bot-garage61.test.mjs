import test from "node:test";
import assert from "node:assert/strict";
import { parseGarage61, formatGarage61Summary, garage61Line, isGarage61Request, buildGarage61Reply, normalizeLap } from "../../workers/muntru-bot/garage61.mjs";

const MSG = { content: "Sesión: https://garage61.net/app/session/abc123 best lap 1:47.312 average 1:48.050 incidents 3 laps 22" };

test("garage61: parses link, best lap, average, incidents and laps", () => {
  const d = parseGarage61(MSG);
  assert.deepEqual(d, { url: "https://garage61.net/app/session/abc123", bestLap: "1:47.312", avgLap: "1:48.050", incidents: 3, laps: 22 });
  assert.equal(normalizeLap("107,312"), "1:47.312");
  assert.equal(parseGarage61({ content: "nada que ver" }), null);
});

test("garage61: summary in ES / EN / CA with open-session link and fallback to es", () => {
  const d = parseGarage61(MSG);
  assert.match(formatGarage61Summary(d, "es"), /Abrir sesión.*\n.*Mejor vuelta 1:47\.312 · Media 1:48\.050 · Incidentes 3x · Vueltas 22/s);
  assert.match(formatGarage61Summary(d, "en"), /Open session[\s\S]*Best lap 1:47\.312 · Average 1:48\.050 · Incidents 3x/);
  assert.match(formatGarage61Summary(d, "ca"), /Obrir sessió[\s\S]*Millor volta 1:47\.312 · Mitjana/);
  assert.match(formatGarage61Summary(d, "fr"), /Mejor vuelta/);
  assert.match(garage61Line(d, "en"), /^Best lap 1:47\.312 · Average 1:48\.050 · \[Garage 61\]\(<https:\/\/garage61\.net/);
  assert.equal(garage61Line(null), "");
});

test("garage61: mention utility answers with summary or a one-line how-to (no FAQ menu)", () => {
  assert.equal(isGarage61Request("@Muntru Bot g61 https://garage61.net/x"), true);
  assert.equal(isGarage61Request("hola"), false);
  assert.match(buildGarage61Reply(MSG, "es"), /^\*\*Garage 61\*\*/);
  const how = buildGarage61Reply({ content: "g61?" }, "ca");
  assert.match(how, /^Enganxa l'enllaç/);
  assert.ok(how.length < 300);
});
