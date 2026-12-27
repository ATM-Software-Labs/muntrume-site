import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildSetupsManifest,
  computeSha256Buffer,
  parseStoVariantMeta,
  validateManifestSchema,
  validateSetupCompatibility,
  verifyManifestOnDisk,
} from "./setups-manifest.mjs";
import { syncSetupsSafe } from "./sync-setups-safe.mjs";

function makeTempFixture() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mmt-setups-test-"));
  const repoDir = path.join(tmpRoot, "repo");
  const iracingDocsDir = path.join(tmpRoot, "Documents", "iRacing");
  const iracingSetupsDir = path.join(iracingDocsDir, "setups");

  const ferrariDir = path.join(repoDir, "public", "setups", "2027-s1", "ferrari-296-gt3");
  const porscheDir = path.join(repoDir, "public", "setups", "2027-s1", "porsche-911-gt3-r-992");
  fs.mkdirSync(ferrariDir, { recursive: true });
  fs.mkdirSync(porscheDir, { recursive: true });
  fs.mkdirSync(iracingSetupsDir, { recursive: true });

  // Fixture buffers inside isolated OS temp dir (never touches real repo .sto files)
  const spaDryBytes = Buffer.from("IRSETUP\0FERRARI296_SPA_DRY_V1", "utf8");
  const spaWetBytes = Buffer.from("IRSETUP\0FERRARI296_SPA_WET_V1", "utf8");
  const spaMixBytes = Buffer.from("IRSETUP\0FERRARI296_SPA_MIX_V1", "utf8");
  const monzaPorBytes = Buffer.from("IRSETUP\0PORSCHE992R_MONZA_DRY_V1", "utf8");

  fs.writeFileSync(path.join(ferrariDir, "circuit-de-spa-francorchamps.sto"), spaDryBytes);
  fs.writeFileSync(path.join(ferrariDir, "circuit-de-spa-francorchamps_R_W.sto"), spaWetBytes);
  fs.writeFileSync(path.join(ferrariDir, "circuit-de-spa-francorchamps_MIX.sto"), spaMixBytes);
  fs.writeFileSync(path.join(porscheDir, "autodromo-nazionale-monza_Q_SAFE.sto"), monzaPorBytes);

  return {
    tmpRoot,
    repoDir,
    iracingDocsDir,
    iracingSetupsDir,
    spaDryBytes,
    spaWetBytes,
    spaMixBytes,
    monzaPorBytes,
    cleanup() {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    },
  };
}

