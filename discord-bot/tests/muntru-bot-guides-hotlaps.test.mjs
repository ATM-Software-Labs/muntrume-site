import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  BRAND_EMOJIS, CLASS_HOTLAPS, TRACK_SLUGS, neededForumTags, GUIDE_SERIES_ORDER,
  buildCarButtons, buildGuideThread, buildWeeklyUpdate, emojiRow, fmtDuration, formatWeekTrack, isValidCover, parseBrandEmoji, pickCover, pickSeriesHotlaps, seriesLogo, seriesPageUrl, carPageUrl, trackPageUrl, runGuidesHotlaps, seriesWeek, youtubeId,
  GUIDES_FORUM_ID, GUIDES_KEY, SERIES_GUIDES,
} from "../../workers/muntru-bot/guides-hotlaps.mjs";

test("guides-hotlaps: starter uses official series logo, real /tracks/ resource (no generic W01), and clickable brand-emoji Link Buttons", () => {
  const t = buildGuideThread({ series: "imsa", lang: "es", week: { weekNum: 1, track: "Watkins Glen International", config: "Classic Boot", duration: "45 mins" } });
  const emb = t.message.embeds[0];
  assert.equal(emb.image.url, SERIES_GUIDES.imsa.logo);
  assert.match(emb.image.url, /^https:\/\/www\.iracing\.com\/wp-content\/uploads\/.+\.jpg$/);
  assert.equal(emb.title, "IMSA iRacing Series");
  assert.equal(emb.url, "https://muntru.me/series/imsa-iracing-series-by-go-fast-2027-season-1/");
  assert.equal(t.message.content, undefined);
  assert.match(emb.description, /\*\*Open\*\* · Licencia B → Pro · Multiclase \(GTP · LMP2 · GTD\)/);
  assert.match(emb.description, /45 min/);
  // Real track resource from muntru.me/tracks/ with config, never generic W01
  assert.match(emb.description, /\[Watkins Glen International\]\(https:\/\/muntru\.me\/tracks\/watkins-glen-international\/\) · Classic Boot/);
  assert.doesNotMatch(emb.description, /\bW01\b/);
  assert.doesNotMatch(JSON.stringify(t), /\/guides\//);
  // Native Discord Link Buttons (style 5) with brand emojis open car pages directly (never emoji popover)
  const rows = t.message.components;
  assert.ok(Array.isArray(rows) && rows.length >= 1 && rows.length <= 5);
  const allBtns = rows.flatMap((r) => r.components);
  assert.equal(allBtns.length, 17, "IMSA has 17 cars across GTP + LMP2 + GTD");
  for (const btn of allBtns) {
    assert.equal(btn.type, 2);
    assert.equal(btn.style, 5);
    assert.match(btn.url, /^https:\/\/muntru\.me\/car\/[a-z0-9]+\/$/);
    assert.ok(btn.emoji && btn.emoji.id && btn.emoji.name);
  }
  const porscheGt3 = allBtns.find((b) => b.url === "https://muntru.me/car/porsche992rgt3/");
  assert.ok(porscheGt3 && porscheGt3.emoji.name === "brand_porsche");
  assert.deepEqual(t.message.allowed_mentions, { parse: [] });
  assert.ok(t.name.length <= 100);
  // Embed fields never contain broken markdown-wrapped custom emoji links
  for (const f of emb.fields) assert.doesNotMatch(f.value, /\[<:brand_/);
  // Helpers & cover validation
  assert.equal(trackPageUrl("Autodromo Nazionale Monza"), "https://muntru.me/tracks/autodromo-nazionale-monza/");
  assert.equal(formatWeekTrack({ track: "Autodromo Nazionale Monza", config: "Grand Prix" }), "[Autodromo Nazionale Monza](https://muntru.me/tracks/autodromo-nazionale-monza/) · Grand Prix");
  assert.equal(pickCover({ series: "imsa" }), seriesLogo("imsa"));
  assert.equal(isValidCover("https://example.com/x.jpg"), false);
  assert.equal(isValidCover("https://muntru.me/assets/brand/logo-bmw.svg"), false);
  assert.equal(buildGuideThread({ series: "imsa", cover: "https://example.com/x.jpg" }), null);
  assert.equal(isValidCover("attachment://cover.png"), true);
  assert.match(buildGuideThread({ series: "gtSprint", lang: "en" }).name, /Guide & hotlap/);
  assert.match(buildGuideThread({ series: "imsa", lang: "ca" }).name, /Guia i hotlap/);
  assert.equal(carPageUrl("BMWM4GT3"), "https://muntru.me/car/bmwm4gt3/");
  assert.equal(seriesPageUrl("gtSprint"), "https://muntru.me/series/gt-sprint-series-by-simucube-2027-season-1/");
  assert.equal(fmtDuration("45 mins"), "45 min");
  assert.equal(fmtDuration("mins"), null);
  assert.equal(youtubeId("https://www.youtube.com/watch?v=6ftjzb8Ny6k"), "6ftjzb8Ny6k");
  assert.ok(parseBrandEmoji("porsche").id === "1581821407166201998");
  assert.ok(emojiRow(SERIES_GUIDES.lmp3.classes[0].cars).includes(BRAND_EMOJIS.ligier));
  assert.ok(Object.keys(TRACK_SLUGS).length >= 25);
});

test("guides-hotlaps: weekly update posts plain-text YouTube URLs on bare lines (track guide + >=1 meta hotlap per class), real track link, no embeds/placeholders", () => {
  const u = buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "Watkins Glen International", config: "Classic Boot", hotlap: "1:44.210" });
  assert.ok(u && typeof u.content === "string");
  assert.equal(u.embeds, undefined, "must not include embeds so Discord renders YouTube players");
  assert.equal(u.flags, undefined, "must not suppress embeds");
  assert.match(u.content, /2027 S1 · Watkins Glen International \(Classic Boot\)/);
  assert.match(u.content, /<https:\/\/muntru\.me\/tracks\/watkins-glen-international\/>/);
  assert.match(u.content, /Hotlap Open:\*\* 1:44\.210/);
  assert.doesNotMatch(u.content, /pendiente|placeholder|TODO|N\/A|\bW01\b/i);
  assert.doesNotMatch(u.content, /\/guides\//);
  // Every YouTube URL is on its own bare line (no markdown link, no <>, no code block)
  const ytLines = u.content.split("\n").filter((l) => /youtube\.com|youtu\.be/i.test(l));
  assert.equal(ytLines.length, 4, "IMSA first message: GTP guide/setup/hotlap + LMP2 hotlap (<= 5 players)");
  assert.equal((u.continuations || []).length, 1, "IMSA GTD references continue in a second message of the same thread");
  for (const line of ytLines) {
    assert.match(line, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
  }
  assert.equal(ytLines[0], "https://www.youtube.com/watch?v=d0R0jVP7Vow");
  // Every series in GUIDE_SERIES_ORDER has >=1 verified real hotlap per class
  for (const key of GUIDE_SERIES_ORDER) {
    const h = pickSeriesHotlaps(key);
    assert.equal(h.length, SERIES_GUIDES[key].classes.length, key + " must have 1 hotlap per class");
    for (const item of h) assert.match(item.url, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    const upd = buildWeeklyUpdate({ series: key, weekNum: 1, track: "Daytona International Speedway" });
    assert.ok(upd && upd.content && !upd.embeds);
    assert.doesNotMatch(upd.content, /pendiente/i);
  }
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "" }), null);
  // seriesWeek falls back to upcoming Week 1 and returns config
  const sched = { series: [{ name: "IMSA iRacing Series - Fixed", weeks: [] }, { name: "IMSA iRacing Series", weeks: [{ week_num: 1, track_name: "Daytona", config: "Road Course", start_date: "2026-12-19", duration: "45 mins" }, { week_num: 2, track_name: "Sebring", start_date: "2026-12-26" }] }] };
  assert.deepEqual(seriesWeek(sched, "imsa", Date.parse("2026-12-18T10:00:00Z")), { weekNum: 1, track: "Daytona", config: "Road Course", duration: "45 mins" });
  assert.ok(Object.keys(CLASS_HOTLAPS).length >= 10);
});

