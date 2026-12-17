import test from "node:test";
import assert from "node:assert/strict";
import {
  BRAND_EMOJIS, neededForumTags, GUIDE_SERIES_ORDER,
  buildGuideThread, buildWeeklyUpdate, emojiRow, fmtDuration, isValidCover, pickCover, seriesLogo, seriesPageUrl, carPageUrl, runGuidesHotlaps, seriesWeek, youtubeId,
  GUIDES_FORUM_ID, GUIDES_KEY, SERIES_GUIDES,
} from "../../workers/muntru-bot/guides-hotlaps.mjs";

test("guides-hotlaps: every thread uses official series logo, /series/ link, clickable emoji car table, zero /guides/", () => {
  const t = buildGuideThread({ series: "imsa", lang: "es", week: { weekNum: 1, track: "Watkins Glen International", duration: "45 mins" } });
  const emb = t.message.embeds[0];
  assert.equal(emb.image.url, SERIES_GUIDES.imsa.logo);
  assert.match(emb.image.url, /^https:\/\/www\.iracing\.com\/wp-content\/uploads\/.+\.jpg$/);
  assert.equal(emb.title, "IMSA iRacing Series");
  assert.equal(emb.url, "https://muntru.me/series/imsa-iracing-series-by-go-fast-2027-season-1/");
  assert.equal(t.message.content, undefined);
  assert.match(emb.description, /\*\*Open\*\* · Licencia B → Pro · Multiclase \(GTP · LMP2 · GTD\)/);
  assert.match(emb.description, /45 min/);
  assert.match(emb.description, /2027 S1 · W01 — Watkins Glen International/);
  // Cars are clickable brand emojis grouped by class, never text walls of car names
  const gtp = emb.fields.find((f) => f.name === "GTP");
  const lmp2 = emb.fields.find((f) => f.name === "LMP2");
  const gtd = emb.fields.find((f) => f.name === "GTD");
  assert.ok(gtp && lmp2 && gtd);
  assert.match(gtp.value, /\[<:brand_porsche:\d+>\]\(https:\/\/muntru\.me\/car\/porsche963gtp\/\)/);
  assert.match(lmp2.value, /\[<:brand_dallara:\d+>\]\(https:\/\/muntru\.me\/car\/dallarap217\/\)/);
  assert.match(gtd.value, /\[<:brand_ford:\d+>\]\(https:\/\/muntru\.me\/car\/fordmustanggt3\/\)/);
  assert.doesNotMatch(gtp.value, /Porsche 963 GTP/);
  assert.doesNotMatch(JSON.stringify(t), /\/guides\//);
  assert.deepEqual(t.message.allowed_mentions, { parse: [] });
  assert.ok(t.name.length <= 100);
  // TCR disambiguates repeated Hyundai brand with short code
  const pilot = buildGuideThread({ series: "imsaPilot" });
  const tcr = pilot.message.embeds[0].fields.find((f) => f.name === "TCR");
  assert.match(tcr.value, /\[<:brand_hyundai:\d+> Elantra\]\(https:\/\/muntru\.me\/car\/hyundaielantracn7\/\)/);
  assert.match(tcr.value, /\[<:brand_hyundai:\d+> Veloster\]\(https:\/\/muntru\.me\/car\/hyundaivelostern\/\)/);
  assert.match(tcr.value, /\[<:brand_honda:\d+>\]\(https:\/\/muntru\.me\/car\/hondacivictyper\/\)/);
  // Cover validation: raster only, never SVG or random host
  assert.equal(pickCover({ series: "imsa" }), seriesLogo("imsa"));
  assert.equal(isValidCover("https://example.com/x.jpg"), false);
  assert.equal(isValidCover("https://muntru.me/assets/brand/logo-bmw.svg"), false);
  assert.equal(buildGuideThread({ series: "imsa", cover: "https://example.com/x.jpg" }), null);
  assert.equal(isValidCover("attachment://cover.png"), true);
  // Languages & helpers
  assert.match(buildGuideThread({ series: "gtSprint", lang: "en" }).name, /Guide & hotlap/);
  assert.match(buildGuideThread({ series: "imsa", lang: "ca" }).name, /Guia i hotlap/);
  assert.equal(carPageUrl("BMWM4GT3"), "https://muntru.me/car/bmwm4gt3/");
  assert.equal(seriesPageUrl("gtSprint"), "https://muntru.me/series/gt-sprint-series-by-simucube-2027-season-1/");
  assert.equal(fmtDuration("45 mins"), "45 min");
  assert.equal(fmtDuration("mins"), null);
  assert.equal(youtubeId("https://www.youtube.com/watch?v=6ftjzb8Ny6k"), "6ftjzb8Ny6k");
  assert.ok(emojiRow(SERIES_GUIDES.lmp3.classes[0].cars).includes(BRAND_EMOJIS.ligier));
});

test("guides-hotlaps: weekly update carries hotlap + YouTube video with cover and zero /guides/ links", () => {
  const u = buildWeeklyUpdate({ series: "imsa", weekNum: 3, track: "Watkins Glen International - Boot", hotlap: "1:44.210" });
  const emb = u.embeds[0];
  assert.match(emb.title, /2027 S1 · Semana W03 · Watkins Glen/);
  assert.match(emb.description, /Hotlap Open\*\* · 1:44\.210/);
  assert.equal(emb.url, "https://www.youtube.com/watch?v=6ftjzb8Ny6k");
  assert.equal(emb.image.url, "https://i.ytimg.com/vi/6ftjzb8Ny6k/hqdefault.jpg");
  assert.doesNotMatch(JSON.stringify(u), /\/guides\//);
  // Track without YouTube video falls back to series logo & /series/ URL
  const u2 = buildWeeklyUpdate({ series: "imsaPilot", weekNum: 1, track: "Okayama International Circuit" });
  assert.equal(u2.embeds[0].image.url, SERIES_GUIDES.imsaPilot.logo);
  assert.equal(u2.embeds[0].url, seriesPageUrl("imsaPilot"));
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "" }), null);
  const sched = { series: [{ name: "IMSA iRacing Series - Fixed", weeks: [] }, { name: "IMSA iRacing Series", weeks: [{ week_num: 1, track_name: "Daytona", start_date: "2026-12-15", duration: "45 mins" }, { week_num: 2, track_name: "Sebring", start_date: "2026-12-22" }] }] };
  assert.deepEqual(seriesWeek(sched, "imsa", Date.parse("2026-12-17T10:00:00Z")), { weekNum: 1, track: "Daytona", duration: "45 mins" });
});

