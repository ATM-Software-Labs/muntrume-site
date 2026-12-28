import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("desktop overlay parity with muntru.me/overlay", () => {
  it("shared HUD CSS declarations match src/styles/mmt-hud-widgets.css", () => {
    const r = spawnSync(process.execPath, ["desktop/scripts/hud-css-parity.mjs", "--check"], { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });

  it("Dallara asset is the compact first-letter mark", () => {
    const r = spawnSync(process.execPath, ["desktop/scripts/make-dallara-mark.mjs", "--check"], { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  });
});
