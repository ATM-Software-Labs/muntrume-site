import test from "node:test";
import assert from "node:assert/strict";
import {
  computeProHudLayout,
  layoutIsClear,
  PRO_HUD_IDS,
} from "./overlay-default-layout.ts";

const VIEWPORTS = [
  { w: 1920, h: 1080, dpi: 1 },
  { w: 2560, h: 1440, dpi: 1 },
  { w: 3840, h: 2160, dpi: 1 },
  { w: 1920, h: 1080, dpi: 1.25 },
  { w: 1920, h: 1080, dpi: 1.5 },
  { w: 2560, h: 1440, dpi: 2 },
];

test("pro HUD default layout keeps 5 widgets apart and the centre clear", () => {
  for (const vp of VIEWPORTS) {
    const placed = computeProHudLayout(vp);
    assert.deepEqual(placed.map((p) => p.id), [...PRO_HUD_IDS]);
    const check = layoutIsClear(vp);
    assert.equal(check.ok, true, `${vp.w}x${vp.h} dpi=${vp.dpi}: ${JSON.stringify(check)}`);
    const byId = Object.fromEntries(placed.map((p) => [p.id, p]));
    assert.ok(byId.standings.x < vp.w * 0.08 && byId.standings.y < vp.h * 0.08, "standings top-left");
    assert.ok(byId.relative.x < vp.w * 0.08 && byId.relative.y > vp.h * 0.7, "relative bottom-left");
    assert.ok(byId.inputs.x > vp.w * 0.2 && byId.inputs.x < vp.w * 0.4 && byId.inputs.y > vp.h * 0.8, "inputs bottom centre-left");
    assert.ok(byId.trackmap.x > vp.w * 0.8 && byId.trackmap.y < vp.h * 0.08, "trackmap top-right");
    assert.ok(byId.fuel.x > vp.w * 0.8 && byId.fuel.y > vp.h * 0.7, "fuel bottom-right");
    for (const box of placed) {
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= vp.w + 1 && box.y + box.h <= vp.h + 1, `${box.id} inside ${vp.w}x${vp.h}`);
    }
  }
});

test("percentage layout scales with resolution", () => {
  const a = computeProHudLayout({ w: 1920, h: 1080 });
  const b = computeProHudLayout({ w: 3840, h: 2160 });
  for (let i = 0; i < a.length; i += 1) {
    assert.ok(Math.abs(b[i].x / 3840 - a[i].x / 1920) < 0.01, a[i].id + " x pct");
    assert.ok(Math.abs(b[i].y / 2160 - a[i].y / 1080) < 0.01, a[i].id + " y pct");
    assert.ok(Math.abs(b[i].w / 3840 - a[i].w / 1920) < 0.01, a[i].id + " w pct");
  }
});
