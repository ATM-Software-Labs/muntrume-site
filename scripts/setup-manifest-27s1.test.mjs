import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BASE_VARIANT_KEYS,
  MMT_ROSTER,
  checkSetupPackageIntegrity,
  parseSetupPath,
} from "./setup-manifest-27s1.mjs";

describe("setup-manifest-27s1", () => {
  it("parses the official MMT path and filename convention including _W_SAFE and Track Titan extras", () => {
    const base = parseSetupPath("27S1/WEEK 01/Monza/MMT_AM_GT3_MNZ_Q_W_SAFE.sto");
    assert.equal(base.ok, true);
    assert.equal(base.season, "27S1");
    assert.equal(base.week, "01");
    assert.equal(base.carCode, "AM_GT3");
    assert.equal(base.trackCode, "MNZ");
    assert.equal(base.session, "Q");
    assert.equal(base.wet, true);
    assert.equal(base.safe, true);
    assert.equal(base.variantKey, "Q_W_SAFE");
    assert.equal(base.strategy.safetyMarginL, 0.4);
    assert.equal(base.strategy.tireHysteresisConfirmLaps, 2);

    const extra = parseSetupPath("27S1/WEEK 02/Spa/MMT_MCL_GT3_SPA_R_LOWDRAG.sto");
    assert.equal(extra.ok, true);
    assert.equal(extra.variantKey, "R_LOWDRAG");
    assert.equal(extra.strategy.draftLossReserveLaps, 3);
  });

  it("exposes the official MMT roster (#16, #1, #22) and 10 base variants", () => {
    assert.equal(MMT_ROSTER.length, 3);
    assert.equal(BASE_VARIANT_KEYS.length, 10);
    assert.equal(MMT_ROSTER[0].dorsal, "#16");
    assert.equal(MMT_ROSTER[1].dorsal, "#1");
    assert.equal(MMT_ROSTER[2].dorsal, "#22");
  });

  it("detects season mismatches (26S4 vs 27S1), duplicates, invalid paths, and missing base variants", () => {
    const report = checkSetupPackageIntegrity(
      [
        "27S1/WEEK 01/Monza/MMT_FM_GT3_MNZ_Q.sto",
        "27S1/WEEK 01/Monza/MMT_FM_GT3_MNZ_Q.sto",
        "26S4/WEEK 01/Monza/MMT_FM_GT3_MNZ_R.sto",
        "invalid/path/foo.sto",
      ],
      { expectedSeason: "27S1", requiredVariants: ["Q", "R", "Q_W_SAFE"] }
    );
    assert.equal(report.ok, false);
    assert.equal(report.duplicates.length, 1);
    assert.equal(report.seasonMismatches.length, 1);
    assert.equal(report.seasonMismatches[0].found, "26S4");
    assert.equal(report.invalid.length, 1);
    assert.ok(report.missing.length >= 2);
  });
});
