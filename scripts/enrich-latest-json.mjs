#!/usr/bin/env node
/**
 * Adds `{ version, notes, sha256, url, mandatory }` onto a Tauri latest.json
 * without removing `platforms` / signatures. Used by desktop-release.yml.
 *
 *   node scripts/enrich-latest-json.mjs --file latest.json --exe MMT.Sync_0.9.1_x64-setup.exe --version 0.9.1
 */
import fs from "node:fs";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const getArg = (flag, fallback = "") => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const file = getArg("--file", "latest.json");
const exe = getArg("--exe", "");
const version = getArg("--version", "");
const notes = getArg("--notes", "");
const mandatory = args.includes("--mandatory");

if (!fs.existsSync(file)) {
  console.error("Falta latest.json");
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
const ver = String(version || manifest.version || "").replace(/^v/i, "");
const platform = manifest.platforms?.["windows-x86_64"] || manifest.platforms?.["windows-x86_64-nsis"] || {};
const url = String(manifest.url || manifest.download_url || platform.url || "").trim();
let sha256 = String(manifest.sha256 || "").trim().toLowerCase();
if (exe && fs.existsSync(exe)) {
  sha256 = crypto.createHash("sha256").update(fs.readFileSync(exe)).digest("hex");
}

manifest.version = ver || manifest.version;
manifest.notes = String(notes || manifest.notes || "").trim();
manifest.sha256 = sha256;
manifest.url = url;
manifest.mandatory = Boolean(manifest.mandatory) || mandatory;
if (url && !manifest.download_url) manifest.download_url = url;

fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ version: manifest.version, url: manifest.url, sha256: manifest.sha256, mandatory: manifest.mandatory }, null, 2));