describe("setups-manifest & sync-setups-safe", () => {
  it("parses dry, wet, mixed, session, and safe variants accurately", () => {
    const dry = parseStoVariantMeta("circuit-de-spa-francorchamps.sto");
    assert.equal(dry.trackId, "circuit-de-spa-francorchamps");
    assert.equal(dry.condition, "dry");
    assert.equal(dry.session, "race");
    assert.equal(dry.safe, false);

    const wet = parseStoVariantMeta("circuit-de-spa-francorchamps_END_W_SAFE.sto");
    assert.equal(wet.trackId, "circuit-de-spa-francorchamps");
    assert.equal(wet.condition, "wet");
    assert.equal(wet.session, "endurance");
    assert.equal(wet.safe, true);
    assert.deepEqual(wet.compatibleConditions, ["wet", "mixed"]);

    const mix = parseStoVariantMeta("watkins-glen-international_MIX.sto");
    assert.equal(mix.trackId, "watkins-glen-international");
    assert.equal(mix.condition, "mixed");
    assert.deepEqual(mix.compatibleConditions, ["mixed", "wet", "dry"]);

    const mmtShort = parseStoVariantMeta("MMT_F296_SPA_Q_SAFE_W.sto");
    assert.equal(mmtShort.trackId, "circuit-de-spa-francorchamps");
    assert.equal(mmtShort.condition, "wet");
    assert.equal(mmtShort.session, "qualy");
    assert.equal(mmtShort.safe, true);
  });

  it("builds a valid versioned setups-manifest.json with SHA-256 and enforces carId/trackId/condition compatibility", () => {
    const fx = makeTempFixture();
    try {
      const manifest = buildSetupsManifest({
        rootDir: fx.repoDir,
        manifestVersion: "2027.1.0",
        generatedAt: "2026-12-26T22:00:00.000Z",
      });

      const schema = validateManifestSchema(manifest);
      assert.equal(schema.valid, true, JSON.stringify(schema.errors));
      assert.equal(manifest.entries.length, 4);

      const disk = verifyManifestOnDisk(manifest, { rootDir: fx.repoDir });
      assert.equal(disk.ok, true);

      // Exact compatibility: ferrari296gt3 + Spa + dry
      const okDry = validateSetupCompatibility(manifest, {
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
      });
      assert.equal(okDry.compatible, true);
      // Both pure dry and mixed are compatible with dry
      assert.equal(okDry.matches.length, 2);

      // Incompatible condition: Porsche Monza only has dry, requesting wet must fail with incompatible_condition
      const badCond = validateSetupCompatibility(manifest, {
        carId: "porsche992rgt3",
        trackId: "autodromo-nazionale-monza",
        condition: "wet",
      });
      assert.equal(badCond.compatible, false);
      assert.deepEqual(badCond.reasons, ["incompatible_condition"]);

      // Incompatible car/track pair: Ferrari at Monza not in fixture
      const noPair = validateSetupCompatibility(manifest, {
        carId: "ferrari296gt3",
        trackId: "autodromo-nazionale-monza",
        condition: "dry",
      });
      assert.equal(noPair.compatible, false);
      assert.deepEqual(noPair.reasons, ["no_setup_for_car_track_pair"]);

      // Direct entry mismatch check (trying to load Porsche setup into Ferrari)
      const porscheEntry = manifest.entries.find((e) => e.carId === "porsche992rgt3");
      const crossCar = validateSetupCompatibility(
        manifest,
        { carId: "ferrari296gt3", trackId: "autodromo-nazionale-monza", condition: "dry" },
        porscheEntry
      );
      assert.equal(crossCar.compatible, false);
      assert.ok(crossCar.reasons.includes("incompatible_car"));

      // Invalid/unsafe inputs rejected
      const badInputs = validateSetupCompatibility(manifest, {
        carId: "../escape",
        trackId: "unknown-circuit",
        condition: "snow",
      });
      assert.equal(badInputs.compatible, false);
      assert.deepEqual(badInputs.reasons, ["unsafe_car_id", "unknown_track_id", "invalid_condition"]);
    } finally {
      fx.cleanup();
    }
  });

  it("protects local garage edits in Documents/iRacing/setups/<carId>/ without silent overwrite", async () => {
    const fx = makeTempFixture();
    try {
      const manifest = buildSetupsManifest({
        rootDir: fx.repoDir,
        manifestVersion: "2027.1.0",
      });

      const destFile = path.join(
        fx.iracingSetupsDir,
        "ferrari296gt3",
        "circuit-de-spa-francorchamps.sto"
      );

      // 1) Dry-run by default writes 0 files
      const dryRes = await syncSetupsSafe({
        rootDir: fx.repoDir,
        manifest,
        targetDir: fx.iracingSetupsDir,
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
        apply: false,
      });
      assert.equal(dryRes.ok, true);
      assert.equal(dryRes.dryRun, true);
      assert.equal(fs.existsSync(destFile), false);

      // 2) Initial --apply installs setup into Documents/iRacing/setups/ferrari296gt3/
      const installRes = await syncSetupsSafe({
        rootDir: fx.repoDir,
        manifest,
        targetDir: fx.iracingSetupsDir,
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
        apply: true,
      });
      assert.equal(installRes.ok, true);
      assert.equal(installRes.summary.installedNew, 2);
      assert.deepEqual(fs.readFileSync(destFile), fx.spaDryBytes);

      // 3) Re-running --apply when unmodified is a zero-write no-op (upToDate)
      const noopRes = await syncSetupsSafe({
        rootDir: fx.repoDir,
        manifest,
        targetDir: fx.iracingSetupsDir,
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
        apply: true,
      });
      assert.equal(noopRes.summary.upToDate, 2);
      assert.equal(noopRes.summary.installedNew, 0);

      // 4) Driver edits setup locally in iRacing garage (+2 clicks wing, different fuel)
      const driverLocalEdit = Buffer.from("IRSETUP\0DRIVER_CUSTOM_ENDURANCE_EDIT_DO_NOT_LOSE", "utf8");
      fs.writeFileSync(destFile, driverLocalEdit);

      // Default sync (--apply, onConflict='skip') MUST NOT overwrite and MUST warn
      const conflictSkip = await syncSetupsSafe({
        rootDir: fx.repoDir,
        manifest,
        targetDir: fx.iracingSetupsDir,
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
        apply: true,
      });
      assert.equal(conflictSkip.ok, true);
      assert.equal(conflictSkip.hasUnresolvedConflicts, true);
      assert.equal(conflictSkip.summary.conflictsSkipped, 1);
      assert.ok(conflictSkip.warnings.some((w) => w.includes("EDICIÓN LOCAL PROTEGIDA")));
      assert.deepEqual(fs.readFileSync(destFile), driverLocalEdit);

      // 5) keep-both preserves local edit AND writes side-by-side .mmt-2027.1.0.sto
      const keepBoth = await syncSetupsSafe({
        rootDir: fx.repoDir,
        manifest,
        targetDir: fx.iracingSetupsDir,
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
        onConflict: "keep-both",
        apply: true,
      });
      assert.equal(keepBoth.summary.conflictsKeptBoth, 1);
      assert.deepEqual(fs.readFileSync(destFile), driverLocalEdit);
      const sideBySideFile = path.join(
        fx.iracingSetupsDir,
        "ferrari296gt3",
        "circuit-de-spa-francorchamps.mmt-2027.1.0.sto"
      );
      assert.deepEqual(fs.readFileSync(sideBySideFile), fx.spaDryBytes);

      // 6) backup-overwrite backs up driver's local edit outside setups/ with verified SHA-256 before updating
      const backupOverwrite = await syncSetupsSafe({
        rootDir: fx.repoDir,
        manifest,
        targetDir: fx.iracingSetupsDir,
        carId: "ferrari296gt3",
        trackId: "circuit-de-spa-francorchamps",
        condition: "dry",
        onConflict: "backup-overwrite",
        apply: true,
        now: "2026-12-26T22:30:00.000Z",
      });
      assert.equal(backupOverwrite.summary.conflictsBackedUpOverwritten, 1);
      const action = backupOverwrite.actions.find((a) => a.status === "conflict_backed_up_and_overwritten");
      assert.ok(action && action.backupPath);
      assert.equal(fs.existsSync(action.backupPath), true);
      assert.equal(
        computeSha256Buffer(fs.readFileSync(action.backupPath)),
        computeSha256Buffer(driverLocalEdit)
      );
      assert.deepEqual(fs.readFileSync(destFile), fx.spaDryBytes);
    } finally {
      fx.cleanup();
    }
  });
});
