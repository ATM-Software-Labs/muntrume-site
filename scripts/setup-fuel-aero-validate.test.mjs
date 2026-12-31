import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildIrsetupSto, readStoFuelAero } from "./setup-sto-read.mjs";
import {
  computeRequiredFuelL,
  loadDefaultContext,
  resolveRule,
  resolveTrackAero,
  validateSetupRecord,
  validateSetupTree,
  buildLookups,
} from "./setup-fuel-aero-validate.mjs";
import { packSetups } from "./pack-setups.mjs";

const ctx = loadDefaultContext(process.cwd());

describe("setup fuel + aero validation", () => {
  it("reads fuel and wing from a generated IRSETUP .sto", () => {
    const buf = buildIrsetupSto({
      car: "Chevrolet Corvette Z06 GT3.R",
      track: "Autodromo Nazionale Monza",
      fuelL: 60,
      wingDeg: 5.5,
    });
    const parsed = readStoFuelAero(buf);
    assert.equal(parsed.fuelL, 60);
    assert.equal(parsed.rearWingDeg, 5.5);
    assert.equal(parsed.readable, true);
  });

  it("computes required start fuel as stint + margin + extra safety lap + pit allowance", () => {
    const plan = computeRequiredFuelL({
      session: "qualy",
      fuelPerLapL: 3.1,
      lapTimeSec: 106,
      rules: ctx.rules,
      tankCapacityL: 60,
    });
    // 4 qualy laps * 3.1 + 0.4 margin + 1 safety lap * 3.1 + 1.0 pit = 12.4 + 0.4 + 3.1 + 1.0 = 16.9
    assert.equal(plan.stintLaps, 4);
    assert.equal(plan.stintFuelL, 12.4);
    assert.equal(plan.fuelMarginL, 0.4);
    assert.equal(plan.extraSafetyLapL, 3.1);
    assert.equal(plan.pitStopAllowanceL, 1);
    assert.equal(plan.requiredStartFuelL, 16.9);
    assert.equal(plan.pitRequired, false);
  });

  it("uses carId+trackId override before category fallback", () => {
    const override = ctx.rules.carTrackOverrides.find((r) => r.carId === "bmwm4gt3" && r.trackId === "autodromo-nazionale-monza");
    const specific = resolveRule({
      carId: "bmwm4gt3",
      trackId: "autodromo-nazionale-monza",
      category: "GT3",
      rules: ctx.rules,
      override,
    });
    const fallback = resolveRule({
      carId: "unknowncar",
      trackId: "unknown-track",
      category: "GT3",
      rules: ctx.rules,
      override: null,
    });
    assert.equal(specific.source, "car+track");
    assert.equal(specific.fuelPerLapL, 3.1);
    assert.equal(fallback.source, "category");
    assert.equal(fallback.category, "GT3");
  });

  it("classifies Monza as low downforce and Hungaroring as high downforce", () => {
    assert.equal(resolveTrackAero("autodromo-nazionale-monza", "Monza", ctx.rules), "low");
    assert.equal(resolveTrackAero("hungaroring", "Hungaroring", ctx.rules), "high");
    assert.equal(resolveTrackAero("sebring-international-raceway", "Sebring", ctx.rules), "medium");
  });

  it("flags missing consumption, low fuel, and wing out of range as red alerts", () => {
    const lookups = buildLookups(ctx);
    const rulesNoFuel = structuredClone(ctx.rules);
    rulesNoFuel.categories.GT3.fuelPerLapL = null;
    const missing = validateSetupRecord({
      relPath: "2027-s1/ford-mustang-gt3/sebring-international-raceway.sto",
      fileName: "sebring-international-raceway.sto",
      carSlug: "ford-mustang-gt3",
      trackSlug: "sebring-international-raceway",
      sourcePath: "public/setups/2027-s1/ford-mustang-gt3/sebring-international-raceway.sto",
      parsed: { readable: true, fuelL: 60, rearWingDeg: 7.0 },
    }, { rules: rulesNoFuel, lookups, manifest: ctx.manifest });
    assert.equal(missing.redAlerts.some((a) => a.code === "NO_CONSUMPTION_DATA"), true);

    const lowFuel = validateSetupRecord({
      relPath: "2027-s1/bmw-m4-gt3-evo/autodromo-nazionale-monza.sto",
      fileName: "race.sto",
      carSlug: "bmw-m4-gt3-evo",
      trackSlug: "autodromo-nazionale-monza",
      sourcePath: "public/setups/2027-s1/bmw-m4-gt3-evo/autodromo-nazionale-monza.sto",
      parsed: { readable: true, fuelL: 8, rearWingDeg: 5.5 },
    }, { ...ctx, lookups });
    assert.equal(lowFuel.redAlerts.some((a) => a.code === "FUEL_BELOW_MARGIN"), true);

    const badWing = validateSetupRecord({
      relPath: "2027-s1/bmw-m4-gt3-evo/autodromo-nazionale-monza.sto",
      fileName: "autodromo-nazionale-monza.sto",
      carSlug: "bmw-m4-gt3-evo",
      trackSlug: "autodromo-nazionale-monza",
      sourcePath: "public/setups/2027-s1/bmw-m4-gt3-evo/autodromo-nazionale-monza.sto",
      parsed: { readable: true, fuelL: 60, rearWingDeg: 12.0 },
    }, { ...ctx, lookups });
    assert.equal(badWing.aero, "low");
    assert.equal(badWing.redAlerts.some((a) => a.code === "WING_OUT_OF_RANGE"), true);
  });

  it("warns when override BoP season is older than the current season", () => {
    const rules = structuredClone(ctx.rules);
    rules.carTrackOverrides.push({
      carId: "ferrari296gt3",
      trackId: "autodromo-nazionale-monza",
      bopSeason: "26S4",
      fuelPerLapL: 3.1,
    });
    const lookups = buildLookups({ ...ctx, rules });
    const result = validateSetupRecord({
      relPath: "2027-s1/ferrari-296-gt3/autodromo-nazionale-monza.sto",
      fileName: "autodromo-nazionale-monza.sto",
      carSlug: "ferrari-296-gt3",
      trackSlug: "autodromo-nazionale-monza",
      sourcePath: "public/setups/2027-s1/ferrari-296-gt3/autodromo-nazionale-monza.sto",
      parsed: { readable: true, fuelL: 60, rearWingDeg: 5.5 },
    }, { rules, lookups, manifest: ctx.manifest, bopLaps: ctx.bopLaps });
    assert.equal(result.warnings.some((w) => w.code === "PREVIOUS_BOP"), true);
  });
});

