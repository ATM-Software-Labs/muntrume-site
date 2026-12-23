import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractWeeklyBriefingData,
  resolveActiveWeekNum,
  buildWeeklyBriefingPayload,
  maybeSendWeeklyBriefing,
  handleSemanaBriefingInteraction,
} from "../../workers/muntru-bot/weekly-briefing.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scheduleJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "season_schedule_2027_s1.json"), "utf8"));
const auditJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "garage61-team-audit.json"), "utf8"));

test("weekly-briefing: extracts 2027 S1 road tracks (max 2/week), W13 NEC, 11 GT3 cars & Garage 61 audit (0 D1)", () => {
  const data = extractWeeklyBriefingData(scheduleJson, auditJson);
  assert.equal(data.season, "2027 Season 1");
  assert.equal(data.weeks.length, 13);

  for (const w of data.weeks.slice(0, 12)) {
    assert.ok(w.tracks.length >= 1 && w.tracks.length <= 2, `Week ${w.weekNum} must have 1-2 tracks`);
    assert.doesNotMatch(w.tracks.join(" "), /oval|nascar|dirt/i);
  }
  assert.equal(data.weeks[0].imsaTrack, "Watkins Glen International");
  assert.equal(data.weeks[0].gtSprintTrack, "Autodromo Nazionale Monza");

  const w13 = data.weeks[12];
  assert.equal(w13.weekNum, 13);
  assert.match(w13.necTrack, /Nürburgring Combined/);

  assert.equal(data.gt3Cars.length, 11);
  assert.ok(data.gt3Cars.includes("Lamborghini Temerario GT3"));
  assert.deepEqual(data.variants, ["_Q", "_R", "_END", "_W"]);
  const hasLocalSto = Number(auditJson?.localTeam2027S1?.totalRealVariantSto || 0) > 0;
  assert.ok(Number.isInteger(data.garage61.totalRealVariantSto) && data.garage61.totalRealVariantSto >= 0);
  if (hasLocalSto) assert.ok(data.garage61.totalRealVariantSto > 0);
});

test("weekly-briefing: resolves active week dates and builds clean embed without leading emojis or external brands", () => {
  const data = extractWeeklyBriefingData(scheduleJson, auditJson);
  assert.equal(resolveActiveWeekNum(data, new Date("2026-12-13T18:00:00Z")), 1);
  assert.equal(resolveActiveWeekNum(data, new Date("2026-12-23T12:00:00Z")), 2);
  assert.equal(resolveActiveWeekNum(data, new Date("2027-03-10T12:00:00Z")), 13);

  const w1 = buildWeeklyBriefingPayload({ data, weekNum: 1, lang: "es" });
  assert.equal(w1.weekNum, 1);
  assert.equal(w1.payload.embeds.length, 1);
  assert.match(w1.payload.content, /^[A-Za-z0-9]/);
  assert.match(w1.payload.embeds[0].title, /^[A-Za-z0-9]/);
  const fullText = JSON.stringify(w1.payload);
  assert.match(fullText, /Watkins Glen International/);
  assert.match(fullText, /Autodromo Nazionale Monza/);
  assert.match(fullText, /_Q.*_R.*_END.*_W/);
  assert.match(fullText, /Muntrume Motorsport/);
  assert.doesNotMatch(fullText, /\bhymo\b/i);

  const w13 = buildWeeklyBriefingPayload({ data, weekNum: 13, lang: "es" });
  assert.match(JSON.stringify(w13.payload), /NEC.*Nürburgring Combined/);
});

test("weekly-briefing: deduplicates by week_num in JSON storage (0 D1) and supports /semana fast-path", async () => {
  const data = extractWeeklyBriefingData(scheduleJson, auditJson);
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    return { ok: true, status: 200, data: { id: "msg_" + calls.length } };
  };

  const first = await maybeSendWeeklyBriefing({ env: {}, api, store, data, now: new Date("2026-12-16T10:00:00Z") });
  assert.equal(first.ok, true);
  assert.equal(first.skipped, false);
  assert.equal(first.weekNum, 1);
  assert.equal(calls.length, 1);

  const dup = await maybeSendWeeklyBriefing({ env: {}, api, store, data, now: new Date("2026-12-18T10:00:00Z") });
  assert.equal(dup.ok, true);
  assert.equal(dup.skipped, true);
  assert.equal(calls.length, 1);

  const w2 = await maybeSendWeeklyBriefing({ env: {}, api, store, data, now: new Date("2026-12-23T10:00:00Z") });
  assert.equal(w2.ok, true);
  assert.equal(w2.skipped, false);
  assert.equal(w2.weekNum, 2);
  assert.equal(calls.length, 2);

  // /semana fast-path
  const rDefault = handleSemanaBriefingInteraction({ type: 2, locale: "es-ES", data: { name: "semana", options: [] } }, data);
  assert.equal(rDefault.response.type, 4);
  assert.equal(rDefault.response.data.embeds.length, 1);

  const rNec = handleSemanaBriefingInteraction({ type: 2, locale: "es-ES", data: { name: "semana", options: [{ name: "semana", value: 13 }] } }, data);
  assert.match(JSON.stringify(rNec.response.data), /NEC/);

  const rOtherClass = handleSemanaBriefingInteraction({ type: 2, locale: "es-ES", data: { name: "semana", options: [{ name: "clase", value: "Formula" }] } }, data);
  assert.equal(rOtherClass, null);
});
