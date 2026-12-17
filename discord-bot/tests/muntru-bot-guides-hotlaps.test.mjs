import test from "node:test";
import assert from "node:assert/strict";
import {
  neededForumTags, GUIDE_SERIES_ORDER,
  buildGuideThread, buildWeeklyUpdate, isValidCover, pickCover, carPageUrl, runGuidesHotlaps, seriesWeek, youtubeId,
  GUIDES_FORUM_ID, GUIDES_KEY, SERIES_GUIDES,
} from "../../workers/muntru-bot/guides-hotlaps.mjs";

test("guides-hotlaps: every thread opens with a real cover image, Open first and Fixed compact", () => {
  const t = buildGuideThread({ series: "imsa", lang: "es", video: "https://youtu.be/6ftjzb8Ny6k" });
  assert.equal(t.message.embeds[0].image.url, "https://i.ytimg.com/vi/6ftjzb8Ny6k/hqdefault.jpg");
  assert.match(t.message.content, /^## Formato principal: Open · IMSA iRacing Series/);
  assert.match(t.message.content, /\n-# Referencia: Fixed/);
  assert.ok(t.message.content.indexOf("Open") < t.message.content.indexOf("Fixed"));
  // IMSA (GTP + LMP2 + GTD) is too long for the text: car links move to embed fields, the guide text stays whole
  const carsText = (t.message.embeds[0].fields || []).map((f) => f.value).join("\n");
  assert.match(carsText, /\[Ford Mustang GT3\]\(https:\/\/muntru\.me\/car\/fordmustanggt3\/\)/);
  assert.match(carsText, /\[Dallara P217\]\(https:\/\/muntru\.me\/car\/dallarap217\/\)/);
  assert.match(t.message.content, /-# Setups: <https:\/\/muntru\.me\/setups\/>/);
  assert.match(buildGuideThread({ series: "gtSprint" }).message.content, /\[BMW M4 GT3 EVO\]\(<https:\/\/muntru\.me\/car\/bmwm4gt3\/>\)/);
  assert.deepEqual(t.message.allowed_mentions, { parse: [] });
  assert.ok(t.message.content.length <= 2000 && t.name.length <= 100);
  // no video -> muntru.me car image, never empty
  assert.equal(pickCover({ series: "imsa" }), "https://muntru.me/assets/cars/porsche963gtp.webp");
  assert.equal(isValidCover("https://example.com/x.jpg"), false);
  assert.equal(buildGuideThread({ series: "imsa", cover: "https://example.com/x.jpg" }), null);
  assert.equal(isValidCover("attachment://cover.jpg"), true);
  assert.match(buildGuideThread({ series: "gtSprint", lang: "en" }).message.content, /^## Main format: Open/);
  assert.match(buildGuideThread({ series: "imsa", lang: "ca" }).name, /Guia base/);
  assert.equal(carPageUrl("BMWM4GT3"), "https://muntru.me/car/bmwm4gt3/");
  assert.equal(youtubeId("https://www.youtube.com/watch?v=6ftjzb8Ny6k"), "6ftjzb8Ny6k");
});

test("guides-hotlaps: weekly update carries hotlap + YouTube video with cover", () => {
  const u = buildWeeklyUpdate({ series: "imsa", weekNum: 3, track: "Watkins Glen International - Boot", hotlap: "1:44.210" });
  assert.match(u.content, /^### Semana 3 · Watkins Glen/);
  assert.match(u.content, /Hotlap de referencia: 1:44\.210/);
  assert.match(u.content, /youtube\.com\/watch\?v=6ftjzb8Ny6k/);
  assert.equal(u.embeds[0].image.url, "https://i.ytimg.com/vi/6ftjzb8Ny6k/hqdefault.jpg");
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "" }), null);
  const sched = { series: [{ name: "IMSA iRacing Series - Fixed", weeks: [] }, { name: "IMSA iRacing Series", weeks: [{ week_num: 1, track_name: "Daytona", start_date: "2026-12-15" }, { week_num: 2, track_name: "Sebring", start_date: "2026-12-22" }] }] };
  assert.deepEqual(seriesWeek(sched, "imsa", Date.parse("2026-12-17T10:00:00Z")), { weekNum: 1, track: "Daytona" });
});

test("guides-hotlaps: creates each thread once, adopts existing, one storage write, never #general / RACE FORUM", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "t_gt", parent_id: GUIDES_FORUM_ID, name: "GT Sprint · Guía base y hotlap semanal" }] } };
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
  assert.ok(GUIDE_SERIES_ORDER.length >= 12);
  for (const key of GUIDE_SERIES_ORDER) {
    const cfg = SERIES_GUIDES[key];
    const t = buildGuideThread({ series: key });
    assert.ok(t, key);
    assert.ok(isValidCover(t.message.embeds[0].image.url), key);
    assert.ok(t.message.content.length <= 2000 && t.name.length <= 100, key);
    assert.match(t.message.content, /-# Setups: </, key + " keeps its footer");
    assert.ok(cfg.classes.every((c) => c.cars.length && c.cars.every((x) => /^[a-z0-9]+$/.test(x.folder))), key);
    if (!cfg.fixed) assert.doesNotMatch(t.message.content, /Referencia: Fixed/, key);
  }
  assert.ok(neededForumTags().size <= 20);
  const sched = { series: [{ id: "lmp3-trophy-2027-season-1", name: "LMP3 Trophy - 2027 Season 1", weeks: [{ week_num: 1, track_name: "Hockenheimring Baden-Württemberg", start_date: "2026-12-15" }] }] };
  assert.deepEqual(seriesWeek(sched, "lmp3", Date.parse("2026-12-17T10:00:00Z")), { weekNum: 1, track: "Hockenheimring Baden-Württemberg" });

  const mem = new Map([[GUIDES_KEY, { threads: { imsa: "t_imsa" }, weeks: {} }]]);
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  let n = 0;
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [] } };
    if (route.includes("/threads/archived/public")) return { ok: true, status: 200, data: { threads: [{ id: "t_old", parent_id: GUIDES_FORUM_ID, name: "GT Sprint · Guía base y hotlap semanal" }] } };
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