test("guides-hotlaps: creates each thread once, posts weekly videos when week is present, adopts existing, one storage write", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "t_gt", parent_id: GUIDES_FORUM_ID, name: "GT Sprint · Guía y hotlap" }] } };
    if (method === "GET") return { ok: true, status: 200, data: { type: 15, available_tags: [{ id: "a", name: "Open" }, { id: "b", name: "IMSA" }, { id: "c", name: "Hotlap" }, { id: "d", name: "Fixed" }] } };
    if (route.endsWith("/messages")) return { ok: true, status: 200, data: { id: "m_upd" } };
    return { ok: true, status: 201, data: { id: "t_imsa" } };
  };
  const weekly = { imsa: { weekNum: 1, track: "Watkins Glen International", config: "Classic Boot" } };
  const r1 = await runGuidesHotlaps({ env: { GUIDES_SERIES: "imsa,gtSprint", GUIDES_SYNC_TAGS: "0" }, api, store, weekly });
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.actions.map((a) => a.action), ["created", "continued", "updated", "adopted"]);
  assert.equal(r1.writes, 1);
  const postThread = calls.find((c) => c.method === "POST" && c.route.endsWith("/threads"));
  assert.equal(postThread.route, "/channels/" + GUIDES_FORUM_ID + "/threads");
  assert.deepEqual(postThread.body.applied_tags, ["a", "b", "c"]);
  assert.ok(Array.isArray(postThread.body.message.components) && postThread.body.message.components.length >= 1);
  const postMsg = calls.find((c) => c.method === "POST" && c.route === "/channels/t_imsa/messages");
  assert.ok(postMsg && typeof postMsg.body.content === "string" && !postMsg.body.embeds);
  assert.match(postMsg.body.content, /^https:\/\/www\.youtube\.com\/watch\?v=d0R0jVP7Vow$/m);
  assert.deepEqual(mem.get(GUIDES_KEY).threads, { imsa: "t_imsa", gtSprint: "t_gt" });
  assert.deepEqual(mem.get(GUIDES_KEY).weeks, { imsa: 1 });
  const before = calls.length;
  const r2 = await runGuidesHotlaps({ env: { GUIDES_SERIES: "imsa,gtSprint" }, api, store, weekly });
  assert.equal(r2.writes, 0);
  assert.equal(calls.length, before);
  for (const forbidden of ["1188239583478022167", "1351882142078079017"]) {
    const r = await runGuidesHotlaps({ env: { GUIDES_HOTLAPS_CHANNEL_ID: forbidden }, api, store });
    assert.equal(r.reason, "no_forum");
  }
  assert.ok(SERIES_GUIDES.imsa.classes.length >= 2);
});

