import assert from "node:assert/strict";
import { computeSmartOverlayLayout } from "../src/overlay-smart-layout.ts";
import { boxesOverlap } from "../src/overlay-default-layout.ts";

console.log("➡️  Overlay sin solapes: standings multiclass + track map...");

const viewport = { w: 1600, h: 900 };
const widgets = [
  { id: "standings", w: 690, h: 403 },
  { id: "relative", w: 259, h: 245 },
  { id: "fuel", w: 216, h: 233 },
  { id: "trackmap", w: 173, h: 130 },
  { id: "inputs", w: 230, h: 126 },
  { id: "delta", w: 276, h: 25 },
];

const placed = computeSmartOverlayLayout(widgets, viewport, { gap: 8, margin: 12 });
assert.equal(placed.length, widgets.length);

const overlaps: string[] = [];
for (let i = 0; i < placed.length; i += 1) {
  for (let j = i + 1; j < placed.length; j += 1) {
    if (boxesOverlap(placed[i], placed[j], 4)) overlaps.push(`${placed[i].id}/${placed[j].id}`);
  }
}
assert.deepEqual(overlaps, [], `Solapes: ${overlaps.join(", ")}`);

const standings = placed.find((p) => p.id === "standings");
const trackmap = placed.find((p) => p.id === "trackmap");
assert.ok(standings && trackmap);
assert.equal(boxesOverlap(standings, trackmap, 4), false, "El mapa no puede tapar la clasificación");
assert.ok(trackmap.x > standings.x + standings.w - 4 || trackmap.y > standings.y + standings.h - 4, "El mapa debe quedar fuera del bloque de standings");

console.log("   ✅ Layout inteligente: standings y track map sin solape en 1600×900.");
