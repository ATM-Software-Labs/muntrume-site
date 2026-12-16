/**
 * Muntrume Motorsport · Signed Chevy Corvette Z06 GT3.R Monza Pack (Local + Garage 61 Sync Verifier).
 *
 * - Stages the 8 validated native iRacing v3 Monza .sto setups in the project repo
 *   (`public/setups/2027-s1/chevrolet-corvette-z06-gt3-r/monza/`) for immediate offline access
 *   without overwriting any existing .sto file unless `--force` is passed.
 * - Generates `monza-pack.json` with Muntrume Motorsport attribution, SHA-256 checksums,
 *   native v3 binary verification, and Garage 61 team pack target metadata.
 * - Verifies parity across:
 *     1. Repo local pack (`public/setups/2027-s1/chevrolet-corvette-z06-gt3-r/monza/`)
 *     2. iRacing local (`Documents\iRacing\setups\chevyvettez06rgt3\MMT by Muntrume\27S1\WEEK 01\Autodromo Nazionale Monza\`)
 *     3. Garage 61 Team folder (`Documents\iRacing\setups\chevyvettez06rgt3\Garage 61 - Muntrume Motorsport\MT SETUPS\2027\SEASON 1\WEEK 01\Autodromo Nazionale Monza\`)
 * - 0 D1 reads, 0 secrets, 0 logos modified, 0 .sto deleted.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const USERPROFILE = process.env.USERPROFILE || "";
const FORCE = process.argv.includes("--force");

const CHEVY_ROOT = path.join(USERPROFILE, "Documents", "iRacing", "setups", "chevyvettez06rgt3");
const MMT_MONZA_DIR = path.join(CHEVY_ROOT, "MMT by Muntrume", "27S1", "WEEK 01", "Autodromo Nazionale Monza");
const G61_TEAM_MONZA_DIR = path.join(
  CHEVY_ROOT,
  "Garage 61 - Muntrume Motorsport",
  "MT SETUPS",
  "2027",
  "SEASON 1",
  "WEEK 01",
  "Autodromo Nazionale Monza",
);
const REPO_MONZA_DIR = path.join(ROOT, "public", "setups", "2027-s1", "chevrolet-corvette-z06-gt3-r", "monza");
const MANIFEST_PATH = path.join(REPO_MONZA_DIR, "monza-pack.json");

const SIGNATURE = "muntru.me - Muntrume Motorsport | Setup by Alberto Trujillo";

const PACK_FILES = [
  { code: "R", fileName: "MMT_Z06_MNZ_R.sto", label: "Carrera Seco (Sprint)" },
  { code: "R_SAFE", fileName: "MMT_Z06_MNZ_R_SAFE.sto", label: "Carrera Seco Seguro" },
  { code: "Q", fileName: "MMT_Z06_MNZ_Q.sto", label: "Clasificación Seco" },
  { code: "END", fileName: "MMT_Z06_MNZ_END.sto", label: "Resistencia Seco" },
  { code: "END_SAFE", fileName: "MMT_Z06_MNZ_END_SAFE.sto", label: "Resistencia Seco Seguro" },
  { code: "R_WET", fileName: "MMT_Z06_MNZ_R_WET.sto", label: "Carrera Lluvia" },
  { code: "R_WET_SAFE", fileName: "MMT_Z06_MNZ_R_WET_SAFE.sto", label: "Carrera Lluvia Seguro" },
  { code: "Q_WET", fileName: "MMT_Z06_MNZ_Q_WET.sto", label: "Clasificación Lluvia" },
] as const;

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function inspectNativeSto(buf: Buffer) {
  if (buf.length < 1500) throw new Error(`File too small (${buf.length} B)`);
  if (buf.subarray(0, 7).toString("ascii") === "IRSETUP") throw new Error("Synthetic IRSETUP file rejected");
  const version = buf.readUInt32LE(0);
  const binLen = buf.readUInt32LE(8);
  const noteLen = buf.readUInt32LE(12);
  if (version !== 3 || binLen < 1200 || binLen > buf.length) {
    throw new Error(`Invalid native v3 header (v=${version}, binLen=${binLen})`);
  }
  const notesOff = Math.max(0, buf.length - noteLen);
  const notesUtf16 = noteLen > 2 ? buf.subarray(notesOff).toString("utf16le").replace(/\0/g, "").trim() : "";
  const notesAscii = noteLen > 2 ? buf.subarray(notesOff).toString("utf8").replace(/\0/g, "").trim() : "";
  const combined = `${notesUtf16} ${notesAscii}`.toLowerCase();
  if (!combined.includes("muntru.me") && /(grid-and-go|vrs|coachdave|craigs|majors|apex|p1doks|https?:\/\/)/i.test(combined)) {
    throw new Error("Third-party credit detected in setup notes");
  }
  return { version, binLen, noteLen, hasEmbeddedSignature: combined.includes("muntru.me") };
}

function main() {
  fs.mkdirSync(REPO_MONZA_DIR, { recursive: true });
  const entries = [];
  let copiedToRepo = 0;
  let copiedToG61 = 0;

  for (const item of PACK_FILES) {
    const mmtPath = path.join(MMT_MONZA_DIR, item.fileName);
    const g61Path = path.join(G61_TEAM_MONZA_DIR, item.fileName);
    const repoPath = path.join(REPO_MONZA_DIR, item.fileName);

    const sourcePath = fs.existsSync(mmtPath) ? mmtPath : fs.existsSync(g61Path) ? g61Path : repoPath;
    if (!fs.existsSync(sourcePath)) {
      throw new Error(`Missing signed Monza setup: ${item.fileName}`);
    }
    const buf = fs.readFileSync(sourcePath);
    const meta = inspectNativeSto(buf);
    const hash = sha256(buf);

    // Stage in repo local pack (never overwrite existing .sto unless --force)
    if (!fs.existsSync(repoPath) || FORCE) {
      fs.writeFileSync(repoPath, buf);
      copiedToRepo += 1;
    }

    // Ensure present in Garage 61 Muntrume Motorsport team sync folder (never overwrite unless --force)
    if (fs.existsSync(CHEVY_ROOT)) {
      fs.mkdirSync(G61_TEAM_MONZA_DIR, { recursive: true });
      if (!fs.existsSync(g61Path) || FORCE) {
        fs.writeFileSync(g61Path, buf);
        copiedToG61 += 1;
      }
    }

    const repoHash = fs.existsSync(repoPath) ? sha256(fs.readFileSync(repoPath)) : null;
    const g61Hash = fs.existsSync(g61Path) ? sha256(fs.readFileSync(g61Path)) : null;

    entries.push({
      code: item.code,
      fileName: item.fileName,
      label: item.label,
      bytes: buf.length,
      v3BinLen: meta.binLen,
      embeddedSignature: meta.hasEmbeddedSignature,
      sha256: hash,
      localRepoPath: `public/setups/2027-s1/chevrolet-corvette-z06-gt3-r/monza/${item.fileName}`,
      syncedToG61TeamFolder: g61Hash === hash,
      repoParityOk: repoHash === hash,
    });
  }

  const manifest = {
    ok: true,
    d1Reads: 0,
    team: "Muntrume Motorsport",
    signature: SIGNATURE,
    season: "2027 Season 1",
    week: "WEEK 01",
    car: "Chevrolet Corvette Z06 GT3.R",
    carFolder: "chevyvettez06rgt3",
    track: "Autodromo Nazionale Monza",
    garage61TeamPack: "Garage 61 - Muntrume Motorsport/MT SETUPS/2027/SEASON 1/WEEK 01/Autodromo Nazionale Monza",
    updatedAt: new Date().toISOString(),
    count: entries.length,
    setups: entries,
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(
    JSON.stringify(
      {
        ok: true,
        d1Reads: 0,
        copiedToRepo,
        copiedToG61,
        manifest: path.relative(ROOT, MANIFEST_PATH),
        allRepoParityOk: entries.every((e) => e.repoParityOk),
        allG61TeamFolderSynced: entries.every((e) => e.syncedToG61TeamFolder),
        count: entries.length,
      },
      null,
      2,
    ),
  );
}

main();
