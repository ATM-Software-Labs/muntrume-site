import test from "node:test";
import assert from "node:assert/strict";
import { createEngine, createSiteData, fuelPlan, parseFuelQuery, fuelText, parseLapTime, parseWhen, timeTable, seriesCatalog, filterSeries, licenseLetter } from "../../scripts/assistant/core.mjs";
import { createMcp, MCP_TOOLS } from "../../scripts/assistant/mcp.mjs";
import { createAssistant, createMemoryStore, ASSISTANT_COMMANDS } from "../../scripts/discord-assistant.mjs";
import { NOW, mockFetch, KNOWLEDGE, FIX } from "./fixtures.mjs";

const engine = () => createEngine({ site: createSiteData({ fetchImpl: mockFetch(), now: () => NOW }), knowledge: KNOWLEDGE, now: () => NOW });

test("fuel: known examples (one tank and two stints)", () => {
  const a = fuelPlan({ minutes: 60, lapSec: 100, perLap: 2.5, tank: 100, safetyLaps: 1 });
  assert.equal(a.raceLaps, 37); assert.equal(a.totalLaps, 38); assert.equal(a.fuel, 95); assert.equal(a.stints, 1); assert.equal(a.stops, 0); assert.equal(a.fuelStart, 95);
  const b = fuelPlan({ minutes: 120, lapSec: 120, perLap: 3, tank: 100, safetyLaps: 1 });
  assert.equal(b.raceLaps, 61); assert.equal(b.fuel, 186); assert.equal(b.lapsPerTank, 33); assert.equal(b.stints, 2); assert.equal(b.stops, 1);
  assert.deepEqual(b.plan.map((s) => [s.laps, s.fuel]), [[33, 99], [29, 87]]);
  const c = fuelPlan({ laps: 25, perLap: 2.8, safetyLaps: 2 });
  assert.equal(c.fuel, 75.6); assert.equal(c.stints, 1);
  assert.equal(fuelPlan({ minutes: 60, perLap: 2 }).ok, false);
  assert.equal(fuelPlan({ laps: 10, perLap: 0 }).ok, false);
  assert.equal(fuelPlan({ laps: 10, perLap: 5, tank: 3 }).ok, false);
  assert.match(fuelText(b, "en"), /2 stints · 1 stop · 33 laps/);
  assert.match(fuelText(a, "es"), /95\.0 L/);
});

test("fuel: free-text parsing in ES/EN", () => {
  assert.equal(parseLapTime("1:40.5"), 100.5); assert.equal(parseLapTime("1m40s"), 100); assert.equal(parseLapTime("98,2"), 98.2);
  assert.deepEqual(parseFuelQuery("combustible 60m 1:40 2.5 100"), { minutes: 60, lapSec: 100, perLap: 2.5, tank: 100, safetyLaps: 1 });
  assert.deepEqual(parseFuelQuery("25 vueltas 1:40,2 2,8 tank 60 seguridad 2"), { tank: 60, safetyLaps: 2, laps: 25, lapSec: 100.2, perLap: 2.8 });
  assert.equal(parseFuelQuery("fuel 1h30 100s 3.1l/v 110").minutes, 90);
});

test("time converter: zones, chat timestamps, utc suffix, HH:MM today", () => {
  const ms = parseWhen("2026-12-18 19:00", "Europe/Madrid");
  assert.equal(new Date(ms).toISOString(), "2026-12-18T18:00:00.000Z");
  const t = timeTable(ms, { tz: "America/New_York", lang: "en" });
  assert.deepEqual(t.zones.map((z) => z.tz), ["UTC", "Europe/Madrid", "America/New_York"]);
  assert.equal(t.snippets[0].code, "<t:" + ms / 1000 + ":F>");
  assert.equal(new Date(parseWhen("18:00 utc", "Europe/Madrid", NOW)).toISOString(), "2027-01-06T18:00:00.000Z");
  assert.equal(parseWhen("nope"), null);
});

