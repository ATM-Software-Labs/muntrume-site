#!/usr/bin/env node
/**
 * Non-destructive setup packager.
 * 1) Reads existing .sto files
 * 2) Writes a validation report BEFORE any zip is compressed
 * 3) Optionally writes a NEW zip under --out (never overwrites source .sto)
 *
 * Default is --dry-run. Use --apply to write a zip when there are zero red alerts.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import JSZip from "jszip";
import {
  formatValidationReport,
  loadDefaultContext,
  validateSetupTree,
} from "./setup-fuel-aero-validate.mjs";

function parseArgs(argv) {
  const out = {
    dryRun: true,
    apply: false,
    allowRed: false,
    src: path.join(process.cwd(), "public", "setups"),
    outDir: path.join(process.cwd(), "artifacts", "setup-pack-validation"),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") {
      out.apply = true;
      out.dryRun = false;
    } else if (a === "--dry-run") {
      out.dryRun = true;
      out.apply = false;
    } else if (a === "--allow-red") {
      out.allowRed = true;
    } else if (a === "--src") {
      out.src = path.resolve(argv[++i]);
    } else if (a === "--out") {
      out.outDir = path.resolve(argv[++i]);
    }
  }
  return out;
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function collectStoHashes(srcDir) {
  const hashes = {};
  const stack = [srcDir];
  while (stack.length) {
    const current = stack.pop();
    if (!fs.existsSync(current)) continue;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(abs);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".sto")) {
        hashes[path.relative(srcDir, abs).replace(/\\/g, "/")] = sha256File(abs);
      }
    }
  }
  return hashes;
}

export async function packSetups(options = {}) {
  const args = { ...parseArgs([]), ...options };
  const srcDir = path.resolve(args.src);
  const outDir = path.resolve(args.outDir);
  fs.mkdirSync(outDir, { recursive: true });

  const before = collectStoHashes(srcDir);
  const ctx = loadDefaultContext(process.cwd());
  const report = validateSetupTree({ srcDir, ...ctx });
  const reportJsonPath = path.join(outDir, "setup-validation-report.json");
  const reportTxtPath = path.join(outDir, "setup-validation-report.txt");
  fs.writeFileSync(reportJsonPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  fs.writeFileSync(reportTxtPath, formatValidationReport(report), "utf8");

  const summary = {
    dryRun: Boolean(args.dryRun || !args.apply),
    blocked: report.counts.redAlerts > 0 && !args.allowRed,
    cars: report.counts.cars,
    sto: report.counts.sto,
    emptyDirsSkipped: report.counts.emptyDirsSkipped,
    redAlerts: report.counts.redAlerts,
    setupsWithRed: report.counts.setupsWithRed,
    warnings: report.counts.warnings,
    reportJsonPath,
    reportTxtPath,
    zipPath: null,
  };

  console.log(`VALIDATION REPORT written before zip: ${reportTxtPath}`);
  console.log(`cars=${summary.cars} sto=${summary.sto} emptyDirsSkipped=${summary.emptyDirsSkipped} redAlerts=${summary.redAlerts} warnings=${summary.warnings}`);

  if (summary.blocked) {
    console.log("PACK BLOCKED: red alerts present. Zip was not compressed.");
  } else if (summary.dryRun) {
    console.log("DRY-RUN: zip was not compressed.");
  } else {
    const zip = new JSZip();
    for (const row of report.results) {
      const abs = path.join(srcDir, row.relPath);
      zip.file(row.relPath, fs.readFileSync(abs));
    }
    zip.file("setup-validation-report.txt", formatValidationReport(report));
    zip.file("setup-validation-report.json", JSON.stringify(report, null, 2) + "\n");
    const zipPath = path.join(outDir, "muntrume-setups-pack.zip");
    const blob = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    fs.writeFileSync(zipPath, blob);
    summary.zipPath = zipPath;
    console.log(`ZIP written: ${zipPath}`);
  }

  const after = collectStoHashes(srcDir);
  const beforeKeys = Object.keys(before).sort();
  const afterKeys = Object.keys(after).sort();
  if (beforeKeys.join("|") !== afterKeys.join("|")) {
    throw new Error("Non-destructive check failed: .sto file list changed");
  }
  for (const key of beforeKeys) {
    if (before[key] !== after[key]) {
      throw new Error(`Non-destructive check failed: .sto overwritten: ${key}`);
    }
  }
  summary.sourceStoUnchanged = true;
  fs.writeFileSync(path.join(outDir, "pack-summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
  return { summary, report };
}

const isDirect = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirect) {
  const args = parseArgs(process.argv.slice(2));
  packSetups(args).then(({ summary }) => {
    if (summary.blocked && !summary.dryRun) process.exitCode = 2;
  }).catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  });
}
