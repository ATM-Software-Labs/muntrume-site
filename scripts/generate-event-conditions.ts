/**
 * Generates `public/data/event-conditions-2027-s1.json` from `public/data/season_schedule_2027_s1.json` (0 D1 reads).
 */
import fs from "node:fs";
import path from "node:path";
import { extractEventConditions } from "../workers/muntru-bot/event-conditions.mjs";

const ROOT = process.cwd();
const schedPath = path.join(ROOT, "public", "data", "season_schedule_2027_s1.json");
const outPath = path.join(ROOT, "public", "data", "event-conditions-2027-s1.json");

const scheduleJson = JSON.parse(fs.readFileSync(schedPath, "utf8"));
const dataset = extractEventConditions(scheduleJson);
fs.writeFileSync(outPath, JSON.stringify({ ...dataset, generatedAt: new Date().toISOString() }, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ ok: true, d1Reads: 0, totalEvents: dataset.totalEvents, outPath }, null, 2));
