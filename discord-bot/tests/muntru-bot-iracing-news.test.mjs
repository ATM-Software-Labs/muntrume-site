import test from "node:test";
import assert from "node:assert/strict";
import {
  imageFromPost, imagesFromHtml, isUsableImage, normalizePost, buildNewsThread, isRelevantNews, runIracingNews, decodeEntities,
  IRACING_NEWS_KEY, RACE_FORUM_ID, FALLBACK_COVER,
} from "../../workers/muntru-bot/iracing-news.mjs";

const POST = {
  id: 293674, date_gmt: "2026-12-17T14:00:36", link: "https://www.iracing.com/this-week-the-production-car-challenge-at-vir-special-event/",
  title: { rendered: "THIS WEEK: THE Production Car Challenge at VIR | Special Event" },
  excerpt: { rendered: "<p>Road racing at VIR this weekend &#8211; join in! [&hellip;]</p>" },
  _embedded: { "wp:featuredmedia": [{ source_url: "https://www.iracing.com/wp-content/uploads/2026/12/iRSE_Production_Car_Challenge.jpg" }] },
};

test("iracing-news: featured media first, then Jetpack / Yoast, then og:image / twitter:image / media:content / first <img>", () => {
  assert.equal(imageFromPost(POST), "https://www.iracing.com/wp-content/uploads/2026/12/iRSE_Production_Car_Challenge.jpg");
  assert.equal(imageFromPost({ jetpack_featured_media_url: "https://www.iracing.com/wp-content/uploads/a.jpg" }), "https://www.iracing.com/wp-content/uploads/a.jpg");
  assert.equal(imageFromPost({ yoast_head_json: { og_image: [{ url: "https://www.iracing.com/wp-content/uploads/og.png" }] } }), "https://www.iracing.com/wp-content/uploads/og.png");
  assert.equal(imageFromPost({ content: { rendered: '<p><img src="data:image/gif;base64,xx"><img width="1" src="/px.gif"><img src="/wp-content/uploads/body.jpg" width="1200"></p>' } }), "https://www.iracing.com/wp-content/uploads/body.jpg");
  const html = '<head><meta property="og:image" content="https://cdn.example/og.jpg"><meta name="twitter:image" content="https://cdn.example/tw.jpg"></head><body><img src="https://cdn.example/first.jpg"></body>';
  assert.deepEqual(imagesFromHtml(html), ["https://cdn.example/og.jpg", "https://cdn.example/tw.jpg", "https://cdn.example/first.jpg"]);
  assert.deepEqual(imagesFromHtml('<item><media:content url="https://cdn.example/m.jpg" medium="image"/></item>'), ["https://cdn.example/m.jpg"]);
  assert.equal(isUsableImage("https://www.iracing.com/logo.svg"), false);
  assert.equal(isUsableImage("https://secure.gravatar.com/avatar/x"), false);
  assert.equal(isUsableImage("javascript:alert(1)"), false);
  assert.equal(imageFromPost({}), null);
  assert.equal(decodeEntities("A &#038; B &#8211; C"), "A & B – C");
});