test("series explorer: catalogue, filters, license letters, per-week tracks", async () => {
  assert.equal(licenseLetter("Class D (4.0) --> Pro/WC (4.0)"), "D"); assert.equal(licenseLetter("Rookie (1.0) --> Pro"), "R");
  const cat = seriesCatalog(FIX["/data/s.json"]);
  assert.equal(cat.length, 3);
  assert.deepEqual(filterSeries(cat, { cls: "GT3" }).map((s) => s.name), ["GT Sprint"]);
  assert.deepEqual(filterSeries(cat, { category: "formula" }).map((s) => s.name), ["Formula Cup"]);
  const e = engine();
  const one = await e.series({ query: "gt sprint" });
  assert.equal(one.data.detail.weeks[3].track, "Spa-Francorchamps · GP");
  const all = await e.series({});
  assert.equal(all.data.week, 4); assert.equal(all.data.total, 3);
});

test("engine intents: fuel, time and series are answered offline as commands", async () => {
  const e = engine();
  const f = await e.reply({ profile: { lang: "es" }, text: "combustible 120m 2:00 3 100" });
  assert.equal(f.kind, "fuel"); assert.equal(f.data.stints, 2); assert.match(f.text, /186\.0 L/);
  const h = await e.reply({ profile: { lang: "en", tz: "America/New_York" }, text: "time 2027-01-08 20:00" });
  assert.equal(h.kind, "time"); assert.match(h.text, /America\/New_York/);
  const s = await e.reply({ profile: {}, text: "serie formula" });
  assert.equal(s.kind, "series"); assert.match(s.text, /Suzuka/);
  const need = await e.reply({ profile: { lang: "en" }, text: "fuel" });
  assert.equal(need.ok, false); assert.match(need.text, /Example/);
});

test("MCP: fuel_calculator, convert_time and series_explorer tools", async () => {
  const names = MCP_TOOLS.map((t) => t.name);
  for (const n of ["fuel_calculator", "convert_time", "series_explorer"]) assert.ok(names.includes(n));
  const mcp = createMcp({ engine: engine(), store: null, now: () => NOW });
  const r = await mcp.call("fuel_calculator", { minutes: 60, lap_time: "1:40", fuel_per_lap: 2.5, tank: 100 });
  assert.equal(r.structuredContent.fuel, 95); assert.equal(r.isError, false);
  const bad = await mcp.call("fuel_calculator", { fuel_per_lap: 2.5 });
  assert.equal(bad.isError, true);
  const t = await mcp.call("convert_time", { when: "2027-01-08 20:00", timezone: "Europe/Madrid" });
  assert.equal(t.structuredContent.iso, "2027-01-08T19:00:00.000Z");
  const s = await mcp.call("series_explorer", { class: "GT3" });
  assert.equal(s.structuredContent.items[0].name, "GT Sprint");
});

test("Discord: /combustible and /hora commands", async () => {
  assert.ok(ASSISTANT_COMMANDS.find((c) => c.name === "combustible" && c.name_localizations["en-US"] === "fuel"));
  assert.ok(ASSISTANT_COMMANDS.find((c) => c.name === "hora"));
  const a = createAssistant({ env: {}, store: createMemoryStore(), now: () => NOW, fetchImpl: mockFetch(), knowledge: KNOWLEDGE });
  const member = { user: { id: "1", username: "u", global_name: "Alberto" } };
  const out = await a.handle({ type: 2, token: "t", locale: "es-ES", member, data: { name: "combustible", options: [{ name: "minutos", value: 120 }, { name: "tiempo_vuelta", value: "2:00" }, { name: "consumo", value: 3 }, { name: "deposito", value: 100 }] } });
  const desc = out.response.data.content || out.response.data.embeds[0].description;
  assert.match(desc, /186\.0 L/); assert.match(desc, /Stint 2: 29 vueltas/);
  const h = await a.handle({ type: 2, token: "t", locale: "en-US", member, data: { name: "hora", options: [{ name: "cuando", value: "2027-01-08 20:00" }] } });
  const hDesc = h.response.data.content || h.response.data.embeds[0].description;
  assert.match(hDesc, /<t:1799434800:F>/);
});
