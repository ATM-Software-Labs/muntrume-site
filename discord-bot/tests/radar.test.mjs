import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildRadarSourcesConfig,
  fetchYouTubeConnector,
  fetchRedditConnector,
  fetchXConnector,
} from "../../workers/muntru-bot/radar-sources.mjs";
import {
  isRadarRelevant,
  isRadarVideoAllowed,
  normalizeItemKey,
  pickForumTagIds,
  runRadarCycle,
  handleRadarInteraction,
} from "../../workers/muntru-bot/radar.mjs";
import { preferOwnUrl } from "../../workers/muntru-bot/own-links.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const feedJson = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "race-forum-feed.json"), "utf8"));

test("radar: filters strictly to GT3/IMSA/NEC/BoP/2027 S1 road and rejects ovals, fixed, regional-tour & external brands", () => {
  assert.equal(isRadarRelevant({ title: "IMSA 2027 Season 1 GT3 BoP tire patch", summary: "Watkins Glen & Monza" }), true);
  assert.equal(isRadarRelevant({ title: "NEC Nürburgring Endurance 2027 S1", summary: "GT3 & Porsche Cup" }), true);
  assert.equal(isRadarRelevant({ title: "NASCAR Cup Series Oval Update", summary: "Talladega superspeedway" }), false);
  assert.equal(isRadarRelevant({ title: "GT3 Challenge Fixed Series 2027 S1", summary: "Fixed setup" }), false);
  assert.equal(isRadarRelevant({ title: "GT3 Regional Tour Europe", summary: "Regional standings" }), false);
  assert.equal(isRadarRelevant({ title: "HYMO GT3 Setup Pack", summary: "External brand" }), false);
  assert.equal(isRadarVideoAllowed({ source: "youtube", title: "Watkins Glen GT3 onboard", url: "https://www.youtube.com/watch?v=6ftjzb8Ny6k" }, ["watkins"]), true);
  assert.equal(isRadarVideoAllowed({ source: "youtube", title: "Spa GT3 onboard", url: "https://www.youtube.com/watch?v=xQk9NoLs8_E" }, ["watkins"]), false);
  assert.equal(isRadarVideoAllowed({ source: "youtube", title: "Watkins Glen GT3 onboard", url: "https://www.youtube.com/watch?v=6ftjzb8Ny6k" }, []), false);
  assert.equal(preferOwnUrl("https://www.iracing.com/news/this-week-gt3/", { title: "THIS WEEK GT3" }), "https://muntru.me/noticias/");
  assert.equal(preferOwnUrl("https://muntru.me/setups/"), "https://muntru.me/setups/");
});

test("radar: deduplicates by URL/ID in JSON storage (0 D1), opens #race-forum thread & posts digest with link", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => mem.set(k, v) };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (method === "GET" && route.includes("/channels/1351882142078079017")) {
      return { ok: true, status: 200, data: { id: "1351882142078079017", type: 15, available_tags: [{ id: "tag_1" }] } };
    }
    if (method === "POST" && route.includes("/threads")) {
      return { ok: true, status: 201, data: { id: "thread_999" } };
    }
    return { ok: true, status: 200, data: { id: "digest_888" } };
  };

  const first = await runRadarCycle({
    env: {},
    api,
    store,
    fallbackFeed: feedJson,
    fetchImpl: null,
    now: new Date("2026-12-13T21:00:00Z"),
    weeklyData: { guideSchedule: { series: [{ weeks: [{ week_num: 1, track_name: "Daytona International Speedway", start_date: "2026-12-15" }, { week_num: 1, track_name: "Circuit Paul Ricard", start_date: "2026-12-15" }] }] } },
  });
  assert.equal(first.ok, true);
  assert.equal(first.skipped, false);
  assert.equal(first.raceForumStatus, 201);
  assert.equal(first.forumThreadId, "thread_999");
  assert.equal(first.digestStatus, 200);

  const digestCall = calls.find((c) => c.method === "POST" && c.route.endsWith("/messages"));
  assert.ok(digestCall);
  assert.match(digestCall.body.content, /^[A-Za-z0-9]/);
  assert.match(digestCall.body.embeds[0].title, /^[A-Za-z0-9]/);
  assert.match(JSON.stringify(digestCall.body), /discord\.com\/channels\/1188239582865661992\/thread_999/);
  assert.doesNotMatch(JSON.stringify(digestCall.body), /\bhymo\b/i);

  // Cooldown prevents immediate re-run
  const cooldown = await runRadarCycle({
    env: {},
    api,
    store,
    fallbackFeed: feedJson,
    fetchImpl: null,
    now: new Date("2026-12-13T22:00:00Z"),
  });
  assert.equal(cooldown.skipped, true);
  assert.equal(cooldown.reason, "cooldown");

  // Dedupe key normalization is case/trailing-slash invariant
  assert.equal(normalizeItemKey({ url: "https://muntru.me/bop/" }), normalizeItemKey({ url: "HTTPS://MUNTRU.ME/bop" }));
});

