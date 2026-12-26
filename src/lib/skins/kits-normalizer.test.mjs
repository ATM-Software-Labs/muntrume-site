import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildLogicalSlots, detectSlugConflicts, normalizeMasterKits } from "./kits-normalizer.mjs";

describe("kits-normalizer", () => {
  it("detects near-variant slug families while preserving exact traceability", () => {
    const res = detectSlugConflicts([
      { slug: "porsche_992_cup" },
      { slug: "porsche_992_2_cup" },
      { slug: "porsche_911r_gt3" },
      { slug: "porsche_992r_gt3" },
      { slug: "porsche_992_cup" },
    ]);
    assert.equal(res.exactDuplicates.length, 1);
    assert.equal(res.nearVariants.length, 2);
  });

  it("caps logical slots at 40 without inventing missing paths", () => {
    const slots = buildLogicalSlots({
      brand_decals: Array.from({ length: 30 }, (_, i) => `b${i}.png`),
      imsa_decals: Array.from({ length: 10 }, (_, i) => `i${i}.png`),
      series_number_blocks: ["n1.png", "n2.png"],
    });
    assert.equal(slots.length, 40);
    assert.equal(slots[0].source, "brand_decals");
    assert.equal(slots[30].source, "imsa_decals");
  });

  it("applies brand_logo_svg fallback and reports missing PBR / low cropped_logos_count", () => {
    const report = normalizeMasterKits(
      {
        kits: [
          {
            slug: "ford_mustang_gt3",
            brand_logo_svg: "",
            pbr_maps: null,
            cropped_logos_count: 1,
            brand_decals: ["ford.png"],
          },
        ],
      },
      {
        minCroppedLogos: 2,
        resolveBrandLogoSvg: () => "<svg viewBox='0 0 28 14'></svg>",
      }
    );
    assert.equal(report.totalKits, 1);
    assert.deepEqual(report.missingPbr, ["ford_mustang_gt3"]);
    assert.equal(report.lowCroppedLogos.length, 1);
    assert.equal(report.kits[0].usedLogoFallback, true);
    assert.equal(report.kits[0].slots.length, 1);
  });
});
