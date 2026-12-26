import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { formatAnnouncementEmbed, getDueEvents, MUNTRUME_GREEN } from "./scheduled-announcements.mjs";

const events = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), "workers/muntru-bot/scheduled-events.json"), "utf8")
);

describe("scheduled-announcements", () => {
  it("matches recurring holidays and avoids duplicate publishing", () => {
    const due = getDueEvents("2026-12-25", events, []);
    assert.equal(due.length, 1);
    assert.equal(due[0].id, "christmas");
    assert.equal(due[0].dedupeKey, "2026-12-25:christmas");

    const skipped = getDueEvents("2026-12-25", events, ["2026-12-25:christmas"]);
    assert.equal(skipped.length, 0);
  });

  it("matches iRacing Special Events by exact date and formats bilingual embed", () => {
    const due = getDueEvents("2027-01-23", events, []);
    assert.equal(due.length, 1);
    assert.equal(due[0].id, "daytona-24h-2027");

    const embed = formatAnnouncementEmbed(due[0]);
    assert.equal(embed.color, MUNTRUME_GREEN);
    assert.match(embed.title, /Daytona/);
    assert.match(embed.description, /\*\*ES:\*\*/);
    assert.match(embed.description, /\*\*EN:\*\*/);
    assert.ok(embed.image?.url?.startsWith("https://"));
  });
});