test("radar: /radar slash command responds instantly (public & ephemeral) with source filter", async () => {
  const pub = handleRadarInteraction({ type: 2, locale: "es-ES", data: { name: "radar", options: [] } }, feedJson);
  assert.equal(pub.response.type, 4);
  assert.equal(pub.response.data.flags, undefined);
  assert.equal(pub.response.data.embeds.length, 1);

  const priv = handleRadarInteraction({
    type: 2,
    locale: "en-US",
    data: { name: "radar", options: [{ name: "fuente", value: "bop" }, { name: "solo_para_mi", value: true }] },
  }, feedJson);
  assert.equal(priv.response.type, 4);
  assert.equal(priv.response.data.flags, 64);
  assert.match(priv.response.data.embeds[0].title, /Simracing Radar/);

  // Tag matching: never pick Endurance by default when items are GT3/BoP
  const tags = [{ id: "t_end", name: "Endurance" }, { id: "t_gt3", name: "GT3" }, { id: "t_news", name: "Noticias" }];
  const pickedGt3 = pickForumTagIds(tags, [{ title: "GT3 Tire & BoP update 2027 S1", source: "iracing" }]);
  assert.equal(pickedGt3.includes("t_end"), false);
  assert.ok(pickedGt3.includes("t_gt3"));

  // Batching minor items: 1 minor reddit clip waits instead of spamming
  const mem2 = new Map();
  const store2 = { get: async (k) => mem2.get(k), put: async (k, v) => mem2.set(k, v) };
  const minorRes = await runRadarCycle({
    env: {},
    api: async () => ({ ok: true, status: 200, data: {} }),
    store: store2,
    fallbackFeed: { items: [{ id: "r1", source: "reddit", title: "GT3 Monza hotlap clip", url: "https://reddit.com/r/iRacing/1" }] },
    fetchImpl: null,
    now: new Date("2026-12-14T08:00:00Z"),
  });
  assert.equal(minorRes.skipped, true);
  assert.equal(minorRes.reason, "batching_minor_items");

  // Modular connectors: X disabled by default, Reddit handles 429 cleanly, YouTube works via RSS with empty API key
  const cfgDefault = buildRadarSourcesConfig({});
  assert.equal(cfgDefault.x.enabled, false);
  assert.equal(cfgDefault.youtube.apiKey, "");
  const xSkipped = await fetchXConnector({ config: cfgDefault.x, fetchImpl: async () => { throw new Error("should not fetch"); } });
  assert.equal(xSkipped.skipped, true);
  assert.equal(xSkipped.reason, "disabled_by_default");

  const rd429 = await fetchRedditConnector({
    config: cfgDefault.reddit,
    fetchImpl: async () => ({ ok: false, status: 429, headers: { get: () => "120" } }),
  });
  assert.equal(rd429.ok, false);
  assert.equal(rd429.rateLimited, true);
  assert.equal(rd429.retryAfterSec, 120);

  const ytOk = await fetchYouTubeConnector({
    config: cfgDefault.youtube,
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      text: async () => "<feed><entry><title>iRacing 2027 Season 1 GT3 Patch</title><link href=\"https://youtube.com/watch?v=abc\" /></entry></feed>",
    }),
  });
  assert.equal(ytOk.ok, true);
  assert.equal(ytOk.items.length, 1);
});
