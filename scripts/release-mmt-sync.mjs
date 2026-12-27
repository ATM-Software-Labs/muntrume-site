#!/usr/bin/env node
/**
 * Release manifest generator for MMT Sync.
 * Computes SHA-256 checksum of a built installer/package and emits a clean JSON manifest
 * compatible with `desktop/src/auto-updater.mjs`.
 *
 * Usage:
 *   node scripts/release-mmt-sync.mjs --dry-run
 *   node scripts/release-mmt-sync.mjs --file path/to/mmt-sync-setup.exe --url https://muntru.me/downloads/mmt-sync-0.9.1.exe --notes "Release notes"
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const args = process.argv.slice(2);
const getArg = (flag, fallback = "") => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const pkgPath = path.resolve(process.cwd(), "desktop/package.json");
const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const version = getArg("--version", pkg.version || "0.9.1");
const dryRun = args.includes("--dry-run");
const filePath = getArg("--file", "");
const downloadUrl = getArg("--url", `https://github.com/ATM-Software-Labs/muntrume-site/releases/download/desktop-v${version}/MMT.Sync_${version}_x64-setup.exe`);
const notes = getArg("--notes", `MMT Sync ${version}`);
const mandatory = args.includes("--mandatory");

let sha256 = "";
let sizeBytes = 0;

if (filePath && fs.existsSync(filePath)) {
  const buf = fs.readFileSync(filePath);
  sizeBytes = buf.length;
  sha256 = crypto.createHash("sha256").update(buf).digest("hex");
} else if (dryRun) {
  sha256 = crypto.createHash("sha256").update(`dry-run:${version}`).digest("hex");
  sizeBytes = 0;
} else {
  console.error("ERROR: indica --file <ruta_al_instalador> o usa --dry-run.");
  process.exit(1);
}

const manifest = {
  version,
  notes,
  sha256,
  url: downloadUrl,
  mandatory,
  published_at: new Date().toISOString(),
  download_url: downloadUrl,
  size_bytes: sizeBytes,
  preserve_local_setups: true,
  defer_when_sim_running: "iRacingSim64DX11.exe",
};

const outPath = getArg("--out", "");
if (outPath) {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(path.resolve(outPath), JSON.stringify(manifest, null, 2) + "\n", "utf8");
}

console.log(JSON.stringify(manifest, null, 2));
