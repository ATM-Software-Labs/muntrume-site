import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRaceReportMessage,
  summarizeRaceReports,
  recordRaceReport,
} from "../../workers/muntru-bot/race-summaries.mjs";

test("race-summaries: parses iR/SR/SOF/positions, strips (_R), and rejects impossible lap times", () => {
  const r = parseRaceReportMessage({
    id: "race-1",
    timestamp: "2026-12-14T20:15:00Z",
    content:
      "GT Sprint · Monza · Porsche 911 GT3 R (992) · P8 -> P3 · SOF: 2950 · iR: 3445 (+45) · SR: A 3.84 (+0.12) · 2x · Laps: 24 · Best: 1:45.719 (_R) · Avg: 1:46.320 (_R)",
  });
  assert.ok(r);
  assert.equal(r.series, "GT Sprint");
  assert.equal(r.track, "Monza");
  assert.equal(r.car, "Porsche 911 GT3 R (992)");
  assert.equal(r.startPos, 8);
  assert.equal(r.finishPos, 3);
  assert.equal(r.sof, 2950);
  assert.equal(r.irDelta, 45);
  assert.equal(r.sr, "A 3.84");
  assert.equal(r.incidents, 2);
  assert.equal(r.laps, 24);
  assert.equal(r.bestLapFormatted, "1:45.719");
  assert.equal(r.avgLapFormatted, "1:46.320");
  assert.equal(r.seasonKey, "2027 S1");

  // Fake lap time (1:34.993 in Le Mans 24h) must be discarded while keeping valid race metrics
  const fakeLapRace = parseRaceReportMessage({
    id: "race-fake-lap",
    timestamp: "2026-12-14T22:00:00Z",
    content: "IMSA · Le Mans · Ferrari 296 GT3 · P5 -> P4 · SOF: 3100 · iR: 3460 (+15) · 1x · Best: 1:34.993",
  });
  assert.ok(fakeLapRace);
  assert.equal(fakeLapRace.bestLapMs, null);
  assert.equal(fakeLapRace.irDelta, 15);
});

test("race-summaries: aggregates by day, season, and car and deduplicates in DO store (0 D1)", async () => {
  const kv = new Map();
  const store = { get: async (k) => kv.get(k), put: async (k, v) => kv.set(k, v) };

  const m1 = {
    id: "r1",
    timestamp: "2026-12-14T18:00:00Z",
    content: "GT Sprint · Monza · Porsche 911 GT3 R (992) · P6 -> P2 · SOF: 3000 · iR: 3440 (+40) · SR: A 3.90 (+0.10) · 1x · Best: 1:45.719",
  };
  const m2 = {
    id: "r2",
    timestamp: "2026-12-14T21:00:00Z",
    content: "GT Sprint · Monza · Ferrari 296 GT3 · P4 -> P5 · SOF: 3200 · iR: 3425 (-15) · SR: A 3.95 (+0.05) · 0x · Best: 1:45.323",
  };

  const rec1 = await recordRaceReport({ msg: m1, store });
  assert.equal(rec1.recorded, true);
  assert.equal(rec1.d1Reads, 0);

  // Duplicate message ID -> skipped
  const recDup = await recordRaceReport({ msg: m1, store });
  assert.equal(recDup.skipped, true);
  assert.equal(recDup.reason, "duplicate_race_report");

  await recordRaceReport({ msg: m2, store });
  const summary = summarizeRaceReports(kv.get("race_reports_history"));
  assert.equal(summary.d1Reads, 0);
  assert.equal(summary.totalRaces, 2);
  assert.equal(summary.overall.netIrDelta, 25);
  assert.equal(summary.byDay["2026-12-14"].races, 2);
  assert.equal(summary.bySeason["2027 S1"].netIrDelta, 25);
  assert.equal(summary.byCar["Porsche 911 GT3 R (992)"].netIrDelta, 40);
  assert.equal(summary.byCar["Ferrari 296 GT3"].bestLapFormatted, "1:45.323");
});
