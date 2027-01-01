import test from "node:test";
import assert from "node:assert/strict";
import {
  GENERAL_CHANNEL_ID,
  CHANNEL_ROUTES,
  isGeneralChannel,
  isAutomatedPostBlocked,
  canReplyToGeneralMention,
  sanitizeBotText,
} from "../../workers/muntru-bot/channel-policy.mjs";
import { maybeSendWeeklyBriefing } from "../../workers/muntru-bot/weekly-briefing.mjs";
import { maybeNotifySetupsUpdate } from "../../workers/muntru-bot/setup-updates.mjs";
import { runRadarCycle } from "../../workers/muntru-bot/radar.mjs";

test("channel-policy: blocks all automated posts in #general and enforces anti-spam cooldown on mentions", () => {
  assert.equal(isGeneralChannel(GENERAL_CHANNEL_ID), true);
  assert.equal(isAutomatedPostBlocked(GENERAL_CHANNEL_ID), true);
  assert.equal(isAutomatedPostBlocked(CHANNEL_ROUTES.logs), false);
  assert.equal(isAutomatedPostBlocked(CHANNEL_ROUTES.setups), false);
  assert.equal(isAutomatedPostBlocked(CHANNEL_ROUTES.series), false);

  const t0 = 1_700_000_000_000;
  assert.equal(canReplyToGeneralMention(0, t0, 120_000), true);
  assert.equal(canReplyToGeneralMention(t0, t0 + 30_000, 120_000), false);
  assert.equal(canReplyToGeneralMention(t0, t0 + 125_000, 120_000), true);
});

test("channel-policy: strips banned filler phrases and leading emojis", () => {
  assert.equal(sanitizeBotText("**Radio check, paddock.** Setups W1 listos"), "Setups W1 listos");
  assert.equal(sanitizeBotText("No encuentro nada claro sobre eso. Usa /semana"), "Usa /semana");
  assert.equal(sanitizeBotText("🏁 2027 Season 1 W1"), "2027 Season 1 W1");
  assert.equal(sanitizeBotText("Entra en https://discord.gg/ehX6B8JUtE"), "Entra en https://muntru.me/join");
  assert.equal(sanitizeBotText("Live https://discord.gg/AbVd6kFNzb"), "Live https://discord.gg/AbVd6kFNzb");
  assert.equal(sanitizeBotText("wss gateway.discord.gg"), "wss gateway.discord.gg");
});

test("muntru-bot source has no expired Discord invite; live invite may stay", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../workers/muntru-bot");
  const expired = "ehX6B8JUtE";
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) { if (name !== "dist" && name !== "node_modules") walk(p); continue; }
      if (!/\.(mjs|js|json|html|md)$/.test(name)) continue;
      const src = fs.readFileSync(p, "utf8");
      assert.equal(src.includes(expired), false, p + " still contains the expired invite");
    }
  };
  walk(root);
});

test("channel-policy: automated modules refuse to post if misconfigured to #general", async () => {
  const api = async () => { throw new Error("must not call Discord API for #general"); };
  const wb = await maybeSendWeeklyBriefing({
    env: { WEEKLY_BRIEFING_CHANNEL_ID: GENERAL_CHANNEL_ID },
    api,
    data: { season: "2027 Season 1", seasonStart: "2026-12-15", weeks: [{ weekNum: 1, tracks: ["Monza"] }] },
  });
  assert.equal(wb.skipped, true);
  assert.equal(wb.reason, "blocked_in_general");

  const su = await maybeNotifySetupsUpdate({
    env: { SETUPS_UPDATES_CHANNEL_ID: GENERAL_CHANNEL_ID },
    api,
    snapshot: { fingerprint: "abc12345", totalRealVariantSto: 10, carsWithTeam2027: 5, uploaded2027Count: 10 },
  });
  assert.equal(su.skipped, true);
  assert.equal(su.reason, "blocked_in_general");

  const rd = await runRadarCycle({
    env: { RADAR_CHANNEL_ID: GENERAL_CHANNEL_ID },
    api,
    fallbackFeed: { items: [{ id: "1", source: "bop", title: "IMSA 2027 Season 1 GT3 BoP", url: "https://muntru.me/bop/" }] },
    fetchImpl: null,
  });
  assert.equal(rd.skipped, true);
  assert.equal(rd.reason, "blocked_in_general");
});