test("guides-hotlaps: every 2027 S1 road series has a complete thread with valid Link Buttons; reruns never duplicate", async () => {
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
    const btns = buildCarButtons(cfg.classes);
    assert.ok(btns.length >= 1 && btns.length <= 5, key + " fits in <=5 Discord action rows");
  }
  assert.ok(neededForumTags().size <= 20);
  const sched = { series: [{ id: "lmp3-trophy-2027-season-1", name: "LMP3 Trophy - 2027 Season 1", weeks: [{ week_num: 1, track_name: "Hockenheimring Baden-Württemberg", config: "Grand Prix", start_date: "2026-12-15", duration: "20 mins" }] }] };
  assert.deepEqual(seriesWeek(sched, "lmp3", Date.parse("2026-12-17T10:00:00Z")), { weekNum: 1, track: "Hockenheimring Baden-Württemberg", config: "Grand Prix", duration: "20 mins" });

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

test("guides-hotlaps: weekly videos follow each series calendar track (never a fixed per-class video of another circuit)", async () => {
  const { TRACK_CLASS_VIDEOS, pickTrackClassVideos, calendarTrackKey } = await import("../../workers/muntru-bot/guides-hotlaps.mjs");
  const schedule = JSON.parse(readFileSync(new URL("../../desktop/src/season_schedule_2027_s1.json", import.meta.url), "utf8"));
  // Videos that were posted before the fix and belong to other circuits must never be chosen again.
  const WRONG = ["Qk1ve94p3kU", "ywxvYIdzj34", "C5I0ym_w0Uo", "cOpxuf0Vh9M", "286OEfTiDV0", "y7iAel1JmuA", "kFgsC9nMyNU", "mtIVZUGoS6E", "kvYSqIUVbRM", "1yrE5vsI4ec"];
  const week1 = {
    imsa: ["Watkins Glen International", "Classic Boot"], gtSprint: ["Autodromo Nazionale Monza", "Grand Prix"],
    imsaEndurance: ["Watkins Glen International", "Classic Boot"], gtEndurance: ["Autodromo Nazionale Monza", "Grand Prix"],
    globalEndurance: ["Circuit Paul Ricard", "Grand Prix"], imsaPilot: ["Okayama International Circuit", "Full Course"],
    gt4Falken: ["Hockenheimring Baden-W\u00fcrttemberg", "Grand Prix"], lmp3: ["Hockenheimring Baden-W\u00fcrttemberg", "Grand Prix"],
    porscheCup: ["N\u00fcrburgring Combined", "Gesamtstrecke 24h"], ferrari296: ["Autodromo Internazionale del Mugello", "Grand Prix"],
    superFormula: ["Silverstone Circuit", "Grand Prix"], dallaraF3: ["Silverstone Circuit", "Grand Prix"],
  };
  for (const key of GUIDE_SERIES_ORDER) {
    const sw = seriesWeek(schedule, key, Date.parse("2026-12-18T06:00:00Z"));
    assert.equal(sw.track, week1[key][0], key + " calendar track");
    const u = buildWeeklyUpdate({ series: key, weekNum: sw.weekNum, track: sw.track, config: sw.config });
    const ids = [...u.content.matchAll(/watch\?v=([\w-]{11})/g)].map((m) => m[1]);
    assert.ok(ids.length >= 1, key + " has a video of its track");
    const tkey = calendarTrackKey(sw.track, sw.config);
    const { TRACK_CLASS_REFERENCES, REFERENCE_ROLES } = await import("../../workers/muntru-bot/guides-hotlaps.mjs");
    const allowed = new Set(Object.values(TRACK_CLASS_VIDEOS[tkey] || {}).map((v) => v.id));
    for (const v of Object.values(TRACK_CLASS_REFERENCES[tkey] || {})) for (const r of REFERENCE_ROLES) if (v[r]) allowed.add(v[r]);
    for (const id of ids) {
      assert.ok(allowed.has(id), key + " video " + id + " must be catalogued for " + sw.track);
      assert.ok(!WRONG.includes(id), key + " must not reuse wrong-circuit video " + id);
    }
    for (const line of u.content.split("\n").filter((l) => /youtube\.com/i.test(l))) assert.match(line, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    assert.equal(u.embeds, undefined);
    assert.equal(u.flags, undefined);
  }
  // GT3 example: GT Sprint at Monza -> GT3 video of Monza
  assert.match(buildWeeklyUpdate({ series: "gtSprint", track: "Autodromo Nazionale Monza", config: "Grand Prix" }).content, /Guía de circuito · GT3[^\n]*\nhttps:\/\/www\.youtube\.com\/watch\?v=NJyK_hrHnig/);
  // Layout matters: Watkins Glen Boot is not Classic Boot
  assert.equal(calendarTrackKey("Watkins Glen International", "Boot"), "watkinsboot");
  assert.equal(pickTrackClassVideos("imsa", "Watkins Glen International", "Boot").items.length, 0);
  // Unknown track: no video of another circuit is posted
  const unk = buildWeeklyUpdate({ series: "gtSprint", track: "Daytona International Speedway", config: "Road Course" });
  assert.doesNotMatch(unk.content, /youtube\.com/);
  // Explicit hotlaps of another track are dropped
  const ex = buildWeeklyUpdate({ series: "gtSprint", track: "Autodromo Nazionale Monza", config: "Grand Prix", hotlaps: [{ className: "GT3", car: "BMW", id: "C5I0ym_w0Uo" }] });
  assert.doesNotMatch(ex.content, /C5I0ym_w0Uo/);
});

test("guides-hotlaps: weekly update adds guide + setup + setup-shop hotlap per class for the calendar track, generic labels, plain URLs", async () => {
  const { TRACK_CLASS_REFERENCES, REFERENCE_ROLES, pickTrackClassReferences } = await import("../../workers/muntru-bot/guides-hotlaps.mjs");
  const schedule = JSON.parse(readFileSync(new URL("../../desktop/src/season_schedule_2027_s1.json", import.meta.url), "utf8"));
  for (const key of GUIDE_SERIES_ORDER) {
    const sw = seriesWeek(schedule, key, Date.parse("2026-12-18T06:00:00Z"));
    const rich = pickTrackClassReferences(key, sw.track, sw.config);
    assert.ok(rich.classes.length >= 1, key + " has richer references for its week-1 track");
    const u = buildWeeklyUpdate({ series: key, weekNum: sw.weekNum, track: sw.track, config: sw.config });
    const ids = [...[u.content, ...(u.continuations || []).map((c) => c.content)].join("\n").matchAll(/watch\?v=([\w-]{11})/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, key + " no duplicate videos");
    for (const part of [u.content, ...(u.continuations || []).map((c) => c.content)]) assert.ok((part.match(/youtube\.com\/watch/g) || []).length <= 5, key + " at most 5 players per message");
    for (const c of rich.classes) for (const r of c.refs) assert.ok(ids.includes(r.id), key + " includes " + r.role + " " + r.id);
    assert.doesNotMatch(u.content, new RegExp(["h" + "ymo", "go setups", "p1doks", "majors garage", "coach dave", "simgaze", "rdoks"].join("|"), "i"), key + " labels carry no shop names");
    for (const line of u.content.split("\n").filter((l) => /youtube\.com/i.test(l))) assert.match(line, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    assert.ok(u.content.length <= 1980);
  }
  // GT Sprint at Monza: guide + setup + hotlap from three different references
  const gt = buildWeeklyUpdate({ series: "gtSprint", track: "Autodromo Nazionale Monza", config: "Grand Prix" }).content;
  assert.match(gt, /\*\*Setup · GT3[^\n]*\nhttps:\/\/www\.youtube\.com\/watch\?v=1ltp4bWvMXU/);
  assert.match(gt, /\*\*Hotlap · GT3[^\n]*\nhttps:\/\/www\.youtube\.com\/watch\?v=H5DpAE5bHzI/);
  // Layout: Watkins Glen Boot never gets Classic Boot references
  assert.equal(pickTrackClassReferences("imsa", "Watkins Glen International", "Boot").classes.length, 0);
  // Every catalogued reference id is a valid YouTube id
  for (const t of Object.values(TRACK_CLASS_REFERENCES)) for (const v of Object.values(t)) for (const r of REFERENCE_ROLES) if (v[r]) assert.match(v[r], /^[\w-]{11}$/);
});

test("guides-hotlaps: weekly references are split so each message has at most 5 YouTube players; continuation stays in the same thread", async () => {
  const schedule = JSON.parse(readFileSync(new URL("../../desktop/src/season_schedule_2027_s1.json", import.meta.url), "utf8"));
  for (const key of GUIDE_SERIES_ORDER) {
    const sw = seriesWeek(schedule, key, Date.parse("2026-12-18T06:00:00Z"));
    const u = buildWeeklyUpdate({ series: key, weekNum: sw.weekNum, track: sw.track, config: sw.config });
    const parts = [u.content, ...(u.continuations || []).map((c) => c.content)];
    for (const part of parts) {
      assert.ok((part.match(/youtube\.com\/watch/g) || []).length <= 5, key);
      for (const line of part.split("\n").filter((l) => /youtube\.com/i.test(l))) assert.match(line, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    }
    if (key === "imsa" || key === "imsaEndurance") assert.equal(parts.length, 2, key);
    else assert.equal(parts.length, 1, key);
  }
  const f = buildWeeklyUpdate({ series: "ferrari296", track: "Autodromo Internazionale del Mugello", config: "Grand Prix" }).content;
  assert.match(f, /\*\*Hotlap · Challenge[^\n]*\nhttps:\/\/www\.youtube\.com\/watch\?v=NpG7HQMi3U0/);
});
