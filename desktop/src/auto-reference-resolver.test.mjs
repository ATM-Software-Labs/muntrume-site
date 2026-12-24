import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatReferenceOriginBadge, resolveReference, setManualOverride } from "./auto-reference-resolver.mjs";

const REFS = [
  { id: "ref_spa_992", trackId: "spa", carId: "porsche992rgt3", carClass: "GT3" },
  { id: "ref_spa_m4", trackId: "spa", carId: "bmwm4gt3", carClass: "GT3" },
  { id: "ref_monza_lmp2", trackId: "monza", carId: "dallarap217", carClass: "LMP2" },
];

describe("auto-reference-resolver", () => {
  it("resolves exact match, same-class fallback, and missing combo", () => {
    const exact = resolveReference({ trackId: "spa", carId: "porsche992rgt3", carClass: "GT3", references: REFS });
    assert.equal(exact.status, "ready");
    assert.equal(exact.source, "exact");
    assert.equal(exact.reference.id, "ref_spa_992");

    const fallback = resolveReference({ trackId: "spa", carId: "ferrari296gt3", carClass: "GT3", references: REFS });
    assert.equal(fallback.status, "ready");
    assert.equal(fallback.source, "same_class");
    assert.equal(fallback.reference.id, "ref_spa_992");

    const missing = resolveReference({ trackId: "sebring", carId: "ferrari296gt3", carClass: "GT3", references: REFS });
    assert.equal(missing.status, "missing");
    assert.equal(missing.reference, null);
  });

  it("respects manual override per (trackId, carId) combo", () => {
    const overrides = setManualOverride({}, "spa", "porsche992rgt3", "ref_spa_m4");
    const chosen = resolveReference({
      trackId: "spa",
      carId: "porsche992rgt3",
      carClass: "GT3",
      references: REFS,
      overrides,
    });
    assert.equal(chosen.source, "manual_override");
    assert.equal(chosen.reference.id, "ref_spa_m4");

    // Stale override falls back cleanly to exact match; clearing removes the override
    const stale = resolveReference({
      trackId: "spa",
      carId: "porsche992rgt3",
      carClass: "GT3",
      references: REFS,
      overrides: setManualOverride({}, "spa", "porsche992rgt3", "deleted_ref"),
    });
    assert.equal(stale.source, "exact");
    assert.equal(stale.reference.id, "ref_spa_992");

    const cleared = setManualOverride(overrides, "spa", "porsche992rgt3", "");
    assert.equal(Object.keys(cleared).length, 0);

    assert.equal(formatReferenceOriginBadge(chosen).label, "Manual");
    assert.equal(formatReferenceOriginBadge(stale).label, "Exacta");
    assert.equal(formatReferenceOriginBadge({ source: "same_class" }).label, "Clase");
    assert.equal(formatReferenceOriginBadge({ source: "none" }).label, "Sin referencia");
  });
});
