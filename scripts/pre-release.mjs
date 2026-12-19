/**
 * Pre-release guard for Muntrume Motorsport.
 *
 * Blocks a release when any of these is missing:
 *   1. Remote tag (the tag being released must exist on origin)
 *   2. Build (`npm run build` must succeed)
 *   3. Tests (`npm run test:discord` must succeed)
 *
 * Usage:
 *   node scripts/pre-release.mjs <tag>
 *   # e.g. node scripts/pre-release.mjs desktop-v0.8.8
 *
 * Exits 0 when all checks pass, 1 otherwise. Intended to be called from
 * .github/workflows/ before tagging/publishing a release.
 */

import { execSync } from "node:child_process";

const TAG = process.argv[2];
if (!TAG || !/^(v|desktop-v)\d+\.\d+\.\d+$/.test(TAG)) {
  console.error(`Uso: node scripts/pre-release.mjs <tag>  (ej: desktop-v0.8.8)`);
  process.exit(1);
}

let failed = 0;
function check(label, fn) {
  try {
    fn();
    console.log(`[pre-release] OK: ${label}`);
  } catch (e) {
    failed++;
    console.error(`[pre-release] BLOQUEADO: ${label} — ${e.message}`);
  }
}

/** 1) Remote tag must exist on origin. */
check(`tag remoto "${TAG}" existe en origin`, () => {
  const out = execSync("git ls-remote --tags origin", { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  const tags = out.split(/\r?\n/).map((l) => l.split(/\s+/)[1] || "").filter(Boolean);
  const full = `refs/tags/${TAG}`;
  const short = TAG;
  if (!tags.includes(full) && !tags.includes(short)) {
    throw new Error(`el tag "${TAG}" no está en origin. Haz git push --tags primero.`);
  }
});

/** 2) Build must succeed. */
check("npm run build", () => {
  execSync("npm run build", { stdio: "inherit", encoding: "utf8" });
});

/** 3) Discord tests must succeed. */
check("npm run test:discord", () => {
  execSync("npm run test:discord", { stdio: "inherit", encoding: "utf8" });
});

if (failed > 0) {
  console.error(`\n[pre-release] ${failed} check(s) fallaron. Release bloqueada.`);
  process.exit(1);
}
console.log(`\n[pre-release] Todos los checks pasaron. Tag "${TAG}" listo para release.`);
