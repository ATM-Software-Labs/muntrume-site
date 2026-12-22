#!/usr/bin/env node
/**
 * Normalizes .sto setup filenames to the short Garage 61 convention:
 *   MMT_<CAR>_<TRACK>_<SESSION>[_SAFE][_W].sto
 *
 * Clones the folder structure for 27S1 and generates manifest-27s1.json
 * and manifest-27s1.csv ready for Garage 61 upload.
 *
 * Safe by default:
 *   - Runs in --dry-run mode unless --apply is explicitly passed.
 *   - Never modifies the binary content of existing .sto files.
 *   - Requires a backup copy before copying/renaming on --apply.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const MMT_SIGNATURE = "MMT | Muntrume Motorsport";
export const VAULT_ARCHIVE_NAME = "MMT_Vault_Archive";

export const THIRD_PARTY_TOKENS = new Set([
  "HYMO",
  "HYMOSETUPS",
  "VRS",
  "PDS",
  "CRAIG",
  "MAJORS",
  "GOS",
  "APEX",
]);

export const SHORT_NAME_REGEX =
  /^MMT_([A-Z0-9]{2,12})_([A-Z0-9]{2,16})_(Q|R|P|W|RACE|QUALI|PRAC|WARM)(_SAFE)?(_W)?\.sto$/;

export const SESSION_ALIASES = new Map([
  ["Q", "Q"],
  ["QUALI", "Q"],
  ["QUALIFY", "Q"],
  ["QUALIFYING", "Q"],
  ["R", "R"],
  ["RACE", "R"],
  ["P", "P"],
  ["PRAC", "P"],
  ["PRACTICE", "P"],
  ["W", "W"],
  ["WARM", "W"],
  ["WARMUP", "W"],
]);

/**
 * Normalize a free-form token to uppercase alphanumeric characters.
 * @param {string} value
 * @param {number} maxLen
 * @returns {string}
 */
export function normalizeToken(value, maxLen = 12) {
  return String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, maxLen);
}

/**
 * Normalize a session label to a short code (Q, R, P, W).
 * @param {string} value
 * @returns {string}
 */
export function normalizeSession(value) {
  const key = String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  return SESSION_ALIASES.get(key) ?? "R";
}

/**
 * Validate whether a filename strictly matches the MMT short format.
 * @param {string} filename
 * @returns {{ valid: boolean, error?: string, parsed?: { signature: string, car: string, track: string, session: string, safe: boolean, wet: boolean, variant: string } }}
 */
export function validateShortName(filename) {
  const base = path.basename(String(filename ?? ""));
  const match = SHORT_NAME_REGEX.exec(base);
  if (!match) {
    return {
      valid: false,
      error: `Does not match MMT_<CAR>_<TRACK>_<SESSION>[_SAFE][_W].sto: ${base}`,
    };
  }
  const [, car, track, session, safeFlag, wetFlag] = match;
  const safe = Boolean(safeFlag);
  const wet = Boolean(wetFlag);
  const variant = [safe ? "SAFE" : null, wet ? "W" : null].filter(Boolean).join("_") || "BASE";
  return {
    valid: true,
    parsed: {
      signature: MMT_SIGNATURE,
      car,
      track,
      session,
      safe,
      wet,
      variant,
    },
  };
}

/**
 * Build a normalized short filename from structured metadata.
 * @param {{ car: string, track: string, session?: string, safe?: boolean, wet?: boolean }} meta
 * @returns {string}
 */
export function buildShortName({ car, track, session = "R", safe = false, wet = false }) {
  const carToken = normalizeToken(car, 12);
  const trackToken = normalizeToken(track, 16);
  const sessionToken = normalizeSession(session);
  if (carToken.length < 2) {
    throw new Error(`Invalid car token derived from "${car}"`);
  }
  if (trackToken.length < 2) {
    throw new Error(`Invalid track token derived from "${track}"`);
  }
  const parts = ["MMT", carToken, trackToken, sessionToken];
  if (safe) parts.push("SAFE");
  if (wet) parts.push("W");
  return `${parts.join("_")}.sto`;
}

/**
 * Parse a .sto filename (already short or legacy/free-form) into metadata.
 * @param {string} filename
 * @param {string} [relativeDir=""]
 */
