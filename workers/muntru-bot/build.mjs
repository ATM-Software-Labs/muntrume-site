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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");

async function ensureBrandEmojisJson() {
  const dest = path.join(HERE, "brand-emojis.json");
  if (fs.existsSync(dest)) return;
  const { default: sharp } = await import("sharp");
  const MAP = [
    { brand: "Acura", key: "brand_acura", file: "logo-acura.svg" },
    { brand: "Aston Martin", key: "brand_aston", file: "logo-aston.svg" },
    { brand: "Audi", key: "brand_audi", file: "logo-audi.svg" },
    { brand: "BMW", key: "brand_bmw", file: "logo-bmw.svg" },
    { brand: "Cadillac", key: "brand_cadillac", file: "logo-cadillac.svg" },
    { brand: "Chevrolet", key: "brand_chevy", file: "logo-chevy.svg" },
    { brand: "Dallara", key: "brand_dallara", file: "logo-dallara.svg" },
    { brand: "Ferrari", key: "brand_ferrari", file: "logo-ferrari.svg" },
    { brand: "FIA", key: "brand_fia", file: "logo-fia.svg" },
    { brand: "Ford", key: "brand_ford", file: "logo-ford.svg" },
    { brand: "Lamborghini", key: "brand_lambo", file: "logo-lambo.svg" },
    { brand: "McLaren", key: "brand_mclaren", file: "logo-mclaren.svg" },
    { brand: "Mercedes-AMG", key: "brand_mercedes", file: "logo-mercedes.svg" },
    { brand: "Porsche", key: "brand_porsche", file: "logo-porsche.webp" },
    { brand: "Honda", key: "brand_honda", file: "logo-honda.svg" },
    { brand: "Hyundai", key: "brand_hyundai", file: "logo-hyundai.svg" },
    { brand: "Ligier", key: "brand_ligier", file: "logo-ligier.svg" },
    { brand: "Toyota", key: "brand_toyota", file: "logo-toyota.svg" },
  ];
  const out = {};
  for (const item of MAP) {
    const src = path.join(ROOT, "public", "assets", "brand", "logos", item.file);
    if (!fs.existsSync(src)) continue;
    const buf = await sharp(src, { density: 300 })
      .resize(128, 128, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
    out[item.key] = { brand: item.brand, name: item.key, dataUri: `data:image/png;base64,${buf.toString("base64")}` };
  }
  fs.writeFileSync(dest, JSON.stringify(out, null, 2));
}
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
