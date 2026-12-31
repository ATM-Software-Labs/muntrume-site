import assert from "node:assert/strict";
import {
  boxesOverlap,
  computeSeparatedOverlayLayout,
  separatedLayoutOverlaps,
} from "../src/overlay-default-layout.ts";

console.log("➡️  Layout por defecto sin rectángulos cruzados...");

const VIEWPORTS = [
  { w: 1920, h: 1080 },
  { w: 2560, h: 1440 },
  { w: 1280, h: 720 },
] as const;

function widgetsFor(vp: { w: number; h: number }) {
  const standings = vp.w >= 2400 ? { w: 690, h: 403 } : vp.w >= 1800 ? { w: 516, h: 302 } : { w: 510, h: 299 };
  const relativeW = Math.min(340, Math.max(230, Math.round(vp.w * 0.18)));
  return [
    { id: "conditions", w: Math.min(538, vp.w - 40), h: 70 },
    { id: "standings", ...standings },
    { id: "relative", w: relativeW, h: 245 },
    { id: "fuel", w: 240, h: 218 },
    { id: "trackmap", w: Math.min(220, Math.round(vp.w * 0.12)), h: Math.min(180, Math.round(vp.h * 0.16)) },
    { id: "inputs", w: Math.min(307, Math.round(vp.w * 0.16)), h: 126 },
    { id: "laptimes", w: 240, h: 120 },
    { id: "delta", w: 276, h: 25 },
  ];
}

for (const vp of VIEWPORTS) {
  const widgets = widgetsFor(vp);
  const placed = computeSeparatedOverlayLayout(widgets, vp);
  assert.equal(placed.length, widgets.length, `${vp.w}×${vp.h}: faltan widgets`);
  assert.deepEqual(placed.map((box) => box.id), widgets.map((widget) => widget.id));
  const overlaps = separatedLayoutOverlaps(widgets, vp);
  assert.deepEqual(overlaps, [], `${vp.w}×${vp.h}: ${overlaps.join(", ")}`);

  const relative = placed.find((box) => box.id === "relative");
  const laps = placed.find((box) => box.id === "laptimes");
  const standings = placed.find((box) => box.id === "standings");
  const inputs = placed.find((box) => box.id === "inputs");
  assert.ok(relative && laps && standings && inputs);
  assert.equal(boxesOverlap(relative, laps, 0), false);
  assert.equal(boxesOverlap(standings, inputs, 0), false);
  for (const box of placed) {
    assert.ok(box.x >= 0 && box.y >= 0, `${box.id} fuera del viewport`);
    assert.ok(box.x + box.w <= vp.w + 1 && box.y + box.h <= vp.h + 1, `${box.id} se sale de ${vp.w}×${vp.h}`);
  }
}

console.log("   ✅ 1920×1080, 2560×1440 y 1280×720 sin solapes por defecto.");
