/**
 * Muntrume Motorsport · Zero-Secret Post-Deploy Smoke Check.
 *
 * Usage:
 *   npm run test:smoke          (local repo/asset/config checks)
 *   node scripts/smoke-muntru.mjs --live   (also checks https://muntru.me/login/ and roster-fallback.json)
 */
import fs from "node:fs";
import path from "node:path";
import { SIMRACING_EMOJI_PACK } from "./discord-emojis-sync.mjs";

const ROOT = process.cwd();
const LIVE = process.argv.includes("--live");
const errors = [];

function ok(msg) {
  console.log(`[PASS] ${msg}`);
}
function fail(msg) {
  errors.push(msg);
  console.error(`[FAIL] ${msg}`);
}

// 1. Check 12 required emoji PNGs
const emojiDir = path.join(ROOT, "public", "assets", "discord-emojis");
for (const item of SIMRACING_EMOJI_PACK) {
  const pngPath = path.join(emojiDir, `${item.name}.png`);
  if (!fs.existsSync(pngPath)) {
    fail(`Missing emoji PNG: ${item.name}.png`);
    continue;
  }
  const size = fs.statSync(pngPath).size;
  if (size <= 0 || size >= 256 * 1024) {
    fail(`Invalid emoji PNG size (${size} B): ${item.name}.png`);
  }
}
if (!errors.length) {
  ok(`All ${SIMRACING_EMOJI_PACK.length} emoji PNGs present and < 256 KB`);
}

// 2. Check public/data/roster-fallback.json
const rosterPath = path.join(ROOT, "public", "data", "roster-fallback.json");
try {
  const roster = JSON.parse(fs.readFileSync(rosterPath, "utf8"));
  if (!Array.isArray(roster.drivers) || roster.drivers.length === 0) {
    fail("roster-fallback.json has empty or missing drivers array");
  } else {
    ok(`roster-fallback.json valid (${roster.drivers.length} drivers, source=${roster.source})`);
  }
} catch (err) {
  fail(`roster-fallback.json invalid: ${err?.message || err}`);
}

// 3. Check muntru-bot.wrangler.jsonc declared binding count <= 64
const cfgPath = path.join(ROOT, "workers", "muntru-bot", "muntru-bot.wrangler.jsonc");
try {
  const raw = fs.readFileSync(cfgPath, "utf8");
  const varsMatch = raw.match(/"vars"\s*:\s*\{([\s\S]*?)\n\s*\}/);
  const doMatch = raw.match(/"bindings"\s*:\s*\[([^\]]*)\]/);
  const doCount = doMatch ? (doMatch[1].match(/"name"\s*:/g) || []).length : 0;
  const varCount = varsMatch ? (varsMatch[1].match(/^\s{4}"[A-Z0-9_]+"\s*:/gm) || []).length : 0;
  const aiCount = /"ai"\s*:\s*\{/.test(raw) ? 1 : 0;
  const sendEmailMatch = raw.match(/"send_email"\s*:\s*\[([\s\S]*?)\]/);
  const sendEmailCount = sendEmailMatch ? (sendEmailMatch[1].match(/"name"\s*:/g) || []).length : 0;
  const total = doCount + varCount + aiCount + sendEmailCount;
  if (total > 64) {
    fail(`muntru-bot declared bindings (${total}) exceed 64 limit`);
  } else {
    ok(`muntru-bot declared bindings: ${total}/64 (DO=${doCount}, vars=${varCount}, AI=${aiCount}, send_email=${sendEmailCount})`);
  }
} catch (err) {
  fail(`Failed to check muntru-bot.wrangler.jsonc: ${err?.message || err}`);
}

// 4. Discord invite allowlist (expired muntru.me invites must not reappear)
try {
  const { spawnSync } = await import("node:child_process");
  const inviteCheck = spawnSync(process.execPath, [path.join(ROOT, "scripts", "check-discord-invites.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (inviteCheck.status !== 0) {
    fail(`Discord invite allowlist failed:\n${inviteCheck.stdout || ""}${inviteCheck.stderr || ""}`.trim());
  } else {
    ok("Discord invite allowlist passed");
  }
} catch (err) {
  fail(`Discord invite allowlist error: ${err?.message || err}`);
}

// 4b. Unique roster: each driver once by custId/slug/name
try {
  const { spawnSync } = await import("node:child_process");
  const rosterCheck = spawnSync(process.execPath, ["--test", path.join(ROOT, "scripts", "roster-unique.test.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (rosterCheck.status !== 0) {
    fail(`roster uniqueness failed:\n${rosterCheck.stdout || ""}${rosterCheck.stderr || ""}`.trim());
  } else {
    ok("roster uniqueness passed");
  }
} catch (err) {
  fail(`roster uniqueness error: ${err?.message || err}`);
}

// 5. Optional live HTTP checks
if (LIVE) {
  for (const url of [
    "https://muntru.me/login/",
    "https://muntru.me/data/roster-fallback.json",
  ]) {
    try {
      const res = await fetch(url, { method: "GET", redirect: "follow" });
      if (res.status !== 200) {
        fail(`${url} returned HTTP ${res.status}`);
      } else {
        ok(`${url} -> HTTP 200`);
      }
    } catch (err) {
      fail(`${url} fetch error: ${err?.message || err}`);
    }
  }
}

if (errors.length > 0) {
  process.exitCode = 1;
}
