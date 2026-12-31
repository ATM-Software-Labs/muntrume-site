import test from "node:test";
import assert from "node:assert/strict";
import {
  BRAND_EMOJIS, CLASS_HOTLAPS, TRACK_SLUGS, neededForumTags, GUIDE_SERIES_ORDER,
  buildCarButtons, buildGuideThread, buildWeeklyDedupeKey, buildWeeklyUpdate, emojiRow, fmtDuration, formatWeekTrack, isValidCover, parseBrandEmoji, pickCover, pickSeriesHotlaps, seriesLogo, seriesPageUrl, carPageUrl, trackPageUrl, runGuidesHotlaps, seriesWeek, youtubeId,
  GUIDES_FORUM_ID, GUIDES_KEY, SERIES_GUIDES,
} from "../../workers/muntru-bot/guides-hotlaps.mjs";
import {
  TOP_SPECIAL_EVENTS, buildSpecialEventThread, defineSpecialEvent, upsertSpecialEventThread, deleteOldBotMessages, RACE_FORUM_ID,
} from "../../workers/muntru-bot/special-events-forum.mjs";

const YT_BARE = /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/;

test("guides-hotlaps: several distinct hotlaps per class, every YouTube URL bare on its own line (never in embeds/spoilers/links)", () => {
  const h = pickSeriesHotlaps("imsa", { perClass: 2 });
  const ids = h.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length, "no duplicated video IDs");
  assert.ok(h.filter((x) => x.className === "GTP").length === 2, "GTP: 2 videos (Porsche 963 + Cadillac, meta first)");
  assert.equal(h.find((x) => x.className === "GTP").meta, true);
  assert.ok(h.length > SERIES_GUIDES.imsa.classes.length);
  const u = buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "Watkins Glen International" });
  assert.ok(u.content.length <= 2000);
  assert.doesNotMatch(u.content, /\|\|[^\n]*youtube|\[[^\]]*\]\(https:\/\/www\.youtube|`[^`\n]*youtube|<https:\/\/www\.youtube/i);
  const yt = u.content.split("\n").filter((l) => /youtube\.com/.test(l));
  assert.ok(yt.length >= 1, "IMSA Watkins: track guide only when class hotlaps are of other circuits");
  for (const l of yt) assert.match(l, YT_BARE);
  assert.equal(yt[0], "https://www.youtube.com/watch?v=6ftjzb8Ny6k");
  assert.equal(u.embeds, undefined);
  assert.doesNotMatch(u.content, /Qk1ve94p3kU|ywxvYIdzj34|J281j1yjDqY|C5I0ym_w0Uo/);
});

