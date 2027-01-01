#!/usr/bin/env node
/**
 * Generates per-car AI zone definition JSON from bundled UV maps.
 * Usage: node scripts/generate-skins-ai-zones.mjs [--check]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildZoneDefinitionFromUvMap } from "../src/lib/skins/external-ai-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "src", "data", "uv-maps");
const outDir = path.join(root, "src", "data", "skins-ai-zones");
const checkOnly = process.argv.includes("--check");

if (!existsSync(srcDir)) {
  console.error("Missing src/data/uv-maps");
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

const files = readdirSync(srcDir).filter((f) => f.endsWith(".json")).sort();
let written = 0;
let mismatches = 0;

for (const file of files) {
  const uv = JSON.parse(readFileSync(path.join(srcDir, file), "utf8"));
  const def = buildZoneDefinitionFromUvMap(uv, { source: "uv-map" });
  const dest = path.join(outDir, file);
  const next = `${JSON.stringify(def, null, 2)}\n`;
  if (checkOnly) {
    if (!existsSync(dest) || readFileSync(dest, "utf8") !== next) {
      console.error(`stale or missing ${file}`);
      mismatches++;
    }
    continue;
  }
  writeFileSync(dest, next);
  written++;
}

if (checkOnly) {
  if (mismatches) {
    console.error(`AI zone maps out of date: ${mismatches}`);
    process.exit(1);
  }
  console.log(`AI zone maps OK (${files.length})`);
  process.exit(0);
}

console.log(`Wrote ${written} AI zone maps to src/data/skins-ai-zones`);
