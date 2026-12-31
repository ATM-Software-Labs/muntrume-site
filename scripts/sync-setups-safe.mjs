#!/usr/bin/env node
/**
 * Muntrume Motorsport · Safe Non-Destructive Setup Sync (`Documents/iRacing/setups/<carId>/`)
 *
 * Synchronizes setups declared in `setups-manifest.json` into `Documents/iRacing/setups/<carId>/`
 * while strictly protecting local garage edits:
 *
 * Safety Guarantees:
 *   1. Safe by default (`--dry-run` unless `--apply` is explicitly passed).
 *   2. Never modifies any source `.sto` file in the repository.
 *   3. Verifies manifest schema, `carId`/`trackId`/`condition` compatibility, and source SHA-256
 *      before writing any destination file.
 *   4. Tracks previously synced hashes in `<iRacingDocs>/.mmt-setups-sync-state.json` (outside `setups/`
 *      so iRacing does not display clutter in the garage UI).
 *   5. Detects local edits (`localSha256 !== entry.sha256` and `localSha256 !== lastSyncedSha256`):
 *      - Default (`--on-conflict skip`): NEVER overwrites; emits an explicit `[CONFLICT]` warning.
 *      - `--on-conflict keep-both`: leaves local file untouched and writes `<name>.mmt-<ver>.sto`.
 *      - `--on-conflict backup-overwrite`: copies local file to `<iRacingDocs>/MMT Sync backups/<stamp>/<carId>/`,
 *        verifies backup SHA-256 byte-for-byte, logs warning, and atomically writes incoming `.sto`.
 *      - `--interactive`: prompts per conflict on TTY (`[s]kip / [k]eep-both / [b]ackup-overwrite`).
 *
 * CLI Examples:
 *   node scripts/sync-setups-safe.mjs --car ferrari296gt3 --track circuit-de-spa-francorchamps --condition dry
 *   node scripts/sync-setups-safe.mjs --car ferrari296gt3 --apply
 *   node scripts/sync-setups-safe.mjs --car ferrari296gt3 --apply --interactive
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { pathToFileURL } from "node:url";
import {
  VALID_CONDITIONS,
  computeSha256Buffer,
  normalizeTrackId,
  resolveCanonicalCarId,
  validateManifestSchema,
  validateSetupCompatibility,
} from "./setups-manifest.mjs";

export const CONFLICT_POLICIES = Object.freeze(["skip", "keep-both", "backup-overwrite"]);
export const STATE_FILENAME = ".mmt-setups-sync-state.json";
export const BACKUP_FOLDER_NAME = "MMT Sync backups";

export function documentsCandidates() {
  const home = process.env.USERPROFILE || os.homedir();
  const known = process.env.MMT_MY_DOCUMENTS || "";
  const oneDrive = process.env.OneDrive || process.env.ONEDRIVE || "";
  const out = [];
  const push = (p) => {
    if (p && !out.includes(p)) out.push(p);
  };
  if (known) push(known);
  if (home) {
    push(path.join(home, "Documents"));
    push(path.join(home, "Documentos"));
    push(path.join(home, "OneDrive", "Documents"));
    push(path.join(home, "OneDrive", "Documentos"));
  }
  if (oneDrive) {
    push(path.join(oneDrive, "Documents"));
    push(path.join(oneDrive, "Documentos"));
  }
  return out;
}

export function defaultIracingSetupsDir() {
  const candidates = documentsCandidates().map((docs) => path.join(docs, "iRacing", "setups"));
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  const docs = documentsCandidates()[0] || path.join(process.env.USERPROFILE || os.homedir(), "Documents");
  return path.join(docs, "iRacing", "setups");
}

function makeTimestamp(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

function loadSyncState(statePath) {
  if (!fs.existsSync(statePath)) {
    return { schemaVersion: 1, updatedAt: null, files: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.files && typeof parsed.files === "object") {
      return parsed;
    }
  } catch {}
  return { schemaVersion: 1, updatedAt: null, files: {} };
}

function saveSyncStateAtomic(statePath, state) {
  const dir = path.dirname(statePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${statePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, statePath);
}

function writeAtomicVerified(destPath, expectedSha256, bytes) {
  const dir = path.dirname(destPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${destPath}.mmt-tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, bytes);
  const verifyBytes = fs.readFileSync(tmpPath);
  const writtenSha = computeSha256Buffer(verifyBytes);
  if (writtenSha !== expectedSha256) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {}
    throw new Error(`Atomic write verification failed for ${destPath}: expected ${expectedSha256}, got ${writtenSha}`);
  }
  fs.renameSync(tmpPath, destPath);
}

function createVerifiedBackup(backupBaseDir, stamp, relKey, destPath, expectedLocalSha) {
  const backupDest = path.join(backupBaseDir, stamp, ...relKey.split("/"));
  fs.mkdirSync(path.dirname(backupDest), { recursive: true });
  fs.copyFileSync(destPath, backupDest);
  const backupSha = computeSha256Buffer(fs.readFileSync(backupDest));
  if (backupSha !== expectedLocalSha) {
    throw new Error(`Backup checksum mismatch at ${backupDest}: expected ${expectedLocalSha}, got ${backupSha}`);
  }
  return backupDest;
}

function buildSideBySideFilename(fileName, manifestVersion) {
  const stem = fileName.replace(/\.sto$/i, "");
  const safeVer = String(manifestVersion || "latest").replace(/[^a-zA-Z0-9._-]+/g, "-");
  return `${stem}.mmt-${safeVer}.sto`;
}

/**
 * Filters manifest entries by optional `{ carId, trackId, condition }` while validating compatibility.
 */