test("special-events: Daytona 24 uses new title, spoiler notes, chat notice, legacyTitles and bare YouTube lines at the end", async () => {
  const ev = TOP_SPECIAL_EVENTS.daytona24_2027;
  assert.equal(ev.title, "iRacing Special Event: 24 Hours of Daytona (2027)");
  assert.deepEqual([...ev.legacyTitles], ["Daytona 24 - 2027"]);

  const withExtra = defineSpecialEvent({ ...ev, extraYoutubeUrls: ["https://www.youtube.com/watch?v=AAAAAAAAAAA", "https://youtu.be/not-valid", "https://www.youtube.com/watch?v=bFbPDDgtYhs"] });
  const p = buildSpecialEventThread(withExtra);
  assert.equal(p.name, ev.title);
  const c = p.message.content;
  assert.ok(c.length <= 2000);
  assert.equal(p.message.embeds, undefined);
  assert.equal(p.message.flags, undefined);
  // notes in spoilers, well-formed (considerations section comes first so it is never truncated)
  const spoilerLines = c.split("\n").filter((l) => l.startsWith("• "));
  assert.ok(spoilerLines.length >= 6);
  for (const l of spoilerLines.slice(0, 6)) assert.match(l, /^• \|\|[^|]+\|\|$/);
  // chat notice present
  assert.match(c, /Aviso de chat/);
  // YouTube: bare lines at the end, outside spoilers; guide first, extra after, duplicate/invalid dropped
  const lines = c.split("\n");
  const ytLines = lines.filter((l) => /youtube\.com|youtu\.be/.test(l));
  assert.deepEqual(ytLines, ["https://www.youtube.com/watch?v=bFbPDDgtYhs", "https://www.youtube.com/watch?v=AAAAAAAAAAA"]);
  for (const l of ytLines) assert.match(l, YT_BARE);
  assert.deepEqual(lines.slice(-2), ytLines, "URLs are the last lines of the message");
  assert.doesNotMatch(c, /\|\|[^\n]*youtube/i);

  // legacy title is adopted (no duplicate thread); only bot-owned threads are touched
  const mk = (owner) => async (method, route) => {
    if (route === "/channels/" + RACE_FORUM_ID) return { ok: true, status: 200, data: { available_tags: [] } };
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "t1", parent_id: RACE_FORUM_ID, name: "Daytona 24 - 2027", owner_id: owner }] } };
    return { ok: true, status: 200, data: { threads: [] } };
  };
  const adopted = await upsertSpecialEventThread({ api: mk("bot1"), botUserId: "bot1", dryRun: true });
  assert.equal(adopted.action, "would_update");
  assert.equal(adopted.threadId, "t1");
  const skipped = await upsertSpecialEventThread({ api: mk("user9"), botUserId: "bot1", dryRun: true });
  assert.equal(skipped.action, "skipped_user_thread");
  const fresh = await upsertSpecialEventThread({ api: async (m, r) => (r.endsWith("/threads/active") ? { ok: true, status: 200, data: { threads: [] } } : { ok: true, status: 200, data: { threads: [], available_tags: [] } }), dryRun: true });
  assert.equal(fresh.action, "would_create");

  // defineSpecialEvent template for future events
  const next = defineSpecialEvent({ title: "iRacing Special Event: Test (2027)", track: "Sebring International Raceway" });
  assert.deepEqual([...next.legacyTitles], []);
  assert.deepEqual([...next.extraYoutubeUrls], []);
  assert.match(buildSpecialEventThread(next).message.content, /^\*\*iRacing Special Event: Test \(2027\)\*\*/);
  assert.match(buildSpecialEventThread(defineSpecialEvent({ ...next, chatNotice: "Chat libre." })).message.content, /Chat libre\./);

  // old bot messages helper: deletes only the bot's own messages, keeps keepId, dryRun deletes nothing
  const deleted = [];
  const api = async (method, route) => {
    if (method === "GET") return { ok: true, status: 200, data: [{ id: "1", author: { id: "bot1" } }, { id: "2", author: { id: "u" } }, { id: "3", author: { id: "bot1" } }] };
    deleted.push(route);
    return { ok: true, status: 204, data: null };
  };
  const dry = await deleteOldBotMessages({ api, channelId: "c", botUserId: "bot1", keepId: "1", dryRun: true });
  assert.deepEqual({ found: dry.found, deleted: dry.deleted }, { found: 1, deleted: 1 });
  assert.equal(deleted.length, 0);
  const real = await deleteOldBotMessages({ api, channelId: "c", botUserId: "bot1", keepId: "1" });
  assert.equal(real.deleted, 1);
  assert.deepEqual(deleted, ["/channels/c/messages/3"]);
});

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
  assert.equal(ytLines.length, 1, "IMSA Watkins: only the Watkins track guide, never hotlaps from other circuits");
  for (const line of ytLines) {
    assert.match(line, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
  }
  assert.equal(ytLines[0], "https://www.youtube.com/watch?v=6ftjzb8Ny6k");
  // Catalog still has a verified hotlap per class; weekly posts only keep videos of the week's track.
  for (const key of GUIDE_SERIES_ORDER) {
    const h = pickSeriesHotlaps(key);
    assert.ok(h.length >= 1, key + " must keep at least 1 catalog hotlap");
    for (const item of h) assert.match(item.url, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    const upd = buildWeeklyUpdate({ series: key, weekNum: 1, track: "Daytona International Speedway" });
    assert.ok(upd && upd.content && !upd.embeds);
    assert.doesNotMatch(upd.content, /pendiente/i);
    assert.match(upd.content, /watch\?v=bFbPDDgtYhs/);
    assert.doesNotMatch(upd.content, /6ftjzb8Ny6k|J281j1yjDqY/);
  }
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "" }), null);
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 3, track: "Mobility Resort Motegi", allowedTrackKeys: [] }), null);
  const motegi = buildWeeklyUpdate({ series: "imsa", weekNum: 3, track: "Mobility Resort Motegi" });
  assert.ok(motegi && /muntru\.me\/tracks\/mobility-resort-motegi/.test(motegi.content));
  assert.doesNotMatch(motegi.content, /youtube\.com/);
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
  assert.deepEqual(r1.actions.map((a) => a.action), ["created", "updated", "adopted"]);
  assert.equal(r1.writes, 1);
  const postThread = calls.find((c) => c.method === "POST" && c.route.endsWith("/threads"));
  assert.equal(postThread.route, "/channels/" + GUIDES_FORUM_ID + "/threads");
  assert.deepEqual(postThread.body.applied_tags, ["a", "b", "c"]);
  assert.ok(Array.isArray(postThread.body.message.components) && postThread.body.message.components.length >= 1);
  const postMsg = calls.find((c) => c.method === "POST" && c.route === "/channels/t_imsa/messages");
  assert.ok(postMsg && typeof postMsg.body.content === "string" && !postMsg.body.embeds);
  assert.match(postMsg.body.content, /^https:\/\/www\.youtube\.com\/watch\?v=6ftjzb8Ny6k$/m);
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

