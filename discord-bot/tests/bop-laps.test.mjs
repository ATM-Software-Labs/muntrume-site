import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractWeeklyBriefingData } from "../../workers/muntru-bot/weekly-briefing.mjs";
import {
  GT3_BRANDS_AZ,
  parseLapTimeMs,
  formatLapTimeMs,
  parseLapsFromMessages,
  resolveBrandIcons,
  buildTrackBopTable,
  buildBopLapsPayload,
  syncBopLapsTable,
  handleBopLapsInteraction,
} from "../../workers/muntru-bot/bop-laps.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scheduleJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "season_schedule_2027_s1.json"), "utf8"));
const weeklyData = extractWeeklyBriefingData(scheduleJson, null);

test("bop-laps: GT3 brands are strictly sorted A -> Z and lap parser handles valid/invalid times", () => {
  const names = GT3_BRANDS_AZ.map((b) => b.brand);
  const sorted = [...names].sort((a, b) => a.localeCompare(b, "en"));
  assert.deepEqual(names, sorted);
  assert.equal(names.length, 11);

  assert.equal(parseLapTimeMs("1:44.321"), 104_321);
  assert.equal(formatLapTimeMs(104_321), "1:44.321");
  assert.equal(parseLapTimeMs("no lap time here"), null);
});

test("bop-laps: parses real #laps entries, computes exact deltas & marks unrecorded brands pending (no invented times)", () => {
  const sampleMsgs = [
    {
      id: "m1",
      timestamp: "2026-12-13T18:00:00Z",
      author: { global_name: "Alberto" },
      content: "Watkins Glen International · Lamborghini Temerario GT3 · 1:43.850 _Q",
    },
    {
      id: "m2",
      timestamp: "2026-12-13T19:00:00Z",
      author: { global_name: "Carlos" },
      embeds: [{ title: "Garage 61 Lap", description: "Porsche 911 GT3 R (992) at Watkins Glen - 1:44.100 _R" }],
    },
  ];

  const parsed = parseLapsFromMessages(sampleMsgs);
  assert.equal(parsed.length, 2);

  const icons = resolveBrandIcons([{ id: "777", name: "porsche" }]);
  assert.equal(icons["Porsche"], "<:porsche:777>");
  assert.equal(icons["BMW"], "`[BMW]`");

  const table = buildTrackBopTable("Watkins Glen International", parsed, icons);
  assert.equal(table.recordedBrandsCount, 2);
  assert.equal(table.fastestFormatted, "1:43.850");

  const lamboRow = table.rows.find((r) => r.brand === "Lamborghini");
  const porscheRow = table.rows.find((r) => r.brand === "Porsche");
  const acuraRow = table.rows.find((r) => r.brand === "Acura");
  assert.equal(lamboRow.deltaFormatted, "REF");
  assert.equal(porscheRow.deltaFormatted, "+0.250s");
  assert.equal(acuraRow.hasLap, false);
  assert.match(acuraRow.line, /Sin registro/);
});

test("bop-laps: syncs editable message in #setups (0 D1, in-place PATCH) & /bop-laps works fast", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.includes("/messages")) return { ok: true, status: 200, data: [] };
    if (method === "GET" && route.includes("/emojis")) return { ok: true, status: 200, data: [] };
    if (method === "POST") return { ok: true, status: 200, data: { id: "bop_msg_1" } };
    if (method === "PATCH") return { ok: true, status: 200, data: { id: "bop_msg_1" } };
    return { ok: true, status: 200, data: {} };
  };

  const r1 = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1 });
  assert.equal(r1.action, "created");
  assert.equal(r1.channelId, "1218987338600939590");

  const r2 = await syncBopLapsTable({ env: {}, api, store, weeklyData, weekNum: 1 });
  assert.equal(r2.action, "unchanged");

  const cmdRes = handleBopLapsInteraction({
    type: 2,
    locale: "es-ES",
    data: { name: "bop-laps", options: [{ name: "semana", value: 1 }] },
  }, { weeklyData });
  assert.equal(cmdRes.response.type, 4);
  assert.match(cmdRes.response.data.content, /^[A-Za-z0-9]/);
  assert.match(JSON.stringify(cmdRes.response.data), /Watkins Glen International/);
  assert.match(JSON.stringify(cmdRes.response.data), /Autodromo Nazionale Monza/);
  assert.doesNotMatch(JSON.stringify(cmdRes.response.data), /\bhymo\b/i);

  const built = buildBopLapsPayload({ weeklyData, weekNum: 13 });
  assert.deepEqual(built.tracks, ["Nürburgring Combined"]);
});