describe("setup packager", () => {
  it("writes the validation report before any zip, skips empty folders, and never mutates .sto files", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mmt-pack-"));
    const src = path.join(tmp, "src");
    const out = path.join(tmp, "out");
    const carDir = path.join(src, "bmw-m4-gt3-evo");
    fs.mkdirSync(path.join(src, "empty-car"), { recursive: true });
    fs.mkdirSync(carDir, { recursive: true });
    const stoPath = path.join(carDir, "autodromo-nazionale-monza.sto");
    const original = buildIrsetupSto({
      car: "BMW M4 GT3 EVO",
      track: "Autodromo Nazionale Monza",
      fuelL: 60,
      wingDeg: 5.5,
    });
    fs.writeFileSync(stoPath, original);
    const before = fs.readFileSync(stoPath);

    const dry = await packSetups({ src, outDir: out, dryRun: true, apply: false });
    assert.equal(dry.summary.cars, 1);
    assert.equal(dry.summary.sto, 1);
    assert.equal(dry.summary.emptyDirsSkipped >= 1, true);
    assert.equal(fs.existsSync(path.join(out, "setup-validation-report.txt")), true);
    assert.equal(fs.existsSync(path.join(out, "muntrume-setups-pack.zip")), false);
    assert.equal(Buffer.compare(before, fs.readFileSync(stoPath)), 0);

    const reportText = fs.readFileSync(path.join(out, "setup-validation-report.txt"), "utf8");
    assert.match(reportText, /cars: 1/);
    assert.match(reportText, /sto: 1/);

    const applied = await packSetups({ src, outDir: out, dryRun: false, apply: true, allowRed: true });
    assert.equal(applied.summary.zipPath !== null, true);
    assert.equal(fs.existsSync(applied.summary.zipPath), true);
    assert.equal(Buffer.compare(before, fs.readFileSync(stoPath)), 0);
  });

  it("blocks zip compression when red alerts exist", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mmt-pack-red-"));
    const src = path.join(tmp, "src");
    const out = path.join(tmp, "out");
    fs.mkdirSync(path.join(src, "bmw-m4-gt3-evo"), { recursive: true });
    fs.writeFileSync(
      path.join(src, "bmw-m4-gt3-evo", "autodromo-nazionale-monza.sto"),
      buildIrsetupSto({
        car: "BMW M4 GT3 EVO",
        track: "Autodromo Nazionale Monza",
        fuelL: 5,
        wingDeg: 12,
      })
    );
    const packed = await packSetups({ src, outDir: out, dryRun: false, apply: true, allowRed: false });
    assert.equal(packed.summary.blocked, true);
    assert.equal(packed.summary.redAlerts > 0, true);
    assert.equal(fs.existsSync(path.join(out, "setup-validation-report.txt")), true);
    assert.equal(fs.existsSync(path.join(out, "muntrume-setups-pack.zip")), false);
  });

  it("counts cars and sto from a tree with mixed folders", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mmt-tree-"));
    fs.mkdirSync(path.join(tmp, "car-a"), { recursive: true });
    fs.mkdirSync(path.join(tmp, "car-b", "monza"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "car-a", "spa.sto"), buildIrsetupSto({ car: "A", track: "Spa", fuelL: 60, wingDeg: 5.5 }));
    fs.writeFileSync(path.join(tmp, "car-b", "monza", "MMT_B_MNZ_R.sto"), buildIrsetupSto({ car: "B", track: "Monza", fuelL: 60, wingDeg: 5.5 }));
    const report = validateSetupTree({ srcDir: tmp, ...ctx });
    assert.equal(report.counts.sto, 2);
    assert.equal(report.counts.cars, 2);
  });
});