test("guides-hotlaps: creates each thread once, adopts existing, one storage write, never #general / RACE FORUM", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "t_gt", parent_id: GUIDES_FORUM_ID, name: "GT Sprint · Guía y hotlap" }] } };
    if (method === "GET") return { ok: true, status: 200, data: { type: 15, available_tags: [{ id: "a", name: "Open" }, { id: "b", name: "IMSA" }, { id: "c", name: "Hotlap" }, { id: "d", name: "Fixed" }] } };
    return { ok: true, status: 201, data: { id: "t_imsa" } };
  };
  const r1 = await runGuidesHotlaps({ env: { GUIDES_SERIES: "imsa,gtSprint", GUIDES_SYNC_TAGS: "0" }, api, store });
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.actions.map((a) => a.action), ["created", "adopted"]);
  assert.equal(r1.writes, 1);
  const post = calls.find((c) => c.method === "POST");
  assert.equal(post.route, "/channels/" + GUIDES_FORUM_ID + "/threads");
  assert.deepEqual(post.body.applied_tags, ["a", "b", "c"]);
  assert.equal(post.body.dedupeKey, undefined);
  assert.deepEqual(mem.get(GUIDES_KEY).threads, { imsa: "t_imsa", gtSprint: "t_gt" });
  const before = calls.length;
  const r2 = await runGuidesHotlaps({ env: { GUIDES_SERIES: "imsa,gtSprint" }, api, store });
  assert.equal(r2.writes, 0);
  assert.equal(calls.length, before);
  for (const forbidden of ["1188239583478022167", "1351882142078079017"]) {
    const r = await runGuidesHotlaps({ env: { GUIDES_HOTLAPS_CHANNEL_ID: forbidden }, api, store });
    assert.equal(r.reason, "no_forum");
  }
  assert.ok(SERIES_GUIDES.imsa.classes.length >= 2);
});

