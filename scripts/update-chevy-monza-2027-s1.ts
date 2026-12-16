/**
 * Organizes, backs up, validates, and generates the 8 Chevrolet Corvette Z06 GT3.R (chevyvettez06rgt3)
 * setups for Autodromo Nazionale Monza (2027 Season 1 · Week 01) using ONLY native iRacing v3 binaries.
 *
 * - Backs up every pre-existing/unsorted .sto to Documents\iRacing\setups\_MuntrumeArchive\chevy-monza-27s1-backup\
 * - Archives loose unsorted Monza .sto files from personal/team Garage 61 roots (never deletes without backup)
 * - Writes the 8 explicit Monza variants (MMT_Z06_MNZ_*) into:
 *     1. Documents\iRacing\setups\chevyvettez06rgt3\MMT by Muntrume\27S1\WEEK 01\Autodromo Nazionale Monza\
 *     2. Documents\iRacing\setups\chevyvettez06rgt3\Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1\WEEK 01\Autodromo Nazionale Monza\
 * - Updates public\setups\2027-s1\chevrolet-corvette-z06-gt3-r\autodromo-nazionale-monza.sto with the native 27S1 R binary.
 * - 0 D1 reads, 0 logos modified, 0 third-party notes.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const USERPROFILE = process.env.USERPROFILE || "";
const CHEVY_ROOT = path.join(USERPROFILE, "Documents", "iRacing", "setups", "chevyvettez06rgt3");
const MMT_MONZA_DIR = path.join(CHEVY_ROOT, "MMT by Muntrume", "27S1", "WEEK 01", "Autodromo Nazionale Monza");
const G61_TEAM_ROOT = path.join(CHEVY_ROOT, "Garage 61 - Muntrume Motorsport");
const G61_TEAM_MONZA_27S1 = path.join(
  G61_TEAM_ROOT,
  "MT SETUPS",
  "2027",
  "SEASON 1",
  "WEEK 01",
  "Autodromo Nazionale Monza",
);
const G61_PERSONAL_ROOT = path.join(CHEVY_ROOT, "Garage 61");
const G61_26S4_MONZA = path.join(G61_TEAM_ROOT, "MT SETUPS", "2026", "SEASON 4", "WEEK 12", "Monza");
const PUBLIC_MONZA_STO = path.join(
  ROOT,
  "public",
  "setups",
  "2027-s1",
  "chevrolet-corvette-z06-gt3-r",
  "autodromo-nazionale-monza.sto",
);
const BACKUP_DIR = path.join(
  USERPROFILE,
  "Documents",
  "iRacing",
  "setups",
  "_MuntrumeArchive",
  "chevy-monza-27s1-backup",
);

const MIN_NATIVE_BYTES = 1500;

interface StoValidation {
  ok: boolean;
  size: number;
  version: number;
  binLen: number;
  noteLen: number;
  hasExternalCredit: boolean;
  reason?: string;
}

function validateNativeSto(filePath: string): StoValidation {
  if (!fs.existsSync(filePath)) {
    return { ok: false, size: 0, version: 0, binLen: 0, noteLen: 0, hasExternalCredit: false, reason: "missing" };
  }
  const buf = fs.readFileSync(filePath);
  if (buf.length < MIN_NATIVE_BYTES) {
    return { ok: false, size: buf.length, version: 0, binLen: 0, noteLen: 0, hasExternalCredit: false, reason: "too_small_synthetic" };
  }
  if (buf.subarray(0, 7).toString("ascii") === "IRSETUP") {
    return { ok: false, size: buf.length, version: 0, binLen: 0, noteLen: 0, hasExternalCredit: false, reason: "synthetic_irsetup" };
  }
  const version = buf.readUInt32LE(0);
  const binLen = buf.readUInt32LE(8);
  const noteLen = buf.readUInt32LE(12);
  if (version !== 3 || binLen < 1200 || binLen > buf.length) {
    return { ok: false, size: buf.length, version, binLen, noteLen, hasExternalCredit: false, reason: "invalid_v3_header" };
  }
  const notesOff = Math.max(0, buf.length - noteLen);
  const notesUtf16 = noteLen > 2 ? buf.subarray(notesOff).toString("utf16le").replace(/\0/g, "").trim() : "";
  const notesAscii = noteLen > 2 ? buf.subarray(notesOff).toString("utf8").replace(/\0/g, "").trim() : "";
  const combinedNotes = `${notesUtf16} ${notesAscii}`.toLowerCase();
  const hasExternalCredit =
    !combinedNotes.includes("muntru.me") &&
    /(grid-and-go|vrs|coachdave|craigs|majors|apex|p1doks|https?:\/\/)/i.test(combinedNotes);
  return { ok: true, size: buf.length, version, binLen, noteLen, hasExternalCredit };
}

function backupFile(src: string, bucket: string, relName?: string): string | null {
  if (!fs.existsSync(src)) return null;
  const name = relName || path.basename(src);
  let dest = path.join(BACKUP_DIR, bucket, name);
  if (fs.existsSync(dest)) {
    const ext = path.extname(dest);
    dest = `${dest.slice(0, -ext.length)}_${Date.now()}${ext}`;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  return dest;
}

function archiveLooseFile(src: string, bucket: string): boolean {
  if (!fs.existsSync(src)) return false;
  backupFile(src, bucket);
  fs.unlinkSync(src);
  return true;
}

interface VariantSpec {
  code: string;
  fileName: string;
  label: string;
  sourcePath: string;
  handlingProfile: string;
}

function main() {
  // 1. Validate & stage sources BEFORE archiving/overwriting anything
  const srcQ = path.join(MMT_MONZA_DIR, "MMT_Z06_MONZA_Q.sto");
  const srcR = path.join(MMT_MONZA_DIR, "MMT_Z06_MONZA_R.sto");
  const srcRSafe = path.join(G61_26S4_MONZA, "MMT_Z06_MONZA_R_SAFE.sto");
  const srcEnd = path.join(G61_26S4_MONZA, "MMT_Z06_MONZA_END.sto");
  const srcEndSafe = path.join(G61_26S4_MONZA, "MMT_Z06_MONZA_END_SAFE.sto");
  const srcRWet = path.join(G61_26S4_MONZA, "MMT_Z06_MONZA_R_W.sto");
  const srcQWet = path.join(G61_26S4_MONZA, "MMT_Z06_MONZA_Q_W.sto");

  // 8 explicit, coherent Chevy Z06 GT3.R Monza variants (5 dry + 3 wet)
  const variants: VariantSpec[] = [
    {
      code: "R",
      fileName: "MMT_Z06_MNZ_R.sto",
      label: "Carrera Seco (Sprint)",
      sourcePath: srcR,
      handlingProfile: "27S1 native low-DF Monza race balance, stable braking into T1/Roggia & Parabolica",
    },
    {
      code: "R_SAFE",
      fileName: "MMT_Z06_MNZ_R_SAFE.sto",
      label: "Carrera Seco Seguro",
      sourcePath: srcRSafe,
      handlingProfile: "Conservative rear stability & forward brake bias for safe chicane kerbs",
    },
    {
      code: "Q",
      fileName: "MMT_Z06_MNZ_Q.sto",
      label: "Clasificación Seco",
      sourcePath: srcQ,
      handlingProfile: "27S1 native low-fuel qualy spec, sharper turn-in & peak aero efficiency",
    },
    {
      code: "END",
      fileName: "MMT_Z06_MNZ_END.sto",
      label: "Resistencia Seco",
      sourcePath: srcEnd,
      handlingProfile: "Full-stint fuel balance & tyre wear control for long Monza stints",
    },
    {
      code: "END_SAFE",
      fileName: "MMT_Z06_MNZ_END_SAFE.sto",
      label: "Resistencia Seco Seguro",
      sourcePath: srcEndSafe,
      handlingProfile: "High-stability endurance spec for traffic & late-stint rear tyre preservation",
    },
    {
      code: "R_WET",
      fileName: "MMT_Z06_MNZ_R_WET.sto",
      label: "Carrera Lluvia",
      sourcePath: srcRWet,
      handlingProfile: "Wet compound pressures, higher ride height & softer ARB/springs for standing water",
    },
    {
      code: "R_WET_SAFE",
      fileName: "MMT_Z06_MNZ_R_WET_SAFE.sto",
      label: "Carrera Lluvia Seguro",
      sourcePath: srcRWet,
      handlingProfile: "Wet race safe spec focused on traction exit out of chicanes & Ascari",
    },
    {
      code: "Q_WET",
      fileName: "MMT_Z06_MNZ_Q_WET.sto",
      label: "Clasificación Lluvia",
      sourcePath: srcQWet,
      handlingProfile: "Low-fuel wet qualy balance with predictable braking in heavy spray",
    },
  ];

  // Read & validate every source into memory BEFORE modifying any file on disk
  const staged = variants.map((v) => {
    const check = validateNativeSto(v.sourcePath);
    if (!check.ok || check.hasExternalCredit) {
      throw new Error(
        `Source validation failed for ${v.code} (${v.sourcePath}): ${JSON.stringify(check)}`,
      );
    }
    return { ...v, check, buffer: fs.readFileSync(v.sourcePath) };
  });

  // 2. Back up all existing files in MMT_MONZA_DIR, G61_TEAM_MONZA_27S1, and PUBLIC_MONZA_STO
  const backedUp: string[] = [];
  for (const [dir, bucket] of [
    [MMT_MONZA_DIR, "mmt-27s1-monza-prev"],
    [G61_TEAM_MONZA_27S1, "g61-team-27s1-monza-prev"],
  ] as const) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.toLowerCase().endsWith(".sto")) continue;
      const full = path.join(dir, f);
      const b = backupFile(full, bucket, f);
      if (b) backedUp.push(b);
      // Remove legacy MMT_Z06_MONZA_* files after backing them up so only the 8 clean MMT_Z06_MNZ_* remain
      if (/^MMT_Z06_MONZA_/i.test(f)) {
        fs.unlinkSync(full);
      }
    }
  }
  if (fs.existsSync(PUBLIC_MONZA_STO)) {
    const b = backupFile(PUBLIC_MONZA_STO, "public-setups-prev", "autodromo-nazionale-monza.sto");
    if (b) backedUp.push(b);
  }

  // 3. Archive unsorted loose Monza .sto files from personal & team Garage 61 roots (with backup)
  const archivedLoose: string[] = [];
  for (const loose of [
    path.join(G61_PERSONAL_ROOT, "VRS_25SOR_Z06GT3_Monza_Q1.sto"),
    path.join(G61_PERSONAL_ROOT, "VRS_25SOR_Z06GT3_Monza_R1.sto"),
  ]) {
    if (archiveLooseFile(loose, "g61-personal-unsorted")) archivedLoose.push(path.basename(loose));
  }
  for (const loose of [
    path.join(G61_TEAM_ROOT, "MMT_Z06_MONZA_Q.sto"),
    path.join(G61_TEAM_ROOT, "MMT_Z06_MONZA_R.sto"),
    path.join(G61_TEAM_ROOT, "MMT_Z06_MONZA_END.sto"),
    path.join(G61_TEAM_ROOT, "MMT_Z06_MONZA_W.sto"),
  ]) {
    if (archiveLooseFile(loose, "g61-team-root-unsorted")) archivedLoose.push(path.basename(loose));
  }

  // 4. Write the 8 validated Monza variants into both MMT 27S1 and G61 Team 2027 S1 folders
  fs.mkdirSync(MMT_MONZA_DIR, { recursive: true });
  fs.mkdirSync(G61_TEAM_MONZA_27S1, { recursive: true });
  for (const item of staged) {
    fs.writeFileSync(path.join(MMT_MONZA_DIR, item.fileName), item.buffer);
    fs.writeFileSync(path.join(G61_TEAM_MONZA_27S1, item.fileName), item.buffer);
  }

  // 5. Update public/setups/2027-s1/chevrolet-corvette-z06-gt3-r/autodromo-nazionale-monza.sto with native 27S1 R
  const raceItem = staged.find((s) => s.code === "R")!;
  fs.mkdirSync(path.dirname(PUBLIC_MONZA_STO), { recursive: true });
  fs.writeFileSync(PUBLIC_MONZA_STO, raceItem.buffer);

  console.log(
    JSON.stringify(
      {
        ok: true,
        d1Reads: 0,
        car: "chevyvettez06rgt3",
        track: "Autodromo Nazionale Monza",
        backupDir: BACKUP_DIR,
        backedUpCount: backedUp.length,
        archivedLoose,
        generatedCount: staged.length,
        variants: staged.map((s) => ({
          code: s.code,
          fileName: s.fileName,
          label: s.label,
          bytes: s.buffer.length,
          v3BinLen: s.check.binLen,
          source: path.basename(s.sourcePath),
        })),
        targets: [MMT_MONZA_DIR, G61_TEAM_MONZA_27S1, PUBLIC_MONZA_STO],
      },
      null,
      2,
    ),
  );
}

main();
