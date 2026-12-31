/**
 * Fail if the repo publishes a Discord invite that is not on the allowlist.
 *
 * Allowed:
 *   - Live Muntrume invite AbVd6kFNzb (raw invite only where Discord itself must be opened)
 *   - Partner invite YrJSdaBVJ (Galegos Simracing; not a Muntrume join link)
 *
 * Public pages should cite https://muntru.me/join/ instead of a raw invite.
 * CHANGELOG.md is history-only and is skipped.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const LIVE_INVITE = "AbVd6kFNzb";
const ALLOWED = new Set([LIVE_INVITE, "YrJSdaBVJ"]);
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "_site",
  "_MuntrumeArchive",
  ".omega",
  "dist",
  "target",
]);
const SKIP_FILES = new Set(["CHANGELOG.md"]);
// Regression fixture: the bot test feeds the expired invite in and asserts it is rewritten to /join.
const SKIP_PATHS = new Set(["discord-bot/tests/channel-policy.test.mjs"]);
const INVITE_RE = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord\.com\/invite)\/([A-Za-z0-9-]+)/gi;
const TEXT_EXT = new Set([
  ".astro", ".css", ".html", ".js", ".json", ".jsonc", ".md", ".mjs", ".svg",
  ".ts", ".txt", ".xml", ".yml", ".yaml", ".toml", ".rs", ".csv",
]);

const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".github" && entry.name !== ".well-known") {
      if (SKIP_DIRS.has(entry.name) || entry.name === ".git") continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");
    if (SKIP_FILES.has(path.basename(rel)) || SKIP_PATHS.has(rel)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (ext && !TEXT_EXT.has(ext) && ext !== ".pdf") continue;
    let text;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    INVITE_RE.lastIndex = 0;
    let match;
    while ((match = INVITE_RE.exec(text))) {
      const code = match[1];
      if (code.toLowerCase() === "gateway") continue;
      if (!ALLOWED.has(code)) {
        hits.push(`${rel}: ${match[0]}`);
      }
    }
  }
}

walk(ROOT);

const channelsPath = path.join(ROOT, "src", "data", "discord-channels.json");
const channels = JSON.parse(fs.readFileSync(channelsPath, "utf8"));
if (channels.inviteUrl !== `https://discord.gg/${LIVE_INVITE}`) {
  hits.push(`src/data/discord-channels.json: inviteUrl must stay https://discord.gg/${LIVE_INVITE}`);
}

const joinPage = fs.readFileSync(path.join(ROOT, "src", "pages", "join.astro"), "utf8");
if (!joinPage.includes("discordData.inviteUrl") || !joinPage.includes("https://muntru.me/join/")) {
  hits.push("src/pages/join.astro: /join must keep the live invite CTA and the canonical muntru.me/join URL");
}

if (hits.length) {
  console.error("Disallowed Discord invite(s) found:");
  for (const hit of hits) console.error(`  - ${hit}`);
  process.exit(1);
}

console.log(`Discord invite allowlist OK (live=${LIVE_INVITE}).`);
