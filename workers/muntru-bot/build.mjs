#!/usr/bin/env node
/** Bundles workers/muntru-bot for Cloudflare: swaps the Node-only modules (fs, http server) for Worker versions. */
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadSiteLinks } from "../../scripts/assistant/node-io.mjs";
import { extractWeeklyBriefingData } from "./weekly-briefing.mjs";
import { buildSetupsSnapshot } from "./setup-updates.mjs";
import { extractEventConditions } from "./event-conditions.mjs";
import { ensureBrandEmojisJson } from "./brand-emojis.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");

await ensureBrandEmojisJson();

function readJsonOptional(relPath) {
  const full = path.join(ROOT, relPath);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, "utf8")) : null;
}

function loadWeeklyBriefingData() {
  const scheduleJson = readJsonOptional(path.join("public", "data", "season_schedule_2027_s1.json"));
  const auditJson = readJsonOptional(path.join("public", "data", "garage61-team-audit.json"));
  return extractWeeklyBriefingData(scheduleJson, auditJson);
}

function loadSetupsUpdatesSnapshot() {
  const auditJson = readJsonOptional(path.join("public", "data", "garage61-team-audit.json"));
  const improveLogJson = readJsonOptional(path.join("public", "data", "setups-self-improve-log.json"));
  const scheduleJson = readJsonOptional(path.join("public", "data", "season_schedule_2027_s1.json"));
  return buildSetupsSnapshot({ auditJson, improveLogJson, scheduleJson });
}

function loadRaceForumFeed() {
  return readJsonOptional(path.join("public", "data", "race-forum-feed.json")) || { items: [], sourcesChecked: {} };
}

function loadEventConditionsData() {
  const scheduleJson = readJsonOptional(path.join("public", "data", "season_schedule_2027_s1.json"));
  return extractEventConditions(scheduleJson);
}
const swap = {
  name: "muntru-bot-swaps",
  setup(b) {
    b.onResolve({ filter: /\/node-io\.mjs$/ }, (a) => (a.importer.endsWith("node-io.worker.mjs") ? null : { path: path.join(HERE, "node-io.worker.mjs") }));
    b.onResolve({ filter: /\/node-http\.mjs$/ }, () => ({ path: "node-http-stub", namespace: "stub" }));
    b.onResolve({ filter: /^node:http$/ }, () => ({ path: "http-stub", namespace: "stub" }));
    b.onResolve({ filter: /^virtual:site-links$/ }, () => ({ path: "site-links", namespace: "stub" }));
    b.onResolve({ filter: /^virtual:weekly-briefing-data$/ }, () => ({ path: "weekly-briefing-data", namespace: "stub" }));
    b.onResolve({ filter: /^virtual:setups-updates-snapshot$/ }, () => ({ path: "setups-updates-snapshot", namespace: "stub" }));
    b.onResolve({ filter: /^virtual:race-forum-feed$/ }, () => ({ path: "race-forum-feed", namespace: "stub" }));
    b.onResolve({ filter: /^virtual:event-conditions-data$/ }, () => ({ path: "event-conditions-data", namespace: "stub" }));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => {
      if (a.path === "site-links") return { contents: "export default " + JSON.stringify(loadSiteLinks()), loader: "js" };
      if (a.path === "weekly-briefing-data") return { contents: "export default " + JSON.stringify(loadWeeklyBriefingData()), loader: "js" };
      if (a.path === "setups-updates-snapshot") return { contents: "export default " + JSON.stringify(loadSetupsUpdatesSnapshot()), loader: "js" };
      if (a.path === "race-forum-feed") return { contents: "export default " + JSON.stringify(loadRaceForumFeed()), loader: "js" };
      if (a.path === "event-conditions-data") return { contents: "export default " + JSON.stringify(loadEventConditionsData()), loader: "js" };
      if (a.path === "http-stub") return { contents: "export default {};", loader: "js" };
      return { contents: "const no = () => null; export const buildServices = no, nodeHandler = no, startBackground = no, defaultDataDir = no;", loader: "js" };
    });
  },
};
await build({
  entryPoints: [path.join(HERE, "index.mjs")],
  outfile: path.join(HERE, "dist", "index.js"),
  bundle: true, format: "esm", target: "es2022", platform: "neutral", minify: true, legalComments: "none",
  mainFields: ["module", "main"], conditions: ["workerd", "worker", "import"],
  external: ["cloudflare:*", "node:*"],
  plugins: [swap], logLevel: "warning",
});
console.log("[muntru-bot] built workers/muntru-bot/dist/index.js");
