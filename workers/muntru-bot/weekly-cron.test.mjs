import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildWeekSwitchEmbed, buildWeeklySummaryEmbed } from "./weekly-cron.mjs";
import { MUNTRUME_GREEN } from "./scheduled-announcements.mjs";

describe("weekly-cron", () => {
  it("builds a compact bilingual Sunday weekly summary embed", () => {
    const embed = buildWeeklySummaryEmbed({ weekLabel: "27S1 W01", races: 14, podiums: 5, cleanLaps: 218 });
    assert.equal(embed.color, MUNTRUME_GREEN);
    assert.match(embed.title, /27S1 W01/);
    assert.match(embed.description, /14 carreras/);
    assert.match(embed.description, /5 podiums/);
    assert.match(embed.description, /218 vueltas limpias/);
  });

  it("builds a Tuesday iRacing week-switch embed with category/track combos", () => {
    const embed = buildWeekSwitchEmbed({
      season: "27S1",
      week: "W02",
      combos: [
        { category: "GT3", track: "Monza" },
        { category: "GTP", track: "Spa-Francorchamps" },
      ],
    });
    assert.equal(embed.color, MUNTRUME_GREEN);
    assert.match(embed.title, /27S1 W02/);
    assert.match(embed.description, /GT3.*Monza/);
    assert.match(embed.description, /GTP.*Spa-Francorchamps/);
    assert.match(embed.description, /skins\.muntru\.me/);
  });
});