test("guides-hotlaps: every 2027 S1 road series has a complete thread; reruns never duplicate (state + active/archived names)", async () => {
  assert.equal(GUIDE_SERIES_ORDER.length, 12);
  for (const key of GUIDE_SERIES_ORDER) {
    const cfg = SERIES_GUIDES[key];
    const t = buildGuideThread({ series: key });
    assert.ok(t, key);
    const emb = t.message.embeds[0];
    assert.ok(isValidCover(emb.image.url), key);
    assert.equal(emb.image.url, cfg.logo, key);
    assert.equal(emb.url, seriesPageUrl(key), key);
    assert.doesNotMatch(JSON.stringify(t), /\/guides\//, key + " has zero /guides/ links");
    assert.ok(t.name.length <= 100, key);
    assert.ok(cfg.classes.every((c) => c.cars.length && c.cars.every((x) => /^[a-z0-9]+$/.test(x.folder) && BRAND_EMOJIS[x.brand])), key);
  }
  assert.ok(neededForumTags().size <= 20);
  const sched = { series: [{ id: "lmp3-trophy-2027-season-1", name: "LMP3 Trophy - 2027 Season 1", weeks: [{ week_num: 1, track_name: "Hockenheimring Baden-Württemberg", start_date: "2026-12-15", duration: "20 mins" }] }] };
  assert.deepEqual(seriesWeek(sched, "lmp3", Date.parse("2026-12-17T10:00:00Z")), { weekNum: 1, track: "Hockenheimring Baden-Württemberg", duration: "20 mins" });

  const mem = new Map([[GUIDES_KEY, { threads: { imsa: "t_imsa" }, weeks: {} }]]);
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  let n = 0;
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [] } };
    if (route.includes("/threads/archived/public")) return { ok: true, status: 200, data: { threads: [{ id: "t_old", parent_id: GUIDES_FORUM_ID, name: "GT Sprint · Guía y hotlap" }] } };
    if (method === "PATCH") return { ok: true, status: 200, data: { available_tags: body.available_tags.map((x, i) => ({ id: x.id || "new" + i, name: x.name })) } };
    if (method === "GET") return { ok: true, status: 200, data: { type: 15, available_tags: [{ id: "a", name: "Open" }, { id: "b", name: "IMSA" }, { id: "c", name: "Hotlap" }] } };
    return { ok: true, status: 201, data: { id: "t" + (++n) } };
  };
  const r1 = await runGuidesHotlaps({ env: {}, api, store });
  assert.equal(r1.ok, true);
  const by = Object.fromEntries(r1.actions.map((a) => [a.series, a.action]));
  assert.equal(by.imsa, "skipped");
  assert.equal(by.gtSprint, "adopted");
  assert.equal(r1.actions.filter((a) => a.action === "created").length, GUIDE_SERIES_ORDER.length - 2);
  assert.equal(calls.filter((c) => c.method === "PATCH").length, 1, "missing tags added once");
  assert.equal(r1.writes, 1);
  const created = calls.filter((c) => c.method === "POST");
  assert.ok(created.every((c) => c.body.applied_tags.length >= 2 && c.body.applied_tags.length <= 5));
  const before = calls.length;
  const r2 = await runGuidesHotlaps({ env: {}, api, store });
  assert.equal(r2.writes, 0);
  assert.equal(calls.length, before, "second run: 0 Discord calls, nothing duplicated");
});
