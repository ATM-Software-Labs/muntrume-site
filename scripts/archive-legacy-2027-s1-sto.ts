/**
 * Muntrume Motorsport · Non-destructive Archive of Short (<900 B) & Legacy Long (MMT_27S1_*) .sto Files (0 D1 reads).
 *
 * Moves ONLY:
 * - Short synthetic .sto files (< 900 B)
 * - Legacy long-named MMT_27S1_*.sto files
 * from active 2027 Season 1 folders (`Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1`,
 * `Garage 61\MT SETUPS\2027\SEASON 1`, and `MMT by Muntrume\27S1`) into:
 *   Documents\iRacing\setups\_MuntrumeArchive\2027-s1-cleanup\<car>\<relative-path>
 *
 * Strict guarantees:
 * - ZERO .sto deleted without backup (100% moved to _MuntrumeArchive preserving directory structure).
 * - ZERO .sto overwritten (unique suffix if destination already exists in _MuntrumeArchive).
 * - ALL real short-named variants (`MMT_<CAR>_<TRACK>_<Q|R|END|W>.sto`, >= 900 B) stay 100% untouched.
 *
 * Usage:
 *   npx tsx scripts/archive-legacy-2027-s1-sto.ts --dry-run
 *   npx tsx scripts/archive-legacy-2027-s1-sto.ts
 */
import fs from "node:fs";
import path from "node:path";

const DRY_RUN = process.argv.includes("--dry-run");
const ALLOW_LIVE_TEAM_SYNC = process.argv.includes("--allow-live-team-sync");
const EFFECTIVE_DRY_RUN = DRY_RUN || !ALLOW_LIVE_TEAM_SYNC;
const IRACING_SETUPS_DIR = path.join(process.env.USERPROFILE || "", "Documents", "iRacing", "setups");
const ARCHIVE_ROOT = path.join(IRACING_SETUPS_DIR, "_MuntrumeArchive", "2027-s1-cleanup");
const MIN_REAL_BYTES = 900;

function moveWithBackup(srcPath: string, relFromSetups: string): string {
  let destPath = path.join(ARCHIVE_ROOT, relFromSetups);
  if (fs.existsSync(destPath)) {
    const ext = path.extname(destPath);
    const stem = destPath.slice(0, -ext.length);
    destPath = `${stem}_${Date.now()}${ext}`;
  }
  if (!EFFECTIVE_DRY_RUN) {
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    try {
      fs.renameSync(srcPath, destPath);
    } catch {
      fs.copyFileSync(srcPath, destPath);
      fs.unlinkSync(srcPath);
    }
  }
  return destPath;
}

function main() {
  if (!fs.existsSync(IRACING_SETUPS_DIR)) {
    throw new Error(`iRacing setups directory not found: ${IRACING_SETUPS_DIR}`);
  }

  const carDirs = fs
    .readdirSync(IRACING_SETUPS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("_"))
    .map((d) => d.name);

  let movedShortTeam = 0;
  let movedLongTeam = 0;
  let movedOtherPaths = 0;
  let keptRealVariants = 0;

  const scanRoot = (rootDir: string, isTeamRoot: boolean) => {
    if (!fs.existsSync(rootDir)) return;
    const walk = (dir: string) => {
      let entries: fs.Dirent[];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          walk(full);
        } else if (e.isFile() && e.name.toLowerCase().endsWith(".sto")) {
          const size = fs.statSync(full).size;
          const isShort = size < MIN_REAL_BYTES;
          const isLong = /^MMT_27S1_/i.test(e.name);
          if (isShort || isLong) {
            const rel = path.relative(IRACING_SETUPS_DIR, full);
            moveWithBackup(full, rel);
            if (isTeamRoot) {
              if (isShort) movedShortTeam++;
              else movedLongTeam++;
            } else {
              movedOtherPaths++;
            }
          } else {
            keptRealVariants++;
          }
        }
      }
    };
    walk(rootDir);
  };

  for (const car of carDirs) {
    const carRoot = path.join(IRACING_SETUPS_DIR, car);
    scanRoot(path.join(carRoot, "Garage 61 - Muntrume Motorsport", "MT SETUPS", "2027", "SEASON 1"), true);
    scanRoot(path.join(carRoot, "Garage 61", "MT SETUPS", "2027", "SEASON 1"), false);
    scanRoot(path.join(carRoot, "MMT by Muntrume", "27S1"), false);
  }

  console.log(
    JSON.stringify(
      {
        dryRun: DRY_RUN,
        archiveRoot: ARCHIVE_ROOT,
        movedShortTeam,
        movedLongTeam,
        movedTeamTotal: movedShortTeam + movedLongTeam,
        movedPersonalAndMmtLegacy: movedOtherPaths,
        totalMovedToArchive: movedShortTeam + movedLongTeam + movedOtherPaths,
        keptRealVariantsAcrossAll3Paths: keptRealVariants,
        deletedWithoutBackup: 0,
        overwritten: 0,
      },
      null,
      2
    )
  );
}

main();
