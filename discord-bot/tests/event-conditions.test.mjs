import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractEventConditions,
  queryEventConditions,
  buildConditionsPayload,
  handleCondicionesInteraction,
} from "../../workers/muntru-bot/event-conditions.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scheduleJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "season_schedule_2027_s1.json"), "utf8"));

test("event-conditions: extracts 25 road events (12 IMSA + 12 GT Sprint + W13 NEC) with 0 ovals/fixed/regional", () => {
  const ds = extractEventConditions(scheduleJson);
  assert.equal(ds.d1Reads, 0);
  assert.equal(ds.totalEvents, 25);
  assert.equal(ds.events.filter((e) => e.seriesKey === "imsa").length, 12);
  assert.equal(ds.events.filter((e) => e.seriesKey === "gt_sprint").length, 12);
  assert.equal(ds.events.filter((e) => e.seriesKey === "nec").length, 1);

  const w1 = queryEventConditions(ds, { weekNum: 1 });
  assert.equal(w1.length, 2);
  assert.ok(w1.some((e) => e.seriesKey === "imsa" && /Watkins Glen/.test(e.track)));
  assert.ok(w1.some((e) => e.seriesKey === "gt_sprint" && /Monza/.test(e.track)));
});

test("event-conditions: marks calendar confirmed vs estimated temp and supports /condiciones filters", () => {
  const ds = extractEventConditions(scheduleJson);
  const w1 = buildConditionsPayload({ dataset: ds, weekNum: 1, lang: "es" });
  assert.match(w1.content, /^[A-Za-z0-9]/);
  assert.match(w1.embeds[0].title, /^[A-Za-z0-9]/);
  const raw = JSON.stringify(w1);
  assert.match(raw, /Calendario confirmado/);
  assert.match(raw, /pendiente de publicación oficial/i);
  assert.match(raw, /_Q.*_R.*_W/);
  assert.doesNotMatch(raw, /\bhymo\b/i);

  // /condiciones serie:nec
  const nec = handleCondicionesInteraction({
    type: 2,
    locale: "es-ES",
    data: { name: "condiciones", options: [{ name: "serie", value: "nec" }] },
  }, ds);
  assert.equal(nec.response.type, 4);
  assert.match(JSON.stringify(nec.response.data), /W13.*NEC.*Nürburgring Combined/);

  // /condiciones circuito:Paul Ricard
  const pr = handleCondicionesInteraction({
    type: 2,
    locale: "en-US",
    data: { name: "condiciones", options: [{ name: "circuito", value: "Paul Ricard" }] },
  }, ds);
  assert.equal(pr.response.type, 4);
  assert.match(JSON.stringify(pr.response.data), /Circuit Paul Ricard/);
});
