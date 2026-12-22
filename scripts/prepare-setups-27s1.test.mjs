import assert from "node:assert/strict";
import test from "node:test";
import {
  MMT_SIGNATURE,
  VAULT_ARCHIVE_NAME,
  buildGarage61PublishPackage,
  buildShortName,
  formatCsv,
  normalizeSession,
  normalizeToken,
  parseSetupFilename,
  sanitizeRelativePath,
  validateShortName,
} from "./prepare-setups-27s1.mjs";

test("normalizeToken strips non-alphanumeric chars and truncates", () => {
  assert.equal(normalizeToken("porsche-992 gt3r", 12), "PORSCHE992GT");
  assert.equal(normalizeToken("spa_francorchamps", 8), "SPAFRANC");
});

test("normalizeSession maps common aliases", () => {
  assert.equal(normalizeSession("quali"), "Q");
  assert.equal(normalizeSession("RACE"), "R");
  assert.equal(normalizeSession("Practice"), "P");
  assert.equal(normalizeSession("warmup"), "W");
  assert.equal(normalizeSession("unknown"), "R");
});

test("validateShortName accepts valid MMT short names", () => {
  const base = validateShortName("MMT_P992_MONZA_R.sto");
  assert.equal(base.valid, true);
  assert.equal(base.parsed.signature, MMT_SIGNATURE);
  assert.equal(base.parsed.car, "P992");
  assert.equal(base.parsed.track, "MONZA");
  assert.equal(base.parsed.session, "R");
  assert.equal(base.parsed.variant, "BASE");

  const safeWet = validateShortName("MMT_BMWGT3_SPA_Q_SAFE_W.sto");
  assert.equal(safeWet.valid, true);
  assert.equal(safeWet.parsed.safe, true);
  assert.equal(safeWet.parsed.wet, true);
  assert.equal(safeWet.parsed.variant, "SAFE_W");
});

test("validateShortName rejects invalid names", () => {
  assert.equal(validateShortName("random_setup.sto").valid, false);
  assert.equal(validateShortName("MMT_A_MONZA_R.sto").valid, false);
  assert.equal(validateShortName("MMT_P992_MONZA_X.sto").valid, false);
  assert.equal(validateShortName("MMT_P992_MONZA_R.txt").valid, false);
});

test("buildShortName formats canonical filename", () => {
  assert.equal(
    buildShortName({ car: "p992", track: "monza", session: "qualifying", safe: true, wet: true }),
    "MMT_P992_MONZA_Q_SAFE_W.sto"
  );
  assert.throws(() => buildShortName({ car: "x", track: "monza" }));
});

test("parseSetupFilename handles already normalized and legacy filenames", () => {
  const norm = parseSetupFilename("MMT_FE296_IMOLA_R_SAFE.sto", "27S1/W03");
  assert.equal(norm.alreadyNormalized, true);
  assert.equal(norm.week, "W03");
  assert.equal(norm.variant, "SAFE");

  const legacy = parseSetupFilename("porsche_spa_quali_wet_w05.sto", "");
  assert.equal(legacy.alreadyNormalized, false);
  assert.equal(legacy.week, "W05");
  assert.equal(legacy.session, "Q");
  assert.equal(legacy.wet, true);
  assert.equal(legacy.normalizedName, "MMT_PORSCHE_SPA_Q_W.sto");
});

test("formatCsv outputs expected header and row", () => {
  const csv = formatCsv([
    {
      car: "P992",
      track: "MONZA",
      week: "W01",
      session: "R",
      variant: "BASE",
      sha256: "abc123",
      signature: MMT_SIGNATURE,
      originalPath: "GT3/old.sto",
      normalizedName: "MMT_P992_MONZA_R.sto",
      targetPath: "27S1/GT3/MMT_P992_MONZA_R.sto",
      valid: true,
    },
  ]);
  const lines = csv.trim().split("\n");
  assert.equal(lines.length, 2);
  assert.equal(
    lines[0],
    "car,track,week,session,variant,sha256,signature,original_path,normalized_name,target_path,valid"
  );
  assert.match(lines[1], /^P992,MONZA,W01,R,BASE,abc123,MMT \| Muntrume Motorsport,/);
});

test("parseSetupFilename and sanitizeRelativePath strip HYMO third-party markers", () => {
  const cleaned = sanitizeRelativePath("HYMO/27S1/W02_HYMO_Setups");
  assert.doesNotMatch(cleaned, /HYMO/i);
  assert.equal(cleaned, "27S1/W02_Setups");

  const parsed = parseSetupFilename("HYMO_fe296_imola_race_safe.sto", "HYMO/27S1/W02");
  assert.equal(parsed.normalizedName, "MMT_FE296_IMOLA_R_SAFE.sto");
  assert.equal(parsed.signature, MMT_SIGNATURE);
  assert.doesNotMatch(parsed.normalizedName, /HYMO/i);
});

test("buildGarage61PublishPackage deduplicates sha256, skips corrupt entries, and uses MMT_Vault_Archive", () => {
  const pkg = buildGarage61PublishPackage([
    { car: "FE296", track: "IMOLA", week: "W01", session: "R", variant: "BASE", sha256: "h1", valid: true, normalizedName: "MMT_FE296_IMOLA_R.sto" },
    { car: "FE296", track: "IMOLA", week: "W01", session: "R", variant: "BASE", sha256: "h1", valid: true, normalizedName: "MMT_FE296_IMOLA_R.sto" },
    { car: "FE296", track: "SPA", week: "W02", session: "Q", variant: "BASE", sha256: "", valid: false, normalizedName: "bad.sto" },
    { car: "P992", track: "MONZA", week: "W01", session: "R", variant: "SAFE", sha256: "h2", valid: true, normalizedName: "MMT_P992_MONZA_R_SAFE.sto" },
  ]);
  assert.equal(pkg.vaultArchive, VAULT_ARCHIVE_NAME);
  assert.equal(pkg.signature, MMT_SIGNATURE);
  assert.deepEqual(pkg.teamMembers, ["#16", "#1", "#22"]);
  assert.equal(pkg.stats.published, 2);
  assert.equal(pkg.stats.duplicatesSkipped, 1);
  assert.equal(pkg.stats.corruptSkipped, 1);
  assert.equal(pkg.batches.length, 2);
  assert.doesNotMatch(JSON.stringify(pkg), /[A-Za-z]:\\Users\\/);
});