export function parseSetupFilename(filename, relativeDir = "") {
  const base = path.basename(filename);
  const strict = validateShortName(base);
  if (strict.valid) {
    return {
      ...strict.parsed,
      week: extractWeek(relativeDir) || extractWeek(base) || "W01",
      normalizedName: base,
      alreadyNormalized: true,
    };
  }

  const stem = base.replace(/\.sto$/i, "");
  const tokens = stem.split(/[_\-\s]+/).filter(Boolean);
  const upper = tokens.map((t) => t.toUpperCase());

  const safe = upper.includes("SAFE");
  const wet = upper.includes("W") || upper.includes("WET") || upper.includes("RAIN");
  const week =
    extractWeek(relativeDir) ||
    extractWeek(base) ||
    "W01";

  let session = "R";
  for (const tok of upper) {
    if (SESSION_ALIASES.has(tok)) {
      session = SESSION_ALIASES.get(tok);
      break;
    }
  }

  const filtered = tokens.filter((t) => {
    const u = t.toUpperCase();
    return (
      u !== "MMT" &&
      !THIRD_PARTY_TOKENS.has(u) &&
      u !== "SAFE" &&
      u !== "W" &&
      u !== "WET" &&
      u !== "RAIN" &&
      !SESSION_ALIASES.has(u) &&
      !/^(?:27S1|2027S1|W\d{1,2}|WEEK\d{1,2})$/i.test(u)
    );
  });

  const dirParts = sanitizeRelativePath(relativeDir).split(/[\\/]+/).filter(Boolean);
  const carRaw = filtered[0] || dirParts[0] || "CAR";
  const trackRaw = filtered[1] || dirParts[1] || "TRACK";

  const normalizedName = buildShortName({
    car: carRaw,
    track: trackRaw,
    session,
    safe,
    wet,
  });

  const variant = [safe ? "SAFE" : null, wet ? "W" : null].filter(Boolean).join("_") || "BASE";
  return {
    signature: MMT_SIGNATURE,
    car: normalizeToken(carRaw, 12),
    track: normalizeToken(trackRaw, 16),
    week,
    session,
    safe,
    wet,
    variant,
    normalizedName,
    alreadyNormalized: false,
  };
}

export function sanitizeRelativePath(relDir) {
  return String(relDir ?? "")
    .split(/[\\/]+/)
    .filter(Boolean)
    .map((seg) =>
      seg
        .split(/[_\-\s]+/)
        .filter((part) => part && !THIRD_PARTY_TOKENS.has(part.toUpperCase()))
        .join("_")
    )
    .filter(Boolean)
    .join("/");
}

function extractWeek(text) {
  const match = /(?:^|[_\-\s/\\])(?:WEEK|W)[\s_-]?(\d{1,2})(?:$|[_\-\s/\\.])/i.exec(String(text ?? ""));
  if (!match) return null;
  return `W${String(match[1]).padStart(2, "0")}`;
}

export function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function walkStoFiles(dir, rootDir = dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkStoFiles(full, rootDir, results);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".sto")) {
      results.push({ full, rel: path.relative(rootDir, full) });
    }
  }
  return results;
}

function csvCell(value) {
  const str = String(value ?? "");
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function formatCsv(entries) {
  const header = [
    "car",
    "track",
    "week",
    "session",
    "variant",
    "sha256",
    "signature",
    "original_path",
    "normalized_name",
    "target_path",
    "valid",
  ].join(",");
  const rows = entries.map((e) =>
    [
      e.car,
      e.track,
      e.week,
      e.session,
      e.variant,
      e.sha256,
      e.signature,
      e.originalPath,
      e.normalizedName,
      e.targetPath,
      e.valid,
    ]
      .map(csvCell)
      .join(",")
  );
  return [header, ...rows].join("\n") + "\n";
}

/**
 * Builds a sanitized Garage 61 publication package for team members (#16, #1, #22).
 * Excludes exact sha256 duplicates, corrupt/invalid entries, and local Windows paths.
 */
export function buildGarage61PublishPackage(
  entries = [],
  { season = "27S1", teamMembers = ["#16", "#1", "#22"] } = {},
) {
  const seenHashes = new Set();
  const batchesMap = new Map();
  let published = 0;
  let duplicatesSkipped = 0;
  let corruptSkipped = 0;

  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || !e.valid || !e.sha256 || e.size === 0) {
      corruptSkipped += 1;
      continue;
    }
    const hash = String(e.sha256).trim();
    if (seenHashes.has(hash)) {
      duplicatesSkipped += 1;
      continue;
    }
    seenHashes.add(hash);

    const car = String(e.car || "CAR").toUpperCase();
    const week = String(e.week || "W01").toUpperCase();
    const key = `${car}/${season}/${week}`;
    if (!batchesMap.has(key)) {
      batchesMap.set(key, { car, season, week, count: 0, items: [] });
    }
    const batch = batchesMap.get(key);
    batch.count += 1;
    batch.items.push({
      car,
      track: e.track,
      season,
      week,
      session: e.session,
      variant: e.variant,
      sha256: hash,
      signature: MMT_SIGNATURE,
      sourcePack: "internal-adapted",
      normalizedName: e.normalizedName,
      vaultPath: `${VAULT_ARCHIVE_NAME}/${season}/${car}/${week}/${e.normalizedName}`,
    });
    published += 1;
  }

  return {
    season,
    signature: MMT_SIGNATURE,
    vaultArchive: VAULT_ARCHIVE_NAME,
    teamMembers,
    stats: {
      total: Array.isArray(entries) ? entries.length : 0,
      published,
      duplicatesSkipped,
      corruptSkipped,
    },
    batches: [...batchesMap.values()].sort((a, b) => `${a.car}/${a.week}`.localeCompare(`${b.car}/${b.week}`)),
  };
}

