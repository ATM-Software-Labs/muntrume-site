import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDriverProfile, renderKappsCardSvg } from "./driver-card.mjs";

describe("driver-card", () => {
  it("builds official MMT driver profiles with frozen iRating and internal-only shadowIrDelta", () => {
    const p = buildDriverProfile({ dorsal: "#16", validLaps: 6, classPaceDeltaSec: -0.245, shadowIrDelta: 42 });
    assert.equal(p.name, "Alberto Trujillo");
    assert.equal(p.car, "Ford Mustang GT3");
    assert.equal(p.irRatingDisplay, 3532);
    assert.equal(p.visibleDelta, 0);
    assert.equal(p.shadowIrDelta, 42);
    assert.equal(p.confidencePct, 92);
  });

  it("renders a 1200x675 Kapps-style SVG card without leaking shadowIrDelta", () => {
    const svg = renderKappsCardSvg({ dorsal: "#1", validLaps: 3, shadowIrDelta: 777 });
    assert.match(svg, /width="1200" height="675"/);
    assert.match(svg, /Mateo Berbis/);
    assert.match(svg, /muntru\.me/);
    assert.doesNotMatch(svg, /shadowIrDelta|777/);
  });
});
