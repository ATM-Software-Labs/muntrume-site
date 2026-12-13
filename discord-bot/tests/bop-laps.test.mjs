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

test("bop-laps: parses real #laps entries, omits driver names, filters old weeks & marks unrecorded brands pending", () => {
  const sampleMsgs = [
    {
      id: "m1",
      timestamp: "2026-12-16T18:00:00Z", // inside W01 active window
      author: { global_name: "Alberto" },
      content: "Watkins Glen International · Lamborghini Temerario GT3 · 1:43.850 _Q",
    },
    {
      id: "m2",
      timestamp: "2026-12-17T19:00:00Z", // inside W01 active window
      author: { global_name: "Carlos" },
      embeds: [{ title: "Garage 61 Lap", description: "Porsche 911 GT3 R (992) at Watkins Glen - 1:44.100 _R" }],
    },
    {
      id: "m_old",
      timestamp: "2026-10-01T12:00:00Z", // old season lap -> must be filtered out!
      author: { global_name: "OldDriver" },
      content: "Watkins Glen International · BMW M4 GT3 EVO · 1:42.000 _Q",
    },
  ];

  const parsed = parseLapsFromMessages(sampleMsgs);
  assert.equal(parsed.length, 3);
  // Strictly anonymous: no driver field stored
  assert.equal("driver" in parsed[0], false);

  const icons = resolveBrandIcons([{ id: "777", name: "porsche" }]);
  assert.equal(icons["Porsche"], "<:porsche:777>");
  assert.equal(icons["BMW"], "`[BMW]`");

  const weekWindow = { minMs: Date.parse("2026-12-11T00:00:00Z"), maxMs: Date.parse("2026-12-22T00:00:00Z") };
  const table = buildTrackBopTable("Watkins Glen International", parsed, icons, weekWindow);
  assert.equal(table.recordedBrandsCount, 2); // old BMW lap excluded!
  assert.equal(table.fastestFormatted, "1:43.850");

  const lamboRow = table.rows.find((r) => r.brand === "Lamborghini");
  const porscheRow = table.rows.find((r) => r.brand === "Porsche");
  const bmwRow = table.rows.find((r) => r.brand === "BMW");
  assert.equal(lamboRow.deltaFormatted, "REF");
  assert.equal(porscheRow.deltaFormatted, "+0.250s");
  assert.equal(bmwRow.hasLap, false);
  assert.match(bmwRow.line, /Sin registro semanal/);

  // Zero driver names or mentions anywhere in rendered lines or payload
  const allRendered = table.rows.map((r) => r.line).join("\n");
  assert.doesNotMatch(allRendered, /Alberto|Carlos|OldDriver|<@\d+>/i);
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
