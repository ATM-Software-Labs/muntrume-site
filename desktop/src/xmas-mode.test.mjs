import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

describe("xmas-mode date window & guardrails", () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), "desktop/src/xmas-mode.ts"),
    "utf8"
  );

  it("enforces Jan 10 cutoff, overlay-mode guard, reduced motion and pause on blur", () => {
    assert.match(src, /month === 12 \|\| \(month === 1 && day <= 10\)/);
    assert.match(src, /if \(opts\.isOverlayMode\) return false/);
    assert.match(src, /prefers-reduced-motion:\s*reduce/);
    assert.match(src, /visibilitychange/);
    assert.match(src, /disableXmasMode/);
    assert.match(src, /setXmasModeEnabled/);
  });
});