export function scanAndMapSetups(srcDir, destDir) {
  const files = walkStoFiles(srcDir);
  return files.map(({ full, rel }) => {
    const relDir = path.dirname(rel) === "." ? "" : path.dirname(rel);
    const cleanRelDir = sanitizeRelativePath(relDir);
    const meta = parseSetupFilename(rel, relDir);
    const check = validateShortName(meta.normalizedName);
    const targetPath = path.join(destDir, cleanRelDir, meta.normalizedName);
    return {
      car: meta.car,
      track: meta.track,
      week: meta.week,
      session: meta.session,
      variant: meta.variant,
      sourcePack: "internal-adapted",
      sha256: sha256File(full),
      signature: meta.signature,
      originalPath: sanitizeRelativePath(rel.replace(/\.sto$/i, "")) + ".sto",
      normalizedName: meta.normalizedName,
      targetPath: path.relative(process.cwd(), targetPath).replace(/\\/g, "/"),
      valid: check.valid,
      alreadyNormalized: meta.alreadyNormalized,
      sourceFullPath: full,
      destFullPath: targetPath,
    };
  });
}

function parseArgs(argv) {
  const opts = {
    src: "setups",
    dest: "27S1",
    manifest: "manifest-27s1.json",
    csv: "manifest-27s1.csv",
    backup: "",
    apply: false,
    dryRun: true,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") {
      opts.apply = true;
      opts.dryRun = false;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
      opts.apply = false;
    } else if (arg === "--src" && argv[i + 1]) {
      opts.src = argv[++i];
    } else if (arg === "--dest" && argv[i + 1]) {
      opts.dest = argv[++i];
    } else if (arg === "--manifest" && argv[i + 1]) {
      opts.manifest = argv[++i];
    } else if (arg === "--csv" && argv[i + 1]) {
      opts.csv = argv[++i];
    } else if (arg === "--backup" && argv[i + 1]) {
      opts.backup = argv[++i];
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const srcDir = path.resolve(opts.src);
  const destDir = path.resolve(opts.dest);

  const entries = scanAndMapSetups(srcDir, destDir);
  const manifestPayload = {
    season: "27S1",
    generatedAt: new Date().toISOString(),
    mode: opts.apply ? "apply" : "dry-run",
    convention: "MMT_<CAR>_<TRACK>_<SESSION>[_SAFE][_W].sto",
    count: entries.length,
    entries: entries.map(({ sourceFullPath: _s, destFullPath: _d, ...rest }) => rest),
  };

  console.log(
    `[prepare-setups-27s1] mode=${manifestPayload.mode} src=${opts.src} dest=${opts.dest} found=${entries.length}`
  );

  if (opts.apply && entries.length > 0) {
    if (!opts.backup) {
      throw new Error("--apply requires --backup <ruta> to back up original .sto files first.");
    }
    const backupDir = path.resolve(opts.backup);
    if (fs.existsSync(backupDir)) {
      throw new Error(`Backup directory already exists: ${backupDir}`);
    }
    fs.mkdirSync(backupDir, { recursive: true });
    for (const entry of entries) {
      const backupTarget = path.join(backupDir, entry.originalPath);
      fs.mkdirSync(path.dirname(backupTarget), { recursive: true });
      fs.copyFileSync(entry.sourceFullPath, backupTarget);

      fs.mkdirSync(path.dirname(entry.destFullPath), { recursive: true });
      fs.copyFileSync(entry.sourceFullPath, entry.destFullPath);
    }
    console.log(`[prepare-setups-27s1] backup created at ${backupDir}`);
  }

  fs.writeFileSync(path.resolve(opts.manifest), JSON.stringify(manifestPayload, null, 2) + "\n");
  fs.writeFileSync(path.resolve(opts.csv), formatCsv(manifestPayload.entries));
  console.log(`[prepare-setups-27s1] wrote ${opts.manifest} and ${opts.csv}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