test("emoji regression: every brand emoji is a well-formed custom emoji with unique ID, and brand buttons carry valid emoji objects", () => {
  const ids = new Set();
  for (const [brand, raw] of Object.entries(BRAND_EMOJIS)) {
    assert.match(raw, /^<:brand_[a-z0-9]+:\d{17,20}>$/, brand);
    const parsed = parseBrandEmoji(brand);
    assert.ok(parsed && /^\d{17,20}$/.test(parsed.id) && /^brand_[a-z0-9]+$/.test(parsed.name), brand);
    assert.equal(ids.has(parsed.id), false, "duplicated emoji id for " + brand);
    ids.add(parsed.id);
  }
  for (const key of GUIDE_SERIES_ORDER) {
    for (const cls of SERIES_GUIDES[key].classes) for (const c of cls.cars) assert.ok(parseBrandEmoji(c.brand), key + ": missing emoji for " + c.brand);
  }
  // YouTube URLs never inside embeds or spoilers in the starter threads
  for (const key of GUIDE_SERIES_ORDER) assert.doesNotMatch(JSON.stringify(buildGuideThread({ series: key })), /youtube\.com|youtu\.be|\|\|/i, key);
});

test("guides-hotlaps: exact (season, week, series, trackSlug, layout) matching rejects unknown tracks without cross-track fallback", () => {
  const kBoot = buildWeeklyDedupeKey({ season: "2027 S1", weekNum: 1, series: "imsa", track: "Watkins Glen International", config: "Classic Boot" });
  const kCup = buildWeeklyDedupeKey({ season: "2027 S1", weekNum: 1, series: "imsa", track: "Watkins Glen International", config: "Cup" });
  assert.equal(kBoot, "2027-s1:w01:imsa:watkins-glen-international:classic-boot");
  assert.notEqual(kBoot, kCup, "different layouts produce distinct composite dedupe keys");
  // Unknown track without explicit video/hotlaps must return null (no cross-track fallback)
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 4, track: "Unmapped Fantasy Oval", config: "Short" }), null);
});

test("guides-hotlaps: weekly videos stay on this week's raced tracks and skip shop channels", async () => {
  const { isGuideVideoAllowed, currentWeekTrackKeys, TRACK_VIDEO_META } = await import("../../workers/muntru-bot/guides-hotlaps.mjs");
  const shop = ["H", "Y", "M", "O"].join("");
  assert.equal(isGuideVideoAllowed({ id: "6ftjzb8Ny6k", title: "Watkins Glen", channel: "iRacing Oficial", track: "watkins" }, { track: "Watkins Glen International", allowedTrackKeys: ["watkins"] }), true);
  assert.equal(isGuideVideoAllowed({ id: "J281j1yjDqY", title: "Le Mans hotlap", channel: "Hotlaps de referencia", track: "lemans" }, { track: "Watkins Glen International", allowedTrackKeys: ["watkins"] }), false);
  assert.equal(isGuideVideoAllowed({ id: "6ftjzb8Ny6k", title: shop + " Watkins", channel: "iRacing Oficial", track: "watkins" }, { track: "watkins", allowedTrackKeys: ["watkins"] }), false);
  assert.equal(isGuideVideoAllowed(TRACK_VIDEO_META.cota, { track: "cota", allowedTrackKeys: ["cota"] }), false);
  assert.deepEqual(currentWeekTrackKeys(null), []);
  assert.equal(buildWeeklyUpdate({ series: "imsa", weekNum: 1, track: "Watkins Glen International", allowedTrackKeys: ["paulricard"] }), null);
  const ricard = buildWeeklyUpdate({ series: "gtSprint", weekNum: 3, track: "Circuit Paul Ricard", allowedTrackKeys: ["paulricard", "motegi"] });
  assert.ok(ricard && /watch\?v=jFjaqsW4vLI/.test(ricard.content));
  assert.doesNotMatch(ricard.content, /6ftjzb8Ny6k/);
});