export function selectEntriesForSync(manifest, filters = {}) {
  const { carId = null, trackId = null, condition = null } = filters;

  // Full tuple check uses strict compatibility validator directly
  if (carId && trackId && condition) {
    const compat = validateSetupCompatibility(manifest, { carId, trackId, condition });
    if (!compat.compatible) {
      return { ok: false, reasons: compat.reasons, entries: [] };
    }
    return { ok: true, reasons: [], entries: compat.matches };
  }

  let canonicalCar = null;
  if (carId) {
    const res = resolveCanonicalCarId(manifest, carId, { allowSlugAlias: true });
    if (!res.ok) return { ok: false, reasons: [res.reason], entries: [] };
    canonicalCar = res.carId;
  }

  let normTrack = null;
  if (trackId) {
    normTrack = normalizeTrackId(trackId);
    const tracks = (manifest.compatibility && manifest.compatibility.tracks) || {};
    if (!tracks[normTrack]) return { ok: false, reasons: ["unknown_track_id"], entries: [] };
  }

  let normCond = null;
  if (condition) {
    normCond = String(condition).trim().toLowerCase();
    if (!VALID_CONDITIONS.includes(normCond)) {
      return { ok: false, reasons: ["invalid_condition"], entries: [] };
    }
  }

  const filtered = (manifest.entries || []).filter((e) => {
    if (canonicalCar && e.carId !== canonicalCar) return false;
    if (normTrack && e.trackId !== normTrack) return false;
    if (normCond) {
      const compatConds = Array.isArray(e.compatibleConditions) ? e.compatibleConditions : [e.condition];
      if (e.condition !== normCond && !compatConds.includes(normCond)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return { ok: false, reasons: ["no_matching_entries"], entries: [] };
  }

  return { ok: true, reasons: [], entries: filtered };
}

/**
 * Core safe synchronization engine (purely programmatic & testable, with optional interactive prompt callback).
 */
export async function syncSetupsSafe(options = {}) {
  const rootDir = path.resolve(options.rootDir || process.cwd());
  const manifest =
    options.manifest ||
    JSON.parse(fs.readFileSync(path.resolve(rootDir, options.manifestPath || "setups-manifest.json"), "utf8"));

  const apply = Boolean(options.apply);
  const dryRun = !apply;
  const targetSetupsDir = path.resolve(options.targetDir || defaultIracingSetupsDir());
  const iracingDocsRoot = path.dirname(targetSetupsDir);
  const statePath = path.resolve(options.statePath || path.join(iracingDocsRoot, STATE_FILENAME));
  const backupBaseDir = path.resolve(options.backupDir || path.join(iracingDocsRoot, BACKUP_FOLDER_NAME));
  const onConflict = CONFLICT_POLICIES.includes(options.onConflict) ? options.onConflict : "skip";
  const promptConflict = typeof options.promptConflict === "function" ? options.promptConflict : null;
  const targetSubdir = options.subdir ? String(options.subdir).replace(/^[/\\]+|[/\\]+$/g, "") : "";

  if (targetSubdir && (targetSubdir.includes("..") || path.isAbsolute(targetSubdir))) {
    throw new Error(`Unsafe --subdir value rejected: ${targetSubdir}`);
  }

  const schemaCheck = validateManifestSchema(manifest);
  if (!schemaCheck.valid) {
    return {
      ok: false,
      dryRun,
      error: "invalid_manifest_schema",
      schemaErrors: schemaCheck.errors,
      summary: null,
      actions: [],
      warnings: [],
    };
  }

  const selection = selectEntriesForSync(manifest, {
    carId: options.carId,
    trackId: options.trackId,
    condition: options.condition,
  });

  if (!selection.ok) {
    return {
      ok: false,
      dryRun,
      error: "compatibility_or_filter_failed",
      reasons: selection.reasons,
      summary: null,
      actions: [],
      warnings: [],
    };
  }

  const syncState = loadSyncState(statePath);
  const stamp = makeTimestamp(options.now ? new Date(options.now) : new Date());
  const nowIso = (options.now ? new Date(options.now) : new Date()).toISOString();

  const actions = [];
  const warnings = [];
  const counts = {
    evaluated: selection.entries.length,
    installedNew: 0,
    upToDate: 0,
    updatedClean: 0,
    conflictsSkipped: 0,
    conflictsKeptBoth: 0,
    conflictsBackedUpOverwritten: 0,
    sourceIntegrityErrors: 0,
  };

  let stateDirty = false;

  for (const entry of selection.entries) {
    // 1. Validate self-compatibility of entry metadata
    const selfCompat = validateSetupCompatibility(
      manifest,
      { carId: entry.carId, trackId: entry.trackId, condition: entry.condition },
      entry
    );
    if (!selfCompat.compatible) {
      counts.sourceIntegrityErrors++;
      warnings.push(`[COMPAT_ERROR] ${entry.id}: ${selfCompat.reasons.join(", ")}`);
      actions.push({ id: entry.id, status: "compat_error", reasons: selfCompat.reasons });
      continue;
    }

    // 2. Verify source .sto exists inside repo and matches manifest SHA-256
    const srcAbs = path.resolve(rootDir, entry.sourcePath);
    if (!srcAbs.startsWith(rootDir + path.sep) || !fs.existsSync(srcAbs)) {
      counts.sourceIntegrityErrors++;
      warnings.push(`[SOURCE_MISSING] ${entry.id}: ${entry.sourcePath}`);
      actions.push({ id: entry.id, status: "source_missing", sourcePath: entry.sourcePath });
      continue;
    }

    const srcBytes = fs.readFileSync(srcAbs);
    const srcSha = computeSha256Buffer(srcBytes);
    if (srcSha !== entry.sha256 || srcBytes.byteLength !== entry.sizeBytes) {
      counts.sourceIntegrityErrors++;
      warnings.push(
        `[SOURCE_CHECKSUM_MISMATCH] ${entry.id}: manifest=${entry.sha256} (${entry.sizeBytes} B), disk=${srcSha} (${srcBytes.byteLength} B)`
      );
      actions.push({
        id: entry.id,
        status: "source_checksum_mismatch",
        expectedSha256: entry.sha256,
        actualSha256: srcSha,
      });
      continue;
    }

    // 3. Resolve safe destination path strictly inside Documents/iRacing/setups/<carId>/
    const relSegments = targetSubdir
      ? [entry.carId, targetSubdir, entry.targetFileName]
      : [entry.carId, entry.targetFileName];
    const relKey = relSegments.join("/");
    const destAbs = path.resolve(targetSetupsDir, ...relSegments);

    if (!destAbs.startsWith(targetSetupsDir + path.sep)) {
      counts.sourceIntegrityErrors++;
      warnings.push(`[PATH_GUARD_BLOCKED] ${entry.id}: ${destAbs}`);
      actions.push({ id: entry.id, status: "path_blocked", destPath: destAbs });
      continue;
    }

    // Case A: Destination does not exist -> clean install
    if (!fs.existsSync(destAbs)) {
      if (apply) {
        writeAtomicVerified(destAbs, entry.sha256, srcBytes);
        syncState.files[relKey] = {
          id: entry.id,
          sha256: entry.sha256,
          manifestVersion: manifest.manifestVersion,
          syncedAt: nowIso,
        };
        stateDirty = true;
      }
      counts.installedNew++;
      actions.push({
        id: entry.id,
        status: dryRun ? "would_install_new" : "installed_new",
        destPath: destAbs,
        sha256: entry.sha256,
      });
      continue;
    }

    // Destination exists -> inspect local file without modifying it
    const localStat = fs.lstatSync(destAbs);
    if (!localStat.isFile() || localStat.isSymbolicLink()) {
      counts.conflictsSkipped++;
      warnings.push(`[UNSAFE_DEST_TYPE] ${destAbs} is not a regular file; skipping.`);
      actions.push({ id: entry.id, status: "skipped_non_regular_file", destPath: destAbs });
      continue;
    }

    const localBytes = fs.readFileSync(destAbs);
    const localSha = computeSha256Buffer(localBytes);

    // Case B: Already identical SHA-256 -> zero-write skip
    if (localSha === entry.sha256) {
      if (apply && (!syncState.files[relKey] || syncState.files[relKey].sha256 !== entry.sha256)) {
        syncState.files[relKey] = {
          id: entry.id,
          sha256: entry.sha256,
          manifestVersion: manifest.manifestVersion,
          syncedAt: nowIso,
        };
        stateDirty = true;
      }
      counts.upToDate++;
      actions.push({
        id: entry.id,
        status: "up_to_date",
        destPath: destAbs,
        sha256: entry.sha256,
      });
      continue;
    }

    const recorded = syncState.files[relKey] || null;
    const isUnmodifiedPreviousSync = Boolean(recorded && recorded.sha256 && recorded.sha256 === localSha);

    // Case C: Local file matches the exact hash of our previous MMT sync -> safe version upgrade (still backed up!)
    if (isUnmodifiedPreviousSync) {
      let backupPath = null;
      if (apply) {
        backupPath = createVerifiedBackup(backupBaseDir, stamp, relKey, destAbs, localSha);
        writeAtomicVerified(destAbs, entry.sha256, srcBytes);
        syncState.files[relKey] = {
          id: entry.id,
          sha256: entry.sha256,
          previousSha256: localSha,
          manifestVersion: manifest.manifestVersion,
          syncedAt: nowIso,
        };
        stateDirty = true;
      }
      counts.updatedClean++;
      actions.push({
        id: entry.id,
        status: dryRun ? "would_update_clean" : "updated_clean",
        destPath: destAbs,
        previousSha256: localSha,
        newSha256: entry.sha256,
        backupPath,
      });
      continue;
    }

    // Case D: LOCAL EDIT DETECTED (untracked local file or driver modified setup in iRacing garage!)
    const localMtimeIso = localStat.mtime.toISOString();
    let decision = onConflict;
    if (promptConflict && apply) {
      decision = await promptConflict({
        entry,
        destPath: destAbs,
        localSha256: localSha,
        localMtime: localMtimeIso,
        incomingSha256: entry.sha256,
        manifestVersion: manifest.manifestVersion,
      });
      if (!CONFLICT_POLICIES.includes(decision)) {
        decision = "skip";
      }
    }

    if (decision === "keep-both") {
      const altName = buildSideBySideFilename(entry.targetFileName, manifest.manifestVersion);
      const altSegments = targetSubdir ? [entry.carId, targetSubdir, altName] : [entry.carId, altName];
      const altAbs = path.resolve(targetSetupsDir, ...altSegments);
      if (apply) {
        writeAtomicVerified(altAbs, entry.sha256, srcBytes);
      }
      counts.conflictsKeptBoth++;
      warnings.push(
        `[AVISO EDICIÓN LOCAL PRESERVADA] ${destAbs} (local sha256=${localSha.slice(0, 12)}…, mtime=${localMtimeIso}) NO se sobrescribió. Versión nueva guardada aparte en: ${altAbs}`
      );
      actions.push({
        id: entry.id,
        status: dryRun ? "would_keep_both" : "conflict_kept_both",
        destPath: destAbs,
        sideBySidePath: altAbs,
        localSha256: localSha,
        incomingSha256: entry.sha256,
      });
    } else if (decision === "backup-overwrite") {
      let backupPath = path.join(backupBaseDir, stamp, ...relKey.split("/"));
      if (apply) {
        backupPath = createVerifiedBackup(backupBaseDir, stamp, relKey, destAbs, localSha);
        writeAtomicVerified(destAbs, entry.sha256, srcBytes);
        syncState.files[relKey] = {
          id: entry.id,
          sha256: entry.sha256,
          previousSha256: localSha,
          manifestVersion: manifest.manifestVersion,
          syncedAt: nowIso,
        };
        stateDirty = true;
      }
      counts.conflictsBackedUpOverwritten++;
      warnings.push(
        `[AVISO SOBRESCRITURA CON BACKUP] Edición local detectada en ${destAbs} (sha256=${localSha.slice(0, 12)}…). Respaldada íntegra en ${backupPath} antes de actualizar.`
      );
      actions.push({
        id: entry.id,
        status: dryRun ? "would_backup_and_overwrite" : "conflict_backed_up_and_overwritten",
        destPath: destAbs,
        backupPath,
        localSha256: localSha,
        incomingSha256: entry.sha256,
      });
    } else {
      // Default: "skip" -> NEVER touch local edit!
      counts.conflictsSkipped++;
      warnings.push(
        `[AVISO EDICIÓN LOCAL PROTEGIDA] ${destAbs} tiene cambios locales (local sha256=${localSha.slice(0, 12)}…, mtime=${localMtimeIso} != manifest sha256=${entry.sha256.slice(0, 12)}…). Se omitió para no pisar tu setup. Usa --on-conflict keep-both o --interactive para resolver.`
      );
      actions.push({
        id: entry.id,
        status: "conflict_skipped_local_edit",
        destPath: destAbs,
        localSha256: localSha,
        localMtime: localMtimeIso,
        incomingSha256: entry.sha256,
      });
    }
  }

  if (apply && stateDirty) {
    syncState.updatedAt = nowIso;
    saveSyncStateAtomic(statePath, syncState);
  }

  const hasErrors = counts.sourceIntegrityErrors > 0;
  const hasUnresolvedConflicts = counts.conflictsSkipped > 0;

  return {
    ok: !hasErrors,
    dryRun,
    hasUnresolvedConflicts,
    manifestVersion: manifest.manifestVersion,
    manifestSha256: manifest.manifestSha256,
    targetSetupsDir,
    statePath,
    backupBaseDir,
    onConflict,
    summary: counts,
    warnings,
    actions,
  };
}

function parseCliArgs(argv) {
  const opts = {
    manifestPath: "setups-manifest.json",
    targetDir: null,
    carId: null,
    trackId: null,
    condition: null,
    subdir: "",
    apply: false,
    interactive: false,
    onConflict: "skip",
    strictConflicts: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") opts.apply = true;
    else if (a === "--dry-run") opts.apply = false;
    else if (a === "--interactive") opts.interactive = true;
    else if (a === "--strict-conflicts") opts.strictConflicts = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--force-with-backup") opts.onConflict = "backup-overwrite";
    else if (a === "--manifest" && argv[i + 1]) opts.manifestPath = argv[++i];
    else if (a === "--target-dir" && argv[i + 1]) opts.targetDir = argv[++i];
    else if (a === "--car" && argv[i + 1]) opts.carId = argv[++i];
    else if (a === "--track" && argv[i + 1]) opts.trackId = argv[++i];
    else if (a === "--condition" && argv[i + 1]) opts.condition = argv[++i];
    else if (a === "--subdir" && argv[i + 1]) opts.subdir = argv[++i];
    else if (a === "--on-conflict" && argv[i + 1]) opts.onConflict = argv[++i];
  }
  return opts;
}

async function createInteractivePrompter() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (conflict) => {
    console.warn(`\n⚠️  [CONFLICTO DE EDICIÓN LOCAL]`);
    console.warn(`   Archivo local : ${conflict.destPath}`);
    console.warn(`   Modificado    : ${conflict.localMtime}`);
    console.warn(`   SHA-256 local : ${conflict.localSha256}`);
    console.warn(`   SHA-256 nuevo : ${conflict.incomingSha256} (v${conflict.manifestVersion})`);
    const ans = (
      await rl.question("   Acción -> [s]altar (default) | [k]eep-both (guardar ambos) | [b]ackup+sobrescribir: ")
    )
      .trim()
      .toLowerCase();
    if (ans === "k" || ans === "keep-both") return "keep-both";
    if (ans === "b" || ans === "backup-overwrite") return "backup-overwrite";
    return "skip";
  };
  return { ask, close: () => rl.close() };
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  let prompter = null;
  if (opts.interactive && opts.apply && process.stdin.isTTY) {
    prompter = await createInteractivePrompter();
  }

  try {
    const result = await syncSetupsSafe({
      manifestPath: opts.manifestPath,
      targetDir: opts.targetDir,
      carId: opts.carId,
      trackId: opts.trackId,
      condition: opts.condition,
      subdir: opts.subdir,
      apply: opts.apply,
      onConflict: opts.onConflict,
      promptConflict: prompter ? prompter.ask : null,
    });

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      const modeLabel = result.dryRun ? "DRY-RUN (0 escrituras; añade --apply para sincronizar)" : "APPLY (sincronización activa)";
      console.log(`\n=== MMT Setups Safe Sync · ${modeLabel} ===`);
      if (!result.ok) {
        console.error(`✖ Error: ${result.error}`);
        if (result.reasons) console.error(`  Motivos: ${result.reasons.join(", ")}`);
        if (result.schemaErrors) console.error(`  Errores schema: ${result.schemaErrors.join(", ")}`);
        process.exit(1);
      }
      console.log(`Manifest        : v${result.manifestVersion} (sha256=${result.manifestSha256.slice(0, 16)}…)`);
      console.log(`Destino iRacing : ${result.targetSetupsDir}`);
      console.log(`Política confl. : ${result.onConflict}`);
      console.log(`Resumen         :`, JSON.stringify(result.summary));
      if (result.warnings.length > 0) {
        console.warn(`\n--- Avisos (${result.warnings.length}) ---`);
        for (const w of result.warnings) {
          console.warn(`⚠️  ${w}`);
        }
      }
    }

    if (!result.ok) process.exit(1);
    if (opts.strictConflicts && result.hasUnresolvedConflicts) process.exit(2);
  } finally {
    if (prompter) prompter.close();
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  runCli();
}
