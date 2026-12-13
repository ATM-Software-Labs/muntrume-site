import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getSeasonWeekState, getWeeklyTracksForCar, buildWeeklySetupsReply } from "../weekly-setups.mjs";

const SCHEDULE_2027S1 = JSON.parse(
  fs.readFileSync(path.resolve("public/data/season_schedule_2027_s1.json"), "utf8")
);

test("weekly-setups: detects Week 13 before Tuesday 2027 S1 W1 start and replies warmly without bare URLs", () => {
  const sundayW13 = Date.parse("2026-12-13T15:00:00Z");
  const st = getSeasonWeekState(SCHEDULE_2027S1, sundayW13);
  assert.equal(st.isWeek13, true);

  const es = buildWeeklySetupsReply({
    schedule: SCHEDULE_2027S1,
    car: { name: "Acura NSX GT3 EVO 22", slug: "acura-nsx-gt3-evo-22" },
    nowMs: sundayW13,
    lang: "es",
  });
  assert.equal(es.flags, 4);
  assert.match(es.content, /Semana 13/);
  assert.match(es.content, /Fixed/);
  assert.match(es.content, /2027 Season 1/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(es.content), "no bare URLs allowed");
});

test("weekly-setups: in 2027 S1 W1 filters strictly to Acura NSX GT3 EVO 22 real road series (IMSA + GT3 only)", () => {
  const tuesdayW1 = Date.parse("2026-12-15T12:00:00Z");
  const st = getSeasonWeekState(SCHEDULE_2027S1, tuesdayW1);
  assert.equal(st.isWeek13, false);
  assert.equal(st.weekNum, 1);

  const tracks = getWeeklyTracksForCar(SCHEDULE_2027S1, "Acura NSX GT3 EVO 22", 1);
  assert.equal(tracks.length, 2, "Acura GT3 should only show its 2 primary tracks (IMSA + GT3), not 9 generic tracks");
  const names = tracks.map((t) => t.trackName);
  assert.ok(names.includes("Watkins Glen International"));
  assert.ok(names.includes("Autodromo Nazionale Monza"));

  const out = buildWeeklySetupsReply({
    schedule: SCHEDULE_2027S1,
    setupItems: [
      { car: "Acura NSX GT3 EVO 22", carSlug: "acura-nsx-gt3-evo-22", track: "Watkins Glen International", url: "/setups/acura-nsx-gt3-evo-22/watkins-glen-international/" },
      { car: "Acura NSX GT3 EVO 22", carSlug: "acura-nsx-gt3-evo-22", track: "Autodromo Nazionale Monza", url: "/setups/acura-nsx-gt3-evo-22/autodromo-nazionale-monza/" },
    ],
    car: { name: "Acura NSX GT3 EVO 22", slug: "acura-nsx-gt3-evo-22" },
    nowMs: tuesdayW1,
    lang: "es",
  });
  assert.equal(out.flags, 4);
  assert.match(out.content, /Watkins Glen International.*IMSA/);
  assert.match(out.content, /Autodromo Nazionale Monza.*GT3/);
  assert.match(out.content, /<https:\/\/muntru\.me\/setups\/acura-nsx-gt3-evo-22\/watkins-glen-international\/>/);
  assert.ok(!/(^|[\s(])https?:\/\//.test(out.content));
});