test("iracing-news: thread always carries a photo (article image or clean cover), never text only", () => {
  const item = normalizePost(POST);
  assert.equal(item.title, "THIS WEEK: THE Production Car Challenge at VIR | Special Event");
  assert.match(item.summary, /^Road racing at VIR this weekend – join in!/);
  const t = buildNewsThread(item, { tagId: "tag1" });
  assert.equal(t.message.embeds[0].image.url, item.image);
  assert.equal(t.message.embeds[0].url, "https://muntru.me/noticias/");
  assert.match(t.message.content, /https:\/\/muntru\.me\/noticias\//);
  assert.match(t.message.content, new RegExp(item.url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.deepEqual(t.applied_tags, ["tag1"]);
  assert.deepEqual(t.message.allowed_mentions, { parse: [] });
  assert.ok(t.name.length <= 100);
  const noImg = buildNewsThread({ ...item, image: null });
  assert.equal(noImg.message.embeds[0].image.url, FALLBACK_COVER);
  assert.equal(buildNewsThread({ ...item, image: null }, { fallbackCover: "" }), null);
  assert.equal(isRelevantNews({ title: "eNASCAR Coca-Cola iRacing Series schedule", summary: "", url: "https://www.iracing.com/x/" }), false);
  assert.equal(isRelevantNews({ title: "iRacing Career Mode // Short Track Ladder", summary: "", url: "https://www.iracing.com/y/" }), false);
  assert.equal(isRelevantNews(item), true);
});

test("iracing-news: posts each new article once with its photo, adopts threads already in the forum, one storage write", async () => {
  const mem = new Map();
  const store = { get: async (k) => mem.get(k), put: async (k, v) => { mem.set(k, v); } };
  const now = Date.parse("2026-12-17T21:00:00Z");
  const items = [
    normalizePost(POST),
    normalizePost({ ...POST, id: 2, link: "https://www.iracing.com/iracing-career-mode-formula-car-ladder/", title: { rendered: "iRacing Career Mode // Formula Car Ladder" }, date_gmt: "2026-12-15T18:00:34" }),
    normalizePost({ ...POST, id: 3, link: "https://www.iracing.com/already/", title: { rendered: "[Parche] Already shared" }, date_gmt: "2026-12-16T10:00:00" }),
    normalizePost({ ...POST, id: 4, link: "https://www.iracing.com/old/", title: { rendered: "Old news" }, date_gmt: "2026-11-01T10:00:00" }),
    normalizePost({ ...POST, id: 5, link: "https://www.iracing.com/nascar/", title: { rendered: "eNASCAR update" }, date_gmt: "2026-12-17T10:00:00" }),
  ];
  const calls = [];
  const api = async (method, route, body) => {
    calls.push({ method, route, body });
    if (route.endsWith("/threads/active")) return { ok: true, status: 200, data: { threads: [{ id: "x", parent_id: RACE_FORUM_ID, name: "Already shared" }] } };
    if (route.includes("/archived/")) return { ok: true, status: 200, data: { threads: [] } };
    if (method === "GET") return { ok: true, status: 200, data: { type: 15, available_tags: [{ id: "e", name: "Endurance" }, { id: "o", name: "Others" }] } };
    return { ok: true, status: 201, data: { id: "t" + calls.length } };
  };
  const r1 = await runIracingNews({ env: {}, api, store, now, items });
  assert.equal(r1.action, "sent");
  assert.equal(r1.posted.length, 2);
  assert.equal(r1.adopted, 1);
  assert.equal(r1.writes, 1);
  const posts = calls.filter((c) => c.method === "POST");
  assert.equal(posts.length, 2);
  for (const p of posts) {
    assert.equal(p.route, "/channels/" + RACE_FORUM_ID + "/threads");
    assert.ok(p.body.message.embeds[0].image.url.startsWith("https://"));
    assert.deepEqual(p.body.applied_tags, ["o"]);
  }
  assert.equal(posts[0].body.name, "iRacing Career Mode // Formula Car Ladder"); // oldest first
  assert.equal(mem.get(IRACING_NEWS_KEY).urls.length, 3);
  const before = calls.length;
  const r2 = await runIracingNews({ env: {}, api, store, now, items });
  assert.equal(r2.reason, "nothing_new");
  assert.equal(r2.writes, 0);
  assert.equal(calls.length, before, "no Discord calls when nothing is new");
  assert.equal((await runIracingNews({ env: { IRACING_NEWS_ENABLED: "0" }, api, store, now, items })).reason, "disabled");
  assert.equal((await runIracingNews({ env: { IRACING_NEWS_CHANNEL_ID: "1188239583478022167" }, api, store, now, items })).reason, "no_forum");
});
